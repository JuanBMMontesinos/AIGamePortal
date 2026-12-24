import { PodcastEpisode, Post } from "@/types/database";
import { formatIsoWithTimezoneOffset, isValidImageUrl } from "@/lib/utils";
import { PublicPodcastShowMeta } from "@/lib/data/podcast";
import {
  EDITORIAL_CONTACT_EMAIL,
  EDITORIAL_RESPONSIBLE_NAME,
  EDITORIAL_RESPONSIBLE_ROLE,
} from "@/lib/constants/contact";

/**
 * Builds the JSON-LD `@graph` containing `NewsArticle` and `BreadcrumbList`
 * formatted for Google Discover and Google Search Rich Results.
 */
export function buildNewsArticleGraph(post: Post, siteUrl: string) {
  const cleanSiteUrl = siteUrl.replace(/\/+$/, "");
  const postUrl = `${cleanSiteUrl}/noticias/${post.slug}`;
  const categoryName = post.categories?.name || "Geral";
  const categorySlug = post.categories?.slug || "geral";

  const rawTitle = post.title?.trim() || "Notícia Gamer";
  const headline = rawTitle.length <= 110 ? rawTitle : rawTitle.slice(0, 107).trim() + "...";

  const description =
    post.excerpt?.trim() ||
    (post.tldr && post.tldr.length > 0 ? post.tldr.join(" ") : rawTitle);

  const hasValidCover = isValidImageUrl(post.cover_image_url);
  const rawImageUrl = hasValidCover
    ? (post.cover_image_url!.startsWith("http")
        ? post.cover_image_url!
        : `${cleanSiteUrl}${post.cover_image_url}`)
    : `${cleanSiteUrl}/og-image.png`;
  const absoluteImageUrl = rawImageUrl.startsWith("http://")
    ? rawImageUrl.replace("http://", "https://")
    : rawImageUrl;

  const datePublishedIso = formatIsoWithTimezoneOffset(post.published_at, -180);
  const dateModifiedIso = formatIsoWithTimezoneOffset(post.updated_at || post.published_at, -180);

  const newsArticleJsonLd = {
    "@type": "NewsArticle",
    headline,
    description,
    image: [absoluteImageUrl],
    datePublished: datePublishedIso,
    dateModified: dateModifiedIso,
    inLanguage: "pt-BR",
    articleSection: categoryName,
    isAccessibleForFree: true,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": postUrl,
    },
    author: {
      "@type": "Person",
      name: EDITORIAL_RESPONSIBLE_NAME,
      jobTitle: EDITORIAL_RESPONSIBLE_ROLE,
      url: `${cleanSiteUrl}/transparencia-editorial`,
    },
    publisher: {
      "@type": "Organization",
      name: "Made By AI Games",
      url: cleanSiteUrl,
      logo: {
        "@type": "ImageObject",
        url: `${cleanSiteUrl}/logo.png`,
        width: 600,
        height: 60,
      },
    },
  };

  const breadcrumbJsonLd = {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Início",
        item: cleanSiteUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: categoryName,
        item: `${cleanSiteUrl}/categoria/${categorySlug}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: rawTitle,
        item: postUrl,
      },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [newsArticleJsonLd, breadcrumbJsonLd],
  };
}

/**
 * Serializes JSON-LD safely for inline `<script type="application/ld+json">` injection.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * Builds Schema.org PodcastSeries JSON-LD for /podcast.
 */
export function buildPodcastSeriesGraph(
  showMeta: PublicPodcastShowMeta,
  episodes: PodcastEpisode[]
) {
  const cleanSiteUrl = showMeta.siteUrl.replace(/\/+$/, "");
  const podcastPageUrl = `${cleanSiteUrl}/podcast`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "PodcastSeries",
        "@id": `${podcastPageUrl}#series`,
        name: showMeta.title,
        description: showMeta.description,
        url: podcastPageUrl,
        webFeed: showMeta.rssUrl,
        inLanguage: showMeta.language,
        image: showMeta.coverImageUrl,
        author: {
          "@type": "Organization",
          name: showMeta.author,
          url: cleanSiteUrl,
        },
        ...(showMeta.spotifyShowUrl ? { sameAs: [showMeta.spotifyShowUrl] } : {}),
        episode: episodes.slice(0, 10).map((ep) => ({
          "@type": "PodcastEpisode",
          name: ep.title,
          episodeNumber: ep.episode_number,
          url: `${podcastPageUrl}/${ep.slug}`,
          datePublished: formatIsoWithTimezoneOffset(ep.published_at || ep.created_at, -180),
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Início", item: cleanSiteUrl },
          { "@type": "ListItem", position: 2, name: "Podcast", item: podcastPageUrl },
        ],
      },
    ],
  };
}

/**
 * Builds Schema.org PodcastEpisode JSON-LD for /podcast/[slug].
 */
export function buildPodcastEpisodeGraph(
  showMeta: PublicPodcastShowMeta,
  episode: PodcastEpisode
) {
  const cleanSiteUrl = showMeta.siteUrl.replace(/\/+$/, "");
  const podcastPageUrl = `${cleanSiteUrl}/podcast`;
  const episodeUrl = `${podcastPageUrl}/${episode.slug}`;
  const safeSeconds = Math.max(1, Math.floor(Number(episode.duration_seconds) || 1));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "PodcastEpisode",
        "@id": `${episodeUrl}#episode`,
        name: episode.title,
        description: episode.summary,
        url: episodeUrl,
        episodeNumber: episode.episode_number,
        datePublished: formatIsoWithTimezoneOffset(episode.published_at || episode.created_at, -180),
        dateModified: formatIsoWithTimezoneOffset(episode.updated_at || episode.published_at, -180),
        timeRequired: `PT${safeSeconds}S`,
        inLanguage: showMeta.language,
        image: episode.cover_image_url || showMeta.coverImageUrl,
        partOfSeries: {
          "@type": "PodcastSeries",
          name: showMeta.title,
          url: podcastPageUrl,
        },
        associatedMedia: {
          "@type": "AudioObject",
          contentUrl: episode.audio_url,
          encodingFormat: "audio/mpeg",
          contentSize: `${episode.audio_size_bytes} B`,
          duration: `PT${safeSeconds}S`,
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Início", item: cleanSiteUrl },
          { "@type": "ListItem", position: 2, name: "Podcast", item: podcastPageUrl },
          { "@type": "ListItem", position: 3, name: episode.title, item: episodeUrl },
        ],
      },
    ],
  };
}

/**
 * Builds Schema.org AboutPage or ContactPage JSON-LD with Organization & BreadcrumbList.
 */
export function buildInstitutionalPageGraph({
  type,
  title,
  description,
  path,
  siteUrl,
}: {
  type: "AboutPage" | "ContactPage";
  title: string;
  description: string;
  path: string;
  siteUrl: string;
}) {
  const cleanSiteUrl = siteUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const pageUrl = `${cleanSiteUrl}${normalizedPath}`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": type,
        "@id": `${pageUrl}#webpage`,
        name: title,
        description,
        url: pageUrl,
        inLanguage: "pt-BR",
        isPartOf: {
          "@type": "WebSite",
          name: "Made By AI Games",
          url: cleanSiteUrl,
        },
        mainEntity: {
          "@type": "Organization",
          name: "Made By AI Games",
          url: cleanSiteUrl,
          logo: {
            "@type": "ImageObject",
            url: `${cleanSiteUrl}/logo.png`,
            width: 600,
            height: 60,
          },
          founder: {
            "@type": "Person",
            name: EDITORIAL_RESPONSIBLE_NAME,
            jobTitle: EDITORIAL_RESPONSIBLE_ROLE,
          },
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "editorial",
            email: EDITORIAL_CONTACT_EMAIL,
            availableLanguage: ["pt-BR", "en"],
          },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Início", item: cleanSiteUrl },
          { "@type": "ListItem", position: 2, name: title, item: pageUrl },
        ],
      },
    ],
  };
}
