import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

const SUPABASE_ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

async function runTests() {
  console.log("====================================================================");
  console.log("🧪 [Test Affiliate Tracking] Suíte Isolada (Item 7 - Cliques & RLS)");
  console.log("====================================================================");

  const originalEnv: Record<string, string | undefined> = {};
  for (const key of SUPABASE_ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
  const origSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://madebyaigames.work";

  const {
    scheduleAfterResponse,
    isPrefetchRequest,
    isBotUserAgent,
    shouldSkipAnalyticsTracking,
  } = await import("@/lib/utils/after-response");
  const { recordAffiliateClick, isValidUuid, MOCK_AFFILIATE_PRODUCTS } = await import(
    "@/lib/data/affiliates"
  );
  const { buildWeeklyNewsletterTemplate } = await import("@/lib/services/newsletter-email");
  const { MOCK_POSTS } = await import("@/lib/data/mock-news");
  const { GET: outIdHandler } = await import("@/app/api/out/[id]/route");
  const { GET: outSearchHandler } = await import("@/app/api/out/search/route");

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
    // 1. scheduleAfterResponse & Detecção Anti-Prefetch / Bot
    // ------------------------------------------------------------------------
    console.log("\n[1] Validando scheduleAfterResponse, anti-prefetch e filtro de bots:");

    let executedOutsideRequestScope = false as boolean;
    await scheduleAfterResponse(async () => {
      executedOutsideRequestScope = true;
    });
    assert(
      executedOutsideRequestScope === true,
      "1.1 scheduleAfterResponse executa a tarefa em fallback fora do escopo HTTP (E468)"
    );

    let capturedOnError: unknown = null;
    await scheduleAfterResponse(
      async () => {
        throw new Error("erro_simulado_after");
      },
      (err) => {
        capturedOnError = err;
      }
    );
    assert(
      capturedOnError instanceof Error && capturedOnError.message === "erro_simulado_after",
      "1.2 scheduleAfterResponse captura erro na callback onError sem propagar exceção"
    );

    const prefetchReqNext = new NextRequest("https://madebyaigames.work/api/out/123", {
      headers: { "next-router-prefetch": "1", "user-agent": "Mozilla/5.0 Chrome/130.0" },
    });
    const prefetchReqSec = new NextRequest("https://madebyaigames.work/api/out/123", {
      headers: { "sec-purpose": "prefetch", "user-agent": "Mozilla/5.0 Chrome/130.0" },
    });
    const prefetchReqMw = new NextRequest("https://madebyaigames.work/api/out/123", {
      headers: { "x-middleware-prefetch": "1" },
    });
    const botReq = new NextRequest("https://madebyaigames.work/api/out/123", {
      headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
    });
    const humanReq = new NextRequest("https://madebyaigames.work/api/out/123", {
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0" },
    });
    const emptyUaReq = new NextRequest("https://madebyaigames.work/api/out/123");

    assert(
      isPrefetchRequest(prefetchReqNext) === true &&
        isPrefetchRequest(prefetchReqSec) === true &&
        isPrefetchRequest(prefetchReqMw) === true &&
        shouldSkipAnalyticsTracking(prefetchReqNext) === true,
      "1.3 Detecta cabeçalhos next-router-prefetch, sec-purpose=prefetch e x-middleware-prefetch"
    );
    assert(
      isBotUserAgent(botReq.headers.get("user-agent")) === true &&
        shouldSkipAnalyticsTracking(botReq) === true &&
        isBotUserAgent("curl/8.5.0") === true,
      "1.4 Detecta bots e ferramentas CLI conhecidas (Googlebot, curl)"
    );
    assert(
      shouldSkipAnalyticsTracking(humanReq) === false &&
        shouldSkipAnalyticsTracking(emptyUaReq) === false,
      "1.5 Permite tracking normalmente para navegadores humanos e requisições sem User-Agent"
    );

    // ------------------------------------------------------------------------
    // 2. recordAffiliateClick — Fail-Closed, Validação UUID, ASIN e Retry 23503
    // ------------------------------------------------------------------------
    console.log("\n[2] Validando recordAffiliateClick (fail-closed, UUID, ASIN e retry FK 23503):");

    // 2.1 Sem URL Supabase configurada -> modo offline retorna mock-click-*
    const offlineClick = await recordAffiliateClick({ productId: "aff-prod-test" });
    assert(
      offlineClick.success === true && Boolean(offlineClick.id?.startsWith("mock-click-")),
      "2.1 Ambiente offline sem Supabase URL retorna mock-click controlado"
    );

    // 2.2 Com Supabase URL + ANON_KEY apenas (sem SERVICE_ROLE_KEY) -> fail-closed
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_key_only_test";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const noServiceRoleClick = await recordAffiliateClick({
      productId: "11111111-1111-4111-8111-111111111111",
    });
    assert(
      noServiceRoleClick.success === false,
      "2.2 Fail-closed: recusa gravar clique quando há URL do Supabase sem SUPABASE_SERVICE_ROLE_KEY (sem fallback anon)"
    );
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    // 2.3 Mock DB: validação de UUID em postId + retry automático em erro 23503
    const validProductUuid = "11111111-1111-4111-8111-111111111111";
    const missingPostUuid = "22222222-2222-4222-8222-222222222222";
    const insertedPayloads: Array<Record<string, any>> = [];
    let insertAttempt = 0;

    const mockSupabaseRetry = {
      from: (_table: string) => ({
        insert: (row: Record<string, any>) => {
          insertedPayloads.push(row);
          insertAttempt++;
          return {
            select: () => ({
              single: async () => {
                if (insertAttempt === 1 && row.post_id === missingPostUuid) {
                  return {
                    data: null,
                    error: {
                      code: "23503",
                      message: 'insert or update on table "affiliate_clicks" violates foreign key constraint "affiliate_clicks_post_id_fkey"',
                    },
                  };
                }
                return { data: { id: "click-uuid-retry-ok" }, error: null };
              },
            }),
          };
        },
      }),
    };

    const retryResult = await recordAffiliateClick(
      {
        productId: validProductUuid,
        postId: missingPostUuid,
        referrer: "https://madebyaigames.work/noticias/teste",
        userAgent: "Mozilla/5.0",
      },
      mockSupabaseRetry
    );
    assert(
      retryResult.success === true &&
        retryResult.id === "click-uuid-retry-ok" &&
        insertedPayloads.length === 2 &&
        insertedPayloads[0].post_id === missingPostUuid &&
        insertedPayloads[1].post_id === null,
      "2.3 Faz retry automático com post_id=null quando INSERT falha por FK 23503"
    );

    // 2.4 postId não-UUID ("mock-1") é higienizado para null antes do INSERT
    insertedPayloads.length = 0;
    insertAttempt = 0;
    const sanitizedPostIdResult = await recordAffiliateClick(
      {
        productId: validProductUuid,
        postId: "mock-1-nao-uuid",
      },
      mockSupabaseRetry
    );
    assert(
      sanitizedPostIdResult.success === true &&
        insertedPayloads.length === 1 &&
        insertedPayloads[0].post_id === null &&
        isValidUuid("mock-1-nao-uuid") === false,
      "2.4 Converte postId não-UUID ('mock-1-nao-uuid') em null evitando erro 22P02"
    );

    // 2.5 productId arbitrário não-UUID é rejeitado sem chamar insert()
    insertedPayloads.length = 0;
    const badProductResult = await recordAffiliateClick(
      { productId: "not-a-valid-uuid" },
      mockSupabaseRetry
    );
    assert(
      badProductResult.success === false && insertedPayloads.length === 0,
      "2.5 Rejeita productId não-UUID antes de consultar/inserir no banco"
    );

    // 2.6 Resolução de ID mock `aff-*` via ASIN no Supabase antes do fallback genérico
    const mockTargetUuid = "33333333-3333-4333-8333-333333333333";
    let ilikePatternUsed = "";
    let asinInsertedProductId = "";
    const firstMockCurated = MOCK_AFFILIATE_PRODUCTS[0];
    const mockSupabaseAsin = {
      from: (table: string) => {
        if (table === "affiliate_products") {
          return {
            select: () => ({
              eq: () => ({
                ilike: (_col: string, pattern: string) => {
                  ilikePatternUsed = pattern;
                  return {
                    limit: () => ({
                      maybeSingle: async () => ({ data: { id: mockTargetUuid }, error: null }),
                    }),
                  };
                },
                limit: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
          };
        }
        return {
          insert: (row: Record<string, any>) => {
            asinInsertedProductId = row.product_id;
            return {
              select: () => ({
                single: async () => ({ data: { id: "click-asin-ok" }, error: null }),
              }),
            };
          },
        };
      },
    };
    const asinResult = await recordAffiliateClick(
      { productId: firstMockCurated.id },
      mockSupabaseAsin
    );
    assert(
      asinResult.success === true &&
        ilikePatternUsed.includes("/dp/") &&
        asinInsertedProductId === mockTargetUuid,
      "2.6 Resolve ID mock 'aff-*' buscando produto ativo equivalente pelo ASIN no banco"
    );

    // ------------------------------------------------------------------------
    // 3. Endpoints GET /api/out/[id] e GET /api/out/search
    // ------------------------------------------------------------------------
    console.log("\n[3] Validando handlers /api/out/[id] e /api/out/search:");

    const fallbackRes = await outIdHandler(
      new NextRequest("https://madebyaigames.work/api/out/produto-inexistente", {
        headers: { "cf-connecting-ip": "198.51.100.201" },
      }),
      { params: Promise.resolve({ id: "produto-inexistente" }) }
    );
    assert(
      fallbackRes.status === 307 &&
        fallbackRes.headers.get("location") === "https://madebyaigames.work/",
      "3.1 /api/out/[id] usa getSiteUrl() (madebyaigames.work) no fallback de produto inexistente"
    );

    const curatedId = MOCK_AFFILIATE_PRODUCTS[0].id;
    const validOutRes = await outIdHandler(
      new NextRequest(`https://madebyaigames.work/api/out/${curatedId}?postId=123`, {
        headers: {
          "cf-connecting-ip": "198.51.100.202",
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        },
      }),
      { params: Promise.resolve({ id: curatedId }) }
    );
    assert(
      validOutRes.status === 307 &&
        (validOutRes.headers.get("location") || "").includes("amazon.com.br/dp/") &&
        validOutRes.headers.get("cache-control")?.includes("no-store") === true,
      "3.2 /api/out/[id] redireciona com 307 + Cache-Control no-store para URL da loja"
    );

    const searchPrefetchRes = await outSearchHandler(
      new NextRequest("https://madebyaigames.work/api/out/search?q=ps5", {
        headers: {
          "cf-connecting-ip": "198.51.100.203",
          "next-router-prefetch": "1",
        },
      })
    );
    assert(
      searchPrefetchRes.status === 307 &&
        (searchPrefetchRes.headers.get("location") || "").includes("amazon.com.br/s?"),
      "3.3 /api/out/search continua redirecionando com 307 mesmo em requisições prefetch"
    );

    // ------------------------------------------------------------------------
    // 4. Auditoria de Links (AdBanner, Hub de Jogo, Newsletter e Migration RLS)
    // ------------------------------------------------------------------------
    console.log("\n[4] Auditando AdBanner, /jogos/[slug], Newsletter e Migration RLS:");

    const adBannerSrc = fs.readFileSync(path.resolve("components/AdBanner.tsx"), "utf8");
    assert(
      !adBannerSrc.includes("<Link\n          href={outUrl}") &&
        !adBannerSrc.includes("<Link href={outUrl}") &&
        adBannerSrc.includes("href={outUrl}") &&
        adBannerSrc.includes("postId?: string | null"),
      "4.1 AdBanner.tsx usa <a> nativo (zero prefetch em /api/out) e aceita prop postId"
    );

    const newsPageSrc = fs.readFileSync(path.resolve("app/(editorial)/noticias/[slug]/page.tsx"), "utf8");
    const adBannerWithPostIdCount = (newsPageSrc.match(/<AdBanner[\s\S]*?postId=\{post\.id\}/g) || []).length;
    assert(
      adBannerWithPostIdCount === 3,
      "4.2 app/(editorial)/noticias/[slug]/page.tsx repassa postId={post.id} para todos os 3 <AdBanner>"
    );

    const hubPageSrc = fs.readFileSync(path.resolve("app/(editorial)/jogos/[slug]/page.tsx"), "utf8");
    assert(
      hubPageSrc.includes("href={`/api/out/${encodeURIComponent(product.id)}?ref=${encodeURIComponent(`/jogos/${hub.slug}`)}`}") &&
        !hubPageSrc.includes("href={product.affiliate_url}"),
      "4.3 app/(editorial)/jogos/[slug]/page.tsx usa /api/out/<id>?ref=/jogos/<slug> em 'Onde Comprar'"
    );

    const dealSample = MOCK_AFFILIATE_PRODUCTS[0];
    const tpl = buildWeeklyNewsletterTemplate({
      featuredPost: MOCK_POSTS[0],
      secondaryPosts: MOCK_POSTS.slice(1, 5),
      deals: [dealSample],
      subscriberEmail: "leitor@gmail.com",
      siteUrl: "https://madebyaigames.work",
      unsubscribeToken: "token_exemplo_64chars",
    });
    const expectedNewsletterOutUrl = `https://madebyaigames.work/api/out/${encodeURIComponent(dealSample.id)}?ref=newsletter`;
    assert(
      tpl.html.includes(expectedNewsletterOutUrl) &&
        tpl.text.includes(expectedNewsletterOutUrl) &&
        !tpl.html.includes(dealSample.affiliate_url) &&
        !tpl.text.includes(dealSample.affiliate_url),
      "4.4 Newsletter (HTML e Plain Text) roteia ofertas via /api/out/<id>?ref=newsletter"
    );

    const outIdRouteSrc = fs.readFileSync(path.resolve("app/api/out/[id]/route.ts"), "utf8");
    const outSearchRouteSrc = fs.readFileSync(path.resolve("app/api/out/search/route.ts"), "utf8");
    assert(
      outIdRouteSrc.includes("scheduleAfterResponse") &&
        outIdRouteSrc.includes("shouldSkipAnalyticsTracking") &&
        !outIdRouteSrc.includes("aigameportal.com") &&
        outSearchRouteSrc.includes("scheduleAfterResponse") &&
        outSearchRouteSrc.includes("shouldSkipAnalyticsTracking"),
      "4.5 /api/out/[id] e /api/out/search usam scheduleAfterResponse (after()) e anti-prefetch/bot"
    );

    const rlsMigrationPath = path.resolve(
      "supabase/migrations/20261213000002_harden_affiliate_clicks_rls.sql"
    );
    const rlsMigrationSql = fs.readFileSync(rlsMigrationPath, "utf8").replace(/\r\n/g, "\n");
    assert(
      rlsMigrationSql.includes('DROP POLICY IF EXISTS "Permitir registro de clique anônimo e autenticado" ON public.affiliate_clicks;') &&
        rlsMigrationSql.includes("REVOKE ALL ON TABLE public.affiliate_clicks FROM PUBLIC, anon, authenticated;") &&
        rlsMigrationSql.includes("GRANT ALL ON TABLE public.affiliate_clicks TO service_role;") &&
        rlsMigrationSql.includes("FOR INSERT\n    TO service_role") &&
        rlsMigrationSql.includes("FOR SELECT\n    TO service_role"),
      "4.6 Migration 20261213000002 revoga anon/authenticated e restringe INSERT/SELECT em affiliate_clicks a service_role"
    );
  } finally {
    for (const key of SUPABASE_ENV_KEYS) {
      if (originalEnv[key] !== undefined) {
        process.env[key] = originalEnv[key];
      } else {
        delete process.env[key];
      }
    }
    if (origSiteUrl !== undefined) {
      process.env.NEXT_PUBLIC_SITE_URL = origSiteUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    }
  }

  console.log("\n====================================================================");
  console.log(`📊 RESULTADO: ${passed} PASSOU | ${failed} FALHOU`);
  console.log("====================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("💥 Erro inesperado na suíte de tracking de afiliados:", err);
  process.exit(1);
});
