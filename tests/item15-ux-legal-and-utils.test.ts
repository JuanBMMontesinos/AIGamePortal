import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/utils";
import {
  getGameHubPostCounts,
  getRelatedPosts,
  sanitizeSearchQuery,
  searchPosts,
} from "@/lib/data/api";
import { MOCK_GAME_HUBS, MOCK_POSTS } from "@/lib/data/mock-news";

describe("Item 15 - Datas locais, Busca Pública, Notícias Relacionadas e Contagem de Hubs", () => {
  it("formata datas puras YYYY-MM-DD sem deslocar para o dia anterior em fusos UTC-3", () => {
    expect(formatDate("2026-10-15")).toBe("15 de outubro de 2026");
    expect(formatDate("2026-01-01")).toBe("1 de janeiro de 2026");
    expect(formatDate("invalid-date")).toBe("invalid-date");
  });

  it("sanitiza termos de busca e executa searchPosts paginado e filtrado por categoria", async () => {
    expect(sanitizeSearchQuery("GTA VI, (ps5)%*\\")).toBe("GTA VI ps5");

    const emptyRes = await searchPosts("   ,()%*  ");
    expect(emptyRes.total).toBe(0);
    expect(emptyRes.posts).toHaveLength(0);

    const samplePost = MOCK_POSTS[0];
    const keyword = samplePost.title.split(/\s+/).find((w) => w.length >= 4) || "Game";
    const found = await searchPosts(keyword, { limit: 10, page: 1 });
    expect(found.total).toBeGreaterThan(0);
    expect(found.posts.length).toBeGreaterThan(0);

    const catSlug = samplePost.categories?.slug;
    if (catSlug) {
      const scoped = await searchPosts(keyword, { categorySlug: catSlug, limit: 10 });
      expect(scoped.posts.every((p) => p.categories?.slug === catSlug)).toBe(true);
    }
  });

  it("prioriza o mesmo Game Hub e depois a mesma categoria em getRelatedPosts sem incluir o próprio post", async () => {
    const basePost = MOCK_POSTS[0];
    const related = await getRelatedPosts(basePost, 3);

    expect(related.length).toBeGreaterThan(0);
    expect(related.length).toBeLessThanOrEqual(3);
    expect(related.some((p) => p.id === basePost.id || p.slug === basePost.slug)).toBe(false);

    const uniqueIds = new Set(related.map((p) => p.id));
    expect(uniqueIds.size).toBe(related.length);

    if (basePost.category_id) {
      const sameCategoryCount = related.filter((p) => p.category_id === basePost.category_id).length;
      const totalMockSameCategory = MOCK_POSTS.filter(
        (p) => p.id !== basePost.id && p.category_id === basePost.category_id
      ).length;
      if (totalMockSameCategory > 0) {
        expect(sameCategoryCount).toBeGreaterThan(0);
      }
    }
  });

  it("calcula contagem real de matérias por Game Hub em getGameHubPostCounts", async () => {
    const counts = await getGameHubPostCounts(MOCK_GAME_HUBS);
    expect(Object.keys(counts).length).toBe(MOCK_GAME_HUBS.length);
    const totalCounted = Object.values(counts).reduce((acc, n) => acc + n, 0);
    expect(totalCounted).toBeGreaterThan(0);
  });
});
