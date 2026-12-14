import { TwitterApi } from "twitter-api-v2";
import { isValidImageUrl } from "../utils";
import {
  getSocialSettingsAdmin,
  recordSocialDispatchTelemetry,
  resolveInstagramCredentials,
  resolveTelegramCredentials,
} from "../data/social-admin";
import { logAITask, logSocialDispatch } from "./logger";
import { FailureReasonCode, SocialSettings } from "@/types/database";

// ============================================================================
// TIPAGEM & INTERFACES
// ============================================================================

export interface SocialArticlePayload {
  title: string;
  slug: string;
  url: string;
  tldr: string[] | string;
  category: string;
  coverImageUrl?: string | null;
  isRumor?: boolean;
  reliabilityScore?: number;
  platforms?: string[];
}

export interface SocialCopy {
  telegram: string;
  twitter: string;
  instagram: string;
  hook: string;
  bullets: string[];
  hashtags: string[];
}

export interface ChannelPublishResult {
  success: boolean;
  messageId?: string | number;
  tweetId?: string;
  postId?: string;
  error?: string;
  skipped?: boolean;
}

export interface SocialPublishResult {
  telegram: ChannelPublishResult;
  twitter: ChannelPublishResult;
  instagram: ChannelPublishResult;
}

// ============================================================================
// CONFIGURAÇÕES E HASHTAGS POR PLATAFORMA/CATEGORIA
// ============================================================================

const CATEGORY_HASHTAGS: Record<string, string[]> = {
  playstation: ["#PlayStation", "#PS5", "#Games", "#Gaming"],
  xbox: ["#Xbox", "#XboxSeriesX", "#GamePass", "#Games"],
  nintendo: ["#Nintendo", "#NintendoSwitch", "#Games", "#Gaming"],
  "pc-gaming": ["#PCGaming", "#Steam", "#PCGamer", "#Games"],
  geral: ["#Games", "#Gaming", "#NoticiasGames", "#Gamer"],
};

// ============================================================================
// UTILITÁRIOS DE TEXTO & SANITIZAÇÃO
// ============================================================================

/**
 * Escapa caracteres HTML para garantir compatibilidade estrita com a Telegram Bot API (parse_mode: 'HTML')
 */
export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Calcula o comprimento visível de uma mensagem HTML do Telegram após remoção de tags e decodificação de entidades.
 */
export function getTelegramVisibleLength(html: string): number {
  const withoutTags = html.replace(/<[^>]+>/g, "");
  return withoutTags.replace(/&(amp|lt|gt|quot|#39);/gi, "x").length;
}

/**
 * Trunca uma string HTML do Telegram preservando integridade das tags abertas e respeitando o limite visível.
 */
export function truncateTelegramCaption(html: string, maxVisibleChars = 1024): string {
  if (!html || getTelegramVisibleLength(html) <= maxVisibleChars) {
    return html;
  }

  const targetChars = Math.max(0, maxVisibleChars - 3);
  const tokens = html.match(/<[^>]+>|&(amp|lt|gt|quot|#39);|./gis) || [];
  const openTags: string[] = [];
  let visibleCount = 0;
  let result = "";
  let truncated = false;

  for (const token of tokens) {
    if (token.startsWith("<") && token.endsWith(">")) {
      const closingMatch = token.match(/^<\/([a-z0-9]+)/i);
      const openingMatch = token.match(/^<([a-z0-9]+)(?:\s|>)/i);
      if (closingMatch) {
        const tag = closingMatch[1].toLowerCase();
        const idx = openTags.lastIndexOf(tag);
        if (idx !== -1) openTags.splice(idx, 1);
      } else if (openingMatch && !token.endsWith("/>")) {
        openTags.push(openingMatch[1].toLowerCase());
      }
      result += token;
      continue;
    }

    if (visibleCount + 1 > targetChars) {
      truncated = true;
      break;
    }

    result += token;
    visibleCount += 1;
  }

  if (truncated) {
    result = result.trimEnd() + "...";
  }

  for (let i = openTags.length - 1; i >= 0; i--) {
    result += `</${openTags[i]}>`;
  }

  return result;
}

interface TelegramCopyInput {
  title: string;
  bullets: string[];
  url: string;
  hashtagsLine: string;
  isRumor?: boolean;
  maxVisibleChars?: number;
}

/**
 * Constrói a copy HTML do Telegram respeitando o limite de 1024 caracteres visíveis do sendPhoto
 * antes de envolver textos em tags HTML.
 */
export function buildTelegramCopy(input: TelegramCopyInput): string {
  const { title, bullets, url, hashtagsLine, isRumor = false, maxVisibleChars = 1024 } = input;
  const cleanTitle = title.trim();
  const safeDisplayUrl = escapeTelegramHtml(url.replace(/^https?:\/\//, ""));
  const safeHref = escapeTelegramHtml(url);
  const safeLinkLine = `🔗 <a href="${safeHref}">${safeDisplayUrl}</a>`;
  const safeHashtagsLine = hashtagsLine.trim() ? escapeTelegramHtml(hashtagsLine.trim()) : "";

  const formatMessage = (titleText: string, bulletList: string[]): string => {
    const safeHook = isRumor
      ? `🚨 <b>[RUMOR] ${escapeTelegramHtml(titleText)}</b>`
      : `🎮 <b>${escapeTelegramHtml(titleText)}</b>`;
    const safeBullets = bulletList
      .filter(Boolean)
      .map((b) => `▪️ ${escapeTelegramHtml(b)}`)
      .join("\n");

    return [safeHook, safeBullets, safeLinkLine, safeHashtagsLine].filter(Boolean).join("\n\n");
  };

  // Tentativa 1: Título completo + todos os bullets
  let candidate = formatMessage(cleanTitle, bullets);
  if (getTelegramVisibleLength(candidate) <= maxVisibleChars) {
    return candidate;
  }

  // Tentativa 2: Encurtar bullets progressivamente
  if (bullets.length > 0) {
    const shortenedBullets = bullets.map((b) =>
      b.length > 140 ? `${b.slice(0, 137).trim()}...` : b
    );
    candidate = formatMessage(cleanTitle, shortenedBullets);
    if (getTelegramVisibleLength(candidate) <= maxVisibleChars) {
      return candidate;
    }

    // Tentativa 3: Manter apenas 1 bullet curto
    const singleBullet =
      bullets[0].length > 160 ? `${bullets[0].slice(0, 157).trim()}...` : bullets[0];
    candidate = formatMessage(cleanTitle, [singleBullet]);
    if (getTelegramVisibleLength(candidate) <= maxVisibleChars) {
      return candidate;
    }
  }

  // Tentativa 4: Sem bullets (Hook + Link + Hashtags)
  candidate = formatMessage(cleanTitle, []);
  if (getTelegramVisibleLength(candidate) <= maxVisibleChars) {
    return candidate;
  }

  // Tentativa 5: Truncar o título cru antes do escaping/tags para preservar link e hashtags
  const baseOverhead = getTelegramVisibleLength(formatMessage("", []));
  const availableForTitle = Math.max(20, maxVisibleChars - baseOverhead - 3);
  const truncatedTitle =
    cleanTitle.length > availableForTitle
      ? `${cleanTitle.slice(0, availableForTitle).trim()}...`
      : cleanTitle;
  candidate = formatMessage(truncatedTitle, []);

  if (getTelegramVisibleLength(candidate) <= maxVisibleChars) {
    return candidate;
  }

  return truncateTelegramCaption(candidate, maxVisibleChars);
}

/**
 * Normaliza e seleciona 2 bullet points ultra-resumidos a partir do TL;DR
 */
export function extractKeyBullets(tldr: string[] | string, maxBullets = 2): string[] {
  let list: string[] = [];

  if (Array.isArray(tldr)) {
    list = tldr;
  } else if (typeof tldr === "string") {
    list = tldr
      .split(/\n|•|▪|-/)
      .map((item) => item.trim())
      .filter((item) => item.length > 5);
  }

  return list
    .map((item) => item.replace(/^[•▪\-\*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, maxBullets);
}

/**
 * Seleciona 3 a 4 hashtags temáticas adequadas para a categoria e contexto do artigo
 */
export function resolveHashtags(category: string, isRumor = false, platforms: string[] = []): string[] {
  const normCategory = (category || "geral").toLowerCase().trim();
  const baseTags = [...(CATEGORY_HASHTAGS[normCategory] || CATEGORY_HASHTAGS.geral)];

  // Se houver menção explícita de plataformas nos metadados, enriquecer hashtags
  if (platforms && Array.isArray(platforms)) {
    const platformTags = platforms
      .map((p) => p.replace(/[^a-zA-Z0-9]/g, ""))
      .filter(Boolean)
      .map((p) => `#${p}`);

    for (const tag of platformTags) {
      if (!baseTags.includes(tag) && baseTags.length < 4) {
        baseTags.splice(2, 0, tag);
      }
    }
  }

  // Se for rumor, inclui #Rumor estrategicamente
  if (isRumor) {
    if (!baseTags.includes("#Rumor")) {
      baseTags.splice(1, 0, "#Rumor");
    }
  }

  return baseTags.slice(0, 4);
}

// ============================================================================
// GERADOR DE COPY DE REDES SOCIAIS (SOCIAL COPYWRITER)
// ============================================================================

/**
 * Gera copies otimizadas e engajadoras para Telegram (HTML rica) e X/Twitter (<= 280 caracteres)
 */
export function generateSocialCopy(payload: SocialArticlePayload): SocialCopy {
  const { title, tldr, category, url, isRumor = false, platforms = [] } = payload;

  const rawBullets = extractKeyBullets(tldr, 2);
  const hashtags = resolveHashtags(category, isRumor, platforms);
  const hashtagsLine = hashtags.join(" ");

  // 1. Gancho forte com emojis gamers
  const emoji = isRumor ? "🚨 [RUMOR]" : "🎮";
  const rawHook = `${emoji} ${title.trim()}`;

  // --------------------------------------------------------------------------
  // A. Formatação para Telegram (HTML rica, limite de 1024 caracteres na legenda)
  // --------------------------------------------------------------------------
  const telegramCopy = buildTelegramCopy({
    title,
    bullets: rawBullets,
    url,
    hashtagsLine,
    isRumor,
  });

  // --------------------------------------------------------------------------
  // B. Formatação para X (Twitter) — Limite Estrito de 280 Caracteres
  // --------------------------------------------------------------------------
  // Twitter conta URLs como 23 caracteres (t.co wrap).
  // Para máxima segurança, garantimos que tanto o comprimento bruto quanto o
  // comprimento ponderado pelo t.co fiquem dentro da margem de 280 chars.
  const twitterCopy = buildTwitterCopy({
    hook: rawHook,
    bullets: rawBullets,
    url,
    hashtagsLine,
  });

  // --------------------------------------------------------------------------
  // C. Formatação para Instagram (Legenda limpa com gancho, bullets e CTA)
  // --------------------------------------------------------------------------
  const bulletsInstagram = rawBullets.map((b) => `▪️ ${b}`).join("\n");
  const instagramCopy = [
    rawHook,
    "",
    bulletsInstagram,
    "",
    `🔗 Leia a matéria completa no Made By AI Games: ${url}`,
    "",
    hashtagsLine,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    telegram: telegramCopy,
    twitter: twitterCopy,
    instagram: instagramCopy,
    hook: rawHook,
    bullets: rawBullets,
    hashtags,
  };
}

/**
 * Constrói a copy do Twitter respeitando estritamente o limite de 280 caracteres
 */
interface TwitterCopyInput {
  hook: string;
  bullets: string[];
  url: string;
  hashtagsLine: string;
}

export function buildTwitterCopy(input: TwitterCopyInput): string {
  const { hook, bullets, url, hashtagsLine } = input;
  const TCO_URL_LENGTH = 23;
  const MAX_LIMIT = 280;

  function calculateTwitterLength(text: string): number {
    // Substitui a URL pelo tamanho fixo de 23 caracteres do t.co
    const replaced = text.replace(url, "x".repeat(TCO_URL_LENGTH));
    return replaced.length;
  }

  // Tentativa 1: Hook completo + 2 bullets compactos + URL + Hashtags
  const formattedBullets = bullets.map((b) => `▪️ ${b}`).join("\n");
  let candidate = `${hook}\n\n${formattedBullets}\n\n👉 ${url}\n\n${hashtagsLine}`.trim();

  if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
    return candidate;
  }

  // Tentativa 2: Encurtar cada bullet point para no máximo 60 caracteres
  const shortenedBullets = bullets
    .map((b) => (b.length > 58 ? `${b.slice(0, 55).trim()}...` : b))
    .map((b) => `▪️ ${b}`)
    .join("\n");

  candidate = `${hook}\n\n${shortenedBullets}\n\n👉 ${url}\n\n${hashtagsLine}`.trim();
  if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
    return candidate;
  }

  // Tentativa 3: Manter apenas 1 bullet point
  if (bullets.length > 0) {
    const singleBullet = bullets[0].length > 70 ? `${bullets[0].slice(0, 67).trim()}...` : bullets[0];
    candidate = `${hook}\n\n▪️ ${singleBullet}\n\n👉 ${url}\n\n${hashtagsLine}`.trim();
    if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
      return candidate;
    }
  }

  // Tentativa 4: Sem bullets (apenas Hook + URL + Hashtags)
  candidate = `${hook}\n\n👉 ${url}\n\n${hashtagsLine}`.trim();
  if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
    return candidate;
  }

  // Tentativa 5: Truncar o gancho/título para caber com URL e Hashtags
  // Estrutura fixa: "... \n\n👉 " + 23 + "\n\n" + hashtagsLine
  const fixedLength = 4 + 4 + TCO_URL_LENGTH + 2 + hashtagsLine.length;
  const maxHookLength = Math.max(20, MAX_LIMIT - fixedLength - 4);
  const truncatedHook = `${hook.slice(0, maxHookLength).trim()}...`;

  return `${truncatedHook}\n\n👉 ${url}\n\n${hashtagsLine}`.trim();
}

// ============================================================================
// ============================================================================
// AUXILIARES DE ERRO E PARSE DO TELEGRAM
// ============================================================================

function parseTelegramFailure(errMsg: string): { reasonCode: FailureReasonCode; isRetryable: boolean } {
  const lower = errMsg.toLowerCase();
  if (
    lower.includes("parse") ||
    lower.includes("entity") ||
    lower.includes("tag") ||
    lower.includes("html") ||
    lower.includes("can't parse")
  ) {
    return { reasonCode: "TELEGRAM_PARSE_ERROR", isRetryable: false };
  }
  if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborterror")) {
    return { reasonCode: "TELEGRAM_TIMEOUT_ERROR", isRetryable: true };
  }
  if (
    lower.includes("bot was blocked") ||
    lower.includes("chat not found") ||
    lower.includes("user is deactivated") ||
    lower.includes("chat_id is empty") ||
    lower.includes("forbidden") ||
    lower.includes("unauthorized")
  ) {
    return { reasonCode: "TELEGRAM_BLOCKED_ERROR", isRetryable: false };
  }
  return { reasonCode: "TELEGRAM_PARSE_ERROR", isRetryable: true };
}

// ============================================================================
// ENVIO TELEGRAM (BOT API)
// ============================================================================

/**
 * Envia publicação para canal ou grupo do Telegram com imagem e botão inline
 */
export async function sendToTelegram(
  payload: SocialArticlePayload,
  copy: string,
  preloadedSettings?: SocialSettings
): Promise<ChannelPublishResult> {
  const settings = preloadedSettings ?? (await getSocialSettingsAdmin());
  if (!settings.is_telegram_enabled) {
    const reason = settings.telegram_disabled_reason || "Envio para o Telegram pausado pelo administrador no painel /admin/redes";
    console.log(`  ℹ️ [SocialPublisher:Telegram] ${reason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("telegram", "skipped", reason);
    await logSocialDispatch("telegram", "skipped", reason, { disabled_by_admin: true });
    return { success: false, skipped: true, error: reason };
  }

  const { botToken: token, chatId, missingFields } = resolveTelegramCredentials();

  if (!token || !chatId) {
    const reason = `Credenciais do Telegram não configuradas (${missingFields.join(" e ")} ausentes). Disparo pulado.`;
    console.warn(`  ℹ️ [SocialPublisher:Telegram] ${reason}`);
    await recordSocialDispatchTelemetry("telegram", "skipped", "Credenciais do Telegram ausentes");
    await logSocialDispatch("telegram", "skipped", reason, { missing_credentials: true, missing_fields: missingFields }, undefined, "TELEGRAM_NOT_CONFIGURED");
    return { success: false, skipped: true, error: "Credenciais do Telegram ausentes" };
  }

  const safePhotoCaption = truncateTelegramCaption(copy, 1024);

  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: "Ler Matéria Completa 🎮",
          url: payload.url,
        },
      ],
    ],
  };

  const hasValidImage = isValidImageUrl(payload.coverImageUrl);

  // Tentativa 1: Enviar foto com legenda caso haja imagem de capa válida
  if (hasValidImage && payload.coverImageUrl) {
    try {
      const photoEndpoint = `https://api.telegram.org/bot${token}/sendPhoto`;
      const res = await fetch(photoEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          photo: payload.coverImageUrl,
          caption: safePhotoCaption,
          parse_mode: "HTML",
          reply_markup: replyMarkup,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        const msgId = data.result?.message_id;
        console.log(`  ✈️ [SocialPublisher:Telegram] Foto publicada com sucesso! (Message ID: ${msgId})`);
        await recordSocialDispatchTelemetry("telegram", "success", `Foto postada com sucesso (Message ID: ${msgId})`);
        await logSocialDispatch("telegram", "success", `Foto publicada com sucesso no Telegram (Message ID: ${msgId})`, {
          message_id: msgId,
          title: payload.title,
          slug: payload.slug,
          type: "photo",
        });
        return { success: true, messageId: msgId };
      } else {
        const errDesc = data.description || `HTTP ${res.status}`;
        console.warn(
          `  ⚠️ [SocialPublisher:Telegram] sendPhoto falhou (${errDesc}). Tentando fallback sendMessage...`
        );
      }
    } catch (photoErr: any) {
      console.warn(
        `  ⚠️ [SocialPublisher:Telegram] Erro de rede em sendPhoto: ${photoErr?.message || photoErr}. Tentando fallback sendMessage...`
      );
    }
  }

  // Tentativa 2 / Fallback: Enviar como mensagem de texto
  try {
    const textEndpoint = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetch(textEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: copy,
        parse_mode: "HTML",
        disable_web_page_preview: false,
        reply_markup: replyMarkup,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data.ok) {
      const msgId = data.result?.message_id;
      console.log(`  ✈️ [SocialPublisher:Telegram] Mensagem publicada com sucesso! (Message ID: ${msgId})`);
      await recordSocialDispatchTelemetry("telegram", "success", `Mensagem postada com sucesso (Message ID: ${msgId})`);
      await logSocialDispatch("telegram", "success", `Mensagem publicada com sucesso no Telegram (Message ID: ${msgId})`, {
        message_id: msgId,
        title: payload.title,
        slug: payload.slug,
        type: "text",
      });
      return { success: true, messageId: msgId };
    } else {
      const errMsg = data.description || `HTTP ${res.status}`;
      const { reasonCode, isRetryable } = parseTelegramFailure(errMsg);
      console.error(`  ❌ [SocialPublisher:Telegram] Erro ao enviar mensagem: ${errMsg}`);
      await recordSocialDispatchTelemetry("telegram", "failed", errMsg);
      await logAITask({
        service: "social_telegram",
        action: "publish_post",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: reasonCode,
        message: `Erro ao enviar para Telegram: ${errMsg}`,
        error: errMsg,
        metadata: { title: payload.title, slug: payload.slug, chatId },
        is_retryable: isRetryable,
      });
      return { success: false, error: errMsg };
    }
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    const { reasonCode, isRetryable } = parseTelegramFailure(errMsg);
    console.error(`  ❌ [SocialPublisher:Telegram] Exceção na requisição: ${errMsg}`);
    await recordSocialDispatchTelemetry("telegram", "failed", errMsg);
    await logAITask({
      service: "social_telegram",
      action: "publish_post",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: reasonCode,
      message: `Exceção na requisição Telegram: ${errMsg}`,
      error: err,
      metadata: { title: payload.title, slug: payload.slug, chatId },
      is_retryable: isRetryable,
    });
    return { success: false, error: errMsg };
  }
}

// ============================================================================
// ENVIO X (TWITTER API V2)
// ============================================================================

/**
 * Envia tweet via twitter-api-v2 com credenciais OAuth 1.0a User Context
 */
export async function sendToTwitter(
  payload: SocialArticlePayload,
  copy: string,
  preloadedSettings?: SocialSettings
): Promise<ChannelPublishResult> {
  const settings = preloadedSettings ?? (await getSocialSettingsAdmin());
  if (!settings.is_twitter_enabled) {
    const reason = settings.twitter_disabled_reason || "Envio para o X/Twitter pausado pelo administrador no painel /admin/redes";
    console.log(`  ℹ️ [SocialPublisher:Twitter] ${reason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("twitter", "skipped", reason);
    await logSocialDispatch("x", "skipped", reason, { disabled_by_admin: true });
    return { success: false, skipped: true, error: reason };
  }

  const appKey = process.env.TWITTER_API_KEY?.trim();
  const appSecret = process.env.TWITTER_API_SECRET?.trim();
  const accessToken = process.env.TWITTER_ACCESS_TOKEN?.trim();
  const accessSecret = process.env.TWITTER_ACCESS_SECRET?.trim();

  if (!appKey || !appSecret || !accessToken || !accessSecret) {
    const reason = "Credenciais não configuradas (TWITTER_API_KEY/SECRET ou ACCESS_TOKEN/SECRET ausentes). Disparo pulado.";
    console.warn(`  ℹ️ [SocialPublisher:Twitter] ${reason}`);
    await recordSocialDispatchTelemetry("twitter", "skipped", "Credenciais do X/Twitter ausentes");
    await logSocialDispatch("x", "skipped", reason, { missing_credentials: true }, undefined, "TWITTER_NOT_CONFIGURED");
    return { success: false, skipped: true, error: "Credenciais do X/Twitter ausentes" };
  }

  try {
    const client = new TwitterApi({
      appKey,
      appSecret,
      accessToken,
      accessSecret,
    });

    const rwClient = client.readWrite;
    const tweet = await rwClient.v2.tweet(copy);

    if (tweet.data && tweet.data.id) {
      console.log(`  🐦 [SocialPublisher:Twitter] Tweet postado com sucesso! (Tweet ID: ${tweet.data.id})`);
      await recordSocialDispatchTelemetry("twitter", "success", `Tweet postado com sucesso (Tweet ID: ${tweet.data.id})`);
      await logSocialDispatch("x", "success", `Tweet postado com sucesso no X (Tweet ID: ${tweet.data.id})`, {
        tweet_id: tweet.data.id,
        title: payload.title,
        slug: payload.slug,
      });
      return { success: true, tweetId: tweet.data.id };
    } else {
      console.warn("  ⚠️ [SocialPublisher:Twitter] Tweet enviado sem retorno de ID:", tweet);
      await recordSocialDispatchTelemetry("twitter", "success", "Tweet postado sem retorno de ID");
      await logSocialDispatch("x", "success", "Tweet postado sem retorno de ID", {
        title: payload.title,
        slug: payload.slug,
      });
      return { success: true };
    }
  } catch (err: any) {
    let errorDetail = err?.message || String(err);
    if (err?.data?.detail) {
      errorDetail = `${errorDetail} - ${err.data.detail}`;
    }

    let reasonCode: FailureReasonCode = "TWITTER_FORBIDDEN_403";
    let isRetryable = false;

    if (
      err?.code === 402 ||
      err?.status === 402 ||
      err?.data?.detail?.includes("credits depleted") ||
      String(err).includes("credits depleted")
    ) {
      reasonCode = "TWITTER_CREDITS_DEPLETED";
      errorDetail = `Saldo de créditos esgotado no X Developer Portal (HTTP 402 - credits depleted). O X/Twitter opera no modelo pré-pago (pay-per-use) e requer a adição de saldo/créditos em https://developer.x.com (seção Billing/Credits) para liberar a criação de posts.`;
      isRetryable = false;
    } else if (
      err?.code === 429 ||
      err?.status === 429 ||
      err?.data?.title?.includes("Too Many Requests") ||
      String(err).includes("Rate limit")
    ) {
      reasonCode = "TWITTER_RATE_LIMITED";
      errorDetail = `Rate limit atingido no X/Twitter (HTTP 429): ${errorDetail}`;
      isRetryable = true;
    } else if (
      err?.code === 403 ||
      err?.status === 403 ||
      err?.data?.type?.includes("oauth1-permissions") ||
      err?.data?.detail?.includes("oauth1 app permissions")
    ) {
      reasonCode = "TWITTER_FORBIDDEN_403";
      errorDetail = `Permissão insuficiente no X Developer Portal (HTTP 403 Forbidden). O App precisa de permissão "Read and Write" em "User authentication settings" e os tokens (TWITTER_ACCESS_TOKEN e TWITTER_ACCESS_SECRET) devem ser REGENERADOS após alterar a permissão. Detalhe: ${err?.data?.detail || errorDetail}`;
      isRetryable = false;
    }

    console.error(`  ❌ [SocialPublisher:Twitter] Erro ao postar tweet: ${errorDetail}`);
    await recordSocialDispatchTelemetry("twitter", "failed", errorDetail);
    await logAITask({
      service: "social_x",
      action: "publish_post",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: reasonCode,
      message: `Erro ao postar no X/Twitter: ${errorDetail.slice(0, 300)}`,
      error: err,
      metadata: {
        title: payload.title,
        slug: payload.slug,
        http_code: err?.code || err?.status || null,
      },
      is_retryable: isRetryable,
    });
    return { success: false, error: errorDetail };
  }
}

// ============================================================================
// ENVIO INSTAGRAM (META GRAPH API CONTENT PUBLISHING)
// ============================================================================

/**
 * Aguarda o processamento do container de mídia na Meta Graph API até `FINISHED`.
 */
export async function waitForInstagramContainerReady(
  creationId: string,
  token: string,
  options?: {
    maxAttempts?: number;
    pollIntervalMs?: number;
    fetchFn?: typeof fetch;
  }
): Promise<{ ready: boolean; statusCode: string; error?: string }> {
  const maxAttempts = options?.maxAttempts ?? 8;
  const pollIntervalMs = options?.pollIntervalMs ?? 2500;
  const fetchImpl = options?.fetchFn ?? fetch;
  let lastStatusCode = "IN_PROGRESS";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const statusUrl = `https://graph.facebook.com/v19.0/${encodeURIComponent(
        creationId
      )}?fields=status_code,status&access_token=${encodeURIComponent(token)}`;
      const res = await fetchImpl(statusUrl, {
        method: "GET",
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status} ao consultar status do container`;
        return { ready: false, statusCode: lastStatusCode, error: errMsg };
      }

      const statusCode = String(data?.status_code || "IN_PROGRESS").toUpperCase();
      lastStatusCode = statusCode;

      if (statusCode === "FINISHED" || statusCode === "PUBLISHED") {
        return { ready: true, statusCode };
      }

      if (statusCode === "ERROR" || statusCode === "EXPIRED") {
        return {
          ready: false,
          statusCode,
          error: `Container Instagram falhou no processamento (${statusCode}): ${data?.status || "sem detalhes"}`,
        };
      }
    } catch (err: any) {
      if (attempt === maxAttempts) {
        return {
          ready: false,
          statusCode: lastStatusCode,
          error: err?.message || String(err),
        };
      }
    }

    if (attempt < maxAttempts && pollIntervalMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }

  return {
    ready: false,
    statusCode: lastStatusCode,
    error: `Timeout aguardando container Instagram atingir status FINISHED (último status: ${lastStatusCode}).`,
  };
}

/**
 * Envia publicação para o perfil do Instagram Business via Meta Graph API
 * Requer INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_BUSINESS_ACCOUNT_ID.
 */
export async function sendToInstagram(
  payload: SocialArticlePayload,
  copy: string,
  preloadedSettings?: SocialSettings
): Promise<ChannelPublishResult> {
  const { accessToken: token, accountId, missingFields } = resolveInstagramCredentials();

  // Validação estrita de credenciais antes da checagem administrativa
  if (!token || !accountId) {
    const reason = `Credenciais do Instagram não configuradas (${missingFields.join(" ou ")} ausentes). Disparo pulado.`;
    console.warn(`  ℹ️ [SocialPublisher:Instagram] ${reason}`);
    await logSocialDispatch("instagram", "skipped", reason, { missing_credentials: true }, undefined, "INSTAGRAM_NOT_CONFIGURED");
    return { success: false, skipped: true, error: "Credenciais do Instagram ausentes" };
  }

  const settings = preloadedSettings ?? (await getSocialSettingsAdmin());
  if (!settings.is_instagram_enabled) {
    const reason =
      settings.instagram_disabled_reason ||
      "Envio para o Instagram pausado pelo administrador no painel /admin/redes";
    console.log(`  ℹ️ [SocialPublisher:Instagram] ${reason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("instagram", "skipped", reason);
    await logSocialDispatch("instagram", "skipped", reason, { disabled_by_admin: true });
    return { success: false, skipped: true, error: reason };
  }

  // Validação estrita de imagem pública
  const imageUrl = payload.coverImageUrl;
  if (!imageUrl || !isValidImageUrl(imageUrl)) {
    const reason = `Publicação no Instagram requer imagem de capa válida. Disparo pulado para "${payload.title}".`;
    console.warn(`  ℹ️ [SocialPublisher:Instagram] ${reason}`);
    await recordSocialDispatchTelemetry("instagram", "skipped", reason);
    await logSocialDispatch(
      "instagram",
      "skipped",
      reason,
      { invalid_image: true, coverImageUrl: imageUrl || null },
      undefined,
      "INSTAGRAM_NOT_CONFIGURED"
    );
    return { success: false, skipped: true, error: "Imagem de capa inválida para o Instagram" };
  }

  try {
    // Etapa 1: Criação do Container de Mídia na Meta Graph API
    const containerUrl = `https://graph.facebook.com/v19.0/${accountId}/media`;
    const containerRes = await fetch(containerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_url: imageUrl,
        caption: copy,
        access_token: token,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const containerData = await containerRes.json().catch(() => ({}));

    if (!containerRes.ok || !containerData.id) {
      const errMsg = containerData.error?.message || `HTTP ${containerRes.status} na criação do container`;
      throw new Error(`Meta Graph API Container Error: ${errMsg}`);
    }

    const creationId = containerData.id;

    // Etapa 2: Polling até status FINISHED antes de publicar
    const readiness = await waitForInstagramContainerReady(creationId, token);
    if (!readiness.ready) {
      throw new Error(
        readiness.error ||
          `Meta Graph API Container ainda não finalizado (${readiness.statusCode}).`
      );
    }

    // Etapa 3: Publicação do Container de Mídia
    const publishUrl = `https://graph.facebook.com/v19.0/${accountId}/media_publish`;
    const publishRes = await fetch(publishUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        creation_id: creationId,
        access_token: token,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const publishData = await publishRes.json().catch(() => ({}));

    if (!publishRes.ok || !publishData.id) {
      const errMsg = publishData.error?.message || `HTTP ${publishRes.status} no despacho de publicação`;
      throw new Error(`Meta Graph API Publish Error: ${errMsg}`);
    }

    const postId = publishData.id;
    console.log(`  📸 [SocialPublisher:Instagram] Post publicado com sucesso! (ID: ${postId})`);
    await recordSocialDispatchTelemetry("instagram", "success", `Post publicado com sucesso (ID: ${postId})`);
    await logSocialDispatch("instagram", "success", `Post publicado com sucesso no Instagram (ID: ${postId})`, {
      post_id: postId,
      container_id: creationId,
      title: payload.title,
      slug: payload.slug,
    });

    return { success: true, postId, messageId: postId };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    console.error(`  ❌ [SocialPublisher:Instagram] Falha na Meta Graph API: ${errMsg}`);
    await recordSocialDispatchTelemetry("instagram", "failed", errMsg);
    await logAITask({
      service: "social_instagram",
      action: "publish_post",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: "INSTAGRAM_API_ERROR",
      message: `Erro ao publicar no Instagram: ${errMsg.slice(0, 300)}`,
      error: err,
      metadata: {
        title: payload.title,
        slug: payload.slug,
        accountId,
        imageUrl,
      },
      is_retryable: true,
    });

    return { success: false, error: errMsg };
  }
}

// ============================================================================
// ORQUESTRADOR PRINCIPAL MULTI-CANAL
// ============================================================================

/**
 * Dispara automaticamente publicações nas redes sociais conectadas (Telegram, X/Twitter e Instagram)
 * de forma 100% não-bloqueante e segura contra exceções.
 */
export async function publishToSocialNetworks(
  payload: SocialArticlePayload
): Promise<SocialPublishResult> {
  console.log(`\n📢 [SocialPublisher] Iniciando distribuição social para: "${payload.title}"`);

  // Gera as copies adaptadas para cada canal
  const copy = generateSocialCopy(payload);
  const settings = await getSocialSettingsAdmin();

  // Executa o disparo para todos os canais de forma paralela e resiliente
  const [telegramOutcome, twitterOutcome, instagramOutcome] = await Promise.allSettled([
    sendToTelegram(payload, copy.telegram, settings),
    sendToTwitter(payload, copy.twitter, settings),
    sendToInstagram(payload, copy.instagram, settings),
  ]);

  const telegramResult: ChannelPublishResult =
    telegramOutcome.status === "fulfilled"
      ? telegramOutcome.value
      : { success: false, error: telegramOutcome.reason?.message || String(telegramOutcome.reason) };

  const twitterResult: ChannelPublishResult =
    twitterOutcome.status === "fulfilled"
      ? twitterOutcome.value
      : { success: false, error: twitterOutcome.reason?.message || String(twitterOutcome.reason) };

  const instagramResult: ChannelPublishResult =
    instagramOutcome.status === "fulfilled"
      ? instagramOutcome.value
      : { success: false, error: instagramOutcome.reason?.message || String(instagramOutcome.reason) };

  console.log(
    `📢 [SocialPublisher] Concluído: Telegram: ${
      telegramResult.success ? "✅ OK" : telegramResult.skipped ? "⏭️ Pulado" : "❌ Falhou"
    } | X/Twitter: ${
      twitterResult.success ? "✅ OK" : twitterResult.skipped ? "⏭️ Pulado" : "❌ Falhou"
    } | Instagram: ${
      instagramResult.success ? "✅ OK" : instagramResult.skipped ? "⏭️ Pulado" : "❌ Falhou"
    }`
  );

  return {
    telegram: telegramResult,
    twitter: twitterResult,
    instagram: instagramResult,
  };
}
