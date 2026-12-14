import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isPrivateOrReservedIp,
  isSafeExternalUrlSyntax,
  safeFetchExternal,
  validateExternalFetchUrl,
} from "@/lib/utils/url-safety";
import { isValidImageUrl, isAllowedImageHost } from "@/lib/utils";
import {
  calculateTitleSimilarity,
  findLexicalDuplicate,
  mergeHybridFeedSources,
} from "@/lib/services/news-dedup";
import {
  sendToInstagram,
  waitForInstagramContainerReady,
} from "@/lib/services/social-publisher";
import { isLogEligibleForAutoRetry } from "@/lib/services/dlq-reprocessor";
import {
  buildDoubleOptInEmailTemplate,
  buildWeeklyNewsletterTemplate,
  escapeHtml,
} from "@/lib/services/newsletter-email";
import { serializeJsonLd } from "@/lib/seo/structured-data";
import { DEFAULT_SOCIAL_SETTINGS } from "@/lib/data/social-admin";
import type { Post, AffiliateProduct } from "@/types/database";

describe("Item 14 - Resiliência do Pipeline, SSRF, DLQ, Instagram e Escaping", () => {
  const prevEnv: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const key of Object.keys(prevEnv)) {
      if (prevEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prevEnv[key];
      }
      delete prevEnv[key];
    }
    vi.restoreAllMocks();
  });

  describe("Proteção Anti-SSRF (url-safety.ts)", () => {
    it("bloqueia IPs privados, loopback, IMDS, IPv4-mapped IPv6, credenciais e protocolos não-HTTP", () => {
      expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
      expect(isPrivateOrReservedIp("10.0.0.1")).toBe(true);
      expect(isPrivateOrReservedIp("172.16.5.4")).toBe(true);
      expect(isPrivateOrReservedIp("192.168.1.5")).toBe(true);
      expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
      expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
      expect(isPrivateOrReservedIp("::1")).toBe(true);
      expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
      expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
      expect(isPrivateOrReservedIp("::ffff:7f00:1")).toBe(true);
      expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);

      expect(isSafeExternalUrlSyntax("file:///etc/passwd").safe).toBe(false);
      expect(isSafeExternalUrlSyntax("https://user:pass@example.com").safe).toBe(false);
      expect(isSafeExternalUrlSyntax("http://localhost:3000/test").safe).toBe(false);
      expect(isSafeExternalUrlSyntax("http://metadata.google.internal/computeMetadata").safe).toBe(false);
    });

    it("valida resolução DNS contra IPs privados e bloqueia redirects maliciosos", async () => {
      const evilDns = await validateExternalFetchUrl("https://evil-rebind.example/news", async () => [
        { address: "127.0.0.1" },
      ]);
      expect(evilDns.safe).toBe(false);

      const okDns = await validateExternalFetchUrl("https://news.xbox.com/feed/", async () => [
        { address: "104.18.2.10" },
      ]);
      expect(okDns.safe).toBe(true);

      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1:8080/internal" },
        })
      ) as any;

      try {
        await expect(
          safeFetchExternal("https://news.xbox.com/post", {
            lookupFn: async () => [{ address: "104.18.2.10" }],
          })
        ).rejects.toThrow(/\[SSRF Blocked\]/);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe("Consistência estrita HTTPS em imagens", () => {
    it("aceita HTTPS em CDNs autorizados e rejeita HTTP plano", () => {
      expect(isValidImageUrl("https://images.unsplash.com/photo-1550745165-9bc0b252726f")).toBe(true);
      expect(isValidImageUrl("http://images.unsplash.com/photo-1550745165-9bc0b252726f")).toBe(false);
      expect(isAllowedImageHost("http://images.unsplash.com/photo-1550745165-9bc0b252726f")).toBe(false);
      expect(isAllowedImageHost("images.unsplash.com")).toBe(true);
    });
  });

  describe("Fontes híbridas & fallback léxico de deduplicação (news-dedup.ts)", () => {
    it("respeita is_active: false no banco, inclui fontes customizadas ativas e semeia apenas inéditas", () => {
      const dbRows = [
        {
          id: "src-1",
          name: "Eurogamer",
          feed_url: "https://www.eurogamer.net/feed",
          website_url: "https://www.eurogamer.net",
          is_active: false, // desativada manualmente pelo admin
        },
        {
          id: "src-2",
          name: "Custom Indie Feed",
          feed_url: "https://indie.example/rss.xml",
          website_url: "https://indie.example",
          is_active: true,
        },
      ];

      const official = [
        {
          name: "Eurogamer",
          url: "https://www.eurogamer.net/feed",
          websiteUrl: "https://www.eurogamer.net",
          defaultCategorySlug: "geral",
        },
        {
          name: "PlayStation Blog",
          url: "https://blog.playstation.com/feed/",
          websiteUrl: "https://blog.playstation.com",
          defaultCategorySlug: "playstation",
        },
      ];

      const merged = mergeHybridFeedSources(dbRows, official);
      expect(merged.feedsToInsert).toHaveLength(1);
      expect(merged.feedsToInsert[0].feed_url).toBe("https://blog.playstation.com/feed/");
      expect(merged.activeFeeds.map((f) => f.url)).toEqual(["https://indie.example/rss.xml"]);
    });

    it("detecta duplicata léxica provável quando embedding falha e ignora títulos distintos", () => {
      const recent = [
        {
          id: "p-1",
          title: "Grand Theft Auto VI ganha novo trailer oficial da Rockstar Games",
          slug: "gta-vi-novo-trailer-rockstar",
        },
      ];

      const dup = findLexicalDuplicate(
        "Rockstar Games divulga novo trailer oficial de Grand Theft Auto VI",
        recent
      );
      expect(dup).not.toBeNull();
      expect(dup?.id).toBe("p-1");

      const distinct = findLexicalDuplicate(
        "Nintendo Switch 2 recebe atualização de firmware com suporte HDR",
        recent
      );
      expect(distinct).toBeNull();
      expect(calculateTitleSimilarity("Elden Ring", "Elden Ring")).toBe(1);
    });
  });

  describe("Instagram Polling & Kill Switch", () => {
    it("faz polling de container até FINISHED e falha imediatamente em ERROR", async () => {
      const pollOk = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ status_code: "IN_PROGRESS" }), { status: 200 })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ status_code: "FINISHED" }), { status: 200 })
        );

      const readyRes = await waitForInstagramContainerReady("17890001", "tok", {
        maxAttempts: 3,
        pollIntervalMs: 0,
        fetchFn: pollOk as any,
      });
      expect(readyRes).toEqual({ ready: true, statusCode: "FINISHED" });
      expect(pollOk).toHaveBeenCalledTimes(2);

      const pollErr = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ status_code: "ERROR", status: "bad media" }), { status: 200 })
        );
      const errRes = await waitForInstagramContainerReady("17890002", "tok", {
        maxAttempts: 3,
        pollIntervalMs: 0,
        fetchFn: pollErr as any,
      });
      expect(errRes.ready).toBe(false);
      expect(errRes.statusCode).toBe("ERROR");
    });

    it("respeita chave mestra is_instagram_enabled: false quando credenciais existem", async () => {
      prevEnv.INSTAGRAM_ACCESS_TOKEN = process.env.INSTAGRAM_ACCESS_TOKEN;
      prevEnv.INSTAGRAM_BUSINESS_ACCOUNT_ID = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
      process.env.INSTAGRAM_ACCESS_TOKEN = "IGQVJFakeRealToken123456";
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = "17841400000001";

      const result = await sendToInstagram(
        {
          title: "Teste Instagram",
          slug: "teste-instagram",
          url: "https://madebyai.work/noticias/teste-instagram",
          tldr: ["Ponto 1"],
          category: "geral",
          coverImageUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e",
        },
        "Legenda teste",
        { ...DEFAULT_SOCIAL_SETTINGS, is_instagram_enabled: false, instagram_disabled_reason: "Pausado no painel" }
      );

      expect(result.success).toBe(false);
      expect(result.skipped).toBe(true);
      expect(result.error).toContain("Pausado no painel");
    });
  });

  describe("Elegibilidade DLQ & Escaping HTML/JSON-LD", () => {
    it("identifica apenas logs sociais não concluídos com is_retryable=true e metadata.slug", () => {
      expect(
        isLogEligibleForAutoRetry({
          resolved_at: null,
          task_completed: false,
          is_retryable: true,
          service: "social_telegram",
          metadata: { slug: "gta-vi-trailer" },
        })
      ).toBe(true);

      expect(
        isLogEligibleForAutoRetry({
          resolved_at: "2026-12-13T00:00:00Z",
          task_completed: false,
          is_retryable: true,
          service: "social_telegram",
          metadata: { slug: "gta-vi-trailer" },
        })
      ).toBe(false);

      expect(
        isLogEligibleForAutoRetry({
          resolved_at: null,
          task_completed: false,
          is_retryable: true,
          service: "ai_writer",
          metadata: { slug: "gta-vi-trailer" },
        })
      ).toBe(false);
    });

    it("escapa XSS/HTML em templates de newsletter e caracteres '<' em JSON-LD", () => {
      expect(escapeHtml(`<script>alert("x")</script>`)).toBe(
        "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"
      );

      const xssPost = {
        id: "post-1",
        title: `Notícia <script>alert(1)</script>`,
        slug: `slug-xss"onclick="alert(1)`,
        excerpt: `Resumo <b>malicioso</b>`,
        content: "Conteúdo",
        cover_image_url: `https://images.unsplash.com/photo-1"onerror="alert(1)`,
        tldr: [`Bullet <img src=x onerror=alert(1)>`],
        categories: { name: `Cat <script>`, slug: "geral" },
      } as unknown as Post;

      const deal = {
        id: "deal-1",
        title: `Controle <script>evil()</script>`,
        store_name: `Loja "XSS"`,
        affiliate_url: "https://www.amazon.com.br/dp/B0FPGF9J2J",
        image_url: "https://m.media-amazon.com/images/I/test.jpg",
        price_estimate: 299.9,
      } as unknown as AffiliateProduct;

      const weekly = buildWeeklyNewsletterTemplate({
        featuredPost: xssPost,
        secondaryPosts: [xssPost],
        deals: [deal],
        subscriberEmail: `gamer"<script>@example.org`,
        siteUrl: "https://madebyai.work",
        unsubscribeToken: "tok123",
      });

      expect(weekly.html).not.toContain("<script>");
      expect(weekly.html).not.toContain(`"onerror="alert(1)`);
      expect(weekly.html).toContain("&lt;script&gt;");

      const doubleOpt = buildDoubleOptInEmailTemplate({
        subscriberEmail: `user"<script>@example.org`,
        confirmUrl: "https://madebyai.work/newsletter/confirm?token=abc",
        siteUrl: "https://madebyai.work",
      });
      expect(doubleOpt.html).not.toContain("<script>");
      expect(doubleOpt.html).toContain("&lt;script&gt;");

      const serialized = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
      expect(serialized).not.toContain("</script>");
      expect(serialized).toContain("\\u003c/script>");
    });
  });
});
