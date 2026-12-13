import { NextRequest, NextResponse } from "next/server";
import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseClientConfig,
} from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/utils";
import {
  isAllowedSameSiteOrigin,
  isBlockedTestEmail,
  maskEmailForLog,
} from "@/lib/utils/security";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { logAIFailure, logAISuccess, logAITask } from "@/lib/services/logger";

export const dynamic = "force-dynamic";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const UNIFORM_SUCCESS_MESSAGE =
  "🎉 Inscrição confirmada! Você receberá nosso resumo gamer todo domingo.";

/**
 * Endpoint de Inscrição na Newsletter Gamer
 * Rota: POST /api/newsletter/subscribe
 * Body: { email: string }
 */
export async function POST(request: NextRequest) {
  const siteUrl = getSiteUrl();

  // Rate Limit: 3 inscrições por IP por minuto (60s)
  const rl = await rateLimit(request, {
    limit: 3,
    windowSeconds: 60,
    prefix: "newsletter_subscribe",
  });

  if (!rl.success) {
    return createRateLimitResponse(
      rl,
      "Muitas tentativas de inscrição a partir deste IP. Por favor, aguarde antes de tentar novamente."
    );
  }

  // Proteção CSRF Same-Site (aceita chamadas sem Origin/Referer para compatibilidade)
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  if (!isAllowedSameSiteOrigin(origin, referer, siteUrl)) {
    return NextResponse.json(
      { success: false, error: "Origem da requisição não autorizada." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);

    if (!body || typeof body.email !== "string") {
      return NextResponse.json(
        { success: false, error: "Endereço de e-mail é obrigatório." },
        { status: 400 }
      );
    }

    // Proteção Anti-Spam (Honeypot): robôs e scrapers automatizados preenchem campos invisíveis.
    // Descarte Silencioso (Silent Discard): retorna sucesso simulado sem gravar no banco de dados nem disparar e-mails.
    const honeypot = body.website_url_hp || body.hp;
    if (typeof honeypot === "string" && honeypot.trim().length > 0) {
      console.warn(
        `[Newsletter Subscribe] Bot detectado via honeypot field ("${honeypot.trim().slice(0, 50)}"). Descarte silencioso executado.`
      );
      return NextResponse.json(
        {
          success: true,
          message: UNIFORM_SUCCESS_MESSAGE,
        },
        { status: 200 }
      );
    }

    const cleanEmail = body.email.trim().toLowerCase();

    // Validação de formato e tamanho
    if (!cleanEmail || cleanEmail.length > 255 || !EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json(
        { success: false, error: "Por favor, insira um e-mail válido (ex: gamer@dominio.com)." },
        { status: 400 }
      );
    }

    // Bloqueia domínios reservados para testes (RFC 2606 / testes internos)
    if (isBlockedTestEmail(cleanEmail)) {
      const masked = maskEmailForLog(cleanEmail);
      try {
        await logAITask({
          service: "newsletter",
          action: "subscribe_post",
          level: "warn",
          status: "aborted",
          task_completed: false,
          failure_reason_code: "SUBSCRIBE_BLOCKED_DOMAIN",
          message: `Inscrição rejeitada por uso de domínio de teste reservado (${masked}).`,
          metadata: { email: masked },
        });
      } catch {}

      return NextResponse.json(
        {
          success: false,
          error: "Por favor, utilize um endereço de e-mail pessoal ou corporativo válido.",
        },
        { status: 400 }
      );
    }

    const maskedEmail = maskEmailForLog(cleanEmail);
    const hasAnySupabase = hasSupabaseClientConfig() || hasSupabaseAdminConfig();

    // Fallback amigável se Supabase não estiver configurado em ambiente local de teste
    if (!hasAnySupabase) {
      console.warn("[Newsletter Subscribe] Supabase não configurado. Simulando inscrição em mock local:", maskedEmail);
      return NextResponse.json(
        {
          success: true,
          message: UNIFORM_SUCCESS_MESSAGE,
          mock: true,
        },
        { status: 200 }
      );
    }

    // Exige service_role explicitamente (sem fallback silencioso para anon key)
    const supabase = createAdminClient();
    if (!supabase) {
      try {
        await logAIFailure(
          "newsletter",
          "subscribe_post",
          `Cliente administrativo Supabase indisponível durante inscrição (${maskedEmail}).`,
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

    // 1. Verifica se o e-mail já existe na base
    const { data, error: selectError } = await supabase
      .from("newsletter_subscribers")
      .select("id, is_active")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (selectError) {
      console.error("[Newsletter Subscribe] Erro ao consultar inscrito:", selectError);
      try {
        await logAIFailure(
          "newsletter",
          "subscribe_post",
          `Erro ao consultar base de inscritos (${maskedEmail}).`,
          {
            failureReasonCode: "DATABASE_INSERT_ERROR",
            error: selectError,
            metadata: { email: maskedEmail },
          }
        );
      } catch {}

      return NextResponse.json(
        { success: false, error: "Falha ao verificar inscrição. Tente novamente mais tarde." },
        { status: 500 }
      );
    }

    const existing = data as unknown as { id: string; is_active: boolean } | null;

    // 2. Trata caso já inscrito (resposta uniforme contra enumeração de e-mails)
    if (existing) {
      if (existing.is_active) {
        return NextResponse.json(
          {
            success: true,
            message: UNIFORM_SUCCESS_MESSAGE,
          },
          { status: 200 }
        );
      }

      // Reativa inscrição previamente cancelada
      const { error: updateError } = await (supabase.from("newsletter_subscribers") as any)
        .update({
          is_active: true,
          unsubscribed_at: null,
          subscribed_at: new Date().toISOString(),
        })
        .eq("id", existing.id);

      if (updateError) {
        console.error("[Newsletter Subscribe] Erro ao reativar inscrito:", updateError);
        try {
          await logAIFailure(
            "newsletter",
            "subscribe_post",
            `Falha ao reativar inscrição (${maskedEmail}).`,
            {
              failureReasonCode: "DATABASE_INSERT_ERROR",
              error: updateError,
              metadata: { email: maskedEmail },
            }
          );
        } catch {}

        return NextResponse.json(
          { success: false, error: "Falha ao reativar inscrição. Tente novamente." },
          { status: 500 }
        );
      }

      try {
        await logAISuccess(
          "newsletter",
          "subscribe_post",
          `Inscrição reativada para ${maskedEmail}.`,
          { email: maskedEmail, reactivated: true }
        );
      } catch {}

      return NextResponse.json(
        {
          success: true,
          message: UNIFORM_SUCCESS_MESSAGE,
        },
        { status: 200 }
      );
    }

    // 3. Cadastra novo assinante
    const { error: insertError } = await (supabase.from("newsletter_subscribers") as any)
      .insert({
        email: cleanEmail,
        is_active: true,
        subscribed_at: new Date().toISOString(),
      });

    if (insertError) {
      console.error("[Newsletter Subscribe] Erro ao salvar novo inscrito:", insertError);
      try {
        await logAIFailure(
          "newsletter",
          "subscribe_post",
          `Erro ao salvar novo inscrito (${maskedEmail}).`,
          {
            failureReasonCode: "DATABASE_INSERT_ERROR",
            error: insertError,
            metadata: { email: maskedEmail },
          }
        );
      } catch {}

      return NextResponse.json(
        { success: false, error: "Não foi possível concluir sua inscrição. Tente novamente." },
        { status: 500 }
      );
    }

    try {
      await logAISuccess(
        "newsletter",
        "subscribe_post",
        `Novo assinante cadastrado: ${maskedEmail}.`,
        { email: maskedEmail, reactivated: false }
      );
    } catch {}

    return NextResponse.json(
      {
        success: true,
        message: UNIFORM_SUCCESS_MESSAGE,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[Newsletter Subscribe] Erro inesperado:", error);
    try {
      await logAIFailure(
        "newsletter",
        "subscribe_post",
        "Exceção inesperada no endpoint de inscrição da newsletter.",
        {
          failureReasonCode: "DATABASE_INSERT_ERROR",
          error,
        }
      );
    } catch {}

    return NextResponse.json(
      { success: false, error: "Ocorreu um erro interno. Tente novamente em instantes." },
      { status: 500 }
    );
  }
}
