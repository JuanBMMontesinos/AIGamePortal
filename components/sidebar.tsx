import Link from "next/link";
import { Flame, TrendingUp, ArrowUpRight, Send, BellRing } from "lucide-react";
import { Post, Category, AffiliateProduct, PodcastEpisode } from "@/types/database";
import { formatRelativeTime } from "@/lib/utils";
import { extractCommunityPulseItems } from "@/lib/utils/community-pulse";
import { SOCIAL_LINKS } from "@/lib/constants/socials";
import { getLatestPodcastEpisode, getPublicPodcastShowMeta } from "@/lib/data/podcast";
import { AdBanner } from "@/components/AdBanner";
import { NewsletterBox } from "@/components/NewsletterBox";
import { SocialLinks } from "@/components/social-links";
import { PodcastAudioPlayer } from "@/components/podcast-player";

interface SidebarProps {
  trendingPosts: Post[];
  categories: Category[];
  pulsePosts?: Post[];
  showAdBanner?: boolean;
  featuredProduct?: AffiliateProduct | null;
  discordInviteUrl?: string;
  latestPodcastEpisode?: PodcastEpisode | null;
}

export async function Sidebar({
  trendingPosts,
  categories,
  pulsePosts,
  showAdBanner = true,
  featuredProduct = null,
  discordInviteUrl,
  latestPodcastEpisode,
}: SidebarProps) {
  const pulseItems = extractCommunityPulseItems(pulsePosts);
  const podcastEpisode =
    latestPodcastEpisode !== undefined
      ? latestPodcastEpisode
      : await getLatestPodcastEpisode();
  const podcastMeta = getPublicPodcastShowMeta();

  return (
    <aside className="w-full lg:h-full lg:flex lg:flex-col space-y-8">
      {/* 0. Card Principal: Alertas de Preço & Jogos Grátis no Telegram */}
      <div className="rounded-2xl border-2 border-sky-500/35 bg-gradient-to-br from-sky-500/10 via-white to-brand-cyan/10 dark:from-sky-500/15 dark:via-gamer-900 dark:to-brand-cyan/10 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-sky-500 text-white shadow-sm">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm text-zinc-900 dark:text-white leading-tight">
                Alertas de Preço & Jogos Grátis
              </h3>
              <p className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                Canal Oficial no Telegram
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            Grátis
          </span>
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
          Receba promoções no Brasil (PS5, Xbox, Switch e PC) e jogos grátis da Epic Games e Steam direto no celular.
        </p>

        <a
          href={SOCIAL_LINKS.telegram.url}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold shadow-md transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Entrar no Telegram Agora</span>
        </a>
      </div>

      {/* 0.1 Último Boletim Diário em Áudio (Podcast) */}
      {podcastEpisode && (
        <PodcastAudioPlayer
          variant="compact"
          title={podcastEpisode.title}
          episodeNumber={podcastEpisode.episode_number}
          audioUrl={podcastEpisode.audio_url}
          durationSeconds={podcastEpisode.duration_seconds}
          slug={podcastEpisode.slug}
          spotifyUrl={podcastEpisode.spotify_episode_url || podcastMeta.spotifyShowUrl}
          rssUrl={podcastMeta.rssUrl}
        />
      )}

      {/* 1. Mais Lidas / Em Alta */}
      <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500">
              <Flame className="w-4 h-4 fill-current" />
            </div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Mais Lidas da Semana
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-zinc-400">Em Alta</span>
        </div>

        <div className="space-y-4 divide-y divide-zinc-100 dark:divide-gamer-800/80">
          {trendingPosts.map((post, idx) => (
            <div key={post.id} className={idx === 0 ? "" : "pt-4"}>
              <Link href={`/noticias/${post.slug}`} className="group flex items-start gap-3.5">
                <span className="font-black text-2xl text-zinc-300 dark:text-gamer-600 group-hover:text-brand-purple transition-colors shrink-0 w-6">
                  {idx + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-brand-purple">
                      {post.categories?.name || "Games"}
                    </span>
                    {post.is_rumor && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 uppercase">
                        Rumor
                      </span>
                    )}
                  </div>
                  <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 group-hover:text-brand-purple dark:group-hover:text-brand-purple transition-colors line-clamp-2 mt-0.5 leading-snug">
                    {post.title}
                  </h4>
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-1">
                    <span>{formatRelativeTime(post.published_at)}</span>
                    {post.views_count > 100 && (
                      <>
                        <span>•</span>
                        <span className="text-zinc-500 font-medium">
                          {post.views_count.toLocaleString("pt-BR")} views
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </Link>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Radar de Sentimento da Comunidade (Qualitativo conectado ao Supabase) */}
      {pulseItems.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-gradient-to-b from-brand-purple/5 to-brand-cyan/5 dark:from-brand-purple/10 dark:to-transparent p-6 relative overflow-hidden">
          <div className="flex items-center gap-2 mb-3">
            <div className="p-1.5 rounded-lg bg-brand-cyan/10 text-brand-cyan">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Pulso da Comunidade
            </h3>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-4 leading-relaxed">
            Síntese editorial da recepção da comunidade nas matérias mais recentes do portal.
          </p>

          <div className="space-y-3.5">
            {pulseItems.map((item) => (
              <Link
                key={item.slug}
                href={`/noticias/${item.slug}`}
                className="block group space-y-1.5 p-2.5 -mx-2 rounded-xl hover:bg-zinc-100/70 dark:hover:bg-gamer-800/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-zinc-800 dark:text-zinc-200 group-hover:text-brand-purple transition-colors truncate">
                    {item.name}
                  </span>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.colorClass} ${item.badgeBgClass}`}
                  >
                    {item.badgeLabel}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-snug line-clamp-2">
                  {item.summary}
                </p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 3. Atalhos Rápidos por Categoria */}
      <div className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-6 shadow-sm">
        <h3 className="font-bold text-base text-zinc-900 dark:text-white mb-4">
          Explorar por Plataforma
        </h3>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={`/categoria/${cat.slug}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-gamer-800 hover:bg-brand-purple hover:text-white dark:hover:bg-brand-purple text-zinc-700 dark:text-zinc-300 transition-all border border-zinc-200 dark:border-gamer-700/60"
            >
              <span>{cat.name}</span>
              <ArrowUpRight className="w-3 h-3 opacity-60" />
            </Link>
          ))}
        </div>
      </div>

      {/* 4. Canais e Comunidades Oficiais */}
      <SocialLinks variant="sidebar" discordUrl={discordInviteUrl} />

      {/* 5. Caixa de Inscrição da Newsletter Gamer */}
      <NewsletterBox variant="sidebar" />

      {/* 6. Banner Publicitário Fixo na Barra Lateral */}
      {showAdBanner && (
        <div className="pt-2 lg:flex-1">
          <div className="lg:sticky lg:top-24">
            <AdBanner format="sidebar-sticky" fallbackProduct={featuredProduct} />
          </div>
        </div>
      )}
    </aside>
  );
}
