import { createAdminClient, hasSupabaseAdminConfig, hasSupabaseUrlConfig } from "@/lib/supabase/server";
import { MOCK_POSTS } from "@/lib/data/mock-news";
import { sanitizeSearchQuery } from "@/lib/data/api";
import { normalizeEscapedMarkdown } from "@/lib/utils/markdown-sanitizer";
import { isValidImageUrl } from "@/lib/utils";
import {
  isThirdPartyPressImageHost,
  resolveEditorialCover,
} from "@/lib/services/cover-resolver";
import { GeminiPool } from "@/lib/services/gemini-pool";
import { resolveR2CoversConfig } from "@/lib/services/r2-storage";
import type { CoverSource, GameMetadata, Post } from "@/types/database";

export type AdminPostStatusFilter = "all" | "draft" | "published" | "archived";

export interface AdminPostListItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  tldr: string[];
  content: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  cover_source: CoverSource | null;
  game_name: string | null;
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
  const gm = (p.game_metadata || {}) as GameMetadata;
  return {
    id: String(p.id),
    title: String(p.title || ""),
    slug: String(p.slug || ""),
    excerpt: p.excerpt ?? null,
    tldr: Array.isArray(p.tldr) ? p.tldr.map(String) : [],
    content: String(p.content || ""),
    cover_image_url: typeof p.cover_image_url === "string" ? p.cover_image_url : null,
    cover_image_alt: typeof p.cover_image_alt === "string" ? p.cover_image_alt : null,
    cover_source: (p.cover_source ?? null) as CoverSource | null,
    game_name: typeof gm.game_name === "string" && gm.game_name.trim() ? gm.game_name.trim() : null,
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

const ADMIN_POST_SELECT_WITH_COVER_SOURCE = `
  id, title, slug, excerpt, tldr, content, cover_image_url, cover_image_alt, cover_source, game_metadata, status,
  published_at, created_at, updated_at, is_rumor, reliability_score,
  categories (name, slug),
  sources (name),
  game_hubs (slug)
`;

const ADMIN_POST_SELECT_LEGACY = `
  id, title, slug, excerpt, tldr, content, cover_image_url, cover_image_alt, game_metadata, status,
  published_at, created_at, updated_at, is_rumor, reliability_score,
  categories (name, slug),
  sources (name),
  game_hubs (slug)
`;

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

  const buildListQuery = (selectFields: string) => {
    let q = supabase
      .from("posts")
      .select(selectFields, { count: "exact" })
      .order("published_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (status !== "all") {
      q = q.eq("status", status);
    }
    if (cleanSearch) {
      q = q.or(`title.ilike.%${cleanSearch}%,slug.ilike.%${cleanSearch}%`);
    }
    return q;
  };

  const [
    listResInitial,
    { count: publishedCount },
    { count: draftCount },
    { count: archivedCount },
    { count: todayCount },
  ] = await Promise.all([
    buildListQuery(ADMIN_POST_SELECT_WITH_COVER_SOURCE),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "draft"),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "archived"),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .gte("published_at", startOfDayBrIso),
  ]);

  let { data, count } = listResInitial;
  if (listResInitial.error && String(listResInitial.error.message || "").includes("cover_source")) {
    const legacyRes = await buildListQuery(ADMIN_POST_SELECT_LEGACY);
    data = legacyRes.data;
    count = legacyRes.count;
  }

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
    cover_image_url?: string | null;
    cover_image_alt?: string | null;
    cover_source?: CoverSource | null;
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
    .select("id, status, published_at, cover_image_url")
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
  if (patch.cover_image_url !== undefined) {
    const trimmedUrl = (patch.cover_image_url || "").trim();
    if (trimmedUrl) {
      if (!isValidImageUrl(trimmedUrl)) {
        return {
          success: false,
          error:
            "URL de capa inválida ou domínio fora da allowlist segura do portal.",
        };
      }
      if (isThirdPartyPressImageHost(trimmedUrl)) {
        return {
          success: false,
          error:
            "Hotlinks de veículos de imprensa terceiros não são permitidos pela política editorial.",
        };
      }
      updates.cover_image_url = trimmedUrl;
      if (trimmedUrl !== (existing as { cover_image_url?: string | null }).cover_image_url) {
        updates.cover_source = patch.cover_source ?? "manual";
      }
    }
  }
  if (patch.cover_image_alt !== undefined) {
    updates.cover_image_alt = patch.cover_image_alt ? patch.cover_image_alt.trim() : null;
  }
  if (patch.cover_source !== undefined && updates.cover_source === undefined) {
    updates.cover_source = patch.cover_source;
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

  let { data: updated, error: updErr } = await (supabase.from("posts") as any)
    .update(updates)
    .eq("id", id)
    .select(ADMIN_POST_SELECT_WITH_COVER_SOURCE)
    .single();

  if (updErr && String(updErr.message || "").includes("cover_source")) {
    delete updates.cover_source;
    const retry = await (supabase.from("posts") as any)
      .update(updates)
      .eq("id", id)
      .select(ADMIN_POST_SELECT_LEGACY)
      .single();
    updated = retry.data;
    updErr = retry.error;
  }

  if (updErr || !updated) {
    return {
      success: false,
      error: updErr?.message || "Não foi possível salvar alterações na matéria.",
    };
  }

  return { success: true, post: mapPostToAdminItem(updated) };
}

/**
 * Resolve ou regenera sob demanda a capa de uma matéria a partir do painel `/admin/materias`.
 * - `mode: "official"`: busca artwork oficial na RAWG/Steam ou no Game Hub (custo zero).
 * - `mode: "ai"`: gera nova arte editorial exclusiva com Nano Banana 2.1 e sobe no Cloudflare R2.
 */
export async function resolveAdminPostCover(
  id: string,
  mode: "official" | "ai"
): Promise<{
  success: boolean;
  post?: AdminPostListItem;
  source?: CoverSource;
  modelUsed?: string;
  error?: string;
}> {
  if (!hasSupabaseAdminConfig()) {
    return {
      success: false,
      error: "SUPABASE_SERVICE_ROLE_KEY ausente para atualização administrativa.",
    };
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return { success: false, error: "Falha ao inicializar cliente Supabase." };
  }

  const { data: postRow, error: fetchErr } = await supabase
    .from("posts")
    .select(
      `
      id, title, slug, excerpt, tldr, cover_image_url, cover_image_alt, game_metadata, game_hub_id,
      categories (slug),
      game_hubs (name, banner_image_url, cover_image_url)
    `
    )
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !postRow) {
    return { success: false, error: "Matéria não encontrada." };
  }

  const row = postRow as any;
  const categorySlug =
    (Array.isArray(row.categories) ? row.categories[0]?.slug : row.categories?.slug) || "geral";
  const hub = Array.isArray(row.game_hubs) ? row.game_hubs[0] : row.game_hubs;

  const imagePool = mode === "ai" ? await GeminiPool.fromImageKeysOrEnv(supabase) : null;
  const r2Config = resolveR2CoversConfig();

  const resolved = await resolveEditorialCover({
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    tldr: Array.isArray(row.tldr) ? row.tldr : [],
    categorySlug,
    scrapedImageUrl: null,
    gameMetadata: (row.game_metadata || {}) as GameMetadata,
    hub: hub || null,
    supabase,
    imagePool,
    r2Config,
    allowAi: mode === "ai",
    forceAi: mode === "ai",
    ignoreDailyCap: mode === "ai",
  });

  if (mode === "official" && resolved.source === "fallback") {
    return {
      success: false,
      error:
        "Nenhuma artwork oficial foi encontrada na RAWG/Steam ou no Game Hub para esta matéria. Você pode gerar uma capa exclusiva com Nano Banana (IA).",
    };
  }

  if (mode === "ai" && resolved.source !== "ai_generated") {
    return {
      success: false,
      error:
        resolved.aiError ||
        "Não foi possível gerar a capa com Nano Banana (verifique a chave Paid Tier e o Cloudflare R2).",
    };
  }

  const saved = await updateAdminPost(id, {
    cover_image_url: resolved.url,
    cover_image_alt: resolved.alt,
    cover_source: resolved.source,
  });

  if (!saved.success || !saved.post) {
    return {
      success: false,
      error: saved.error || "Capa resolvida, mas houve falha ao salvar no banco.",
    };
  }

  return {
    success: true,
    post: saved.post,
    source: resolved.source,
    modelUsed: resolved.modelUsed,
  };
}
