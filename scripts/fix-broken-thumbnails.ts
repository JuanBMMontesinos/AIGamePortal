import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { decodeHtmlEntitiesInUrl, isValidImageUrl } from "../lib/utils";
import {
  fetchGameArtworkUrl,
  getFallbackCoverForCategory,
  probeRemoteImage,
} from "../lib/services/cover-resolver";

const DRY_RUN = process.argv.includes("--dry-run");
const UNSPLASH_HOST = "images.unsplash.com";
const DEFAULT_HUB_COVER =
  "https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=800&auto=format&fit=crop";
const DEFAULT_HUB_BANNER =
  "https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=1920&auto=format&fit=crop";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUnsplashUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    return new URL(url).hostname === UNSPLASH_HOST;
  } catch {
    return false;
  }
}

async function fetchAllRows<T>(
  supabase: SupabaseClient,
  table: string,
  select: string,
  orderBy?: { column: string; ascending: boolean }
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  const pageSize = 1000;

  while (true) {
    let query = supabase.from(table).select(select).range(from, from + pageSize - 1);
    if (orderBy) {
      query = query.order(orderBy.column, { ascending: orderBy.ascending });
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`Erro ao consultar ${table}: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return rows;
}

function mapAffiliateCategoryToSlug(category?: string | null): string {
  const norm = (category || "").trim().toLowerCase();
  if (norm === "hardware" || norm === "acessórios" || norm === "acessorios") {
    return "hardware";
  }
  if (norm === "pc") {
    return "pc-gaming";
  }
  return "geral";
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
  title: string;
  slug: string;
  cover_image_url: string | null;
  game_metadata: { game_name?: string } | null;
  game_hub_id: string | null;
  published_at: string;
  categories: { slug?: string } | null;
}

interface AffiliateRow {
  id: string;
  title: string;
  category: string;
  image_url: string;
}

async function main() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceKey) {
    console.error(
      "❌ NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios."
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log("====================================================================");
  console.log(
    `🔧 [Fix Broken Thumbnails] Modo: ${DRY_RUN ? "DRY-RUN (sem escrita)" : "PRODUÇÃO (atualizando Supabase)"}`
  );
  console.log("====================================================================\n");

  const artworkCache = new Map<string, string | null>();
  const probeCache = new Map<string, boolean>();

  async function isRemoteOk(url?: string | null): Promise<boolean> {
    if (!url || !isValidImageUrl(url)) return false;
    if (probeCache.has(url)) return probeCache.get(url)!;
    const res = await probeRemoteImage(url, { minWidth: 1 });
    probeCache.set(url, res.ok);
    return res.ok;
  }

  async function resolveArtworkCached(gameName?: string | null): Promise<string | null> {
    const clean = (gameName || "").trim();
    if (!clean) return null;
    const key = clean.toLowerCase();
    if (artworkCache.has(key)) {
      return artworkCache.get(key)!;
    }
    const art = await fetchGameArtworkUrl(clean, { minWidth: 460 });
    artworkCache.set(key, art);
    await sleep(200);
    return art;
  }

  // --------------------------------------------------------------------------
  // FASE 1: Decodificar &amp; em posts.cover_image_url
  // --------------------------------------------------------------------------
  console.log("📌 [Fase 1/5] Decodificando entidades HTML (&amp;) em posts...");
  const allPosts = await fetchAllRows<PostRow>(
    supabase,
    "posts",
    "id, title, slug, cover_image_url, game_metadata, game_hub_id, published_at, categories(slug)",
    { column: "published_at", ascending: false }
  );

  let ampFixedCount = 0;
  for (const post of allPosts) {
    if (!post.cover_image_url || !/&amp;|&#38;|&#x26;/i.test(post.cover_image_url)) {
      continue;
    }
    const decoded = decodeHtmlEntitiesInUrl(post.cover_image_url);
    const probe = await probeRemoteImage(decoded, { minWidth: 1 });
    if (probe.ok) {
      console.log(`  ✅ Decodificado: ${post.slug} -> ${decoded}`);
      if (!DRY_RUN) {
        const { error } = await supabase
          .from("posts")
          .update({ cover_image_url: decoded })
          .eq("id", post.id);
        if (error) {
          console.error(`  ❌ Falha ao atualizar ${post.slug}: ${error.message}`);
          continue;
        }
      }
      post.cover_image_url = decoded;
      ampFixedCount++;
    } else {
      console.log(`  ⚠️ URL decodificada falhou no probe (${probe.reason}): ${decoded}`);
    }
  }
  console.log(`  → ${ampFixedCount} post(s) com &amp; corrigidos.\n`);

  // --------------------------------------------------------------------------
  // FASE 2: Reparar game_hubs quebrados (invalidos ou 403/404)
  // --------------------------------------------------------------------------
  console.log("📌 [Fase 2/5] Auditando e reparando game_hubs...");
  const allHubs = await fetchAllRows<HubRow>(
    supabase,
    "game_hubs",
    "id, name, slug, cover_image_url, banner_image_url"
  );

  const hubMap = new Map<string, HubRow>();
  const updatedHubSlugs: string[] = [];
  let hubsFixedCount = 0;

  // Pré-verificação concorrente das URLs de hubs (lotes de 8)
  const uniqueHubUrls = Array.from(
    new Set(
      allHubs.flatMap((h) => [h.cover_image_url, h.banner_image_url]).filter(Boolean)
    )
  );
  for (let i = 0; i < uniqueHubUrls.length; i += 8) {
    await Promise.all(uniqueHubUrls.slice(i, i + 8).map((u) => isRemoteOk(u)));
  }

  for (const hub of allHubs) {
    const coverOk = await isRemoteOk(hub.cover_image_url);
    const bannerOk = await isRemoteOk(hub.banner_image_url);

    if (coverOk && bannerOk) {
      hubMap.set(hub.id, hub);
      continue;
    }

    let resolvedArt = await resolveArtworkCached(hub.name);

    if (!resolvedArt) {
      // Tentar post vinculado válido (preferindo não-Unsplash)
      const linkedPosts = allPosts.filter((p) => p.game_hub_id === hub.id);
      const sortedPosts = [
        ...linkedPosts.filter((p) => p.cover_image_url && !isUnsplashUrl(p.cover_image_url)),
        ...linkedPosts.filter((p) => p.cover_image_url && isUnsplashUrl(p.cover_image_url)),
      ];
      for (const lp of sortedPosts) {
        if (lp.cover_image_url && (await isRemoteOk(lp.cover_image_url))) {
          resolvedArt = lp.cover_image_url;
          break;
        }
      }
    }

    const nextCover = coverOk
      ? hub.cover_image_url
      : resolvedArt || (bannerOk ? hub.banner_image_url : DEFAULT_HUB_COVER);
    const nextBanner = bannerOk
      ? hub.banner_image_url
      : resolvedArt || (coverOk ? hub.cover_image_url : DEFAULT_HUB_BANNER);

    console.log(
      `  🎮 Hub "${hub.name}" (${hub.slug}): cover=${coverOk ? "OK" : nextCover} | banner=${bannerOk ? "OK" : nextBanner}`
    );

    if (!DRY_RUN) {
      const { error } = await supabase
        .from("game_hubs")
        .update({ cover_image_url: nextCover, banner_image_url: nextBanner })
        .eq("id", hub.id);
      if (error) {
        console.error(`  ❌ Erro ao atualizar hub ${hub.slug}: ${error.message}`);
        hubMap.set(hub.id, hub);
        continue;
      }
    }

    const updatedHub: HubRow = {
      ...hub,
      cover_image_url: nextCover,
      banner_image_url: nextBanner,
    };
    hubMap.set(hub.id, updatedHub);
    updatedHubSlugs.push(hub.slug);
    hubsFixedCount++;
  }
  console.log(`  → ${hubsFixedCount} game_hub(s) reparados.\n`);

  // --------------------------------------------------------------------------
  // FASE 3: Reparar posts com cover_image_url inválido/bloqueado
  // --------------------------------------------------------------------------
  console.log("📌 [Fase 3/5] Reparando posts com thumbnails bloqueadas/inválidas...");
  const brokenPosts = allPosts.filter((p) => !isValidImageUrl(p.cover_image_url));
  console.log(`  Encontrados ${brokenPosts.length} posts afetados.`);

  const updatedPostSlugs: string[] = [];
  let postsFixedCount = 0;

  for (const post of brokenPosts) {
    let newUrl: string | null = null;
    let sourceLabel = "fallback";

    // 1. Tentar RAWG / Steam pelo game_name específico do post
    if (post.game_metadata?.game_name) {
      const art = await resolveArtworkCached(post.game_metadata.game_name);
      if (art) {
        newUrl = art;
        sourceLabel = `artwork(${post.game_metadata.game_name})`;
      }
    }

    // 2. Fallback para artwork do Hub associado (se válido e não-Unsplash)
    if (!newUrl && post.game_hub_id) {
      const hub = hubMap.get(post.game_hub_id);
      if (hub) {
        for (const candidate of [hub.banner_image_url, hub.cover_image_url]) {
          if (candidate && isValidImageUrl(candidate) && !isUnsplashUrl(candidate)) {
            newUrl = candidate;
            sourceLabel = `hub(${hub.slug})`;
            break;
          }
        }
      }
    }

    // 3. Fallback temático por categoria
    if (!newUrl) {
      newUrl = getFallbackCoverForCategory(post.categories?.slug, post.title);
      sourceLabel = `unsplash(${post.categories?.slug || "geral"})`;
    }

    if (postsFixedCount < 20) {
      console.log(`  🖼️ [${sourceLabel}] ${post.title.slice(0, 55)} -> ${newUrl}`);
    }

    if (!DRY_RUN) {
      const { error } = await supabase
        .from("posts")
        .update({ cover_image_url: newUrl })
        .eq("id", post.id);
      if (error) {
        console.error(`  ❌ Erro ao atualizar post ${post.slug}: ${error.message}`);
        continue;
      }
    }

    updatedPostSlugs.push(post.slug);
    postsFixedCount++;
  }
  console.log(`  → ${postsFixedCount} post(s) reparados.\n`);

  // --------------------------------------------------------------------------
  // FASE 4: Reparar affiliate_products com image_url inválido/bloqueado
  // --------------------------------------------------------------------------
  console.log("📌 [Fase 4/5] Reparando affiliate_products com imagens bloqueadas...");
  const allAffiliates = await fetchAllRows<AffiliateRow>(
    supabase,
    "affiliate_products",
    "id, title, category, image_url"
  );
  const brokenAffiliates = allAffiliates.filter((a) => !isValidImageUrl(a.image_url));
  console.log(`  Encontrados ${brokenAffiliates.length} produtos afiliados afetados.`);

  let affiliatesFixedCount = 0;
  for (const aff of brokenAffiliates) {
    const catSlug = mapAffiliateCategoryToSlug(aff.category);
    const newUrl = getFallbackCoverForCategory(catSlug, aff.title);

    if (!DRY_RUN) {
      const { error } = await supabase
        .from("affiliate_products")
        .update({ image_url: newUrl })
        .eq("id", aff.id);
      if (error) {
        console.error(`  ❌ Erro ao atualizar affiliate ${aff.id}: ${error.message}`);
        continue;
      }
    }
    affiliatesFixedCount++;
  }
  console.log(`  → ${affiliatesFixedCount} affiliate_product(s) reparados.\n`);

  // --------------------------------------------------------------------------
  // FASE 5: Revalidar cache ISR em produção
  // --------------------------------------------------------------------------
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const revalidateSecret = (
    process.env.REVALIDATION_SECRET ||
    process.env.REVALIDATE_SECRET ||
    ""
  ).trim();

  if (!DRY_RUN && siteUrl && revalidateSecret) {
    console.log(`📌 [Fase 5/5] Revalidando cache ISR em ${siteUrl}...`);
    const payloads: Array<Record<string, string>> = [
      {},
      { path: "/jogos" },
      { path: "/categoria/geral" },
      { path: "/categoria/pc-gaming" },
      { path: "/categoria/industria" },
      ...updatedPostSlugs.slice(0, 15).map((slug) => ({ slug })),
      ...updatedHubSlugs.map((hubSlug) => ({ hubSlug })),
    ];

    let revalidatedOk = 0;
    for (const payload of payloads) {
      try {
        const res = await fetch(`${siteUrl}/api/revalidate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-revalidate-secret": revalidateSecret,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          revalidatedOk++;
        } else {
          console.warn(
            `  ⚠️ Revalidate HTTP ${res.status} para ${JSON.stringify(payload)}`
          );
        }
      } catch (err: any) {
        console.warn(
          `  ⚠️ Erro ao revalidar ${JSON.stringify(payload)}: ${err?.message || err}`
        );
      }
      await sleep(100);
    }
    console.log(
      `  → ${revalidatedOk}/${payloads.length} chamadas de revalidação concluídas.\n`
    );
  } else {
    console.log(
      `📌 [Fase 5/5] Revalidação ISR ignorada (${DRY_RUN ? "modo dry-run" : "siteUrl/secret ausente"}).\n`
    );
  }

  console.log("====================================================================");
  console.log(
    `✅ Resumo: &amp;=${ampFixedCount} | Hubs=${hubsFixedCount} | Posts=${postsFixedCount} | Afiliados=${affiliatesFixedCount}`
  );
  console.log("====================================================================");
}

main().catch((err) => {
  console.error("💥 Erro fatal no backfill de thumbnails:", err);
  process.exit(1);
});
