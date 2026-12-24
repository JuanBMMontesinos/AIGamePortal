import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Calendar, Clock, Headphones, Newspaper } from "lucide-react";
import {
  formatPodcastDuration,
  getAllPodcastEpisodeSlugs,
  getPodcastEpisodeBySlug,
  getPodcastSourcePosts,
  getPublicPodcastShowMeta,
  normalizeLegacyPodcastUrl,
  rewriteLegacyPortalLinks,
} from "@/lib/data/podcast";
import { formatDate } from "@/lib/utils";
import {
  buildPodcastEpisodeGraph,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import { PodcastAudioPlayer } from "@/components/podcast-player";
import { ParsedArticleContent } from "@/lib/utils/content-parser";

export const revalidate = 1800;

interface PodcastEpisodePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const slugs = await getAllPodcastEpisodeSlugs();
  return slugs.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: PodcastEpisodePageProps): Promise<Metadata> {
  const { slug } = await params;
  const episode = await getPodcastEpisodeBySlug(slug);
  if (!episode) {
    return {
      title: "Episódio Não Encontrado",
      robots: { index: false, follow: false },
    };
  }

  const showMeta = getPublicPodcastShowMeta();
  const episodeUrl = `${showMeta.siteUrl}/podcast/${episode.slug}`;
  const imageUrl =
    normalizeLegacyPodcastUrl(episode.cover_image_url, showMeta.siteUrl) ||
    showMeta.coverImageUrl;

  return {
    title: `Ep. #${episode.episode_number}: ${episode.title} | ${showMeta.title}`,
    description: episode.summary,
    alternates: {
      canonical: episodeUrl,
    },
    openGraph: {
      title: `Ep. #${episode.episode_number}: ${episode.title}`,
      description: episode.summary,
      url: episodeUrl,
      siteName: "Made By AI Games",
      type: "article",
      locale: "pt_BR",
      images: [{ url: imageUrl, width: 1200, height: 1200 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `Ep. #${episode.episode_number}: ${episode.title}`,
      description: episode.summary,
      images: [imageUrl],
    },
  };
}

export default async function PodcastEpisodePage({
  params,
}: PodcastEpisodePageProps) {
  const { slug } = await params;
  const episode = await getPodcastEpisodeBySlug(slug);
  if (!episode) {
    notFound();
  }

  const showMeta = getPublicPodcastShowMeta();
  const sourcePosts = await getPodcastSourcePosts(episode.source_post_ids || []);
  const jsonLd = buildPodcastEpisodeGraph(showMeta, episode);

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-zinc-500 flex-wrap">
        <Link href="/" className="hover:text-brand-purple transition-colors">
          Início
        </Link>
        <ChevronRight className="w-3 h-3" />
        <Link href="/podcast" className="hover:text-brand-purple transition-colors">
          Podcast
        </Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-zinc-800 dark:text-zinc-200 font-medium truncate max-w-xs">
          Ep. #{episode.episode_number}
        </span>
      </nav>

      {/* Cabeçalho */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold bg-[#1DB954]/15 text-emerald-700 dark:text-[#1DB954] border border-[#1DB954]/30">
            <Headphones className="w-3.5 h-3.5" />
            Episódio #{episode.episode_number}
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-500">
            <Calendar className="w-3.5 h-3.5" />
            {formatDate(episode.edition_date)}
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-500">
            <Clock className="w-3.5 h-3.5" />
            {formatPodcastDuration(episode.duration_seconds, "clock")}
          </span>
        </div>

        <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white leading-tight">
          {episode.title}
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
          {episode.summary}
        </p>
      </header>

      {/* Player HTML5 próprio */}
      <PodcastAudioPlayer
        title={episode.title}
        episodeNumber={episode.episode_number}
        audioUrl={episode.audio_url}
        durationSeconds={episode.duration_seconds}
        slug={episode.slug}
        spotifyUrl={episode.spotify_episode_url || showMeta.spotifyShowUrl}
        rssUrl={showMeta.rssUrl}
      />

      {/* Notas do Episódio */}
      <section className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-6 sm:p-8 space-y-4">
        <h2 className="text-lg font-black text-zinc-900 dark:text-white">
          Notas do Episódio
        </h2>
        <div className="prose prose-zinc dark:prose-invert max-w-none text-sm leading-relaxed">
          <ParsedArticleContent
            content={rewriteLegacyPortalLinks(episode.show_notes_markdown, showMeta.siteUrl)}
          />
        </div>
      </section>

      {/* Matérias Cobertas */}
      {sourcePosts.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-brand-purple" />
            Matérias comentadas nesta edição
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sourcePosts.map((post) => (
              <Link
                key={post.id}
                href={`/noticias/${post.slug}`}
                className="group p-4 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 hover:border-brand-purple/50 transition-colors space-y-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-purple">
                    {post.categories?.name || "Games"}
                  </span>
                  {post.is_rumor && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 uppercase">
                      Rumor
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-white group-hover:text-brand-purple transition-colors line-clamp-2">
                  {post.title}
                </h3>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
