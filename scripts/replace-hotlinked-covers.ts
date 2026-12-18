import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { createClient } from "@supabase/supabase-js";
import { isValidImageUrl } from "../lib/utils";
import {
  fetchGameArtworkUrl,
  getFallbackCoverForCategory,
  isThirdPartyPressImageHost,
} from "../lib/services/cover-resolver";

const DRY_RUN = process.argv.includes("--dry-run");
const DEFAULT_HUB_COVER =
  "https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=800&auto=format&fit=crop";
const DEFAULT_HUB_BANNER =
  "https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=1920&auto=format&fit=crop";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

function isUnsplashUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    return new URL(url).hostname === "images.unsplash.com";
  } catch {
    return false;
  }
}

function needsCoverReplacement(url?: string | null): boolean {
  if (!url || !isValidImageUrl(url)) return true;
  return isThirdPartyPressImageHost(url);
}

interface HubRow {
  id: string;
  name: string;
  slug: string;
  cover_image_url: string;
  banner_image_url: string;
}

interface PostRow {
  id: string;
  slug: string;
  title: string;
  cover_image_url: string | null;
  game_metadata: { game_name?: string } | null;
  game_hub_id: string | null;
  published_at: string;
  categories: { slug?: string } | null;
}

async function main() {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceKey) {
    console.error("❌ SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios.");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log("====================================================================");
  console.log(
    `🖼️ [Replace Hotlinked Covers] Modo: ${DRY_RUN ? "DRY-RUN (sem escrita)" : "PRODUÇÃO (atualizando Supabase)"}`
  );
  console.log("====================================================================\n");

  const artworkPromiseCache = new Map<string, Promise<string | null>>();
  async function resolveArtworkCached(gameName?: string | null): Promise<string | null> {
    const clean = (gameName || "").trim();
    if (!clean) return null;
    const key = clean.toLowerCase();
    const existing = artworkPromiseCache.get(key);
    if (existing) return existing;

    const pending = (async () => {
      try {
        return await fetchGameArtworkUrl(clean, { minWidth: 600 });
      } finally {
        await sleep(60);
      }
    })();
    artworkPromiseCache.set(key, pending);
    return pending;
  }

  // 1. Reparar game_hubs com imagens de imprensa terceira
  const { data: hubsData, error: hErr } = await supabase
    .from("game_hubs")
    .select("id, name, slug, cover_image_url, banner_image_url")
    .order("name", { ascending: true });
  if (hErr || !hubsData) throw new Error(`Erro ao carregar game_hubs: ${hErr?.message}`);

  const hubs = hubsData as HubRow[];
  const hubMap = new Map<string, HubRow>();
  let hubsReplaced = 0;

  for (const hub of hubs) {
    if (!needsCoverReplacement(hub.cover_image_url) && !isUnsplashUrl(hub.cover_image_url)) {
      artworkPromiseCache.set(hub.name.trim().toLowerCase(), Promise.resolve(hub.cover_image_url));
    } else if (!needsCoverReplacement(hub.banner_image_url) && !isUnsplashUrl(hub.banner_image_url)) {
      artworkPromiseCache.set(hub.name.trim().toLowerCase(), Promise.resolve(hub.banner_image_url));
    }
  }

  await runWithConcurrency(hubs, 6, async (hub) => {
    const replaceCover = needsCoverReplacement(hub.cover_image_url);
    const replaceBanner = needsCoverReplacement(hub.banner_image_url);

    if (!replaceCover && !replaceBanner) {
      hubMap.set(hub.id, hub);
      return;
    }

    const officialArt = await resolveArtworkCached(hub.name);
    const nextCover = replaceCover
      ? officialArt || (!replaceBanner && !isUnsplashUrl(hub.banner_image_url) ? hub.banner_image_url : DEFAULT_HUB_COVER)
      : hub.cover_image_url;
    const nextBanner = replaceBanner
      ? officialArt || (!replaceCover && !isUnsplashUrl(hub.cover_image_url) ? hub.cover_image_url : DEFAULT_HUB_BANNER)
      : hub.banner_image_url;

    const currentCount = ++hubsReplaced;
    if (currentCount <= 15) {
      console.log(`  🎮 Hub ${hub.slug}: ${officialArt ? "RAWG/Steam" : "Fallback"} -> ${nextCover}`);
    }

    if (!DRY_RUN) {
      const { error } = await supabase
        .from("game_hubs")
        .update({ cover_image_url: nextCover, banner_image_url: nextBanner, updated_at: new Date().toISOString() })
        .eq("id", hub.id);
      if (error) {
        console.error(`  ❌ Erro ao atualizar hub ${hub.slug}: ${error.message}`);
      }
    }

    hubMap.set(hub.id, { ...hub, cover_image_url: nextCover, banner_image_url: nextBanner });
  });
  console.log(`  → ${hubsReplaced}/${hubs.length} game_hubs substituídos.\n`);

  // 2. Carregar todos os posts publicados paginados
  const allPosts: PostRow[] = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from("posts")
      .select("id, slug, title, cover_image_url, game_metadata, game_hub_id, published_at, categories(slug)")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(`Erro ao carregar posts: ${error.message}`);
    if (!data || data.length === 0) break;
    allPosts.push(...(data as unknown as PostRow[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  const targetPosts = allPosts.filter((p) => needsCoverReplacement(p.cover_image_url));
  console.log(`📌 Posts publicados totais: ${allPosts.length} | Com hotlink terceiro/inválido: ${targetPosts.length}`);

  let postsReplaced = 0;
  let viaArtwork = 0;
  let viaHub = 0;
  let viaFallback = 0;
  const updatedSlugs: string[] = [];

  await runWithConcurrency(targetPosts, 6, async (post) => {
    let nextUrl: string | null = null;
    let sourceTag: "artwork" | "hub" | "fallback" = "fallback";

    if (post.game_metadata?.game_name) {
      nextUrl = await resolveArtworkCached(post.game_metadata.game_name);
      if (nextUrl) sourceTag = "artwork";
    }

    if (!nextUrl && post.game_hub_id) {
      const hub = hubMap.get(post.game_hub_id);
      if (hub) {
        for (const cand of [hub.banner_image_url, hub.cover_image_url]) {
          if (cand && !needsCoverReplacement(cand) && !isUnsplashUrl(cand)) {
            nextUrl = cand;
            sourceTag = "hub";
            break;
          }
        }
      }
    }

    if (!nextUrl) {
      nextUrl = getFallbackCoverForCategory(post.categories?.slug, post.title);
      sourceTag = "fallback";
    }

    if (!DRY_RUN) {
      const { error } = await supabase
        .from("posts")
        .update({ cover_image_url: nextUrl })
        .eq("id", post.id);
      if (error) {
        console.error(`  ❌ Erro ao atualizar post ${post.slug}: ${error.message}`);
        return;
      }
      updatedSlugs.push(post.slug);
    }

    if (sourceTag === "artwork") viaArtwork++;
    else if (sourceTag === "hub") viaHub++;
    else viaFallback++;

    const count = ++postsReplaced;
    if (count <= 20) {
      console.log(`  🖼️ [${post.published_at?.slice(0, 10)}] ${post.slug} -> ${nextUrl}`);
    } else if (count % 50 === 0 || count === targetPosts.length) {
      console.log(`  ... progresso: ${count}/${targetPosts.length} posts`);
    }
  });

  // Revalidação ISR
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const revalidateSecret = (
    process.env.REVALIDATION_SECRET ||
    process.env.REVALIDATE_SECRET ||
    ""
  ).trim();

  if (!DRY_RUN && siteUrl && revalidateSecret && (postsReplaced > 0 || hubsReplaced > 0)) {
    console.log(`\n🚀 Revalidando cache ISR em ${siteUrl}...`);
    const payloads: Array<Record<string, string>> = [
      {},
      { path: "/jogos" },
      ...updatedSlugs.slice(0, 25).map((slug) => ({ slug })),
    ];
    for (const payload of payloads) {
      try {
        await fetch(`${siteUrl}/api/revalidate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-revalidate-secret": revalidateSecret,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000),
        });
      } catch {}
    }
  }

  console.log("\n====================================================================");
  console.log(
    `✅ Resumo: Hubs=${hubsReplaced} | Posts=${postsReplaced} (RAWG/Steam=${viaArtwork}, Hub=${viaHub}, Fallback=${viaFallback})`
  );
  console.log("====================================================================");
}

main().catch((err) => {
  console.error("💥 Erro fatal em replace-hotlinked-covers:", err);
  process.exit(1);
});
