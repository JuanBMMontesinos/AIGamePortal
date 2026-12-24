import { Metadata } from "next";
import Link from "next/link";
import { Headphones, Rss, ExternalLink, Calendar, Clock, ShieldCheck } from "lucide-react";
import {
  formatPodcastDuration,
  getPublicPodcastShowMeta,
  getPublishedPodcastEpisodes,
} from "@/lib/data/podcast";
import { getPodcastSettingsAdmin } from "@/lib/data/podcast-admin";
import { formatDate } from "@/lib/utils";
import {
  buildPodcastSeriesGraph,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import { PodcastAudioPlayer } from "@/components/podcast-player";

export const revalidate = 1800;

export async function generateMetadata(): Promise<Metadata> {
  const [showMeta, episodes] = await Promise.all([
    Promise.resolve(getPublicPodcastShowMeta()),
    getPublishedPodcastEpisodes(1),
  ]);
  const pageUrl = `${showMeta.siteUrl}/podcast`;

  return {
    title: `${showMeta.title} — Podcast Gamer`,
    description: showMeta.description,
    ...(episodes.length === 0
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
    alternates: {
      canonical: pageUrl,
      types: {
        "application/rss+xml": showMeta.rssUrl,
      },
    },
    openGraph: {
      title: `${showMeta.title} — Podcast Gamer`,
      description: showMeta.description,
      url: pageUrl,
      type: "website",
      locale: "pt_BR",
      images: [{ url: showMeta.coverImageUrl, width: 1200, height: 1200 }],
    },
  };
}

export default async function PodcastPage() {
  const [episodes, adminSettings] = await Promise.all([
    getPublishedPodcastEpisodes(30),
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

  const latestEpisode = episodes[0] || null;
  const previousEpisodes = episodes.slice(1);
  const jsonLd = buildPodcastSeriesGraph(showMeta, episodes);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      {/* Hero do Programa */}
      <section className="rounded-3xl border border-zinc-200 dark:border-gamer-800 bg-gradient-to-br from-[#1DB954]/10 via-white to-brand-purple/5 dark:from-[#1DB954]/15 dark:via-gamer-900 dark:to-brand-purple/10 p-6 sm:p-10 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#1DB954]/15 text-emerald-700 dark:text-[#1DB954] border border-[#1DB954]/30">
              <Headphones className="w-3.5 h-3.5" />
              Boletim Diário em Áudio
            </span>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
              {showMeta.title}
            </h1>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {showMeta.description}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {showMeta.spotifyShowUrl && (
                <a
                  href={showMeta.spotifyShowUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold text-sm transition-colors shadow-sm"
                >
                  <span>Seguir no Spotify</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <a
                href="/podcast.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-gamer-700 bg-white dark:bg-gamer-950 text-zinc-800 dark:text-zinc-200 font-semibold text-sm hover:border-orange-500/60 transition-colors"
              >
                <Rss className="w-4 h-4 text-orange-500" />
                <span>Feed RSS (/podcast.xml)</span>
              </a>
            </div>
          </div>

          <Link
            href="/transparencia-editorial"
            className="inline-flex items-center gap-2.5 p-4 rounded-2xl border border-brand-purple/25 bg-brand-purple/5 text-xs text-zinc-700 dark:text-zinc-300 max-w-xs hover:border-brand-purple/50 transition-colors"
          >
            <ShieldCheck className="w-5 h-5 text-brand-purple shrink-0" />
            <span>
              <strong>Transparência IA:</strong> episódios roteirizados e narrados com apoio de inteligência artificial a partir das matérias do portal.
            </span>
          </Link>
        </div>

        {latestEpisode && (
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Último Episódio
            </div>
            <PodcastAudioPlayer
              title={latestEpisode.title}
              episodeNumber={latestEpisode.episode_number}
              audioUrl={latestEpisode.audio_url}
              durationSeconds={latestEpisode.duration_seconds}
              slug={latestEpisode.slug}
              spotifyUrl={latestEpisode.spotify_episode_url || showMeta.spotifyShowUrl}
            />
            <div className="flex items-center justify-between text-xs text-zinc-500 px-1 pt-1">
              <span>{latestEpisode.summary}</span>
              <Link
                href={`/podcast/${latestEpisode.slug}`}
                className="font-bold text-brand-purple hover:underline shrink-0 ml-4"
              >
                Ver notas e matérias →
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Lista de Episódios */}
      <section className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-zinc-900 dark:text-white">
            {episodes.length === 0 ? "Acervo de Episódios" : "Episódios Anteriores"}
          </h2>
          {episodes.length > 0 && (
            <span className="text-xs font-medium text-zinc-500">
              {episodes.length} {episodes.length === 1 ? "episódio publicado" : "episódios publicados"}
            </span>
          )}
        </div>

        {episodes.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-8 text-center space-y-3">
            <Headphones className="w-10 h-10 text-[#1DB954] mx-auto" />
            <h3 className="font-bold text-lg text-zinc-900 dark:text-white">
              Nenhum episódio publicado neste acervo no momento
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
              Acompanhe a cobertura completa de notícias na página inicial ou assine o feed RSS do programa para receber as próximas edições diárias em áudio.
            </p>
          </div>
        ) : previousEpisodes.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Este é o nosso episódio inaugural — novos episódios entram no ar todos os dias às 19:00 (BRT).
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {previousEpisodes.map((ep) => (
              <Link
                key={ep.id}
                href={`/podcast/${ep.slug}`}
                className="group rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-5 hover:border-[#1DB954]/60 transition-all shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-emerald-700 dark:text-[#1DB954]">
                      EP. #{ep.episode_number}
                    </span>
                    <span className="inline-flex items-center gap-1 text-zinc-500">
                      <Clock className="w-3 h-3" />
                      {formatPodcastDuration(ep.duration_seconds, "clock")}
                    </span>
                  </div>
                  <h3 className="font-bold text-base text-zinc-900 dark:text-white group-hover:text-brand-purple transition-colors line-clamp-2">
                    {ep.title}
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-3 leading-relaxed">
                    {ep.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-gamer-800 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {formatDate(ep.edition_date)}
                  </span>
                  <span className="font-bold text-brand-purple group-hover:translate-x-0.5 transition-transform">
                    Ouvir →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
