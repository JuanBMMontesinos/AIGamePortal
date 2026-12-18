import { HeroFeatured } from "@/components/hero-featured";
import { NewsCard } from "@/components/news-card";
import { Sidebar } from "@/components/sidebar";
import { NewsletterBox } from "@/components/NewsletterBox";
import { Pagination } from "@/components/pagination";
import { AffiliateProduct, Category, Post } from "@/types/database";
import { Newspaper, Zap } from "lucide-react";

interface HomeFeedViewProps {
  posts: Post[];
  currentPage: number;
  totalPages: number;
  trendingPosts: Post[];
  categories: Category[];
  featuredProduct: AffiliateProduct | null;
  discordInviteUrl: string;
}

export function HomeFeedView({
  posts,
  currentPage,
  totalPages,
  trendingPosts,
  categories,
  featuredProduct,
  discordInviteUrl,
}: HomeFeedViewProps) {
  const isFirstPage = currentPage === 1;
  const heroPost = isFirstPage && posts.length > 0 ? posts[0] : null;
  const gridPosts = isFirstPage && posts.length > 1 ? posts.slice(1) : posts;

  return (
    <div className="space-y-12">
      {/* 1. Hero Section (Apenas na Página 1) */}
      {heroPost && <HeroFeatured post={heroPost} />}

      {/* 2. Main Content Grid & Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        {/* Left Column: Latest News Grid (8 cols) */}
        <section className="lg:col-span-8 space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-gamer-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-brand-purple/10 text-brand-purple border border-brand-purple/20">
                <Newspaper className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white tracking-tight flex items-center gap-2">
                  <span>Últimas Notícias</span>
                  {!isFirstPage && (
                    <span className="text-xs font-normal px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-gamer-800 text-zinc-500 dark:text-zinc-400">
                      Página {currentPage} de {totalPages}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {isFirstPage
                    ? "Notícias, lançamentos e promoções para jogadores no Brasil"
                    : "Mostrando registros do acervo histórico do portal"}
                </p>
              </div>
            </div>

            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/25">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Feed Ao Vivo
            </span>
          </div>

          {gridPosts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {gridPosts.map((post, idx) => (
                <NewsCard key={post.id} post={post} priority={isFirstPage && idx < 2} />
              ))}
            </div>
          ) : (
            <div className="p-12 text-center rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900">
              <Zap className="w-8 h-8 mx-auto text-brand-purple opacity-50 mb-3" />
              <p className="text-zinc-600 dark:text-zinc-400 text-sm">
                Novas matérias estão sendo preparadas pela redação. Volte em instantes!
              </p>
            </div>
          )}

          {/* Paginação por rota canônica (/pagina/2, /pagina/3...) */}
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            baseUrl="/"
            pagePathPrefix="/pagina"
          />
        </section>

        {/* Right Column: Sidebar (4 cols) */}
        <div className="lg:col-span-4">
          <Sidebar
            trendingPosts={trendingPosts}
            categories={categories}
            pulsePosts={posts}
            featuredProduct={featuredProduct}
            discordInviteUrl={discordInviteUrl}
          />
        </div>
      </div>

      {/* 3. Seção Especial de Inscrição da Newsletter Gamer */}
      <section className="pt-4">
        <NewsletterBox variant="default" />
      </section>
    </div>
  );
}
