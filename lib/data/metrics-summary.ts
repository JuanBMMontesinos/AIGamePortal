import {
  createAdminClient,
  createServerClient,
  hasSupabaseAdminConfig,
  hasSupabaseUrlConfig,
} from "@/lib/supabase/server";
import {
  isUpstashRestConfigured,
  upstashGetJson,
  upstashSetJson,
} from "@/lib/utils/upstash-rest";
import {
  getAffiliateClickStatsAdmin,
  getAllAffiliateProductsAdmin,
} from "./affiliates";
import { getNewsletterKPIsAdmin } from "./newsletter-admin";
import { getDiscordKPIsAdmin } from "./discord-admin";
import { MOCK_POSTS } from "./mock-news";

export interface PlatformDistribution {
  platform: string;
  count: number;
  percentage: number;
  color: string;
  badgeBg: string;
}

export interface AffiliateMetricsSummary {
  totalClicks: number;
  clicksLast24h: number;
  clicksLast7d: number;
  estimatedConversionRate: number; // ex: 3.2%
  estimatedConversions: number;
  avgTicketBrl: number; // ex: R$ 380
  estimatedGmvBrl: number; // Volume bruto de mercadoria
  estimatedCommissionBrl: number;
  categoryBreakdown: { category: string; count: number; clicks: number; percentage: number }[];
}

export interface ContentCacSummary {
  costPerArticleUsd: number; // ~$0.00028 USD (Gemini 2.0 Flash)
  costPerArticleBrl: number; // ~R$ 0,0015 BRL
  traditionalCostBrl: number; // R$ 45,00 BRL (Redator humano)
  savingsPerArticleBrl: number; // R$ 44,9985
  totalSavingsBrl: number;
  hoursSavedTotal: number; // 1.5h por matéria
  operationalMarginPercent: number; // 99.9%
  generationTimeSeconds: number; // ~8 segundos vs 90 min
}

export interface AudienceMetricsSummary {
  newsletterSubscribersActive: number;
  newsletterTotalSubscribers: number;
  newsletterOpenRatePercent: number | null;
  newsletterClickRatePercent: number | null;
  discordMembers: number | null;
  discordDealsPosted: number;
  twitterFollowersEstimated: number | null;
  monthlyProjectedPageviews: number;
  avgTimeOnPageSeconds: number | null;
}

export interface SponsorshipPackageSlot {
  id: string;
  title: string;
  targetAudience: "Periféricos" | "Estúdios Indie" | "Servidores & Host" | "Geral";
  format: string;
  deliverables: string[];
  estimatedMonthlyImpressions: string;
  recommendedMonthlyBrl: string;
  status: "available" | "limited" | "booked";
}

export interface B2BMetricsSummary {
  dataSource: "live" | "demo";
  serviceRoleMissing?: boolean;
  generatedAt: string;
  cachedUntil: string;
  posts: {
    totalPublished: number;
    last24h: number;
    last7d: number;
    totalViews: number;
    avgViewsPerPost: number;
    platformDistribution: PlatformDistribution[];
  };
  affiliates: AffiliateMetricsSummary;
  cac: ContentCacSummary;
  audience: AudienceMetricsSummary;
  sponsorshipPackages: SponsorshipPackageSlot[];
}

export const METRICS_SUMMARY_CACHE_KEY = "cache:b2b_metrics_summary:v2";
const METRICS_SUMMARY_TTL_SECONDS = 300; // 5 minutos

// Cache L1 (Memória) + Coalescing Anti-Stampede + Cache L2 Distribuído (Upstash REST)
let cachedSummary: B2BMetricsSummary | null = null;
let cacheExpiresAt = 0;
let inFlightSummaryPromise: Promise<B2BMetricsSummary> | null = null;

export function resetMetricsSummaryCache(): void {
  cachedSummary = null;
  cacheExpiresAt = 0;
  inFlightSummaryPromise = null;
}

function parseOptionalEnvNumber(envName: string): number | null {
  const raw = process.env[envName];
  if (!raw || !raw.trim()) return null;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function classifyPlatformBucket(categoryName: string): keyof Record<
  "PlayStation" | "Xbox" | "PC" | "Nintendo" | "Hardware" | "Indústria" | "Geral",
  number
> {
  const normalized = categoryName.toLowerCase();
  if (normalized.includes("playstation") || normalized.includes("ps5") || normalized.includes("ps4")) {
    return "PlayStation";
  }
  if (normalized.includes("xbox")) {
    return "Xbox";
  }
  if (normalized.includes("pc") || normalized.includes("computador") || normalized.includes("steam")) {
    return "PC";
  }
  if (normalized.includes("nintendo") || normalized.includes("switch")) {
    return "Nintendo";
  }
  if (normalized.includes("hardware")) {
    return "Hardware";
  }
  if (normalized.includes("indústria") || normalized.includes("industria")) {
    return "Indústria";
  }
  return "Geral";
}

export async function getB2BMetricsSummary(
  forceRefresh = false,
  supabaseOverride?: any
): Promise<B2BMetricsSummary> {
  if (supabaseOverride) {
    return computeB2BMetricsSummary(supabaseOverride);
  }

  const now = Date.now();
  if (!forceRefresh && cachedSummary && now < cacheExpiresAt) {
    return cachedSummary;
  }

  if (!forceRefresh && inFlightSummaryPromise) {
    return inFlightSummaryPromise;
  }

  const task = (async (): Promise<B2BMetricsSummary> => {
    if (!forceRefresh && isUpstashRestConfigured()) {
      const remoteSummary = await upstashGetJson<B2BMetricsSummary>(
        METRICS_SUMMARY_CACHE_KEY,
        900
      );
      if (remoteSummary && remoteSummary.cachedUntil) {
        const remoteExpiresAt = Date.parse(remoteSummary.cachedUntil);
        if (Number.isFinite(remoteExpiresAt) && remoteExpiresAt > Date.now()) {
          cachedSummary = remoteSummary;
          cacheExpiresAt = remoteExpiresAt;
          return remoteSummary;
        }
      }
    }

    const summary = await computeB2BMetricsSummary();
    const expiresAt = Date.now() + METRICS_SUMMARY_TTL_SECONDS * 1000;
    cachedSummary = summary;
    cacheExpiresAt = expiresAt;

    if (isUpstashRestConfigured()) {
      await upstashSetJson(
        METRICS_SUMMARY_CACHE_KEY,
        summary,
        METRICS_SUMMARY_TTL_SECONDS,
        900
      );
    }

    return summary;
  })();

  inFlightSummaryPromise = task;
  try {
    return await task;
  } finally {
    if (inFlightSummaryPromise === task) {
      inFlightSummaryPromise = null;
    }
  }
}

async function computeB2BMetricsSummary(supabaseOverride?: any): Promise<B2BMetricsSummary> {
  const now = Date.now();
  const isDemoOffline =
    !supabaseOverride && process.env.NODE_ENV !== "production" && !hasSupabaseUrlConfig();
  const dataSource: "live" | "demo" = isDemoOffline ? "demo" : "live";
  const supabase = supabaseOverride || createAdminClient() || createServerClient();

  let totalPublished = 0;
  let last24hCount = 0;
  let last7dCount = 0;
  let totalViews = 0;
  const platformCounts: Record<string, number> = {
    PlayStation: 0,
    Xbox: 0,
    PC: 0,
    Nintendo: 0,
    Hardware: 0,
    Indústria: 0,
    Geral: 0,
  };

  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

  if (isDemoOffline) {
    totalPublished = MOCK_POSTS.length;
    totalViews = MOCK_POSTS.reduce((acc, p) => acc + (p.views_count || 0), 0);
    for (const post of MOCK_POSTS) {
      if (post.published_at >= oneDayAgo) last24hCount++;
      if (post.published_at >= sevenDaysAgo) last7dCount++;
      const bucket = classifyPlatformBucket(post.categories?.name || "Geral");
      platformCounts[bucket]++;
    }
  } else if (supabase) {
    try {
      let resolvedViaRpc = false;

      if (typeof supabase.rpc === "function") {
        const { data: rpcPosts, error: rpcError } = await supabase.rpc(
          "get_posts_metrics_summary"
        );
        if (!rpcError && rpcPosts && typeof rpcPosts === "object") {
          totalPublished = Number(rpcPosts.total_published) || 0;
          last24hCount = Number(rpcPosts.last_24h) || 0;
          last7dCount = Number(rpcPosts.last_7d) || 0;
          totalViews = Number(rpcPosts.total_views) || 0;

          if (Array.isArray(rpcPosts.categories)) {
            for (const catRow of rpcPosts.categories) {
              const bucket = classifyPlatformBucket(
                String(catRow?.category_name || "Geral")
              );
              platformCounts[bucket] += Number(catRow?.post_count) || 0;
            }
          }
          resolvedViaRpc = true;
        }
      }

      if (!resolvedViaRpc) {
        // Fallback paginado zero-downtime (sem truncamento em 500 posts)
        const [{ count: totalCount }, { count: count24h }, { count: count7d }] =
          await Promise.all([
            supabase
              .from("posts")
              .select("*", { count: "exact", head: true })
              .eq("status", "published"),
            supabase
              .from("posts")
              .select("*", { count: "exact", head: true })
              .eq("status", "published")
              .gte("published_at", oneDayAgo),
            supabase
              .from("posts")
              .select("*", { count: "exact", head: true })
              .eq("status", "published")
              .gte("published_at", sevenDaysAgo),
          ]);

        totalPublished = totalCount || 0;
        last24hCount = count24h || 0;
        last7dCount = count7d || 0;

        const pageSize = 1000;
        const maxPages = 50;
        let from = 0;

        for (let page = 0; page < maxPages; page++) {
          const { data: postsPage, error: pageErr } = await supabase
            .from("posts")
            .select("views_count, categories(name, slug)")
            .eq("status", "published")
            .order("id", { ascending: true })
            .range(from, from + pageSize - 1);

          if (pageErr || !Array.isArray(postsPage) || postsPage.length === 0) {
            break;
          }

          for (const p of postsPage as any[]) {
            totalViews += Number(p.views_count) || 0;
            const bucket = classifyPlatformBucket(String(p.categories?.name || "Geral"));
            platformCounts[bucket]++;
          }

          if (postsPage.length < pageSize) {
            break;
          }
          from += pageSize;
        }
      }
    } catch (err) {
      console.warn("[Metrics Summary] Falha na consulta ao Supabase:", err);
    }
  }

  const sumPlatforms =
    platformCounts.PlayStation +
    platformCounts.Xbox +
    platformCounts.PC +
    platformCounts.Nintendo +
    platformCounts.Hardware +
    platformCounts.Indústria +
    platformCounts.Geral || 1;

  const platformDistribution: PlatformDistribution[] = [
    {
      platform: "PlayStation",
      count: platformCounts.PlayStation,
      percentage: Number(((platformCounts.PlayStation / sumPlatforms) * 100).toFixed(1)),
      color: "from-blue-500 to-indigo-600",
      badgeBg: "bg-blue-500/20 text-blue-400 border-blue-500/30",
    },
    {
      platform: "Xbox",
      count: platformCounts.Xbox,
      percentage: Number(((platformCounts.Xbox / sumPlatforms) * 100).toFixed(1)),
      color: "from-emerald-500 to-green-600",
      badgeBg: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
    },
    {
      platform: "PC Gaming",
      count: platformCounts.PC,
      percentage: Number(((platformCounts.PC / sumPlatforms) * 100).toFixed(1)),
      color: "from-cyan-500 to-teal-500",
      badgeBg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/30",
    },
    {
      platform: "Nintendo",
      count: platformCounts.Nintendo,
      percentage: Number(((platformCounts.Nintendo / sumPlatforms) * 100).toFixed(1)),
      color: "from-red-500 to-rose-600",
      badgeBg: "bg-red-500/20 text-red-400 border-red-500/30",
    },
    {
      platform: "Hardware & Geral",
      count: platformCounts.Hardware + platformCounts.Indústria + platformCounts.Geral,
      percentage: Number(
        (
          ((platformCounts.Hardware + platformCounts.Indústria + platformCounts.Geral) /
            sumPlatforms) *
          100
        ).toFixed(1)
      ),
      color: "from-purple-500 to-violet-600",
      badgeBg: "bg-purple-500/20 text-purple-400 border-purple-500/30",
    },
  ];

  // 2. Afiliados & Cliques Reais (filtrados por clicked_at via RPC ou paginação)
  let totalClicks = 0;
  let clicksLast7d = 0;
  let clicksLast24h = 0;

  const categoryMap: Record<string, { count: number; clicks: number }> = {
    Console: { count: 0, clicks: 0 },
    Acessórios: { count: 0, clicks: 0 },
    PC: { count: 0, clicks: 0 },
    Hardware: { count: 0, clicks: 0 },
    Jogo: { count: 0, clicks: 0 },
  };

  try {
    const clickStats = await getAffiliateClickStatsAdmin(supabaseOverride);
    totalClicks = clickStats.totalClicks;
    clicksLast24h = clickStats.clicksLast24h;
    clicksLast7d = clickStats.clicksLast7d;

    if (!supabaseOverride) {
      const affiliateProducts = await getAllAffiliateProductsAdmin();
      for (const prod of affiliateProducts) {
        const c = prod.clicks_count || 0;
        const cat = prod.category || "Jogo";
        if (!categoryMap[cat]) categoryMap[cat] = { count: 0, clicks: 0 };
        categoryMap[cat].count += 1;
        categoryMap[cat].clicks += c;
      }
    } else if (typeof supabase?.from === "function") {
      const { data: prods } = await supabase
        .from("affiliate_products")
        .select("id, category");
      if (Array.isArray(prods)) {
        for (const prod of prods as Array<{ id: string; category?: string }>) {
          const cat = prod.category || "Jogo";
          if (!categoryMap[cat]) categoryMap[cat] = { count: 0, clicks: 0 };
          categoryMap[cat].count += 1;
          categoryMap[cat].clicks += clickStats.byProduct[prod.id] || 0;
        }
      }
    }
  } catch (err) {
    console.warn("[Metrics Summary] Falha ao consolidar métricas de afiliados:", err);
  }

  const estimatedConversionRate = 3.2; // 3.2% benchmark médio estimado em e-commerce gamer
  const estimatedConversions = Math.round(totalClicks * (estimatedConversionRate / 100));
  const avgTicketBrl = 380; // Ticket médio de referência em compras gamer (BRL)
  const estimatedGmvBrl = estimatedConversions * avgTicketBrl;
  const estimatedCommissionBrl = Math.round(estimatedGmvBrl * 0.075); // 7.5% de comissão média parceira

  const categoryBreakdown = Object.entries(categoryMap).map(([category, info]) => ({
    category,
    count: info.count,
    clicks: info.clicks,
    percentage: totalClicks > 0 ? Number(((info.clicks / totalClicks) * 100).toFixed(1)) : 0,
  }));

  // 3. CAC de Conteúdo (Referência Google Gemini Flash vs Redator Humano Tradicional)
  const costPerArticleUsd = 0.00028; // ~2.500 tokens input + output
  const costPerArticleBrl = 0.0015; // R$ 0,0015
  const traditionalCostBrl = 45.0; // R$ 45,00 por matéria gamer freelancer
  const savingsPerArticleBrl = traditionalCostBrl - costPerArticleBrl;
  const totalSavingsBrl = Math.round(totalPublished * savingsPerArticleBrl);
  const hoursSavedTotal = Math.round(totalPublished * 1.5); // 1.5h por artigo manual

  // 4. Audiência e Comunidades (zeros reais quando banco está conectado e vazio)
  let activeSubscribers = 0;
  let totalSubscribers = 0;
  let discordDealsCount = 0;

  if (!supabaseOverride) {
    try {
      const newsAdmin = await getNewsletterKPIsAdmin();
      activeSubscribers = newsAdmin.activeSubscribers;
      totalSubscribers = newsAdmin.totalSubscribers;
    } catch {}

    try {
      const discAdmin = await getDiscordKPIsAdmin();
      discordDealsCount = discAdmin.totalFreeGamesPosted;
    } catch {}
  }

  // 5. Pacotes Comerciais para Patrocinadores (Página 5 do Plano de Negócios)
  const sponsorshipPackages: SponsorshipPackageSlot[] = [
    {
      id: "slot-peripherals-hero",
      title: "Hero Takeover & Injeção de Periféricos",
      targetAudience: "Periféricos",
      format: "Banners no topo + injeção contextual de produtos nos artigos de hardware",
      deliverables: [
        "Banner Hero 970x250 na Homepage e no topo de matérias",
        "Cards 'Setup Recomendado' com link direto do fabricante",
        "Badge oficial 'Equipamento Oficial Made By AI Games'",
        "Relatório semanal de cliques e conversões",
      ],
      estimatedMonthlyImpressions: "85.000 - 120.000 views",
      recommendedMonthlyBrl: "R$ 3.500 / mês",
      status: "available",
    },
    {
      id: "slot-indie-launch",
      title: "Pacote de Lançamento Indie Studio",
      targetAudience: "Estúdios Indie",
      format: "Central de Jogo dedicada + Matéria de Destaque IA + Post nas Redes",
      deliverables: [
        "Central Gamer Permanente (/jogos/seu-jogo) com links da Steam/Switch",
        "Matéria editorial profunda com selo 'Destaque Indie da Semana'",
        "Disparo prioritário na Newsletter semanal (mais de 300 assinantes)",
        "Postagem automatizada no X/Twitter e canal de avisos do Discord",
      ],
      estimatedMonthlyImpressions: "25.000 - 45.000 gamers engajados",
      recommendedMonthlyBrl: "R$ 1.800 / lançamento",
      status: "available",
    },
    {
      id: "slot-gaming-server",
      title: "Patrocínio de Servidores & Comunidade",
      targetAudience: "Servidores & Host",
      format: "Bot no Discord + Banner na Sidebar de Notícias de PC / Multiplayer",
      deliverables: [
        "Canal exclusivo no Discord e avisos de status do servidor",
        "Banner lateral fixo 300x600 em todas as matérias de PC Gaming",
        "Link 'Jogue Agora' embedado nos hubs de jogos multiplayer",
        "Métricas de cliques em tempo real no dashboard",
      ],
      estimatedMonthlyImpressions: "40.000 - 70.000 views de jogadores de PC",
      recommendedMonthlyBrl: "R$ 2.200 / mês",
      status: "available",
    },
  ];

  const summary: B2BMetricsSummary = {
    dataSource,
    serviceRoleMissing: dataSource === "live" && !supabaseOverride && !hasSupabaseAdminConfig(),
    generatedAt: new Date(now).toISOString(),
    cachedUntil: new Date(now + METRICS_SUMMARY_TTL_SECONDS * 1000).toISOString(),
    posts: {
      totalPublished,
      last24h: last24hCount,
      last7d: last7dCount,
      totalViews,
      avgViewsPerPost: totalPublished > 0 ? Math.round(totalViews / totalPublished) : 0,
      platformDistribution,
    },
    affiliates: {
      totalClicks,
      clicksLast24h,
      clicksLast7d,
      estimatedConversionRate,
      estimatedConversions,
      avgTicketBrl,
      estimatedGmvBrl,
      estimatedCommissionBrl,
      categoryBreakdown,
    },
    cac: {
      costPerArticleUsd,
      costPerArticleBrl,
      traditionalCostBrl,
      savingsPerArticleBrl,
      totalSavingsBrl,
      hoursSavedTotal,
      operationalMarginPercent: 99.9,
      generationTimeSeconds: 8,
    },
    audience: {
      newsletterSubscribersActive: activeSubscribers,
      newsletterTotalSubscribers: totalSubscribers,
      newsletterOpenRatePercent: parseOptionalEnvNumber("B2B_NEWSLETTER_OPEN_RATE"),
      newsletterClickRatePercent: parseOptionalEnvNumber("B2B_NEWSLETTER_CLICK_RATE"),
      discordMembers: parseOptionalEnvNumber("B2B_DISCORD_MEMBERS"),
      discordDealsPosted: discordDealsCount,
      twitterFollowersEstimated: parseOptionalEnvNumber("B2B_TWITTER_FOLLOWERS"),
      monthlyProjectedPageviews: totalViews > 0 ? Math.round(totalViews * 3) : 0,
      avgTimeOnPageSeconds: parseOptionalEnvNumber("B2B_AVG_TIME_ON_PAGE_SECONDS"),
    },
    sponsorshipPackages,
  };

  return summary;
}

/**
 * Interface sanitizada para exibição em componentes públicos (ex: footer, home).
 * Omitindo estritamente quaisquer dados financeiros, comerciais, CAC ou audiência privada.
 */
export interface PublicMetricsSummary {
  postsCount: number;
  platforms: {
    platform: string;
    count: number;
    percentage: number;
  }[];
}

/**
 * Retorna exclusivamente métricas sanitizadas e inofensivas para consumo público.
 * Reutiliza o cache em memória consolidado sem permitir bypass de cache forçado.
 */
export async function getPublicMetricsSummary(): Promise<PublicMetricsSummary> {
  const summary = await getB2BMetricsSummary(false);
  return {
    postsCount: summary.posts.totalPublished,
    platforms: summary.posts.platformDistribution.map((p) => ({
      platform: p.platform,
      count: p.count,
      percentage: p.percentage,
    })),
  };
}
