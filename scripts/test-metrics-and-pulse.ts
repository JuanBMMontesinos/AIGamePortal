import fs from "fs";
import path from "path";
import type { Post } from "@/types/database";

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "B2B_NEWSLETTER_OPEN_RATE",
  "B2B_NEWSLETTER_CLICK_RATE",
  "B2B_DISCORD_MEMBERS",
  "B2B_TWITTER_FOLLOWERS",
  "B2B_AVG_TIME_ON_PAGE_SECONDS",
] as const;

async function runTests() {
  console.log("====================================================================");
  console.log("🧪 [Test Metrics & Pulse] Suíte Isolada (Item 10 - RPCs & Transparência)");
  console.log("====================================================================");

  const originalEnv: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }

  const { getAffiliateClickStatsAdmin } = await import("@/lib/data/affiliates");
  const { getB2BMetricsSummary, resetMetricsSummaryCache } = await import(
    "@/lib/data/metrics-summary"
  );
  const {
    classifyCommunitySentiment,
    extractCommunityPulseItems,
  } = await import("@/lib/utils/community-pulse");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, label: string, detail?: unknown) {
    if (condition) {
      console.log(`  ✅ [PASS] ${label}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${label}`, detail ?? "");
      failed++;
    }
  }

  try {
    // ------------------------------------------------------------------------
    // 1. Afiliados: Agregação via RPC SQL e Fallback Paginado > 1.000 linhas
    // ------------------------------------------------------------------------
    console.log("\n[1] Validando getAffiliateClickStatsAdmin (RPC SQL + fallback paginado):");

    const mockRpcClicksClient = {
      rpc: async (fnName: string) => {
        if (fnName === "get_affiliate_clicks_summary") {
          return {
            data: {
              total_clicks: 1420,
              clicks_last_24h: 17,
              clicks_last_7d: 189,
              by_product: [
                { product_id: "prod-a", clicks_count: 900 },
                { product_id: "prod-b", clicks_count: 520 },
              ],
            },
            error: null,
          };
        }
        return { data: null, error: { message: "unknown" } };
      },
    };

    const rpcStats = await getAffiliateClickStatsAdmin(mockRpcClicksClient);
    assert(
      rpcStats.source === "rpc" &&
        rpcStats.totalClicks === 1420 &&
        rpcStats.clicksLast24h === 17 &&
        rpcStats.clicksLast7d === 189 &&
        rpcStats.byProduct["prod-a"] === 900 &&
        rpcStats.byProduct["prod-b"] === 520,
      "1.1 RPC get_affiliate_clicks_summary retorna totais reais 24h/7d e breakdown sem truncamento"
    );

    // Fallback paginado com 1250 registros (> 1000 linhas) sem multiplicador 0.4
    const fakeClickRows = Array.from({ length: 1250 }, (_, i) => ({
      product_id: i < 800 ? "prod-x" : "prod-y",
    }));

    const mockPaginatedClicksClient = {
      rpc: async () => ({ data: null, error: { message: "function does not exist" } }),
      from: (_table: string) => ({
        select: (cols: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.head) {
            return {
              // total_clicks
              then: (resolve: (val: any) => void) => resolve({ count: 1250, error: null }),
              gte: (_col: string, iso: string) => {
                // Identifica se é 24h vs 7d comparando distância para now
                const hoursAgo = (Date.now() - Date.parse(iso)) / (1000 * 60 * 60);
                return Promise.resolve({
                  count: hoursAgo < 30 ? 9 : 64,
                  error: null,
                });
              },
            };
          }
          if (cols === "product_id") {
            return {
              order: () => ({
                range: async (from: number, to: number) => ({
                  data: fakeClickRows.slice(from, to + 1),
                  error: null,
                }),
              }),
            };
          }
          return { data: [], error: null };
        },
      }),
    };

    const paginatedStats = await getAffiliateClickStatsAdmin(mockPaginatedClicksClient);
    assert(
      paginatedStats.source === "paginated" &&
        paginatedStats.totalClicks === 1250 &&
        paginatedStats.clicksLast24h === 9 &&
        paginatedStats.clicksLast7d === 64 &&
        paginatedStats.byProduct["prod-x"] === 800 &&
        paginatedStats.byProduct["prod-y"] === 450,
      "1.2 Fallback paginado conta > 1.000 cliques reais (1.250) com filtro por clicked_at (sem * 0.4)"
    );

    // ------------------------------------------------------------------------
    // 2. B2B Metrics Summary: Banco Vazio Real (Zero Dados Fictícios) & RPC > 500 posts
    // ------------------------------------------------------------------------
    console.log("\n[2] Validando getB2BMetricsSummary (zeros reais, >500 posts via RPC, B2B_* opcionais):");

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-project.supabase.co";
    resetMetricsSummaryCache();

    const mockEmptyLiveClient = {
      rpc: async (fnName: string) => {
        if (fnName === "get_posts_metrics_summary") {
          return {
            data: {
              total_published: 0,
              last_24h: 0,
              last_7d: 0,
              total_views: 0,
              categories: [],
            },
            error: null,
          };
        }
        if (fnName === "get_affiliate_clicks_summary") {
          return {
            data: {
              total_clicks: 0,
              clicks_last_24h: 0,
              clicks_last_7d: 0,
              by_product: [],
            },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from: () => ({
        select: async () => ({ data: [], error: null }),
      }),
    };

    const emptyLiveSummary = await getB2BMetricsSummary(true, mockEmptyLiveClient);
    assert(
      emptyLiveSummary.dataSource === "live" &&
        emptyLiveSummary.posts.totalPublished === 0 &&
        emptyLiveSummary.posts.last24h === 0 &&
        emptyLiveSummary.posts.last7d === 0 &&
        emptyLiveSummary.posts.totalViews === 0 &&
        emptyLiveSummary.posts.avgViewsPerPost === 0 &&
        emptyLiveSummary.affiliates.totalClicks === 0 &&
        emptyLiveSummary.affiliates.clicksLast24h === 0 &&
        emptyLiveSummary.affiliates.clicksLast7d === 0 &&
        emptyLiveSummary.audience.newsletterSubscribersActive === 0 &&
        emptyLiveSummary.audience.discordDealsPosted === 0 &&
        emptyLiveSummary.audience.monthlyProjectedPageviews === 0,
      "2.1 Banco real vazio retorna zeros exatos sem injetar 150/384/348/120000/285"
    );

    assert(
      emptyLiveSummary.audience.newsletterOpenRatePercent === null &&
        emptyLiveSummary.audience.newsletterClickRatePercent === null &&
        emptyLiveSummary.audience.discordMembers === null &&
        emptyLiveSummary.audience.twitterFollowersEstimated === null &&
        emptyLiveSummary.audience.avgTimeOnPageSeconds === null,
      "2.2 Métricas externas sem telemetria retornam null por padrão (sem números inventados)"
    );

    // 2.3 RPC > 500 posts (1.200 posts) + variáveis B2B_* opcionais
    process.env.B2B_NEWSLETTER_OPEN_RATE = "41.5";
    process.env.B2B_NEWSLETTER_CLICK_RATE = "11.2";
    process.env.B2B_DISCORD_MEMBERS = "420";
    process.env.B2B_TWITTER_FOLLOWERS = "910";
    process.env.B2B_AVG_TIME_ON_PAGE_SECONDS = "165";

    const mockScaleRpcClient = {
      rpc: async (fnName: string) => {
        if (fnName === "get_posts_metrics_summary") {
          return {
            data: {
              total_published: 1200,
              last_24h: 18,
              last_7d: 94,
              total_views: 45000,
              categories: [
                { category_name: "PlayStation", category_slug: "playstation", post_count: 500 },
                { category_name: "PC Gaming", category_slug: "pc-gaming", post_count: 400 },
                { category_name: "Nintendo", category_slug: "nintendo", post_count: 300 },
              ],
            },
            error: null,
          };
        }
        if (fnName === "get_affiliate_clicks_summary") {
          return {
            data: {
              total_clicks: 620,
              clicks_last_24h: 14,
              clicks_last_7d: 88,
              by_product: [{ product_id: "p1", clicks_count: 620 }],
            },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from: () => ({
        select: async () => ({
          data: [{ id: "p1", category: "Console" }],
          error: null,
        }),
      }),
    };

    const scaleSummary = await getB2BMetricsSummary(true, mockScaleRpcClient);
    assert(
      scaleSummary.posts.totalPublished === 1200 &&
        scaleSummary.posts.totalViews === 45000 &&
        scaleSummary.posts.avgViewsPerPost === 38 &&
        scaleSummary.affiliates.totalClicks === 620 &&
        scaleSummary.affiliates.clicksLast7d === 88 &&
        scaleSummary.audience.newsletterOpenRatePercent === 41.5 &&
        scaleSummary.audience.newsletterClickRatePercent === 11.2 &&
        scaleSummary.audience.discordMembers === 420 &&
        scaleSummary.audience.twitterFollowersEstimated === 910 &&
        scaleSummary.audience.avgTimeOnPageSeconds === 165 &&
        scaleSummary.audience.monthlyProjectedPageviews === 135000,
      "2.3 RPC agrega 1.200 posts (>500) corretamente e aceita métricas externas opcionais via B2B_*"
    );

    // ------------------------------------------------------------------------
    // 3. Pulso da Comunidade Qualitativo (Zero porcentagens e zero DEFAULT_PULSE)
    // ------------------------------------------------------------------------
    console.log("\n[3] Validando community-pulse.ts (qualitativo e sem DEFAULT_PULSE):");

    const toneCritical = classifyCommunitySentiment("Fortes críticas e reclamações após adiamento.");
    const toneMixed = classifyCommunitySentiment("Debate intenso com opiniões divididas entre fãs.");
    const toneHype = classifyCommunitySentiment("Hype explosivo com o novo trailer de lançamento.");
    const tonePositive = classifyCommunitySentiment("Jogadores elogiaram o desempenho no PC.");
    const toneNeutral = classifyCommunitySentiment("Tópico ativo nos fóruns desde a manhã.");

    assert(
      toneCritical.tone === "critical" &&
        toneMixed.tone === "mixed" &&
        toneHype.tone === "hype" &&
        tonePositive.tone === "positive" &&
        toneNeutral.tone === "discussion" &&
        !/\d+%/.test(toneCritical.badgeLabel) &&
        !/\d+%/.test(toneHype.badgeLabel) &&
        !/\d+%/.test(tonePositive.badgeLabel),
      "3.1 Classificação cobre crítico/dividido/hype/positivo/neutro sem porcentagens fabricadas"
    );

    const noSentimentPosts: Post[] = [
      {
        id: "1",
        title: "Matéria sem sentimento",
        slug: "materia-sem-sentimento",
        excerpt: "",
        content: "",
        cover_image_url: null,
        cover_image_alt: null,
        source_original_url: "https://example.com",
        source_original_title: "Orig",
        source_id: "s1",
        category_id: "c1",
        tldr: [],
        community_sentiment: null,
        game_metadata: { game_name: "Jogo X", developer: "", publisher: "", release_date: "", platforms: [], genre: "" },
        views_count: 10,
        status: "published",
        is_rumor: false,
        reliability_score: 100,
        rumor_warning: null,
        published_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    const emptyPulse = extractCommunityPulseItems(noSentimentPosts);
    assert(
      emptyPulse.length === 0,
      "3.2 Sem community_sentiment retorna lista vazia (sem DEFAULT_PULSE hardcoded com links mock)"
    );

    const samplePostWithSentiment: Post = {
      ...noSentimentPosts[0],
      id: "2",
      title: "Studio X anuncia demissões",
      slug: "studio-x-demissoes",
      community_sentiment: "Jogadores demonstraram preocupação e críticas pela decisão da empresa.",
      game_metadata: { game_name: "Studio X", developer: "", publisher: "", release_date: "", platforms: [], genre: "" },
    };
    const extracted = extractCommunityPulseItems([samplePostWithSentiment]);
    assert(
      extracted.length === 1 &&
        extracted[0].tone === "critical" &&
        extracted[0].slug === "studio-x-demissoes" &&
        extracted[0].summary.includes("preocupação"),
      "3.3 extractCommunityPulseItems extrai resumo real e badge crítica fiel à notícia"
    );

    // ------------------------------------------------------------------------
    // 4. Auditoria Estática (Migration RPCs, AdminView e Sidebar)
    // ------------------------------------------------------------------------
    console.log("\n[4] Auditando Migration RPCs, admin-view.tsx e sidebar.tsx:");

    const migrationSql = fs.readFileSync(
      path.resolve("supabase/migrations/20261213000004_metrics_aggregation_rpcs.sql"),
      "utf8"
    );
    assert(
      migrationSql.includes("CREATE OR REPLACE FUNCTION public.get_posts_metrics_summary()") &&
        migrationSql.includes("CREATE OR REPLACE FUNCTION public.get_affiliate_clicks_summary()") &&
        migrationSql.includes("SECURITY DEFINER") &&
        migrationSql.includes("SET search_path = public") &&
        migrationSql.includes("REVOKE ALL ON FUNCTION public.get_posts_metrics_summary() FROM PUBLIC, anon, authenticated") &&
        migrationSql.includes("GRANT EXECUTE ON FUNCTION public.get_affiliate_clicks_summary() TO service_role"),
      "4.1 Migration 20261213000004 define RPCs com SECURITY DEFINER e execução restrita a service_role"
    );

    const adminViewSrc = fs.readFileSync(
      path.resolve("app/admin/metricas/admin-view.tsx"),
      "utf8"
    );
    assert(
      !adminViewSrc.includes("aigameportal.com") &&
        !adminViewSrc.includes("madebyai.work") &&
        adminViewSrc.includes("Auditado") &&
        adminViewSrc.includes("Estimativa") &&
        adminViewSrc.includes("Não integrado"),
      "4.2 admin-view.tsx remove domínio legado e diferencia Auditado vs Estimativa/Não integrado"
    );

    const sidebarSrc = fs.readFileSync(path.resolve("components/sidebar.tsx"), "utf8");
    assert(
      !sidebarSrc.includes("DEFAULT_PULSE") &&
        !sidebarSrc.includes("96%") &&
        !sidebarSrc.includes("93%") &&
        sidebarSrc.includes("extractCommunityPulseItems"),
      "4.3 sidebar.tsx remove DEFAULT_PULSE/porcentagens fixas e usa extractCommunityPulseItems"
    );
  } finally {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] !== undefined) {
        process.env[key] = originalEnv[key];
      } else {
        delete process.env[key];
      }
    }
    resetMetricsSummaryCache();
  }

  console.log("\n====================================================================");
  console.log(`📊 RESULTADO: ${passed} PASSOU | ${failed} FALHOU`);
  console.log("====================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("💥 Erro inesperado nos testes de métricas e pulso:", err);
  process.exit(1);
});
