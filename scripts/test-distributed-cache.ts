import { NextRequest } from "next/server";

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "UPSTASH_REDIS_REST_KV_REST_API_URL",
  "UPSTASH_REDIS_REST_KV_REST_API_TOKEN",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
] as const;

interface MockRedisServer {
  kv: Map<string, string>;
  zsets: Map<string, Map<string, number>>;
  calls: Array<{ url: string; commands: Array<Array<string | number>> }>;
  forceHttpErrorStatus: number | null;
}

function createInMemoryUpstashFetch(server: MockRedisServer): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = String(input);
    const bodyText = init?.body ? String(init.body) : "[]";
    const commands = JSON.parse(bodyText) as Array<Array<string | number>>;
    server.calls.push({ url: urlStr, commands });

    if (server.forceHttpErrorStatus !== null) {
      return new Response("Mock Upstash Error", { status: server.forceHttpErrorStatus });
    }

    const results: Array<{ result: unknown }> = [];
    for (const cmd of commands) {
      const op = String(cmd[0]).toUpperCase();
      const key = String(cmd[1] ?? "");

      if (op === "GET") {
        results.push({ result: server.kv.has(key) ? server.kv.get(key)! : null });
      } else if (op === "SET") {
        const val = String(cmd[2] ?? "");
        const hasNx = cmd.slice(3).some((arg) => String(arg).toUpperCase() === "NX");
        if (hasNx && server.kv.has(key)) {
          results.push({ result: null });
        } else {
          server.kv.set(key, val);
          results.push({ result: "OK" });
        }
      } else if (op === "DEL") {
        const deleted = server.kv.delete(key) ? 1 : 0;
        server.zsets.delete(key);
        results.push({ result: deleted });
      } else if (op === "INCR") {
        const current = Number(server.kv.get(key) || "0");
        const next = current + 1;
        server.kv.set(key, String(next));
        results.push({ result: next });
      } else if (op === "EXPIRE") {
        results.push({ result: 1 });
      } else if (op === "ZREMRANGEBYSCORE") {
        const min = Number(cmd[2]);
        const max = Number(cmd[3]);
        const zset = server.zsets.get(key);
        let removed = 0;
        if (zset) {
          for (const [member, score] of zset.entries()) {
            if (score >= min && score <= max) {
              zset.delete(member);
              removed++;
            }
          }
        }
        results.push({ result: removed });
      } else if (op === "ZCARD") {
        const zset = server.zsets.get(key);
        results.push({ result: zset ? zset.size : 0 });
      } else if (op === "ZADD") {
        const score = Number(cmd[2]);
        const member = String(cmd[3]);
        let zset = server.zsets.get(key);
        if (!zset) {
          zset = new Map();
          server.zsets.set(key, zset);
        }
        zset.set(member, score);
        results.push({ result: 1 });
      } else if (op === "ZREM") {
        const member = String(cmd[2]);
        const zset = server.zsets.get(key);
        const removed = zset && zset.delete(member) ? 1 : 0;
        results.push({ result: removed });
      } else {
        results.push({ result: null });
      }
    }

    return new Response(JSON.stringify(results), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
}

async function runTests() {
  console.log("====================================================================");
  console.log("🧪 [Test Distributed Cache] Suíte Isolada (Item 9 - Upstash REST)");
  console.log("====================================================================");

  const originalEnv: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
  const envRef = process.env as Record<string, string | undefined>;
  const origNodeEnv = envRef.NODE_ENV;
  const origFetch = globalThis.fetch;

  const {
    getUpstashRestConfig,
    isUpstashRestConfigured,
    upstashSetJson,
    upstashGetJson,
    upstashDel,
  } = await import("@/lib/utils/upstash-rest");
  const { rateLimit, resetRateLimitStateForTests } = await import("@/lib/utils/rate-limit");
  const {
    METRICS_SUMMARY_CACHE_KEY,
    getB2BMetricsSummary,
    resetMetricsSummaryCache,
  } = await import("@/lib/data/metrics-summary");
  const { logAIFailure, resetLoggerDeduplicationCache } = await import("@/lib/services/logger");

  const clearUpstashEnv = () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
    delete process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  };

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

  const server: MockRedisServer = {
    kv: new Map(),
    zsets: new Map(),
    calls: [],
    forceHttpErrorStatus: null,
  };

  try {
    globalThis.fetch = createInMemoryUpstashFetch(server);

    // ------------------------------------------------------------------------
    // 1. Cliente Compartilhado Upstash REST (lib/utils/upstash-rest.ts)
    // ------------------------------------------------------------------------
    console.log("\n[1] Validando cliente compartilhado lib/utils/upstash-rest.ts:");

    clearUpstashEnv();
    process.env.UPSTASH_REDIS_REST_URL = "rediss://not-http.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "tok_invalid";
    assert(
      isUpstashRestConfigured() === false && getUpstashRestConfig() === null,
      "1.1 Rejeita URL rediss:// não-HTTP"
    );

    clearUpstashEnv();
    process.env.KV_REST_API_URL = "https://kv-fallback.upstash.io/";
    process.env.KV_REST_API_TOKEN = "tok_kv";
    process.env.UPSTASH_REDIS_REST_KV_REST_API_URL = "https://vercel-prefixed.upstash.io/";
    process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN = "tok_vercel";
    process.env.UPSTASH_REDIS_REST_URL = "https://primary.upstash.io/";
    process.env.UPSTASH_REDIS_REST_TOKEN = "tok_primary";

    const primaryCfg = getUpstashRestConfig();
    assert(
      primaryCfg?.url === "https://primary.upstash.io" && primaryCfg?.token === "tok_primary",
      "1.2 Precedência correta UPSTASH_REDIS_REST_* > Vercel Prefixed > KV_REST_API_*"
    );

    const saved = await upstashSetJson("test:json:key", { ok: true, count: 42 }, 120);
    const loaded = await upstashGetJson<{ ok: boolean; count: number }>("test:json:key");
    const deleted = await upstashDel("test:json:key");
    const afterDel = await upstashGetJson<{ ok: boolean; count: number }>("test:json:key");
    assert(
      saved === true &&
        loaded?.ok === true &&
        loaded?.count === 42 &&
        deleted === true &&
        afterDel === null,
      "1.3 upstashSetJson, upstashGetJson e upstashDel operam em ciclo completo"
    );

    server.forceHttpErrorStatus = 500;
    const failedRead = await upstashGetJson("any:key");
    server.forceHttpErrorStatus = null;
    assert(failedRead === null, "1.4 Retorna null graciosamente quando Upstash devolve HTTP 500");

    // ------------------------------------------------------------------------
    // 2. Hardening Rate Limiter (ZREM síncrono no 429, fallback, aviso prod, eviction LRU)
    // ------------------------------------------------------------------------
    console.log("\n[2] Validando hardening de lib/utils/rate-limit.ts:");

    server.kv.clear();
    server.zsets.clear();
    server.calls.length = 0;
    resetRateLimitStateForTests();

    const rlReq = new NextRequest("https://madebyaigames.work/api/admin/auth", {
      headers: { "cf-connecting-ip": "198.51.100.77" },
    });
    const r1 = await rateLimit(rlReq, { limit: 2, windowSeconds: 60, prefix: "dist_test" });
    const r2 = await rateLimit(rlReq, { limit: 2, windowSeconds: 60, prefix: "dist_test" });
    const callsBeforeBlock = server.calls.length;
    const r3 = await rateLimit(rlReq, { limit: 2, windowSeconds: 60, prefix: "dist_test" });

    // Sem esperar setTimeout: ZREM já deve ter sido aguardado antes de rateLimit() retornar r3
    const zremCallsOnBlock = server.calls
      .slice(callsBeforeBlock)
      .filter((c) => c.commands.some((cmd) => cmd[0] === "ZREM"));
    const r4 = await rateLimit(rlReq, { limit: 2, windowSeconds: 60, prefix: "dist_test" });

    assert(
      r1.success === true &&
        r2.success === true &&
        r3.success === false &&
        r3.isRedis === true &&
        zremCallsOnBlock.length === 1 &&
        (server.zsets.get("ratelimit:dist_test:198.51.100.77")?.size || 0) === 2 &&
        r4.success === false,
      "2.1 ZREM é aguardado de forma síncrona no HTTP 429 evitando lockout prolongado em serverless"
    );

    server.forceHttpErrorStatus = 502;
    const fallbackRl = await rateLimit(
      new NextRequest("https://madebyaigames.work/api/admin/auth", {
        headers: { "cf-connecting-ip": "198.51.100.78" },
      }),
      { limit: 2, windowSeconds: 60, prefix: "dist_fallback" }
    );
    server.forceHttpErrorStatus = null;
    assert(
      fallbackRl.success === true && fallbackRl.isRedis === false,
      "2.2 Cai transparentemente em fallback in-memory quando Upstash responde erro HTTP 502"
    );

    // Aviso em produção + eviction LRU > 5000 IPs
    clearUpstashEnv();
    resetRateLimitStateForTests();
    envRef.NODE_ENV = "production";

    const oldIpReq = new NextRequest("https://madebyaigames.work/api/out/1", {
      headers: { "cf-connecting-ip": "10.99.99.99" },
    });
    const oldIpHit1 = await rateLimit(oldIpReq, { limit: 2, windowSeconds: 300, prefix: "lru" });
    const oldIpHit2 = await rateLimit(oldIpReq, { limit: 2, windowSeconds: 300, prefix: "lru" });
    const oldIpBlocked = await rateLimit(oldIpReq, { limit: 2, windowSeconds: 300, prefix: "lru" });

    for (let i = 0; i < 5050; i++) {
      const ip = `10.${Math.floor(i / 65025)}.${Math.floor(i / 255) % 255}.${i % 255}`;
      await rateLimit(
        new NextRequest("https://madebyaigames.work/api/out/1", { headers: { "cf-connecting-ip": ip } }),
        { limit: 5, windowSeconds: 300, prefix: "lru" }
      );
    }

    const oldIpAfterEviction = await rateLimit(oldIpReq, {
      limit: 2,
      windowSeconds: 300,
      prefix: "lru",
    });
    envRef.NODE_ENV = origNodeEnv;

    assert(
      oldIpHit1.success === true &&
        oldIpHit2.success === true &&
        oldIpBlocked.success === false &&
        oldIpAfterEviction.success === true &&
        oldIpAfterEviction.remaining === 1,
      "2.3 Eviction LRU limita memoryStore sob flood > 5000 IPs na mesma hora sem OOM"
    );

    // ------------------------------------------------------------------------
    // 3. Cache Distribuído L1 + L2 + Anti-Stampede em metrics-summary.ts
    // ------------------------------------------------------------------------
    console.log("\n[3] Validando cache L1+L2 distribuído e anti-stampede em metrics-summary.ts:");

    process.env.UPSTASH_REDIS_REST_URL = "https://primary.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "tok_primary";
    server.kv.clear();
    server.calls.length = 0;
    resetMetricsSummaryCache();

    // Anti-stampede: duas chamadas concorrentes após reset executam 1 única computação/escrita L2
    const [concurrentA, concurrentB] = await Promise.all([
      getB2BMetricsSummary(false),
      getB2BMetricsSummary(false),
    ]);
    const setCallsOnColdStart = server.calls.filter((c) =>
      c.commands.some((cmd) => cmd[0] === "SET")
    ).length;
    assert(
      concurrentA === concurrentB &&
        setCallsOnColdStart === 1 &&
        server.kv.has(METRICS_SUMMARY_CACHE_KEY),
      "3.1 Single-flight coalescing evita stampede em chamadas concorrentes e popula L2 no Upstash"
    );

    // L1 hit: não consulta Redis nem recomputa
    const callsBeforeL1Hit = server.calls.length;
    const l1Hit = await getB2BMetricsSummary(false);
    assert(
      l1Hit === concurrentA && server.calls.length === callsBeforeL1Hit,
      "3.2 L1 hit serve da memória sem consultar Redis"
    );

    // Simula cold start em outra instância serverless (limpa apenas L1) -> L2 hit no Upstash
    resetMetricsSummaryCache();
    const callsBeforeL2Hit = server.calls.length;
    const l2Hit = await getB2BMetricsSummary(false);
    const l2CallsDelta = server.calls.slice(callsBeforeL2Hit);
    const hadGetCall = l2CallsDelta.some((c) => c.commands.some((cmd) => cmd[0] === "GET"));
    const hadSetCall = l2CallsDelta.some((c) => c.commands.some((cmd) => cmd[0] === "SET"));
    assert(
      l2Hit.generatedAt === concurrentA.generatedAt && hadGetCall === true && hadSetCall === false,
      "3.3 Cold start em nova instância recupera snapshot exatamente igual do cache L2 (Upstash)"
    );

    // forceRefresh = true recomputa e propaga novo snapshot no L2
    await new Promise((r) => setTimeout(r, 15));
    const refreshed = await getB2BMetricsSummary(true);
    const storedInL2 = await upstashGetJson<{ generatedAt: string }>(METRICS_SUMMARY_CACHE_KEY);
    assert(
      refreshed.generatedAt !== concurrentA.generatedAt &&
        storedInL2?.generatedAt === refreshed.generatedAt,
      "3.4 forceRefresh=true recomputa métricas e atualiza L2 no Upstash para todas as instâncias"
    );

    // ------------------------------------------------------------------------
    // 4. De-duplicação Multi-Assinatura e Distribuída em logger.ts
    // ------------------------------------------------------------------------
    console.log("\n[4] Validando de-duplicação multi-assinatura e distribuída em logger.ts:");

    server.kv.clear();
    server.calls.length = 0;
    resetLoggerDeduplicationCache();

    // 4.1 Erros intercalados A -> B -> A -> B no mesmo minuto (multi-assinatura)
    const errA1 = await logAIFailure("ai_writer", "rewrite", "Erro tipo A simulado");
    const errB1 = await logAIFailure("rss_scraper", "fetch", "Erro tipo B simulado");
    const errA2 = await logAIFailure("ai_writer", "rewrite", "Erro tipo A simulado");
    const errB2 = await logAIFailure("rss_scraper", "fetch", "Erro tipo B simulado");

    assert(
      errA1.repeat_count === 1 &&
        errB1.repeat_count === 1 &&
        errA2.repeat_count === 2 &&
        errA2.id === errA1.id &&
        errB2.repeat_count === 2 &&
        errB2.id === errB1.id,
      "4.1 Multi-assinatura deduplica corretamente erros intercalados A -> B -> A -> B no mesmo minuto"
    );

    // 4.2 De-duplicação distribuída entre duas instâncias serverless simuladas
    resetLoggerDeduplicationCache(); // Simula Instância 2 com RAM limpa
    const errAFromInstance2 = await logAIFailure("ai_writer", "rewrite", "Erro tipo A simulado");
    assert(
      errAFromInstance2.id === errA1.id && errAFromInstance2.repeat_count === 3,
      `4.2 Instância 2 com RAM vazia deduplica erro A via Upstash preservando id e repeat_count=${errAFromInstance2.repeat_count}`
    );
  } finally {
    globalThis.fetch = origFetch;
    envRef.NODE_ENV = origNodeEnv;
    for (const key of ENV_KEYS) {
      if (originalEnv[key] !== undefined) {
        process.env[key] = originalEnv[key];
      } else {
        delete process.env[key];
      }
    }
    resetRateLimitStateForTests();
    resetMetricsSummaryCache();
    resetLoggerDeduplicationCache();
  }

  console.log("\n====================================================================");
  console.log(`📊 RESULTADO: ${passed} PASSOU | ${failed} FALHOU`);
  console.log("====================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("💥 Erro inesperado nos testes de cache distribuído:", err);
  process.exit(1);
});
