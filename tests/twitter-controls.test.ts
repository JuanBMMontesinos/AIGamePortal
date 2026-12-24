import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SOCIAL_SETTINGS,
  resolveTwitterCredentials,
} from "@/lib/data/social-admin";
import {
  evaluateTwitterPriorityFilter,
  getTwitterQuotaDateKey,
  normalizeCategorySlug,
} from "@/lib/utils/news-priority";
import {
  buildTwitterCopy,
  generateSocialCopy,
  resetTwitterRuntimeGuards,
  sendToTwitter,
  type SocialArticlePayload,
} from "@/lib/services/social-publisher";
import type { SocialSettings } from "@/types/database";

const TWITTER_ENV_KEYS = [
  "TWITTER_API_KEY",
  "TWITTER_API_SECRET",
  "TWITTER_ACCESS_TOKEN",
  "TWITTER_ACCESS_SECRET",
] as const;

const ORIGINAL_TWITTER_ENV: Record<string, string | undefined> = {
  TWITTER_API_KEY: process.env.TWITTER_API_KEY,
  TWITTER_API_SECRET: process.env.TWITTER_API_SECRET,
  TWITTER_ACCESS_TOKEN: process.env.TWITTER_ACCESS_TOKEN,
  TWITTER_ACCESS_SECRET: process.env.TWITTER_ACCESS_SECRET,
};

function setValidTwitterEnv() {
  process.env.TWITTER_API_KEY = "real_api_key_99887766";
  process.env.TWITTER_API_SECRET = "real_api_secret_55443322";
  process.env.TWITTER_ACCESS_TOKEN = "real_access_token_11223344";
  process.env.TWITTER_ACCESS_SECRET = "real_access_secret_99001122";
}

function restoreTwitterEnv() {
  for (const key of TWITTER_ENV_KEYS) {
    const prev = ORIGINAL_TWITTER_ENV[key];
    if (prev === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = prev;
    }
  }
}

const samplePayload: SocialArticlePayload = {
  title: "PlayStation anuncia novo console PS6 para 2027 oficialmente",
  slug: "playstation-anuncia-novo-console-ps6-oficialmente",
  url: "https://madebyaigames.work/noticias/playstation-anuncia-novo-console-ps6-oficialmente",
  tldr: [
    "Sony confirma lançamento global do novo hardware.",
    "Retrocompatibilidade completa garantida no lançamento.",
  ],
  content: "O novo console foi anunciado oficialmente pela PlayStation com foco em 4K 120fps.",
  category: "playstation",
  isRumor: false,
  reliabilityScore: 5,
  platforms: ["PS5"],
};

function buildEnabledSettings(overrides: Partial<SocialSettings> = {}): SocialSettings {
  return {
    ...DEFAULT_SOCIAL_SETTINGS,
    is_twitter_enabled: true,
    twitter_priority_mode: "all",
    twitter_min_reliability: 1,
    twitter_allow_rumors: true,
    twitter_allowed_categories: [],
    twitter_daily_limit: 0,
    twitter_daily_count: 0,
    twitter_daily_count_date: null,
    twitter_auto_pause_enabled: true,
    twitter_include_url: false,
    ...overrides,
  };
}

describe("Controles Avançados do X / Twitter (@MadeByAiGames)", () => {
  afterEach(() => {
    restoreTwitterEnv();
    resetTwitterRuntimeGuards();
    vi.restoreAllMocks();
  });

  describe("resolveTwitterCredentials", () => {
    it("aceita 4 credenciais válidas e retorna isConfigured=true", () => {
      setValidTwitterEnv();
      const creds = resolveTwitterCredentials();

      expect(creds.isConfigured).toBe(true);
      expect(creds.apiKey).toBe("real_api_key_99887766");
      expect(creds.apiSecret).toBe("real_api_secret_55443322");
      expect(creds.accessToken).toBe("real_access_token_11223344");
      expect(creds.accessSecret).toBe("real_access_secret_99001122");
      expect(creds.missingFields).toEqual([]);
      expect(creds.placeholderFields).toEqual([]);
    });

    it("identifica campos ausentes quando env vars não estão definidas", () => {
      for (const key of TWITTER_ENV_KEYS) delete process.env[key];
      const creds = resolveTwitterCredentials();

      expect(creds.isConfigured).toBe(false);
      expect(creds.missingFields).toEqual([...TWITTER_ENV_KEYS]);
      expect(creds.placeholderFields).toEqual([]);
    });

    it("rejeita placeholders (.env.example e exemplos em PT/EN) populando missingFields e placeholderFields", () => {
      process.env.TWITTER_API_KEY = "your-twitter-consumer-api-key";
      process.env.TWITTER_API_SECRET = "token_example_123";
      process.env.TWITTER_ACCESS_TOKEN = "sua_api_key_aqui";
      process.env.TWITTER_ACCESS_SECRET = "real_secret_valid_999";

      const creds = resolveTwitterCredentials();
      expect(creds.isConfigured).toBe(false);
      expect(creds.accessSecret).toBe("real_secret_valid_999");
      expect(creds.apiKey).toBeNull();
      expect(creds.apiSecret).toBeNull();
      expect(creds.accessToken).toBeNull();
      expect(creds.placeholderFields).toEqual([
        "TWITTER_API_KEY",
        "TWITTER_API_SECRET",
        "TWITTER_ACCESS_TOKEN",
      ]);
      expect(creds.missingFields).toEqual([
        "TWITTER_API_KEY",
        "TWITTER_API_SECRET",
        "TWITTER_ACCESS_TOKEN",
      ]);
    });
  });

  describe("evaluateTwitterPriorityFilter", () => {
    it("modo 'official_only' bloqueia rumores e notícias abaixo da confiabilidade mínima", () => {
      const policy = {
        twitter_priority_mode: "official_only" as const,
        twitter_min_reliability: 4,
        twitter_allow_rumors: true,
        twitter_allowed_categories: [],
      };

      expect(
        evaluateTwitterPriorityFilter(
          { title: "Notícia oficial", isRumor: false, reliabilityScore: 5, category: "playstation" },
          policy
        ).allowed
      ).toBe(true);

      expect(
        evaluateTwitterPriorityFilter(
          { title: "Vazamento", isRumor: true, reliabilityScore: 4, category: "playstation" },
          policy
        ).allowed
      ).toBe(false);

      expect(
        evaluateTwitterPriorityFilter(
          { title: "Fonte média", isRumor: false, reliabilityScore: 3, category: "playstation" },
          policy
        ).allowed
      ).toBe(false);
    });

    it("modo 'high_impact' exige critério de breaking news além de não-rumor e nota >= 4", () => {
      const policy = {
        twitter_priority_mode: "high_impact" as const,
        twitter_min_reliability: 4,
        twitter_allow_rumors: false,
        twitter_allowed_categories: [],
      };

      expect(
        evaluateTwitterPriorityFilter(
          {
            title: "Patch semanal traz ajustes menores de interface",
            content: "Correções de bugs menores na loja.",
            isRumor: false,
            reliabilityScore: 5,
            category: "geral",
          },
          policy
        ).allowed
      ).toBe(false);

      expect(
        evaluateTwitterPriorityFilter(
          {
            title: "Nintendo Switch 2 anunciado oficialmente com data confirmada",
            content: "Novo console chega em junho.",
            isRumor: false,
            reliabilityScore: 5,
            category: "nintendo",
          },
          policy
        ).allowed
      ).toBe(true);
    });

    it("modo 'all' respeita twitter_allow_rumors e normaliza categorias com acento (Indústria -> industria)", () => {
      expect(normalizeCategorySlug("Indústria")).toBe("industria");

      const policy = {
        twitter_priority_mode: "all" as const,
        twitter_min_reliability: 2,
        twitter_allow_rumors: true,
        twitter_allowed_categories: ["industria", "pc-gaming"],
      };

      expect(
        evaluateTwitterPriorityFilter(
          { title: "Estúdio fecha as portas", isRumor: true, reliabilityScore: 2, category: "Indústria" },
          policy
        ).allowed
      ).toBe(true);

      expect(
        evaluateTwitterPriorityFilter(
          { title: "Novo exclusivo Xbox", isRumor: false, reliabilityScore: 5, category: "Xbox" },
          policy
        ).allowed
      ).toBe(false);

      expect(
        evaluateTwitterPriorityFilter(
          { title: "Rumor bloqueado", isRumor: true, reliabilityScore: 3, category: "PC Gaming" },
          { ...policy, twitter_allow_rumors: false }
        ).allowed
      ).toBe(false);
    });
  });

  describe("buildTwitterCopy & generateSocialCopy (Com URL vs Sem URL)", () => {
    it("includeUrl=true (padrão) inclui a URL e respeita limite de 280 chars com peso t.co (23)", () => {
      const copyDefault = generateSocialCopy(samplePayload);
      expect(copyDefault.twitter).toContain(samplePayload.url);

      const longText = buildTwitterCopy({
        hook: `🎮 ${"Título muito longo para testar truncamento ".repeat(6)}`,
        bullets: ["Bullet um muito grande ".repeat(5), "Bullet dois muito grande ".repeat(5)],
        url: samplePayload.url,
        hashtagsLine: "#PlayStation #PS5 #Games",
        includeUrl: true,
      });
      const tcoWeightedLen = longText.replace(samplePayload.url, "x".repeat(23)).length;
      expect(longText).toContain(samplePayload.url);
      expect(tcoWeightedLen).toBeLessThanOrEqual(280);
    });

    it("includeUrl=false omite URL e domínios para evitar cobrança de link no X e respeita 280 chars", () => {
      const copyNoUrl = generateSocialCopy(samplePayload, { twitterIncludeUrl: false });
      expect(copyNoUrl.twitter).not.toContain("http://");
      expect(copyNoUrl.twitter).not.toContain("https://");
      expect(copyNoUrl.twitter).not.toContain("madebyaigames.work");
      expect(copyNoUrl.twitter).not.toContain("madebyai.work");
      expect(copyNoUrl.twitter).not.toContain("aigameportal.com");
      expect(copyNoUrl.twitter).toContain("link da bio");
      expect(copyNoUrl.twitter.length).toBeLessThanOrEqual(280);

      const longNoUrl = buildTwitterCopy({
        hook: `🎮 ${"Notícia longa sem URL ".repeat(14)}`,
        bullets: ["Primeiro detalhe ".repeat(8), "Segundo detalhe ".repeat(8)],
        url: samplePayload.url,
        hashtagsLine: "#PlayStation #PS5 #Games",
        includeUrl: false,
      });
      expect(longNoUrl).not.toContain("http");
      expect(longNoUrl).not.toContain("madebyaigames.work");
      expect(longNoUrl).not.toContain("madebyai.work");
      expect(longNoUrl).toContain("link da bio");
      expect(longNoUrl.length).toBeLessThanOrEqual(280);
    });
  });

  describe("sendToTwitter (Auto-pausa, Credenciais, Filtro, Limite Diário)", () => {
    it("rejeita credenciais placeholder sem chamar tweetFn", async () => {
      process.env.TWITTER_API_KEY = "your-twitter-consumer-api-key";
      process.env.TWITTER_API_SECRET = "secret";
      process.env.TWITTER_ACCESS_TOKEN = "token";
      process.env.TWITTER_ACCESS_SECRET = "access_secret";

      const tweetFn = vi.fn();
      const result = await sendToTwitter(samplePayload, undefined, buildEnabledSettings(), {
        tweetFn,
      });

      expect(result.success).toBe(false);
      expect(result.skipped).toBe(true);
      expect(result.skipReasonCode).toBe("TWITTER_NOT_CONFIGURED");
      expect(tweetFn).not.toHaveBeenCalled();
    });

    it("aciona auto-pausa em HTTP 402, 401 e 403 e ativa circuit breaker no mesmo run", async () => {
      setValidTwitterEnv();
      const fatalErrors = [
        { code: 402, data: { detail: "credits depleted" }, message: "Payment Required" },
        { code: 401, data: { title: "Unauthorized" }, message: "Unauthorized" },
        { code: 403, data: { type: "oauth1-permissions", detail: "Read-only" }, message: "Forbidden" },
      ];

      for (const errObj of fatalErrors) {
        resetTwitterRuntimeGuards();
        const onAutoPause = vi.fn().mockResolvedValue(undefined);
        const tweetFn = vi.fn().mockRejectedValueOnce(errObj);

        const firstRes = await sendToTwitter(samplePayload, undefined, buildEnabledSettings(), {
          tweetFn,
          onAutoPause,
        });

        expect(firstRes.success).toBe(false);
        expect(firstRes.autoPaused).toBe(true);
        expect(onAutoPause).toHaveBeenCalledTimes(1);

        // Segunda chamada no mesmo processo é bloqueada pelo circuit breaker sem chamar tweetFn
        const secondRes = await sendToTwitter(samplePayload, undefined, buildEnabledSettings(), {
          tweetFn,
          onAutoPause,
        });
        expect(secondRes.skipped).toBe(true);
        expect(secondRes.autoPaused).toBe(true);
        expect(secondRes.skipReasonCode).toBe("TWITTER_AUTO_PAUSED");
        expect(tweetFn).toHaveBeenCalledTimes(1);
      }
    });

    it("NÃO aciona auto-pausa em HTTP 429 (Rate Limit) nem quando twitter_auto_pause_enabled=false", async () => {
      setValidTwitterEnv();
      const onAutoPause = vi.fn().mockResolvedValue(undefined);

      const rateLimitTweetFn = vi.fn().mockRejectedValueOnce({
        code: 429,
        data: { title: "Too Many Requests" },
        message: "Rate limit exceeded",
      });

      const rlRes = await sendToTwitter(samplePayload, undefined, buildEnabledSettings(), {
        tweetFn: rateLimitTweetFn,
        onAutoPause,
      });
      expect(rlRes.success).toBe(false);
      expect(rlRes.autoPaused).toBe(false);
      expect(onAutoPause).not.toHaveBeenCalled();

      const fatalWithoutAutoPauseFn = vi.fn().mockRejectedValueOnce({
        code: 402,
        data: { detail: "credits depleted" },
        message: "Payment Required",
      });

      const noAutoRes = await sendToTwitter(
        samplePayload,
        undefined,
        buildEnabledSettings({ twitter_auto_pause_enabled: false }),
        {
          tweetFn: fatalWithoutAutoPauseFn,
          onAutoPause,
        }
      );
      expect(noAutoRes.success).toBe(false);
      expect(noAutoRes.autoPaused).toBe(false);
      expect(onAutoPause).not.toHaveBeenCalled();
    });

    it("respeita limite diário por data BRT e envia copy sem URL quando twitter_include_url=false", async () => {
      setValidTwitterEnv();
      const now = new Date("2026-12-15T15:00:00Z");
      const todayKey = getTwitterQuotaDateKey(now);
      const sentTexts: string[] = [];
      const onDispatchSuccess = vi.fn().mockResolvedValue(undefined);

      const tweetFn = vi.fn(async (text: string) => {
        sentTexts.push(text);
        return { data: { id: `tw-${sentTexts.length}` } };
      });

      const settings = buildEnabledSettings({
        twitter_daily_limit: 1,
        twitter_daily_count: 0,
        twitter_daily_count_date: todayKey,
        twitter_include_url: false,
      });

      const okRes = await sendToTwitter(samplePayload, undefined, settings, {
        tweetFn,
        onDispatchSuccess,
        now,
      });
      expect(okRes.success).toBe(true);
      expect(okRes.tweetId).toBe("tw-1");
      expect(onDispatchSuccess).toHaveBeenCalledWith(todayKey);
      expect(sentTexts[0]).not.toContain("https://");

      // Segunda tentativa no mesmo dia é bloqueada pelo limite diário (1/1)
      const limitRes = await sendToTwitter(samplePayload, undefined, settings, {
        tweetFn,
        onDispatchSuccess,
        now,
      });
      expect(limitRes.skipped).toBe(true);
      expect(limitRes.skipReasonCode).toBe("TWITTER_DAILY_LIMIT_REACHED");
      expect(tweetFn).toHaveBeenCalledTimes(1);

      // No dia seguinte (count_date anterior), o contador do banco é ignorado e libera novo envio
      const nextDay = new Date("2026-12-16T15:00:00Z");
      const nextDayRes = await sendToTwitter(
        samplePayload,
        undefined,
        buildEnabledSettings({
          twitter_daily_limit: 1,
          twitter_daily_count: 1,
          twitter_daily_count_date: todayKey,
          twitter_include_url: true,
        }),
        { tweetFn, onDispatchSuccess, now: nextDay }
      );
      expect(nextDayRes.success).toBe(true);
      expect(sentTexts[1]).toContain(samplePayload.url);
    });

    it("filtra notícia fora da política de prioridade sem chamar tweetFn", async () => {
      setValidTwitterEnv();
      const tweetFn = vi.fn();

      const res = await sendToTwitter(
        { ...samplePayload, isRumor: true, reliabilityScore: 2 },
        undefined,
        buildEnabledSettings({
          twitter_priority_mode: "official_only",
          twitter_min_reliability: 4,
        }),
        { tweetFn }
      );

      expect(res.skipped).toBe(true);
      expect(res.skipReasonCode).toBe("TWITTER_PRIORITY_FILTERED");
      expect(tweetFn).not.toHaveBeenCalled();
    });
  });

  describe("Regressão .env.example", () => {
    it("não menciona 'plano Free' na configuração da X API", () => {
      const envExamplePath = path.resolve(process.cwd(), ".env.example");
      const content = fs.readFileSync(envExamplePath, "utf8");
      expect(content).not.toMatch(/plano Free/i);
      expect(content).toMatch(/Pay-Per-Use/i);
    });
  });
});
