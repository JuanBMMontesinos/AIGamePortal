import { createServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/utils";
import {
  DEFAULT_CONTACT_EMAIL,
  DEFAULT_EDITORIAL_RESPONSIBLE,
} from "@/lib/constants/contact";
import { PodcastEpisode, Post } from "@/types/database";

export const DEFAULT_PODCAST_SHOW_TITLE = "Made By AI Games Diário";
export const DEFAULT_PODCAST_SHOW_AUTHOR = "Made By AI Games";
export const DEFAULT_PODCAST_SHOW_DESCRIPTION =
  "Resumo diário em áudio das principais notícias de PlayStation, Xbox, Nintendo, PC Gaming e Hardware para o público brasileiro. Produzido e narrado com apoio de inteligência artificial sob supervisão editorial.";
export const DEFAULT_PODCAST_COVER_PATH = "/podcast-cover.jpg";

export interface PublicPodcastShowMeta {
  title: string;
  author: string;
  description: string;
  language: string;
  ownerName: string;
  ownerEmail: string;
  coverImageUrl: string;
  spotifyShowUrl: string | null;
  rssUrl: string;
  siteUrl: string;
  isExplicit: boolean;
}

/**
 * Valida URLs públicas oficiais de show/episódio no Spotify.
 * Rejeita domínios arbitrários, javascript: e placeholders.
 */
export function isValidSpotifyPodcastUrl(rawUrl?: string | null): boolean {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.includes("placeholder") || lower.includes("_example")) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname.toLowerCase() !== "open.spotify.com") return false;
    return /^\/(?:intl-[a-z-]+\/)?(?:show|episode)\/[A-Za-z0-9]+/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

const LEGACY_PORTAL_HOSTS = new Set(["madebyai.work", "www.madebyai.work"]);

/**
 * Normaliza URLs absolutas ou relativas de capa/mídia do podcast,
 * reescrevendo o domínio legado `madebyai.work` para `siteUrl` e garantindo HTTPS.
 */
export function normalizeLegacyPodcastUrl(
  rawUrl?: string | null,
  siteUrl: string = getSiteUrl()
): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return "";

  const cleanSiteUrl = siteUrl.replace(/\/+$/, "");

  if (trimmed.startsWith("/")) {
    return `${cleanSiteUrl}${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    if (LEGACY_PORTAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      const suffix = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      return `${cleanSiteUrl}${suffix === "/" ? "" : suffix}`;
    }
    return trimmed.replace(/^http:\/\//i, "https://");
  } catch {
    return `${cleanSiteUrl}/${trimmed.replace(/^\/+/, "")}`;
  }
}

/**
 * Reescreve referências legadas ao domínio `madebyai.work` em show notes Markdown
 * para o domínio canônico atual (`siteUrl`).
 */
export function rewriteLegacyPortalLinks(
  markdown: string,
  siteUrl: string = getSiteUrl()
): string {
  if (!markdown) return "";
  const cleanSiteUrl = siteUrl.replace(/\/+$/, "");
  return markdown.replace(
    /https?:\/\/(?:www\.)?madebyai\.work(?=[/"'\s)\]]|$)/gi,
    cleanSiteUrl
  );
}

/**
 * Resolve metadados públicos do programa sem tocar em tabelas restritas (RLS).
 */
export function getPublicPodcastShowMeta(overrides?: {
  title?: string | null;
  author?: string | null;
  description?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  coverImageUrl?: string | null;
  spotifyShowUrl?: string | null;
}): PublicPodcastShowMeta {
  const siteUrl = getSiteUrl();
  const coverImageUrl =
    normalizeLegacyPodcastUrl(overrides?.coverImageUrl, siteUrl) ||
    `${siteUrl}${DEFAULT_PODCAST_COVER_PATH}`;

  const rawSpotify =
    overrides?.spotifyShowUrl?.trim() ||
    process.env.NEXT_PUBLIC_SPOTIFY_PODCAST_URL?.trim() ||
    null;

  return {
    title: overrides?.title?.trim() || DEFAULT_PODCAST_SHOW_TITLE,
    author: overrides?.author?.trim() || DEFAULT_PODCAST_SHOW_AUTHOR,
    description: overrides?.description?.trim() || DEFAULT_PODCAST_SHOW_DESCRIPTION,
    language: "pt-BR",
    ownerName:
      overrides?.ownerName?.trim() ||
      process.env.NEXT_PUBLIC_EDITORIAL_RESPONSIBLE?.trim() ||
      DEFAULT_EDITORIAL_RESPONSIBLE,
    ownerEmail:
      overrides?.ownerEmail?.trim() ||
      process.env.PODCAST_OWNER_EMAIL?.trim() ||
      process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ||
      DEFAULT_CONTACT_EMAIL,
    coverImageUrl,
    spotifyShowUrl: isValidSpotifyPodcastUrl(rawSpotify) ? rawSpotify : null,
    rssUrl: `${siteUrl}/podcast.xml`,
    siteUrl,
    isExplicit: false,
  };
}

/**
 * Formata duração em segundos para `HH:MM:SS` (compatível com `<itunes:duration>`)
 * ou `MM:SS` para exibição em interface.
 */
export function formatPodcastDuration(
  durationSeconds: number,
  style: "clock" | "itunes" = "clock"
): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(durationSeconds) ? durationSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (style === "itunes") {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }

  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/**
 * Lista episódios publicados em ordem decrescente de publicação.
 * Degrada com segurança retornando [] se a migration ainda não foi aplicada.
 */
export async function getPublishedPodcastEpisodes(limit = 30): Promise<PodcastEpisode[]> {
  try {
    const supabase = createServerClient();
    if (!supabase) return [];

    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const { data, error } = await supabase
      .from("podcast_episodes")
      .select("*")
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("episode_number", { ascending: false })
      .limit(safeLimit);

    if (error || !data) {
      return [];
    }

    return data as PodcastEpisode[];
  } catch {
    return [];
  }
}

export async function getLatestPodcastEpisode(): Promise<PodcastEpisode | null> {
  const episodes = await getPublishedPodcastEpisodes(1);
  return episodes[0] || null;
}

export async function getPodcastEpisodeBySlug(slug: string): Promise<PodcastEpisode | null> {
  const cleanSlug = slug?.trim();
  if (!cleanSlug) return null;

  try {
    const supabase = createServerClient();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from("podcast_episodes")
      .select("*")
      .eq("slug", cleanSlug)
      .eq("status", "published")
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return data as PodcastEpisode;
  } catch {
    return null;
  }
}

export async function getAllPodcastEpisodeSlugs(): Promise<{ slug: string; updated_at: string }[]> {
  try {
    const supabase = createServerClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("podcast_episodes")
      .select("slug, updated_at")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(500);

    if (error || !data) {
      return [];
    }

    return (data as { slug: string; updated_at: string }[]).filter((row) => Boolean(row.slug));
  } catch {
    return [];
  }
}

/**
 * Busca as matérias cobertas em um episódio a partir de `source_post_ids`
 * para exibição de links internos e reforço de SEO.
 */
export async function getPodcastSourcePosts(postIds: string[]): Promise<Post[]> {
  if (!Array.isArray(postIds) || postIds.length === 0) return [];

  try {
    const supabase = createServerClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("posts")
      .select("id, title, slug, excerpt, cover_image_url, cover_image_alt, published_at, is_rumor, reliability_score, categories(id, name, slug)")
      .in("id", postIds.slice(0, 12))
      .eq("status", "published");

    if (error || !data) return [];

    const byId = new Map((data as unknown as Post[]).map((post) => [post.id, post]));
    return postIds.map((id) => byId.get(id)).filter((post): post is Post => Boolean(post));
  } catch {
    return [];
  }
}
