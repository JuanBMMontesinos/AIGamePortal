import { NextRequest, NextResponse } from "next/server";
import {
  createAdminClient,
  hasSupabaseUrlConfig,
} from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/utils";
import {
  isAllowedSameSiteOrigin,
  isBlockedTestEmail,
  maskEmailForLog,
  verifySubscribeConfirmToken,
} from "@/lib/utils/security";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { logAIFailure, logAISuccess, logAITask } from "@/lib/services/logger";
import { isMissingColumnError } from "@/lib/services/newsletter-email";

export const dynamic = "force-dynamic";

/**
 * GET /api/newsletter/confirm
 *
 * Endpoint Idempotente (SEM MUTAÇÃO DE ESTADO).
 * Redireciona o leitor (e protege contra pré-carregamento por scanners de antivírus)
 * para a interface interativa /newsletter/confirm.
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const rawEmail = searchParams.get("email") || "";
  const token = searchParams.get("token") || "";
  const exp = searchParams.get("exp") || "";
  const siteUrl = getSiteUrl();

  const cleanEmail = rawEmail.trim().toLowerCase();
  if (!cleanEmail || !token || !exp) {
    return NextResponse.redirect(new URL("/newsletter/confirm?status=invalid_link", siteUrl));
  }

  const targetUrl = new URL("/newsletter/confirm", siteUrl);
  targetUrl.searchParams.set("email", cleanEmail);
  targetUrl.searchParams.set("token", token);
  targetUrl.searchParams.set("exp", exp);

  return NextResponse.redirect(targetUrl);
}

/**
 * POST /api/newsletter/confirm
 *
 * Confirma a inscrição na newsletter (Double Opt-In) mediante token HMAC-SHA256
 * com expiração (48h) e separação de domínio (`confirm:`).
 */
export async function POST(request: NextRequest) {
  const siteUrl = getSiteUrl();

  // 1. Rate Limit: 5 confirmações por IP por minuto
  const rl = await rateLimit(request, {
    limit: 5,
    windowSeconds: 60,
    prefix: "newsletter_confirm",
  });
  if (!rl.success) {
    return createRateLimitResponse(
      rl,
      "Muitas tentativas de confirmação. Por favor, aguarde antes de tentar novamente."
    );
  }

  // 2. Proteção CSRF Same-Site
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  if (!isAllowedSameSiteOrigin(origin, referer, siteUrl)) {
    try {
      await logAITask({
        service: "newsletter",
        action: "confirm_subscribe_post",
        level: "warn",
        status: "aborted",
        task_completed: false,
        failure_reason_code: "SUBSCRIBE_CONFIRM_CSRF_BLOCKED",
        message: "Tentativa de confirmação Double Opt-In bloqueada por proteção CSRF Same-Site.",
        metadata: { origin: origin || null, referer: referer || null },
      });
    } catch {}

    return NextResponse.json(
      { success: false, error: "Origem da requisição não autorizada (CSRF bloqueado)." },
      { status: 403 }
    );
  }

  // 3. Extração dos parâmetros (JSON com fallback para query params)
  let email = "";
  let token = "";
  let exp: string | number = "";

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => null);
    email = body?.email || "";
    token = body?.token || "";
    exp = body?.exp ?? "";
  }

  if (!email) email = request.nextUrl.searchParams.get("email") || "";
  if (!token) token = request.nextUrl.searchParams.get("token") || "";
  if (!exp) exp = request.nextUrl.searchParams.get("exp") || "";

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanToken = String(token).trim();
  const cleanExp = String(exp).trim();

  if (!cleanEmail || !cleanToken || !cleanExp) {
    return NextResponse.json(
      { success: false, error: "E-mail, token e expiração são obrigatórios para confirmar." },
      { status: 400 }
    );
  }

  if (isBlockedTestEmail(cleanEmail)) {
    return NextResponse.json(
      { success: false, error: "Endereço de e-mail inválido para confirmação." },
      { status: 400 }
    );
  }

  const maskedEmail = maskEmailForLog(cleanEmail);

  // 4. Validação criptográfica e de expiração
  const verification = verifySubscribeConfirmToken(cleanEmail, cleanToken, cleanExp);
  if (verification.expired) {
    try {
      await logAITask({
        service: "newsletter",
        action: "confirm_subscribe_post",
        level: "warn",
        status: "aborted",
        task_completed: false,
        failure_reason_code: "SUBSCRIBE_CONFIRM_EXPIRED",
        message: `Link de confirmação Double Opt-In expirado para ${maskedEmail}.`,
        metadata: { email: maskedEmail },
      });
    } catch {}

    return NextResponse.json(
      {
        success: false,
        error:
          "Este link de confirmação expirou. Faça uma nova inscrição no portal para receber um link atualizado.",
      },
      { status: 410 }
    );
  }

  if (!verification.valid) {
    try {
      await logAITask({
        service: "newsletter",
        action: "confirm_subscribe_post",
        level: "warn",
        status: "aborted",
        task_completed: false,
        failure_reason_code: "SUBSCRIBE_CONFIRM_INVALID_TOKEN",
        message: `Tentativa de confirmação Double Opt-In com token inválido (${maskedEmail}).`,
        metadata: { email: maskedEmail },
      });
    } catch {}

    return NextResponse.json(
      {
        success: false,
        error: "Link de confirmação inválido ou assinatura de segurança incorreta.",
      },
      { status: 403 }
    );
  }

  // 5. Persistência no Supabase (service_role obrigatório; mock proibido em produção)
  const allowOfflineMock =
    process.env.NODE_ENV !== "production" && !hasSupabaseUrlConfig();
  if (allowOfflineMock) {
    return NextResponse.json({
      success: true,
      mock: true,
      message: "🎉 Inscrição confirmada em modo offline! Você receberá nosso resumo gamer todo domingo.",
    });
  }

  const supabase = createAdminClient();
  if (!supabase) {
    try {
      await logAIFailure(
        "newsletter",
        "confirm_subscribe_post",
        `Cliente administrativo Supabase indisponível durante confirmação (${maskedEmail}).`,
        {
          failureReasonCode: "DATABASE_UNAVAILABLE",
          metadata: { email: maskedEmail },
        }
      );
    } catch {}

    return NextResponse.json(
      { success: false, error: "Serviço de banco de dados temporariamente indisponível." },
      { status: 503 }
    );
  }

  try {
    const nowIso = new Date().toISOString();
    const fullPayload = {
      email: cleanEmail,
      is_active: true,
      unsubscribed_at: null,
      subscribed_at: nowIso,
      status: "confirmed",
      confirmed_at: nowIso,
    };

    let { error } = await (supabase.from("newsletter_subscribers") as any).upsert(fullPayload, {
      onConflict: "email",
    });

    if (error && isMissingColumnError(error)) {
      const fallbackRes = await (supabase.from("newsletter_subscribers") as any).upsert(
        {
          email: cleanEmail,
          is_active: true,
          unsubscribed_at: null,
          subscribed_at: nowIso,
        },
        { onConflict: "email" }
      );
      error = fallbackRes.error;
    }

    if (error) {
      console.error("[Newsletter Confirm] Falha ao confirmar inscrito no Supabase:", error);
      try {
        await logAIFailure(
          "newsletter",
          "confirm_subscribe_post",
          `Falha no Supabase ao confirmar inscrição (${maskedEmail}).`,
          {
            failureReasonCode: "DATABASE_INSERT_ERROR",
            error,
            metadata: { email: maskedEmail },
          }
        );
      } catch {}

      return NextResponse.json(
        { success: false, error: "Erro interno ao confirmar sua inscrição." },
        { status: 500 }
      );
    }

    try {
      await logAISuccess(
        "newsletter",
        "confirm_subscribe_post",
        `Inscrição confirmada via Double Opt-In para ${maskedEmail}.`,
        { email: maskedEmail }
      );
    } catch {}

    return NextResponse.json({
      success: true,
      message: "🎉 Inscrição confirmada! Você receberá nosso resumo gamer todo domingo.",
    });
  } catch (error) {
    console.error("[Newsletter Confirm] Exceção inesperada:", error);
    try {
      await logAIFailure(
        "newsletter",
        "confirm_subscribe_post",
        `Exceção inesperada ao confirmar inscrição (${maskedEmail}).`,
        {
          failureReasonCode: "DATABASE_INSERT_ERROR",
          error,
          metadata: { email: maskedEmail },
        }
      );
    } catch {}

    return NextResponse.json(
      { success: false, error: "Erro interno no servidor ao confirmar a inscrição." },
      { status: 500 }
    );
  }
}
