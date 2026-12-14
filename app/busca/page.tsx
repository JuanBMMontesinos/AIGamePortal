import type { Metadata } from "next";
import Link from "next/link";
import { Search, Sparkles, ChevronRight, ArrowLeft } from "lucide-react";
import { getCategories, searchPosts, sanitizeSearchQuery } from "@/lib/data/api";
import { getSiteUrl } from "@/lib/utils";
import { NewsCard } from "@/components/news-card";

interface BuscaPageProps {
  searchParams: Promise<{
    q?: string;
    categoria?: string;
    page?: string;
  }>;
}

export async function generateMetadata({ searchParams }: BuscaPageProps): Promise<Metadata> {
  const resolved = await searchParams;
  const query = sanitizeSearchQuery(resolved?.q);
  const siteUrl = getSiteUrl();

  const title = query
    ? `Busca: "${query}" | Made By AI Games`
    : "Buscar Notícias Gamer | Made By AI Games";

  return {
    title,
    description: query
      ? `Resultados de busca para "${query}" na cobertura gamer do Made By AI Games.`
      : "Pesquise notícias, análises, anúncios de jogos e cobertura de hardware no Made By AI Games.",
    alternates: {
      canonical: `${siteUrl}/busca`,
    },
    robots: {
      index: false,
      follow: true,
    },
  };
}

export default async function BuscaPage({ searchParams }: BuscaPageProps) {
  const resolved = await searchParams;
  const rawQuery = resolved?.q || "";
  const query = sanitizeSearchQuery(rawQuery);
  const selectedCategory = (resolved?.categoria || "all").trim();
  const parsedPage = parseInt(resolved?.page || "1", 10);
  const currentPage = Number.isNaN(parsedPage) || parsedPage < 1 ? 1 : parsedPage;

  const [categories, searchResult] = await Promise.all([
    getCategories(),
    query
      ? searchPosts(query, {
          categorySlug: selectedCategory,
          page: currentPage,
          limit: 12,
        })
      : Promise.resolve({
          posts: [],
          total: 0,
          totalPages: 1,
          currentPage: 1,
          limit: 12,
        }),
  ]);

  const buildPageHref = (targetPage: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (selectedCategory && selectedCategory !== "all") {
      params.set("categoria", selectedCategory);
    }
    if (targetPage > 1) params.set("page", String(targetPage));
    return `/busca?${params.toString()}`;
  };

  return (
    <div className="space-y-8 py-4 sm:py-6">
      {/* Breadcrumbs */}
      <nav className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
        <Link href="/" className="hover:text-brand-purple transition-colors">
          Início
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-brand-purple font-semibold">Buscar Notícias</span>
      </nav>

      {/* Cabeçalho e Formulário de Busca */}
      <section className="rounded-2xl md:rounded-3xl border border-zinc-200 dark:border-gamer-800 bg-gradient-to-br from-brand-purple/10 via-white to-brand-cyan/10 dark:from-brand-purple/10 dark:via-zinc-900/50 dark:to-brand-cyan/10 p-6 sm:p-8 space-y-5">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-purple/20 text-brand-purple dark:text-purple-300 border border-brand-purple/30 mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Acervo Jornalístico
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-zinc-900 dark:text-white tracking-tight">
            Buscar Notícias Gamer
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-1.5">
            Encontre matérias por título, franquia, hardware, estúdio ou palavra-chave.
          </p>
        </div>

        <form action="/busca" method="GET" className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Ex: GTA VI, PS5 Pro, Nintendo Switch 2, Elden Ring..."
              aria-label="Termo de busca"
              className="w-full bg-white dark:bg-gamer-950 border border-zinc-300 dark:border-gamer-700 rounded-xl pl-10 pr-4 py-3 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-brand-purple"
            />
          </div>

          <select
            name="categoria"
            defaultValue={selectedCategory}
            aria-label="Filtrar por categoria"
            className="bg-white dark:bg-gamer-950 border border-zinc-300 dark:border-gamer-700 rounded-xl px-4 py-3 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-brand-purple"
          >
            <option value="all">Todas as Categorias</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="px-6 py-3 rounded-xl bg-brand-purple hover:bg-brand-purple/90 text-white font-bold text-sm shadow-neon-purple transition-all cursor-pointer"
          >
            Pesquisar
          </button>
        </form>
      </section>

      {/* Resultados */}
      {!query ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-8 text-center space-y-4">
          <Search className="w-10 h-10 text-brand-purple mx-auto opacity-80" />
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            Digite um tema ou jogo acima para pesquisar
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            Sugestões populares:{" "}
            <Link href="/busca?q=GTA" className="text-brand-purple hover:underline font-medium">
              GTA
            </Link>
            {" • "}
            <Link href="/busca?q=PlayStation" className="text-brand-purple hover:underline font-medium">
              PlayStation
            </Link>
            {" • "}
            <Link href="/busca?q=Nintendo" className="text-brand-purple hover:underline font-medium">
              Nintendo
            </Link>
            {" • "}
            <Link href="/busca?q=Xbox" className="text-brand-purple hover:underline font-medium">
              Xbox
            </Link>
          </p>
        </div>
      ) : searchResult.posts.length > 0 ? (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-gamer-800">
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white">
              {searchResult.total}{" "}
              {searchResult.total === 1 ? "resultado encontrado" : "resultados encontrados"} para{" "}
              <span className="text-brand-purple">&ldquo;{query}&rdquo;</span>
            </h2>
            {searchResult.totalPages > 1 && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Página {searchResult.currentPage} de {searchResult.totalPages}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {searchResult.posts.map((post, idx) => (
              <NewsCard key={post.id} post={post} priority={currentPage === 1 && idx < 3} />
            ))}
          </div>

          {searchResult.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              {currentPage > 1 && (
                <Link
                  href={buildPageHref(currentPage - 1)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 hover:border-brand-purple transition-colors"
                >
                  ← Anterior
                </Link>
              )}
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {currentPage} / {searchResult.totalPages}
              </span>
              {currentPage < searchResult.totalPages && (
                <Link
                  href={buildPageHref(currentPage + 1)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 hover:border-brand-purple transition-colors"
                >
                  Próxima →
                </Link>
              )}
            </div>
          )}
        </section>
      ) : (
        <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-10 text-center space-y-4">
          <Search className="w-10 h-10 text-zinc-400 mx-auto" />
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            Nenhuma matéria encontrada para &ldquo;{query}&rdquo;
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            Tente termos mais curtos, remova filtros de categoria ou explore as notícias mais recentes na página inicial.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-purple text-white font-bold text-xs shadow-neon-purple"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar para o Início
          </Link>
        </div>
      )}
    </div>
  );
}
