import type { MetadataRoute } from "next";
import {
  getAllPostsForSitemap,
  getCategories,
  getGameHubs,
  getGameHubPostCounts,
} from "@/lib/data/api";
import { getAllPodcastEpisodeSlugs } from "@/lib/data/podcast";
import { getSiteUrl } from "@/lib/utils";
import { MIN_INDEXABLE_HUB_POSTS } from "@/lib/constants/contact";

export const revalidate = 3600; // Revalida o sitemap geral a cada 1 hora (3600s)

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();

  const [categories, gameHubs, posts, podcastSlugs] = await Promise.all([
    getCategories(),
    getGameHubs(),
    getAllPostsForSitemap(),
    getAllPodcastEpisodeSlugs(),
  ]);

  // 1. Rotas estáticas principais (inclui /podcast apenas quando há episódios publicados)
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: siteUrl,
      lastModified: new Date(),
      changeFrequency: "always",
      priority: 1.0,
    },
    {
      url: `${siteUrl}/jogos`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...(podcastSlugs.length > 0
      ? [
          {
            url: `${siteUrl}/podcast`,
            lastModified: new Date(),
            changeFrequency: "daily" as const,
            priority: 0.85,
          },
        ]
      : []),
    {
      url: `${siteUrl}/sobre`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${siteUrl}/contato`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${siteUrl}/transparencia-editorial`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${siteUrl}/privacidade`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${siteUrl}/termos`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.4,
    },
  ];

  // 2. Rotas de categorias (PlayStation, Xbox, Nintendo, PC Gaming, Hardware, etc.)
  const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${siteUrl}/categoria/${cat.slug}`,
    lastModified: new Date(),
    changeFrequency: "hourly",
    priority: 0.8,
  }));

  // 3. Rotas de Centrais de Jogos com cobertura relevante (>= MIN_INDEXABLE_HUB_POSTS)
  // Nunca inclui hubs abaixo do limiar (que emitem robots: noindex)
  const hubPostCounts = await getGameHubPostCounts(gameHubs);
  const indexableHubs = gameHubs.filter(
    (hub) => (hubPostCounts[hub.id] || 0) >= MIN_INDEXABLE_HUB_POSTS
  );
  const gameHubRoutes: MetadataRoute.Sitemap = indexableHubs.map((hub) => ({
    url: `${siteUrl}/jogos/${hub.slug}`,
    lastModified: new Date(hub.updated_at || hub.created_at || new Date()),
    changeFrequency: "daily",
    priority: 0.85,
  }));

  // 4. Todas as matérias publicadas no portal
  const postRoutes: MetadataRoute.Sitemap = posts.map((post) => {
    let lastModified: Date;
    try {
      lastModified = new Date(post.updated_at || post.published_at);
      if (isNaN(lastModified.getTime())) {
        lastModified = new Date();
      }
    } catch {
      lastModified = new Date();
    }

    return {
      url: `${siteUrl}/noticias/${post.slug}`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.9,
    };
  });

  // 5. Episódios publicados do Podcast
  const podcastRoutes: MetadataRoute.Sitemap = podcastSlugs.map((ep) => {
    const parsedDate = new Date(ep.updated_at);
    return {
      url: `${siteUrl}/podcast/${ep.slug}`,
      lastModified: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
      changeFrequency: "weekly",
      priority: 0.8,
    };
  });

  return [...staticRoutes, ...categoryRoutes, ...gameHubRoutes, ...postRoutes, ...podcastRoutes];
}
