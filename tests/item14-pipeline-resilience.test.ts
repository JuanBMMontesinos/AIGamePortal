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
  buildInstagramCopy,
  classifyMetaApiError,
  getMetaGraphApiVersion,
  sendToFacebook,
  sendToInstagram,
  waitForInstagramContainerReady,
} from "@/lib/services/social-publisher";
import {
  INSTAGRAM_CARD_HEIGHT,
  INSTAGRAM_CARD_WIDTH,
  renderInstagramEditorialCardJpeg,
  resolveInstagramEditorialCardUrl,
} from "@/lib/services/instagram-card";
import { sanitizeLogPayload, sanitizeSingleLine } from "@/lib/services/logger";
import { isLogEligibleForAutoRetry, reprocessFailedLogTask } from "@/lib/services/dlq-reprocessor";
import {
  buildDoubleOptInEmailTemplate,
  buildWeeklyNewsletterTemplate,
  escapeHtml,
} from "@/lib/services/newsletter-email";
import { serializeJsonLd } from "@/lib/seo/structured-data";
import { DEFAULT_SOCIAL_SETTINGS } from "@/lib/data/social-admin";
import type { AISystemLog, Post, AffiliateProduct } from "@/types/database";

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
          url: "https://madebyaigames.work/noticias/teste-instagram",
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

    it("gera Card Editorial 4:5 (1080x1350) em JPEG sRGB válido com suporte a acentos PT-BR e selo de rumor", async () => {
      const sharpMod = await import("sharp");
      const jpegBuf = await renderInstagramEditorialCardJpeg({
        title: "PlayStation 6: Suposto vazamento aponta retrocompatibilidade com PS4 e PS5",
        category: "PlayStation",
        coverImageUrl: null,
        isRumor: true,
        tldr: ["Informações apontam arquitetura híbrida com foco em ray tracing e 60 FPS."],
      });

      expect(jpegBuf[0]).toBe(0xff);
      expect(jpegBuf[1]).toBe(0xd8);
      const metadata = await sharpMod.default(jpegBuf).metadata();
      expect(metadata.format).toBe("jpeg");
      expect(metadata.width).toBe(INSTAGRAM_CARD_WIDTH);
      expect(metadata.height).toBe(INSTAGRAM_CARD_HEIGHT);
      expect(metadata.space).toBe("srgb");
    });

    it("gera legenda do Instagram com domínio canônico madebyaigames.work inclusive em fallback de localhost", () => {
      prevEnv.NEXT_PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
      process.env.NEXT_PUBLIC_SITE_URL = "https://madebyaigames.work";
      const prodCaption = buildInstagramCopy({
        hook: "🎮 Novo trailer revelado",
        bullets: ["Resumo 1"],
        hashtagsLine: "#Games #PS5",
      });
      expect(prodCaption).toContain("(madebyaigames.work)");
      expect(prodCaption).not.toContain("(madebyai.work)");

      process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
      const localCaption = buildInstagramCopy({
        hook: "🎮 Novo trailer revelado",
        bullets: ["Resumo 1"],
        hashtagsLine: "#Games #PS5",
      });
      expect(localCaption).toContain("(madebyaigames.work)");
      expect(localCaption).not.toContain("localhost");
    });

    it("resolve URL do Card Editorial no Instagram, usa Graph API v25.0 (sem v19.0) e classifica erro 190 como não-retryable", async () => {
      prevEnv.INSTAGRAM_ACCESS_TOKEN = process.env.INSTAGRAM_ACCESS_TOKEN;
      prevEnv.INSTAGRAM_BUSINESS_ACCOUNT_ID = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
      prevEnv.META_GRAPH_API_VERSION = process.env.META_GRAPH_API_VERSION;
      delete process.env.META_GRAPH_API_VERSION;
      process.env.INSTAGRAM_ACCESS_TOKEN = "EAABFakeMetaToken1234567890123456789012345678901234567890";
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = "17841400000001";

      expect(getMetaGraphApiVersion()).toBe("v25.0");
      expect(
        resolveInstagramEditorialCardUrl({
          slug: "gta-vi-trailer",
          url: "https://madebyaigames.work/noticias/gta-vi-trailer",
          coverImageUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e",
        })
      ).toBe("https://madebyaigames.work/api/social/instagram-card/gta-vi-trailer");

      expect(
        classifyMetaApiError("instagram", 190, undefined, "Session has expired")
      ).toEqual({
        reasonCode: "INSTAGRAM_AUTH_EXPIRED",
        isRetryable: false,
      });
      expect(classifyMetaApiError("instagram", 9, 2207042)).toEqual({
        reasonCode: "INSTAGRAM_RATE_LIMITED",
        isRetryable: true,
      });
      expect(classifyMetaApiError("instagram", 36001)).toEqual({
        reasonCode: "INSTAGRAM_MEDIA_ERROR",
        isRetryable: false,
      });
      expect(classifyMetaApiError("facebook", 190)).toEqual({
        reasonCode: "FACEBOOK_AUTH_EXPIRED",
        isRetryable: false,
      });
      expect(classifyMetaApiError("facebook", 4)).toEqual({
        reasonCode: "FACEBOOK_RATE_LIMITED",
        isRetryable: true,
      });

      const calls: Array<{ url: string; body: any }> = [];
      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        calls.push({ url, body });
        if (url.includes("/media_publish")) {
          return new Response(JSON.stringify({ id: "ig_post_99" }), { status: 200 });
        }
        if (url.includes("fields=status_code")) {
          return new Response(JSON.stringify({ status_code: "FINISHED" }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: "ig_container_11" }), { status: 200 });
      }) as any;

      try {
        const okRes = await sendToInstagram(
          {
            title: "Notícia Teste IG",
            slug: "noticia-teste-ig",
            url: "https://madebyaigames.work/noticias/noticia-teste-ig",
            tldr: ["Resumo 1"],
            category: "geral",
            coverImageUrl: "https://images.unsplash.com/photo-1542751371-adc38448a05e",
          },
          "Legenda IG",
          { ...DEFAULT_SOCIAL_SETTINGS, is_instagram_enabled: true }
        );

        expect(okRes.success).toBe(true);
        expect(okRes.postId).toBe("ig_post_99");
        expect(calls[0].url).toContain("https://graph.facebook.com/v25.0/17841400000001/media");
        expect(calls[0].url).not.toContain("v19.0");
        expect(calls[0].body.image_url).toBe(
          "https://madebyaigames.work/api/social/instagram-card/noticia-teste-ig"
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe("Facebook Page (Meta Graph API v25.0)", () => {
    it("sendToFacebook respeita kill-switch, publica Link Card na Graph API v25.0 e classifica erros Meta", async () => {
      prevEnv.FACEBOOK_PAGE_ID = process.env.FACEBOOK_PAGE_ID;
      prevEnv.FACEBOOK_PAGE_ACCESS_TOKEN = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
      process.env.FACEBOOK_PAGE_ID = "123456789012345";
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN = "EAABFakePageToken1234567890123456789012345678901234567890";

      const pausedRes = await sendToFacebook(
        {
          title: "Notícia FB",
          slug: "noticia-fb",
          url: "https://madebyaigames.work/noticias/noticia-fb",
          tldr: ["Ponto 1"],
          category: "xbox",
        },
        "Texto FB",
        { ...DEFAULT_SOCIAL_SETTINGS, is_facebook_enabled: false, facebook_disabled_reason: "Pausado" }
      );
      expect(pausedRes.skipped).toBe(true);

      const originalFetch = globalThis.fetch;
      let capturedUrl = "";
      let capturedBody: any = null;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        capturedUrl = String(input);
        capturedBody = init?.body ? JSON.parse(String(init.body)) : null;
        return new Response(JSON.stringify({ id: "123456789012345_998877" }), { status: 200 });
      }) as any;

      try {
        const okRes = await sendToFacebook(
          {
            title: "Notícia FB",
            slug: "noticia-fb",
            url: "https://madebyaigames.work/noticias/noticia-fb",
            tldr: ["Ponto 1"],
            category: "xbox",
          },
          "Texto FB",
          { ...DEFAULT_SOCIAL_SETTINGS, is_facebook_enabled: true }
        );
        expect(okRes.success).toBe(true);
        expect(okRes.postId).toBe("123456789012345_998877");
        expect(capturedUrl).toBe("https://graph.facebook.com/v25.0/123456789012345/feed");
        expect(capturedBody.link).toBe("https://madebyaigames.work/noticias/noticia-fb");
        expect(capturedBody.message).toBe("Texto FB");
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("mascara tokens Meta, Basic Auth e refresh_token no logger", () => {
      const sanitized = sanitizeSingleLine(
        "Header Basic cmVkZGl0X2NsaWVudDpyZWRkaXRfc2VjcmV0 refresh_token=abc_secret_123 token=EAAB12345678901234567890123456789012345678901234567890"
      );
      expect(sanitized).toContain("Basic [REDACTED_BASIC_AUTH]");
      expect(sanitized).toContain("refresh_token=[REDACTED_OAUTH_CREDENTIAL]");
      expect(sanitized).toContain("[REDACTED_META_TOKEN]");

      const payloadSanitized = sanitizeLogPayload({
        clientSecret: "super-secret",
        refreshToken: "rt-123",
      });
      expect(payloadSanitized.clientSecret).toBe("[REDACTED_SECRET]");
      expect(payloadSanitized.refreshToken).toBe("[REDACTED_SECRET]");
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
          resolved_at: null,
          task_completed: false,
          is_retryable: true,
          service: "social_facebook",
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

    it("reprocessFailedLogTask reprocessa log social_facebook de episódio de podcast em dry-run e envio real", async () => {
      prevEnv.FACEBOOK_PAGE_ID = process.env.FACEBOOK_PAGE_ID;
      prevEnv.FACEBOOK_PAGE_ACCESS_TOKEN = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
      prevEnv.NEXT_PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
      process.env.FACEBOOK_PAGE_ID = "123456789012345";
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN =
        "EAABFakePageToken1234567890123456789012345678901234567890";
      process.env.NEXT_PUBLIC_SITE_URL = "https://madebyaigames.work";

      const podcastLog = {
        id: "11111111-2222-4333-8444-555555555555",
        service: "social_facebook",
        action: "publish_post",
        level: "error",
        status: "failed",
        task_completed: false,
        is_retryable: true,
        resolved_at: null,
        message: "Timeout ao publicar episódio no Facebook",
        metadata: { slug: "podcast/ep-5-silksong" },
      } as unknown as AISystemLog;

      let updatedLogPayload: Record<string, any> | null = null;
      let updatedLogId: string | null = null;

      const mockSupabase = {
        from(table: string) {
          if (table === "podcast_episodes") {
            return {
              select() {
                return {
                  eq(_col: string, value: string) {
                    return {
                      async maybeSingle() {
                        if (value !== "ep-5-silksong") {
                          return { data: null, error: null };
                        }
                        return {
                          data: {
                            episode_number: 5,
                            title: "Patch em Silksong e novidades do PS Plus",
                            slug: "ep-5-silksong",
                            summary: "Resumo diário das notícias gamer.",
                            duration_seconds: 499,
                            cover_image_url: "https://madebyai.work/podcast-cover.jpg",
                            source_post_ids: ["post-a"],
                          },
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
            };
          }
          if (table === "posts") {
            return {
              select() {
                return {
                  async in() {
                    return {
                      data: [{ id: "post-a", title: "Silksong recebe patch 1.1" }],
                      error: null,
                    };
                  },
                };
              },
            };
          }
          if (table === "ai_system_logs") {
            return {
              update(payload: Record<string, any>) {
                updatedLogPayload = payload;
                return {
                  async eq(_col: string, id: string) {
                    updatedLogId = id;
                    return { error: null };
                  },
                };
              },
            };
          }
          throw new Error(`Tabela inesperada no mock: ${table}`);
        },
      } as any;

      const dryRes = await reprocessFailedLogTask(podcastLog, {
        dryRun: true,
        supabase: mockSupabase,
      });
      expect(dryRes.success).toBe(true);
      expect(dryRes.dryRun).toBe(true);
      expect(dryRes.message).toContain('"/podcast/ep-5-silksong"');

      const originalFetch = globalThis.fetch;
      let capturedUrl = "";
      let capturedBody: any = null;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        capturedUrl = String(input);
        capturedBody = init?.body ? JSON.parse(String(init.body)) : null;
        return new Response(JSON.stringify({ id: "123456789012345_554433" }), { status: 200 });
      }) as any;

      try {
        const liveRes = await reprocessFailedLogTask(podcastLog, {
          supabase: mockSupabase,
          socialSettings: { ...DEFAULT_SOCIAL_SETTINGS, is_facebook_enabled: true },
        });
        expect(liveRes.success).toBe(true);
        expect(liveRes.message).toContain('"/podcast/ep-5-silksong"');
        expect(capturedUrl).toBe("https://graph.facebook.com/v25.0/123456789012345/feed");
        expect(capturedBody.link).toBe("https://madebyaigames.work/podcast/ep-5-silksong");
        expect(capturedBody.message).toContain("Ep. #5");
        expect(capturedBody.message).toContain("Silksong recebe patch 1.1");
        expect(updatedLogPayload).toEqual({ task_completed: true });
        expect(updatedLogId).toBe(podcastLog.id);
      } finally {
        globalThis.fetch = originalFetch;
      }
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
        siteUrl: "https://madebyaigames.work",
        unsubscribeToken: "tok123",
      });

      expect(weekly.html).not.toContain("<script>");
      expect(weekly.html).not.toContain(`"onerror="alert(1)`);
      expect(weekly.html).toContain("&lt;script&gt;");

      const doubleOpt = buildDoubleOptInEmailTemplate({
        subscriberEmail: `user"<script>@example.org`,
        confirmUrl: "https://madebyaigames.work/newsletter/confirm?token=abc",
        siteUrl: "https://madebyaigames.work",
      });
      expect(doubleOpt.html).not.toContain("<script>");
      expect(doubleOpt.html).toContain("&lt;script&gt;");

      const serialized = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
      expect(serialized).not.toContain("</script>");
      expect(serialized).toContain("\\u003c/script>");
    });
  });
});
