import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getUpstashRestConfig } from "@/lib/utils/upstash-rest";
import {
  getClientIp,
  rateLimit,
  resetRateLimitStateForTests,
} from "@/lib/utils/rate-limit";
import {
  getB2BMetricsSummary,
  resetMetricsSummaryCache,
} from "@/lib/data/metrics-summary";

describe("Upstash REST, Rate Limit & B2B Metrics Cache", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitStateForTests();
    resetMetricsSummaryCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  it("prioritizes UPSTASH_REDIS_REST_* and rejects non-HTTP rediss:// URLs", () => {
    process.env.UPSTASH_REDIS_REST_KV_REST_API_URL = "https://kv.upstash.io/";
    process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN = "kv_token";
    expect(getUpstashRestConfig()).toEqual({
      url: "https://kv.upstash.io",
      token: "kv_token",
    });

    process.env.UPSTASH_REDIS_REST_URL = "rediss://invalid-tcp-url.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "direct_token";
    expect(getUpstashRestConfig()).toEqual({
      url: "https://kv.upstash.io",
      token: "kv_token",
    });

    process.env.UPSTASH_REDIS_REST_URL = "https://direct.upstash.io/";
    expect(getUpstashRestConfig()).toEqual({
      url: "https://direct.upstash.io",
      token: "direct_token",
    });
  });

  it("extracts client IP respecting Cloudflare > X-Real-IP > sanitized X-Forwarded-For", () => {
    const cfReq = new NextRequest("https://madebyaigames.work/api/test", {
      headers: {
        "cf-connecting-ip": "104.28.1.1",
        "x-forwarded-for": "1.2.3.4",
      },
    });
    expect(getClientIp(cfReq)).toBe("104.28.1.1");

    const xffReq = new NextRequest("https://madebyaigames.work/api/test", {
      headers: {
        "x-forwarded-for": "203.0.113.19:8080, 10.0.0.1",
      },
    });
    expect(getClientIp(xffReq)).toBe("203.0.113.19");
  });

  it("enforces rate limit and falls back gracefully when Upstash returns HTTP 502", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.local";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock_token";

    globalThis.fetch = vi.fn(async () => new Response("Bad Gateway", { status: 502 })) as typeof fetch;

    const req = new NextRequest("https://madebyaigames.work/api/out/1", {
      headers: { "cf-connecting-ip": "198.51.100.44" },
    });

    const first = await rateLimit(req, { limit: 2, windowSeconds: 60, prefix: "vitest_rl" });
    const second = await rateLimit(req, { limit: 2, windowSeconds: 60, prefix: "vitest_rl" });
    const third = await rateLimit(req, { limit: 2, windowSeconds: 60, prefix: "vitest_rl" });

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(third.success).toBe(false);
    expect(third.isRedis).toBe(false);
  });

  it("serves offline demo metrics with nullable external audience fields and reuses cache", async () => {
    const summary1 = await getB2BMetricsSummary(true);
    const summary2 = await getB2BMetricsSummary(false);

    expect(summary1.dataSource).toBe("demo");
    expect(summary1.audience.newsletterOpenRatePercent).toBeNull();
    expect(summary1.audience.discordMembers).toBeNull();
    expect(summary2.generatedAt).toBe(summary1.generatedAt);
  });
});
