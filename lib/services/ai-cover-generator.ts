import { GoogleGenAI } from "@google/genai";
import { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { GEMINI_IMAGE_MODELS } from "../config/gemini-models";
import { GeminiPool } from "./gemini-pool";
import {
  buildCoverObjectKey,
  resolveR2CoversConfig,
  ResolvedR2Config,
  uploadCoverImageToR2,
} from "./r2-storage";
import { logAISuccess, logAITask } from "./logger";

export const DEFAULT_MAX_AI_COVERS_PER_DAY = 10;

export interface EditorialCoverPromptInput {
  title: string;
  excerpt?: string | null;
  tldr?: string[] | null;
  categorySlug?: string | null;
  gameName?: string | null;
  genre?: string | null;
  platforms?: string[] | null;
}

export type AiCoverFailureReason =
  | "daily_cap_reached"
  | "no_paid_image_key"
  | "r2_not_configured"
  | "generation_failed"
  | "upload_failed";

export interface GenerateAndUploadCoverResult {
  ok: boolean;
  url?: string;
  objectKey?: string;
  modelUsed?: string;
  width?: number;
  height?: number;
  reason?: AiCoverFailureReason;
  error?: string;
}

/**
 * Lê o limite diário de capas geradas por IA (MAX_AI_COVERS_PER_DAY).
 * Padrão: 10 imagens/dia (~US$ 10/mês no pior cenário em 1K). Use 0 para ilimitado.
 */
export function getMaxAiCoversPerDay(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.MAX_AI_COVERS_PER_DAY;
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_MAX_AI_COVERS_PER_DAY;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_MAX_AI_COVERS_PER_DAY;
  }
  return parsed;
}

/**
 * Calcula o início do dia atual no fuso horário de Brasília (America/Sao_Paulo, UTC-3) em ISO UTC.
 */
export function getStartOfDayBrUtcIso(now: Date = new Date()): string {
  const nowBr = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(nowBr.getUTCFullYear(), nowBr.getUTCMonth(), nowBr.getUTCDate(), 3, 0, 0)
  ).toISOString();
}

/**
 * Conta quantas capas geradas por IA já foram persistidas hoje (BRT) no Supabase.
 * Mantém fallback seguro por padrão de URL `%/covers/%` caso a migration `cover_source`
 * ainda não tenha sido aplicada.
 */
export async function countAiCoversGeneratedToday(
  supabase?: SupabaseClient | null,
  now: Date = new Date()
): Promise<number> {
  if (!supabase) return 0;
  const startOfDayIso = getStartOfDayBrUtcIso(now);

  try {
    const { count, error } = await supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("cover_source", "ai_generated")
      .gte("updated_at", startOfDayIso);

    if (!error) {
      return count ?? 0;
    }

    if (String(error.message || "").includes("cover_source")) {
      const fallback = await supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .ilike("cover_image_url", "%/covers/%")
        .gte("updated_at", startOfDayIso);
      return fallback.count ?? 0;
    }
  } catch {
    // Fail-open defensivo para não bloquear geração por erro transitório de contagem
  }

  return 0;
}

function inferVisualDirection(input: EditorialCoverPromptInput): string {
  const combined = [
    input.title,
    input.excerpt || "",
    ...(Array.isArray(input.tldr) ? input.tldr : []),
    input.gameName || "",
    input.genre || "",
    input.categorySlug || "",
  ]
    .join(" ")
    .toLowerCase();

  if (
    /\b(star wars|kotor|sci-fi|scifi|space|galaxy|cyberpunk|futuristic|mecha|halo|mass effect|destiny|metroid|alien)\b/i.test(
      combined
    )
  ) {
    return "cinematic dark sci-fi spacefaring RPG concept art, ancient alien ruins and distant starship silhouette under dramatic volumetric nebula and glowing energy lighting";
  }

  if (
    /\b(horror|terror|resident evil|silent hill|outlast|zombie|nightmare|survival horror|darkness|haunted)\b/i.test(
      combined
    )
  ) {
    return "moody psychological survival horror game environment concept art, fog-drenched abandoned corridor illuminated by eerie emerald and dim tungsten light rays";
  }

  if (
    /\b(rpg|fantasy|zelda|elden ring|souls|dragon|medieval|witcher|diablo|baldur|final fantasy|castlevania|magic|sword)\b/i.test(
      combined
    )
  ) {
    return "epic dark fantasy video game concept art, monumental ancient castle ruins, glowing arcane embers and misty mountain horizon at twilight";
  }

  if (
    /\b(gpu|rtx|radeon|cpu|processador|placa de vídeo|hardware|ssd|monitor|console|handheld|portátil|switch 2|steam deck|ps5|ps6|xbox|chip|ray tracing)\b/i.test(
      combined
    ) ||
    input.categorySlug === "hardware"
  ) {
    return "sleek futuristic gaming hardware studio concept art, stylized next-gen graphics processor architecture and dark matte chassis with subtle cyan and violet rim lighting";
  }

  if (
    /\b(assinatura|subscription|game pass|ps plus|indústria|mercado|aquisição|estúdio|demiss|layoff|ceo|vendas|receita|streaming|cloud gaming|publisher|lançamento)\b/i.test(
      combined
    ) ||
    input.categorySlug === "industria"
  ) {
    return "futuristic dark gaming lounge and holographic digital game library concept art, sleek minimalist next-generation console and glowing controller floating over a luminous purple-and-cyan interactive grid";
  }

  if (
    /\b(corrida|racing|forza|gran turismo|f1|rally|drift|car)\b/i.test(combined)
  ) {
    return "high-speed nocturnal street racing video game concept art, rain-slicked neon reflections, motion blur tail lights and dramatic cinematic lighting";
  }

  if (input.categorySlug === "pc-gaming") {
    return "atmospheric dark esports and high-end PC gaming concept art, dramatic volumetric purple and cyan glow across a minimalist futuristic gaming arena and luminous battle station";
  }

  if (input.categorySlug === "nintendo") {
    return "vibrant yet atmospheric modern adventure video game concept art, stylized floating islands, luminous crystalline shrines and dramatic golden-violet sky";
  }

  if (input.categorySlug === "playstation") {
    return "cinematic prestige action-adventure video game concept art, dramatic deep sapphire and electric indigo volumetric lighting over a sweeping monumental vista";
  }

  if (input.categorySlug === "xbox") {
    return "bold next-generation action video game concept art, atmospheric obsidian sci-fi citadel with dramatic emerald and steel-blue rim lighting";
  }

  return "cinematic high-contrast modern video game editorial concept art, moody dark atmospheric world with dramatic volumetric purple and cyan rim lighting";
}

/**
 * Monta um prompt de direção de arte editorial em inglês otimizado para o Nano Banana 2.1:
 * - Arte conceitual cinemática/3D atmosférica adaptada ao tema da matéria
 * - Sem textos, sem logotipos registrados, sem marcas d'água, sem rostos reais
 * - Enquadramento centralizado compatível com 16:9 (portal/Discover) e 4:5 (Instagram)
 */
export function buildEditorialCoverPrompt(input: EditorialCoverPromptInput): string {
  const visualDirection = inferVisualDirection(input);
  const cleanTitle = (input.title || "Gaming news").replace(/\s+/g, " ").trim().slice(0, 140);
  const cleanContext = (
    input.excerpt ||
    (Array.isArray(input.tldr) && input.tldr[0]) ||
    ""
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);

  const subjectHints: string[] = [];
  if (input.gameName?.trim()) {
    subjectHints.push(`Inspired by the themes and atmosphere of: ${input.gameName.trim()}`);
  }
  if (input.genre?.trim()) {
    subjectHints.push(`Genre mood: ${input.genre.trim()}`);
  }
  if (Array.isArray(input.platforms) && input.platforms.length > 0) {
    subjectHints.push(`Gaming ecosystem context: ${input.platforms.slice(0, 3).join(", ")}`);
  }

  return [
    `Create a widescreen 16:9 editorial cover artwork for a gaming news article.`,
    `Visual direction: ${visualDirection}.`,
    `Article topic: "${cleanTitle}".`,
    cleanContext ? `Editorial context: ${cleanContext}.` : "",
    subjectHints.length > 0 ? `${subjectHints.join(". ")}.` : "",
    `Art style: polished high-contrast dark 3D editorial concept art, rich cinematic lighting, deep shadows, subtle atmospheric haze, crisp focal detail, ultra-clean modern gaming magazine aesthetic.`,
    `Composition: place the primary focal subject cleanly within the central two-thirds of the frame with balanced negative space so it crops gracefully to both 16:9 widescreen and 4:5 vertical social cards.`,
    `Strict constraints: ZERO text, ZERO letters, ZERO numbers, ZERO titles, ZERO logos, ZERO trademarks, ZERO watermarks, ZERO UI HUD elements, ZERO corporate office meetings, and ZERO recognizable real-world human faces.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Extrai a imagem base64 retornada pelo endpoint Interactions (`output_image` ou fallback em `steps`/`outputs`).
 */
export function extractGeneratedImageBase64(interaction: any): string | null {
  const direct = interaction?.output_image?.data;
  if (typeof direct === "string" && direct.length > 0) {
    return direct;
  }

  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const content = Array.isArray(steps[i]?.content) ? steps[i].content : [];
    for (let j = content.length - 1; j >= 0; j--) {
      const part = content[j];
      if (part?.type === "image" && typeof part?.data === "string" && part.data.length > 0) {
        return part.data;
      }
    }
  }

  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i--) {
    const part = outputs[i];
    if (part?.type === "image" && typeof part?.data === "string" && part.data.length > 0) {
      return part.data;
    }
  }

  return null;
}

/**
 * Pós-processa a imagem gerada com `sharp`:
 * - Achata eventual canal alfa sobre `#0a0a0f`
 * - Garante largura >= 1200px (1376x768) para Google Discover
 * - Converte para JPEG sRGB progressivo otimizado (compatível com Web, Discover, OG, Meta/Instagram e X)
 */
export async function normalizeGeneratedCoverBuffer(
  rawBuffer: Buffer
): Promise<{ buffer: Buffer; width: number; height: number }> {
  if (!rawBuffer || rawBuffer.byteLength === 0) {
    throw new Error("Buffer de imagem vazio recebido do modelo gerador.");
  }

  const meta = await sharp(rawBuffer).metadata();
  let pipeline = sharp(rawBuffer)
    .rotate()
    .flatten({ background: { r: 10, g: 10, b: 15 } })
    .toColorspace("srgb");

  const currentWidth = meta.width ?? 0;
  if (currentWidth > 0 && currentWidth < 1200) {
    pipeline = pipeline.resize(1376, 768, {
      fit: "cover",
      position: "centre",
    });
  }

  const outputBuffer = await pipeline
    .jpeg({
      quality: 86,
      mozjpeg: true,
      progressive: true,
    })
    .toBuffer();

  const outMeta = await sharp(outputBuffer).metadata();
  return {
    buffer: outputBuffer,
    width: outMeta.width ?? 1376,
    height: outMeta.height ?? 768,
  };
}

/**
 * Gera a imagem editorial 16:9 em 1K (1376x768) usando Nano Banana 2.1 (fallback: Nano Banana 2 Lite)
 * exclusivamente a partir do pool isolado de chaves Paid Tier.
 */
export async function generateEditorialCoverImageBuffer(params: {
  imagePool: GeminiPool;
  prompt: string;
  models?: readonly string[];
}): Promise<{ buffer: Buffer; width: number; height: number; modelUsed: string }> {
  const candidateModels =
    params.models && params.models.length > 0 ? params.models : GEMINI_IMAGE_MODELS;
  let lastError: unknown;

  for (const model of candidateModels) {
    try {
      const base64Data = await params.imagePool.execute(
        async (_client, keyEntry) => {
          const betaClient = new GoogleGenAI({
            apiKey: keyEntry.key,
            httpOptions: { apiVersion: "v1beta" },
          });

          const interaction = await (betaClient as any).interactions.create({
            model,
            input: params.prompt,
            response_format: {
              type: "image",
              aspect_ratio: "16:9",
              image_size: "1K",
            },
          });

          const data = extractGeneratedImageBase64(interaction);
          if (!data) {
            throw new Error(`Modelo ${model} não retornou imagem base64 válida.`);
          }
          return data;
        },
        {
          contextName: `AiCover:${model}`,
          isolateAuthErrorsFromDb: true,
          waitIfShortCooldown: false,
        }
      );

      const rawBuffer = Buffer.from(base64Data, "base64");
      const normalized = await normalizeGeneratedCoverBuffer(rawBuffer);
      return {
        ...normalized,
        modelUsed: model,
      };
    } catch (err) {
      lastError = err;
      console.warn(
        `     ⚠️ [AiCover] Modelo ${model} falhou ao gerar capa:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  throw new Error(
    `Todos os modelos Nano Banana falharam: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}

/**
 * Pipeline completo de geração e hospedagem de capa editorial com IA:
 * 1. Verifica cota diária BRT (`MAX_AI_COVERS_PER_DAY`)
 * 2. Verifica disponibilidade de chave Paid Tier isolada (`GeminiPool.fromImageKeysOrEnv`)
 * 3. Verifica configuração do Cloudflare R2 (`resolveR2CoversConfig`)
 * 4. Gera imagem 16:9 1K (`1376x768`) via Nano Banana 2.1, normaliza via `sharp` e sobe para R2
 * 5. Registra telemetria em `ai_system_logs` sem nunca lançar erro fatal.
 */
export async function generateAndUploadEditorialCover(params: {
  slug: string;
  promptInput: EditorialCoverPromptInput;
  supabase?: SupabaseClient | null;
  imagePool?: GeminiPool | null;
  r2Config?: ResolvedR2Config;
  ignoreDailyCap?: boolean;
  generatedTodayCount?: number;
  maxPerDay?: number;
  models?: readonly string[];
}): Promise<GenerateAndUploadCoverResult> {
  const maxPerDay =
    typeof params.maxPerDay === "number" ? params.maxPerDay : getMaxAiCoversPerDay();

  // 1. Governança de custo diário (BRT)
  if (!params.ignoreDailyCap && maxPerDay > 0) {
    const generatedToday =
      typeof params.generatedTodayCount === "number"
        ? params.generatedTodayCount
        : await countAiCoversGeneratedToday(params.supabase);

    if (generatedToday >= maxPerDay) {
      try {
        await logAITask({
          service: "ai_cover",
          action: "generate_cover",
          level: "info",
          status: "skipped",
          task_completed: false,
          failure_reason_code: "AI_COVER_QUOTA_REACHED",
          message: `Teto diário de capas IA atingido (${generatedToday}/${maxPerDay}) para "${params.promptInput.title}".`,
          metadata: {
            slug: params.slug,
            generated_today: generatedToday,
            max_per_day: maxPerDay,
          },
        });
      } catch {}

      return {
        ok: false,
        reason: "daily_cap_reached",
        error: `Teto diário de capas IA atingido (${generatedToday}/${maxPerDay}).`,
      };
    }
  }

  // 2. Pool isolado de chaves Paid Tier
  const pool =
    params.imagePool !== undefined
      ? params.imagePool
      : await GeminiPool.fromImageKeysOrEnv(params.supabase);

  if (!pool) {
    try {
      await logAITask({
        service: "ai_cover",
        action: "generate_cover",
        level: "info",
        status: "skipped",
        task_completed: false,
        failure_reason_code: "AI_COVER_NO_PAID_KEY",
        message: `Nenhuma chave Paid Tier habilitada para Nano Banana ao gerar capa de "${params.promptInput.title}".`,
        metadata: { slug: params.slug },
      });
    } catch {}

    return {
      ok: false,
      reason: "no_paid_image_key",
      error: "Nenhuma chave Paid Tier configurada (GEMINI_IMAGE_API_KEY ou flag em /admin/chaves-ia).",
    };
  }

  // 3. Configuração do Cloudflare R2
  const r2Config = params.r2Config ?? resolveR2CoversConfig();
  if (!r2Config.isConfigured) {
    const missing = [...r2Config.missingFields, ...r2Config.invalidFields].join(", ");
    try {
      await logAITask({
        service: "ai_cover",
        action: "upload_cover",
        level: "warn",
        status: "skipped",
        task_completed: false,
        failure_reason_code: "AI_COVER_R2_NOT_CONFIGURED",
        message: `Cloudflare R2 de capas não configurado (${missing}) para "${params.promptInput.title}".`,
        metadata: { slug: params.slug, missing },
      });
    } catch {}

    return {
      ok: false,
      reason: "r2_not_configured",
      error: `Cloudflare R2 não configurado (${missing}).`,
    };
  }

  // 4. Geração com Nano Banana + normalização sharp
  const prompt = buildEditorialCoverPrompt(params.promptInput);
  let generated: { buffer: Buffer; width: number; height: number; modelUsed: string };

  try {
    generated = await generateEditorialCoverImageBuffer({
      imagePool: pool,
      prompt,
      models: params.models,
    });
  } catch (genErr: any) {
    const errMsg = genErr?.message || String(genErr);
    try {
      await logAITask({
        service: "ai_cover",
        action: "generate_cover",
        level: "warn",
        status: "failed",
        task_completed: false,
        failure_reason_code: "AI_COVER_GENERATION_FAILED",
        message: `Falha ao gerar capa Nano Banana para "${params.promptInput.title}": ${errMsg}`,
        error: genErr,
        metadata: { slug: params.slug },
        is_retryable: true,
      });
    } catch {}

    return {
      ok: false,
      reason: "generation_failed",
      error: errMsg,
    };
  }

  // 5. Upload para Cloudflare R2 (chave imutável covers/YYYY/MM/<slug>-<hex>.jpg)
  const objectKey = buildCoverObjectKey(params.slug, "jpg");
  try {
    const uploaded = await uploadCoverImageToR2({
      imageBuffer: generated.buffer,
      objectKey,
      contentType: "image/jpeg",
      config: r2Config,
    });

    try {
      await logAISuccess(
        "ai_cover",
        "generate_cover",
        `Capa editorial gerada (${generated.modelUsed}, ${generated.width}x${generated.height}) e enviada ao R2 para "${params.promptInput.title}"`,
        {
          slug: params.slug,
          model: generated.modelUsed,
          object_key: uploaded.objectKey,
          public_url: uploaded.publicUrl,
          size_bytes: uploaded.sizeBytes,
          width: generated.width,
          height: generated.height,
        }
      );
    } catch {}

    return {
      ok: true,
      url: uploaded.publicUrl,
      objectKey: uploaded.objectKey,
      modelUsed: generated.modelUsed,
      width: generated.width,
      height: generated.height,
    };
  } catch (uploadErr: any) {
    const errMsg = uploadErr?.message || String(uploadErr);
    try {
      await logAITask({
        service: "ai_cover",
        action: "upload_cover",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "AI_COVER_UPLOAD_ERROR",
        message: `Falha ao subir capa gerada no R2 para "${params.promptInput.title}": ${errMsg}`,
        error: uploadErr,
        metadata: { slug: params.slug, object_key: objectKey },
        is_retryable: true,
      });
    } catch {}

    return {
      ok: false,
      reason: "upload_failed",
      error: errMsg,
    };
  }
}
