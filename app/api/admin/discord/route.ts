import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  getDiscordSettingsAdmin,
  updateDiscordSettingsAdmin,
  getDiscordKPIsAdmin,
  getDiscordDealsHistoryAdmin,
  maskDiscordWebhookUrl,
  isValidDiscordWebhookUrl,
  resolveDiscordWebhookUrl,
  extractDiscordInviteCode,
  isValidDiscordInviteUrl,
  normalizeDiscordInviteUrl,
  resolveDiscordInviteUrl,
  recordDiscordDealsDispatchTelemetry,
  recordDiscordNewsDispatchTelemetry,
} from "@/lib/data/discord-admin";
import { getSiteUrl } from "@/lib/utils";
import {
  sendDiscordFreeGameAlert,
  sendDiscordNewsAlert,
  FreeGameDeal,
  DiscordNewsPayload,
} from "@/lib/services/discord-notifier";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { enforceAdminApiGuard, isServerAdminAuthenticated } from "@/lib/utils/admin-auth";

/**
 * GET /api/admin/discord
 * Consulta de configurações, KPIs e histórico de ofertas disparadas
 */
export async function GET(request: NextRequest) {
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || undefined;
  const page = parseInt(searchParams.get("page") || "1", 10);
  const limit = parseInt(searchParams.get("limit") || "15", 10);

  try {
    const [settings, kpis, history] = await Promise.all([
      getDiscordSettingsAdmin(),
      getDiscordKPIsAdmin(),
      getDiscordDealsHistoryAdmin({ search, page, limit }),
    ]);

    const safeSettings = {
      ...settings,
      deals_webhook_url: maskDiscordWebhookUrl(settings.deals_webhook_url),
      news_webhook_url: maskDiscordWebhookUrl(settings.news_webhook_url),
    };

    return NextResponse.json({ settings: safeSettings, kpis, history });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar dados do Discord Admin", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/discord
 * Atualiza configurações de habilitação (is_deals_enabled, is_news_enabled, motivos e webhooks)
 */
export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_discord_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const {
      is_deals_enabled,
      is_news_enabled,
      deals_disabled_reason,
      news_disabled_reason,
      invite_url,
      deals_webhook_url,
      news_webhook_url,
    } = body;

    const payload: Record<string, any> = {};

    if (typeof is_deals_enabled === "boolean") payload.is_deals_enabled = is_deals_enabled;
    if (typeof is_news_enabled === "boolean") payload.is_news_enabled = is_news_enabled;
    if (typeof deals_disabled_reason === "string")
      payload.deals_disabled_reason = deals_disabled_reason.trim();
    if (typeof news_disabled_reason === "string")
      payload.news_disabled_reason = news_disabled_reason.trim();
    if (invite_url === null) {
      payload.invite_url = null;
    } else if (typeof invite_url === "string") {
      const trimmedInvite = invite_url.trim();
      if (!trimmedInvite) {
        payload.invite_url = null;
      } else if (!isValidDiscordInviteUrl(trimmedInvite)) {
        return NextResponse.json(
          {
            error:
              "URL de convite do Discord inválida. Informe um link oficial como https://discord.gg/codigo ou https://discord.com/invite/codigo.",
          },
          { status: 400 }
        );
      } else {
        payload.invite_url = normalizeDiscordInviteUrl(trimmedInvite);
      }
    }
    if (deals_webhook_url === null) {
      payload.deals_webhook_url = null;
    } else if (typeof deals_webhook_url === "string") {
      const trimmedDeals = deals_webhook_url.trim();
      if (!trimmedDeals) {
        payload.deals_webhook_url = null;
      } else if (!isValidDiscordWebhookUrl(trimmedDeals)) {
        return NextResponse.json(
          { error: "URL de webhook de jogos grátis inválida ou mascarada. Informe uma URL completa do Discord." },
          { status: 400 }
        );
      } else {
        payload.deals_webhook_url = trimmedDeals;
      }
    }
    if (news_webhook_url === null) {
      payload.news_webhook_url = null;
    } else if (typeof news_webhook_url === "string") {
      const trimmedNews = news_webhook_url.trim();
      if (!trimmedNews) {
        payload.news_webhook_url = null;
      } else if (!isValidDiscordWebhookUrl(trimmedNews)) {
        return NextResponse.json(
          { error: "URL de webhook de Breaking News inválida ou mascarada. Informe uma URL completa do Discord." },
          { status: 400 }
        );
      } else {
        payload.news_webhook_url = trimmedNews;
      }
    }

    const result = await updateDiscordSettingsAdmin(payload);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    if ("invite_url" in payload) {
      try {
        revalidatePath("/", "layout");
      } catch {
        // Ignora caso executado fora do runtime completo de revalidação do Next.js
      }
    }

    const safeSettings = result.settings
      ? {
          ...result.settings,
          deals_webhook_url: maskDiscordWebhookUrl(result.settings.deals_webhook_url),
          news_webhook_url: maskDiscordWebhookUrl(result.settings.news_webhook_url),
        }
      : undefined;

    return NextResponse.json({
      success: true,
      message: "Configurações do Discord atualizadas com sucesso.",
      settings: safeSettings,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao atualizar configurações", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/discord
 * Executa validação ao vivo do link de convite ou disparos de teste controlados para os webhooks
 */
export async function POST(request: NextRequest) {
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const action = body?.action;

    // 0. Validação ao vivo de convite oficial na API do Discord
    if (action === "verify_invite") {
      const rlVerify = await rateLimit(request, {
        limit: 10,
        windowSeconds: 60,
        prefix: "admin_discord_verify_invite",
      });

      if (!rlVerify.success) {
        return createRateLimitResponse(
          rlVerify,
          "Limite de verificações de convite excedido (máximo 10 por minuto). Por favor, aguarde."
        );
      }

      const rawInvite = typeof body?.invite_url === "string" ? body.invite_url.trim() : "";
      let targetUrl: string;

      if (rawInvite) {
        const normalized = normalizeDiscordInviteUrl(rawInvite);
        if (!normalized) {
          return NextResponse.json(
            {
              error:
                "URL de convite do Discord inválida. Informe um link oficial como https://discord.gg/codigo ou https://discord.com/invite/codigo.",
            },
            { status: 400 }
          );
        }
        targetUrl = normalized;
      } else {
        const settings = await getDiscordSettingsAdmin();
        targetUrl = resolveDiscordInviteUrl(
          settings?.invite_url,
          process.env.NEXT_PUBLIC_DISCORD_URL
        );
      }

      const code = extractDiscordInviteCode(targetUrl);
      if (!code) {
        return NextResponse.json(
          { error: "Não foi possível extrair o código do convite do Discord." },
          { status: 400 }
        );
      }

      try {
        const discordRes = await fetch(
          `https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true&with_expiration=true`,
          {
            cache: "no-store",
            signal: AbortSignal.timeout(6000),
          }
        );

        if (discordRes.status === 404) {
          return NextResponse.json(
            {
              success: false,
              valid: false,
              normalizedUrl: targetUrl,
              code,
              error:
                "Convite inválido ou expirado no Discord (HTTP 404). Gere um novo link com expiração 'Nunca'.",
            },
            { status: 422 }
          );
        }

        if (!discordRes.ok) {
          return NextResponse.json(
            {
              success: false,
              valid: false,
              normalizedUrl: targetUrl,
              code,
              error: `A API do Discord retornou status ${discordRes.status} ao verificar o convite.`,
            },
            { status: 502 }
          );
        }

        const data = (await discordRes.json()) as {
          expires_at?: string | null;
          guild?: { name?: string | null } | null;
          channel?: { name?: string | null } | null;
          approximate_member_count?: number;
        };

        const expiresAt = data.expires_at ?? null;
        const isPermanent = expiresAt === null;
        const guildName = data.guild?.name ?? null;
        const channelName = data.channel?.name ?? null;
        const memberCount =
          typeof data.approximate_member_count === "number"
            ? data.approximate_member_count
            : null;

        const message = isPermanent
          ? `Convite permanente válido${guildName ? ` para "${guildName}"` : ""}${channelName ? ` (#${channelName})` : ""}.`
          : `Convite válido${guildName ? ` para "${guildName}"` : ""}, porém temporário (expira em ${new Date(expiresAt).toLocaleString("pt-BR")}). Recomenda-se gerar um link com expiração 'Nunca'.`;

        return NextResponse.json({
          success: true,
          valid: true,
          normalizedUrl: targetUrl,
          code,
          isPermanent,
          expiresAt,
          guildName,
          channelName,
          memberCount,
          message,
        });
      } catch (verifyErr: any) {
        return NextResponse.json(
          {
            success: false,
            valid: false,
            normalizedUrl: targetUrl,
            code,
            error: `Falha ao consultar a API do Discord: ${verifyErr?.message || "timeout ou erro de rede"}`,
          },
          { status: 502 }
        );
      }
    }

    // Rate limit para disparos de teste: Máximo de 3 disparos de teste por minuto por IP
    const rl = await rateLimit(request, {
      limit: 3,
      windowSeconds: 60,
      prefix: "admin_discord_test",
    });

    if (!rl.success) {
      return createRateLimitResponse(
        rl,
        "Limite de disparos de teste do Discord excedido (máximo 3 por minuto). Por favor, aguarde."
      );
    }

    // 1. Teste de Alerta de Jogo Grátis
    if (action === "test_deal") {
      const bodyWebhook = typeof body?.webhook_url === "string" ? body.webhook_url.trim() : "";
      if (bodyWebhook && !isValidDiscordWebhookUrl(bodyWebhook)) {
        return NextResponse.json(
          { error: "Webhook URL de teste de jogos grátis inválida ou mascarada." },
          { status: 400 }
        );
      }

      const settings = bodyWebhook ? null : await getDiscordSettingsAdmin();
      const targetWebhook =
        bodyWebhook ||
        resolveDiscordWebhookUrl(settings?.deals_webhook_url, process.env.DISCORD_WEBHOOK_FREE_GAMES);

      if (!targetWebhook) {
        return NextResponse.json(
          {
            error:
              "Webhook de jogos grátis não configurado em discord_settings (deals_webhook_url), em DISCORD_WEBHOOK_FREE_GAMES nem informado no corpo.",
          },
          { status: 400 }
        );
      }

      const siteUrl = getSiteUrl();
      const testDeal: FreeGameDeal = {
        id: "test-deal-admin",
        title: "Made By AI Games Test Edition (Steam / Epic Games)",
        worth: "$29.99",
        platforms: "PC, Steam, Epic Games Store",
        open_giveaway_url: `${siteUrl}/jogos`,
        description:
          "Esta é uma mensagem de validação de webhook enviada com sucesso a partir do Painel Administrativo (/admin/discord). Se você está lendo isso, a integração com o Discord está homologada!",
        end_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        image: "https://images.unsplash.com/photo-1612287233215-680459a0f0f5?q=80&w=1200&auto=format&fit=crop",
      };

      const result = await sendDiscordFreeGameAlert(testDeal, targetWebhook);

      if (!result.success) {
        await recordDiscordDealsDispatchTelemetry(
          "failed",
          `Falha no teste de Jogos Grátis via Painel Admin: ${result.error || "Erro desconhecido"}`
        );
        return NextResponse.json(
          { error: `Falha no envio ao Discord: ${result.error}`, details: result },
          { status: 502 }
        );
      }

      await recordDiscordDealsDispatchTelemetry(
        "success",
        `Alerta de teste de Jogos Grátis enviado via Painel Admin (Message ID: ${result.messageId || "N/A"})`
      );

      return NextResponse.json({
        success: true,
        message: "Alerta de teste de jogo grátis disparado com sucesso no Discord!",
        result,
      });
    }

    // 2. Teste de Alerta de Breaking News
    if (action === "test_news") {
      const bodyWebhook = typeof body?.webhook_url === "string" ? body.webhook_url.trim() : "";
      if (bodyWebhook && !isValidDiscordWebhookUrl(bodyWebhook)) {
        return NextResponse.json(
          { error: "Webhook URL de teste de Breaking News inválida ou mascarada." },
          { status: 400 }
        );
      }

      const settings = bodyWebhook ? null : await getDiscordSettingsAdmin();
      const targetWebhook =
        bodyWebhook ||
        resolveDiscordWebhookUrl(settings?.news_webhook_url, process.env.DISCORD_WEBHOOK_NEWS);

      if (!targetWebhook) {
        return NextResponse.json(
          {
            error:
              "Webhook de Breaking News não configurado em discord_settings (news_webhook_url), em DISCORD_WEBHOOK_NEWS nem informado no corpo.",
          },
          { status: 400 }
        );
      }

      const siteUrl = getSiteUrl();
      const testNews: DiscordNewsPayload = {
        title: "Made By AI Games • Teste de Notificação Urgente (Plantão Gamer)",
        slug: "teste-integracao-discord",
        url: siteUrl,
        tldr: [
          "Disparo controlado executado via Painel Administrativo (/admin/discord)",
          "Validação de entrega de Rich Embeds e formatação com cores neon",
          "Canal de Breaking News operacional e pronto para eventos nível 5/5",
        ],
        category: "Hardware",
        reliabilityScore: 5,
        platforms: ["PlayStation 5", "Xbox Series X", "PC", "Nintendo Switch"],
        coverImageUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=1200&auto=format&fit=crop",
      };

      const result = await sendDiscordNewsAlert(testNews, targetWebhook);

      if (!result.success) {
        await recordDiscordNewsDispatchTelemetry(
          "failed",
          `Falha no teste de Breaking News via Painel Admin: ${result.error || "Erro desconhecido"}`
        );
        return NextResponse.json(
          { error: `Falha no envio ao Discord: ${result.error}`, details: result },
          { status: 502 }
        );
      }

      await recordDiscordNewsDispatchTelemetry(
        "success",
        `Alerta de teste de Breaking News enviado via Painel Admin (Message ID: ${result.messageId || "N/A"})`
      );

      return NextResponse.json({
        success: true,
        message: "Alerta de teste de Breaking News disparado com sucesso no Discord!",
        result,
      });
    }

    return NextResponse.json(
      { error: "Ação não reconhecida. Use 'verify_invite', 'test_deal' ou 'test_news'." },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Exceção ao processar teste do Discord", details: err?.message },
      { status: 500 }
    );
  }
}
