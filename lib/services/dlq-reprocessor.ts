import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveLogAdmin } from "@/lib/data/logs-admin";
import { getSiteUrl } from "@/lib/utils";
import {
  ChannelPublishResult,
  SocialArticlePayload,
  generateSocialCopy,
  sendToFacebook,
  sendToInstagram,
  sendToReddit,
  sendToTelegram,
  sendToTwitter,
} from "./social-publisher";
import { getSocialSettingsAdmin } from "@/lib/data/social-admin";
import type { AISystemLog } from "@/types/database";

export const RETRYABLE_SOCIAL_SERVICES = [
  "social_telegram",
  "social_x",
  "social_instagram",
  "social_facebook",
  "social_reddit",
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

  const settings = await getSocialSettingsAdmin();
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
  } else if (log.service === "social_reddit") {
    channelResult = await sendToReddit(payload, copy.redditTitle, copy.redditComment, settings);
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
