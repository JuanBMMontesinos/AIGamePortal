/**
 * ==============================================================================
 * PROJETO: Made By AI Games (Fase 4 - Painel Administrativo de Redes Sociais)
 * MÓDULO: lib/data/social-admin.ts
 * ==============================================================================
 *
 * Camada de acesso a dados exclusiva para a área administrativa /admin/redes.
 * Garante segurança com padrão desabilitado para o X e telemetria de disparos.
 */

import { createAdminClient, hasSupabaseAdminConfig } from "@/lib/supabase/server";
import { SocialSettings, TwitterPriorityMode } from "@/types/database";
import { getTwitterQuotaDateKey } from "@/lib/utils/news-priority";

export type TelegramChatIdSource = "TELEGRAM_CHAT_ID" | "TELEGRAM_CHANNEL_ID" | "none";

export interface ResolvedTelegramCredentials {
  botToken: string | null;
  chatId: string | null;
  chatIdSource: TelegramChatIdSource;
  isConfigured: boolean;
  missingFields: string[];
}

export interface ResolvedFacebookCredentials {
  pageId: string | null;
  accessToken: string | null;
  isConfigured: boolean;
  missingFields: string[];
}

export interface ResolvedRedditCredentials {
  clientId: string | null;
  clientSecret: string | null;
  refreshToken: string | null;
  userAgent: string;
  subreddit: string;
  isConfigured: boolean;
  missingFields: string[];
}

export interface ResolvedTwitterCredentials {
  apiKey: string | null;
  apiSecret: string | null;
  accessToken: string | null;
  accessSecret: string | null;
  isConfigured: boolean;
  missingFields: string[];
  placeholderFields: string[];
}

export interface SocialAdminKPIs {
  isTwitterEnabled: boolean;
  isTelegramEnabled: boolean;
  isInstagramEnabled: boolean;
  isFacebookEnabled: boolean;
  isRedditEnabled: boolean;
  twitterDisabledReason: string | null;
  telegramDisabledReason: string | null;
  instagramDisabledReason: string | null;
  facebookDisabledReason: string | null;
  redditDisabledReason: string | null;
  redditTargetSubreddit: string;
  isTwitterConfigured: boolean;
  isTelegramConfigured: boolean;
  isInstagramConfigured: boolean;
  isFacebookConfigured: boolean;
  isRedditConfigured: boolean;
  twitterMissingFields: string[];
  twitterPlaceholderFields: string[];
  twitterApiKeyMasked: string | null;
  twitterAccessTokenMasked: string | null;
  telegramBotTokenMasked: string | null;
  telegramChatId: string | null;
  telegramChatIdSource: TelegramChatIdSource;
  instagramTokenMasked: string | null;
  instagramAccountIdMasked: string | null;
  facebookPageIdMasked: string | null;
  facebookTokenMasked: string | null;
  redditClientIdMasked: string | null;
  redditRefreshTokenMasked: string | null;
  twitterPriorityMode: TwitterPriorityMode;
  twitterDailyLimit: number;
  twitterDailyCountToday: number;
  twitterIncludeUrl: boolean;
  twitterAutoPauseEnabled: boolean;
  lastTwitterDispatchedAt: string | null;
  lastTwitterDispatchStatus: string;
  lastTwitterDispatchLog: string | null;
  lastTelegramDispatchedAt: string | null;
  lastTelegramDispatchStatus: string;
  lastTelegramDispatchLog: string | null;
  lastInstagramDispatchedAt: string | null;
  lastInstagramDispatchStatus: string;
  lastInstagramDispatchLog: string | null;
  lastFacebookDispatchedAt: string | null;
  lastFacebookDispatchStatus: string;
  lastFacebookDispatchLog: string | null;
  lastRedditDispatchedAt: string | null;
  lastRedditDispatchStatus: string;
  lastRedditDispatchLog: string | null;
  isServiceRoleConfigured?: boolean;
  serverConfigError?: string | null;
}

export const DEFAULT_SOCIAL_SETTINGS: SocialSettings = {
  id: "default",
  is_twitter_enabled: false,
  is_telegram_enabled: true,
  is_instagram_enabled: false,
  is_facebook_enabled: false,
  is_reddit_enabled: false,
  twitter_disabled_reason: "Aguardando recarga de créditos no X Developer Portal",
  telegram_disabled_reason: null,
  instagram_disabled_reason: "Aguardando configuração da Meta Graph API",
  facebook_disabled_reason: "Aguardando configuração da Meta Graph API (Facebook Page)",
  reddit_disabled_reason: "Aguardando aprovação na Responsible Builder Policy do Reddit",
  reddit_target_subreddit: "MadeByAiGames",
  twitter_priority_mode: "official_only",
  twitter_min_reliability: 4,
  twitter_allow_rumors: false,
  twitter_allowed_categories: [],
  twitter_daily_limit: 5,
  twitter_daily_count: 0,
  twitter_daily_count_date: null,
  twitter_auto_pause_enabled: true,
  twitter_include_url: false,
  last_twitter_dispatched_at: null,
  last_twitter_dispatch_status: "idle",
  last_twitter_dispatch_log: null,
  last_telegram_dispatched_at: null,
  last_telegram_dispatch_status: "idle",
  last_telegram_dispatch_log: null,
  last_instagram_dispatched_at: null,
  last_instagram_dispatch_status: "idle",
  last_instagram_dispatch_log: null,
  last_facebook_dispatched_at: null,
  last_facebook_dispatch_status: "idle",
  last_facebook_dispatch_log: null,
  last_reddit_dispatched_at: null,
  last_reddit_dispatch_status: "idle",
  last_reddit_dispatch_log: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const TWITTER_ADVANCED_COLUMNS = [
  "twitter_priority_mode",
  "twitter_min_reliability",
  "twitter_allow_rumors",
  "twitter_allowed_categories",
  "twitter_daily_limit",
  "twitter_daily_count",
  "twitter_daily_count_date",
  "twitter_auto_pause_enabled",
  "twitter_include_url",
] as const;

const INSTAGRAM_COLUMNS = [
  "is_instagram_enabled",
  "instagram_disabled_reason",
  "last_instagram_dispatch",
] as const;

const FACEBOOK_REDDIT_COLUMNS = [
  "is_facebook_enabled",
  "facebook_disabled_reason",
  "last_facebook_dispatch",
  "is_reddit_enabled",
  "reddit_disabled_reason",
  "reddit_target_subreddit",
  "last_reddit_dispatch",
] as const;

function isMissingTwitterAdvancedColumnError(error: unknown): boolean {
  const code = String((error as any)?.code || "");
  const message = String((error as any)?.message || "").toLowerCase();
  if (code !== "42703" && code !== "PGRST204" && !message.includes("column")) {
    return false;
  }
  return TWITTER_ADVANCED_COLUMNS.some((col) => message.includes(col));
}

function isMissingSocialColumnError(error: unknown): boolean {
  const code = String((error as any)?.code || "");
  const message = String((error as any)?.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (message.includes("column") &&
      (INSTAGRAM_COLUMNS.some((col) => message.includes(col)) ||
        TWITTER_ADVANCED_COLUMNS.some((col) => message.includes(col)) ||
        FACEBOOK_REDDIT_COLUMNS.some((col) => message.includes(col))))
  );
}

function hasConfiguredSupabaseUrl(): boolean {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  return Boolean(url && !url.includes("your-project") && url.startsWith("http"));
}

function buildFailClosedSocialSettings(reason: string): SocialSettings {
  return {
    ...DEFAULT_SOCIAL_SETTINGS,
    is_twitter_enabled: false,
    is_telegram_enabled: false,
    is_instagram_enabled: false,
    is_facebook_enabled: false,
    is_reddit_enabled: false,
    telegram_disabled_reason: reason,
  };
}

function isPlaceholderCredential(value: string, prefixes: string[]): boolean {
  const lower = value.trim().toLowerCase();
  if (!lower) return true;
  if (lower.includes("_example") || lower.includes("placeholder")) return true;
  return prefixes.some((prefix) => lower.includes(prefix));
}

/**
 * Resolve e valida as credenciais da Página do Facebook (Meta Graph API).
 */
export function resolveFacebookCredentials(): ResolvedFacebookCredentials {
  const rawPageId = process.env.FACEBOOK_PAGE_ID?.trim() || "";
  const rawToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim() || "";

  const pageId = isPlaceholderCredential(rawPageId, ["your-facebook", "seu-page-id"])
    ? null
    : rawPageId;
  const accessToken = isPlaceholderCredential(rawToken, ["your-facebook", "seu-token"])
    ? null
    : rawToken;

  const missingFields: string[] = [];
  if (!pageId) missingFields.push("FACEBOOK_PAGE_ID");
  if (!accessToken) missingFields.push("FACEBOOK_PAGE_ACCESS_TOKEN");

  return {
    pageId,
    accessToken,
    isConfigured: Boolean(pageId && accessToken),
    missingFields,
  };
}

const DEFAULT_REDDIT_SUBREDDIT = "MadeByAiGames";
const DEFAULT_REDDIT_USER_AGENT = "web:madebyaigames:v1.0 (by /u/MadeByAiGamesBot)";
const SUBREDDIT_REGEX = /^[A-Za-z0-9_]{3,21}$/;

/**
 * Normaliza e valida o nome de um subreddit (remove /r/ ou r/ inicial e restringe caracteres válidos).
 */
export function sanitizeSubredditName(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^\/?r\//i, "").replace(/\/+$/, "");
  if (!SUBREDDIT_REGEX.test(cleaned)) return null;
  if (isPlaceholderCredential(cleaned, ["your-subreddit", "seu_subreddit"])) return null;
  return cleaned;
}

/**
 * Resolve e valida as credenciais OAuth2 do Reddit (para uso em subreddit oficial próprio).
 */
export function resolveRedditCredentials(dbSubreddit?: string | null): ResolvedRedditCredentials {
  const rawClientId = process.env.REDDIT_CLIENT_ID?.trim() || "";
  const rawClientSecret = process.env.REDDIT_CLIENT_SECRET?.trim() || "";
  const rawRefreshToken = process.env.REDDIT_REFRESH_TOKEN?.trim() || "";
  const rawUserAgent = process.env.REDDIT_USER_AGENT?.trim() || "";

  const clientId = isPlaceholderCredential(rawClientId, ["your-reddit"]) ? null : rawClientId;
  const clientSecret = isPlaceholderCredential(rawClientSecret, ["your-reddit"])
    ? null
    : rawClientSecret;
  const refreshToken = isPlaceholderCredential(rawRefreshToken, ["your-reddit"])
    ? null
    : rawRefreshToken;

  const userAgent =
    rawUserAgent && !isPlaceholderCredential(rawUserAgent, ["your-reddit"])
      ? rawUserAgent
      : DEFAULT_REDDIT_USER_AGENT;

  const subreddit =
    sanitizeSubredditName(dbSubreddit) ||
    sanitizeSubredditName(process.env.REDDIT_SUBREDDIT) ||
    DEFAULT_REDDIT_SUBREDDIT;

  const missingFields: string[] = [];
  if (!clientId) missingFields.push("REDDIT_CLIENT_ID");
  if (!clientSecret) missingFields.push("REDDIT_CLIENT_SECRET");
  if (!refreshToken) missingFields.push("REDDIT_REFRESH_TOKEN");

  return {
    clientId,
    clientSecret,
    refreshToken,
    userAgent,
    subreddit,
    isConfigured: Boolean(clientId && clientSecret && refreshToken),
    missingFields,
  };
}

export interface ResolvedInstagramCredentials {
  accessToken: string | null;
  accountId: string | null;
  isConfigured: boolean;
  missingFields: string[];
}

/**
 * Resolve e valida as credenciais do Instagram Business (Meta Graph API).
 */
export function resolveInstagramCredentials(): ResolvedInstagramCredentials {
  const rawToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim() || "";
  const rawAccountId =
    (process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || process.env.INSTAGRAM_ACCOUNT_ID)?.trim() || "";

  const isPlaceholderToken =
    !rawToken || rawToken.includes("_example") || rawToken.toLowerCase().includes("your-instagram");
  const isPlaceholderAccount =
    !rawAccountId ||
    rawAccountId.includes("_example") ||
    rawAccountId.toLowerCase().includes("your-instagram");

  const accessToken = isPlaceholderToken ? null : rawToken;
  const accountId = isPlaceholderAccount ? null : rawAccountId;

  const missingFields: string[] = [];
  if (!accessToken) missingFields.push("INSTAGRAM_ACCESS_TOKEN");
  if (!accountId) missingFields.push("INSTAGRAM_BUSINESS_ACCOUNT_ID");

  return {
    accessToken,
    accountId,
    isConfigured: Boolean(accessToken && accountId),
    missingFields,
  };
}

const PLACEHOLDER_TELEGRAM_CHAT_IDS = new Set([
  "@aigameportal_noticias",
  "aigameportal_noticias",
  "@aigameportalbot",
  "aigameportalbot",
]);

const PLACEHOLDER_TELEGRAM_CHAT_SUBSTRINGS = [
  "_example",
  "your-telegram",
  "seu_canal",
  "meucanal",
  "placeholder",
];

function isPlaceholderTelegramChatId(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  if (PLACEHOLDER_TELEGRAM_CHAT_IDS.has(normalized)) return true;
  return PLACEHOLDER_TELEGRAM_CHAT_SUBSTRINGS.some((sub) => normalized.includes(sub));
}

const PLACEHOLDER_TWITTER_SUBSTRINGS = [
  "your-twitter",
  "your_twitter",
  "_example",
  "example_",
  "placeholder",
  "changeme",
  "replace_me",
  "sua_api_",
  "seu_api_",
  "seu_novo_access_",
];

function isPlaceholderTwitterCredential(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;
  return PLACEHOLDER_TWITTER_SUBSTRINGS.some((sub) => normalized.includes(sub));
}

/**
 * Resolve e valida as credenciais OAuth 1.0a do X (Twitter), rejeitando valores vazios ou placeholders.
 */
export function resolveTwitterCredentials(): ResolvedTwitterCredentials {
  const fields: Array<{
    envName: string;
    key: "apiKey" | "apiSecret" | "accessToken" | "accessSecret";
  }> = [
    { envName: "TWITTER_API_KEY", key: "apiKey" },
    { envName: "TWITTER_API_SECRET", key: "apiSecret" },
    { envName: "TWITTER_ACCESS_TOKEN", key: "accessToken" },
    { envName: "TWITTER_ACCESS_SECRET", key: "accessSecret" },
  ];

  const resolved: Record<"apiKey" | "apiSecret" | "accessToken" | "accessSecret", string | null> = {
    apiKey: null,
    apiSecret: null,
    accessToken: null,
    accessSecret: null,
  };
  const missingFields: string[] = [];
  const placeholderFields: string[] = [];

  for (const field of fields) {
    const raw = process.env[field.envName]?.trim() || "";
    if (!raw) {
      missingFields.push(field.envName);
      continue;
    }
    if (isPlaceholderTwitterCredential(raw)) {
      missingFields.push(field.envName);
      placeholderFields.push(field.envName);
      continue;
    }
    resolved[field.key] = raw;
  }

  return {
    apiKey: resolved.apiKey,
    apiSecret: resolved.apiSecret,
    accessToken: resolved.accessToken,
    accessSecret: resolved.accessSecret,
    isConfigured: Boolean(
      resolved.apiKey && resolved.apiSecret && resolved.accessToken && resolved.accessSecret
    ),
    missingFields,
    placeholderFields,
  };
}

/**
 * Resolve e valida as credenciais do Telegram (TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID || TELEGRAM_CHANNEL_ID),
 * rejeitando placeholders de exemplo ou legados obsoletos tanto no token quanto no chat/channel ID.
 */
export function resolveTelegramCredentials(): ResolvedTelegramCredentials {
  const rawToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const isPlaceholderToken =
    !rawToken || rawToken.includes("_example") || rawToken.toLowerCase().includes("your-telegram");
  const botToken = isPlaceholderToken ? null : rawToken;

  const rawChatId = process.env.TELEGRAM_CHAT_ID?.trim() || "";
  const rawChannelId = process.env.TELEGRAM_CHANNEL_ID?.trim() || "";

  let chatId: string | null = null;
  let chatIdSource: TelegramChatIdSource = "none";

  if (!isPlaceholderTelegramChatId(rawChatId)) {
    chatId = rawChatId;
    chatIdSource = "TELEGRAM_CHAT_ID";
  } else if (!isPlaceholderTelegramChatId(rawChannelId)) {
    chatId = rawChannelId;
    chatIdSource = "TELEGRAM_CHANNEL_ID";
  }

  const missingFields: string[] = [];
  if (!botToken) missingFields.push("TELEGRAM_BOT_TOKEN");
  if (!chatId) missingFields.push("TELEGRAM_CHAT_ID/TELEGRAM_CHANNEL_ID");

  return {
    botToken,
    chatId,
    chatIdSource,
    isConfigured: Boolean(botToken && chatId),
    missingFields,
  };
}

/**
 * Mascara uma chave de API ou token para exibição segura na interface
 */
export function maskSecretKey(secret?: string | null): string | null {
  if (!secret || typeof secret !== "string") return null;
  const trimmed = secret.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return "********";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

/**
 * Carrega as configurações globais de redes sociais.
 * Exige service_role por conta das políticas RLS de social_settings.
 * Aplica fail-closed quando o Supabase está configurado sem SUPABASE_SERVICE_ROLE_KEY ou falha na leitura.
 */
export async function getSocialSettingsAdmin(): Promise<SocialSettings> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      if (hasConfiguredSupabaseUrl()) {
        const reason =
          "SUPABASE_SERVICE_ROLE_KEY ausente — envio social bloqueado por segurança (RLS)";
        console.warn(`[Social Admin] ${reason}.`);
        return buildFailClosedSocialSettings(reason);
      }
      return { ...DEFAULT_SOCIAL_SETTINGS };
    }

    const { data, error } = await supabase
      .from("social_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      const reason = `Erro ao consultar social_settings (${error.message}) — envio bloqueado por segurança`;
      console.warn(`[Social Admin] ${reason}`);
      return buildFailClosedSocialSettings(reason);
    }

    if (!data) {
      return { ...DEFAULT_SOCIAL_SETTINGS };
    }

    return {
      ...DEFAULT_SOCIAL_SETTINGS,
      ...(data as Partial<SocialSettings>),
    };
  } catch (err: any) {
    const reason = `Exceção ao carregar social_settings (${err?.message || err}) — envio bloqueado por segurança`;
    console.warn(`[Social Admin] ${reason}`);
    return buildFailClosedSocialSettings(reason);
  }
}

/**
 * Atualiza o status de habilitação e motivos do X e Telegram
 */
export async function updateSocialSettingsAdmin(
  payload: Partial<SocialSettings>
): Promise<{ success: boolean; settings?: SocialSettings; error?: string }> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return {
        success: false,
        error: "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor. Não é possível salvar configurações sociais.",
      };
    }

    const updateData = {
      ...payload,
      id: "default",
      updated_at: new Date().toISOString(),
    };

    let { data, error } = await (supabase.from("social_settings") as any)
      .upsert(updateData)
      .select()
      .single();

    if (error && isMissingSocialColumnError(error)) {
      const hasFacebookOrRedditChanges =
        payload.is_facebook_enabled !== undefined ||
        payload.facebook_disabled_reason !== undefined ||
        payload.is_reddit_enabled !== undefined ||
        payload.reddit_disabled_reason !== undefined ||
        payload.reddit_target_subreddit !== undefined;
      const hasTwitterAdvancedChanges = TWITTER_ADVANCED_COLUMNS.some(
        (col) => (payload as Record<string, any>)[col] !== undefined
      );
      if (isMissingTwitterAdvancedColumnError(error) || hasTwitterAdvancedChanges) {
        return {
          success: false,
          error:
            "As colunas de controle avançado do X ainda não existem em social_settings. Aplique a migration 20261215000002 no Supabase.",
        };
      }
      const hasInstagramChanges =
        payload.is_instagram_enabled !== undefined || payload.instagram_disabled_reason !== undefined;

      const legacyPayload: Record<string, any> = {
        id: "default",
        updated_at: updateData.updated_at,
      };
      if (payload.is_twitter_enabled !== undefined) {
        legacyPayload.is_twitter_enabled = payload.is_twitter_enabled;
      }
      if (payload.is_telegram_enabled !== undefined) {
        legacyPayload.is_telegram_enabled = payload.is_telegram_enabled;
      }
      if (payload.twitter_disabled_reason !== undefined) {
        legacyPayload.twitter_disabled_reason = payload.twitter_disabled_reason;
      }
      if (payload.telegram_disabled_reason !== undefined) {
        legacyPayload.telegram_disabled_reason = payload.telegram_disabled_reason;
      }

      const fallbackRes = await (supabase.from("social_settings") as any)
        .upsert(legacyPayload)
        .select()
        .single();

      if (hasFacebookOrRedditChanges) {
        return {
          success: false,
          error:
            "As colunas de controle do Facebook e Reddit ainda não existem em social_settings. Aplique a migration 20261216000001_social_facebook_and_reddit.sql no Supabase.",
        };
      }

      if (hasInstagramChanges) {
        return {
          success: false,
          error:
            "As colunas de controle do Instagram ainda não existem em social_settings. Aplique a migration 20260928000001 no Supabase.",
        };
      }

      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) {
      return { success: false, error: error.message };
    }

    return {
      success: true,
      settings: {
        ...DEFAULT_SOCIAL_SETTINGS,
        ...(data as Partial<SocialSettings>),
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro desconhecido ao salvar configurações." };
  }
}

/**
 * Retorna os KPIs e status consolidados para a interface /admin/redes
 */
export async function getSocialKPIsAdmin(): Promise<SocialAdminKPIs> {
  const settings = await getSocialSettingsAdmin();
  const twitter = resolveTwitterCredentials();
  const telegram = resolveTelegramCredentials();
  const instagram = resolveInstagramCredentials();
  const facebook = resolveFacebookCredentials();
  const reddit = resolveRedditCredentials(settings.reddit_target_subreddit);
  const hasUrl = hasConfiguredSupabaseUrl();
  const serviceRoleOk = hasUrl ? hasSupabaseAdminConfig() : true;
  const reason = settings.telegram_disabled_reason || "";
  const isDbFailureReason =
    reason.startsWith("SUPABASE_SERVICE_ROLE_KEY ausente") ||
    reason.startsWith("Erro ao consultar social_settings") ||
    reason.startsWith("Exceção ao carregar social_settings");

  const serverConfigError = !serviceRoleOk
    ? "SUPABASE_SERVICE_ROLE_KEY ausente no servidor — configurações de redes sociais bloqueadas por segurança (RLS)."
    : isDbFailureReason
    ? reason
    : null;

  const todayKey = getTwitterQuotaDateKey();
  const twitterDailyCountToday =
    settings.twitter_daily_count_date === todayKey
      ? Math.max(0, Number(settings.twitter_daily_count) || 0)
      : 0;

  return {
    isTwitterEnabled: settings.is_twitter_enabled,
    isTelegramEnabled: settings.is_telegram_enabled,
    isInstagramEnabled: settings.is_instagram_enabled,
    isFacebookEnabled: settings.is_facebook_enabled,
    isRedditEnabled: settings.is_reddit_enabled,
    twitterDisabledReason: settings.twitter_disabled_reason,
    telegramDisabledReason: settings.telegram_disabled_reason,
    instagramDisabledReason: settings.instagram_disabled_reason,
    facebookDisabledReason: settings.facebook_disabled_reason,
    redditDisabledReason: settings.reddit_disabled_reason,
    redditTargetSubreddit: reddit.subreddit,
    isTwitterConfigured: twitter.isConfigured,
    isTelegramConfigured: telegram.isConfigured,
    isInstagramConfigured: instagram.isConfigured,
    isFacebookConfigured: facebook.isConfigured,
    isRedditConfigured: reddit.isConfigured,
    twitterMissingFields: twitter.missingFields,
    twitterPlaceholderFields: twitter.placeholderFields,
    twitterApiKeyMasked: maskSecretKey(twitter.apiKey),
    twitterAccessTokenMasked: maskSecretKey(twitter.accessToken),
    telegramBotTokenMasked: maskSecretKey(telegram.botToken),
    telegramChatId: telegram.chatId,
    telegramChatIdSource: telegram.chatIdSource,
    instagramTokenMasked: maskSecretKey(instagram.accessToken),
    instagramAccountIdMasked: maskSecretKey(instagram.accountId),
    facebookPageIdMasked: maskSecretKey(facebook.pageId),
    facebookTokenMasked: maskSecretKey(facebook.accessToken),
    redditClientIdMasked: maskSecretKey(reddit.clientId),
    redditRefreshTokenMasked: maskSecretKey(reddit.refreshToken),
    twitterPriorityMode: settings.twitter_priority_mode || "official_only",
    twitterDailyLimit: Number.isFinite(settings.twitter_daily_limit) ? settings.twitter_daily_limit : 5,
    twitterDailyCountToday,
    twitterIncludeUrl: Boolean(settings.twitter_include_url),
    twitterAutoPauseEnabled: settings.twitter_auto_pause_enabled !== false,
    lastTwitterDispatchedAt: settings.last_twitter_dispatched_at,
    lastTwitterDispatchStatus: settings.last_twitter_dispatch_status,
    lastTwitterDispatchLog: settings.last_twitter_dispatch_log,
    lastTelegramDispatchedAt: settings.last_telegram_dispatched_at,
    lastTelegramDispatchStatus: settings.last_telegram_dispatch_status,
    lastTelegramDispatchLog: settings.last_telegram_dispatch_log,
    lastInstagramDispatchedAt: settings.last_instagram_dispatched_at,
    lastInstagramDispatchStatus: settings.last_instagram_dispatch_status,
    lastInstagramDispatchLog: settings.last_instagram_dispatch_log,
    lastFacebookDispatchedAt: settings.last_facebook_dispatched_at,
    lastFacebookDispatchStatus: settings.last_facebook_dispatch_status,
    lastFacebookDispatchLog: settings.last_facebook_dispatch_log,
    lastRedditDispatchedAt: settings.last_reddit_dispatched_at,
    lastRedditDispatchStatus: settings.last_reddit_dispatch_status,
    lastRedditDispatchLog: settings.last_reddit_dispatch_log,
    isServiceRoleConfigured: serviceRoleOk,
    serverConfigError,
  };
}

/**
 * Registra telemetria de um disparo social no banco de dados
 */
export async function recordSocialDispatchTelemetry(
  channel: "twitter" | "telegram" | "instagram" | "facebook" | "reddit",
  status: "success" | "failed" | "skipped",
  log: string
): Promise<void> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return;

    const nowIso = new Date().toISOString();
    const safeLog = log.slice(0, 1000);
    const payload =
      channel === "twitter"
        ? {
            last_twitter_dispatched_at: nowIso,
            last_twitter_dispatch_status: status,
            last_twitter_dispatch_log: safeLog,
          }
        : channel === "telegram"
        ? {
            last_telegram_dispatched_at: nowIso,
            last_telegram_dispatch_status: status,
            last_telegram_dispatch_log: safeLog,
          }
        : channel === "instagram"
        ? {
            last_instagram_dispatched_at: nowIso,
            last_instagram_dispatch_status: status,
            last_instagram_dispatch_log: safeLog,
          }
        : channel === "facebook"
        ? {
            last_facebook_dispatched_at: nowIso,
            last_facebook_dispatch_status: status,
            last_facebook_dispatch_log: safeLog,
          }
        : {
            last_reddit_dispatched_at: nowIso,
            last_reddit_dispatch_status: status,
            last_reddit_dispatch_log: safeLog,
          };

    const { error } = await (supabase.from("social_settings") as any).upsert({
      id: "default",
      ...payload,
      updated_at: nowIso,
    });

    if (
      error &&
      isMissingSocialColumnError(error) &&
      (channel === "instagram" || channel === "facebook" || channel === "reddit")
    ) {
      return;
    }

    if (error) {
      console.warn(`[Social Admin] Falha ao persistir telemetria do ${channel}: ${error.message}`);
    }
  } catch (err: any) {
    console.warn(`[Social Admin] Falha ao registrar telemetria do ${channel}:`, err?.message || err);
  }
}

/**
 * Desativa automaticamente os disparos do X em social_settings (Auto-pausa em HTTP 402/401/403).
 * Utiliza apenas colunas legadas para funcionar mesmo antes da aplicação de novas migrations.
 */
export async function autoPauseTwitterChannel(reason: string): Promise<boolean> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return false;

    const nowIso = new Date().toISOString();
    const { error } = await (supabase.from("social_settings") as any).upsert({
      id: "default",
      is_twitter_enabled: false,
      twitter_disabled_reason: reason.slice(0, 500),
      last_twitter_dispatched_at: nowIso,
      last_twitter_dispatch_status: "failed",
      last_twitter_dispatch_log: reason.slice(0, 1000),
      updated_at: nowIso,
    });

    if (error) {
      console.warn(`[Social Admin] Falha ao persistir auto-pausa do X: ${error.message}`);
      return false;
    }

    return true;
  } catch (err: any) {
    console.warn(`[Social Admin] Exceção ao persistir auto-pausa do X:`, err?.message || err);
    return false;
  }
}

/**
 * Incrementa de forma resiliente a contagem diária de tweets enviados no fuso BRT.
 */
export async function incrementTwitterDailyCount(todayKey: string = getTwitterQuotaDateKey()): Promise<number> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return 1;

    const { data, error: selectError } = await supabase
      .from("social_settings")
      .select("twitter_daily_count, twitter_daily_count_date")
      .eq("id", "default")
      .maybeSingle();

    if (selectError && isMissingSocialColumnError(selectError)) {
      return 1;
    }

    const row = data as { twitter_daily_count?: number; twitter_daily_count_date?: string | null } | null;
    const prevCount =
      row?.twitter_daily_count_date === todayKey
        ? Math.max(0, Number(row?.twitter_daily_count) || 0)
        : 0;
    const nextCount = prevCount + 1;

    const { error: upsertError } = await (supabase.from("social_settings") as any).upsert({
      id: "default",
      twitter_daily_count: nextCount,
      twitter_daily_count_date: todayKey,
      updated_at: new Date().toISOString(),
    });

    if (upsertError && !isMissingSocialColumnError(upsertError)) {
      console.warn(`[Social Admin] Falha ao atualizar contagem diária do X: ${upsertError.message}`);
    }

    return nextCount;
  } catch (err: any) {
    console.warn(`[Social Admin] Exceção ao incrementar contagem diária do X:`, err?.message || err);
    return 1;
  }
}
