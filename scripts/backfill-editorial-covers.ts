import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { createClient } from "@supabase/supabase-js";
import type { CoverSource, GameMetadata } from "../types/database";
import { isValidImageUrl } from "../lib/utils";
import {
  fetchGameArtworkWithSource,
  isThirdPartyPressImageHost,
  isUnsplashFallbackUrl,
  resolveEditorialCover,
} from "../lib/services/cover-resolver";
import {
  countAiCoversGeneratedToday,
  getMaxAiCoversPerDay,
} from "../lib/services/ai-cover-generator";
import { GeminiPool } from "../lib/services/gemini-pool";
import { resolveR2CoversConfig } from "../lib/services/r2-storage";

function getArgValue(prefix: string): string | null {
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : null;
}

const DRY_RUN = process.argv.includes("--dry-run");
const SKIP_AI = process.argv.includes("--skip-ai");
const INCLUDE_HUBS = process.argv.includes("--include-hubs");
const IGNORE_DAILY_CAP = process.argv.includes("--ignore-daily-cap");

const RAW_LIMIT = getArgValue("--limit=");
const LIMIT = RAW_LIMIT !== null ? Math.max(1, Number.parseInt(RAW_LIMIT, 10) || 20) : 20;

const RAW_DAYS = getArgValue("--days=");
const DAYS = RAW_DAYS !== null ? Math.max(0, Number.parseInt(RAW_DAYS, 10) || 0) : 0;

const CATEGORY_FILTER = (getArgValue("--category=") || "").toLowerCase();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTargetCover(url?: string | null): boolean {
  if (!url || !isValidImageUrl(url)) return true;
  if (isThirdPartyPressImageHost(url)) return true;
  return isUnsplashFallbackUrl(url);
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
  excerpt: string | null;
  tldr: string[] | null;
  cover_image_url: string | null;
  game_metadata: GameMetadata | null;
  game_hub_id: string | null;
  published_at: string;
  categories: { slug?: string } | Array<{ slug?: string }> | null;
}

function extractCategorySlug(cat: PostRow["categories"]): string {
  if (!cat) return "geral";
  if (Array.isArray(cat)) return (cat[0]?.slug || "geral").toLowerCase();
  return (cat.slug || "geral").toLowerCase();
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

  const imagePool = SKIP_AI ? null : await GeminiPool.fromImageKeysOrEnv(supabase);
  const r2Config = resolveR2CoversConfig();
  const maxAiPerDay = getMaxAiCoversPerDay();
  let aiCoversGeneratedToday = await countAiCoversGeneratedToday(supabase);

  console.log("====================================================================");
  console.log(
    `🖼️ [Backfill Editorial Covers] Modo: ${DRY_RUN ? "DRY-RUN (sem escrita/sem custo IA)" : "PRODUÇÃO"}`
  );
  console.log(
    `⚙️ Flags: limit=${LIMIT} | days=${DAYS === 0 ? "all" : DAYS} | category=${CATEGORY_FILTER || "all"} | skipAi=${SKIP_AI} | includeHubs=${INCLUDE_HUBS} | ignoreDailyCap=${IGNORE_DAILY_CAP}`
  );
  console.log(
    `🎨 Recursos IA: PaidKeys=${imagePool ? imagePool.size : 0} | R2=${r2Config.isConfigured ? "ATIVO" : "INATIVO"} | Capas IA hoje (BRT): ${aiCoversGeneratedToday}/${maxAiPerDay === 0 ? "∞" : maxAiPerDay}`
  );
  console.log("====================================================================\n");

  // 1. Carregar Game Hubs (e opcionalmente reparar hubs com capa Unsplash usando o novo matcher)
  const { data: hubsData, error: hubsErr } = await supabase
    .from("game_hubs")
    .select("id, name, slug, cover_image_url, banner_image_url")
    .order("name", { ascending: true });

  if (hubsErr) {
    throw new Error(`Erro ao carregar game_hubs: ${hubsErr.message}`);
  }

  const hubs = (hubsData || []) as HubRow[];
  const hubMap = new Map<string, HubRow>();
  let hubsUpdated = 0;
  const updatedHubSlugs: string[] = [];

  for (const hub of hubs) {
    hubMap.set(hub.id, hub);
  }

  if (INCLUDE_HUBS) {
    const targetHubs = hubs.filter(
      (h) => isTargetCover(h.cover_image_url) || isTargetCover(h.banner_image_url)
    );
    console.log(
      `📌 [Game Hubs] Total: ${hubs.length} | Com fallback Unsplash/inválido: ${targetHubs.length}`
    );

    for (const hub of targetHubs) {
      const official = await fetchGameArtworkWithSource(hub.name, { minWidth: 600 });
      await sleep(80);
      if (!official) continue;

      const nextCover = isTargetCover(hub.cover_image_url) ? official.url : hub.cover_image_url;
      const nextBanner = isTargetCover(hub.banner_image_url) ? official.url : hub.banner_image_url;

      if (nextCover === hub.cover_image_url && nextBanner === hub.banner_image_url) {
        continue;
      }

      hubsUpdated++;
      console.log(`  🎮 Hub "${hub.name}" (${hub.slug}) -> ${official.source}: ${official.url}`);
      if (!DRY_RUN) {
        const { error } = await supabase
          .from("game_hubs")
          .update({
            cover_image_url: nextCover,
            banner_image_url: nextBanner,
            updated_at: new Date().toISOString(),
          })
          .eq("id", hub.id);
        if (error) {
          console.error(`  ❌ Erro ao atualizar hub ${hub.slug}: ${error.message}`);
          continue;
        }
        updatedHubSlugs.push(hub.slug);
      }

      hubMap.set(hub.id, { ...hub, cover_image_url: nextCover, banner_image_url: nextBanner });
    }
    console.log(`  → ${hubsUpdated} game_hub(s) ${DRY_RUN ? "elegíveis para melhoria" : "atualizados"} via artwork oficial.\n`);
  }

  // 2. Carregar capas recentes publicadas (anti-repetição da Home)
  const recentCoverUrls = new Set<string>();
  const { data: recentRows } = await supabase
    .from("posts")
    .select("cover_image_url")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(30);
  for (const r of (recentRows || []) as Array<{ cover_image_url?: string | null }>) {
    if (r.cover_image_url) recentCoverUrls.add(r.cover_image_url);
  }

  // 3. Carregar posts publicados (mais recentes primeiro) e filtrar alvos
  const allPosts: PostRow[] = [];
  const cutoffIso =
    DAYS > 0 ? new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000).toISOString() : null;

  let from = 0;
  const pageSize = 500;
  while (true) {
    let query = supabase
      .from("posts")
      .select(
        "id, slug, title, excerpt, tldr, cover_image_url, game_metadata, game_hub_id, published_at, categories(slug)"
      )
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(from, from + pageSize - 1);

    if (cutoffIso) {
      query = query.gte("published_at", cutoffIso);
    }

    const { data, error } = await query;
    if (error) throw new Error(`Erro ao carregar posts: ${error.message}`);
    if (!data || data.length === 0) break;
    allPosts.push(...(data as unknown as PostRow[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  const eligiblePosts = allPosts.filter((post) => {
    if (!isTargetCover(post.cover_image_url)) return false;
    if (CATEGORY_FILTER && extractCategorySlug(post.categories) !== CATEGORY_FILTER) {
      return false;
    }
    return true;
  });

  const batch = eligiblePosts.slice(0, LIMIT);
  console.log(
    `📌 [Posts] Publicados lidos: ${allPosts.length} | Com Unsplash/inválido: ${eligiblePosts.length} | Lote atual: ${batch.length}\n`
  );

  const stats: Record<CoverSource | "would_use_ai", number> = {
    press_kit: 0,
    rawg: 0,
    steam: 0,
    hub: 0,
    ai_generated: 0,
    fallback: 0,
    manual: 0,
    would_use_ai: 0,
  };

  const updatedSlugs: string[] = [];
  const affectedCategories = new Set<string>();
  let updatedCount = 0;

  for (const post of batch) {
    const categorySlug = extractCategorySlug(post.categories);
    const hub = post.game_hub_id ? hubMap.get(post.game_hub_id) ?? null : null;

    // Em DRY_RUN nunca gasta créditos de Nano Banana: simula primeiro busca gratuita oficial/Hub
    const resolved = await resolveEditorialCover({
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      tldr: post.tldr,
      categorySlug,
      scrapedImageUrl: null,
      gameMetadata: post.game_metadata,
      hub,
      recentCoverUrls,
      supabase,
      imagePool,
      r2Config,
      allowAi: !SKIP_AI && !DRY_RUN,
      ignoreDailyCap: IGNORE_DAILY_CAP,
      generatedTodayCount: aiCoversGeneratedToday,
      maxAiPerDay,
    });

    if (DRY_RUN) {
      const wouldInvokeAi =
        resolved.source === "fallback" && !SKIP_AI && Boolean(imagePool) && r2Config.isConfigured;
      if (wouldInvokeAi) {
        stats.would_use_ai++;
        console.log(
          `  🧪 [DRY-RUN -> Nano Banana IA] [${categorySlug}] ${post.slug} ("${post.title.slice(0, 60)}")`
        );
      } else {
        stats[resolved.source]++;
        console.log(
          `  🧪 [DRY-RUN -> ${resolved.source}] [${categorySlug}] ${post.slug} -> ${resolved.url}`
        );
      }
      await sleep(60);
      continue;
    }

    const updatePayload: Record<string, any> = {
      cover_image_url: resolved.url,
      cover_source: resolved.source,
      updated_at: new Date().toISOString(),
    };

    let { error: updErr } = await supabase
      .from("posts")
      .update(updatePayload)
      .eq("id", post.id);

    if (updErr && String(updErr.message || "").includes("cover_source")) {
      delete updatePayload.cover_source;
      const retry = await supabase
        .from("posts")
        .update(updatePayload)
        .eq("id", post.id);
      updErr = retry.error;
    }

    if (updErr) {
      console.error(`  ❌ Erro ao atualizar post ${post.slug}: ${updErr.message}`);
      continue;
    }

    recentCoverUrls.add(resolved.url);
    if (resolved.source === "ai_generated") {
      aiCoversGeneratedToday++;
    }
    stats[resolved.source]++;
    updatedCount++;
    updatedSlugs.push(post.slug);
    affectedCategories.add(categorySlug);

    console.log(
      `  ✅ [${resolved.source}${resolved.modelUsed ? `:${resolved.modelUsed}` : ""}] [${categorySlug}] ${post.slug} -> ${resolved.url}`
    );
    await sleep(100);
  }

  // 4. Revalidação ISR sob demanda
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const revalidateSecret = (
    process.env.REVALIDATION_SECRET ||
    process.env.REVALIDATE_SECRET ||
    ""
  ).trim();

  if (!DRY_RUN && siteUrl && revalidateSecret && (updatedCount > 0 || hubsUpdated > 0)) {
    console.log(`\n🚀 Revalidando cache ISR em ${siteUrl}...`);
    const payloads: Array<Record<string, string>> = [
      {},
      { path: "/jogos" },
      ...Array.from(affectedCategories).map((categorySlug) => ({ categorySlug })),
      ...updatedHubSlugs.slice(0, 15).map((hubSlug) => ({ hubSlug })),
      ...updatedSlugs.slice(0, 30).map((slug) => ({ slug })),
    ];

    let okCount = 0;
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
        if (res.ok) okCount++;
      } catch {
        // Revalidação não-bloqueante
      }
      await sleep(80);
    }
    console.log(`  → ${okCount}/${payloads.length} rotas revalidadas.`);
  }

  console.log("\n====================================================================");
  if (DRY_RUN) {
    console.log(
      `✅ [DRY-RUN] Hubs elegíveis=${hubsUpdated} | Lote=${batch.length} (RAWG=${stats.rawg}, Steam=${stats.steam}, Hub=${stats.hub}, Irão para Nano Banana=${stats.would_use_ai}, Fallback Gamer=${stats.fallback})`
    );
  } else {
    console.log(
      `✅ Resumo: Hubs=${hubsUpdated} | Posts atualizados=${updatedCount}/${batch.length} (RAWG=${stats.rawg}, Steam=${stats.steam}, Hub=${stats.hub}, NanoBananaIA=${stats.ai_generated}, FallbackGamer=${stats.fallback})`
    );
  }
  console.log("====================================================================");
}

main().catch((err) => {
  console.error("💥 Erro fatal em backfill-editorial-covers:", err);
  process.exit(1);
});
