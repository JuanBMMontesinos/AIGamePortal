import {
  formatPodcastDuration,
  getPublicPodcastShowMeta,
  normalizeLegacyPodcastUrl,
  rewriteLegacyPortalLinks,
} from "@/lib/data/podcast";
import { PodcastEpisode } from "@/types/database";

export function escapeXml(unsafe: string): string {
  if (!unsafe) return "";
  return unsafe.replace(/[<>&'"]/g, (char) => {
    switch (char) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case '"':
        return "&quot;";
      default:
        return char;
    }
  });
}

function escapeHtml(unsafe: string): string {
  if (!unsafe) return "";
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeCdata(html: string): string {
  return html.replace(/\]\]>/g, "]]]]><![CDATA[>");
}

function formatRfc822Date(dateString?: string | null): string {
  const parsed = dateString ? new Date(dateString) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date().toUTCString() : parsed.toUTCString();
}

function markdownShowNotesToSafeHtml(markdown: string): string {
  const lines = (markdown || "").split(/\r?\n/);
  const parts: string[] = [];
  let inList = false;

  const formatInline = (raw: string): string => {
    const escaped = escapeHtml(raw);
    return escaped
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        parts.push("</ul>");
        inList = false;
      }
      continue;
    }

    if (line.startsWith("## ")) {
      if (inList) {
        parts.push("</ul>");
        inList = false;
      }
      parts.push(`<h3>${formatInline(line.slice(3))}</h3>`);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) {
        parts.push("<ul>");
        inList = true;
      }
      parts.push(`<li>${formatInline(line.slice(2))}</li>`);
    } else if (line.startsWith("> ")) {
      if (inList) {
        parts.push("</ul>");
        inList = false;
      }
      parts.push(`<p><em>${formatInline(line.slice(2))}</em></p>`);
    } else {
      if (inList) {
        parts.push("</ul>");
        inList = false;
      }
      parts.push(`<p>${formatInline(line)}</p>`);
    }
  }

  if (inList) {
    parts.push("</ul>");
  }

  return sanitizeCdata(parts.join("\n"));
}

/**
 * Monta o XML RSS 2.0 compatível com Spotify for Creators, Apple Podcasts e Pocket Casts.
 */
export function buildPodcastRssXml(params: {
  episodes: PodcastEpisode[];
  showMeta: ReturnType<typeof getPublicPodcastShowMeta>;
}): string {
  const { episodes, showMeta } = params;
  const publishedOnly = episodes.filter((ep) => ep.status === "published");
  const lastBuildDate =
    publishedOnly.length > 0
      ? formatRfc822Date(publishedOnly[0].updated_at || publishedOnly[0].published_at)
      : new Date().toUTCString();

  const itemsXml = publishedOnly
    .map((episode) => {
      const episodeUrl = `${showMeta.siteUrl}/podcast/${episode.slug}`;
      const coverUrl =
        normalizeLegacyPodcastUrl(episode.cover_image_url, showMeta.siteUrl) ||
        showMeta.coverImageUrl;
      const audioUrl = episode.audio_url.replace(/^http:\/\//i, "https://");
      const contentHtml = markdownShowNotesToSafeHtml(
        rewriteLegacyPortalLinks(episode.show_notes_markdown || episode.summary, showMeta.siteUrl)
      );

      return `  <item>
    <title>${escapeXml(episode.title)}</title>
    <link>${escapeXml(episodeUrl)}</link>
    <guid isPermaLink="false">${escapeXml(episode.id)}</guid>
    <pubDate>${formatRfc822Date(episode.published_at || episode.created_at)}</pubDate>
    <description>${escapeXml(episode.summary)}</description>
    <content:encoded><![CDATA[${contentHtml}]]></content:encoded>
    <enclosure url="${escapeXml(audioUrl)}" length="${Math.max(1, Math.floor(Number(episode.audio_size_bytes) || 1))}" type="audio/mpeg" />
    <itunes:author>${escapeXml(showMeta.author)}</itunes:author>
    <itunes:summary>${escapeXml(episode.summary)}</itunes:summary>
    <itunes:duration>${formatPodcastDuration(episode.duration_seconds, "itunes")}</itunes:duration>
    <itunes:explicit>${showMeta.isExplicit ? "true" : "false"}</itunes:explicit>
    <itunes:episode>${Math.max(1, Math.floor(Number(episode.episode_number) || 1))}</itunes:episode>
    <itunes:episodeType>full</itunes:episodeType>
    <itunes:image href="${escapeXml(coverUrl)}" />
  </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:podcast="https://podcastindex.org/namespace/1.0">
  <channel>
    <title>${escapeXml(showMeta.title)}</title>
    <link>${escapeXml(`${showMeta.siteUrl}/podcast`)}</link>
    <atom:link href="${escapeXml(showMeta.rssUrl)}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(showMeta.description)}</description>
    <language>${escapeXml(showMeta.language)}</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <itunes:author>${escapeXml(showMeta.author)}</itunes:author>
    <itunes:summary>${escapeXml(showMeta.description)}</itunes:summary>
    <itunes:type>episodic</itunes:type>
    <itunes:explicit>${showMeta.isExplicit ? "true" : "false"}</itunes:explicit>
    <itunes:owner>
      <itunes:name>${escapeXml(showMeta.ownerName)}</itunes:name>
      <itunes:email>${escapeXml(showMeta.ownerEmail)}</itunes:email>
    </itunes:owner>
    <itunes:image href="${escapeXml(showMeta.coverImageUrl)}" />
    <image>
      <url>${escapeXml(showMeta.coverImageUrl)}</url>
      <title>${escapeXml(showMeta.title)}</title>
      <link>${escapeXml(`${showMeta.siteUrl}/podcast`)}</link>
    </image>
    <itunes:category text="Leisure">
      <itunes:category text="Video Games" />
    </itunes:category>
${itemsXml}
  </channel>
</rss>`;
}
