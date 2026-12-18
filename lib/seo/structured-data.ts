import { Post } from "@/types/database";
import { formatIsoWithTimezoneOffset, isValidImageUrl } from "@/lib/utils";
import {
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
