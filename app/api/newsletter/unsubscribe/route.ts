import { NextRequest, NextResponse } from "next/server";
import {
  createAdminClient,
  hasSupabaseUrlConfig,
} from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/utils";
import {
  isAllowedSameSiteOrigin,
  maskEmailForLog,
  verifyUnsubscribeToken,
} from "@/lib/utils/security";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { logAIFailure, logAISuccess, logAITask } from "@/lib/services/logger";
import { isMissingColumnError } from "@/lib/services/newsletter-email";

export const dynamic = "force-dynamic";

/**
 * GET /api/newsletter/unsubscribe
 *
 * Endpoint Idempotente (SEM MUTAÇÃO DE ESTADO).
 * Scanners de antivírus, robôs e links de e-mails são redirecionados de forma segura
 * para a interface amigável de confirmação com os parâmetros validados.
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const rawEmail = searchParams.get("email");
  const token = searchParams.get("token") || "";
  const siteUrl = getSiteUrl();

  if (!rawEmail) {
    return NextResponse.redirect(new URL("/newsletter/unsubscribe?status=missing_email", siteUrl));
  }

  const cleanEmail = rawEmail.trim().toLowerCase();

  // Redireciona para a página amigável de confirmação com email e token
  const targetUrl = new URL("/newsletter/unsubscribe", siteUrl);
  targetUrl.searchParams.set("email", cleanEmail);
  if (token) {
    targetUrl.searchParams.set("token", token);
  }

  return NextResponse.redirect(targetUrl);
}

/**
 * POST /api/newsletter/unsubscribe
 *
 * Endpoint de Mutação Segura (Conformidade RFC 8058 & OWASP).
 * Exige token criptográfico HMAC-SHA256 gerado exclusivamente pelo servidor
 * para o e-mail do destinatário.
 */
export async function POST(request: NextRequest) {
  const siteUrl = getSiteUrl();

  // 1. Rate Limiting: Máximo de 5 tentativas por IP por minuto
  const rl = await rateLimit(request, {
    limit: 5,
    windowSeconds: 60,
    prefix: "newsletter_unsubscribe",
  });
  if (!rl.success) {
    return createRateLimitResponse(rl, "Muitas tentativas de descadastro. Por favor, aguarde.");
  }

  // 2. Proteção CSRF (Same-Site Origin Verification: apex + www)
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  if (!isAllowedSameSiteOrigin(origin, referer, siteUrl)) {
    try {
      await logAITask({
        service: "newsletter",
        action: "unsubscribe_post",
        level: "warn",
        status: "aborted",
        task_completed: false,
        failure_reason_code: "UNSUBSCRIBE_CSRF_BLOCKED",
        message: "Tentativa de descadastro bloqueada por proteção CSRF Same-Site.",
        metadata: { origin: origin || null, referer: referer || null },
      });
    } catch {}

    return NextResponse.json(
      { success: false, error: "Origem da requisição não autorizada (CSRF bloqueado)." },
      { status: 403 }
    );
  }

  // 3. Extração dos parâmetros (Suporta JSON e Form-Data / Query Params para RFC 8058 One-Click)
  let email = "";
  let token = "";

  const contentType = request.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => null);
    email = body?.email || "";
    token = body?.token || "";
  } else if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const formData = await request.formData().catch(() => null);
    if (formData) {
      email = (formData.get("email") as string) || "";
      token = (formData.get("token") as string) || "";
    }
  }

  // Fallback para query parameters se não enviado no corpo (compatibilidade RFC 8058)
  if (!email) {
    email = request.nextUrl.searchParams.get("email") || "";
  }
  if (!token) {
    token = request.nextUrl.searchParams.get("token") || "";
  }

  const cleanEmail = email.trim().toLowerCase();

  if (!cleanEmail || !token) {
    return NextResponse.json(
      { success: false, error: "E-mail e token de segurança são obrigatórios." },
      { status: 400 }
    );
  }

  const maskedEmail = maskEmailForLog(cleanEmail);

  // 4. Validação criptográfica do token assinado
  const isValidToken = verifyUnsubscribeToken(cleanEmail, token);
  if (!isValidToken) {
    console.warn(`[Newsletter Unsubscribe] Tentativa de descadastro com token inválido para: ${maskedEmail}`);
    try {
      await logAITask({
        service: "newsletter",
        action: "unsubscribe_post",
        level: "warn",
        status: "aborted",
        task_completed: false,
        failure_reason_code: "UNSUBSCRIBE_INVALID_TOKEN",
        message: `Tentativa de descadastro rejeitada por token HMAC inválido (${maskedEmail}).`,
        metadata: { email: maskedEmail },
      });
    } catch {}

    return NextResponse.json(
      {
        success: false,
        error: "Token de cancelamento inválido, expirado ou assinatura de segurança incorreta.",
      },
      { status: 403 }
    );
  }

  // 5. Execução da mutação estritamente com service_role (sem fallback para anon e sem mock em produção)
  const allowOfflineMock =
    process.env.NODE_ENV !== "production" && !hasSupabaseUrlConfig();
  if (allowOfflineMock) {
    return NextResponse.json({
      success: true,
      message: "Descadastro simulado com sucesso (Supabase offline).",
      mock: true,
    });
  }

  const supabase = createAdminClient();
  if (!supabase) {
    try {
      await logAIFailure(
        "newsletter",
        "unsubscribe_post",
        `Cliente administrativo Supabase indisponível durante descadastro (${maskedEmail}).`,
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
    let { data: updatedRows, error } = await (supabase.from("newsletter_subscribers") as any)
      .update({
        is_active: false,
        unsubscribed_at: nowIso,
        status: "unsubscribed",
      })
      .eq("email", cleanEmail)
      .select("id");

    if (error && isMissingColumnError(error)) {
      const fallbackRes = await (supabase.from("newsletter_subscribers") as any)
        .update({
          is_active: false,
          unsubscribed_at: nowIso,
        })
        .eq("email", cleanEmail)
        .select("id");
      updatedRows = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) {
      console.error("[Newsletter Unsubscribe] Falha ao atualizar assinante no Supabase:", error);
      try {
        await logAIFailure(
          "newsletter",
          "unsubscribe_post",
          `Falha no Supabase ao cancelar inscrição (${maskedEmail}).`,
          {
            failureReasonCode: "DATABASE_INSERT_ERROR",
            error,
            metadata: { email: maskedEmail },
          }
        );
      } catch {}

      return NextResponse.json(
        { success: false, error: "Erro interno ao atualizar registro de inscrição." },
        { status: 500 }
      );
    }

    if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
      try {
        await logAITask({
          service: "newsletter",
          action: "unsubscribe_post",
          level: "warn",
          status: "skipped",
          task_completed: true,
          message: `Solicitação de descadastro idempotente para e-mail não encontrado (${maskedEmail}).`,
          metadata: { email: maskedEmail, updated_rows: 0 },
        });
      } catch {}
    } else {
      try {
        await logAISuccess(
          "newsletter",
          "unsubscribe_post",
          `Descadastro confirmado com sucesso para ${maskedEmail}.`,
          { email: maskedEmail, updated_rows: updatedRows.length }
        );
      } catch {}
    }

    return NextResponse.json({
      success: true,
      message: "Sua inscrição foi cancelada com sucesso. Você não receberá mais os resumos semanais.",
    });
  } catch (error: any) {
    console.error("[Newsletter Unsubscribe] Exceção inesperada:", error);
    try {
      await logAIFailure(
        "newsletter",
        "unsubscribe_post",
        `Exceção inesperada ao processar cancelamento (${maskedEmail}).`,
        {
          failureReasonCode: "DATABASE_INSERT_ERROR",
          error,
          metadata: { email: maskedEmail },
        }
      );
    } catch {}

    return NextResponse.json(
      { success: false, error: "Erro interno no servidor ao processar o cancelamento." },
      { status: 500 }
    );
  }
}
