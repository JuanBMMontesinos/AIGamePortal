import { TwitterApi } from "twitter-api-v2";
import { isValidImageUrl } from "../utils";
import {
  autoPauseTwitterChannel,
  getSocialSettingsAdmin,
  incrementTwitterDailyCount,
  recordSocialDispatchTelemetry,
  resolveFacebookCredentials,
  resolveInstagramCredentials,
  resolveRedditCredentials,
  resolveTelegramCredentials,
  resolveTwitterCredentials,
} from "../data/social-admin";
import { resolveInstagramEditorialCardUrl } from "./instagram-card";
import {
  evaluateTwitterPriorityFilter,
  getTwitterQuotaDateKey,
} from "../utils/news-priority";
import { logAITask, logSocialDispatch } from "./logger";
import { FailureReasonCode, SocialSettings } from "@/types/database";

const DEFAULT_META_GRAPH_API_VERSION = "v25.0";

/**
 * Resolve a versão ativa da Meta Graph API (padrão v25.0).
 */
export function getMetaGraphApiVersion(): string {
  const configured = process.env.META_GRAPH_API_VERSION?.trim();
  if (configured && /^v\d+\.\d+$/i.test(configured)) {
    return configured.toLowerCase();
  }
  return DEFAULT_META_GRAPH_API_VERSION;
}

// ============================================================================
// TIPAGEM & INTERFACES
// ============================================================================

export interface SocialArticlePayload {
  title: string;
  slug: string;
  url: string;
  tldr: string[] | string;
  content?: string;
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
  facebook: string;
  redditTitle: string;
  redditComment: string;
  hook: string;
  bullets: string[];
  hashtags: string[];
}

export interface ChannelPublishResult {
  success: boolean;
  messageId?: string | number;
  tweetId?: string;
  postId?: string;
  postUrl?: string;
  error?: string;
  skipped?: boolean;
  autoPaused?: boolean;
  skipReasonCode?: string;
}

export interface SocialPublishResult {
  telegram: ChannelPublishResult;
  twitter: ChannelPublishResult;
  instagram: ChannelPublishResult;
  facebook: ChannelPublishResult;
  reddit: ChannelPublishResult;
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
export function generateSocialCopy(
  payload: SocialArticlePayload,
  options?: { twitterIncludeUrl?: boolean }
): SocialCopy {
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
  // Quando twitterIncludeUrl === false, omite URLs/domínios para operar na tarifa mínima (~US$ 0,015).
  const twitterCopy = buildTwitterCopy({
    hook: rawHook,
    bullets: rawBullets,
    url,
    hashtagsLine,
    includeUrl: options?.twitterIncludeUrl ?? true,
  });

  // --------------------------------------------------------------------------
  // C. Formatação para Instagram (Legenda limpa com CTA para link na bio, <= 2200 chars)
  // --------------------------------------------------------------------------
  const instagramCopy = buildInstagramCopy({
    hook: rawHook,
    bullets: rawBullets,
    hashtagsLine,
  });

  // --------------------------------------------------------------------------
  // D. Formatação para Facebook Page (Link Card Open Graph via campo `link`)
  // --------------------------------------------------------------------------
  const facebookCopy = buildFacebookCopy({
    hook: rawHook,
    bullets: rawBullets,
    hashtagsLine,
  });

  // --------------------------------------------------------------------------
  // E. Formatação para Reddit (Título <= 300 chars + Comentário Markdown TL;DR)
  // --------------------------------------------------------------------------
  const cleanRedditBaseTitle = isRumor ? `[Rumor] ${title.trim()}` : title.trim();
  const redditTitle =
    cleanRedditBaseTitle.length > 300
      ? `${cleanRedditBaseTitle.slice(0, 297).trim()}...`
      : cleanRedditBaseTitle;

  const redditBullets = rawBullets.map((b) => `- ${b}`).join("\n");
  const redditComment = [
    redditBullets ? `**Resumo (TL;DR):**\n${redditBullets}` : "",
    `🔗 [Leia a matéria completa no Made By AI Games](${url})`,
    `*Postagem automática oficial do portal Made By AI Games.*`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    telegram: telegramCopy,
    twitter: twitterCopy,
    instagram: instagramCopy,
    facebook: facebookCopy,
    redditTitle,
    redditComment,
    hook: rawHook,
    bullets: rawBullets,
    hashtags,
  };
}

/**
 * Constrói legenda do Instagram respeitando o limite máximo de 2.200 caracteres
 * e evitando URL crua não-clicável na legenda do Feed.
 */
export function buildInstagramCopy(input: {
  hook: string;
  bullets: string[];
  hashtagsLine: string;
}): string {
  const { hook, bullets, hashtagsLine } = input;
  const MAX_INSTAGRAM_CAPTION = 2200;
  const ctaLine = "🔗 Leia a matéria completa pelo link na bio (madebyai.work)";
  const bulletsText = bullets.map((b) => `▪️ ${b}`).join("\n");

  const fullCaption = [hook, bulletsText, ctaLine, hashtagsLine].filter(Boolean).join("\n\n");
  if (fullCaption.length <= MAX_INSTAGRAM_CAPTION) {
    return fullCaption;
  }

  const compactCaption = [hook, ctaLine, hashtagsLine].filter(Boolean).join("\n\n");
  if (compactCaption.length <= MAX_INSTAGRAM_CAPTION) {
    return compactCaption;
  }

  return `${compactCaption.slice(0, MAX_INSTAGRAM_CAPTION - 3).trim()}...`;
}

/**
 * Constrói mensagem da Página do Facebook (o link canônico é enviado no campo nativo `link` do `/feed`).
 */
export function buildFacebookCopy(input: {
  hook: string;
  bullets: string[];
  hashtagsLine: string;
}): string {
  const { hook, bullets, hashtagsLine } = input;
  const bulletsText = bullets.map((b) => `▪️ ${b}`).join("\n");
  const ctaLine = "📰 Confira todos os detalhes na matéria abaixo:";

  return [hook, bulletsText, ctaLine, hashtagsLine].filter(Boolean).join("\n\n");
}

/**
 * Constrói a copy do Twitter respeitando estritamente o limite de 280 caracteres.
 * Quando `includeUrl` é false, não inclui URL nem domínios (evitando conversão t.co e cobrança extra).
 */
interface TwitterCopyInput {
  hook: string;
  bullets: string[];
  url: string;
  hashtagsLine: string;
  includeUrl?: boolean;
}

const TWITTER_NO_URL_CTA = "🔗 Leia a matéria completa no link da bio!";

export function buildTwitterCopy(input: TwitterCopyInput): string {
  const { hook, bullets, url, hashtagsLine, includeUrl = true } = input;
  const TCO_URL_LENGTH = 23;
  const MAX_LIMIT = 280;

  const ctaLine = includeUrl ? `👉 ${url}` : TWITTER_NO_URL_CTA;

  function calculateTwitterLength(text: string): number {
    if (!includeUrl) {
      return text.length;
    }
    // Substitui a URL pelo tamanho fixo de 23 caracteres do t.co
    const replaced = text.replace(url, "x".repeat(TCO_URL_LENGTH));
    return replaced.length;
  }

  function formatTweet(hookText: string, bulletLines: string[]): string {
    const sections = [hookText.trim()];
    if (bulletLines.length > 0) {
      sections.push(bulletLines.join("\n"));
    }
    sections.push(ctaLine);
    if (hashtagsLine.trim()) {
      sections.push(hashtagsLine.trim());
    }
    return sections.join("\n\n").trim();
  }

  // Tentativa 1: Hook completo + 2 bullets compactos + CTA/URL + Hashtags
  const formattedBullets = bullets.filter(Boolean).map((b) => `▪️ ${b}`);
  let candidate = formatTweet(hook, formattedBullets);

  if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
    return candidate;
  }

  // Tentativa 2: Encurtar cada bullet point para no máximo 58 caracteres
  if (bullets.length > 0) {
    const shortenedBullets = bullets
      .filter(Boolean)
      .map((b) => (b.length > 58 ? `${b.slice(0, 55).trim()}...` : b))
      .map((b) => `▪️ ${b}`);

    candidate = formatTweet(hook, shortenedBullets);
    if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
      return candidate;
    }

    // Tentativa 3: Manter apenas 1 bullet point
    const singleBullet = bullets[0].length > 70 ? `${bullets[0].slice(0, 67).trim()}...` : bullets[0];
    candidate = formatTweet(hook, [`▪️ ${singleBullet}`]);
    if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
      return candidate;
    }
  }

  // Tentativa 4: Sem bullets (apenas Hook + CTA/URL + Hashtags)
  candidate = formatTweet(hook, []);
  if (calculateTwitterLength(candidate) <= MAX_LIMIT) {
    return candidate;
  }

  // Tentativa 5: Truncar o gancho/título para caber com CTA/URL e Hashtags
  const overhead = calculateTwitterLength(formatTweet("X", [])) - 1;
  const maxHookLength = Math.max(10, MAX_LIMIT - overhead - 3);
  const truncatedHook = `${hook.slice(0, maxHookLength).trimEnd()}...`;

  return formatTweet(truncatedHook, []);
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

// Guardas em memória do processo atual (circuit breaker de auto-pausa e contagem diária)
let twitterRuntimeAutoPausedReason: string | null = null;
let twitterRuntimeDailyCount: { date: string; count: number } | null = null;

/**
 * Reseta o circuit breaker e o contador em memória do X (usado após reativação no painel ou em testes).
 */
export function resetTwitterRuntimeGuards(): void {
  twitterRuntimeAutoPausedReason = null;
  twitterRuntimeDailyCount = null;
}

export interface SendToTwitterOptions {
  tweetFn?: (text: string) => Promise<{ data?: { id?: string } }>;
  onAutoPause?: (reason: string) => Promise<void>;
  onDispatchSuccess?: (todayKey: string) => Promise<void>;
  now?: Date;
}

/**
 * Envia tweet via twitter-api-v2 com credenciais OAuth 1.0a User Context,
 * aplicando validação de placeholders, filtro de prioridade, limite diário e auto-pausa.
 */
export async function sendToTwitter(
  payload: SocialArticlePayload,
  copy?: string,
  preloadedSettings?: SocialSettings,
  options?: SendToTwitterOptions
): Promise<ChannelPublishResult> {
  // 1. Circuit breaker em memória: evita novas chamadas no mesmo run após erro fatal (402/401/403)
  if (twitterRuntimeAutoPausedReason) {
    console.log(`  ℹ️ [SocialPublisher:Twitter] ${twitterRuntimeAutoPausedReason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("twitter", "skipped", twitterRuntimeAutoPausedReason);
    await logSocialDispatch("x", "skipped", twitterRuntimeAutoPausedReason, {
      auto_paused: true,
      title: payload.title,
      slug: payload.slug,
    });
    return {
      success: false,
      skipped: true,
      autoPaused: true,
      skipReasonCode: "TWITTER_AUTO_PAUSED",
      error: twitterRuntimeAutoPausedReason,
    };
  }

  // 2. Chave mestre administrativa
  const settings = preloadedSettings ?? (await getSocialSettingsAdmin());
  if (!settings.is_twitter_enabled) {
    const reason = settings.twitter_disabled_reason || "Envio para o X/Twitter pausado pelo administrador no painel /admin/redes";
    console.log(`  ℹ️ [SocialPublisher:Twitter] ${reason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("twitter", "skipped", reason);
    await logSocialDispatch("x", "skipped", reason, { disabled_by_admin: true });
    return { success: false, skipped: true, skipReasonCode: "TWITTER_DISABLED", error: reason };
  }

  // 3. Validação estrita de credenciais (rejeita ausentes e placeholders)
  const creds = resolveTwitterCredentials();
  if (!creds.isConfigured || !creds.apiKey || !creds.apiSecret || !creds.accessToken || !creds.accessSecret) {
    const hasPlaceholders = creds.placeholderFields.length > 0;
    const reason = hasPlaceholders
      ? `Credenciais do X contêm valores placeholder (${creds.placeholderFields.join(", ")}). Disparo pulado.`
      : `Credenciais do X não configuradas (${creds.missingFields.join(", ")} ausentes). Disparo pulado.`;
    console.warn(`  ℹ️ [SocialPublisher:Twitter] ${reason}`);
    await recordSocialDispatchTelemetry("twitter", "skipped", reason);
    await logSocialDispatch(
      "x",
      "skipped",
      reason,
      {
        missing_credentials: true,
        missing_fields: creds.missingFields,
        placeholder_fields: creds.placeholderFields,
      },
      undefined,
      "TWITTER_NOT_CONFIGURED"
    );
    return {
      success: false,
      skipped: true,
      skipReasonCode: "TWITTER_NOT_CONFIGURED",
      error: hasPlaceholders
        ? "Credenciais do X/Twitter contêm placeholders"
        : "Credenciais do X/Twitter ausentes",
    };
  }

  // 4. Filtro de prioridade editorial (modo, confiabilidade mínima, rumores e categorias)
  const priorityCheck = evaluateTwitterPriorityFilter(payload, settings);
  if (!priorityCheck.allowed) {
    const reason = priorityCheck.reason || "Notícia filtrada pela política de prioridade do X.";
    console.log(`  ℹ️ [SocialPublisher:Twitter] ${reason} Disparo pulado.`);
    await recordSocialDispatchTelemetry("twitter", "skipped", reason);
    await logSocialDispatch("x", "skipped", reason, {
      filtered_by_priority: true,
      priority_mode: settings.twitter_priority_mode,
      category: payload.category,
      is_rumor: Boolean(payload.isRumor),
      reliability_score: payload.reliabilityScore ?? null,
      title: payload.title,
      slug: payload.slug,
    });
    return {
      success: false,
      skipped: true,
      skipReasonCode: "TWITTER_PRIORITY_FILTERED",
      error: reason,
    };
  }

  // 5. Controle de teto diário (BRT)
  const todayKey = getTwitterQuotaDateKey(options?.now);
  const dailyLimit =
    typeof settings.twitter_daily_limit === "number" && Number.isFinite(settings.twitter_daily_limit)
      ? settings.twitter_daily_limit
      : 0;
  const dbCountToday =
    settings.twitter_daily_count_date === todayKey
      ? Math.max(0, Number(settings.twitter_daily_count) || 0)
      : 0;
  const runtimeCountToday =
    twitterRuntimeDailyCount?.date === todayKey ? twitterRuntimeDailyCount.count : 0;
  const effectiveCountToday = Math.max(dbCountToday, runtimeCountToday);

  if (dailyLimit > 0 && effectiveCountToday >= dailyLimit) {
    const reason = `Limite diário de ${dailyLimit} tweet(s) atingido hoje (${effectiveCountToday}/${dailyLimit}). Disparo pulado.`;
    console.log(`  ℹ️ [SocialPublisher:Twitter] ${reason}`);
    await recordSocialDispatchTelemetry("twitter", "skipped", reason);
    await logSocialDispatch("x", "skipped", reason, {
      daily_limit_reached: true,
      daily_count: effectiveCountToday,
      daily_limit: dailyLimit,
      date: todayKey,
      title: payload.title,
      slug: payload.slug,
    });
    return {
      success: false,
      skipped: true,
      skipReasonCode: "TWITTER_DAILY_LIMIT_REACHED",
      error: reason,
    };
  }

  // 6. Resolução da copy respeitando escolha com/sem URL caso não tenha sido passada pronta
  const tweetText =
    copy && copy.trim().length > 0
      ? copy
      : generateSocialCopy(payload, {
          twitterIncludeUrl: Boolean(settings.twitter_include_url),
        }).twitter;

  try {
    const tweet = options?.tweetFn
      ? await options.tweetFn(tweetText)
      : await new TwitterApi({
          appKey: creds.apiKey,
          appSecret: creds.apiSecret,
          accessToken: creds.accessToken,
          accessSecret: creds.accessSecret,
        }).readWrite.v2.tweet(tweetText);

    twitterRuntimeDailyCount = {
      date: todayKey,
      count: effectiveCountToday + 1,
    };

    if (options?.onDispatchSuccess) {
      await options.onDispatchSuccess(todayKey);
    } else {
      await incrementTwitterDailyCount(todayKey);
    }

    if (tweet.data && tweet.data.id) {
      console.log(`  🐦 [SocialPublisher:Twitter] Tweet postado com sucesso! (Tweet ID: ${tweet.data.id})`);
      await recordSocialDispatchTelemetry("twitter", "success", `Tweet postado com sucesso (Tweet ID: ${tweet.data.id})`);
      await logSocialDispatch("x", "success", `Tweet postado com sucesso no X (Tweet ID: ${tweet.data.id})`, {
        tweet_id: tweet.data.id,
        title: payload.title,
        slug: payload.slug,
        include_url: Boolean(settings.twitter_include_url),
      });
      return { success: true, tweetId: tweet.data.id };
    } else {
      console.warn("  ⚠️ [SocialPublisher:Twitter] Tweet enviado sem retorno de ID:", tweet);
      await recordSocialDispatchTelemetry("twitter", "success", "Tweet postado sem retorno de ID");
      await logSocialDispatch("x", "success", "Tweet postado sem retorno de ID", {
        title: payload.title,
        slug: payload.slug,
        include_url: Boolean(settings.twitter_include_url),
      });
      return { success: true };
    }
  } catch (err: any) {
    let errorDetail = err?.message || String(err);
    if (err?.data?.detail) {
      errorDetail = `${errorDetail} - ${err.data.detail}`;
    }

    const httpStatus = Number(err?.code || err?.status || err?.data?.status || 0);
    let reasonCode: FailureReasonCode = "TWITTER_FORBIDDEN_403";
    let isRetryable = false;
    let shouldAutoPause = false;

    if (
      httpStatus === 402 ||
      err?.data?.detail?.includes("credits depleted") ||
      String(err).includes("credits depleted")
    ) {
      reasonCode = "TWITTER_CREDITS_DEPLETED";
      errorDetail = `Saldo de créditos esgotado no X Developer Portal (HTTP 402 - credits depleted). O X/Twitter opera no modelo pré-pago (pay-per-use) e requer a adição de saldo/créditos em https://developer.x.com (seção Billing/Credits) para liberar a criação de posts.`;
      isRetryable = false;
      shouldAutoPause = true;
    } else if (
      httpStatus === 401 ||
      String(err?.data?.title || "").toLowerCase().includes("unauthorized") ||
      errorDetail.toLowerCase().includes("unauthorized")
    ) {
      reasonCode = "TWITTER_UNAUTHORIZED_401";
      errorDetail = `Credenciais inválidas ou expiradas no X Developer Portal (HTTP 401 Unauthorized). Verifique as 4 chaves OAuth 1.0a em produção. Detalhe: ${err?.data?.detail || errorDetail}`;
      isRetryable = false;
      shouldAutoPause = true;
    } else if (
      httpStatus === 429 ||
      err?.data?.title?.includes("Too Many Requests") ||
      String(err).includes("Rate limit")
    ) {
      reasonCode = "TWITTER_RATE_LIMITED";
      errorDetail = `Rate limit atingido no X/Twitter (HTTP 429): ${errorDetail}`;
      isRetryable = true;
      shouldAutoPause = false;
    } else if (
      httpStatus === 403 ||
      err?.data?.type?.includes("oauth1-permissions") ||
      err?.data?.detail?.includes("oauth1 app permissions")
    ) {
      reasonCode = "TWITTER_FORBIDDEN_403";
      errorDetail = `Permissão insuficiente no X Developer Portal (HTTP 403 Forbidden). O App precisa de permissão "Read and Write" em "User authentication settings" e os tokens (TWITTER_ACCESS_TOKEN e TWITTER_ACCESS_SECRET) devem ser REGENERADOS após alterar a permissão. Detalhe: ${err?.data?.detail || errorDetail}`;
      isRetryable = false;
      shouldAutoPause = true;
    }

    let autoPaused = false;
    if (shouldAutoPause && settings.twitter_auto_pause_enabled !== false) {
      const autoPauseReason = `Auto-pausado (${reasonCode}): ${errorDetail.slice(0, 350)}`;
      twitterRuntimeAutoPausedReason = autoPauseReason;
      if (options?.onAutoPause) {
        await options.onAutoPause(autoPauseReason);
      } else {
        await autoPauseTwitterChannel(autoPauseReason);
      }
      autoPaused = true;
      console.warn(`  🛑 [SocialPublisher:Twitter] Canal X auto-pausado após ${reasonCode}.`);
    }

    console.error(`  ❌ [SocialPublisher:Twitter] Erro ao postar tweet: ${errorDetail}`);
    if (!autoPaused) {
      await recordSocialDispatchTelemetry("twitter", "failed", errorDetail);
    }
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
        http_code: httpStatus || null,
        auto_paused: autoPaused,
      },
      is_retryable: isRetryable,
    });
    return { success: false, autoPaused, error: errorDetail };
  }
}

// ============================================================================
// AUXILIARES DE ERRO META GRAPH API (INSTAGRAM & FACEBOOK)
// ============================================================================

export function classifyMetaApiError(
  channel: "instagram" | "facebook",
  errCode?: number | string | null,
  errSubcode?: number | string | null,
  errMsg?: string
): { reasonCode: FailureReasonCode; isRetryable: boolean } {
  const codeNum = Number(errCode);
  const subcodeNum = Number(errSubcode);
  const lower = (errMsg || "").toLowerCase();

  if (
    codeNum === 190 ||
    lower.includes("error validating access token") ||
    lower.includes("session has expired") ||
    lower.includes("invalid oauth access token")
  ) {
    return {
      reasonCode: channel === "instagram" ? "INSTAGRAM_AUTH_EXPIRED" : "FACEBOOK_AUTH_EXPIRED",
      isRetryable: false,
    };
  }

  if (
    codeNum === 4 ||
    codeNum === 9 ||
    codeNum === 17 ||
    codeNum === 32 ||
    codeNum === 613 ||
    subcodeNum === 2207042 ||
    lower.includes("rate limit") ||
    lower.includes("application request limit")
  ) {
    return {
      reasonCode: channel === "instagram" ? "INSTAGRAM_RATE_LIMITED" : "FACEBOOK_RATE_LIMITED",
      isRetryable: true,
    };
  }

  if (
    channel === "instagram" &&
    (codeNum === 36001 ||
      codeNum === 9004 ||
      subcodeNum === 2207052 ||
      lower.includes("aspect ratio") ||
      lower.includes("media download") ||
      lower.includes("photo size"))
  ) {
    return {
      reasonCode: "INSTAGRAM_MEDIA_ERROR",
      isRetryable: false,
    };
  }

  return {
    reasonCode: channel === "instagram" ? "INSTAGRAM_API_ERROR" : "FACEBOOK_API_ERROR",
    isRetryable: true,
  };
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
    graphApiVersion?: string;
  }
): Promise<{ ready: boolean; statusCode: string; error?: string }> {
  const maxAttempts = options?.maxAttempts ?? 8;
  const pollIntervalMs = options?.pollIntervalMs ?? 2500;
  const fetchImpl = options?.fetchFn ?? fetch;
  const graphVersion = options?.graphApiVersion || getMetaGraphApiVersion();
  let lastStatusCode = "IN_PROGRESS";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const statusUrl = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(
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

  // Resolução da imagem para o Instagram: Card Editorial 4:5 (1080x1350 JPEG) com fallback seguro
  const imageUrl = resolveInstagramEditorialCardUrl(payload);
  if (!imageUrl) {
    const reason = `Publicação no Instagram requer imagem/card público HTTPS válido. Disparo pulado para "${payload.title}".`;
    console.warn(`  ℹ️ [SocialPublisher:Instagram] ${reason}`);
    await recordSocialDispatchTelemetry("instagram", "skipped", reason);
    await logSocialDispatch(
      "instagram",
      "skipped",
      reason,
      { invalid_image: true, coverImageUrl: payload.coverImageUrl || null },
      undefined,
      "INSTAGRAM_MEDIA_ERROR"
    );
    return { success: false, skipped: true, error: "Imagem de capa inválida para o Instagram" };
  }

  const graphVersion = getMetaGraphApiVersion();

  try {
    // Etapa 1: Criação do Container de Mídia na Meta Graph API
    const containerUrl = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(accountId)}/media`;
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
      const metaErr = new Error(`Meta Graph API Container Error: ${errMsg}`) as Error & {
        metaCode?: number;
        metaSubcode?: number;
      };
      metaErr.metaCode = containerData.error?.code;
      metaErr.metaSubcode = containerData.error?.error_subcode;
      throw metaErr;
    }

    const creationId = containerData.id;

    // Etapa 2: Polling até status FINISHED antes de publicar
    const readiness = await waitForInstagramContainerReady(creationId, token, {
      graphApiVersion: graphVersion,
    });
    if (!readiness.ready) {
      throw new Error(
        readiness.error ||
          `Meta Graph API Container ainda não finalizado (${readiness.statusCode}).`
      );
    }

    // Etapa 3: Publicação do Container de Mídia
    const publishUrl = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(accountId)}/media_publish`;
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
      const metaErr = new Error(`Meta Graph API Publish Error: ${errMsg}`) as Error & {
        metaCode?: number;
        metaSubcode?: number;
      };
      metaErr.metaCode = publishData.error?.code;
      metaErr.metaSubcode = publishData.error?.error_subcode;
      throw metaErr;
    }

    const postId = publishData.id;
    console.log(`  📸 [SocialPublisher:Instagram] Post publicado com sucesso! (ID: ${postId})`);
    await recordSocialDispatchTelemetry("instagram", "success", `Post publicado com sucesso (ID: ${postId})`);
    await logSocialDispatch("instagram", "success", `Post publicado com sucesso no Instagram (ID: ${postId})`, {
      post_id: postId,
      container_id: creationId,
      title: payload.title,
      slug: payload.slug,
      image_url: imageUrl,
      graph_version: graphVersion,
    });

    return { success: true, postId, messageId: postId };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    const { reasonCode, isRetryable } = classifyMetaApiError(
      "instagram",
      err?.metaCode,
      err?.metaSubcode,
      errMsg
    );
    console.error(`  ❌ [SocialPublisher:Instagram] Falha na Meta Graph API: ${errMsg}`);
    await recordSocialDispatchTelemetry("instagram", "failed", errMsg);
    await logAITask({
      service: "social_instagram",
      action: "publish_post",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: reasonCode,
      message: `Erro ao publicar no Instagram: ${errMsg.slice(0, 300)}`,
      error: err,
      metadata: {
        title: payload.title,
        slug: payload.slug,
        accountId,
        imageUrl,
        graph_version: graphVersion,
        meta_code: err?.metaCode ?? null,
        meta_subcode: err?.metaSubcode ?? null,
      },
      is_retryable: isRetryable,
    });

    return { success: false, error: errMsg };
  }
}

// ============================================================================
// ENVIO FACEBOOK PAGE (META GRAPH API)
// ============================================================================

/**
 * Envia publicação com Link Card Open Graph para a Página oficial do Facebook via Meta Graph API.
 * Requer FACEBOOK_PAGE_ID e FACEBOOK_PAGE_ACCESS_TOKEN (com App em Live Mode para visibilidade pública).
 */
export async function sendToFacebook(
  payload: SocialArticlePayload,
  copy: string,
  preloadedSettings?: SocialSettings
): Promise<ChannelPublishResult> {
  const settings = preloadedSettings ?? (await getSocialSettingsAdmin());
  if (!settings.is_facebook_enabled) {
    const reason =
      settings.facebook_disabled_reason ||
      "Envio para o Facebook pausado pelo administrador no painel /admin/redes";
    console.log(`  ℹ️ [SocialPublisher:Facebook] ${reason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("facebook", "skipped", reason);
    await logSocialDispatch("facebook", "skipped", reason, { disabled_by_admin: true });
    return { success: false, skipped: true, error: reason };
  }

  const { pageId, accessToken, missingFields } = resolveFacebookCredentials();
  if (!pageId || !accessToken) {
    const reason = `Credenciais do Facebook não configuradas (${missingFields.join(" e ")} ausentes). Disparo pulado.`;
    console.warn(`  ℹ️ [SocialPublisher:Facebook] ${reason}`);
    await recordSocialDispatchTelemetry("facebook", "skipped", "Credenciais do Facebook ausentes");
    await logSocialDispatch(
      "facebook",
      "skipped",
      reason,
      { missing_credentials: true, missing_fields: missingFields },
      undefined,
      "FACEBOOK_NOT_CONFIGURED"
    );
    return { success: false, skipped: true, error: "Credenciais do Facebook ausentes" };
  }

  const graphVersion = getMetaGraphApiVersion();

  try {
    const feedUrl = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(pageId)}/feed`;
    const res = await fetch(feedUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: copy,
        link: payload.url,
        access_token: accessToken,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data?.id) {
      const errMsg = data?.error?.message || `HTTP ${res.status} ao publicar na Página do Facebook`;
      const metaErr = new Error(`Facebook Graph API Error: ${errMsg}`) as Error & {
        metaCode?: number;
        metaSubcode?: number;
      };
      metaErr.metaCode = data?.error?.code;
      metaErr.metaSubcode = data?.error?.error_subcode;
      throw metaErr;
    }

    const postId = String(data.id);
    console.log(`  📘 [SocialPublisher:Facebook] Post publicado na Página com sucesso! (ID: ${postId})`);
    await recordSocialDispatchTelemetry("facebook", "success", `Post publicado com sucesso (ID: ${postId})`);
    await logSocialDispatch("facebook", "success", `Post publicado com sucesso no Facebook (ID: ${postId})`, {
      post_id: postId,
      page_id: pageId,
      title: payload.title,
      slug: payload.slug,
      graph_version: graphVersion,
    });

    return { success: true, postId, messageId: postId };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    const { reasonCode, isRetryable } = classifyMetaApiError(
      "facebook",
      err?.metaCode,
      err?.metaSubcode,
      errMsg
    );
    console.error(`  ❌ [SocialPublisher:Facebook] Falha na Meta Graph API: ${errMsg}`);
    await recordSocialDispatchTelemetry("facebook", "failed", errMsg);
    await logAITask({
      service: "social_facebook",
      action: "publish_post",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: reasonCode,
      message: `Erro ao publicar no Facebook: ${errMsg.slice(0, 300)}`,
      error: err,
      metadata: {
        title: payload.title,
        slug: payload.slug,
        pageId,
        graph_version: graphVersion,
        meta_code: err?.metaCode ?? null,
        meta_subcode: err?.metaSubcode ?? null,
      },
      is_retryable: isRetryable,
    });

    return { success: false, error: errMsg };
  }
}

// ============================================================================
// ENVIO REDDIT (OAUTH2 — PREPARADO & PAUSADO POR PADRÃO)
// ============================================================================

function parseRedditJsonErrors(
  errors: unknown
): { code: string; message: string } | null {
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const first = errors[0];
  if (Array.isArray(first)) {
    const code = String(first[0] || "REDDIT_API_ERROR").toUpperCase();
    const message = String(first[1] || first.join(": "));
    return { code, message };
  }
  return { code: "REDDIT_API_ERROR", message: String(first) };
}

/**
 * Envia link da matéria para o subreddit oficial configurado via OAuth2 (`POST /api/submit`).
 * Mantido pausado por padrão até aprovação na Responsible Builder Policy do Reddit.
 */
export async function sendToReddit(
  payload: SocialArticlePayload,
  redditTitle: string,
  redditComment: string,
  preloadedSettings?: SocialSettings
): Promise<ChannelPublishResult> {
  const settings = preloadedSettings ?? (await getSocialSettingsAdmin());
  if (!settings.is_reddit_enabled) {
    const reason =
      settings.reddit_disabled_reason ||
      "Envio para o Reddit pausado (aguardando aprovação na Responsible Builder Policy)";
    console.log(`  ℹ️ [SocialPublisher:Reddit] ${reason}. Disparo pulado.`);
    await recordSocialDispatchTelemetry("reddit", "skipped", reason);
    await logSocialDispatch("reddit", "skipped", reason, { disabled_by_admin: true });
    return { success: false, skipped: true, error: reason };
  }

  const reddit = resolveRedditCredentials(settings.reddit_target_subreddit);
  if (!reddit.isConfigured || !reddit.clientId || !reddit.clientSecret || !reddit.refreshToken) {
    const reason = `Credenciais do Reddit não configuradas (${reddit.missingFields.join(", ")} ausentes). Disparo pulado.`;
    console.warn(`  ℹ️ [SocialPublisher:Reddit] ${reason}`);
    await recordSocialDispatchTelemetry("reddit", "skipped", "Credenciais do Reddit ausentes");
    await logSocialDispatch(
      "reddit",
      "skipped",
      reason,
      { missing_credentials: true, missing_fields: reddit.missingFields, subreddit: reddit.subreddit },
      undefined,
      "REDDIT_NOT_CONFIGURED"
    );
    return { success: false, skipped: true, error: "Credenciais do Reddit ausentes" };
  }

  try {
    // 1. Troca do refresh_token por access_token OAuth2
    const basicAuth = Buffer.from(`${reddit.clientId}:${reddit.clientSecret}`).toString("base64");
    const tokenBody = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: reddit.refreshToken,
    });

    const tokenRes = await fetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "User-Agent": reddit.userAgent,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(10000),
    });

    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData?.access_token) {
      const errMsg =
        tokenData?.error_description ||
        tokenData?.error ||
        `HTTP ${tokenRes.status} ao obter access_token do Reddit`;
      await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
      await logAITask({
        service: "social_reddit",
        action: "oauth_token",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "REDDIT_AUTH_ERROR",
        message: `Falha OAuth2 no Reddit: ${errMsg.slice(0, 300)}`,
        error: tokenData,
        metadata: { subreddit: reddit.subreddit, slug: payload.slug, http_status: tokenRes.status },
        is_retryable: tokenRes.status >= 500 || tokenRes.status === 429,
      });
      return { success: false, error: errMsg };
    }

    const accessToken = String(tokenData.access_token);

    // 2. Submissão do link em /api/submit
    const submitBody = new URLSearchParams({
      api_type: "json",
      kind: "link",
      sr: reddit.subreddit,
      title: redditTitle.slice(0, 300),
      url: payload.url,
      resubmit: "false",
      sendreplies: "true",
    });

    const submitRes = await fetch("https://oauth.reddit.com/api/submit", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": reddit.userAgent,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: submitBody.toString(),
      signal: AbortSignal.timeout(15000),
    });

    const submitData = await submitRes.json().catch(() => ({}));

    if (submitRes.status === 429) {
      const errMsg = "Rate limit atingido na API do Reddit (HTTP 429)";
      await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
      await logAITask({
        service: "social_reddit",
        action: "publish_post",
        level: "warn",
        status: "failed",
        task_completed: false,
        failure_reason_code: "REDDIT_RATE_LIMITED",
        message: errMsg,
        metadata: { subreddit: reddit.subreddit, slug: payload.slug, http_status: 429 },
        is_retryable: true,
      });
      return { success: false, error: errMsg };
    }

    if (submitRes.status === 401 || submitRes.status === 403) {
      const errMsg = submitData?.message || `HTTP ${submitRes.status} sem permissão no Reddit`;
      await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
      await logAITask({
        service: "social_reddit",
        action: "publish_post",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: submitRes.status === 401 ? "REDDIT_AUTH_ERROR" : "REDDIT_FORBIDDEN_ERROR",
        message: `Erro de permissão no Reddit: ${errMsg}`,
        metadata: { subreddit: reddit.subreddit, slug: payload.slug, http_status: submitRes.status },
        is_retryable: false,
      });
      return { success: false, error: errMsg };
    }

    // Reddit frequentemente retorna erros semânticos dentro de HTTP 200 OK (json.errors)
    const redditJsonErr = parseRedditJsonErrors(submitData?.json?.errors);
    if (redditJsonErr) {
      if (redditJsonErr.code === "ALREADY_SUB") {
        const skipReason = `Link já publicado anteriormente em r/${reddit.subreddit} (${redditJsonErr.message})`;
        console.log(`  ℹ️ [SocialPublisher:Reddit] ${skipReason}. Disparo pulado.`);
        await recordSocialDispatchTelemetry("reddit", "skipped", skipReason);
        await logSocialDispatch("reddit", "skipped", skipReason, {
          subreddit: reddit.subreddit,
          slug: payload.slug,
          already_submitted: true,
        });
        return { success: false, skipped: true, error: skipReason };
      }

      const isRateLimit = redditJsonErr.code.includes("RATELIMIT");
      const isForbidden =
        redditJsonErr.code.includes("SUBREDDIT_") ||
        redditJsonErr.code.includes("NO_LINKS") ||
        redditJsonErr.code.includes("NOTALLOWED");

      const reasonCode: FailureReasonCode = isRateLimit
        ? "REDDIT_RATE_LIMITED"
        : isForbidden
        ? "REDDIT_FORBIDDEN_ERROR"
        : "REDDIT_API_ERROR";

      const errMsg = `Reddit API Error [${redditJsonErr.code}]: ${redditJsonErr.message}`;
      console.error(`  ❌ [SocialPublisher:Reddit] ${errMsg}`);
      await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
      await logAITask({
        service: "social_reddit",
        action: "publish_post",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: reasonCode,
        message: errMsg.slice(0, 300),
        metadata: {
          subreddit: reddit.subreddit,
          slug: payload.slug,
          reddit_error_code: redditJsonErr.code,
        },
        is_retryable: isRateLimit,
      });
      return { success: false, error: errMsg };
    }

    if (!submitRes.ok) {
      const errMsg = submitData?.message || `HTTP ${submitRes.status} ao publicar no Reddit`;
      await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
      await logAITask({
        service: "social_reddit",
        action: "publish_post",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "REDDIT_API_ERROR",
        message: errMsg,
        metadata: { subreddit: reddit.subreddit, slug: payload.slug, http_status: submitRes.status },
        is_retryable: submitRes.status >= 500,
      });
      return { success: false, error: errMsg };
    }

    const postData = submitData?.json?.data || {};
    const postId = postData.id || postData.name || undefined;
    const thingName = postData.name ? String(postData.name) : null;
    const postUrl = postData.url ? String(postData.url) : undefined;

    // 3. Comentário complementar com TL;DR (best-effort, não-bloqueante)
    if (thingName && redditComment.trim()) {
      try {
        const commentBody = new URLSearchParams({
          api_type: "json",
          thing_id: thingName,
          text: redditComment,
        });
        await fetch("https://oauth.reddit.com/api/comment", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "User-Agent": reddit.userAgent,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: commentBody.toString(),
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        // Não-bloqueante: o post principal já foi criado com sucesso
      }
    }

    console.log(`  👽 [SocialPublisher:Reddit] Post publicado em r/${reddit.subreddit}! (ID: ${postId || "OK"})`);
    await recordSocialDispatchTelemetry(
      "reddit",
      "success",
      `Post publicado em r/${reddit.subreddit} (ID: ${postId || "OK"})`
    );
    await logSocialDispatch("reddit", "success", `Post publicado no Reddit r/${reddit.subreddit}`, {
      post_id: postId || null,
      post_url: postUrl || null,
      subreddit: reddit.subreddit,
      title: payload.title,
      slug: payload.slug,
    });

    return { success: true, postId, postUrl, messageId: postId };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    console.error(`  ❌ [SocialPublisher:Reddit] Exceção na requisição: ${errMsg}`);
    await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
    await logAITask({
      service: "social_reddit",
      action: "publish_post",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: "REDDIT_API_ERROR",
      message: `Exceção ao publicar no Reddit: ${errMsg.slice(0, 300)}`,
      error: err,
      metadata: { subreddit: reddit.subreddit, slug: payload.slug },
      is_retryable: true,
    });
    return { success: false, error: errMsg };
  }
}

// ============================================================================
// ORQUESTRADOR PRINCIPAL MULTI-CANAL
// ============================================================================

/**
 * Dispara automaticamente publicações nas redes sociais conectadas
 * (Telegram, X/Twitter, Instagram, Facebook e Reddit) de forma 100% não-bloqueante.
 */
export async function publishToSocialNetworks(
  payload: SocialArticlePayload
): Promise<SocialPublishResult> {
  console.log(`\n📢 [SocialPublisher] Iniciando distribuição social para: "${payload.title}"`);

  // Carrega configurações antes de gerar as copies para respeitar preferência de URL no X
  const settings = await getSocialSettingsAdmin();
  const copy = generateSocialCopy(payload, {
    twitterIncludeUrl: Boolean(settings.twitter_include_url),
  });

  // Executa o disparo para todos os canais de forma paralela e resiliente
  const [telegramOutcome, twitterOutcome, instagramOutcome, facebookOutcome, redditOutcome] =
    await Promise.allSettled([
      sendToTelegram(payload, copy.telegram, settings),
      sendToTwitter(payload, copy.twitter, settings),
      sendToInstagram(payload, copy.instagram, settings),
      sendToFacebook(payload, copy.facebook, settings),
      sendToReddit(payload, copy.redditTitle, copy.redditComment, settings),
    ]);

  const toResult = (outcome: PromiseSettledResult<ChannelPublishResult>): ChannelPublishResult =>
    outcome.status === "fulfilled"
      ? outcome.value
      : { success: false, error: outcome.reason?.message || String(outcome.reason) };

  const telegramResult = toResult(telegramOutcome);
  const twitterResult = toResult(twitterOutcome);
  const instagramResult = toResult(instagramOutcome);
  const facebookResult = toResult(facebookOutcome);
  const redditResult = toResult(redditOutcome);

  const fmt = (r: ChannelPublishResult) =>
    r.success ? "✅ OK" : r.skipped ? "⏭️ Pulado" : "❌ Falhou";

  console.log(
    `📢 [SocialPublisher] Concluído: Telegram: ${fmt(telegramResult)} | X/Twitter: ${fmt(
      twitterResult
    )} | Instagram: ${fmt(instagramResult)} | Facebook: ${fmt(facebookResult)} | Reddit: ${fmt(
      redditResult
    )}`
  );

  return {
    telegram: telegramResult,
    twitter: twitterResult,
    instagram: instagramResult,
    facebook: facebookResult,
    reddit: redditResult,
  };
}

// ============================================================================
// DIVULGAÇÃO CRUZADA DE EPISÓDIO DE PODCAST (TELEGRAM, X E FACEBOOK)
// ============================================================================

export interface PodcastSocialPayload {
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

export interface PodcastSocialCopy {
  telegram: string;
  twitter: string;
  facebook: string;
}

export interface PodcastSocialPublishResult {
  telegram: ChannelPublishResult;
  twitter: ChannelPublishResult;
  facebook: ChannelPublishResult;
}

/**
 * Gera copies dedicadas para divulgação do boletim diário em podcast
 * no Telegram (HTML), X/Twitter (<= 280 chars) e Facebook (Link Card).
 */
export function buildPodcastSocialCopy(
  payload: PodcastSocialPayload,
  options?: { twitterIncludeUrl?: boolean }
): PodcastSocialCopy {
  const cleanTitle = `🎙️ Ep. #${payload.episodeNumber}: ${payload.title.trim()}`;
  const bullets = payload.highlights.filter(Boolean).slice(0, 2);
  const hashtagsLine = "#Podcast #Games #NoticiasGames #Spotify";
  const safeSpotifyHref =
    payload.spotifyUrl && /^https:\/\/open\.spotify\.com\//i.test(payload.spotifyUrl)
      ? payload.spotifyUrl
      : null;

  // Telegram (HTML escapado, respeitando 1024 caracteres visíveis)
  const telegramBase = buildTelegramCopy({
    title: `🎙️ Ep. #${payload.episodeNumber} (${payload.durationFormatted}) — ${payload.title.trim()}`,
    bullets,
    url: payload.url,
    hashtagsLine,
    isRumor: false,
  });
  const telegram =
    safeSpotifyHref && getTelegramVisibleLength(telegramBase) < 920
      ? truncateTelegramCaption(
          `${telegramBase}\n\n🎧 <a href="${escapeTelegramHtml(safeSpotifyHref)}">Ouvir no Spotify</a>`,
          1024
        )
      : telegramBase;

  // X/Twitter (<= 280 chars, respeitando escolha com/sem URL)
  const twitter = buildTwitterCopy({
    hook: cleanTitle,
    bullets,
    url: payload.url,
    hashtagsLine: "#Podcast #Games #NoticiasGames",
    includeUrl: options?.twitterIncludeUrl ?? true,
  });

  // Facebook (Link Card Open Graph via campo `link`)
  const facebookLines = [
    `${cleanTitle} (${payload.durationFormatted})`,
    payload.summary.trim(),
    bullets.length > 0 ? bullets.map((b) => `▪️ ${b}`).join("\n") : "",
    safeSpotifyHref
      ? `🎧 Ouça no portal abaixo ou no Spotify: ${safeSpotifyHref}`
      : "🎧 Ouça agora no player oficial do portal:",
    hashtagsLine,
  ].filter(Boolean);

  return {
    telegram,
    twitter,
    facebook: facebookLines.join("\n\n"),
  };
}

/**
 * Anuncia um novo episódio do podcast nos canais ativos (Telegram, X e Facebook),
 * respeitando integralmente os switches, limites e auto-pausa de `/admin/redes`.
 */
export async function publishPodcastEpisodeToSocials(
  payload: PodcastSocialPayload
): Promise<PodcastSocialPublishResult> {
  console.log(`\n🎙️ [SocialPublisher:Podcast] Divulgando Ep. #${payload.episodeNumber}: "${payload.title}"`);
  const settings = await getSocialSettingsAdmin();
  const copy = buildPodcastSocialCopy(payload, {
    twitterIncludeUrl: Boolean(settings.twitter_include_url),
  });

  const articleLikePayload: SocialArticlePayload = {
    title: `Ep. #${payload.episodeNumber}: ${payload.title}`,
    slug: `podcast/${payload.slug}`,
    url: payload.url,
    tldr: payload.highlights,
    category: "geral",
    coverImageUrl: payload.coverImageUrl,
    isRumor: false,
    reliabilityScore: 5,
    platforms: [],
  };

  const [telegramOutcome, twitterOutcome, facebookOutcome] = await Promise.allSettled([
    sendToTelegram(articleLikePayload, copy.telegram, settings),
    sendToTwitter(articleLikePayload, copy.twitter, settings),
    sendToFacebook(articleLikePayload, copy.facebook, settings),
  ]);

  const toResult = (outcome: PromiseSettledResult<ChannelPublishResult>): ChannelPublishResult =>
    outcome.status === "fulfilled"
      ? outcome.value
      : { success: false, error: outcome.reason?.message || String(outcome.reason) };

  return {
    telegram: toResult(telegramOutcome),
    twitter: toResult(twitterOutcome),
    facebook: toResult(facebookOutcome),
  };
}
