import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Calendar,
  Clock,
  ChevronRight,
  Gamepad2,
  UserCheck,
} from "lucide-react";
import { getPostBySlug, getAllPostSlugs, getRelatedPosts } from "@/lib/data/api";
import {
  calculateReadingTime,
  formatDate,
  formatIsoWithTimezoneOffset,
  formatRelativeTime,
  getSiteUrl,
  isValidImageUrl,
} from "@/lib/utils";
import {
  EDITORIAL_RESPONSIBLE_NAME,
  EDITORIAL_RESPONSIBLE_ROLE,
} from "@/lib/constants/contact";
import { sanitizePlainSynopsis } from "@/lib/utils/markdown-sanitizer";
import { buildNewsArticleGraph, serializeJsonLd } from "@/lib/seo/structured-data";
import { TldrBox } from "@/components/tldr-box";
import { GameMetadataCard } from "@/components/game-metadata-card";
import { CommunitySentimentBox } from "@/components/community-sentiment-box";
import { EeatAttributionBox } from "@/components/eeat-attribution-box";
import { ShareButtons } from "@/components/share-buttons";
import { SocialLinks } from "@/components/social-links";
import { NewsCard } from "@/components/news-card";
import { RumorBanner } from "@/components/RumorBanner";
import { ArticleCoverImage } from "@/components/article-cover-image";
import { AffiliateDealCard } from "@/components/AffiliateDealCard";
import { AdBanner } from "@/components/AdBanner";
import { NewsletterBox } from "@/components/NewsletterBox";
import { PostViewTracker } from "@/components/post-view-tracker";
import { ParsedArticleContent } from "@/lib/utils/content-parser";
import { getActiveAffiliateProducts, findBestAffiliateDeal } from "@/lib/data/affiliates";
import { getPublicDiscordInviteUrl } from "@/lib/data/discord-admin";
import { injectAffiliateLinks } from "@/lib/services/affiliate-matcher";
import { isAiGeneratedCoverUrl } from "@/lib/services/cover-resolver";

export const revalidate = 1800; // 30 minutos (1800s) para Edge Caching Cloudflare/Vercel (stale-while-revalidate)

interface PostPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateStaticParams() {
  const slugs = await getAllPostSlugs();
  return slugs.map((item) => ({
    slug: item.slug,
  }));
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) {
    return {
      title: "Matéria Não Encontrada",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const siteUrl = getSiteUrl();
  const postUrl = `${siteUrl}/noticias/${post.slug}`;

  const hasValidCover = isValidImageUrl(post.cover_image_url);
  const rawCoverUrl = hasValidCover
    ? (post.cover_image_url!.startsWith("http") ? post.cover_image_url! : `${siteUrl}${post.cover_image_url}`)
    : `${siteUrl}/og-image.png`;
  // Garantir protocolo HTTPS absoluto para que o crawler do Twitter/X não descarte a imagem
  const coverUrl = rawCoverUrl.startsWith("http://") ? rawCoverUrl.replace("http://", "https://") : rawCoverUrl;

  const description =
    post.excerpt?.trim() ||
    (post.tldr && post.tldr.length > 0 ? post.tldr.join(" ") : `Leia a cobertura completa de ${post.title} no Made By AI Games.`);

  return {
    title: post.title,
    description,
    alternates: {
      canonical: postUrl,
    },
    robots: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    openGraph: {
      type: "article",
      locale: "pt_BR",
      title: post.title,
      description,
      url: postUrl,
      siteName: "Made By AI Games",
      publishedTime: formatIsoWithTimezoneOffset(post.published_at, -180),
      modifiedTime: formatIsoWithTimezoneOffset(post.updated_at || post.published_at, -180),
      authors: [`${siteUrl}/transparencia-editorial`],
      section: post.categories?.name || "Games",
      images: [
        {
          url: coverUrl,
          width: 1200,
          height: 630,
          alt: post.cover_image_alt || post.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description,
      site: "@MadeByAiGames",
      creator: "@MadeByAiGames",
      images: [
        {
          url: coverUrl,
          width: 1200,
          height: 630,
          alt: post.cover_image_alt || post.title,
        },
      ],
    },
  };
}

export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) {
    notFound();
  }

  const readingTime = calculateReadingTime(post.content);
  const formattedDate = formatDate(post.published_at);
  const relativeDate = formatRelativeTime(post.published_at);
  const categoryName = post.categories?.name || "Geral";
  const categorySlug = post.categories?.slug || "geral";

  // Fetch contextual related posts, active affiliate products & public Discord invite in parallel
  const [relatedPosts, affiliateProducts, discordInviteUrl] = await Promise.all([
    getRelatedPosts(post, 3),
    getActiveAffiliateProducts(),
    getPublicDiscordInviteUrl(),
  ]);
  const { processedContent, matchedProducts } = injectAffiliateLinks(
    post.content,
    affiliateProducts,
    { postId: post.id, maxLinks: 3 }
  );

  // Seleciona ofertas curadas e distintas para evitar repetição do mesmo card nos 4 slots
  const dealProduct =
    matchedProducts.length > 0
      ? matchedProducts[0]
      : findBestAffiliateDeal(post, affiliateProducts);

  const secondaryDealProduct =
    (matchedProducts.length > 1 ? matchedProducts[1] : null) ||
    findBestAffiliateDeal(post, affiliateProducts, {
      excludeIds: dealProduct ? [dealProduct.id] : [],
    }) ||
    dealProduct;

  // Schema.org Structured Data (NewsArticle + BreadcrumbList)
  const siteUrl = getSiteUrl();
  const postUrl = `${siteUrl}/noticias/${post.slug}`;
  const jsonLdGraph = buildNewsArticleGraph(post, siteUrl);

  return (
    <div className="max-w-7xl mx-auto py-4 sm:py-8">
      <PostViewTracker slug={post.slug} />
      {/* Structured Data Script */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLdGraph) }}
      />

      {/* Breadcrumbs */}
      <nav className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mb-6">
        <Link href="/" className="hover:text-brand-purple transition-colors">
          Início
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link
          href={`/categoria/${categorySlug}`}
          className="hover:text-brand-purple transition-colors font-medium text-zinc-700 dark:text-zinc-300"
        >
          {categoryName}
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="truncate max-w-[200px] sm:max-w-xs text-zinc-400">
          {post.title}
        </span>
      </nav>

      {/* Banner de Alerta para Rumores / Vazamentos (Topo da Matéria) */}
      {post.is_rumor && (
        <div className="mb-6">
          <RumorBanner
            warning={post.rumor_warning}
            reliabilityScore={post.reliability_score}
          />
        </div>
      )}

      {/* Layout de Leitura Responsivo: Matéria Principal (8 cols) + Sidebar Sticky (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Coluna Principal da Notícia */}
        <article className="lg:col-span-8 min-w-0">
          {/* Editorial Header */}
          <header className="space-y-5">
            {/* Category Badge */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Link
                  href={`/categoria/${categorySlug}`}
                  className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-purple/10 text-brand-purple border border-brand-purple/30 hover:bg-brand-purple hover:text-white transition-colors"
                >
                  {categoryName}
                </Link>
              </div>

              {/* Share Buttons top */}
              <ShareButtons
                variant="article-top"
                title={post.title}
                url={postUrl}
                excerpt={post.excerpt}
                tldr={post.tldr}
                categoryName={categoryName}
                isRumor={post.is_rumor}
              />
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-zinc-900 dark:text-white leading-tight">
              {post.title}
            </h1>

            {/* Excerpt */}
            {post.excerpt && (
              <p className="text-base sm:text-xl text-zinc-600 dark:text-zinc-300 leading-relaxed font-normal">
                {post.excerpt}
              </p>
            )}

            {/* Author & Editorial Trust Block */}
            <div className="pt-4 border-t border-b border-zinc-200 dark:border-gamer-800 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-gradient-to-br from-brand-purple to-brand-cyan text-white shadow-neon-purple shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-zinc-900 dark:text-white">
                      {EDITORIAL_RESPONSIBLE_NAME}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      • {EDITORIAL_RESPONSIBLE_ROLE}
                    </span>
                    <Link
                      href="/transparencia-editorial"
                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-gamer-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-gamer-700 hover:border-brand-purple/50 hover:text-brand-purple transition-colors"
                      title="Saiba como produzimos e revisamos nossas matérias"
                    >
                      Assistido por IA • Transparência
                    </Link>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-brand-cyan" />
                      {formattedDate} ({relativeDate})
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-brand-purple" />
                      {readingTime} min de leitura
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-xs text-zinc-400">
                Fonte Original: <strong className="text-zinc-600 dark:text-zinc-300">{post.sources?.name || "Fonte Oficial"}</strong>
              </div>
            </div>
          </header>

          {/* Featured Cover Image */}
          <div className="mt-6">
            <ArticleCoverImage
              src={post.cover_image_url}
              alt={post.cover_image_alt || post.title}
              isAiGenerated={
                post.cover_source === "ai_generated" ||
                isAiGeneratedCoverUrl(post.cover_image_url)
              }
            />
          </div>

          {/* TL;DR (Resumo em 30 Segundos) */}
          <div className="mt-6">
            <TldrBox bullets={post.tldr} />
          </div>

          {/* SLOT 1: Banner Horizontal de Topo (in-article-top: 728x90 desktop / 300x250 mobile) */}
          <div className="my-6">
            <AdBanner format="in-article-top" fallbackProduct={secondaryDealProduct} postId={post.id} />
          </div>

          {/* Ficha Técnica do Jogo */}
          <div className="my-6">
            <GameMetadataCard metadata={post.game_metadata} />
          </div>

          {/* SLOT 2: Inserção Dinâmica no Meio do Artigo (após o 3º parágrafo da notícia) */}
          <div className="my-8">
            <ParsedArticleContent
              content={processedContent}
              paragraphThreshold={3}
              adSlot={<AdBanner format="in-article-mid" fallbackProduct={dealProduct} postId={post.id} />}
            />
          </div>

          {/* Card de Oferta Recomendada de Afiliado (Fase 3) */}
          {dealProduct && (
            <div className="my-10">
              <AffiliateDealCard product={dealProduct} postId={post.id} />
            </div>
          )}

          {/* O Que a Comunidade Está Dizendo */}
          <div className="my-8">
            <CommunitySentimentBox sentimentText={post.community_sentiment} />
          </div>

          {/* Box de Atribuição E-E-A-T */}
          <div className="my-8">
            <EeatAttributionBox
              sourceOriginalUrl={post.source_original_url}
              sourceOriginalTitle={post.source_original_title}
              source={post.sources}
            />
          </div>

          {/* Siga os Canais Oficiais */}
          <div className="mt-10">
            <SocialLinks variant="article" discordUrl={discordInviteUrl} />
          </div>

          {/* Bottom Share & Feedback Bar */}
          <div className="mt-8 pt-6 border-t border-zinc-200 dark:border-gamer-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <span className="text-xs text-zinc-500 font-medium">
              Gostou da matéria? Compartilhe com outros gamers:
            </span>
            <ShareButtons
              variant="article-bottom"
              title={post.title}
              url={postUrl}
              excerpt={post.excerpt}
              tldr={post.tldr}
              categoryName={categoryName}
              isRumor={post.is_rumor}
            />
          </div>
        </article>

        {/* SLOT 3: Barra Lateral de Leitura com Hub do Jogo, Relacionadas & Banner Fixo */}
        <aside className="lg:col-span-4 space-y-6">
          {/* 0. Card de Acesso Rápido para o Game Hub associado */}
          {post.game_hubs && (
            <div className="rounded-2xl border border-brand-purple/30 bg-gradient-to-br from-brand-purple/10 via-white to-brand-cyan/10 dark:from-brand-purple/15 dark:via-gamer-900 dark:to-brand-cyan/10 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-brand-purple">
                <Gamepad2 className="w-4 h-4" />
                <span>Central do Jogo</span>
              </div>
              <div className="flex items-start gap-3">
                {isValidImageUrl(post.game_hubs.cover_image_url) && (
                  <div className="relative w-14 h-18 rounded-lg overflow-hidden shrink-0 border border-zinc-200 dark:border-gamer-700 bg-gamer-950">
                    <Image
                      src={post.game_hubs.cover_image_url}
                      alt={post.game_hubs.name}
                      width={56}
                      height={72}
                      className="object-cover w-full h-full"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-black text-zinc-900 dark:text-white leading-tight truncate">
                    {post.game_hubs.name}
                  </h3>
                  {post.game_hubs.synopsis && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2 mt-1">
                      {sanitizePlainSynopsis(post.game_hubs.synopsis, 180)}
                    </p>
                  )}
                </div>
              </div>
              <Link
                href={`/jogos/${post.game_hubs.slug}`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-purple hover:bg-brand-purple/90 text-white text-xs font-bold shadow-neon-purple transition-all"
              >
                <span>Acessar Central do Jogo</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}

          {/* 1. Bloco de Notícias Relacionadas em Alta para Retenção */}
          {relatedPosts.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-xs uppercase tracking-wider text-brand-purple">
                  Notícias Relacionadas
                </h3>
                <Link href="/" className="text-[10px] text-zinc-400 hover:text-brand-purple transition-colors">
                  Ver todos
                </Link>
              </div>

              <div className="space-y-3.5 divide-y divide-zinc-100 dark:divide-gamer-800/80">
                {relatedPosts.map((rPost, idx) => (
                  <div key={rPost.id} className={idx === 0 ? "" : "pt-3.5"}>
                    <Link href={`/noticias/${rPost.slug}`} className="group block">
                      <span className="text-[10px] font-bold text-brand-cyan uppercase">
                        {rPost.categories?.name || "Games"}
                      </span>
                      <h4 className="font-semibold text-xs text-zinc-800 dark:text-zinc-200 group-hover:text-brand-purple transition-colors line-clamp-2 leading-snug mt-0.5">
                        {rPost.title}
                      </h4>
                      <span className="text-[10px] text-zinc-400 mt-1 block">
                        {formatRelativeTime(rPost.published_at)}
                      </span>
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Caixa de Captura da Newsletter Gamer */}
          <NewsletterBox variant="sidebar" />

          {/* 3. Banner Fixo Skyscraper (Doca suavemente no topo durante a rolagem do artigo) */}
          <div className="sticky top-28 pt-2">
            <AdBanner format="sidebar-sticky" fallbackProduct={secondaryDealProduct} postId={post.id} />
          </div>
        </aside>
      </div>

      {/* Related News Section (Inferior em Grid Completo) */}
      {relatedPosts.length > 0 && (
        <section className="mt-16 pt-8 border-t border-zinc-200 dark:border-gamer-800">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white tracking-tight">
              Notícias Relacionadas
            </h2>
            <Link
              href="/"
              className="text-xs font-bold text-brand-purple hover:underline"
            >
              Ver Todas →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {relatedPosts.map((rPost) => (
              <NewsCard key={rPost.id} post={rPost} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
