import { NextResponse } from "next/server";
import { getLatestPosts } from "@/lib/data/api";
import { getSiteUrl, isValidImageUrl } from "@/lib/utils";
import { Post } from "@/types/database";

export const dynamic = "force-dynamic";

function escapeXml(unsafe: string): string {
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

function resolveCoverImageUrl(post: Post, siteUrl: string): string {
  const hasValidCover = isValidImageUrl(post.cover_image_url);
  const rawCoverUrl = hasValidCover
    ? (post.cover_image_url!.startsWith("http")
        ? post.cover_image_url!
        : `${siteUrl}${post.cover_image_url}`)
    : `${siteUrl}/og-image.png`;

  return rawCoverUrl.startsWith("http://")
    ? rawCoverUrl.replace("http://", "https://")
    : rawCoverUrl;
}

function buildContentHtml(post: Post, coverUrl: string): string {
  const parts: string[] = [];

  parts.push(
    `<p><img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(post.cover_image_alt || post.title)}" width="1200" /></p>`
  );

  if (Array.isArray(post.tldr) && post.tldr.length > 0) {
    const items = post.tldr
      .filter((item) => typeof item === "string" && item.trim().length > 0)
      .map((item) => `<li>${escapeHtml(item.trim())}</li>`)
      .join("");
    if (items) {
      parts.push(`<h3>Resumo Rápido (TL;DR)</h3><ul>${items}</ul>`);
    }
  }

  const blocks = (post.content || "")
    .trim()
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  for (const block of blocks) {
    if (block.startsWith("## ")) {
      parts.push(`<h2>${escapeHtml(block.replace(/^##\s+/, ""))}</h2>`);
    } else if (block.startsWith("### ")) {
      parts.push(`<h3>${escapeHtml(block.replace(/^###\s+/, ""))}</h3>`);
    } else if (block.startsWith("> ")) {
      parts.push(`<blockquote>${escapeHtml(block.replace(/^>\s+/, ""))}</blockquote>`);
    } else if (block.startsWith("- ") || block.startsWith("* ")) {
      const listItems = block
        .split(/\n/)
        .map((line) => line.trim().replace(/^[-*]\s+/, ""))
        .filter(Boolean)
        .map((line) => `<li>${escapeHtml(line)}</li>`)
        .join("");
      if (listItems) {
        parts.push(`<ul>${listItems}</ul>`);
      }
    } else {
      parts.push(`<p>${escapeHtml(block)}</p>`);
    }
  }

  if (post.source_original_url) {
    const sourceLabel = post.sources?.name || "Fonte Original";
    parts.push(
      `<p>Fonte original: <a href="${escapeHtml(post.source_original_url)}" rel="noopener noreferrer nofollow">${escapeHtml(sourceLabel)}</a></p>`
    );
  }

  return sanitizeCdata(parts.join("\n"));
}

function formatRfc822Date(dateString?: string | null): string {
  const parsed = dateString ? new Date(dateString) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date().toUTCString() : parsed.toUTCString();
}

export async function GET() {
  const siteUrl = getSiteUrl();
  const posts = await getLatestPosts(50);

  const lastBuildDate =
    posts.length > 0
      ? formatRfc822Date(posts[0].updated_at || posts[0].published_at)
      : new Date().toUTCString();

  const itemsXml = posts
    .map((post) => {
      const postUrl = `${siteUrl}/noticias/${post.slug}`;
      const coverUrl = resolveCoverImageUrl(post, siteUrl);
      const description =
        post.excerpt?.trim() ||
        (post.tldr && post.tldr.length > 0 ? post.tldr.join(" ") : post.title);
      const categoryName = post.categories?.name || "Games";
      const contentHtml = buildContentHtml(post, coverUrl);

      return `  <item>
    <title>${escapeXml(post.title?.trim() || "Notícia Gamer")}</title>
    <link>${escapeXml(postUrl)}</link>
    <guid isPermaLink="true">${escapeXml(postUrl)}</guid>
    <pubDate>${formatRfc822Date(post.published_at)}</pubDate>
    <dc:creator>Made By AI Games</dc:creator>
    <category>${escapeXml(categoryName)}</category>
    <description>${escapeXml(description)}</description>
    <content:encoded><![CDATA[${contentHtml}]]></content:encoded>
    <media:content url="${escapeXml(coverUrl)}" medium="image" width="1200" />
    <enclosure url="${escapeXml(coverUrl)}" length="0" type="image/jpeg" />
  </item>`;
    })
    .join("\n");

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:media="http://search.yahoo.com/mrss/"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Made By AI Games</title>
    <link>${escapeXml(siteUrl)}</link>
    <atom:link href="${escapeXml(`${siteUrl}/feed.xml`)}" rel="self" type="application/rss+xml" />
    <description>Portal de notícias gamer com curadoria de IA, resumos TL;DR, contexto em português e cobertura de PlayStation, Xbox, Nintendo, PC Gaming e Hardware.</description>
    <language>pt-br</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <image>
      <url>${escapeXml(`${siteUrl}/logo.png`)}</url>
      <title>Made By AI Games</title>
      <link>${escapeXml(siteUrl)}</link>
      <width>600</width>
      <height>60</height>
    </image>
${itemsXml}
  </channel>
</rss>`;

  return new NextResponse(rssXml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
