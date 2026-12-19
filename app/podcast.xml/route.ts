import { NextResponse } from "next/server";
import {
  getPublicPodcastShowMeta,
  getPublishedPodcastEpisodes,
} from "@/lib/data/podcast";
import { getPodcastSettingsAdmin } from "@/lib/data/podcast-admin";
import { buildPodcastRssXml } from "@/lib/services/podcast-rss";

export const dynamic = "force-dynamic";

export async function GET() {
  const [episodes, adminSettings] = await Promise.all([
    getPublishedPodcastEpisodes(100),
    getPodcastSettingsAdmin().catch(() => null),
  ]);

  const showMeta = getPublicPodcastShowMeta({
    title: adminSettings?.show_title,
    author: adminSettings?.show_author,
    description: adminSettings?.show_description,
    ownerName: adminSettings?.owner_name,
    ownerEmail: adminSettings?.owner_email,
    coverImageUrl: adminSettings?.cover_image_url,
    spotifyShowUrl: adminSettings?.spotify_show_url,
  });

  const rssXml = buildPodcastRssXml({ episodes, showMeta });

  return new NextResponse(rssXml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
