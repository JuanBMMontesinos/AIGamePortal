/**
 * ==============================================================================
 * PROJETO: Made By AI Games (Fase 4 - Painel Administrativo do Discord)
 * MÓDULO: lib/data/discord-admin.ts
 * ==============================================================================
 *
 * Camada de acesso a dados exclusiva para a área administrativa /admin/discord.
 * Garante segurança com padrão desabilitado e consultas paginadas de histórico.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createServerClient,
  createAdminClient,
  hasSupabaseAdminConfig,
} from "@/lib/supabase/server";
import { DiscordSettings, FreeGameHistory } from "@/types/database";
import { DEFAULT_DISCORD_INVITE_URL } from "@/lib/constants/socials";

export type DiscordWebhookSource = "database" | "env" | "none";
export type DiscordInviteSource = "database" | "env" | "default";

export interface DiscordAdminKPIs {
  isDealsEnabled: boolean;
  isNewsEnabled: boolean;
  dealsDisabledReason: string | null;
  newsDisabledReason: string | null;
  inviteUrl: string;
  inviteUrlSource: DiscordInviteSource;
  hasInviteDbOverride: boolean;
  isDealsWebhookConfigured: boolean;
  isNewsWebhookConfigured: boolean;
  dealsWebhookMasked: string | null;
  newsWebhookMasked: string | null;
  dealsWebhookSource: DiscordWebhookSource;
  newsWebhookSource: DiscordWebhookSource;
  hasDealsDbOverride: boolean;
  hasNewsDbOverride: boolean;
  totalFreeGamesPosted: number;
  lastDealsDispatchedAt: string | null;
  lastDealsDispatchStatus: string;
  lastDealsDispatchLog: string | null;
  lastNewsDispatchedAt: string | null;
  lastNewsDispatchStatus: string;
  lastNewsDispatchLog: string | null;
  isServiceRoleConfigured?: boolean;
  serverConfigError?: string | null;
}

export const DEFAULT_DISCORD_SETTINGS: DiscordSettings = {
  id: "default",
  is_deals_enabled: false,
  is_news_enabled: false,
  deals_disabled_reason: "Envio de jogos grátis pausado pelo administrador",
  news_disabled_reason: "Envio de breaking news pausado pelo administrador",
  invite_url: null,
  deals_webhook_url: null,
  news_webhook_url: null,
  last_deals_dispatched_at: null,
  last_deals_dispatch_status: "idle",
  last_deals_dispatch_log: null,
  last_news_dispatched_at: null,
  last_news_dispatch_status: "idle",
  last_news_dispatch_log: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+(?:\?.*)?$/i;

const DISCORD_INVITE_CODE_REGEX = /^[A-Za-z0-9-]{2,64}$/;
const DISCORD_SHORT_INVITE_HOSTS = new Set(["discord.gg", "www.discord.gg"]);
const DISCORD_FULL_INVITE_HOSTS = new Set([
  "discord.com",
  "www.discord.com",
  "discordapp.com",
  "www.discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
]);

/**
 * Extrai o código de convite de uma URL oficial do Discord (discord.gg/codigo ou discord.com/invite/codigo).
 * Rejeita URLs sem HTTPS, credenciais embutidas, portas customizadas, webhooks ou domínios não oficiais.
 */
export function extractDiscordInviteCode(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password || parsed.port) return null;

    const host = parsed.hostname.toLowerCase();
    const segments = parsed.pathname.split("/").filter(Boolean);

    if (DISCORD_SHORT_INVITE_HOSTS.has(host)) {
      if (segments.length !== 1) return null;
      const code = segments[0];
      return DISCORD_INVITE_CODE_REGEX.test(code) ? code : null;
    }

    if (DISCORD_FULL_INVITE_HOSTS.has(host)) {
      if (segments.length !== 2 || segments[0].toLowerCase() !== "invite") {
        return null;
      }
      const code = segments[1];
      return DISCORD_INVITE_CODE_REGEX.test(code) ? code : null;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Valida se a URL informada é um link oficial de convite de servidor Discord.
 */
export function isValidDiscordInviteUrl(url?: string | null): boolean {
  return extractDiscordInviteCode(url) !== null;
}

/**
 * Normaliza qualquer variante oficial de convite do Discord para `https://discord.gg/<codigo>`.
 */
export function normalizeDiscordInviteUrl(url?: string | null): string | null {
  const code = extractDiscordInviteCode(url);
  return code ? `https://discord.gg/${code}` : null;
}

/**
 * Resolve o link público de convite do Discord e sua origem:
 * Banco (`discord_settings.invite_url`) > Variável de Ambiente (`NEXT_PUBLIC_DISCORD_URL`) > Padrão do Código.
 */
export function resolveDiscordInviteUrlWithSource(
  dbUrl?: string | null,
  envUrl?: string | null
): { url: string; source: DiscordInviteSource } {
  const normalizedDb = normalizeDiscordInviteUrl(dbUrl);
  if (normalizedDb) {
    return { url: normalizedDb, source: "database" };
  }

  const normalizedEnv = normalizeDiscordInviteUrl(envUrl);
  if (normalizedEnv) {
    return { url: normalizedEnv, source: "env" };
  }

  return { url: DEFAULT_DISCORD_INVITE_URL, source: "default" };
}

/**
 * Resolve apenas a URL ativa de convite do Discord seguindo a precedência Banco > .env > Padrão.
 */
export function resolveDiscordInviteUrl(
  dbUrl?: string | null,
  envUrl?: string | null
): string {
  return resolveDiscordInviteUrlWithSource(dbUrl, envUrl).url;
}

/**
 * Consulta segura server-side do link público de convite do Discord para Header, Footer, Sidebar e Artigos.
 * Usa service_role para ler apenas `invite_url` ou a RPC SECURITY DEFINER `get_discord_public_invite`
 * quando apenas a anonKey está disponível, degradando silenciosamente para `.env` / padrão.
 */
export async function getPublicDiscordInviteUrl(): Promise<string> {
  const envUrl = process.env.NEXT_PUBLIC_DISCORD_URL;

  try {
    const adminClient = createAdminClient();
    if (adminClient) {
      const { data, error } = await adminClient
        .from("discord_settings")
        .select("invite_url")
        .eq("id", "default")
        .maybeSingle();

      if (!error && data && typeof (data as { invite_url?: unknown }).invite_url === "string") {
        return resolveDiscordInviteUrl((data as { invite_url: string }).invite_url, envUrl);
      }
      return resolveDiscordInviteUrl(null, envUrl);
    }

    const publicClient = createServerClient();
    if (publicClient) {
      const { data, error } = await publicClient.rpc("get_discord_public_invite");
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        const rpcInvite =
          row && typeof (row as { invite_url?: unknown }).invite_url === "string"
            ? (row as { invite_url: string }).invite_url
            : null;
        return resolveDiscordInviteUrl(rpcInvite, envUrl);
      }
    }
  } catch {
    // Fallback silencioso para não quebrar renderização pública se a migration ainda não tiver sido aplicada
  }

  return resolveDiscordInviteUrl(null, envUrl);
}

function hasConfiguredSupabaseUrl(): boolean {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  return Boolean(url && !url.includes("your-project") && url.startsWith("http"));
}

/**
 * Valida se uma URL de Webhook do Discord é autêntica e não é placeholder/mascarada.
 */
export function isValidDiscordWebhookUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    trimmed.includes("...") ||
    trimmed.includes("***") ||
    trimmed.includes("example_webhook_url")
  ) {
    return false;
  }
  return DISCORD_WEBHOOK_REGEX.test(trimmed);
}

/**
 * Resolve o webhook ativo e sua origem seguindo a precedência Opção A (Banco > Variável de Ambiente),
 * validando estritamente cada candidato para que uma URL corrompida no banco não bloqueie o fallback de ENV.
 */
export function resolveDiscordWebhookWithSource(
  dbUrl?: string | null,
  envUrl?: string | null
): { url: string | null; source: DiscordWebhookSource } {
  if (isValidDiscordWebhookUrl(dbUrl)) {
    return { url: dbUrl!.trim(), source: "database" };
  }

  if (isValidDiscordWebhookUrl(envUrl)) {
    return { url: envUrl!.trim(), source: "env" };
  }

  return { url: null, source: "none" };
}

/**
 * Resolve o webhook ativo seguindo a precedência Opção A (Banco > Variável de Ambiente).
 * Ignora valores vazios, placeholders de exemplo ou URLs inválidas/mascaradas.
 */
export function resolveDiscordWebhookUrl(
  dbUrl?: string | null,
  envUrl?: string | null
): string | null {
  return resolveDiscordWebhookWithSource(dbUrl, envUrl).url;
}

/**
 * Mascara uma URL de Webhook do Discord para exibição segura na interface,
 * preservando eventuais query strings (como ?thread_id=...) sem expor o token.
 */
export function maskDiscordWebhookUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parts = trimmed.split("/api/webhooks/");
    if (parts.length === 2) {
      const originPrefix = parts[0];
      const rest = parts[1];
      const queryIndex = rest.indexOf("?");
      const basePath = queryIndex >= 0 ? rest.slice(0, queryIndex) : rest;
      const querySuffix = queryIndex >= 0 ? rest.slice(queryIndex) : "";
      const [id, token] = basePath.split("/");
      if (token && token.length > 8) {
        return `${originPrefix}/api/webhooks/${id}/${token.slice(0, 4)}...${token.slice(-4)}${querySuffix}`;
      }
      return `${originPrefix}/api/webhooks/${id}/***${querySuffix}`;
    }
  } catch {
    // Fallback básico
  }

  if (trimmed.length > 25) {
    return `${trimmed.slice(0, 32)}...${trimmed.slice(-6)}`;
  }
  return trimmed;
}

async function getDiscordSettingsWithDiagnostic(): Promise<{
  settings: DiscordSettings;
  serverConfigError: string | null;
}> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      if (hasConfiguredSupabaseUrl()) {
        const msg =
          "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor — configurações do Discord em modo somente fallback (RLS exige service_role).";
        console.warn(`[Discord Admin] ${msg}`);
        return { settings: { ...DEFAULT_DISCORD_SETTINGS }, serverConfigError: msg };
      }
      return { settings: { ...DEFAULT_DISCORD_SETTINGS }, serverConfigError: null };
    }

    const { data, error } = await supabase
      .from("discord_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      console.warn("[Discord Admin] Erro ao carregar discord_settings:", error.message);
      return {
        settings: { ...DEFAULT_DISCORD_SETTINGS },
        serverConfigError: `Falha ao consultar discord_settings no Supabase: ${error.message}`,
      };
    }

    if (!data) {
      return { settings: { ...DEFAULT_DISCORD_SETTINGS }, serverConfigError: null };
    }

    return { settings: data as DiscordSettings, serverConfigError: null };
  } catch (err: any) {
    console.warn("[Discord Admin] Falha ao carregar configurações do banco, usando default:", err);
    return {
      settings: { ...DEFAULT_DISCORD_SETTINGS },
      serverConfigError: `Exceção ao carregar discord_settings: ${err?.message || "erro inesperado"}`,
    };
  }
}

/**
 * Carrega as configurações globais do Discord (sempre garantindo false caso não haja registro).
 * Exige service_role por conta das políticas RLS de discord_settings.
 */
export async function getDiscordSettingsAdmin(): Promise<DiscordSettings> {
  const { settings } = await getDiscordSettingsWithDiagnostic();
  return settings;
}

/**
 * Atualiza o status de habilitação e parâmetros do bot no Discord
 */
export async function updateDiscordSettingsAdmin(
  payload: Partial<DiscordSettings>
): Promise<{ success: boolean; settings?: DiscordSettings; error?: string }> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return {
        success: false,
        error: "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor. Não é possível salvar configurações do Discord.",
      };
    }

    const updateData = {
      ...payload,
      id: "default",
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await (supabase.from("discord_settings") as any)
      .upsert(updateData)
      .select()
      .single();

    if (error) {
      const msg = error.message || "";
      if (
        msg.includes("invite_url") &&
        (msg.includes("schema cache") || msg.includes("does not exist"))
      ) {
        return {
          success: false,
          error:
            "A coluna 'invite_url' ainda não existe em discord_settings. Execute a migration 'supabase/migrations/20261215000001_discord_invite_url.sql' no Supabase SQL Editor.",
        };
      }
      return { success: false, error: error.message };
    }

    return { success: true, settings: data as DiscordSettings };
  } catch (err: any) {
    return { success: false, error: err?.message || "Exceção ao atualizar configurações do Discord" };
  }
}

async function upsertDiscordDispatchTelemetry(
  fields: Record<string, any>,
  channelLabel: string,
  clientOverride?: SupabaseClient<any> | null
): Promise<void> {
  try {
    const supabase = clientOverride || createAdminClient();
    if (!supabase) return;

    const { error } = await (supabase.from("discord_settings") as any).upsert({
      id: "default",
      ...fields,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.warn(`[Discord Admin] Falha ao persistir telemetria de ${channelLabel}: ${error.message}`);
    }
  } catch (err: any) {
    console.warn(`[Discord Admin] Exceção ao atualizar telemetria de ${channelLabel}: ${err?.message || err}`);
  }
}

/**
 * Registra telemetria de disparo de Jogos Grátis (Deals) na tabela public.discord_settings
 */
export async function recordDiscordDealsDispatchTelemetry(
  status: "idle" | "success" | "failed" | "skipped",
  log: string,
  clientOverride?: SupabaseClient<any> | null
): Promise<void> {
  await upsertDiscordDispatchTelemetry(
    {
      last_deals_dispatched_at: new Date().toISOString(),
      last_deals_dispatch_status: status,
      last_deals_dispatch_log: log.slice(0, 1000),
    },
    "Jogos Grátis",
    clientOverride
  );
}

/**
 * Registra telemetria de disparo de Breaking News na tabela public.discord_settings
 */
export async function recordDiscordNewsDispatchTelemetry(
  status: "idle" | "success" | "failed" | "skipped",
  log: string,
  clientOverride?: SupabaseClient<any> | null
): Promise<void> {
  await upsertDiscordDispatchTelemetry(
    {
      last_news_dispatched_at: new Date().toISOString(),
      last_news_dispatch_status: status,
      last_news_dispatch_log: log.slice(0, 1000),
    },
    "Breaking News",
    clientOverride
  );
}

/**
 * Consolida métricas, status de webhooks e indicadores de saúde para o dashboard
 */
export async function getDiscordKPIsAdmin(): Promise<DiscordAdminKPIs> {
  const { settings, serverConfigError: settingsError } =
    await getDiscordSettingsWithDiagnostic();
  const hasUrl = hasConfiguredSupabaseUrl();
  const serviceRoleOk = hasUrl ? hasSupabaseAdminConfig() : true;

  // Precedência Opção A: Override no banco (discord_settings) tem prioridade sobre .env
  const inviteResolution = resolveDiscordInviteUrlWithSource(
    settings.invite_url,
    process.env.NEXT_PUBLIC_DISCORD_URL
  );
  const hasInviteDbOverride = Boolean(settings.invite_url && settings.invite_url.trim());

  const dealsResolution = resolveDiscordWebhookWithSource(
    settings.deals_webhook_url,
    process.env.DISCORD_WEBHOOK_FREE_GAMES
  );
  const newsResolution = resolveDiscordWebhookWithSource(
    settings.news_webhook_url,
    process.env.DISCORD_WEBHOOK_NEWS
  );

  const isDealsWebhookConfigured = Boolean(dealsResolution.url);
  const isNewsWebhookConfigured = Boolean(newsResolution.url);
  const hasDealsDbOverride = Boolean(settings.deals_webhook_url && settings.deals_webhook_url.trim());
  const hasNewsDbOverride = Boolean(settings.news_webhook_url && settings.news_webhook_url.trim());

  let totalFreeGamesPosted = 0;

  try {
    const supabase = createAdminClient() || createServerClient();
    if (supabase) {
      const { count, error } = await supabase
        .from("free_games_history")
        .select("*", { count: "exact", head: true });

      if (!error && typeof count === "number") {
        totalFreeGamesPosted = count;
      }
    }
  } catch {
    // Fallback gracioso
  }

  return {
    isDealsEnabled: settings.is_deals_enabled,
    isNewsEnabled: settings.is_news_enabled,
    dealsDisabledReason: settings.deals_disabled_reason,
    newsDisabledReason: settings.news_disabled_reason,
    inviteUrl: inviteResolution.url,
    inviteUrlSource: inviteResolution.source,
    hasInviteDbOverride,
    isDealsWebhookConfigured,
    isNewsWebhookConfigured,
    dealsWebhookMasked: maskDiscordWebhookUrl(dealsResolution.url),
    newsWebhookMasked: maskDiscordWebhookUrl(newsResolution.url),
    dealsWebhookSource: dealsResolution.source,
    newsWebhookSource: newsResolution.source,
    hasDealsDbOverride,
    hasNewsDbOverride,
    totalFreeGamesPosted,
    lastDealsDispatchedAt: settings.last_deals_dispatched_at,
    lastDealsDispatchStatus: settings.last_deals_dispatch_status,
    lastDealsDispatchLog: settings.last_deals_dispatch_log,
    lastNewsDispatchedAt: settings.last_news_dispatched_at,
    lastNewsDispatchStatus: settings.last_news_dispatch_status,
    lastNewsDispatchLog: settings.last_news_dispatch_log,
    isServiceRoleConfigured: serviceRoleOk,
    serverConfigError:
      settingsError ||
      (hasUrl && !serviceRoleOk
        ? "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor — configurações do Discord em modo somente fallback (RLS exige service_role)."
        : null),
  };
}

/**
 * Obtém a lista paginada de ofertas já disparadas no Discord com suporte a busca
 */
export async function getDiscordDealsHistoryAdmin(options?: {
  search?: string;
  limit?: number;
  page?: number;
}): Promise<{
  items: FreeGameHistory[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const limit = options?.limit || 15;
  const page = Math.max(1, options?.page || 1);
  const offset = (page - 1) * limit;

  try {
    const supabase = createAdminClient() || createServerClient();
    if (!supabase) return { items: [], total: 0, page: 1, totalPages: 1 };

    let query = supabase
      .from("free_games_history")
      .select("*", { count: "exact" });

    if (options?.search && options.search.trim()) {
      const term = options.search.trim();
      query = query.or(`title.ilike.%${term}%,platform.ilike.%${term}%`);
    }

    query = query.order("posted_at", { ascending: false }).range(offset, offset + limit - 1);

    const { data, count, error } = await query;

    if (error || !data) {
      console.warn("[Discord Admin] Erro ao consultar free_games_history:", error?.message);
      return { items: [], total: 0, page: 1, totalPages: 1 };
    }

    const total = count || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      items: data as FreeGameHistory[],
      total,
      page,
      totalPages,
    };
  } catch (err) {
    console.warn("[Discord Admin] Exceção ao consultar histórico:", err);
    return { items: [], total: 0, page: 1, totalPages: 1 };
  }
}
