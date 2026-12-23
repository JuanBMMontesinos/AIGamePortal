import { createAdminClient } from "@/lib/supabase/server";
import { GeminiApiKeyAdminView, GeminiApiKeyDbStatus } from "@/types/database";
import {
  classifyGeminiError,
  maskApiKey,
  resolveDailyRequestsCount,
} from "@/lib/services/gemini-pool";
import { GEMINI_PING_MODELS } from "@/lib/config/gemini-models";
import {
  decryptApiKeyFromStorage,
  encryptApiKeyForStorage,
  isGeminiKeyEncryptionConfigured,
} from "@/lib/utils/key-crypto";
import { GoogleGenAI } from "@google/genai";

export interface ExtendedGeminiApiKeyView extends GeminiApiKeyAdminView {
  source: "database" | "environment";
  cooldown_remaining_seconds: number | null;
}

export interface GeminiKeysAdminKPIs {
  totalKeys: number;
  activeKeys: number;
  healthyKeys: number;
  coolingDownKeys: number;
  exhaustedDailyKeys: number;
  disabledKeys: number;
  invalidKeys: number;
  imageEnabledKeys: number;
  hasEnvImageKey: boolean;
  isEncryptionConfigured: boolean;
  totalSuccesses: number;
  totalErrors: number;
  totalRequests: number;
  successRatePercentage: number;
  isDatabaseConfigured: boolean;
  databaseKeysCount: number;
  environmentKeysCount: number;
}

/**
 * Consulta todas as chaves cadastradas no Supabase com mascaramento de segurança
 * e fallback visual para chaves configuradas em variáveis de ambiente.
 */
export async function getGeminiKeysAdmin(): Promise<ExtendedGeminiApiKeyView[]> {
  const supabase = createAdminClient();
  const now = Date.now();

  let dbKeys: ExtendedGeminiApiKeyView[] = [];

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("gemini_api_keys")
        .select("*")
        .order("priority", { ascending: true })
        .order("created_at", { ascending: true });

      if (!error && data && data.length > 0) {
        dbKeys = data.map((row: any) => {
          const decrypted = decryptApiKeyFromStorage(row.api_key);
          const cooldownTime = row.cooldown_until ? new Date(row.cooldown_until).getTime() : null;
          const remainingSec =
            cooldownTime && cooldownTime > now ? Math.ceil((cooldownTime - now) / 1000) : null;

          let status: GeminiApiKeyDbStatus = row.status || "healthy";
          if ((status === "cooling_down" || status === "exhausted_daily") && remainingSec === null) {
            status = "healthy";
          }

          return {
            id: row.id,
            label: row.label,
            masked_key: decrypted.key
              ? maskApiKey(decrypted.key)
              : "[Criptografada — segredo ausente]",
            is_active: Boolean(row.is_active),
            priority: row.priority || 1,
            supports_image_generation: Boolean(row.supports_image_generation),
            status,
            cooldown_until: row.cooldown_until,
            cooldown_remaining_seconds: remainingSec,
            daily_requests_count: resolveDailyRequestsCount(
              row.daily_requests_count,
              row.last_used_at,
              now
            ),
            total_requests: row.total_requests || (row.total_successes || 0) + (row.total_errors || 0),
            total_successes: row.total_successes || 0,
            total_errors: row.total_errors || 0,
            last_used_at: row.last_used_at,
            last_error_message: row.last_error_message,
            last_error_at: row.last_error_at || null,
            created_at: row.created_at,
            updated_at: row.updated_at,
            source: "database" as const,
          };
        });

        return dbKeys;
      }
    } catch (err) {
      console.warn("[GeminiKeysAdmin] Falha ao consultar chaves do Supabase:", err);
    }
  }

  // Fallback: Se o banco estiver vazio ou offline, carrega chaves das variáveis de ambiente
  const envKeysRaw = process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || "";
  const parsedEnvKeys = envKeysRaw
    .split(/[,\n]/)
    .map((k) => k.trim())
    .filter((k) => k.length > 0 && !k.startsWith("#") && !k.includes("your-google-ai"));

  const envViews: ExtendedGeminiApiKeyView[] = parsedEnvKeys.map((rawKey, idx) => ({
    id: `env-${idx + 1}`,
    label: `Conta Google ENV #${idx + 1}`,
    masked_key: maskApiKey(rawKey),
    is_active: true,
    priority: idx + 1,
    supports_image_generation: false,
    status: "healthy",
    cooldown_until: null,
    cooldown_remaining_seconds: null,
    daily_requests_count: 0,
    total_requests: 0,
    total_successes: 0,
    total_errors: 0,
    last_used_at: null,
    last_error_message: null,
    last_error_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    source: "environment" as const,
  }));

  return envViews;
}

/**
 * Calcula métricas e KPIs consolidados para o dashboard do pool
 */
export function calculateGeminiKeysKPIs(keys: ExtendedGeminiApiKeyView[]): GeminiKeysAdminKPIs {
  const totalKeys = keys.length;
  const activeKeys = keys.filter((k) => k.is_active).length;
  const healthyKeys = keys.filter((k) => k.is_active && k.status === "healthy").length;
  const coolingDownKeys = keys.filter((k) => k.is_active && k.status === "cooling_down").length;
  const exhaustedDailyKeys = keys.filter((k) => k.is_active && k.status === "exhausted_daily").length;
  const invalidKeys = keys.filter((k) => k.is_active && k.status === "invalid").length;
  const disabledKeys = keys.filter((k) => !k.is_active || k.status === "disabled").length;
  const imageEnabledKeys = keys.filter(
    (k) => k.is_active && Boolean(k.supports_image_generation)
  ).length;
  const rawEnvImageKeys = [
    ...(process.env.GEMINI_IMAGE_API_KEYS || "").split(/[,\n]/),
    ...(process.env.GEMINI_IMAGE_API_KEY || "").split(/[,\n]/),
  ]
    .map((k) => k.trim())
    .filter(
      (k) =>
        k.length >= 10 &&
        !k.startsWith("#") &&
        !k.toLowerCase().includes("your-") &&
        !k.toLowerCase().includes("placeholder")
    );
  const hasEnvImageKey = rawEnvImageKeys.length > 0;

  const totalSuccesses = keys.reduce((acc, k) => acc + (k.total_successes || 0), 0);
  const totalErrors = keys.reduce((acc, k) => acc + (k.total_errors || 0), 0);
  const totalRequests = totalSuccesses + totalErrors;

  const successRatePercentage =
    totalRequests > 0 ? Number(((totalSuccesses / totalRequests) * 100).toFixed(1)) : 100;

  const databaseKeysCount = keys.filter((k) => k.source === "database").length;
  const environmentKeysCount = keys.filter((k) => k.source === "environment").length;

  return {
    totalKeys,
    activeKeys,
    healthyKeys,
    coolingDownKeys,
    exhaustedDailyKeys,
    disabledKeys,
    invalidKeys,
    imageEnabledKeys,
    hasEnvImageKey,
    isEncryptionConfigured: isGeminiKeyEncryptionConfigured(),
    totalSuccesses,
    totalErrors,
    totalRequests,
    successRatePercentage,
    isDatabaseConfigured: databaseKeysCount > 0,
    databaseKeysCount,
    environmentKeysCount,
  };
}

/**
 * Cadastra uma nova chave no Supabase
 */
export async function createGeminiKeyAdmin(data: {
  label: string;
  api_key: string;
  priority?: number;
  supports_image_generation?: boolean;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  const supabase = createAdminClient();
  if (!supabase) {
    return {
      success: false,
      error: "Supabase Service Role não está configurado no servidor.",
    };
  }

  const cleanKey = (data.api_key || "").trim();
  const cleanLabel = (data.label || "").trim();

  if (!cleanLabel || cleanLabel.length < 2) {
    return { success: false, error: "O apelido da chave deve conter ao menos 2 caracteres." };
  }

  if (!cleanKey || cleanKey.length < 10) {
    return { success: false, error: "A chave de API informada é inválida ou muito curta." };
  }

  try {
    const storedApiKey = encryptApiKeyForStorage(cleanKey);
    const insertPayload: Record<string, any> = {
      label: cleanLabel,
      api_key: storedApiKey,
      priority: data.priority || 1,
      is_active: true,
      status: "healthy",
    };
    if (typeof data.supports_image_generation === "boolean") {
      insertPayload.supports_image_generation = data.supports_image_generation;
    }

    let { data: inserted, error } = await (supabase.from("gemini_api_keys") as any)
      .insert(insertPayload)
      .select("id")
      .single();

    if (error && String(error.message || "").includes("supports_image_generation")) {
      console.warn(
        "[GeminiKeysAdmin] Coluna supports_image_generation ainda não migrada; inserindo chave sem esta flag."
      );
      delete insertPayload.supports_image_generation;
      const retry = await (supabase.from("gemini_api_keys") as any)
        .insert(insertPayload)
        .select("id")
        .single();
      inserted = retry.data;
      error = retry.error;
    }

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, id: inserted?.id };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Atualiza campos operacionais da chave (is_active, priority, label, supports_image_generation)
 */
export async function updateGeminiKeyAdmin(
  id: string,
  updates: {
    is_active?: boolean;
    priority?: number;
    label?: string;
    supports_image_generation?: boolean;
  }
): Promise<{ success: boolean; error?: string }> {
  const supabase = createAdminClient();
  if (!supabase) {
    return { success: false, error: "Supabase Service Role não está configurado." };
  }

  try {
    const payload: Record<string, any> = { ...updates };
    let { error } = await (supabase.from("gemini_api_keys") as any)
      .update(payload)
      .eq("id", id);

    if (error && String(error.message || "").includes("supports_image_generation")) {
      console.warn(
        "[GeminiKeysAdmin] Coluna supports_image_generation ainda não migrada; aplique a migration 20261223000001."
      );
      delete payload.supports_image_generation;
      if (Object.keys(payload).length === 0) {
        return {
          success: false,
          error:
            "Aplique a migration 20261223000001_editorial_covers_and_image_keys.sql no Supabase para habilitar a flag de imagens por chave.",
        };
      }
      const retry = await (supabase.from("gemini_api_keys") as any)
        .update(payload)
        .eq("id", id);
      error = retry.error;
    }

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Remove uma chave permanentemente do banco de dados
 */
export async function deleteGeminiKeyAdmin(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = createAdminClient();
  if (!supabase) {
    return { success: false, error: "Supabase Service Role não está configurado." };
  }

  try {
    const { error } = await (supabase.from("gemini_api_keys") as any).delete().eq("id", id);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Reseta o cooldown de uma chave específica, retornando-a para 'healthy'
 */
export async function resetGeminiKeyCooldownAdmin(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = createAdminClient();
  if (!supabase) {
    return { success: false, error: "Supabase Service Role não está configurado." };
  }

  try {
    const { error } = await (supabase.from("gemini_api_keys") as any)
      .update({
        status: "healthy",
        cooldown_until: null,
        last_error_message: null,
      })
      .eq("id", id);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Reseta o cooldown de todas as chaves do pool
 */
export async function resetAllCooldownsAdmin(): Promise<{ success: boolean; error?: string }> {
  const supabase = createAdminClient();
  if (!supabase) {
    return { success: false, error: "Supabase Service Role não está configurado." };
  }

  try {
    const { error } = await (supabase.from("gemini_api_keys") as any)
      .update({
        status: "healthy",
        cooldown_until: null,
        last_error_message: null,
      })
      .in("status", ["cooling_down", "exhausted_daily"]);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Executa um teste de conectividade (Ping) em uma chave de API
 * Mede latência e valida se a chave responde no Google AI Studio.
 */
export async function testGeminiKeyPingAdmin(idOrKey: string): Promise<{
  success: boolean;
  latencyMs?: number;
  modelUsed?: string;
  message: string;
}> {
  let targetKey = idOrKey.trim();
  let dbRowId: string | null = null;
  const supabase = createAdminClient();

  // Se for um UUID, consulta e descriptografa a chave real no Supabase
  if (targetKey.includes("-") && targetKey.length === 36) {
    dbRowId = targetKey;
    if (supabase) {
      const { data } = await (supabase.from("gemini_api_keys") as any)
        .select("api_key")
        .eq("id", targetKey)
        .single();
      if (data?.api_key) {
        const decrypted = decryptApiKeyFromStorage(data.api_key);
        if (!decrypted.key) {
          return {
            success: false,
            message:
              "Não foi possível descriptografar esta chave com o GEMINI_KEYS_ENCRYPTION_SECRET atual.",
          };
        }
        targetKey = decrypted.key;
      }
    }
  }

  if (!targetKey || targetKey.length < 10) {
    return { success: false, message: "Chave inválida para teste." };
  }

  const client = new GoogleGenAI({ apiKey: targetKey });
  const testModels = [...GEMINI_PING_MODELS];
  const start = Date.now();

  for (const model of testModels) {
    try {
      const res = await client.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: "Hello" }] }],
        config: { maxOutputTokens: 5 },
      });

      const latencyMs = Date.now() - start;
      if (res.text !== undefined) {
        if (dbRowId && supabase) {
          await (supabase.from("gemini_api_keys") as any)
            .update({
              status: "healthy",
              cooldown_until: null,
              last_error_message: null,
            })
            .eq("id", dbRowId)
            .neq("status", "disabled");
        }

        return {
          success: true,
          latencyMs,
          modelUsed: model,
          message: `Conexão bem-sucedida! Modelo ${model} respondeu em ${latencyMs}ms.`,
        };
      }
    } catch (err: any) {
      const raw = String(err?.message || err);
      const classification = classifyGeminiError(err);

      if (classification.isAuthInvalid) {
        if (dbRowId && supabase) {
          await (supabase.from("gemini_api_keys") as any)
            .update({
              status: "invalid",
              cooldown_until: null,
              last_error_message: raw.slice(0, 500),
              last_error_at: new Date().toISOString(),
            })
            .eq("id", dbRowId);
        }
        return {
          success: false,
          latencyMs: Date.now() - start,
          message: `Chave inválida ou revogada: ${raw.slice(0, 180)}`,
        };
      }

      // Se for erro específico do modelo (404/not available), tenta o próximo modelo
      if (raw.includes("404") || raw.includes("not found") || raw.includes("no longer available")) {
        continue;
      }
      return {
        success: false,
        latencyMs: Date.now() - start,
        message: `Falha na API: ${raw.slice(0, 180)}`,
      };
    }
  }

  return {
    success: false,
    latencyMs: Date.now() - start,
    message: "Nenhum modelo candidato respondeu com sucesso para esta chave.",
  };
}
