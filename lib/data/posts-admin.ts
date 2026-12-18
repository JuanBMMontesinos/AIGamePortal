import { createAdminClient, hasSupabaseAdminConfig, hasSupabaseUrlConfig } from "@/lib/supabase/server";
import { MOCK_POSTS } from "@/lib/data/mock-news";
import { sanitizeSearchQuery } from "@/lib/data/api";
import { normalizeEscapedMarkdown } from "@/lib/utils/markdown-sanitizer";
import type { Post } from "@/types/database";

export type AdminPostStatusFilter = "all" | "draft" | "published" | "archived";

export interface AdminPostListItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  tldr: string[];
  content: string;
  status: "draft" | "published" | "archived";
  published_at: string;
  created_at: string;
  updated_at: string;
  is_rumor: boolean;
  reliability_score: number;
  category_name: string;
  category_slug: string | null;
  source_name: string;
  hub_slug: string | null;
}

export interface AdminPostsKpis {
  published: number;
  draft: number;
  archived: number;
  published_today: number;
}

export interface AdminPostsListResult {
  posts: AdminPostListItem[];
  total: number;
  page: number;
  totalPages: number;
  kpis: AdminPostsKpis;
}

function mapPostToAdminItem(p: any): AdminPostListItem {
  return {
    id: String(p.id),
    title: String(p.title || ""),
    slug: String(p.slug || ""),
    excerpt: p.excerpt ?? null,
    tldr: Array.isArray(p.tldr) ? p.tldr.map(String) : [],
    content: String(p.content || ""),
    status: (p.status || "published") as "draft" | "published" | "archived",
    published_at: String(p.published_at || p.created_at || new Date().toISOString()),
    created_at: String(p.created_at || p.published_at || new Date().toISOString()),
    updated_at: String(p.updated_at || p.published_at || new Date().toISOString()),
    is_rumor: Boolean(p.is_rumor),
    reliability_score: Number(p.reliability_score) || 5,
    category_name: p.categories?.name || "Geral",
    category_slug: p.categories?.slug || null,
    source_name: p.sources?.name || "Fonte Oficial",
    hub_slug: p.game_hubs?.slug || null,
  };
}

function getStartOfDayBrIso(): string {
  const nowBr = new Date(Date.now() - 3 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(nowBr.getUTCFullYear(), nowBr.getUTCMonth(), nowBr.getUTCDate(), 3, 0, 0)
  ).toISOString();
}

export async function getAdminPostsList(options: {
  status?: AdminPostStatusFilter;
  search?: string;
  page?: number;
  limit?: number;
} = {}): Promise<AdminPostsListResult> {
  const status = options.status || "all";
  const cleanSearch = sanitizeSearchQuery(options.search || "");
  const page = Math.max(1, Math.floor(options.page || 1));
  const limit = Math.max(1, Math.min(50, Math.floor(options.limit || 20)));
  const offset = (page - 1) * limit;

  if (process.env.NODE_ENV !== "production" && !hasSupabaseUrlConfig()) {
    const filtered = MOCK_POSTS.filter((p) => {
      if (status !== "all" && p.status !== status) return false;
      if (cleanSearch) {
        const hay = `${p.title} ${p.slug}`.toLowerCase();
        if (!hay.includes(cleanSearch.toLowerCase())) return false;
      }
      return true;
    });
    return {
      posts: filtered.slice(offset, offset + limit).map(mapPostToAdminItem),
      total: filtered.length,
      page,
      totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      kpis: {
        published: MOCK_POSTS.filter((p) => p.status === "published").length,
        draft: MOCK_POSTS.filter((p) => p.status === "draft").length,
        archived: MOCK_POSTS.filter((p) => p.status === "archived").length,
        published_today: 0,
      },
    };
  }

  if (!hasSupabaseAdminConfig()) {
    return {
      posts: [],
      total: 0,
      page,
      totalPages: 1,
      kpis: { published: 0, draft: 0, archived: 0, published_today: 0 },
    };
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return {
      posts: [],
      total: 0,
      page,
      totalPages: 1,
      kpis: { published: 0, draft: 0, archived: 0, published_today: 0 },
    };
  }

  const startOfDayBrIso = getStartOfDayBrIso();

  let listQuery = supabase
    .from("posts")
    .select(
      `
      id, title, slug, excerpt, tldr, content, status,
      published_at, created_at, updated_at, is_rumor, reliability_score,
      categories (name, slug),
      sources (name),
      game_hubs (slug)
    `,
      { count: "exact" }
    )
    .order("published_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (status !== "all") {
    listQuery = listQuery.eq("status", status);
  }
  if (cleanSearch) {
    listQuery = listQuery.or(`title.ilike.%${cleanSearch}%,slug.ilike.%${cleanSearch}%`);
  }

  const [
    { data, count },
    { count: publishedCount },
    { count: draftCount },
    { count: archivedCount },
    { count: todayCount },
  ] = await Promise.all([
    listQuery,
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "draft"),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "archived"),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .gte("published_at", startOfDayBrIso),
  ]);

  const total = count ?? 0;
  return {
    posts: (data || []).map(mapPostToAdminItem),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    kpis: {
      published: publishedCount ?? 0,
      draft: draftCount ?? 0,
      archived: archivedCount ?? 0,
      published_today: todayCount ?? 0,
    },
  };
}

export async function updateAdminPost(
  id: string,
  patch: {
    title?: string;
    excerpt?: string | null;
    tldr?: string[];
    content?: string;
    status?: Post["status"];
  }
): Promise<{ success: boolean; post?: AdminPostListItem; error?: string }> {
  if (!hasSupabaseAdminConfig()) {
    return {
      success: false,
      error: "SUPABASE_SERVICE_ROLE_KEY ausente para edição administrativa.",
    };
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return { success: false, error: "Falha ao inicializar cliente administrativo Supabase." };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("posts")
    .select("id, status, published_at")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { success: false, error: "Matéria não encontrada." };
  }

  const updates: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof patch.title === "string" && patch.title.trim()) {
    updates.title = patch.title.trim();
  }
  if (patch.excerpt !== undefined) {
    updates.excerpt = patch.excerpt ? patch.excerpt.trim() : null;
  }
  if (Array.isArray(patch.tldr)) {
    updates.tldr = patch.tldr.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof patch.content === "string" && patch.content.trim()) {
    updates.content = normalizeEscapedMarkdown(patch.content);
  }
  if (
    patch.status === "draft" ||
    patch.status === "published" ||
    patch.status === "archived"
  ) {
    updates.status = patch.status;
    if (
      patch.status === "published" &&
      (existing as { status?: string }).status !== "published"
    ) {
      updates.published_at = new Date().toISOString();
    }
  }

  const { data: updated, error: updErr } = await (supabase.from("posts") as any)
    .update(updates)
    .eq("id", id)
    .select(
      `
      id, title, slug, excerpt, tldr, content, status,
      published_at, created_at, updated_at, is_rumor, reliability_score,
      categories (name, slug),
      sources (name),
      game_hubs (slug)
    `
    )
    .single();

  if (updErr || !updated) {
    return {
      success: false,
      error: updErr?.message || "Não foi possível salvar alterações na matéria.",
    };
  }

  return { success: true, post: mapPostToAdminItem(updated) };
}
