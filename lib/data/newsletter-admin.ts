import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseUrlConfig,
} from "@/lib/supabase/server";
import { NewsletterSettings, NewsletterSubscriber } from "@/types/database";
import {
  isMissingColumnError,
  resolveNewsletterFromAddress,
} from "@/lib/services/newsletter-email";

const SERVICE_ROLE_MISSING_ERROR =
  "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor (RLS exige service_role).";

function shouldUseOfflineMock(): boolean {
  return process.env.NODE_ENV !== "production" && !hasSupabaseUrlConfig();
}

function getStrictAdminClient(actionLabel: string) {
  const supabase = createAdminClient();
  if (!supabase) {
    console.error(
      `[Newsletter Admin] SUPABASE_SERVICE_ROLE_KEY ausente em ${actionLabel} — acesso bloqueado por segurança (RLS exige service_role).`
    );
  }
  return supabase;
}

export interface NewsletterAdminKPIs {
  isEnabled: boolean;
  disabledReason: string | null;
  activeSubscribers: number;
  pendingSubscribers: number;
  inactiveSubscribers: number;
  totalSubscribers: number;
  churnRate: number;
  isResendConfigured: boolean;
  resendApiKeyMasked: string | null;
  resendFromEmail: string;
  lastDispatchedAt: string | null;
  lastDispatchStatus: string;
  lastDispatchLog: string | null;
  isServiceRoleConfigured: boolean;
  serverConfigError: string | null;
}

export const DEFAULT_NEWSLETTER_SETTINGS: NewsletterSettings = {
  id: "default",
  is_enabled: false,
  disabled_reason: "Aguardando configuração e homologação do serviço Resend",
  sender_name: "Made By AI Games",
  sender_email: process.env.RESEND_FROM_EMAIL || "newsletter@madebyaigames.work",
  test_recipient_email: null,
  last_dispatched_at: null,
  last_dispatch_status: "idle",
  last_dispatch_log: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

async function getNewsletterSettingsWithDiagnostic(): Promise<{
  settings: NewsletterSettings;
  serverConfigError: string | null;
}> {
  if (shouldUseOfflineMock()) {
    return { settings: { ...DEFAULT_NEWSLETTER_SETTINGS }, serverConfigError: null };
  }

  try {
    const supabase = getStrictAdminClient("getNewsletterSettingsAdmin");
    if (!supabase) {
      return {
        settings: {
          ...DEFAULT_NEWSLETTER_SETTINGS,
          disabled_reason: SERVICE_ROLE_MISSING_ERROR,
        },
        serverConfigError: SERVICE_ROLE_MISSING_ERROR,
      };
    }

    const { data, error } = await supabase
      .from("newsletter_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      console.error("[Newsletter Admin] Erro ao carregar newsletter_settings:", error);
      return {
        settings: {
          ...DEFAULT_NEWSLETTER_SETTINGS,
          disabled_reason: `Erro ao consultar newsletter_settings: ${error.message}`,
        },
        serverConfigError: `Falha ao consultar newsletter_settings no Supabase: ${error.message}`,
      };
    }

    if (!data) {
      return { settings: { ...DEFAULT_NEWSLETTER_SETTINGS }, serverConfigError: null };
    }

    return { settings: data as NewsletterSettings, serverConfigError: null };
  } catch (err: any) {
    console.warn("[Newsletter Admin] Falha ao carregar settings do banco, usando default:", err);
    return {
      settings: {
        ...DEFAULT_NEWSLETTER_SETTINGS,
        disabled_reason: `Falha ao conectar ao Supabase: ${err?.message || "erro inesperado"}`,
      },
      serverConfigError: `Exceção ao carregar newsletter_settings: ${err?.message || "erro inesperado"}`,
    };
  }
}

/**
 * Carrega as configurações globais da Newsletter (sempre garantindo is_enabled: false caso não haja registro)
 */
export async function getNewsletterSettingsAdmin(): Promise<NewsletterSettings> {
  const { settings } = await getNewsletterSettingsWithDiagnostic();
  return settings;
}

/**
 * Atualiza o status de habilitação e parâmetros da newsletter
 */
export async function updateNewsletterSettingsAdmin(
  payload: Partial<NewsletterSettings>
): Promise<{ success: boolean; settings?: NewsletterSettings; error?: string; statusCode?: number }> {
  if (shouldUseOfflineMock()) {
    return {
      success: true,
      settings: {
        ...DEFAULT_NEWSLETTER_SETTINGS,
        ...payload,
        updated_at: new Date().toISOString(),
      },
    };
  }

  try {
    const supabase = getStrictAdminClient("updateNewsletterSettingsAdmin");
    if (!supabase) {
      return { success: false, statusCode: 503, error: SERVICE_ROLE_MISSING_ERROR };
    }

    const updateData = {
      ...payload,
      id: "default",
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await (supabase.from("newsletter_settings") as any)
      .upsert(updateData)
      .select("*")
      .single();

    if (error) {
      console.error("[Newsletter Admin] Erro ao atualizar settings:", error);
      return { success: false, error: error.message };
    }

    return { success: true, settings: data as NewsletterSettings };
  } catch (err: any) {
    console.error("[Newsletter Admin] Exceção ao atualizar settings:", err);
    return { success: false, error: err?.message || "Erro inesperado." };
  }
}

/**
 * Calcula os KPIs do módulo de Newsletter
 */
export async function getNewsletterKPIsAdmin(): Promise<NewsletterAdminKPIs> {
  const { settings, serverConfigError: settingsError } =
    await getNewsletterSettingsWithDiagnostic();
  const serviceRoleOk = hasSupabaseAdminConfig();

  const resendApiKey = process.env.RESEND_API_KEY || "";
  const isResendConfigured = Boolean(
    resendApiKey &&
      resendApiKey.startsWith("re_") &&
      !resendApiKey.includes("your_resend") &&
      !resendApiKey.includes("your-api-key")
  );

  const resendApiKeyMasked = isResendConfigured
    ? `${resendApiKey.slice(0, 6)}••••••••${resendApiKey.slice(-4)}`
    : null;

  const resendFromEmail = resolveNewsletterFromAddress(settings);

  if (shouldUseOfflineMock()) {
    return {
      isEnabled: settings.is_enabled,
      disabledReason: settings.disabled_reason,
      activeSubscribers: 128,
      pendingSubscribers: 4,
      inactiveSubscribers: 6,
      totalSubscribers: 138,
      churnRate: 4.48,
      isResendConfigured,
      resendApiKeyMasked,
      resendFromEmail,
      lastDispatchedAt: settings.last_dispatched_at,
      lastDispatchStatus: settings.last_dispatch_status,
      lastDispatchLog: settings.last_dispatch_log,
      isServiceRoleConfigured: serviceRoleOk,
      serverConfigError: null,
    };
  }

  try {
    const supabase = getStrictAdminClient("getNewsletterKPIsAdmin");
    if (!supabase) {
      return {
        isEnabled: settings.is_enabled,
        disabledReason: settings.disabled_reason,
        activeSubscribers: 0,
        pendingSubscribers: 0,
        inactiveSubscribers: 0,
        totalSubscribers: 0,
        churnRate: 0,
        isResendConfigured,
        resendApiKeyMasked,
        resendFromEmail,
        lastDispatchedAt: settings.last_dispatched_at,
        lastDispatchStatus: settings.last_dispatch_status,
        lastDispatchLog: settings.last_dispatch_log,
        isServiceRoleConfigured: false,
        serverConfigError: settingsError || SERVICE_ROLE_MISSING_ERROR,
      };
    }

    // Consulta contagens separando Ativos (confirmados), Pendentes (aguardando Double Opt-In) e Descadastrados (opt-out)
    const [
      { count: activeCount, error: activeError },
      { count: pendingCount, error: pendingError },
      { count: inactiveCount, error: inactiveError },
      { count: totalCount, error: totalError },
    ] = await Promise.all([
      supabase
        .from("newsletter_subscribers")
        .select("*", { count: "exact", head: true })
        .eq("is_active", true),
      supabase
        .from("newsletter_subscribers")
        .select("*", { count: "exact", head: true })
        .eq("is_active", false)
        .is("unsubscribed_at", null),
      supabase
        .from("newsletter_subscribers")
        .select("*", { count: "exact", head: true })
        .eq("is_active", false)
        .not("unsubscribed_at", "is", null),
      supabase
        .from("newsletter_subscribers")
        .select("*", { count: "exact", head: true }),
    ]);

    const firstQueryError = activeError || pendingError || inactiveError || totalError;
    if (firstQueryError) {
      console.error("[Newsletter Admin] Erro ao contar assinantes:", firstQueryError);
    }

    const active = activeCount || 0;
    const pending = pendingCount || 0;
    const inactive = inactiveCount || 0;
    const total = totalCount || 0;
    const confirmedAndOptedOut = active + inactive;
    const churn =
      confirmedAndOptedOut > 0
        ? Number(((inactive / confirmedAndOptedOut) * 100).toFixed(2))
        : 0;

    const serverConfigError =
      settingsError ||
      (firstQueryError
        ? `Falha ao consultar newsletter_subscribers: ${firstQueryError.message}`
        : null);

    return {
      isEnabled: settings.is_enabled,
      disabledReason: settings.disabled_reason,
      activeSubscribers: active,
      pendingSubscribers: pending,
      inactiveSubscribers: inactive,
      totalSubscribers: total,
      churnRate: churn,
      isResendConfigured,
      resendApiKeyMasked,
      resendFromEmail,
      lastDispatchedAt: settings.last_dispatched_at,
      lastDispatchStatus: settings.last_dispatch_status,
      lastDispatchLog: settings.last_dispatch_log,
      isServiceRoleConfigured: serviceRoleOk,
      serverConfigError,
    };
  } catch (err: any) {
    console.warn("[Newsletter Admin] Erro ao buscar contagens:", err);
    return {
      isEnabled: settings.is_enabled,
      disabledReason: settings.disabled_reason,
      activeSubscribers: 0,
      pendingSubscribers: 0,
      inactiveSubscribers: 0,
      totalSubscribers: 0,
      churnRate: 0,
      isResendConfigured,
      resendApiKeyMasked,
      resendFromEmail,
      lastDispatchedAt: settings.last_dispatched_at,
      lastDispatchStatus: settings.last_dispatch_status,
      lastDispatchLog: settings.last_dispatch_log,
      isServiceRoleConfigured: serviceRoleOk,
      serverConfigError:
        settingsError || `Exceção ao consultar newsletter_subscribers: ${err?.message || "erro inesperado"}`,
    };
  }
}

/**
 * Consulta a lista de inscritos com suporte a busca e filtros
 */
export async function getNewsletterSubscribersAdmin(options?: {
  search?: string;
  status?: "all" | "active" | "pending" | "inactive";
  limit?: number;
}): Promise<NewsletterSubscriber[]> {
  const search = (options?.search || "").trim().toLowerCase();
  const status = options?.status || "all";
  const limit = options?.limit || 100;

  if (shouldUseOfflineMock()) {
    const mockList: NewsletterSubscriber[] = [
      {
        id: "mock-sub-1",
        email: "lucas.gamer@gmail.com",
        is_active: true,
        status: "confirmed",
        subscribed_at: "2026-09-14T12:00:00Z",
        unsubscribed_at: null,
      },
      {
        id: "mock-sub-2",
        email: "ana.clara.games@outlook.com",
        is_active: true,
        status: "confirmed",
        subscribed_at: "2026-09-15T09:30:00Z",
        unsubscribed_at: null,
      },
      {
        id: "mock-sub-3",
        email: "rodrigo.tech@yahoo.com.br",
        is_active: false,
        status: "unsubscribed",
        subscribed_at: "2026-09-10T15:20:00Z",
        unsubscribed_at: "2026-09-15T18:00:00Z",
      },
      {
        id: "mock-sub-4",
        email: "marcos.rpg@uol.com.br",
        is_active: false,
        status: "pending",
        subscribed_at: "2026-09-16T08:15:00Z",
        unsubscribed_at: null,
      },
    ];

    return mockList.filter((s) => {
      const matchSearch = !search || s.email.toLowerCase().includes(search);
      const matchStatus =
        status === "all" ||
        (status === "active" && s.is_active) ||
        (status === "pending" && !s.is_active && !s.unsubscribed_at) ||
        (status === "inactive" && !s.is_active && Boolean(s.unsubscribed_at));
      return matchSearch && matchStatus;
    });
  }

  try {
    const supabase = getStrictAdminClient("getNewsletterSubscribersAdmin");
    if (!supabase) return [];

    let query = supabase
      .from("newsletter_subscribers")
      .select("*")
      .order("subscribed_at", { ascending: false })
      .limit(limit);

    if (status === "active") {
      query = query.eq("is_active", true);
    } else if (status === "pending") {
      query = query.eq("is_active", false).is("unsubscribed_at", null);
    } else if (status === "inactive") {
      query = query.eq("is_active", false).not("unsubscribed_at", "is", null);
    }

    if (search) {
      query = query.ilike("email", `%${search}%`);
    }

    const { data, error } = await query;
    if (error || !data) {
      console.warn("[Newsletter Admin] Erro ao listar assinantes:", error);
      return [];
    }

    return data as NewsletterSubscriber[];
  } catch (err) {
    console.warn("[Newsletter Admin] Exceção ao listar assinantes:", err);
    return [];
  }
}

/**
 * Alterna manualmente o status de um assinante
 */
export async function toggleSubscriberActiveAdmin(
  id: string,
  is_active: boolean
): Promise<{ success: boolean; error?: string; statusCode?: number }> {
  if (shouldUseOfflineMock()) {
    return { success: true };
  }

  try {
    const supabase = getStrictAdminClient("toggleSubscriberActiveAdmin");
    if (!supabase) {
      return { success: false, statusCode: 503, error: SERVICE_ROLE_MISSING_ERROR };
    }

    const nowIso = new Date().toISOString();
    const payload = is_active
      ? { is_active: true, unsubscribed_at: null, status: "confirmed", confirmed_at: nowIso }
      : { is_active: false, unsubscribed_at: nowIso, status: "unsubscribed" };

    let { error } = await (supabase.from("newsletter_subscribers") as any)
      .update(payload)
      .eq("id", id);

    if (error && isMissingColumnError(error)) {
      const fallbackPayload = is_active
        ? { is_active: true, unsubscribed_at: null }
        : { is_active: false, unsubscribed_at: nowIso };
      const fallbackRes = await (supabase.from("newsletter_subscribers") as any)
        .update(fallbackPayload)
        .eq("id", id);
      error = fallbackRes.error;
    }

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

/**
 * Remove um assinante permanentemente
 */
export async function deleteSubscriberAdmin(
  id: string
): Promise<{ success: boolean; error?: string; statusCode?: number }> {
  if (shouldUseOfflineMock()) {
    return { success: true };
  }

  try {
    const supabase = getStrictAdminClient("deleteSubscriberAdmin");
    if (!supabase) {
      return { success: false, statusCode: 503, error: SERVICE_ROLE_MISSING_ERROR };
    }

    const { error } = await supabase
      .from("newsletter_subscribers")
      .delete()
      .eq("id", id);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}
