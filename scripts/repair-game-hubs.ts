import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { createClient } from "@supabase/supabase-js";
import { Type } from "@google/genai";
import { GeminiPool } from "../lib/services/gemini-pool";
import { GEMINI_GENERATION_MODELS } from "../lib/config/gemini-models";
import { enrichGameMetadata } from "../lib/services/game-enricher";
import {
  sanitizePlainSynopsis,
  validateHubSynopsis,
} from "../lib/utils/markdown-sanitizer";
import { isUnconfirmedPlaceholder, sanitizeMetadataText } from "../lib/utils";

const DRY_RUN = process.argv.includes("--dry-run");

interface HubRow {
  id: string;
  name: string;
  slug: string;
  developer: string;
  publisher: string;
  release_date: string;
  platforms: string[];
  metacritic_score: number | null;
  synopsis: string;
}

interface PostMetaRow {
  game_hub_id: string | null;
  game_metadata: {
    developer?: string | null;
    publisher?: string | null;
    release_date?: string | null;
    platforms?: string[] | null;
    metacritic_score?: number | null;
  } | null;
}

function isPlaceholderField(val?: string | null): boolean {
  if (!val) return true;
  if (isUnconfirmedPlaceholder(val)) return true;
  return /est[úu]dio\s+n[ãa]o\s+confirmado|editora\s+n[ãa]o\s+confirmada|a\s+definir/i.test(
    val.trim()
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms (${label})`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateCleanHubInfo(
  ai: GeminiPool,
  hubName: string,
  needsSynopsis: boolean,
  needsDev: boolean,
  needsPub: boolean
): Promise<{ synopsis?: string; developer?: string; publisher?: string } | null> {
  const prompt = `
Você é o editor de fichas técnicas do portal Made By AI Games.
Para o jogo "${hubName}", retorne dados factuais e concisos em JSON.

REGRAS ESTRITAS:
- synopsis: escreva EXATAMENTE 2 parágrafos curtos em português do Brasil (total entre 250 e 750 caracteres). Use TEXTO PURO sem Markdown (PROIBIDO usar **, ##, listas ou \\n literal). Descreva apenas premissa e estilo de jogo confirmados, sem repetir frases nem inventar datas.
- developer: estúdio desenvolvedor oficial (se não tiver certeza absoluta, retorne "").
- publisher: empresa publicadora oficial (se não tiver certeza absoluta, retorne "").
- Necessidades desta chamada: synopsis=${needsSynopsis}, developer=${needsDev}, publisher=${needsPub}.
`.trim();

  const repairModels = ["gemini-3.5-flash-lite", "gemini-flash-latest", ...GEMINI_GENERATION_MODELS];
  const tried = new Set<string>();
  for (const model of repairModels) {
    if (tried.has(model) || tried.size >= 2) continue;
    tried.add(model);
    try {
      const response = await withTimeout(
        ai.execute(
          (client) =>
            client.models.generateContent({
              model,
              config: {
                maxOutputTokens: 1536,
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  required: ["synopsis"],
                  properties: {
                    synopsis: { type: Type.STRING },
                    developer: { type: Type.STRING },
                    publisher: { type: Type.STRING },
                  },
                },
              },
              contents: [{ role: "user", parts: [{ text: prompt }] }],
            }),
          { contextName: `RepairHub:${model}:${hubName}`, waitIfShortCooldown: false }
        ),
        15000,
        `${model}:${hubName}`
      );

      if (!response.text) continue;
      const cleanJson = response.text
        .replace(/^```json\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      const parsed = JSON.parse(cleanJson) as {
        synopsis?: string;
        developer?: string;
        publisher?: string;
      };

      const cleanSyn = sanitizePlainSynopsis(parsed.synopsis, 850);
      if (needsSynopsis && !validateHubSynopsis(cleanSyn).valid) {
        console.warn(`    ⚠️ [${hubName}] Sinopse gerada por ${model} falhou validação; tentando próximo.`);
        continue;
      }

      return {
        synopsis: cleanSyn,
        developer: sanitizeMetadataText(parsed.developer),
        publisher: sanitizeMetadataText(parsed.publisher),
      };
    } catch (err: any) {
      console.warn(`    ⚠️ [${hubName}] Falha em ${model}: ${err?.message || err}`);
    }
  }

  return null;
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
    `🎮 [Repair Game Hubs] Modo: ${DRY_RUN ? "DRY-RUN (sem escrita)" : "PRODUÇÃO (atualizando Supabase)"}`
  );
  console.log("====================================================================\n");

  const { data: hubsData, error: hErr } = await supabase
    .from("game_hubs")
    .select("id, name, slug, developer, publisher, release_date, platforms, metacritic_score, synopsis")
    .order("name", { ascending: true });

  if (hErr || !hubsData) {
    throw new Error(`Erro ao carregar game_hubs: ${hErr?.message}`);
  }

  const hubs = hubsData as HubRow[];
  const { data: postMetaRows } = await supabase
    .from("posts")
    .select("game_hub_id, game_metadata")
    .eq("status", "published")
    .not("game_hub_id", "is", null)
    .limit(2000);

  const metaByHub = new Map<string, PostMetaRow["game_metadata"][]>();
  for (const row of (postMetaRows || []) as PostMetaRow[]) {
    if (!row.game_hub_id || !row.game_metadata) continue;
    const arr = metaByHub.get(row.game_hub_id) || [];
    arr.push(row.game_metadata);
    metaByHub.set(row.game_hub_id, arr);
  }

  let ai: GeminiPool | null = null;
  if (!DRY_RUN) {
    try {
      ai = await GeminiPool.fromSupabaseOrEnv(supabase, { waitIfShortCooldown: true });
    } catch (err: any) {
      console.warn(`⚠️ Pool Gemini indisponível (${err?.message}). Apenas fallback determinístico/RAWG será usado.`);
    }
  }

  let synopsisFixedCount = 0;
  let devEnrichedCount = 0;
  const updatedSlugs: string[] = [];

  const targetHubs = hubs.filter(
    (hub) =>
      !validateHubSynopsis(hub.synopsis).valid ||
      isPlaceholderField(hub.developer) ||
      isPlaceholderField(hub.publisher)
  );
  console.log(`📌 Hubs elegíveis para reparo/enriquecimento: ${targetHubs.length}/${hubs.length}\n`);

  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, Math.max(1, targetHubs.length)) }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= targetHubs.length) break;
        const hub = targetHubs[idx];
        const synCheck = validateHubSynopsis(hub.synopsis);
        const needsSynopsis = !synCheck.valid;
        const needsDev = isPlaceholderField(hub.developer);
        const needsPub = isPlaceholderField(hub.publisher);
        if (!needsSynopsis && !needsDev && !needsPub) continue;

    const patch: Record<string, any> = {};

    // 1. Enriquecer metadados via RAWG + posts vinculados se faltar dev/pub
    if (needsDev || needsPub) {
      const linkedMetas = metaByHub.get(hub.id) || [];
      const linkedDev = linkedMetas
        .map((m) => sanitizeMetadataText(m?.developer))
        .find((d) => d && !isPlaceholderField(d));
      const linkedPub = linkedMetas
        .map((m) => sanitizeMetadataText(m?.publisher))
        .find((p) => p && !isPlaceholderField(p));

      const enriched = await enrichGameMetadata(hub.name, {
        game_name: hub.name,
        developer: linkedDev || (needsDev ? null : hub.developer),
        publisher: linkedPub || (needsPub ? null : hub.publisher),
        release_date: isPlaceholderField(hub.release_date) ? null : hub.release_date,
        platforms: hub.platforms,
        metacritic_score: hub.metacritic_score,
      });

      if (needsDev && enriched.developer && !isPlaceholderField(enriched.developer)) {
        patch.developer = enriched.developer;
      }
      if (needsPub && enriched.publisher && !isPlaceholderField(enriched.publisher)) {
        patch.publisher = enriched.publisher;
      }
      if (typeof enriched.metacritic_score === "number" && !hub.metacritic_score) {
        patch.metacritic_score = enriched.metacritic_score;
      }
    }

    // 2. Regenerar sinopse corrompida (ou complementar dev/pub via Gemini se ainda faltarem)
    if (needsSynopsis) {
      if (DRY_RUN) {
        patch.synopsis = `[REGENERAR: motivos=${synCheck.reasons.join(",")}]`;
      } else {
        let nextSynopsis: string | null = null;
        if (ai) {
          const aiRes = await generateCleanHubInfo(
            ai,
            hub.name,
            true,
            needsDev && !patch.developer,
            needsPub && !patch.publisher
          );
          if (aiRes?.synopsis && validateHubSynopsis(aiRes.synopsis).valid) {
            nextSynopsis = aiRes.synopsis;
          }
          if (needsDev && !patch.developer && aiRes?.developer && !isPlaceholderField(aiRes.developer)) {
            patch.developer = aiRes.developer;
          }
          if (needsPub && !patch.publisher && aiRes?.publisher && !isPlaceholderField(aiRes.publisher)) {
            patch.publisher = aiRes.publisher;
          }
        }

        if (!nextSynopsis) {
          // Fallback determinístico seguro e limpo caso Gemini falhe
          const devLabel = patch.developer || (!isPlaceholderField(hub.developer) ? hub.developer : "");
          const devClause = devLabel ? ` desenvolvido por ${devLabel}` : "";
          nextSynopsis = `Central de cobertura de ${hub.name}${devClause} no Made By AI Games, reunindo notícias oficiais, atualizações e ficha técnica completa.\n\nAcompanhe nesta página a linha do tempo cronológica de novidades, plataformas confirmadas e lançamentos relacionados ao título.`;
        }
        patch.synopsis = nextSynopsis;
      }
    }

    if (Object.keys(patch).length > 0) {
      if (patch.synopsis) synopsisFixedCount++;
      if (patch.developer) devEnrichedCount++;
      console.log(
        `  🎮 ${hub.name} (${hub.slug}): ${
          patch.synopsis ? `sinopse(${synCheck.reasons.join(",")})` : ""
        } ${patch.developer ? `dev="${patch.developer}"` : ""} ${
          patch.publisher ? `pub="${patch.publisher}"` : ""
        }`
      );

      if (!DRY_RUN) {
        patch.updated_at = new Date().toISOString();
        const { error: updErr } = await supabase
          .from("game_hubs")
          .update(patch)
          .eq("id", hub.id);
        if (updErr) {
          console.error(`    ❌ Erro ao atualizar hub ${hub.slug}: ${updErr.message}`);
        } else {
          updatedSlugs.push(hub.slug);
        }
      }
    }
      }
    })
  );

  // Revalidar cache ISR
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const revalidateSecret = (
    process.env.REVALIDATION_SECRET ||
    process.env.REVALIDATE_SECRET ||
    ""
  ).trim();

  if (!DRY_RUN && siteUrl && revalidateSecret && updatedSlugs.length > 0) {
    console.log(`\n🚀 Revalidando cache ISR em ${siteUrl} para ${updatedSlugs.length} hub(s)...`);
    for (const payload of [{ path: "/jogos" }, { path: "/sitemap.xml" }, ...updatedSlugs.map((hubSlug) => ({ hubSlug }))]) {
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

  if (ai && !DRY_RUN) {
    await ai.persistTelemetryToSupabase(supabase);
  }

  console.log("\n====================================================================");
  console.log(
    `✅ Resumo: Sinopses reparadas=${synopsisFixedCount} | Desenvolvedoras preenchidas=${devEnrichedCount}`
  );
  console.log("====================================================================");
}

main().catch((err) => {
  console.error("💥 Erro fatal em repair-game-hubs:", err);
  process.exit(1);
});
