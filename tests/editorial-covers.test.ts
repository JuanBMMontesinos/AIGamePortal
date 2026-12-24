import { afterEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  buildGameArtworkSearchQueries,
  FALLBACK_COVERS_BY_CATEGORY,
  getFallbackCoverForCategory,
  isAiGeneratedCoverUrl,
  isArtworkNameMatch,
  isOfficialOrSafeCoverHost,
  isUnsplashFallbackUrl,
  resolveEditorialCover,
} from "../lib/services/cover-resolver";
import {
  buildEditorialCoverPrompt,
  DEFAULT_MAX_AI_COVERS_PER_DAY,
  extractGeneratedImageBase64,
  generateAndUploadEditorialCover,
  getMaxAiCoversPerDay,
  normalizeGeneratedCoverBuffer,
} from "../lib/services/ai-cover-generator";
import {
  buildCoverObjectKey,
  resolveConfiguredR2CoverOrigins,
  resolveR2CoversConfig,
} from "../lib/services/r2-storage";
import { GeminiPool } from "../lib/services/gemini-pool";
import { isValidImageUrl } from "../lib/utils";

const OFFICE_STOCK_IDS = [
  "photo-1551836022-d5d88e9218df",
  "photo-1522071820081-009f0129c71c",
];

describe("Editorial Covers — Official Artwork Matcher, Curated Fallbacks, R2 & Nano Banana", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of [
      "GEMINI_IMAGE_API_KEY",
      "GEMINI_IMAGE_API_KEYS",
      "GEMINI_API_KEY",
      "GEMINI_API_KEYS",
      "MAX_AI_COVERS_PER_DAY",
      "R2_ACCOUNT_ID",
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
      "R2_BUCKET_NAME",
      "R2_PUBLIC_BASE_URL",
      "R2_COVERS_BUCKET_NAME",
      "R2_COVERS_PUBLIC_BASE_URL",
      "NEXT_PUBLIC_R2_COVERS_BASE_URL",
    ]) {
      if (originalEnv[key] !== undefined) {
        process.env[key] = originalEnv[key];
      } else {
        delete process.env[key];
      }
    }
  });

  it("expands acronyms and strips editorial suffixes in buildGameArtworkSearchQueries", () => {
    const kotorQueries = buildGameArtworkSearchQueries("Star Wars KOTOR 2 Remake");
    expect(kotorQueries[0]).toBe("Star Wars Knights of the Old Republic 2");
    expect(kotorQueries).toContain("Star Wars KOTOR 2 Remake");

    const gtaQueries = buildGameArtworkSearchQueries("GTA 5 Next-Gen Update");
    expect(gtaQueries[0]).toBe("Grand Theft Auto 5");

    const reQueries = buildGameArtworkSearchQueries("RE4 Remake");
    expect(reQueries[0]).toBe("Resident Evil 4");
  });

  it("matches KOTOR 2 / subtitled official titles in isArtworkNameMatch while blocking wrong ordinals and spin-offs", () => {
    expect(
      isArtworkNameMatch(
        "Star Wars Knights of the Old Republic 2",
        "STAR WARS™ Knights of the Old Republic™ II - The Sith Lords"
      )
    ).toBe(true);
    expect(
      isArtworkNameMatch(
        "The Legend of Zelda Majora's Mask",
        "The Legend of Zelda: Majora's Mask 3D"
      )
    ).toBe(true);

    // Proteções estritas preservadas
    expect(isArtworkNameMatch("Halo 5", "Halo 3")).toBe(false);
    expect(isArtworkNameMatch("GTA 6", "Grand Theft Auto V")).toBe(false);
    expect(isArtworkNameMatch("Halo", "Halo: Reach")).toBe(false);
    expect(isArtworkNameMatch("The Game Awards", "The Game Awards 2026")).toBe(false);
  });

  it("provides >= 6 distinct gaming fallback covers per category with zero corporate office photos and anti-repetition", () => {
    const categories = Object.keys(FALLBACK_COVERS_BY_CATEGORY);
    expect(categories).toEqual(
      expect.arrayContaining([
        "playstation",
        "xbox",
        "nintendo",
        "pc-gaming",
        "hardware",
        "industria",
        "geral",
      ])
    );

    const allUrls: string[] = [];
    for (const cat of categories) {
      const urls = FALLBACK_COVERS_BY_CATEGORY[cat];
      expect(urls.length).toBeGreaterThanOrEqual(6);
      expect(new Set(urls).size).toBe(urls.length);
      for (const url of urls) {
        expect(isValidImageUrl(url)).toBe(true);
        for (const officeId of OFFICE_STOCK_IDS) {
          expect(url).not.toContain(officeId);
        }
        allUrls.push(url);
      }
    }

    // Sem duplicatas entre categorias
    expect(new Set(allUrls).size).toBe(allUrls.length);

    // Anti-repetição: evita URLs já presentes nos posts recentes
    const industriaPool = FALLBACK_COVERS_BY_CATEGORY.industria;
    const recent = industriaPool.slice(0, industriaPool.length - 1);
    const chosen = getFallbackCoverForCategory("industria", "Qualquer título", recent);
    expect(chosen).toBe(industriaPool[industriaPool.length - 1]);
  });

  it("recognizes first-party R2 covers as safe/official and detects AI covers vs Unsplash fallbacks", () => {
    const aiUrl = "https://podcast.madebyaigames.work/covers/2026/12/kotor-2-remake-a1b2c3.jpg";
    const mediaUrl = "https://media.madebyaigames.work/covers/2026/12/assinaturas-games-f0e1d2.jpg";
    const legacyAiUrl = "https://podcast.madebyai.work/covers/2026/12/kotor-2-remake-a1b2c3.jpg";
    const legacyMediaUrl = "https://media.madebyai.work/covers/2026/12/assinaturas-games-f0e1d2.jpg";

    expect(isValidImageUrl(aiUrl)).toBe(true);
    expect(isValidImageUrl(mediaUrl)).toBe(true);
    expect(isValidImageUrl(legacyAiUrl)).toBe(true);
    expect(isValidImageUrl(legacyMediaUrl)).toBe(true);
    expect(isOfficialOrSafeCoverHost(aiUrl)).toBe(true);
    expect(isOfficialOrSafeCoverHost(legacyAiUrl)).toBe(true);
    expect(isAiGeneratedCoverUrl(aiUrl)).toBe(true);
    expect(isAiGeneratedCoverUrl(mediaUrl)).toBe(true);
    expect(isAiGeneratedCoverUrl(legacyAiUrl)).toBe(true);
    expect(isAiGeneratedCoverUrl(legacyMediaUrl)).toBe(true);
    expect(isAiGeneratedCoverUrl("https://podcast.madebyaigames.work/episodes/2026/12/ep.mp3")).toBe(
      false
    );
    expect(isUnsplashFallbackUrl(aiUrl)).toBe(false);
    expect(
      isUnsplashFallbackUrl(
        "https://images.unsplash.com/photo-1542751110-97427bbecf20?q=80&w=1200&auto=format&fit=crop"
      )
    ).toBe(true);
  });

  it("resolves R2 covers config with dedicated override and fallback to podcast R2 bucket", () => {
    const fallbackCfg = resolveR2CoversConfig({
      R2_ACCOUNT_ID: "acc123",
      R2_ACCESS_KEY_ID: "key123",
      R2_SECRET_ACCESS_KEY: "sec123",
      R2_BUCKET_NAME: "madebyaigames-podcast",
      R2_PUBLIC_BASE_URL: "https://podcast.madebyaigames.work",
    } as unknown as NodeJS.ProcessEnv);
    expect(fallbackCfg.isConfigured).toBe(true);
    expect(fallbackCfg.bucketName).toBe("madebyaigames-podcast");
    expect(fallbackCfg.publicBaseUrl).toBe("https://podcast.madebyaigames.work");

    const dedicatedCfg = resolveR2CoversConfig({
      R2_ACCOUNT_ID: "acc123",
      R2_ACCESS_KEY_ID: "key123",
      R2_SECRET_ACCESS_KEY: "sec123",
      R2_BUCKET_NAME: "madebyaigames-podcast",
      R2_PUBLIC_BASE_URL: "https://podcast.madebyaigames.work",
      R2_COVERS_BUCKET_NAME: "madebyaigames-media",
      R2_COVERS_PUBLIC_BASE_URL: "https://media.madebyaigames.work",
    } as unknown as NodeJS.ProcessEnv);
    expect(dedicatedCfg.isConfigured).toBe(true);
    expect(dedicatedCfg.bucketName).toBe("madebyaigames-media");
    expect(dedicatedCfg.publicBaseUrl).toBe("https://media.madebyaigames.work");

    const objKey = buildCoverObjectKey(
      "Remake de Star Wars KOTOR 2!",
      "jpg",
      "ab12cd",
      new Date("2026-12-23T12:00:00Z")
    );
    expect(objKey).toBe("covers/2026/12/remake-de-star-wars-kotor-2-ab12cd.jpg");

    const origins = resolveConfiguredR2CoverOrigins({
      R2_COVERS_PUBLIC_BASE_URL: "https://media.madebyaigames.work/path",
      R2_PUBLIC_BASE_URL: "https://podcast.madebyaigames.work",
    } as unknown as NodeJS.ProcessEnv);
    expect(origins).toEqual(["https://media.madebyaigames.work", "https://podcast.madebyaigames.work"]);
  });

  it("strictly isolates Paid Tier image keys from Free Tier text keys in GeminiPool.fromImageKeysOrEnv", async () => {
    delete process.env.GEMINI_IMAGE_API_KEY;
    delete process.env.GEMINI_IMAGE_API_KEYS;
    process.env.GEMINI_API_KEY = "AIzaSyFreeTierKeyShouldNeverBeUsedForImages123";
    process.env.GEMINI_API_KEYS = "AIzaSyAnotherFreeTierKeyShouldNeverBeUsed456";

    const emptyPool = await GeminiPool.fromImageKeysOrEnv(null);
    expect(emptyPool).toBeNull();

    process.env.GEMINI_IMAGE_API_KEY = "AIzaSyPaidTierDedicatedImageKey999999";
    const imagePool = await GeminiPool.fromImageKeysOrEnv(null);
    expect(imagePool).not.toBeNull();
    expect(imagePool!.size).toBe(1);
    expect(imagePool!.getStatus().keys[0].supportsImageGeneration).toBe(true);
  });

  it("builds safe editorial art prompts without text/logos/real faces and normalizes image buffers to >=1200px sRGB JPEG", async () => {
    const prompt = buildEditorialCoverPrompt({
      title: "O Futuro dos Serviços de Assinatura nos Games",
      excerpt: "Debate sobre Game Pass, PS Plus e modelos de distribuição digital.",
      categorySlug: "industria",
    });

    expect(prompt).toContain("ZERO text");
    expect(prompt).toContain("ZERO logos");
    expect(prompt).toContain("ZERO recognizable real-world human faces");
    expect(prompt).toContain("ZERO corporate office meetings");
    expect(prompt).toContain("16:9");

    // Cria PNG pequeno 640x360 com canal alfa e valida conversão + upscale para >=1200px JPEG sRGB
    const smallPng = await sharp({
      create: {
        width: 640,
        height: 360,
        channels: 4,
        background: { r: 80, g: 30, b: 140, alpha: 0.7 },
      },
    })
      .png()
      .toBuffer();

    const normalized = await normalizeGeneratedCoverBuffer(smallPng);
    expect(normalized.width).toBeGreaterThanOrEqual(1200);
    expect(normalized.height).toBeGreaterThanOrEqual(630);
    const meta = await sharp(normalized.buffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.channels).toBe(3);

    // Extração resiliente de output_image e steps
    expect(extractGeneratedImageBase64({ output_image: { data: "abc123" } })).toBe("abc123");
    expect(
      extractGeneratedImageBase64({
        steps: [{ type: "model_output", content: [{ type: "image", data: "xyz789" }] }],
      })
    ).toBe("xyz789");
  });

  it("enforces MAX_AI_COVERS_PER_DAY and degrades gracefully when Paid key or R2 is absent", async () => {
    expect(getMaxAiCoversPerDay({} as unknown as NodeJS.ProcessEnv)).toBe(DEFAULT_MAX_AI_COVERS_PER_DAY);
    expect(getMaxAiCoversPerDay({ MAX_AI_COVERS_PER_DAY: "15" } as unknown as NodeJS.ProcessEnv)).toBe(15);
    expect(getMaxAiCoversPerDay({ MAX_AI_COVERS_PER_DAY: "0" } as unknown as NodeJS.ProcessEnv)).toBe(0);

    const capped = await generateAndUploadEditorialCover({
      slug: "teste-cota",
      promptInput: { title: "Teste de Cota" },
      generatedTodayCount: 10,
      maxPerDay: 10,
      imagePool: null,
    });
    expect(capped.ok).toBe(false);
    expect(capped.reason).toBe("daily_cap_reached");

    const noKey = await generateAndUploadEditorialCover({
      slug: "teste-sem-chave",
      promptInput: { title: "Teste Sem Chave" },
      generatedTodayCount: 0,
      maxPerDay: 10,
      imagePool: null,
    });
    expect(noKey.ok).toBe(false);
    expect(noKey.reason).toBe("no_paid_image_key");
  });

  it("executes the 5-tier hybrid cascade in resolveEditorialCover in exact priority order", async () => {
    // 1. Press kit oficial vence tudo
    const pressRes = await resolveEditorialCover({
      slug: "ps-blog-news",
      title: "Anúncio PlayStation",
      categorySlug: "playstation",
      scrapedImageUrl: "https://blog.playstation.com/tachyon/2026/12/hero.jpg",
      allowAi: true,
    });
    expect(pressRes.source).toBe("press_kit");

    // 2. Imprensa terceira é ignorada -> tenta RAWG/Steam oficial
    const artworkRes = await resolveEditorialCover({
      slug: "kotor-2-remake",
      title: "Remake de Star Wars KOTOR 2",
      categorySlug: "industria",
      scrapedImageUrl: "https://assets-prd.ignimgs.com/2026/12/ign.jpg",
      gameMetadata: { game_name: "Star Wars KOTOR 2 Remake" },
      artworkFetcher: async () => ({
        url: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/208580/library_hero.jpg",
        source: "steam",
      }),
      allowAi: true,
    });
    expect(artworkRes.source).toBe("steam");
    expect(artworkRes.url).toContain("steamstatic.com");

    // 3. Sem artwork oficial -> tenta Hub não-Unsplash
    const hubRes = await resolveEditorialCover({
      slug: "elden-ring-update",
      title: "Novidade Elden Ring",
      categorySlug: "geral",
      artworkFetcher: async () => null,
      hub: {
        name: "Elden Ring",
        banner_image_url: "https://media.rawg.io/media/games/elden-ring.jpg",
        cover_image_url: "https://media.rawg.io/media/games/elden-ring.jpg",
      },
      imageProber: async () => ({ ok: true, status: 200, contentType: "image/jpeg", width: 1280 }),
      allowAi: true,
    });
    expect(hubRes.source).toBe("hub");

    // 4. Sem press kit/RAWG/Steam/Hub -> chama Nano Banana + R2
    const aiRes = await resolveEditorialCover({
      slug: "futuro-assinaturas",
      title: "O Futuro dos Serviços de Assinatura nos Games",
      categorySlug: "industria",
      artworkFetcher: async () => null,
      aiGenerator: async () => ({
        ok: true,
        url: "https://podcast.madebyaigames.work/covers/2026/12/futuro-assinaturas-abc123.jpg",
        modelUsed: "gemini-nano-banana-2.1",
      }),
      allowAi: true,
    });
    expect(aiRes.source).toBe("ai_generated");
    expect(aiRes.modelUsed).toBe("gemini-nano-banana-2.1");

    // 5. Se IA indisponível -> cai no fallback gamer curado com anti-repetição
    const fallbackRes = await resolveEditorialCover({
      slug: "debate-industria",
      title: "Debate sobre a Indústria de Games",
      categorySlug: "industria",
      artworkFetcher: async () => null,
      aiGenerator: async () => ({ ok: false, reason: "no_paid_image_key" }),
      allowAi: true,
    });
    expect(fallbackRes.source).toBe("fallback");
    expect(fallbackRes.skippedAiReason).toBe("no_paid_image_key");
    for (const officeId of OFFICE_STOCK_IDS) {
      expect(fallbackRes.url).not.toContain(officeId);
    }
  });
});
