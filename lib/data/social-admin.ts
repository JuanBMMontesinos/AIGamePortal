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
import { SocialSettings } from "@/types/database";

export type TelegramChatIdSource = "TELEGRAM_CHAT_ID" | "TELEGRAM_CHANNEL_ID" | "none";

export interface ResolvedTelegramCredentials {
  botToken: string | null;
  chatId: string | null;
  chatIdSource: TelegramChatIdSource;
  isConfigured: boolean;
  missingFields: string[];
}

export interface SocialAdminKPIs {
  isTwitterEnabled: boolean;
  isTelegramEnabled: boolean;
  twitterDisabledReason: string | null;
  telegramDisabledReason: string | null;
  isTwitterConfigured: boolean;
  isTelegramConfigured: boolean;
  twitterApiKeyMasked: string | null;
  twitterAccessTokenMasked: string | null;
  telegramBotTokenMasked: string | null;
  telegramChatId: string | null;
  telegramChatIdSource: TelegramChatIdSource;
  lastTwitterDispatchedAt: string | null;
  lastTwitterDispatchStatus: string;
  lastTwitterDispatchLog: string | null;
  lastTelegramDispatchedAt: string | null;
  lastTelegramDispatchStatus: string;
  lastTelegramDispatchLog: string | null;
  isServiceRoleConfigured?: boolean;
  serverConfigError?: string | null;
}

export const DEFAULT_SOCIAL_SETTINGS: SocialSettings = {
  id: "default",
  is_twitter_enabled: false,
  is_telegram_enabled: true,
  twitter_disabled_reason: "Aguardando recarga de créditos no X Developer Portal",
  telegram_disabled_reason: null,
  last_twitter_dispatched_at: null,
  last_twitter_dispatch_status: "idle",
  last_twitter_dispatch_log: null,
  last_telegram_dispatched_at: null,
  last_telegram_dispatch_status: "idle",
  last_telegram_dispatch_log: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function hasConfiguredSupabaseUrl(): boolean {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  return Boolean(url && !url.includes("your-project") && url.startsWith("http"));
}

function buildFailClosedSocialSettings(reason: string): SocialSettings {
  return {
    ...DEFAULT_SOCIAL_SETTINGS,
    is_twitter_enabled: false,
    is_telegram_enabled: false,
    telegram_disabled_reason: reason,
  };
}

/**
 * Resolve e valida as credenciais do Telegram (TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID || TELEGRAM_CHANNEL_ID),
 * rejeitando placeholders de exemplo como sufixo `_example`.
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

  if (rawChatId) {
    chatId = rawChatId;
    chatIdSource = "TELEGRAM_CHAT_ID";
  } else if (rawChannelId) {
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

    return data as SocialSettings;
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

    const { data, error } = await (supabase.from("social_settings") as any)
      .upsert(updateData)
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, settings: data as SocialSettings };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro desconhecido ao salvar configurações." };
  }
}

/**
 * Retorna os KPIs e status consolidados para a interface /admin/redes
 */
export async function getSocialKPIsAdmin(): Promise<SocialAdminKPIs> {
  const settings = await getSocialSettingsAdmin();

  const twitterApiKey = process.env.TWITTER_API_KEY?.trim();
  const twitterApiSecret = process.env.TWITTER_API_SECRET?.trim();
  const twitterAccessToken = process.env.TWITTER_ACCESS_TOKEN?.trim();
  const twitterAccessSecret = process.env.TWITTER_ACCESS_SECRET?.trim();
  const isTwitterConfigured = Boolean(
    twitterApiKey && twitterApiSecret && twitterAccessToken && twitterAccessSecret
  );

  const telegram = resolveTelegramCredentials();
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

  return {
    isTwitterEnabled: settings.is_twitter_enabled,
    isTelegramEnabled: settings.is_telegram_enabled,
    twitterDisabledReason: settings.twitter_disabled_reason,
    telegramDisabledReason: settings.telegram_disabled_reason,
    isTwitterConfigured,
    isTelegramConfigured: telegram.isConfigured,
    twitterApiKeyMasked: maskSecretKey(twitterApiKey),
    twitterAccessTokenMasked: maskSecretKey(twitterAccessToken),
    telegramBotTokenMasked: maskSecretKey(telegram.botToken),
    telegramChatId: telegram.chatId,
    telegramChatIdSource: telegram.chatIdSource,
    lastTwitterDispatchedAt: settings.last_twitter_dispatched_at,
    lastTwitterDispatchStatus: settings.last_twitter_dispatch_status,
    lastTwitterDispatchLog: settings.last_twitter_dispatch_log,
    lastTelegramDispatchedAt: settings.last_telegram_dispatched_at,
    lastTelegramDispatchStatus: settings.last_telegram_dispatch_status,
    lastTelegramDispatchLog: settings.last_telegram_dispatch_log,
    isServiceRoleConfigured: serviceRoleOk,
    serverConfigError,
  };
}

/**
 * Registra telemetria de um disparo social no banco de dados
 */
export async function recordSocialDispatchTelemetry(
  channel: "twitter" | "telegram",
  status: "success" | "failed" | "skipped",
  log: string
): Promise<void> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return;

    const payload =
      channel === "twitter"
        ? {
            last_twitter_dispatched_at: new Date().toISOString(),
            last_twitter_dispatch_status: status,
            last_twitter_dispatch_log: log.slice(0, 1000),
          }
        : {
            last_telegram_dispatched_at: new Date().toISOString(),
            last_telegram_dispatch_status: status,
            last_telegram_dispatch_log: log.slice(0, 1000),
          };

    const { error } = await (supabase.from("social_settings") as any).upsert({
      id: "default",
      ...payload,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.warn(`[Social Admin] Falha ao persistir telemetria do ${channel}: ${error.message}`);
    }
  } catch (err: any) {
    console.warn(`[Social Admin] Falha ao registrar telemetria do ${channel}:`, err?.message || err);
  }
}
