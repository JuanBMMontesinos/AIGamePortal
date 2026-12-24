import { Metadata } from "next";
import { getHomeFeedPage, HOME_GRID_PAGE_SIZE, getTrendingPosts, getCategories } from "@/lib/data/api";
import { getPublicDiscordInviteUrl } from "@/lib/data/discord-admin";
import { getSiteUrl } from "@/lib/utils";
import { getActiveAffiliateProducts, getFeaturedSidebarProduct } from "@/lib/data/affiliates";
import { HomeFeedView } from "@/components/home-feed-view";

export const revalidate = 120; // ISR a cada 2 minutos

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = getSiteUrl();

  return {
    title: {
      absolute: "Made By AI Games • Notícias de Games, Lançamentos e Ofertas no Brasil",
    },
    description:
      "Cobertura ágil de PlayStation, Xbox, Nintendo e PC no Brasil: notícias, datas de lançamento em horário de Brasília, fichas técnicas e alertas de jogos grátis.",
    alternates: {
      canonical: `${siteUrl}/`,
    },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      url: `${siteUrl}/`,
      siteName: "Made By AI Games",
      title: "Made By AI Games • Notícias de Games, Lançamentos e Ofertas no Brasil",
      description:
        "Cobertura ágil de PlayStation, Xbox, Nintendo e PC no Brasil com resumos diretos, fichas técnicas e alertas de jogos grátis.",
      images: [{ url: `${siteUrl}/og-image.png`, width: 1200, height: 630, alt: "Made By AI Games" }],
    },
  };
}

export default async function HomePage() {
  const [{ posts, totalPages }, trendingPosts, categories, affiliateProducts, discordInviteUrl] =
    await Promise.all([
      getHomeFeedPage(1, HOME_GRID_PAGE_SIZE),
      getTrendingPosts(5),
      getCategories(),
      getActiveAffiliateProducts(),
      getPublicDiscordInviteUrl(),
    ]);

  const featuredSidebarProduct = getFeaturedSidebarProduct(affiliateProducts);

  return (
    <HomeFeedView
      posts={posts}
      currentPage={1}
      totalPages={totalPages}
      trendingPosts={trendingPosts}
      categories={categories}
      featuredProduct={featuredSidebarProduct}
      discordInviteUrl={discordInviteUrl}
    />
  );
}
