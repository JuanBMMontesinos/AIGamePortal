import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveLogAdmin } from "@/lib/data/logs-admin";
import {
  formatPodcastDuration,
  getPublicPodcastShowMeta,
  normalizeLegacyPodcastUrl,
} from "@/lib/data/podcast";
import { getSiteUrl } from "@/lib/utils";
import {
  ChannelPublishResult,
  PodcastSocialPayload,
  SocialArticlePayload,
  buildPodcastSocialCopy,
  generateSocialCopy,
  sendToFacebook,
  sendToInstagram,
  sendToTelegram,
  sendToTwitter,
} from "./social-publisher";
import { getSocialSettingsAdmin } from "@/lib/data/social-admin";
import type { AISystemLog, SocialSettings } from "@/types/database";

export const RETRYABLE_SOCIAL_SERVICES = [
  "social_telegram",
  "social_x",
  "social_instagram",
  "social_facebook",
] as const;

export type RetryableSocialService = (typeof RETRYABLE_SOCIAL_SERVICES)[number];

export interface DlqReprocessResult {
  success: boolean;
  dryRun?: boolean;
  skipped?: boolean;
  unsupported?: boolean;
  message: string;
  error?: string;
}

/**
 * Determina se um registro de log é elegível para reprocessamento automático (DLQ).
 */
export function isLogEligibleForAutoRetry(
  log: Pick<AISystemLog, "resolved_at" | "task_completed" | "is_retryable" | "service" | "metadata">
): boolean {
  if (log.resolved_at || log.task_completed || !log.is_retryable) {
    return false;
  }

  if (!RETRYABLE_SOCIAL_SERVICES.includes(log.service as RetryableSocialService)) {
    return false;
  }

  const slug = log.metadata?.slug;
  return typeof slug === "string" && slug.trim().length > 0;
}

/**
 * Reprocessa individualmente uma tarefa social falha a partir dos metadados do log no Supabase.
 */
export async function reprocessFailedLogTask(
  log: AISystemLog,
  options?: {
    dryRun?: boolean;
    actor?: string;
    supabase?: SupabaseClient | null;
    socialSettings?: SocialSettings;
  }
): Promise<DlqReprocessResult> {
  if (!isLogEligibleForAutoRetry(log)) {
    return {
      success: false,
      unsupported: true,
      message:
        "Log não elegível para reprocessamento automático (requer task_completed=false, is_retryable=true, serviço social e metadata.slug).",
    };
  }

  const supabase = options?.supabase ?? createAdminClient();
  if (!supabase) {
    return {
      success: false,
      message: "Supabase Service Role indisponível para carregar o artigo do log.",
      error: "DATABASE_UNAVAILABLE",
    };
  }

  const slug = String(log.metadata?.slug || "").trim();

  if (slug.startsWith("podcast/")) {
    const podcastSlug = slug.slice("podcast/".length).trim();
    if (!podcastSlug) {
      return {
        success: false,
        unsupported: true,
        message: "Slug de episódio de podcast inválido nos metadados do log.",
      };
    }

    if (log.service === "social_instagram") {
      return {
        success: false,
        unsupported: true,
        message: "Episódios de podcast não suportam reprocessamento no Instagram.",
      };
    }

    const { data: epRow, error: epError } = await supabase
      .from("podcast_episodes")
      .select(
        "episode_number, title, slug, summary, duration_seconds, cover_image_url, source_post_ids"
      )
      .eq("slug", podcastSlug)
      .maybeSingle();

    if (epError || !epRow) {
      return {
        success: false,
        message: `Episódio de podcast associado ao slug "${podcastSlug}" não encontrado no Supabase.`,
        error: epError?.message || "PODCAST_EPISODE_NOT_FOUND",
      };
    }

    if (options?.dryRun) {
      return {
        success: true,
        dryRun: true,
        message: `[DRY RUN] Log ${log.id} (${log.service}) elegível para reenvio de "/podcast/${podcastSlug}".`,
      };
    }

    const ep = epRow as any;
    const siteUrl = getSiteUrl();
    const showMeta = getPublicPodcastShowMeta();
    let highlights: string[] = [];

    if (Array.isArray(ep.source_post_ids) && ep.source_post_ids.length > 0) {
      try {
        const { data: sourcePosts } = await supabase
          .from("posts")
          .select("id, title")
          .in("id", ep.source_post_ids.slice(0, 4));
        if (Array.isArray(sourcePosts)) {
          const titleById = new Map(
            sourcePosts.map((p: any) => [p.id, typeof p.title === "string" ? p.title : ""])
          );
          highlights = ep.source_post_ids
            .slice(0, 4)
            .map((id: string) => titleById.get(id) || "")
            .filter(Boolean);
        }
      } catch {
        highlights = [];
      }
    }

    const episodeUrl = `${siteUrl}/podcast/${ep.slug}`;
    const coverImageUrl =
      normalizeLegacyPodcastUrl(ep.cover_image_url, siteUrl) || showMeta.coverImageUrl;
    const durationFormatted = formatPodcastDuration(Number(ep.duration_seconds) || 0, "clock");

    const podcastPayload: PodcastSocialPayload = {
      episodeNumber: Number(ep.episode_number) || 1,
      title: ep.title,
      slug: ep.slug,
      url: episodeUrl,
      summary: typeof ep.summary === "string" ? ep.summary : "",
      highlights,
      durationFormatted,
      coverImageUrl,
      spotifyUrl: showMeta.spotifyShowUrl,
    };

    const settings = options?.socialSettings ?? (await getSocialSettingsAdmin());
    const podcastCopy = buildPodcastSocialCopy(podcastPayload, {
      twitterIncludeUrl: Boolean(settings.twitter_include_url),
    });

    const articleLikePayload: SocialArticlePayload = {
      title: `Ep. #${podcastPayload.episodeNumber}: ${podcastPayload.title}`,
      slug: `podcast/${podcastPayload.slug}`,
      url: episodeUrl,
      tldr: highlights,
      category: "geral",
      coverImageUrl,
      isRumor: false,
      reliabilityScore: 5,
      platforms: [],
    };

    let channelResult: ChannelPublishResult;
    if (log.service === "social_telegram") {
      channelResult = await sendToTelegram(articleLikePayload, podcastCopy.telegram, settings);
    } else if (log.service === "social_x") {
      channelResult = await sendToTwitter(articleLikePayload, podcastCopy.twitter, settings);
    } else {
      channelResult = await sendToFacebook(articleLikePayload, podcastCopy.facebook, settings);
    }

    if (!channelResult.success) {
      return {
        success: false,
        skipped: channelResult.skipped,
        message: channelResult.skipped
          ? `Reprocessamento pulado: ${channelResult.error || "canal desativado ou sem credenciais"}`
          : `Falha ao reprocessar ${log.service}: ${channelResult.error || "erro desconhecido"}`,
        error: channelResult.error,
      };
    }

    const actor = options?.actor?.trim() || "dlq_reprocessor";
    await resolveLogAdmin(log.id, actor);
    await (supabase.from("ai_system_logs") as any)
      .update({ task_completed: true })
      .eq("id", log.id);

    return {
      success: true,
      message: `Tarefa ${log.service} para "/podcast/${podcastSlug}" reprocessada com sucesso!`,
    };
  }

  const { data: postRow, error: postError } = await supabase
    .from("posts")
    .select(
      "title, slug, tldr, content, cover_image_url, is_rumor, reliability_score, game_metadata, categories(name, slug)"
    )
    .eq("slug", slug)
    .maybeSingle();

  if (postError || !postRow) {
    return {
      success: false,
      message: `Artigo associado ao slug "${slug}" não encontrado no Supabase.`,
      error: postError?.message || "POST_NOT_FOUND",
    };
  }

  if (options?.dryRun) {
    return {
      success: true,
      dryRun: true,
      message: `[DRY RUN] Log ${log.id} (${log.service}) elegível para reenvio de "/noticias/${slug}".`,
    };
  }

  const row = postRow as any;
  const siteUrl = getSiteUrl();
  const categorySlug =
    (Array.isArray(row.categories) ? row.categories[0]?.slug : row.categories?.slug) || "geral";
  const platforms = Array.isArray(row.game_metadata?.platforms)
    ? row.game_metadata.platforms
    : [];

  const payload: SocialArticlePayload = {
    title: row.title,
    slug: row.slug,
    url: `${siteUrl}/noticias/${row.slug}`,
    tldr: Array.isArray(row.tldr) ? row.tldr : [],
    content: typeof row.content === "string" ? row.content : undefined,
    category: categorySlug,
    coverImageUrl: row.cover_image_url,
    isRumor: Boolean(row.is_rumor),
    reliabilityScore: typeof row.reliability_score === "number" ? row.reliability_score : undefined,
    platforms,
  };

  const settings = options?.socialSettings ?? (await getSocialSettingsAdmin());
  const copy = generateSocialCopy(payload, {
    twitterIncludeUrl: Boolean(settings.twitter_include_url),
  });
  let channelResult: ChannelPublishResult;

  if (log.service === "social_telegram") {
    channelResult = await sendToTelegram(payload, copy.telegram, settings);
  } else if (log.service === "social_x") {
    channelResult = await sendToTwitter(payload, copy.twitter, settings);
  } else if (log.service === "social_facebook") {
    channelResult = await sendToFacebook(payload, copy.facebook, settings);
  } else {
    channelResult = await sendToInstagram(payload, copy.instagram, settings);
  }

  if (!channelResult.success) {
    return {
      success: false,
      skipped: channelResult.skipped,
      message: channelResult.skipped
        ? `Reprocessamento pulado: ${channelResult.error || "canal desativado ou sem credenciais"}`
        : `Falha ao reprocessar ${log.service}: ${channelResult.error || "erro desconhecido"}`,
      error: channelResult.error,
    };
  }

  const actor = options?.actor?.trim() || "dlq_reprocessor";
  await resolveLogAdmin(log.id, actor);
  await (supabase.from("ai_system_logs") as any)
    .update({ task_completed: true })
    .eq("id", log.id);

  return {
    success: true,
    message: `Tarefa ${log.service} para "/noticias/${slug}" reprocessada com sucesso!`,
  };
}
