import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  deletePodcastEpisodeAdmin,
  getPodcastKPIsAdmin,
  getPodcastSettingsAdmin,
  listPodcastEpisodesAdmin,
  updatePodcastEpisodeAdmin,
  updatePodcastSettingsAdmin,
} from "@/lib/data/podcast-admin";
import { isValidSpotifyPodcastUrl } from "@/lib/data/podcast";
import { enforceAdminApiGuard, isServerAdminAuthenticated } from "@/lib/utils/admin-auth";
import type { PodcastEpisodeStatus, PodcastSettings } from "@/types/database";

const VALID_EPISODE_STATUSES = new Set<PodcastEpisodeStatus>(["draft", "published", "archived"]);
const SAFE_VOICE_REGEX = /^[A-Za-z0-9_-]{2,40}$/;

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function revalidatePodcastRoutes(slug?: string | null) {
  try {
    revalidatePath("/podcast");
    revalidatePath("/podcast.xml");
    revalidatePath("/sitemap.xml");
    if (slug) {
      revalidatePath(`/podcast/${slug}`);
    }
  } catch {
    // Em testes unitários fora do runtime Next, revalidatePath pode não estar ativo
  }
}

/**
 * GET /api/admin/podcast
 * Retorna configurações globais, KPIs e episódios recentes.
 */
export async function GET(request: NextRequest) {
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  try {
    const [settings, kpis, episodes] = await Promise.all([
      getPodcastSettingsAdmin(),
      getPodcastKPIsAdmin(),
      listPodcastEpisodesAdmin(50),
    ]);
    return NextResponse.json({ settings, kpis, episodes });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar configurações do podcast", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/podcast
 * Atualiza configurações globais (`podcast_settings`) OU um episódio específico (`episodeId`).
 */
export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_podcast_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = (await request.json()) as Record<string, any>;

    // Modo A: atualização de episódio específico
    if (typeof body.episodeId === "string" && body.episodeId.trim()) {
      const episodeUpdate: {
        status?: PodcastEpisodeStatus;
        spotify_episode_url?: string | null;
        title?: string;
        summary?: string;
      } = {};

      if (body.status !== undefined) {
        if (!VALID_EPISODE_STATUSES.has(body.status as PodcastEpisodeStatus)) {
          return NextResponse.json({ error: "Status de episódio inválido." }, { status: 400 });
        }
        episodeUpdate.status = body.status as PodcastEpisodeStatus;
      }

      if (body.spotify_episode_url !== undefined) {
        const raw = typeof body.spotify_episode_url === "string" ? body.spotify_episode_url.trim() : "";
        if (!raw) {
          episodeUpdate.spotify_episode_url = null;
        } else if (!isValidSpotifyPodcastUrl(raw)) {
          return NextResponse.json(
            { error: "URL do episódio no Spotify inválida (use https://open.spotify.com/episode/...)." },
            { status: 400 }
          );
        } else {
          episodeUpdate.spotify_episode_url = raw;
        }
      }

      if (typeof body.title === "string" && body.title.trim()) {
        episodeUpdate.title = body.title.trim().slice(0, 140);
      }
      if (typeof body.summary === "string" && body.summary.trim()) {
        episodeUpdate.summary = body.summary.trim().slice(0, 1000);
      }

      const res = await updatePodcastEpisodeAdmin(body.episodeId.trim(), episodeUpdate);
      if (!res.success || !res.episode) {
        return NextResponse.json({ error: res.error || "Falha ao atualizar episódio." }, { status: 400 });
      }

      revalidatePodcastRoutes(res.episode.slug);
      return NextResponse.json({ success: true, episode: res.episode });
    }

    // Modo B: atualização de configurações globais do programa
    const payload: Partial<PodcastSettings> = {};

    if (typeof body.is_enabled === "boolean") payload.is_enabled = body.is_enabled;
    if (typeof body.disabled_reason === "string" || body.disabled_reason === null) {
      payload.disabled_reason = body.disabled_reason ? String(body.disabled_reason).slice(0, 500) : null;
    }
    if (body.publish_mode === "published" || body.publish_mode === "draft") {
      payload.publish_mode = body.publish_mode;
    }
    if (typeof body.auto_post_socials === "boolean") {
      payload.auto_post_socials = body.auto_post_socials;
    }
    if (typeof body.show_title === "string" && body.show_title.trim()) {
      payload.show_title = body.show_title.trim().slice(0, 120);
    }
    if (typeof body.show_description === "string" && body.show_description.trim()) {
      payload.show_description = body.show_description.trim().slice(0, 1500);
    }
    if (typeof body.show_author === "string" && body.show_author.trim()) {
      payload.show_author = body.show_author.trim().slice(0, 120);
    }
    if (typeof body.owner_name === "string" && body.owner_name.trim()) {
      payload.owner_name = body.owner_name.trim().slice(0, 120);
    }
    if (typeof body.owner_email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.owner_email.trim())) {
      payload.owner_email = body.owner_email.trim();
    }
    if (body.spotify_show_url !== undefined) {
      const raw = typeof body.spotify_show_url === "string" ? body.spotify_show_url.trim() : "";
      if (!raw) {
        payload.spotify_show_url = null;
      } else if (!isValidSpotifyPodcastUrl(raw)) {
        return NextResponse.json(
          { error: "URL do programa no Spotify inválida (use https://open.spotify.com/show/...)." },
          { status: 400 }
        );
      } else {
        payload.spotify_show_url = raw;
      }
    }
    if (body.cover_image_url !== undefined) {
      const raw = typeof body.cover_image_url === "string" ? body.cover_image_url.trim() : "";
      if (!raw) {
        payload.cover_image_url = null;
      } else if (!raw.startsWith("/") && !isSafeHttpsUrl(raw)) {
        return NextResponse.json(
          { error: "URL de capa inválida (use caminho relativo ou https://)." },
          { status: 400 }
        );
      } else {
        payload.cover_image_url = raw;
      }
    }
    if (typeof body.host_a_name === "string" && body.host_a_name.trim()) {
      payload.host_a_name = body.host_a_name.trim().slice(0, 40);
    }
    if (typeof body.host_b_name === "string" && body.host_b_name.trim()) {
      payload.host_b_name = body.host_b_name.trim().slice(0, 40);
    }
    if (typeof body.host_a_voice === "string" && SAFE_VOICE_REGEX.test(body.host_a_voice.trim())) {
      payload.host_a_voice = body.host_a_voice.trim();
    }
    if (typeof body.host_b_voice === "string" && SAFE_VOICE_REGEX.test(body.host_b_voice.trim())) {
      payload.host_b_voice = body.host_b_voice.trim();
    }
    if (typeof body.max_articles === "number" && Number.isFinite(body.max_articles)) {
      payload.max_articles = Math.max(2, Math.min(10, Math.round(body.max_articles)));
    }
    if (typeof body.min_articles === "number" && Number.isFinite(body.min_articles)) {
      payload.min_articles = Math.max(1, Math.min(5, Math.round(body.min_articles)));
    }
    if (typeof body.target_duration_minutes === "number" && Number.isFinite(body.target_duration_minutes)) {
      payload.target_duration_minutes = Math.max(3, Math.min(12, Math.round(body.target_duration_minutes)));
    }

    const res = await updatePodcastSettingsAdmin(payload);
    if (!res.success || !res.settings) {
      return NextResponse.json({ error: res.error || "Falha ao salvar configurações." }, { status: 400 });
    }

    revalidatePodcastRoutes();
    const kpis = await getPodcastKPIsAdmin();
    return NextResponse.json({ success: true, settings: res.settings, kpis });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao processar atualização do podcast", details: err?.message },
      { status: 400 }
    );
  }
}

/**
 * DELETE /api/admin/podcast?id=<uuid>
 * Remove episódio do banco e tenta remover o arquivo MP3 correspondente no R2.
 */
export async function DELETE(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 20, windowSeconds: 60, prefix: "admin_podcast_delete" },
  });
  if (guardResponse) return guardResponse;

  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Parâmetro id obrigatório." }, { status: 400 });
  }

  const res = await deletePodcastEpisodeAdmin(id);
  if (!res.success) {
    return NextResponse.json({ error: res.error || "Falha ao excluir episódio." }, { status: 400 });
  }

  revalidatePodcastRoutes(res.slug);
  return NextResponse.json({ success: true, r2Deleted: Boolean(res.r2Deleted) });
}
