import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  buildEpisodeObjectKey,
  resolveConfiguredR2MediaOrigin,
  resolveR2Config,
} from "@/lib/services/r2-storage";
import {
  formatPodcastDuration,
  getPublicPodcastShowMeta,
  isValidSpotifyPodcastUrl,
  normalizeLegacyPodcastUrl,
  rewriteLegacyPortalLinks,
} from "@/lib/data/podcast";
import {
  buildShowNotesMarkdown,
  getBrtDateKey,
  rankAndSelectPodcastArticles,
  slugifyPodcastTitle,
  validatePodcastScriptBlocks,
} from "@/lib/services/podcast-generator";
import { resolveSpotifyPodcastUrl } from "@/lib/constants/socials";
import { buildPodcastSocialCopy } from "@/lib/services/social-publisher";
import { buildPodcastRssXml } from "@/lib/services/podcast-rss";
import {
  buildPodcastEpisodeGraph,
  buildPodcastSeriesGraph,
} from "@/lib/seo/structured-data";
import { GET as adminPodcastGet } from "@/app/api/admin/podcast/route";
import type { PodcastEpisode, Post } from "@/types/database";

function makePost(overrides: Partial<Post> & { id: string; title: string; slug: string }): Post {
  return {
    tldr: ["Ponto factual 1", "Ponto factual 2"],
    content: "Conteúdo editorial.",
    excerpt: "Resumo curto.",
    cover_image_url: "https://example.com/cover.jpg",
    cover_image_alt: "Capa",
    category_id: "cat-1",
    source_id: "src-1",
    source_original_url: "https://example.com/original",
    source_original_title: "Original",
    game_metadata: {},
    community_sentiment: null,
    status: "published",
    views_count: 100,
    published_at: "2026-12-19T15:00:00Z",
    created_at: "2026-12-19T15:00:00Z",
    updated_at: "2026-12-19T15:00:00Z",
    is_rumor: false,
    reliability_score: 5,
    rumor_warning: null,
    categories: { id: "cat-1", name: "PlayStation", slug: "playstation", created_at: "2026-01-01T00:00:00Z" },
    sources: { id: "src-1", name: "PlayStation Blog", feed_url: "https://example.com/feed", website_url: "https://example.com", is_active: true, created_at: "2026-01-01T00:00:00Z" },
    ...overrides,
  };
}

function makeEpisode(overrides?: Partial<PodcastEpisode>): PodcastEpisode {
  return {
    id: "ep-uuid-1",
    episode_number: 1,
    edition_date: "2026-12-19",
    title: "PlayStation & Xbox: resumo de sábado",
    slug: "edicao-2026-12-19-playstation-xbox",
    summary: "Destaques de PS5, Game Pass & lançamentos <2026>.",
    show_notes_markdown: "## Destaques\n- [Matéria](https://madebyaigames.work/noticias/teste) — resumo",
    script_json: [],
    source_post_ids: ["p1"],
    audio_url: "https://podcast.madebyaigames.work/episodes/2026/12/ep-1.mp3",
    audio_object_key: "episodes/2026/12/ep-1.mp3",
    audio_size_bytes: 5_242_880,
    duration_seconds: 425,
    cover_image_url: "https://madebyaigames.work/podcast-cover.jpg",
    spotify_episode_url: "https://open.spotify.com/episode/abc123XYZ",
    status: "published",
    published_at: "2026-12-19T22:00:00Z",
    tts_model: "gemini-3.8-flash-tts",
    script_model: "gemini-3.8-flash",
    plays_count: 0,
    created_at: "2026-12-19T22:00:00Z",
    updated_at: "2026-12-19T22:00:00Z",
    ...overrides,
  };
}

describe("Cloudflare R2 storage helpers", () => {
  it("rejeita placeholders e URL HTTP insegura em R2_PUBLIC_BASE_URL", () => {
    const config = resolveR2Config({
      NODE_ENV: "test",
      R2_ACCOUNT_ID: "your-r2-account",
      R2_ACCESS_KEY_ID: "valid-key",
      R2_SECRET_ACCESS_KEY: "valid-secret",
      R2_BUCKET_NAME: "madebyaigames-podcast",
      R2_PUBLIC_BASE_URL: "http://podcast.madebyaigames.work",
    });

    expect(config.isConfigured).toBe(false);
    expect(config.missingFields).toContain("R2_ACCOUNT_ID");
    expect(config.invalidFields).toContain("R2_PUBLIC_BASE_URL");
    expect(resolveConfiguredR2MediaOrigin({ NODE_ENV: "test", R2_PUBLIC_BASE_URL: "http://inseguro.com" })).toBeNull();
  });

  it("aceita configuração válida HTTPS e extrai origin", () => {
    const config = resolveR2Config({
      NODE_ENV: "test",
      R2_ACCOUNT_ID: "acc123456",
      R2_ACCESS_KEY_ID: "ak123456",
      R2_SECRET_ACCESS_KEY: "sk123456",
      R2_BUCKET_NAME: "madebyaigames-podcast",
      R2_PUBLIC_BASE_URL: "https://podcast.madebyaigames.work/",
    });

    expect(config.isConfigured).toBe(true);
    expect(config.publicBaseUrl).toBe("https://podcast.madebyaigames.work");
    expect(
      resolveConfiguredR2MediaOrigin({
        NODE_ENV: "test",
        R2_PUBLIC_BASE_URL: "https://podcast.madebyaigames.work/prefix",
      })
    ).toBe("https://podcast.madebyaigames.work");
  });

  it("gera chaves imutáveis únicas para evitar cache travado no Spotify", () => {
    const k1 = buildEpisodeObjectKey("2026-12-19", "Edição Especial PS5!", "mp3", "aaa111");
    const k2 = buildEpisodeObjectKey("2026-12-19", "Edição Especial PS5!", "mp3", "bbb222");
    expect(k1).toBe("episodes/2026/12/2026-12-19-edicao-especial-ps5-aaa111.mp3");
    expect(k1).not.toBe(k2);
  });
});

describe("Validação de URLs Spotify e formatação", () => {
  it("valida apenas URLs HTTPS de show/episode em open.spotify.com", () => {
    expect(isValidSpotifyPodcastUrl("https://open.spotify.com/show/12345AbCdEf")).toBe(true);
    expect(isValidSpotifyPodcastUrl("https://open.spotify.com/intl-pt/episode/987xyz")).toBe(true);
    expect(isValidSpotifyPodcastUrl("http://open.spotify.com/show/12345")).toBe(false);
    expect(isValidSpotifyPodcastUrl("https://evil.com/show/12345")).toBe(false);
    expect(isValidSpotifyPodcastUrl("javascript:alert(1)")).toBe(false);
    expect(resolveSpotifyPodcastUrl("")).toBe("/podcast");
    expect(resolveSpotifyPodcastUrl("https://evil.com/show/123")).toBe("/podcast");
    expect(resolveSpotifyPodcastUrl("https://open.spotify.com/show/12345AbCdEf")).toBe(
      "https://open.spotify.com/show/12345AbCdEf"
    );
  });

  it("formata durações em clock e itunes HH:MM:SS", () => {
    expect(formatPodcastDuration(425, "clock")).toBe("7:05");
    expect(formatPodcastDuration(425, "itunes")).toBe("00:07:05");
    expect(formatPodcastDuration(3723, "itunes")).toBe("01:02:03");
  });
});

describe("Seleção de notícias e validação de roteiro", () => {
  it("prioriza confiabilidade e diversidade de categoria", () => {
    const posts: Post[] = [
      makePost({ id: "p1", title: "PS5 1", slug: "ps5-1", reliability_score: 5, views_count: 900 }),
      makePost({ id: "p2", title: "PS5 2", slug: "ps5-2", reliability_score: 5, views_count: 850 }),
      makePost({ id: "p3", title: "PS5 3", slug: "ps5-3", reliability_score: 5, views_count: 800 }),
      makePost({
        id: "p4",
        title: "Xbox Game Pass",
        slug: "xbox-gp",
        reliability_score: 5,
        views_count: 400,
        categories: { id: "cat-2", name: "Xbox", slug: "xbox", created_at: "2026-01-01T00:00:00Z" },
      }),
    ];

    const selected = rankAndSelectPodcastArticles(posts, { maxArticles: 3 });
    expect(selected.map((p) => p.id)).toEqual(["p1", "p2", "p4"]);
  });

  it("valida turnos multi-speaker e sanitiza speakers desconhecidos", () => {
    const blocks = validatePodcastScriptBlocks(
      [
        {
          id: "abertura",
          heading: "Abertura",
          turns: [
            { speaker: "Lucas", style: "upbeat", text: "Fala galera!" },
            { speaker: "Maya", style: "warm", text: "Tudo certo por aí?" },
            { speaker: "Desconhecido", style: "", text: "Vamos às notícias." },
            { speaker: "Maya", style: "analytical", text: "Hoje o dia foi cheio." },
            { speaker: "Lucas", style: "", text: "   " },
          ],
        },
      ],
      ["Lucas", "Maya"]
    );

    expect(blocks[0].turns).toHaveLength(4);
    expect(blocks[0].turns[2].speaker).toBe("Lucas");
  });

  it("calcula data BRT, slug e show notes corretamente", () => {
    expect(getBrtDateKey(new Date("2026-12-20T01:30:00Z"))).toBe("2026-12-19");
    expect(slugifyPodcastTitle("2026-12-19", "State of Play & Switch 2!")).toBe(
      "edicao-2026-12-19-state-of-play-switch-2"
    );
    const notes = buildShowNotesMarkdown(
      [
        {
          id: "1",
          title: "Rumor sobre novo console",
          slug: "rumor-console",
          categoryName: "Geral",
          categorySlug: "geral",
          tldr: ["Vazamento não confirmado"],
          excerpt: "",
          isRumor: true,
          reliabilityScore: 2,
          viewsCount: 10,
          publishedAt: "2026-12-19T12:00:00Z",
          url: "https://madebyaigames.work/noticias/rumor-console",
          sourceName: "Fórum",
        },
      ],
      "Resumo do episódio.",
      "Made By AI Games Diário"
    );
    expect(notes).toContain("**[Rumor]**");
    expect(notes).toContain("https://madebyaigames.work/noticias/rumor-console");
    expect(notes).toContain("inteligência artificial");
  });
});

describe("Feed RSS /podcast.xml e JSON-LD", () => {
  it("escapa XML, inclui tags itunes e omite episódios draft/archived", () => {
    const showMeta = getPublicPodcastShowMeta({
      title: "Made By AI Games & Podcast",
      spotifyShowUrl: "https://open.spotify.com/show/12345AbCdEf",
    });
    const xml = buildPodcastRssXml({
      showMeta,
      episodes: [
        makeEpisode({ id: "pub-1", status: "published" }),
        makeEpisode({ id: "draft-1", status: "draft", title: "Não pode aparecer" }),
        makeEpisode({ id: "arch-1", status: "archived", title: "Arquivado" }),
      ],
    });

    expect(xml).toContain("Made By AI Games &amp; Podcast");
    expect(xml).toContain('length="5242880" type="audio/mpeg"');
    expect(xml).toContain("<itunes:duration>00:07:05</itunes:duration>");
    expect(xml).toContain("<itunes:explicit>false</itunes:explicit>");
    expect(xml).toContain('<guid isPermaLink="false">pub-1</guid>');
    expect(xml).toContain("lançamentos &lt;2026&gt;");
    expect(xml).not.toContain("Não pode aparecer");
    expect(xml).not.toContain("Arquivado");

    const seriesGraph = buildPodcastSeriesGraph(showMeta, [makeEpisode()]);
    const epGraph = buildPodcastEpisodeGraph(showMeta, makeEpisode());
    expect(seriesGraph["@graph"][0]["@type"]).toBe("PodcastSeries");
    expect(epGraph["@graph"][0]["@type"]).toBe("PodcastEpisode");
  });

  it("normaliza URLs e links legados de madebyai.work em capas, show notes e RSS", () => {
    expect(
      normalizeLegacyPodcastUrl(
        "https://madebyai.work/podcast-cover.jpg",
        "https://madebyaigames.work"
      )
    ).toBe("https://madebyaigames.work/podcast-cover.jpg");
    expect(
      normalizeLegacyPodcastUrl(
        "http://www.madebyai.work/podcast-cover.jpg?v=2",
        "https://madebyaigames.work/"
      )
    ).toBe("https://madebyaigames.work/podcast-cover.jpg?v=2");
    expect(
      normalizeLegacyPodcastUrl(
        "https://madebyaigames.work/podcast-cover.jpg",
        "https://madebyaigames.work"
      )
    ).toBe("https://madebyaigames.work/podcast-cover.jpg");
    expect(
      normalizeLegacyPodcastUrl(
        "https://cdn.example.com/cover.jpg",
        "https://madebyaigames.work"
      )
    ).toBe("https://cdn.example.com/cover.jpg");

    const rewritten = rewriteLegacyPortalLinks(
      "- [Silksong](https://madebyai.work/noticias/silksong) e [Portal](http://www.madebyai.work/podcast) e https://example.com/ok",
      "https://madebyaigames.work"
    );
    expect(rewritten).toContain("https://madebyaigames.work/noticias/silksong");
    expect(rewritten).toContain("https://madebyaigames.work/podcast");
    expect(rewritten).toContain("https://example.com/ok");
    expect(rewritten).not.toContain("madebyai.work");

    const showMeta = getPublicPodcastShowMeta({
      coverImageUrl: "https://madebyai.work/podcast-cover.jpg",
    });
    expect(showMeta.coverImageUrl).toBe("https://madebyaigames.work/podcast-cover.jpg");

    const xml = buildPodcastRssXml({
      showMeta,
      episodes: [
        makeEpisode({
          id: "ep-legacy-5",
          episode_number: 5,
          cover_image_url: "https://madebyai.work/podcast-cover.jpg",
          show_notes_markdown:
            "## Notícias\n- [Patch Silksong](https://madebyai.work/noticias/silksong) — correções",
        }),
      ],
    });

    expect(xml).toContain('<itunes:image href="https://madebyaigames.work/podcast-cover.jpg" />');
    expect(xml).toContain('href="https://madebyaigames.work/noticias/silksong"');
    expect(xml).not.toContain("madebyai.work");
  });
});

describe("Copy cross-post e guarda de segurança admin", () => {
  it("gera copy de podcast respeitando limite de 280 chars no X com e sem URL", () => {
    const withUrl = buildPodcastSocialCopy(
      {
        episodeNumber: 42,
        title: "Um título bem longo sobre PlayStation 5 Pro, Xbox Game Pass, Nintendo Switch 2 e novos jogos AAA no Brasil em 2026",
        slug: "ep-42",
        url: "https://madebyaigames.work/podcast/ep-42",
        summary: "Resumo completo.",
        highlights: ["Destaque 1 bem detalhado para o ouvinte acompanhar", "Destaque 2 relevante"],
        durationFormatted: "7:05",
        spotifyUrl: "https://open.spotify.com/show/12345AbCdEf",
      },
      { twitterIncludeUrl: true }
    );
    const withoutUrl = buildPodcastSocialCopy(
      {
        episodeNumber: 42,
        title: "Resumo gamer do dia",
        slug: "ep-42",
        url: "https://madebyaigames.work/podcast/ep-42",
        summary: "Resumo completo.",
        highlights: ["Destaque 1"],
        durationFormatted: "7:05",
        spotifyUrl: "https://open.spotify.com/show/12345AbCdEf",
      },
      { twitterIncludeUrl: false }
    );

    const normalizedLen = withUrl.twitter.replace(
      "https://madebyaigames.work/podcast/ep-42",
      "x".repeat(23)
    ).length;
    expect(normalizedLen).toBeLessThanOrEqual(280);
    expect(withoutUrl.twitter).not.toContain("http");
    expect(withUrl.telegram).toContain("Ouvir no Spotify");
    expect(withUrl.facebook).toContain("https://open.spotify.com/show/12345AbCdEf");
  });

  it("bloqueia GET /api/admin/podcast sem sessão admin (HTTP 401)", async () => {
    vi.stubEnv("ADMIN_SECRET_KEY", "super-secret-test-key-1234567890");
    try {
      const req = new NextRequest("http://localhost:3000/api/admin/podcast");
      const res = await adminPodcastGet(req);
      expect(res.status).toBe(401);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
