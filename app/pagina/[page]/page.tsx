import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getHomeFeedPage, HOME_GRID_PAGE_SIZE, getTrendingPosts, getCategories } from "@/lib/data/api";
import { getPublicDiscordInviteUrl } from "@/lib/data/discord-admin";
import { getSiteUrl } from "@/lib/utils";
import { getActiveAffiliateProducts, getFeaturedSidebarProduct } from "@/lib/data/affiliates";
import { HomeFeedView } from "@/components/home-feed-view";

export const revalidate = 120;

interface PaginatedHomePageProps {
  params: Promise<{
    page: string;
  }>;
}

function parseStrictPageNumber(rawPage: string): number | null {
  if (!/^\d+$/.test(rawPage)) return null;
  const num = Number.parseInt(rawPage, 10);
  if (!Number.isFinite(num) || num < 1) return null;
  return num;
}

export async function generateMetadata({
  params,
}: PaginatedHomePageProps): Promise<Metadata> {
  const { page } = await params;
  const pageNum = parseStrictPageNumber(page);

  if (!pageNum || pageNum < 2) {
    return {
      title: "Página Não Encontrada",
      robots: { index: false, follow: false },
    };
  }

  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/pagina/${pageNum}`;
  const title = `Últimas Notícias Gamer • Página ${pageNum}`;
  const description = `Explore a página ${pageNum} das últimas notícias, lançamentos e promoções de games no Brasil no Made By AI Games.`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: {
      index: true,
      follow: true,
    },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      url: canonicalUrl,
      siteName: "Made By AI Games",
      title: `${title} | Made By AI Games`,
      description,
      images: [
        {
          url: `${siteUrl}/og-image.png`,
          width: 1200,
          height: 630,
          alt: "Made By AI Games",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | Made By AI Games`,
      description,
      images: [`${siteUrl}/og-image.png`],
    },
  };
}

export default async function PaginatedHomePage({ params }: PaginatedHomePageProps) {
  const { page } = await params;
  const pageNum = parseStrictPageNumber(page);

  if (pageNum === null) {
    notFound();
  }
  if (pageNum === 1) {
    permanentRedirect("/");
  }

  const [{ posts, totalPages }, trendingPosts, categories, affiliateProducts, discordInviteUrl] =
    await Promise.all([
      getHomeFeedPage(pageNum, HOME_GRID_PAGE_SIZE),
      getTrendingPosts(5),
      getCategories(),
      getActiveAffiliateProducts(),
      getPublicDiscordInviteUrl(),
    ]);

  if (pageNum > totalPages || posts.length === 0) {
    notFound();
  }

  const featuredSidebarProduct = getFeaturedSidebarProduct(affiliateProducts);

  return (
    <HomeFeedView
      posts={posts}
      currentPage={pageNum}
      totalPages={totalPages}
      trendingPosts={trendingPosts}
      categories={categories}
      featuredProduct={featuredSidebarProduct}
      discordInviteUrl={discordInviteUrl}
    />
  );
}
