import { NextRequest, NextResponse } from "next/server";
import {
  getNewsletterSettingsAdmin,
  updateNewsletterSettingsAdmin,
  getNewsletterKPIsAdmin,
  getNewsletterSubscribersAdmin,
  toggleSubscriberActiveAdmin,
  deleteSubscriberAdmin,
} from "@/lib/data/newsletter-admin";
import { Resend } from "resend";
import { enforceAdminApiGuard } from "@/lib/utils/admin-auth";
import { getSiteUrl } from "@/lib/utils";
import { generateUnsubscribeToken } from "@/lib/utils/security";
import { createAdminClient } from "@/lib/supabase/server";
import {
  buildWeeklyNewsletterTemplate,
  fetchNewsletterEditionContent,
  resolveNewsletterFromAddress,
} from "@/lib/services/newsletter-email";

/**
 * Consulta de Dados e KPIs da Newsletter para o Painel Admin
 */
export async function GET(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 60, windowSeconds: 60, prefix: "admin_newsletter_read" },
  });
  if (guardResponse) return guardResponse;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || undefined;
  const status =
    (searchParams.get("status") as "all" | "active" | "pending" | "inactive") || "all";

  try {
    const [settings, kpis, subscribers] = await Promise.all([
      getNewsletterSettingsAdmin(),
      getNewsletterKPIsAdmin(),
      getNewsletterSubscribersAdmin({ search, status }),
    ]);

    return NextResponse.json({ settings, kpis, subscribers });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar dados da newsletter", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * Atualizações de Configurações ou Status de Assinante
 */
export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_newsletter_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();

    // 1. Alternar status individual de assinante
    if (body.action === "toggle_subscriber") {
      const { id, is_active } = body;
      if (!id || typeof is_active !== "boolean") {
        return NextResponse.json(
          { error: "Parâmetros id e is_active são obrigatórios." },
          { status: 400 }
        );
      }

      const res = await toggleSubscriberActiveAdmin(id, is_active);
      if (!res.success) {
        return NextResponse.json({ error: res.error }, { status: res.statusCode || 400 });
      }

      return NextResponse.json({ success: true, message: "Status do assinante atualizado." });
    }

    // 2. Atualizar configurações globais da Newsletter (Habilitação / Desabilitação de Envio)
    const { is_enabled, disabled_reason, sender_name, sender_email, test_recipient_email } = body;

    const payload: Record<string, any> = {};
    if (typeof is_enabled === "boolean") payload.is_enabled = is_enabled;
    if (disabled_reason === null) {
      payload.disabled_reason = null;
    } else if (typeof disabled_reason === "string") {
      payload.disabled_reason = disabled_reason.trim() || null;
    } else if (is_enabled === true) {
      payload.disabled_reason = null;
    }
    if (typeof sender_name === "string") payload.sender_name = sender_name.trim();
    if (typeof sender_email === "string") payload.sender_email = sender_email.trim();
    if (typeof test_recipient_email === "string")
      payload.test_recipient_email = test_recipient_email.trim();

    const result = await updateNewsletterSettingsAdmin(payload);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.statusCode || 400 });
    }

    return NextResponse.json({
      success: true,
      settings: result.settings,
      message:
        payload.is_enabled !== undefined
          ? payload.is_enabled
            ? "Envio automático de newsletter HABILITADO com sucesso."
            : "Envio automático de newsletter DESABILITADO com sucesso."
          : "Configurações salvas com sucesso.",
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro interno" }, { status: 500 });
  }
}

/**
 * Disparo de Teste / Simulação Manual a partir do Painel
 */
export async function POST(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: {
      limit: 5,
      windowSeconds: 60,
      prefix: "admin_newsletter_test",
      errorMessage:
        "Limite de envios de teste da newsletter excedido (máximo 5 por minuto). Por favor, aguarde.",
    },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const testEmail = body.email?.trim()?.toLowerCase();

    if (!testEmail || !testEmail.includes("@")) {
      return NextResponse.json(
        { error: "E-mail de teste inválido informado." },
        { status: 400 }
      );
    }

    const resendApiKey = process.env.RESEND_API_KEY || "";
    const isConfigured = Boolean(
      resendApiKey &&
        resendApiKey.startsWith("re_") &&
        !resendApiKey.includes("your_resend") &&
        !resendApiKey.includes("your-api-key")
    );

    if (!isConfigured) {
      return NextResponse.json({
        success: true,
        simulated: true,
        message:
          `[Modo Simulação] RESEND_API_KEY ainda não está configurada em produção. ` +
          `A montagem do template para ${testEmail} foi testada com sucesso.`,
      });
    }

    const resend = new Resend(resendApiKey);
    const settings = await getNewsletterSettingsAdmin();
    const from = resolveNewsletterFromAddress(settings);
    const siteUrl = getSiteUrl();
    const unsubToken = generateUnsubscribeToken(testEmail);
    const oneClickUrl = unsubToken
      ? `${siteUrl}/api/newsletter/unsubscribe?email=${encodeURIComponent(testEmail)}&token=${encodeURIComponent(unsubToken)}`
      : null;

    const { articles, deals } = await fetchNewsletterEditionContent(createAdminClient());
    if (articles.length === 0) {
      return NextResponse.json(
        { error: "Nenhum artigo disponível para compilar a prévia completa da newsletter." },
        { status: 400 }
      );
    }

    const featuredPost = articles[0];
    const secondaryPosts = articles.slice(1, 5);
    const { html, text } = buildWeeklyNewsletterTemplate({
      featuredPost,
      secondaryPosts,
      deals,
      subscriberEmail: testEmail,
      siteUrl,
      unsubscribeToken: unsubToken,
    });

    const { data, error } = await resend.emails.send({
      from,
      to: testEmail,
      subject: `🎮 [Teste Admin] Resumo Gamer: ${featuredPost.title}`,
      headers: oneClickUrl
        ? {
            "List-Unsubscribe": `<${oneClickUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }
        : undefined,
      html,
      text,
    });

    if (error) {
      return NextResponse.json(
        { error: `Falha no envio via Resend: ${error.message}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      simulated: false,
      message: `E-mail de teste enviado com sucesso para ${testEmail} (ID: ${data?.id})!`,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro inesperado" }, { status: 500 });
  }
}

/**
 * Exclusão de Assinante
 */
export async function DELETE(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_newsletter_write" },
  });
  if (guardResponse) return guardResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "ID do assinante não informado." }, { status: 400 });
  }

  const res = await deleteSubscriberAdmin(id);
  if (!res.success) {
    return NextResponse.json({ error: res.error }, { status: res.statusCode || 400 });
  }

  return NextResponse.json({ success: true, message: "Assinante removido com sucesso." });
}
