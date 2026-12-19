/**
 * ==============================================================================
 * PROJETO: Made By AI Games (Fase 4 - Bot de Alertas & Notificações Discord)
 * MÓDULO: lib/services/discord-notifier.ts via Webhooks de Alta Resiliência
 * ==============================================================================
 *
 * Suporta despacho serverless/cron sem necessidade de WebSocket contínuo 24/7.
 * Trata nativamente:
 *  - Rich Embeds estilizados para Jogos Grátis e Breaking News
 *  - ActionRow com Link Buttons (style 5) e fallback inline em markdown
 *  - Rate-limiting (HTTP 429 com retry_after)
 *  - Fallback automático caso o webhook rejeite componentes interativos
 */

import { getSiteUrl, isValidImageUrl } from "../utils";
import { isValidDiscordWebhookUrl, resolveDiscordWebhookUrl } from "../data/discord-admin";
import { logAITask, logSocialDispatch } from "./logger";
import { FailureReasonCode } from "@/types/database";

// ==============================================================================
// TIPAGEM OFICIAL DISCORD WEBHOOK API
// ==============================================================================

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbedFooter {
  text: string;
  icon_url?: string;
}

export interface DiscordEmbedImage {
  url: string;
}

export interface DiscordEmbedAuthor {
  name: string;
  url?: string;
  icon_url?: string;
}

export interface DiscordEmbed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  author?: DiscordEmbedAuthor;
  footer?: DiscordEmbedFooter;
  image?: DiscordEmbedImage;
  thumbnail?: DiscordEmbedImage;
  timestamp?: string;
}

export interface DiscordButtonComponent {
  type: 2; // Button
  style: 5; // Link button
  label: string;
  url: string;
  emoji?: {
    name?: string;
    id?: string;
  };
}

export interface DiscordActionRowComponent {
  type: 1; // ActionRow
  components: DiscordButtonComponent[];
}

export interface DiscordWebhookPayload {
  content?: string;
  username?: string;
  avatar_url?: string;
  embeds?: DiscordEmbed[];
  components?: DiscordActionRowComponent[];
}

export interface DiscordSendResult {
  success: boolean;
  messageId?: string;
  skipped?: boolean;
  error?: string;
  rateLimited?: boolean;
  statusCode?: number;
  failureReasonCode?: FailureReasonCode;
}

// ==============================================================================
// INTERFACES DE DOMÍNIO
// ==============================================================================

export interface FreeGameDeal {
  id: number | string;
  title: string;
  worth?: string;
  thumbnail?: string;
  image?: string;
  description?: string;
  instructions?: string;
  open_giveaway_url: string;
  published_date?: string;
  type?: string;
  platforms?: string;
  end_date?: string;
  users?: number;
  status?: string;
  gamerpower_url?: string;
}

export interface DiscordNewsPayload {
  title: string;
  slug: string;
  url: string;
  tldr?: string[] | string;
  excerpt?: string | null;
  category?: string;
  coverImageUrl?: string | null;
  isRumor?: boolean;
  reliabilityScore?: number;
  platforms?: string[];
  sourceName?: string;
}

// ==============================================================================
// CONSTANTES VISUAIS
// ==============================================================================

const DISCORD_COLORS = {
  FREE_GAME_EMERALD: 0x10b981, // Verde esmeralda gamer (RGB: 16, 185, 129)
  BREAKING_NEWS_RED: 0xdc2626, // Vermelho alerta urgente (RGB: 220, 38, 38)
  RUMOR_AMBER: 0xf59e0b, // Âmbar de atenção para rumores (RGB: 245, 158, 11)
  BLURPLE: 0x5865f2, // Azul oficial Discord
};

const DEFAULT_AVATARS = {
  DEALS: "https://images.unsplash.com/photo-1612287233215-680459a0f0f5?q=80&w=200&auto=format&fit=crop",
  NEWS: "https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=200&auto=format&fit=crop",
};

// ==============================================================================
// FUNÇÕES AUXILIARES DE FORMATAÇÃO
// ==============================================================================

/**
 * Higieniza o título da oferta removendo sufixos redundantes como "Giveaway" ou "(Steam)"
 */
export function sanitizeDealTitle(title: string): string {
  if (!title) return "Jogo Gratuito";
  return title
    .replace(/\s*Giveaway\s*$/i, "")
    .replace(/\s*\((Steam|Epic Games|GOG|Ubisoft|IndieGala|Prime|Origin|EA)\)\s*$/i, "")
    .trim();
}

/**
 * Formata o valor comercial original de forma atraente
 */
export function formatDealPrice(worth?: string | null): string {
  if (!worth || worth.trim() === "N/A" || worth.trim() === "$0.00") {
    return "🔥 **100% GRÁTIS!**";
  }

  const cleanWorth = worth.trim();
  return `De ~~${cleanWorth}~~ por **GRÁTIS!** 🏷️`;
}

/**
 * Formata a data limite da oferta para o fuso brasileiro (BRT) ou retorna aviso amigável
 */
export function formatExpiryDate(endDate?: string | null): string {
  if (!endDate || endDate.trim() === "N/A") {
    return "⏳ Tempo limitado / Até esgotarem as chaves";
  }

  try {
    const parsed = new Date(endDate.replace(" ", "T"));
    if (isNaN(parsed.getTime())) {
      return "⏳ Tempo limitado";
    }

    const day = String(parsed.getDate()).padStart(2, "0");
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const year = parsed.getFullYear();
    const hours = String(parsed.getHours()).padStart(2, "0");
    const minutes = String(parsed.getMinutes()).padStart(2, "0");

    return `📅 Até ${day}/${month}/${year} às ${hours}:${minutes} (ou até durar o estoque)`;
  } catch {
    return "⏳ Tempo limitado";
  }
}

/**
 * Normaliza a lista de marcadores do TL;DR
 */
function normalizeBullets(tldr?: string[] | string): string[] {
  if (!tldr) return [];
  if (Array.isArray(tldr)) {
    return tldr.map((b) => b.replace(/^[•▪\-\*]\s*/, "").trim()).filter(Boolean);
  }
  return tldr
    .split(/\n|•|▪|-/)
    .map((b) => b.replace(/^[•▪\-\*]\s*/, "").trim())
    .filter((b) => b.length > 5);
}

// ==============================================================================
// MOTOR DE EXECUÇÃO DE WEBHOOKS
// ==============================================================================

/**
 * Despacha um payload para um webhook do Discord com suporte a retries, rate limits e fallback
 */
export async function executeDiscordWebhook(
  webhookUrl: string | undefined,
  payload: DiscordWebhookPayload,
  options: { maxRetries?: number; timeoutMs?: number; allowComponents?: boolean } = {}
): Promise<DiscordSendResult> {
  const { maxRetries = 2, timeoutMs = 10000, allowComponents = true } = options;

  if (!webhookUrl || !webhookUrl.trim() || webhookUrl.includes("example_webhook_url")) {
    console.warn("  ℹ️ [DiscordNotifier] Webhook URL não informada. Disparo ignorado.");
    return { success: false, skipped: true, error: "Webhook URL não configurada" };
  }

  const trimmedUrl = webhookUrl.trim();
  if (!isValidDiscordWebhookUrl(trimmedUrl)) {
    console.warn(`  ⚠️ [DiscordNotifier] URL de webhook inválida: ${trimmedUrl.slice(0, 35)}...`);
    return {
      success: false,
      error: "Formato de Webhook URL inválido",
      statusCode: 400,
      failureReasonCode: "DISCORD_BAD_REQUEST_400",
    };
  }

  // Clona payload para permitir mutação segura em caso de fallback
  const bodyPayload: DiscordWebhookPayload = { ...payload };
  if (!allowComponents) {
    delete bodyPayload.components;
  }

  // URL com query param wait=true para receber o objeto Message criado como resposta
  const targetUrl = trimmedUrl.includes("?")
    ? `${trimmedUrl}&wait=true`
    : `${trimmedUrl}?wait=true`;

  let attempt = 0;

  while (attempt <= maxRetries) {
    attempt++;

    try {
      const response = await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      // 1. Sucesso (HTTP 200 ou 204)
      if (response.ok) {
        let messageId: string | undefined;
        try {
          const data = await response.json();
          messageId = data?.id;
        } catch {
          // 204 No Content não tem body
        }
        return { success: true, messageId, statusCode: response.status };
      }

      // 2. Tratamento de Rate-Limit (HTTP 429)
      if (response.status === 429) {
        const data = await response.json().catch(() => ({}));
        const retryAfterSec = Number(data?.retry_after) || 2;
        const waitMs = Math.min(Math.ceil(retryAfterSec * 1000) + 500, 10000);

        console.warn(
          `  ⏳ [DiscordNotifier] Rate-limit atingido (HTTP 429). Aguardando ${waitMs}ms antes de tentar novamente... (Tentativa ${attempt}/${maxRetries + 1})`
        );

        if (attempt <= maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }

        return {
          success: false,
          rateLimited: true,
          statusCode: 429,
          failureReasonCode: "DISCORD_RATE_LIMITED",
          error: `Discord rate-limit excedido após retries (retry_after: ${retryAfterSec}s)`,
        };
      }

      // 3. Fallback para erro 400 em componentes
      // Se a requisição falhar com 400 e tiver components, tenta novamente sem os componentes
      if (response.status === 400 && bodyPayload.components && bodyPayload.components.length > 0) {
        console.warn(
          "  ⚠️ [DiscordNotifier] Discord rejeitou 'components' no webhook (HTTP 400). Tentando fallback apenas com Embeds..."
        );
        delete bodyPayload.components;
        continue;
      }

      // 4. Outros erros HTTP
      const errText = await response.text().catch(() => "");
      console.error(
        `  ❌ [DiscordNotifier] Erro HTTP ${response.status} ao disparar webhook: ${errText.slice(0, 200)}`
      );

      let failureReasonCode: FailureReasonCode = "DISCORD_WEBHOOK_ERROR";
      if (response.status === 400) failureReasonCode = "DISCORD_BAD_REQUEST_400";
      else if (response.status === 404) failureReasonCode = "DISCORD_NOT_FOUND_404";
      else if (response.status === 429) failureReasonCode = "DISCORD_RATE_LIMITED";

      return {
        success: false,
        statusCode: response.status,
        failureReasonCode,
        error: `HTTP ${response.status}: ${errText.slice(0, 100)}`,
      };
    } catch (err: any) {
      console.error(
        `  ❌ [DiscordNotifier] Falha de conexão ao enviar webhook (Tentativa ${attempt}): ${err?.message || err}`
      );

      if (attempt <= maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
        continue;
      }

      return {
        success: false,
        failureReasonCode: "DISCORD_WEBHOOK_ERROR",
        error: err?.message || String(err),
      };
    }
  }

  return {
    success: false,
    failureReasonCode: "DISCORD_WEBHOOK_ERROR",
    error: "Número máximo de tentativas de reenvio excedido",
  };
}

// ==============================================================================
// DISPARADOR: ALERTAS DE JOGOS GRÁTIS
// ==============================================================================

/**
 * Envia um alerta estilizado de jogo gratuito para o canal do Discord
 */
export async function sendDiscordFreeGameAlert(
  deal: FreeGameDeal,
  customWebhookUrl?: string | null
): Promise<DiscordSendResult> {
  const webhookUrl =
    customWebhookUrl !== undefined
      ? customWebhookUrl ?? undefined
      : resolveDiscordWebhookUrl(undefined, process.env.DISCORD_WEBHOOK_FREE_GAMES) || undefined;
  const siteUrl = getSiteUrl();

  const cleanTitle = sanitizeDealTitle(deal.title);
  const formattedPrice = formatDealPrice(deal.worth);
  const formattedExpiry = formatExpiryDate(deal.end_date);
  const platform = deal.platforms || "PC / Multiplataforma";
  const portalDealsUrl = `${siteUrl}/jogos`;
  const highResImage = deal.image || deal.thumbnail;

  console.log(`\n🎁 [DiscordNotifier] Preparando alerta de Jogo Grátis: "${cleanTitle}"`);

  // Monta campos ricos do Embed
  const fields: DiscordEmbedField[] = [
    {
      name: "🎮 Plataforma",
      value: `**${platform}**`,
      inline: true,
    },
    {
      name: "💰 Preço Original",
      value: formattedPrice,
      inline: true,
    },
    {
      name: "⏰ Resgate Até",
      value: formattedExpiry,
      inline: false,
    },
  ];

  // Descrição persuasiva com links markdown nativos de fallback
  const description = [
    deal.description ? `> *${deal.description.slice(0, 250).trim()}...*` : "",
    "",
    `🎁 **[Clique aqui para resgatar na loja oficial](${deal.open_giveaway_url})**`,
    `🌐 **[Confira mais ofertas no Made By AI Games](${portalDealsUrl})**`,
  ]
    .filter(Boolean)
    .join("\n");

  // Rich Embed Principal
  const embed: DiscordEmbed = {
    title: `🚨 JOGO GRÁTIS: ${cleanTitle}`,
    url: deal.open_giveaway_url,
    description: description,
    color: DISCORD_COLORS.FREE_GAME_EMERALD,
    fields: fields,
    footer: {
      text: "Made By AI Games • Alertas Automáticos de Jogos Grátis",
      icon_url: DEFAULT_AVATARS.DEALS,
    },
    timestamp: new Date().toISOString(),
  };

  if (isValidImageUrl(highResImage)) {
    embed.image = { url: highResImage! };
  }

  // Componentes interativos: ActionRow com Link Buttons
  const components: DiscordActionRowComponent[] = [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 5,
          label: "Resgatar na Loja 🎁",
          url: deal.open_giveaway_url,
        },
        {
          type: 2,
          style: 5,
          label: "Ver no Made By AI Games 🌐",
          url: portalDealsUrl,
        },
      ],
    },
  ];

  const payload: DiscordWebhookPayload = {
    username: "Made By AI Games Deals Bot",
    avatar_url: DEFAULT_AVATARS.DEALS,
    embeds: [embed],
    components: components,
  };

  const result = await executeDiscordWebhook(webhookUrl, payload);

  if (result.success) {
    console.log(`  ✅ [DiscordNotifier] Alerta de "${cleanTitle}" postado com sucesso no Discord!`);
    await logSocialDispatch(
      "discord",
      "success",
      `Alerta de Jogo Grátis "${cleanTitle}" postado com sucesso no Discord (Message ID: ${result.messageId || "N/A"})`,
      {
        deal_id: deal.id,
        title: cleanTitle,
        platform,
        worth: deal.worth,
        message_id: result.messageId || null,
      },
      undefined,
      { action: "free_game_alert" }
    );
  } else if (result.skipped) {
    console.log(`  ⏭️ [DiscordNotifier] Alerta de "${cleanTitle}" ignorado (Webhook não configurado).`);
    await logSocialDispatch(
      "discord",
      "skipped",
      `Alerta de Jogo Grátis "${cleanTitle}" ignorado (Webhook deals_webhook_url / DISCORD_WEBHOOK_FREE_GAMES não configurado)`,
      { deal_id: deal.id, title: cleanTitle },
      undefined,
      { action: "free_game_alert" }
    );
  } else {
    console.error(`  ❌ [DiscordNotifier] Falha ao postar alerta de "${cleanTitle}": ${result.error}`);
    await logAITask({
      service: "social_discord",
      action: "free_game_alert",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: result.failureReasonCode || "DISCORD_WEBHOOK_ERROR",
      message: `Falha ao postar alerta de jogo grátis "${cleanTitle}" no Discord: ${result.error}`,
      error: result.error,
      metadata: {
        deal_id: deal.id,
        title: cleanTitle,
        platform,
        status_code: result.statusCode || null,
      },
      is_retryable: result.rateLimited === true || (result.statusCode !== 400 && result.statusCode !== 404),
    });
  }

  return result;
}

// ==============================================================================
// DISPARADOR: BREAKING NEWS (NOTÍCIAS URGENTES IMPACTO 5/5)
// ==============================================================================

/**
 * Envia um alerta de Breaking News para o canal de notícias prioritárias do Discord
 */
export async function sendDiscordNewsAlert(
  post: DiscordNewsPayload,
  customWebhookUrl?: string | null
): Promise<DiscordSendResult> {
  const webhookUrl =
    customWebhookUrl !== undefined
      ? customWebhookUrl ?? undefined
      : resolveDiscordWebhookUrl(undefined, process.env.DISCORD_WEBHOOK_NEWS) || undefined;
  const siteUrl = getSiteUrl();

  const fullPostUrl = post.url.startsWith("http")
    ? post.url
    : `${siteUrl}/noticias/${post.slug}`;

  console.log(`\n🚨 [DiscordNotifier] Preparando alerta de Breaking News: "${post.title}"`);

  const bullets = normalizeBullets(post.tldr);
  const bulletsText = bullets.length > 0
    ? bullets.map((b) => `▪️ ${b}`).join("\n")
    : post.excerpt || "Confira todos os detalhes completos desta revelação na matéria.";

  const prefix = post.isRumor ? "🚨 [RUMOR BOMBA]" : "🔥 [BREAKING NEWS]";
  const embedColor = post.isRumor ? DISCORD_COLORS.RUMOR_AMBER : DISCORD_COLORS.BREAKING_NEWS_RED;

  const fields: DiscordEmbedField[] = [];

  if (post.category) {
    fields.push({
      name: "🏷️ Categoria",
      value: `**${post.category}**`,
      inline: true,
    });
  }

  if (post.platforms && post.platforms.length > 0) {
    fields.push({
      name: "🎮 Plataformas",
      value: post.platforms.join(", "),
      inline: true,
    });
  }

  if (post.reliabilityScore) {
    fields.push({
      name: "🛡️ Confiabilidade da Fonte",
      value: `${"⭐".repeat(Math.min(5, Math.max(1, post.reliabilityScore)))} (${post.reliabilityScore}/5)`,
      inline: true,
    });
  }

  const description = [
    `**${post.title}**`,
    "",
    bulletsText,
    "",
    `🔗 **[Clique aqui para ler a matéria completa com exclusividade no Made By AI Games](${fullPostUrl})**`,
  ].join("\n");

  const embed: DiscordEmbed = {
    title: `${prefix} ${post.title.slice(0, 180)}`,
    url: fullPostUrl,
    description: description,
    color: embedColor,
    fields: fields.length > 0 ? fields : undefined,
    footer: {
      text: "Made By AI Games • Jornalismo Gamer em Tempo Real",
      icon_url: DEFAULT_AVATARS.NEWS,
    },
    timestamp: new Date().toISOString(),
  };

  if (isValidImageUrl(post.coverImageUrl)) {
    embed.image = { url: post.coverImageUrl! };
  }

  const components: DiscordActionRowComponent[] = [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 5,
          label: "Ler Matéria Completa 🎮",
          url: fullPostUrl,
        },
      ],
    },
  ];

  const payload: DiscordWebhookPayload = {
    username: "Made By AI Games Plantão Gamer",
    avatar_url: DEFAULT_AVATARS.NEWS,
    embeds: [embed],
    components: components,
  };

  const result = await executeDiscordWebhook(webhookUrl, payload);

  if (result.success) {
    console.log(`  ✅ [DiscordNotifier] Notícia urgente enviada ao Discord com sucesso!`);
    await logSocialDispatch(
      "discord",
      "success",
      `Notícia urgente "${post.title}" enviada ao Discord com sucesso (Message ID: ${result.messageId || "N/A"})`,
      {
        slug: post.slug,
        title: post.title,
        category: post.category,
        is_rumor: post.isRumor,
        message_id: result.messageId || null,
      },
      undefined,
      { action: "breaking_news_alert" }
    );
  } else if (result.skipped) {
    console.log(`  ⏭️ [DiscordNotifier] Notícia urgente ignorada (Webhook news_webhook_url / DISCORD_WEBHOOK_NEWS não configurado).`);
    await logSocialDispatch(
      "discord",
      "skipped",
      `Notícia urgente "${post.title}" ignorada (Webhook news_webhook_url / DISCORD_WEBHOOK_NEWS não configurado)`,
      { slug: post.slug, title: post.title },
      undefined,
      { action: "breaking_news_alert" }
    );
  } else {
    console.error(`  ❌ [DiscordNotifier] Falha ao enviar notícia urgente ao Discord: ${result.error}`);
    await logAITask({
      service: "social_discord",
      action: "breaking_news_alert",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: result.failureReasonCode || "DISCORD_WEBHOOK_ERROR",
      message: `Falha ao enviar notícia urgente "${post.title}" ao Discord: ${result.error}`,
      error: result.error,
      metadata: {
        slug: post.slug,
        title: post.title,
        category: post.category,
        status_code: result.statusCode || null,
      },
      is_retryable: result.rateLimited === true || (result.statusCode !== 400 && result.statusCode !== 404),
    });
  }

  return result;
}

// ==============================================================================
// DISPARADOR: BOLETIM DIÁRIO EM PODCAST
// ==============================================================================

export interface DiscordPodcastPayload {
  episodeNumber: number;
  title: string;
  slug: string;
  url: string;
  summary: string;
  highlights: string[];
  durationFormatted: string;
  coverImageUrl?: string | null;
  spotifyUrl?: string | null;
}

/**
 * Envia anúncio de novo episódio do podcast no canal de notícias do Discord
 * com botões diretos para ouvir no portal e no Spotify (quando disponível).
 */
export async function sendDiscordPodcastAlert(
  episode: DiscordPodcastPayload,
  customWebhookUrl?: string | null
): Promise<DiscordSendResult> {
  const webhookUrl =
    customWebhookUrl !== undefined
      ? customWebhookUrl ?? undefined
      : resolveDiscordWebhookUrl(undefined, process.env.DISCORD_WEBHOOK_NEWS) || undefined;
  const siteUrl = getSiteUrl();
  const fullEpisodeUrl = episode.url.startsWith("http")
    ? episode.url
    : `${siteUrl}/podcast/${episode.slug}`;
  const validSpotifyUrl =
    episode.spotifyUrl && /^https:\/\/open\.spotify\.com\//i.test(episode.spotifyUrl)
      ? episode.spotifyUrl
      : null;

  const bulletsText = episode.highlights
    .filter(Boolean)
    .slice(0, 4)
    .map((b) => `▪️ ${b}`)
    .join("\n");

  const embed: DiscordEmbed = {
    title: `🎙️ Ep. #${episode.episodeNumber} — ${episode.title.slice(0, 175)}`,
    url: fullEpisodeUrl,
    description: [
      episode.summary.trim(),
      bulletsText ? `\n**Destaques da edição:**\n${bulletsText}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    color: 0x1db954,
    fields: [
      { name: "⏱️ Duração", value: episode.durationFormatted, inline: true },
      { name: "📻 Formato", value: "Boletim Diário IA", inline: true },
    ],
    footer: {
      text: "Made By AI Games • Podcast Diário",
      icon_url: DEFAULT_AVATARS.NEWS,
    },
    timestamp: new Date().toISOString(),
  };

  if (isValidImageUrl(episode.coverImageUrl)) {
    embed.thumbnail = { url: episode.coverImageUrl! };
  }

  const buttons: DiscordButtonComponent[] = [
    {
      type: 2,
      style: 5,
      label: "Ouvir no Portal 🎧",
      url: fullEpisodeUrl,
    },
  ];
  if (validSpotifyUrl) {
    buttons.push({
      type: 2,
      style: 5,
      label: "Abrir no Spotify",
      url: validSpotifyUrl,
    });
  }

  const result = await executeDiscordWebhook(webhookUrl, {
    username: "Made By AI Games Podcast",
    avatar_url: DEFAULT_AVATARS.NEWS,
    embeds: [embed],
    components: [{ type: 1, components: buttons }],
  });

  if (result.success) {
    await logSocialDispatch(
      "discord",
      "success",
      `Episódio de podcast Ep. #${episode.episodeNumber} divulgado no Discord`,
      { slug: episode.slug, episode_number: episode.episodeNumber, message_id: result.messageId || null },
      undefined,
      { action: "podcast_episode_alert" }
    );
  } else if (result.skipped) {
    await logSocialDispatch(
      "discord",
      "skipped",
      `Anúncio de podcast Ep. #${episode.episodeNumber} ignorado (Webhook ausente)`,
      { slug: episode.slug, episode_number: episode.episodeNumber },
      undefined,
      { action: "podcast_episode_alert" }
    );
  } else {
    await logAITask({
      service: "social_discord",
      action: "podcast_episode_alert",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: result.failureReasonCode || "DISCORD_WEBHOOK_ERROR",
      message: `Falha ao divulgar podcast Ep. #${episode.episodeNumber} no Discord: ${result.error}`,
      error: result.error,
      metadata: { slug: episode.slug, episode_number: episode.episodeNumber },
      is_retryable: result.rateLimited === true,
    });
  }

  return result;
}
