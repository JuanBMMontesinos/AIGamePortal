import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseUrlConfig,
} from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/utils";
import {
  DEFAULT_CONTACT_EMAIL,
  DEFAULT_EDITORIAL_RESPONSIBLE,
} from "@/lib/constants/contact";
import {
  PodcastEpisode,
  PodcastEpisodeStatus,
  PodcastSettings,
} from "@/types/database";
import {
  DEFAULT_PODCAST_SHOW_AUTHOR,
  DEFAULT_PODCAST_SHOW_DESCRIPTION,
  DEFAULT_PODCAST_SHOW_TITLE,
} from "@/lib/data/podcast";
import {
  deletePodcastObjectFromR2,
  resolveR2Config,
} from "@/lib/services/r2-storage";

export const DEFAULT_PODCAST_SETTINGS: PodcastSettings = {
  id: "default",
  is_enabled: false,
  disabled_reason:
    "Aguardando configuração do Cloudflare R2 e ativação no painel /admin/podcast",
  publish_mode: "published",
  auto_post_socials: true,
  show_title: DEFAULT_PODCAST_SHOW_TITLE,
  show_description: DEFAULT_PODCAST_SHOW_DESCRIPTION,
  show_author: DEFAULT_PODCAST_SHOW_AUTHOR,
  owner_name: DEFAULT_EDITORIAL_RESPONSIBLE,
  owner_email: DEFAULT_CONTACT_EMAIL,
  cover_image_url: null,
  spotify_show_url: null,
  host_a_name: "Lucas",
  host_a_voice: "Puck",
  host_b_name: "Maya",
  host_b_voice: "Kore",
  max_articles: 6,
  min_articles: 2,
  target_duration_minutes: 7,
  last_generated_at: null,
  last_generation_status: "idle",
  last_generation_log: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export interface PodcastAdminKPIs {
  isEnabled: boolean;
  publishMode: "published" | "draft";
  autoPostSocials: boolean;
  isR2Configured: boolean;
  r2MissingFields: string[];
  r2InvalidFields: string[];
  r2BucketName: string | null;
  r2PublicBaseUrl: string | null;
  rssUrl: string;
  spotifyShowUrl: string | null;
  totalEpisodes: number;
  publishedEpisodes: number;
  draftEpisodes: number;
  averageDurationSeconds: number;
  lastGeneratedAt: string | null;
  lastGenerationStatus: string;
  lastGenerationLog: string | null;
  isServiceRoleConfigured: boolean;
  serverConfigError: string | null;
}

function buildFailClosedPodcastSettings(reason: string): PodcastSettings {
  return {
    ...DEFAULT_PODCAST_SETTINGS,
    is_enabled: false,
    disabled_reason: reason,
  };
}

/**
 * Carrega configurações globais do podcast (restrito a service_role).
 * Opera fail-closed quando o Supabase está configurado sem SUPABASE_SERVICE_ROLE_KEY.
 */
export async function getPodcastSettingsAdmin(): Promise<PodcastSettings> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      if (hasSupabaseUrlConfig()) {
        return buildFailClosedPodcastSettings(
          "SUPABASE_SERVICE_ROLE_KEY ausente — pipeline de podcast bloqueado por segurança (RLS)"
        );
      }
      return { ...DEFAULT_PODCAST_SETTINGS };
    }

    const { data, error } = await supabase
      .from("podcast_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      return buildFailClosedPodcastSettings(
        `Erro ao consultar podcast_settings (${error.message})`
      );
    }

    if (!data) {
      return { ...DEFAULT_PODCAST_SETTINGS };
    }

    return {
      ...DEFAULT_PODCAST_SETTINGS,
      ...(data as Partial<PodcastSettings>),
    };
  } catch (err: any) {
    return buildFailClosedPodcastSettings(
      `Exceção ao carregar podcast_settings (${err?.message || err})`
    );
  }
}

/**
 * Atualiza configurações globais do podcast via service_role.
 */
export async function updatePodcastSettingsAdmin(
  payload: Partial<PodcastSettings>
): Promise<{ success: boolean; settings?: PodcastSettings; error?: string }> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return {
        success: false,
        error:
          "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor. Não é possível salvar configurações do podcast.",
      };
    }

    const { data, error } = await (supabase.from("podcast_settings") as any)
      .upsert({
        id: "default",
        ...payload,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return {
      success: true,
      settings: {
        ...DEFAULT_PODCAST_SETTINGS,
        ...(data as Partial<PodcastSettings>),
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Erro desconhecido ao salvar configurações do podcast.",
    };
  }
}

export async function listPodcastEpisodesAdmin(limit = 50): Promise<PodcastEpisode[]> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return [];

    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const { data, error } = await supabase
      .from("podcast_episodes")
      .select("*")
      .order("edition_date", { ascending: false })
      .order("episode_number", { ascending: false })
      .limit(safeLimit);

    if (error || !data) return [];
    return data as PodcastEpisode[];
  } catch {
    return [];
  }
}

export async function updatePodcastEpisodeAdmin(
  id: string,
  payload: {
    status?: PodcastEpisodeStatus;
    spotify_episode_url?: string | null;
    title?: string;
    summary?: string;
  }
): Promise<{ success: boolean; episode?: PodcastEpisode; error?: string }> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return { success: false, error: "SUPABASE_SERVICE_ROLE_KEY ausente." };
    }

    const updateData: Record<string, any> = {
      ...payload,
      updated_at: new Date().toISOString(),
    };
    if (payload.status === "published") {
      updateData.published_at = new Date().toISOString();
    }

    const { data, error } = await (supabase.from("podcast_episodes") as any)
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, episode: data as PodcastEpisode };
  } catch (err: any) {
    return { success: false, error: err?.message || "Falha ao atualizar episódio." };
  }
}

export async function deletePodcastEpisodeAdmin(
  id: string
): Promise<{ success: boolean; r2Deleted?: boolean; slug?: string; error?: string }> {
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      return { success: false, error: "SUPABASE_SERVICE_ROLE_KEY ausente." };
    }

    const { data: existing, error: fetchError } = await supabase
      .from("podcast_episodes")
      .select("id, slug, audio_object_key")
      .eq("id", id)
      .maybeSingle();

    if (fetchError || !existing) {
      return { success: false, error: fetchError?.message || "Episódio não encontrado." };
    }

    const row = existing as { id: string; slug: string; audio_object_key: string };

    const { error: deleteError } = await supabase
      .from("podcast_episodes")
      .delete()
      .eq("id", id);

    if (deleteError) {
      return { success: false, error: deleteError.message };
    }

    let r2Deleted = false;
    if (row.audio_object_key) {
      const r2Res = await deletePodcastObjectFromR2(row.audio_object_key);
      r2Deleted = r2Res.success;
    }

    return { success: true, r2Deleted, slug: row.slug };
  } catch (err: any) {
    return { success: false, error: err?.message || "Falha ao excluir episódio." };
  }
}

export async function recordPodcastGenerationTelemetry(
  status: "success" | "failed" | "skipped",
  log: string
): Promise<void> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return;

    const nowIso = new Date().toISOString();
    await (supabase.from("podcast_settings") as any).upsert({
      id: "default",
      last_generated_at: nowIso,
      last_generation_status: status,
      last_generation_log: log.slice(0, 1000),
      updated_at: nowIso,
    });
  } catch {
    // Telemetria best-effort
  }
}

export async function getPodcastKPIsAdmin(): Promise<PodcastAdminKPIs> {
  const [settings, episodes] = await Promise.all([
    getPodcastSettingsAdmin(),
    listPodcastEpisodesAdmin(200),
  ]);
  const r2 = resolveR2Config();
  const hasUrl = hasSupabaseUrlConfig();
  const serviceRoleOk = hasUrl ? hasSupabaseAdminConfig() : true;

  const reason = settings.disabled_reason || "";
  const isDbFailure =
    reason.startsWith("SUPABASE_SERVICE_ROLE_KEY ausente") ||
    reason.startsWith("Erro ao consultar podcast_settings") ||
    reason.startsWith("Exceção ao carregar podcast_settings");

  const publishedEpisodes = episodes.filter((e) => e.status === "published").length;
  const draftEpisodes = episodes.filter((e) => e.status === "draft").length;
  const totalDuration = episodes.reduce(
    (sum, ep) => sum + (Number.isFinite(Number(ep.duration_seconds)) ? Number(ep.duration_seconds) : 0),
    0
  );

  return {
    isEnabled: settings.is_enabled,
    publishMode: settings.publish_mode === "draft" ? "draft" : "published",
    autoPostSocials: settings.auto_post_socials !== false,
    isR2Configured: r2.isConfigured,
    r2MissingFields: r2.missingFields,
    r2InvalidFields: r2.invalidFields,
    r2BucketName: r2.bucketName,
    r2PublicBaseUrl: r2.publicBaseUrl,
    rssUrl: `${getSiteUrl()}/podcast.xml`,
    spotifyShowUrl:
      settings.spotify_show_url?.trim() ||
      process.env.NEXT_PUBLIC_SPOTIFY_PODCAST_URL?.trim() ||
      null,
    totalEpisodes: episodes.length,
    publishedEpisodes,
    draftEpisodes,
    averageDurationSeconds:
      episodes.length > 0 ? Math.round(totalDuration / episodes.length) : 0,
    lastGeneratedAt: settings.last_generated_at,
    lastGenerationStatus: settings.last_generation_status,
    lastGenerationLog: settings.last_generation_log,
    isServiceRoleConfigured: serviceRoleOk,
    serverConfigError: !serviceRoleOk
      ? "SUPABASE_SERVICE_ROLE_KEY ausente no servidor — configurações do podcast bloqueadas por segurança (RLS)."
      : isDbFailure
      ? reason
      : null,
  };
}
