import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "@/components/markdown-content";
import { splitContentForMidArticleAd } from "@/lib/utils/content-parser";
import { parseMarkdownBlocks } from "@/lib/utils/markdown-blocks";
import {
  classifyCommunitySentiment,
  extractCommunityPulseItems,
} from "@/lib/utils/community-pulse";
import type { Post } from "@/types/database";

describe("Markdown GFM & Community Pulse", () => {
  it("parses tables, ordered/unordered lists, code fences, and hr without losing structure", () => {
    const markdown = [
      "## Ficha Técnica",
      "",
      "| Campo | Valor |",
      "| :--- | ---: |",
      "| Plataformas | PS5, PC |",
      "| Nota | 92 |",
      "",
      "1. Primeiro passo",
      "2. Segundo passo",
      "",
      "- Item A",
      "- Item B",
      "",
      "```ts",
      "const fps = 120;",
      "```",
      "",
      "---",
    ].join("\n");

    const blocks = parseMarkdownBlocks(markdown);
    expect(blocks.some((b) => b.type === "table")).toBe(true);
    expect(blocks.some((b) => b.type === "ol")).toBe(true);
    expect(blocks.some((b) => b.type === "ul")).toBe(true);
    expect(blocks.some((b) => b.type === "code")).toBe(true);
    expect(blocks.some((b) => b.type === "hr")).toBe(true);

    const html = renderToStaticMarkup(React.createElement(MarkdownContent, { content: markdown }));
    expect(html).toContain("<table");
    expect(html).toContain("<ol");
    expect(html).toContain("<pre");
    expect(html).toContain("<hr");
  });

  it("sanitizes unsafe javascript: links when rendering Markdown", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, {
        content: "Clique [aqui](javascript:alert(1)) agora.",
      })
    );
    expect(html).not.toContain("javascript:");
  });

  it("splits content around mid-article ad without breaking tables or code blocks", () => {
    const article = [
      "Parágrafo um introdutório.",
      "",
      "| Col A | Col B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "Parágrafo dois contextual.",
      "",
      "Parágrafo três ponto de corte.",
      "",
      "Parágrafo quatro final.",
    ].join("\n");

    const split = splitContentForMidArticleAd(article, 3);
    expect(split.hasInserted).toBe(true);
    expect(split.beforeContent).toContain("| Col A | Col B |");
    expect(split.afterContent).toContain("Parágrafo quatro final.");
  });

  it("classifies community pulse qualitatively without fabricated percentages or mock defaults", () => {
    expect(classifyCommunitySentiment("Fortes críticas após adiamento.").tone).toBe("critical");
    expect(classifyCommunitySentiment("Opiniões divididas na comunidade.").tone).toBe("mixed");
    expect(classifyCommunitySentiment("Hype explosivo pelo trailer.").tone).toBe("hype");
    expect(classifyCommunitySentiment("Jogadores elogiaram a performance.").tone).toBe("positive");
    expect(classifyCommunitySentiment("Discussão ativa nos fóruns.").tone).toBe("discussion");

    const noSentimentPost: Post = {
      id: "p1",
      title: "Notícia neutra",
      slug: "noticia-neutra",
      tldr: [],
      content: "",
      excerpt: "",
      cover_image_url: null,
      cover_image_alt: null,
      category_id: "c1",
      source_id: "s1",
      source_original_url: "https://example.com",
      source_original_title: "Fonte",
      game_metadata: {},
      community_sentiment: null,
      status: "published",
      views_count: 0,
      published_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_rumor: false,
      reliability_score: 100,
      rumor_warning: null,
    };

    expect(extractCommunityPulseItems([noSentimentPost])).toEqual([]);

    const items = extractCommunityPulseItems([
      {
        ...noSentimentPost,
        id: "p2",
        slug: "jogo-x",
        title: "Estúdio X anuncia patch",
        community_sentiment: "Jogadores elogiaram o desempenho no PC.",
      },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].badgeLabel).not.toMatch(/\d+%/);
  });
});
