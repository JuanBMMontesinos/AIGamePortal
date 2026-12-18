import { createServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { Category, GameHub, Post } from "@/types/database";
import { MOCK_CATEGORIES, MOCK_GAME_HUBS, MOCK_POSTS } from "./mock-news";

export async function getCategories(): Promise<Category[]> {
  if (!isSupabaseConfigured) {
    return MOCK_CATEGORIES;
  }

  try {
    const supabase = createServerClient();
    if (!supabase) return MOCK_CATEGORIES;

    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("name", { ascending: true });

    if (error || !data || data.length === 0) {
      return MOCK_CATEGORIES;
    }

    return data as Category[];
  } catch {
    return MOCK_CATEGORIES;
  }
}

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  const categories = await getCategories();
  return categories.find((c) => c.slug === slug) || null;
}

export interface PaginatedPosts {
  posts: Post[];
  total: number;
  totalPages: number;
  currentPage: number;
  limit: number;
}

export interface PaginatedCategoryPosts {
  category: Category | null;
  posts: Post[];
  total: number;
  totalPages: number;
  currentPage: number;
  limit: number;
}

export async function getPaginatedLatestPosts(
  page: number = 1,
  limit: number = 10
): Promise<PaginatedPosts> {
  const safePage = Math.max(1, Math.floor(page) || 1);
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 10));
  const offset = (safePage - 1) * safeLimit;

  if (!isSupabaseConfigured) {
    const total = MOCK_POSTS.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const posts = MOCK_POSTS.slice(offset, offset + safeLimit);
    return {
      posts,
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      const total = MOCK_POSTS.length;
      const totalPages = Math.max(1, Math.ceil(total / safeLimit));
      return {
        posts: MOCK_POSTS.slice(offset, offset + safeLimit),
        total,
        totalPages,
        currentPage: safePage,
        limit: safeLimit,
      };
    }

    const { data, count, error } = await supabase
      .from("posts")
      .select(
        `
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `,
        { count: "exact" }
      )
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(offset, offset + safeLimit - 1);

    if (error || !data) {
      const total = MOCK_POSTS.length;
      const totalPages = Math.max(1, Math.ceil(total / safeLimit));
      return {
        posts: MOCK_POSTS.slice(offset, offset + safeLimit),
        total,
        totalPages,
        currentPage: safePage,
        limit: safeLimit,
      };
    }

    const total = count ?? data.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));

    return {
      posts: data as Post[],
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  } catch {
    const total = MOCK_POSTS.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    return {
      posts: MOCK_POSTS.slice(offset, offset + safeLimit),
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  }
}

export const HOME_GRID_PAGE_SIZE = 14;

export interface HomeFeedPaginationWindow {
  safePage: number;
  safeGridSize: number;
  offset: number;
  fetchCount: number;
  totalPages: number;
}

/**
 * Calcula janela de paginação da Home mantendo o Hero da Página 1 fora da contagem
 * da grade de 2 colunas (1 Hero + gridSize na Página 1; gridSize nas páginas 2+).
 */
export function computeHomeFeedPagination(
  page: number,
  total: number,
  gridSize: number = HOME_GRID_PAGE_SIZE
): HomeFeedPaginationWindow {
  const safePage = Math.max(1, Math.floor(page) || 1);
  const safeGridSize = Math.max(2, Math.min(100, Math.floor(gridSize) || HOME_GRID_PAGE_SIZE));
  const offset = safePage === 1 ? 0 : 1 + (safePage - 1) * safeGridSize;
  const fetchCount = safePage === 1 ? safeGridSize + 1 : safeGridSize;
  const safeTotal = Math.max(0, Math.floor(total) || 0);
  const totalPages =
    safeTotal <= 1 ? 1 : Math.max(1, Math.ceil((safeTotal - 1) / safeGridSize));

  return {
    safePage,
    safeGridSize,
    offset,
    fetchCount,
    totalPages,
  };
}

export async function getHomeFeedPage(
  page: number = 1,
  gridSize: number = HOME_GRID_PAGE_SIZE
): Promise<PaginatedPosts> {
  const window = computeHomeFeedPagination(page, 0, gridSize);

  if (!isSupabaseConfigured) {
    const mockWindow = computeHomeFeedPagination(page, MOCK_POSTS.length, gridSize);
    return {
      posts: MOCK_POSTS.slice(mockWindow.offset, mockWindow.offset + mockWindow.fetchCount),
      total: MOCK_POSTS.length,
      totalPages: mockWindow.totalPages,
      currentPage: mockWindow.safePage,
      limit: mockWindow.safeGridSize,
    };
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      const mockWindow = computeHomeFeedPagination(page, MOCK_POSTS.length, gridSize);
      return {
        posts: MOCK_POSTS.slice(mockWindow.offset, mockWindow.offset + mockWindow.fetchCount),
        total: MOCK_POSTS.length,
        totalPages: mockWindow.totalPages,
        currentPage: mockWindow.safePage,
        limit: mockWindow.safeGridSize,
      };
    }

    const { data, count, error } = await supabase
      .from("posts")
      .select(
        `
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `,
        { count: "exact" }
      )
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(window.offset, window.offset + window.fetchCount - 1);

    if (error || !data) {
      const mockWindow = computeHomeFeedPagination(page, MOCK_POSTS.length, gridSize);
      return {
        posts: MOCK_POSTS.slice(mockWindow.offset, mockWindow.offset + mockWindow.fetchCount),
        total: MOCK_POSTS.length,
        totalPages: mockWindow.totalPages,
        currentPage: mockWindow.safePage,
        limit: mockWindow.safeGridSize,
      };
    }

    const total = count ?? data.length;
    const resolved = computeHomeFeedPagination(page, total, gridSize);

    return {
      posts: data as Post[],
      total,
      totalPages: resolved.totalPages,
      currentPage: resolved.safePage,
      limit: resolved.safeGridSize,
    };
  } catch {
    const mockWindow = computeHomeFeedPagination(page, MOCK_POSTS.length, gridSize);
    return {
      posts: MOCK_POSTS.slice(mockWindow.offset, mockWindow.offset + mockWindow.fetchCount),
      total: MOCK_POSTS.length,
      totalPages: mockWindow.totalPages,
      currentPage: mockWindow.safePage,
      limit: mockWindow.safeGridSize,
    };
  }
}

export async function getLatestPosts(limit: number = 12): Promise<Post[]> {
  const result = await getPaginatedLatestPosts(1, limit);
  return result.posts;
}

export async function getTrendingPosts(limit: number = 5): Promise<Post[]> {
  const sortByTrending = (a: Post, b: Post) =>
    b.views_count - a.views_count ||
    new Date(b.published_at).getTime() - new Date(a.published_at).getTime();

  if (!isSupabaseConfigured) {
    return [...MOCK_POSTS].sort(sortByTrending).slice(0, limit);
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return [...MOCK_POSTS].sort(sortByTrending).slice(0, limit);
    }

    const { data, error } = await supabase
      .from("posts")
      .select(`
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `)
      .eq("status", "published")
      .order("views_count", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(limit);

    if (error || !data || data.length === 0) {
      return [...MOCK_POSTS].sort(sortByTrending).slice(0, limit);
    }

    return data as Post[];
  } catch {
    return [...MOCK_POSTS].sort(sortByTrending).slice(0, limit);
  }
}

export async function getPostBySlug(slug: string): Promise<Post | null> {
  if (!isSupabaseConfigured) {
    const found = MOCK_POSTS.find((p) => p.slug === slug);
    return found || null;
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return MOCK_POSTS.find((p) => p.slug === slug) || null;
    }

    const { data, error } = await supabase
      .from("posts")
      .select(`
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `)
      .eq("slug", slug)
      .eq("status", "published")
      .single();

    if (error || !data) {
      const fallback = MOCK_POSTS.find((p) => p.slug === slug);
      return fallback || null;
    }

    return data as Post;
  } catch {
    return MOCK_POSTS.find((p) => p.slug === slug) || null;
  }
}

export async function getPostsByCategory(
  categorySlug: string,
  limit: number = 12,
  page: number = 1
): Promise<PaginatedCategoryPosts> {
  const safePage = Math.max(1, Math.floor(page) || 1);
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 12));
  const offset = (safePage - 1) * safeLimit;
  const category = await getCategoryBySlug(categorySlug);

  if (!isSupabaseConfigured || !category) {
    const filtered = MOCK_POSTS.filter(
      (p) => p.categories?.slug === categorySlug || p.category_id === category?.id
    );
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    return {
      category,
      posts: filtered.slice(offset, offset + safeLimit),
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      const filtered = MOCK_POSTS.filter(
        (p) => p.categories?.slug === categorySlug || p.category_id === category.id
      );
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / safeLimit));
      return {
        category,
        posts: filtered.slice(offset, offset + safeLimit),
        total,
        totalPages,
        currentPage: safePage,
        limit: safeLimit,
      };
    }

    const { data, count, error } = await supabase
      .from("posts")
      .select(
        `
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `,
        { count: "exact" }
      )
      .eq("category_id", category.id)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(offset, offset + safeLimit - 1);

    if (error || !data) {
      const filtered = MOCK_POSTS.filter(
        (p) => p.categories?.slug === categorySlug || p.category_id === category.id
      );
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / safeLimit));
      return {
        category,
        posts: filtered.slice(offset, offset + safeLimit),
        total,
        totalPages,
        currentPage: safePage,
        limit: safeLimit,
      };
    }

    const total = count ?? data.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));

    return {
      category,
      posts: data as Post[],
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  } catch {
    const filtered = MOCK_POSTS.filter(
      (p) => p.categories?.slug === categorySlug || p.category_id === category?.id
    );
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    return {
      category,
      posts: filtered.slice(offset, offset + safeLimit),
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  }
}

export async function getAllPostSlugs(): Promise<{ slug: string }[]> {
  if (!isSupabaseConfigured) {
    return MOCK_POSTS.map((p) => ({ slug: p.slug }));
  }

  try {
    const supabase = createServerClient();
    if (!supabase) return MOCK_POSTS.map((p) => ({ slug: p.slug }));

    const slugs: { slug: string }[] = [];
    const pageSize = 1000;
    let from = 0;
    for (let page = 0; page < 20; page++) {
      const { data, error } = await supabase
        .from("posts")
        .select("slug")
        .eq("status", "published")
        .order("published_at", { ascending: false })
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;
      slugs.push(...(data as { slug: string }[]));
      if (data.length < pageSize) break;
      from += pageSize;
    }

    if (slugs.length === 0) {
      return MOCK_POSTS.map((p) => ({ slug: p.slug }));
    }

    return slugs;
  } catch {
    return MOCK_POSTS.map((p) => ({ slug: p.slug }));
  }
}

export async function getAllCategorySlugs(): Promise<{ slug: string }[]> {
  const categories = await getCategories();
  return categories.map((c) => ({ slug: c.slug }));
}

export interface SitemapPostItem {
  slug: string;
  updated_at: string;
  published_at: string;
}

export async function getAllPostsForSitemap(): Promise<SitemapPostItem[]> {
  if (!isSupabaseConfigured) {
    return MOCK_POSTS.map((p) => ({
      slug: p.slug,
      updated_at: p.updated_at || p.published_at,
      published_at: p.published_at,
    }));
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return MOCK_POSTS.map((p) => ({
        slug: p.slug,
        updated_at: p.updated_at || p.published_at,
        published_at: p.published_at,
      }));
    }

    const items: SitemapPostItem[] = [];
    const pageSize = 1000;
    let from = 0;
    for (let page = 0; page < 20; page++) {
      const { data, error } = await supabase
        .from("posts")
        .select("slug, updated_at, published_at")
        .eq("status", "published")
        .order("published_at", { ascending: false })
        .range(from, from + pageSize - 1);

      if (error) {
        return MOCK_POSTS.map((p) => ({
          slug: p.slug,
          updated_at: p.updated_at || p.published_at,
          published_at: p.published_at,
        }));
      }

      if (!data || data.length === 0) break;
      items.push(...(data as SitemapPostItem[]));
      if (data.length < pageSize) break;
      from += pageSize;
    }

    return items;
  } catch {
    return MOCK_POSTS.map((p) => ({
      slug: p.slug,
      updated_at: p.updated_at || p.published_at,
      published_at: p.published_at,
    }));
  }
}

export interface NewsSitemapPostItem {
  slug: string;
  title: string;
  published_at: string;
}

export async function getRecentPostsForNewsSitemap(
  hours: number = 48
): Promise<NewsSitemapPostItem[]> {
  const cutoffTime = new Date(Date.now() - hours * 60 * 60 * 1000);
  const cutoffIso = cutoffTime.toISOString();

  if (!isSupabaseConfigured) {
    const recentMocks = MOCK_POSTS.filter(
      (p) => new Date(p.published_at).getTime() >= cutoffTime.getTime()
    );

    const postsToUse = recentMocks.length > 0 ? recentMocks : MOCK_POSTS.slice(0, 5);
    return postsToUse.map((p) => ({
      slug: p.slug,
      title: p.title,
      published_at: p.published_at,
    }));
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return MOCK_POSTS.slice(0, 5).map((p) => ({
        slug: p.slug,
        title: p.title,
        published_at: p.published_at,
      }));
    }

    const { data, error } = await supabase
      .from("posts")
      .select("slug, title, published_at")
      .eq("status", "published")
      .gte("published_at", cutoffIso)
      .order("published_at", { ascending: false })
      .limit(1000);

    if (error || !data) {
      return [];
    }

    return data as NewsSitemapPostItem[];
  } catch {
    return [];
  }
}

// ============================================================================
// HUBS DE JOGOS PERMANENTES (FASE 4)
// ============================================================================

export async function getGameHubs(): Promise<GameHub[]> {
  if (!isSupabaseConfigured) {
    return MOCK_GAME_HUBS;
  }

  try {
    const supabase = createServerClient();
    if (!supabase) return MOCK_GAME_HUBS;

    const { data, error } = await supabase
      .from("game_hubs")
      .select("*")
      .order("name", { ascending: true });

    if (error || !data || data.length === 0) {
      return MOCK_GAME_HUBS;
    }

    return data as GameHub[];
  } catch {
    return MOCK_GAME_HUBS;
  }
}

export async function getGameHubBySlug(slug: string): Promise<GameHub | null> {
  if (!isSupabaseConfigured) {
    const found = MOCK_GAME_HUBS.find((h) => h.slug === slug);
    return found || null;
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return MOCK_GAME_HUBS.find((h) => h.slug === slug) || null;
    }

    const { data, error } = await supabase
      .from("game_hubs")
      .select("*")
      .eq("slug", slug)
      .single();

    if (error || !data) {
      return MOCK_GAME_HUBS.find((h) => h.slug === slug) || null;
    }

    return data as GameHub;
  } catch {
    return MOCK_GAME_HUBS.find((h) => h.slug === slug) || null;
  }
}

export async function getAllGameHubSlugs(): Promise<{ slug: string }[]> {
  const hubs = await getGameHubs();
  return hubs.map((h) => ({ slug: h.slug }));
}

/**
 * Busca todas as matérias associadas a um Hub de Jogo permanente.
 * Ordenadas cronologicamente da mais recente para a mais antiga (Linha do Tempo).
 * Inclui fallback para matching por nome/slug caso o post ainda não tenha game_hub_id populado.
 */
export async function getPostsByGameHub(
  hubId: string,
  limit: number = 30
): Promise<Post[]> {
  if (!isSupabaseConfigured) {
    const hub = MOCK_GAME_HUBS.find((h) => h.id === hubId);
    const filtered = MOCK_POSTS.filter((p) => {
      if (p.game_hub_id === hubId) return true;
      if (!hub) return false;
      const gameName = p.game_metadata?.game_name?.toLowerCase() || "";
      const title = p.title?.toLowerCase() || "";
      return (
        gameName.includes(hub.name.toLowerCase()) ||
        title.includes(hub.name.toLowerCase()) ||
        (hub.aliases && hub.aliases.some((a) => title.includes(a.toLowerCase())))
      );
    });

    return [...filtered]
      .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
      .slice(0, limit);
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      const hub = MOCK_GAME_HUBS.find((h) => h.id === hubId);
      const filtered = MOCK_POSTS.filter((p) => p.game_hub_id === hubId || p.title?.includes(hub?.name || ""));
      return filtered.slice(0, limit);
    }

    // 1. Busca direta por FK game_hub_id
    const { data, error } = await supabase
      .from("posts")
      .select(`
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `)
      .eq("game_hub_id", hubId)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(limit);

    if (!error && data && data.length > 0) {
      return data as Post[];
    }

    // 2. Fallback: se nenhum post tiver game_hub_id ainda, busca pelo nome do jogo nos metadados
    const { data: hubData } = await supabase
      .from("game_hubs")
      .select("name, aliases")
      .eq("id", hubId)
      .maybeSingle();

    const hubRow = hubData as { name?: string; aliases?: string[] } | null;

    if (hubRow?.name) {
      const { data: fallbackPosts } = await supabase
        .from("posts")
        .select(`
          *,
          categories (*),
          sources (*),
          game_hubs (*)
        `)
        .eq("status", "published")
        .ilike("title", `%${hubRow.name}%`)
        .order("published_at", { ascending: false })
        .limit(limit);

      if (fallbackPosts && fallbackPosts.length > 0) {
        return fallbackPosts as Post[];
      }
    }

    // Fallback final para mock em caso de base de dados recém-criada
    const hub = MOCK_GAME_HUBS.find((h) => h.id === hubId);
    const filtered = MOCK_POSTS.filter((p) => p.game_hub_id === hubId || (hub && p.title?.includes(hub.name)));
    return filtered.slice(0, limit);
  } catch {
    const hub = MOCK_GAME_HUBS.find((h) => h.id === hubId);
    const filtered = MOCK_POSTS.filter((p) => p.game_hub_id === hubId || (hub && p.title?.includes(hub.name)));
    return filtered.slice(0, limit);
  }
}

export function sanitizeSearchQuery(rawQuery?: string | null): string {
  if (!rawQuery || typeof rawQuery !== "string") return "";
  return rawQuery
    .replace(/[,()%*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function normalizeSearchText(value?: string | null): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function searchMockPosts(
  cleanQuery: string,
  categorySlug?: string,
  safePage: number = 1,
  safeLimit: number = 12
): PaginatedPosts {
  const normQuery = normalizeSearchText(cleanQuery);
  const terms = normQuery.split(/\s+/).filter(Boolean);

  const filtered = MOCK_POSTS.filter((post) => {
    if (categorySlug && categorySlug !== "all" && post.categories?.slug !== categorySlug) {
      return false;
    }
    const haystack = normalizeSearchText(
      [post.title, post.excerpt, post.content, post.categories?.name].filter(Boolean).join(" ")
    );
    return terms.every((term) => haystack.includes(term));
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const offset = (safePage - 1) * safeLimit;
  return {
    posts: filtered.slice(offset, offset + safeLimit),
    total,
    totalPages,
    currentPage: safePage,
    limit: safeLimit,
  };
}

/**
 * Busca pública paginada de matérias por palavras-chave com filtro opcional por categoria.
 */
export async function searchPosts(
  rawQuery: string,
  options: { categorySlug?: string; page?: number; limit?: number } = {}
): Promise<PaginatedPosts> {
  const safePage = Math.max(1, Math.floor(options.page || 1));
  const safeLimit = Math.max(1, Math.min(50, Math.floor(options.limit || 12)));
  const cleanQuery = sanitizeSearchQuery(rawQuery);
  const cleanCategory =
    options.categorySlug && options.categorySlug !== "all" ? options.categorySlug.trim() : undefined;

  if (!cleanQuery) {
    return {
      posts: [],
      total: 0,
      totalPages: 1,
      currentPage: safePage,
      limit: safeLimit,
    };
  }

  if (!isSupabaseConfigured) {
    return searchMockPosts(cleanQuery, cleanCategory, safePage, safeLimit);
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return searchMockPosts(cleanQuery, cleanCategory, safePage, safeLimit);
    }

    let categoryId: string | null = null;
    if (cleanCategory) {
      const cat = await getCategoryBySlug(cleanCategory);
      if (!cat) {
        return {
          posts: [],
          total: 0,
          totalPages: 1,
          currentPage: safePage,
          limit: safeLimit,
        };
      }
      categoryId = cat.id;
    }

    const offset = (safePage - 1) * safeLimit;
    let query = supabase
      .from("posts")
      .select(
        `
        *,
        categories (*),
        sources (*),
        game_hubs (*)
      `,
        { count: "exact" }
      )
      .eq("status", "published")
      .or(`title.ilike.%${cleanQuery}%,excerpt.ilike.%${cleanQuery}%,content.ilike.%${cleanQuery}%`)
      .order("published_at", { ascending: false })
      .range(offset, offset + safeLimit - 1);

    if (categoryId) {
      query = query.eq("category_id", categoryId);
    }

    const { data, count, error } = await query;
    if (error || !data) {
      return searchMockPosts(cleanQuery, cleanCategory, safePage, safeLimit);
    }

    const total = count ?? data.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    return {
      posts: data as Post[],
      total,
      totalPages,
      currentPage: safePage,
      limit: safeLimit,
    };
  } catch {
    return searchMockPosts(cleanQuery, cleanCategory, safePage, safeLimit);
  }
}

function selectRelatedFromList(
  candidates: Post[],
  currentPost: Pick<Post, "id" | "slug" | "category_id" | "game_hub_id">,
  limit: number
): Post[] {
  const selected: Post[] = [];
  const seenIds = new Set<string>([currentPost.id]);

  const appendUnique = (items: Post[]) => {
    for (const item of items) {
      if (selected.length >= limit) break;
      if (!item || seenIds.has(item.id) || item.slug === currentPost.slug) continue;
      seenIds.add(item.id);
      selected.push(item);
    }
  };

  if (currentPost.game_hub_id) {
    appendUnique(candidates.filter((p) => p.game_hub_id === currentPost.game_hub_id));
  }
  if (selected.length < limit && currentPost.category_id) {
    appendUnique(candidates.filter((p) => p.category_id === currentPost.category_id));
  }
  if (selected.length < limit) {
    appendUnique(candidates);
  }

  return selected.slice(0, limit);
}

/**
 * Busca matérias relacionadas priorizando mesmo Game Hub, depois mesma Categoria e só então mais recentes.
 */
export async function getRelatedPosts(
  post: Pick<Post, "id" | "slug" | "category_id" | "game_hub_id">,
  limit: number = 3
): Promise<Post[]> {
  const safeLimit = Math.max(1, Math.min(12, Math.floor(limit) || 3));

  if (!isSupabaseConfigured) {
    return selectRelatedFromList(MOCK_POSTS, post, safeLimit);
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return selectRelatedFromList(MOCK_POSTS, post, safeLimit);
    }

    const selected: Post[] = [];
    const seenIds = new Set<string>([post.id]);
    const pushUnique = (rows: Post[] | null | undefined) => {
      if (!Array.isArray(rows)) return;
      for (const row of rows) {
        if (selected.length >= safeLimit) break;
        if (!row || seenIds.has(row.id) || row.slug === post.slug) continue;
        seenIds.add(row.id);
        selected.push(row);
      }
    };

    const selectFields = `
      *,
      categories (*),
      sources (*),
      game_hubs (*)
    `;

    if (post.game_hub_id) {
      const { data: hubRows } = await supabase
        .from("posts")
        .select(selectFields)
        .eq("status", "published")
        .eq("game_hub_id", post.game_hub_id)
        .neq("id", post.id)
        .order("published_at", { ascending: false })
        .limit(safeLimit);
      pushUnique(hubRows as Post[] | null);
    }

    if (selected.length < safeLimit && post.category_id) {
      const { data: catRows } = await supabase
        .from("posts")
        .select(selectFields)
        .eq("status", "published")
        .eq("category_id", post.category_id)
        .neq("id", post.id)
        .order("published_at", { ascending: false })
        .limit(safeLimit + 2);
      pushUnique(catRows as Post[] | null);
    }

    if (selected.length < safeLimit) {
      const { data: latestRows } = await supabase
        .from("posts")
        .select(selectFields)
        .eq("status", "published")
        .neq("id", post.id)
        .order("published_at", { ascending: false })
        .limit(safeLimit + 3);
      pushUnique(latestRows as Post[] | null);
    }

    if (selected.length > 0) {
      return selected.slice(0, safeLimit);
    }

    return selectRelatedFromList(MOCK_POSTS, post, safeLimit);
  } catch {
    return selectRelatedFromList(MOCK_POSTS, post, safeLimit);
  }
}

function countMockPostsByHub(hubs: GameHub[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const hub of hubs) {
    counts[hub.id] = 0;
  }

  for (const post of MOCK_POSTS) {
    if (post.game_hub_id && counts[post.game_hub_id] !== undefined) {
      counts[post.game_hub_id]++;
      continue;
    }
    const titleLower = post.title?.toLowerCase() || "";
    const gameNameLower = post.game_metadata?.game_name?.toLowerCase() || "";
    for (const hub of hubs) {
      const matched =
        gameNameLower.includes(hub.name.toLowerCase()) ||
        titleLower.includes(hub.name.toLowerCase()) ||
        (hub.aliases && hub.aliases.some((alias) => titleLower.includes(alias.toLowerCase())));
      if (matched) {
        counts[hub.id]++;
        break;
      }
    }
  }

  return counts;
}

/**
 * Conta o total real de matérias publicadas associadas a cada Game Hub (sem teto de 50 registros).
 */
export async function getGameHubPostCounts(hubs: GameHub[]): Promise<Record<string, number>> {
  if (!isSupabaseConfigured) {
    return countMockPostsByHub(hubs);
  }

  try {
    const supabase = createServerClient();
    if (!supabase) {
      return countMockPostsByHub(hubs);
    }

    const counts: Record<string, number> = {};
    const pageSize = 1000;
    const maxPages = 50;
    let from = 0;

    for (let page = 0; page < maxPages; page++) {
      const { data, error } = await supabase
        .from("posts")
        .select("game_hub_id")
        .eq("status", "published")
        .not("game_hub_id", "is", null)
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        return countMockPostsByHub(hubs);
      }

      const rows = data as Array<{ game_hub_id?: string | null }> | null;
      if (!Array.isArray(rows) || rows.length === 0) {
        break;
      }

      for (const row of rows) {
        if (row?.game_hub_id) {
          counts[row.game_hub_id] = (counts[row.game_hub_id] || 0) + 1;
        }
      }

      if (rows.length < pageSize) {
        break;
      }
      from += pageSize;
    }

    return counts;
  } catch {
    return countMockPostsByHub(hubs);
  }
}
