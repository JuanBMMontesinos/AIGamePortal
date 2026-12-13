import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseClientConfig,
} from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/utils";
import {
  generateSubscribeConfirmToken,
  isAllowedSameSiteOrigin,
  isBlockedTestEmail,
  maskEmailForLog,
  verifyUnsubscribeToken,
} from "@/lib/utils/security";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { logAIFailure, logAISuccess, logAITask } from "@/lib/services/logger";
import {
  buildDoubleOptInEmailTemplate,
  isMissingColumnError,
  resolveNewsletterFromAddress,
} from "@/lib/services/newsletter-email";

export const dynamic = "force-dynamic";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const DOUBLE_OPT_IN_MESSAGE =
  "📩 Quase lá! Enviamos um link de confirmação para o seu e-mail. Clique nele para ativar sua inscrição.";
const REACTIVATED_MESSAGE =
  "🎉 Bem-vindo de volta! Sua inscrição foi reativada com sucesso.";

function isResendConfigured(apiKey: string): boolean {
  return Boolean(
    apiKey &&
      apiKey.startsWith("re_") &&
      !apiKey.includes("your_resend") &&
      !apiKey.includes("your-api-key")
  );
}

/**
 * Endpoint de Inscrição na Newsletter Gamer (com Double Opt-In e proteção contra reativação forçada)
 * Rota: POST /api/newsletter/subscribe
 * Body: { email: string, unsubscribeToken?: string }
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

    // Proteção Anti-Spam (Honeypot): descarte silencioso sem gravar no banco nem disparar e-mails
    const honeypot = body.website_url_hp || body.hp;
    if (typeof honeypot === "string" && honeypot.trim().length > 0) {
      console.warn(
        `[Newsletter Subscribe] Bot detectado via honeypot field ("${honeypot.trim().slice(0, 50)}"). Descarte silencioso executado.`
      );
      return NextResponse.json(
        {
          success: true,
          requiresConfirmation: true,
          message: DOUBLE_OPT_IN_MESSAGE,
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
    const rawUnsubToken =
      typeof body.unsubscribeToken === "string" ? body.unsubscribeToken.trim() : "";

    // =========================================================================
    // CAMINHO A: Reativação imediata autenticada via tela de Unsubscribe
    // =========================================================================
    if (rawUnsubToken) {
      if (!verifyUnsubscribeToken(cleanEmail, rawUnsubToken)) {
        return NextResponse.json(
          { success: false, error: "Token de reativação inválido ou expirado." },
          { status: 403 }
        );
      }

      if (!hasAnySupabase) {
        return NextResponse.json(
          {
            success: true,
            reactivated: true,
            requiresConfirmation: false,
            mock: true,
            message: REACTIVATED_MESSAGE,
          },
          { status: 200 }
        );
      }

      const supabase = createAdminClient();
      if (!supabase) {
        try {
          await logAIFailure(
            "newsletter",
            "subscribe_post",
            `Cliente administrativo Supabase indisponível durante reativação (${maskedEmail}).`,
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

      const nowIso = new Date().toISOString();
      let { error: reactivateError } = await (supabase.from("newsletter_subscribers") as any)
        .update({
          is_active: true,
          unsubscribed_at: null,
          subscribed_at: nowIso,
          status: "confirmed",
          confirmed_at: nowIso,
        })
        .eq("email", cleanEmail);

      if (reactivateError && isMissingColumnError(reactivateError)) {
        const fallbackRes = await (supabase.from("newsletter_subscribers") as any)
          .update({
            is_active: true,
            unsubscribed_at: null,
            subscribed_at: nowIso,
          })
          .eq("email", cleanEmail);
        reactivateError = fallbackRes.error;
      }

      if (reactivateError) {
        console.error("[Newsletter Subscribe] Erro ao reativar inscrito:", reactivateError);
        try {
          await logAIFailure(
            "newsletter",
            "subscribe_post",
            `Falha ao reativar inscrição (${maskedEmail}).`,
            {
              failureReasonCode: "DATABASE_INSERT_ERROR",
              error: reactivateError,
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
          `Inscrição reativada com token autenticado para ${maskedEmail}.`,
          { email: maskedEmail, reactivated: true }
        );
      } catch {}

      return NextResponse.json(
        {
          success: true,
          reactivated: true,
          requiresConfirmation: false,
          message: REACTIVATED_MESSAGE,
        },
        { status: 200 }
      );
    }

    // =========================================================================
    // CAMINHO B: Inscrição pública via formulário (Double Opt-In obrigatório)
    // =========================================================================
    // Rate Limit secundário por e-mail (2 envios a cada 5 minutos por endereço)
    const emailRl = await rateLimit(request, {
      limit: 2,
      windowSeconds: 300,
      prefix: "newsletter_confirm_email",
      identifier: cleanEmail,
    });
    if (!emailRl.success) {
      return createRateLimitResponse(
        emailRl,
        "Já enviamos um link de confirmação recentemente para este e-mail. Verifique sua caixa de entrada ou spam."
      );
    }

    if (!hasAnySupabase) {
      console.warn(
        "[Newsletter Subscribe] Supabase não configurado. Simulando Double Opt-In em mock local:",
        maskedEmail
      );
      return NextResponse.json(
        {
          success: true,
          requiresConfirmation: true,
          message: DOUBLE_OPT_IN_MESSAGE,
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

    // 1. Consulta estado atual do e-mail
    const { data, error: selectError } = await supabase
      .from("newsletter_subscribers")
      .select("id, is_active, unsubscribed_at")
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

    const existing = data as unknown as {
      id: string;
      is_active: boolean;
      unsubscribed_at: string | null;
    } | null;

    // 2. Se já está confirmado/ativo, não reenvia spam e retorna resposta uniforme anti-enumeração
    if (existing?.is_active) {
      return NextResponse.json(
        {
          success: true,
          requiresConfirmation: true,
          message: DOUBLE_OPT_IN_MESSAGE,
        },
        { status: 200 }
      );
    }

    // 3. Gera token HMAC-SHA256 de confirmação Double Opt-In (validade 48h)
    const confirmData = generateSubscribeConfirmToken(cleanEmail);
    if (!confirmData) {
      try {
        await logAIFailure(
          "newsletter",
          "subscribe_post",
          `Segredo HMAC ausente ao gerar token Double Opt-In (${maskedEmail}).`,
          {
            failureReasonCode: "UNSUBSCRIBE_SECRET_MISSING",
            metadata: { email: maskedEmail },
          }
        );
      } catch {}

      return NextResponse.json(
        { success: false, error: "Serviço de confirmação temporariamente indisponível." },
        { status: 503 }
      );
    }

    const confirmUrl = `${siteUrl}/newsletter/confirm?email=${encodeURIComponent(
      cleanEmail
    )}&token=${encodeURIComponent(confirmData.token)}&exp=${confirmData.expiresAt}`;

    // Carrega remetente unificado de newsletter_settings
    const { data: settingsRow } = await supabase
      .from("newsletter_settings")
      .select("sender_name, sender_email")
      .eq("id", "default")
      .maybeSingle();

    const fromAddress = resolveNewsletterFromAddress(settingsRow as any);
    const resendApiKey = (process.env.RESEND_API_KEY || "").trim();

    if (isResendConfigured(resendApiKey)) {
      const resend = new Resend(resendApiKey);
      const { html, text } = buildDoubleOptInEmailTemplate({
        subscriberEmail: cleanEmail,
        confirmUrl,
        siteUrl,
        expiresHours: 48,
      });

      const { error: resendError } = await resend.emails.send({
        from: fromAddress,
        to: cleanEmail,
        subject: "📩 Confirme sua inscrição na Newsletter • Made By AI Games",
        html,
        text,
      });

      if (resendError) {
        console.error("[Newsletter Subscribe] Erro ao enviar confirmação Resend:", resendError);
        try {
          await logAIFailure(
            "newsletter",
            "subscribe_double_opt_in_sent",
            `Falha na Resend ao enviar confirmação Double Opt-In (${maskedEmail}): ${resendError.message}`,
            {
              failureReasonCode: "RESEND_BATCH_ERROR",
              error: resendError.message,
              metadata: { email: maskedEmail },
            }
          );
        } catch {}

        return NextResponse.json(
          { success: false, error: "Não foi possível enviar o e-mail de confirmação. Tente novamente." },
          { status: 502 }
        );
      }
    } else if (process.env.NODE_ENV === "production") {
      try {
        await logAIFailure(
          "newsletter",
          "subscribe_double_opt_in_sent",
          `RESEND_API_KEY não configurada em produção ao tentar enviar Double Opt-In (${maskedEmail}).`,
          {
            failureReasonCode: "RESEND_KEY_MISSING",
            metadata: { email: maskedEmail },
          }
        );
      } catch {}

      return NextResponse.json(
        { success: false, error: "Serviço de envio de e-mail temporariamente indisponível." },
        { status: 503 }
      );
    } else {
      console.warn(
        `[Newsletter Subscribe] RESEND_API_KEY ausente em dev. Link Double Opt-In para ${maskedEmail}: ${confirmUrl}`
      );
    }

    // 4. Persiste no banco sem ativar automaticamente (protege opt-out existente!)
    const nowIso = new Date().toISOString();
    if (!existing) {
      let { error: insertError } = await (supabase.from("newsletter_subscribers") as any).insert({
        email: cleanEmail,
        is_active: false,
        unsubscribed_at: null,
        subscribed_at: nowIso,
        status: "pending",
        confirmation_sent_at: nowIso,
      });

      if (insertError && isMissingColumnError(insertError)) {
        const fallbackInsert = await (supabase.from("newsletter_subscribers") as any).insert({
          email: cleanEmail,
          is_active: false,
          unsubscribed_at: null,
          subscribed_at: nowIso,
        });
        insertError = fallbackInsert.error;
      }

      if (insertError) {
        console.error("[Newsletter Subscribe] Erro ao salvar pendente:", insertError);
        try {
          await logAIFailure(
            "newsletter",
            "subscribe_post",
            `Erro ao salvar inscrição pendente (${maskedEmail}).`,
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
    } else {
      // Registro pendente ou previamente descadastrado: NÃO altera is_active nem unsubscribed_at!
      const { error: touchError } = await (supabase.from("newsletter_subscribers") as any)
        .update({ confirmation_sent_at: nowIso })
        .eq("id", existing.id);

      if (touchError && !isMissingColumnError(touchError)) {
        console.warn("[Newsletter Subscribe] Aviso ao atualizar confirmation_sent_at:", touchError.message);
      }
    }

    try {
      await logAISuccess(
        "newsletter",
        "subscribe_double_opt_in_sent",
        `E-mail de confirmação Double Opt-In enviado para ${maskedEmail}.`,
        { email: maskedEmail, existing_opt_out: Boolean(existing?.unsubscribed_at) }
      );
    } catch {}

    return NextResponse.json(
      {
        success: true,
        requiresConfirmation: true,
        message: DOUBLE_OPT_IN_MESSAGE,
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
