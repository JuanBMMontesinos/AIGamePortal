import { GoogleGenAI } from "@google/genai";
import { SupabaseClient } from "@supabase/supabase-js";
import { decryptApiKeyFromStorage } from "../utils/key-crypto";

export type GeminiKeyStatus =
  | "healthy"
  | "cooling_down"
  | "exhausted_daily"
  | "disabled"
  | "invalid";

export interface GeminiKeyInitOptions {
  key: string;
  label?: string;
  dbId?: string | null;
  priority?: number;
  supportsImageGeneration?: boolean;
  status?: GeminiKeyStatus;
  cooldownUntil?: number | null;
  totalSuccesses?: number;
  totalErrors?: number;
  dailyRequestsCount?: number;
  lastUsedAt?: number | null;
  source?: "database" | "environment";
}

export interface GeminiKeyEntry {
  id: string;
  dbId: string | null;
  key: string;
  maskedKey: string;
  label: string;
  priority: number;
  supportsImageGeneration: boolean;
  source: "database" | "environment";
  client: GoogleGenAI;
  status: GeminiKeyStatus;
  cooldownUntil: number | null; // Timestamp em milissegundos
  totalSuccesses: number;
  totalErrors: number;
  dailyRequestsCount: number;
  consecutiveErrors: number;
  lastUsedAt: number | null;
  lastErrorMessage?: string | null;
}

export interface GeminiKeyStatusSummary {
  id: string;
  dbId: string | null;
  label: string;
  maskedKey: string;
  priority: number;
  supportsImageGeneration: boolean;
  source: "database" | "environment";
  status: GeminiKeyStatus;
  cooldownRemainingSeconds: number | null;
  totalSuccesses: number;
  totalErrors: number;
  dailyRequestsCount: number;
  lastUsedAt: string | null;
  lastErrorMessage?: string | null;
}

export interface GeminiPoolStatus {
  totalKeys: number;
  healthyKeys: number;
  coolingDownKeys: number;
  exhaustedDailyKeys: number;
  disabledKeys: number;
  invalidKeys: number;
  keys: GeminiKeyStatusSummary[];
}

export interface GeminiPoolOptions {
  rpmCooldownMs?: number; // Padrão: 65.000 ms (65s para limite de minuto)
  rpdCooldownMs?: number; // Padrão: até a meia-noite UTC (virada da cota diária do Google)
  maxRetriesPerOperation?: number;
  maxTransientRetries?: number; // Retentativas para erros 503/UNAVAILABLE sem penalizar a chave
  transientRetryBaseMs?: number; // Backoff base em ms para erros transitórios (padrão: 1500ms)
  waitIfShortCooldown?: boolean;
  maxWaitMs?: number;
  logKeyRotation?: boolean;
  supabaseClient?: SupabaseClient | null;
}

export interface GeminiExecuteOptions {
  maxRetries?: number;
  contextName?: string;
  waitIfShortCooldown?: boolean;
  maxWaitMs?: number;
  /**
   * Quando true (ex.: chamadas Nano Banana Paid Tier), erros 401/403/PERMISSION_DENIED
   * isolam a chave apenas em memória para esta operação, sem sobrescrever `status = 'invalid'`
   * no Supabase (evitando derrubar uma chave compartilhada para chamadas de texto).
   */
  isolateAuthErrorsFromDb?: boolean;
}

/**
 * Erro lançado quando todas as chaves do pool estão esgotadas ou em cooldown
 */
export class GeminiAllKeysExhaustedError extends Error {
  public shortestCooldownMs: number | null;
  public totalKeys: number;

  constructor(message: string, shortestCooldownMs: number | null = null, totalKeys: number = 0) {
    super(message);
    this.name = "GeminiAllKeysExhaustedError";
    this.shortestCooldownMs = shortestCooldownMs;
    this.totalKeys = totalKeys;
  }
}

/**
 * Mascara uma chave de API para exibição segura em logs e telemetria
 * Ex: "AIzaSyDa...7x9k"
 */
export function maskApiKey(key: string): string {
  if (!key) return "empty_key";
  const clean = key.trim();
  if (clean.length <= 10) return "••••••••";
  return `${clean.slice(0, 8)}...${clean.slice(-4)}`;
}

/**
 * Calcula os milissegundos restantes até a próxima meia-noite UTC (quando as cotas diárias do Google AI Studio resetam)
 */
function getMsUntilMidnightUtc(): number {
  const now = new Date();
  const nextMidnightUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 1, 0)
  );
  return Math.max(nextMidnightUtc.getTime() - now.getTime(), 60_000);
}

/**
 * Retorna a chave de dia UTC no formato YYYY-MM-DD.
 */
export function getUtcDayKey(timestampMs: number = Date.now()): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

/**
 * Resolve o contador diário considerando rollover automático na virada do dia UTC.
 */
export function resolveDailyRequestsCount(
  dailyRequestsCount: number | null | undefined,
  lastUsedAt: string | number | null | undefined,
  nowMs: number = Date.now()
): number {
  if (typeof dailyRequestsCount !== "number" || !Number.isFinite(dailyRequestsCount) || dailyRequestsCount <= 0) {
    return 0;
  }

  if (!lastUsedAt) {
    return 0;
  }

  const lastUsedMs = typeof lastUsedAt === "number" ? lastUsedAt : new Date(lastUsedAt).getTime();
  if (!Number.isFinite(lastUsedMs) || getUtcDayKey(lastUsedMs) !== getUtcDayKey(nowMs)) {
    return 0;
  }

  return dailyRequestsCount;
}

/**
 * Analisa se um erro retornado pelo Gemini é decorrente de chave inválida/revogada (401/403/API_KEY_INVALID),
 * quota excedida (HTTP 429 / RESOURCE_EXHAUSTED) ou erro transitório (503/UNAVAILABLE).
 */
export function classifyGeminiError(error: any): {
  isQuota: boolean;
  isDaily: boolean;
  isSafety: boolean;
  isTransient: boolean;
  isAuthInvalid: boolean;
  rawMessage: string;
} {
  const rawMessage = String(error?.message || error?.statusText || error || "");
  const lowerMessage = rawMessage.toLowerCase();
  const status = error?.status || error?.statusCode;

  const isAuthInvalid =
    status === 401 ||
    status === 403 ||
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("API_KEY_REVOKED") ||
    lowerMessage.includes("api key not valid") ||
    lowerMessage.includes("api key expired") ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("UNAUTHENTICATED");

  const isSafety =
    lowerMessage.includes("safety") ||
    lowerMessage.includes("blocked") ||
    lowerMessage.includes("finishreason: safety");

  const isQuota =
    !isAuthInvalid &&
    (status === 429 ||
      rawMessage.includes("429") ||
      rawMessage.includes("RESOURCE_EXHAUSTED") ||
      lowerMessage.includes("quota") ||
      lowerMessage.includes("rate limit") ||
      lowerMessage.includes("exceeded your current quota"));

  // O Google AI Studio diferencia limites de minuto (RPM/TPM) e diários (RPD)
  const isDaily =
    isQuota &&
    (lowerMessage.includes("requests per day") ||
      lowerMessage.includes("queries per day") ||
      lowerMessage.includes("per day") ||
      lowerMessage.includes("daily quota") ||
      lowerMessage.includes("free_tier_requests_per_day"));

  const isTransient =
    !isQuota &&
    !isAuthInvalid &&
    (status === 503 ||
      status === 502 ||
      status === 504 ||
      status === 500 ||
      rawMessage.includes("503") ||
      rawMessage.includes("UNAVAILABLE") ||
      lowerMessage.includes("high demand") ||
      lowerMessage.includes("overloaded") ||
      lowerMessage.includes("temporarily unavailable") ||
      rawMessage.includes("DEADLINE_EXCEEDED"));

  return { isQuota, isDaily, isSafety, isTransient, isAuthInvalid, rawMessage };
}

/**
 * Gerenciador resiliente de pool de chaves da Gemini API
 * Distribui requisições via Priority-Tiered Round-Robin, realiza failover automático
 * e sincroniza estado/telemetria com o banco de dados Supabase.
 */
export class GeminiPool {
  private entries: GeminiKeyEntry[] = [];
  private tierIndices: Map<number, number> = new Map();
  private options: Required<Omit<GeminiPoolOptions, "supabaseClient">> & {
    supabaseClient?: SupabaseClient | null;
  };

  constructor(
    rawKeys: Array<string | GeminiKeyInitOptions>,
    options?: GeminiPoolOptions
  ) {
    this.options = {
      rpmCooldownMs: options?.rpmCooldownMs ?? 65_000,
      rpdCooldownMs: options?.rpdCooldownMs ?? getMsUntilMidnightUtc(),
      maxRetriesPerOperation: options?.maxRetriesPerOperation ?? 5,
      maxTransientRetries: options?.maxTransientRetries ?? 2,
      transientRetryBaseMs: options?.transientRetryBaseMs ?? 1500,
      waitIfShortCooldown: options?.waitIfShortCooldown ?? false,
      maxWaitMs: options?.maxWaitMs ?? 70_000,
      logKeyRotation: options?.logKeyRotation ?? true,
      supabaseClient: options?.supabaseClient ?? null,
    };

    this.registerKeys(rawKeys);
  }

  /**
   * Construtor resiliente e inteligente:
   * 1. Consulta chaves ativas diretamente da tabela `gemini_api_keys` do Supabase.
   * 2. Se existirem chaves cadastradas, inicializa o pool com IDs e estados do banco.
   * 3. Caso a tabela esteja vazia ou o banco indisponível, aplica fallback para variáveis de ambiente.
   */
  public static async fromSupabaseOrEnv(
    supabase?: SupabaseClient | null,
    options?: GeminiPoolOptions
  ): Promise<GeminiPool> {
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from("gemini_api_keys")
          .select("*")
          .eq("is_active", true)
          .order("priority", { ascending: true })
          .order("created_at", { ascending: true });

        if (!error && data && data.length > 0) {
          const now = Date.now();
          const keysToInit = data
            .map((row: any): GeminiKeyInitOptions | null => {
              const decrypted = decryptApiKeyFromStorage(row.api_key);
              if (!decrypted.key) {
                console.warn(
                  `⚠️ [GeminiPool] Chave ${row.label || row.id} ignorada: falha ao descriptografar (${decrypted.error || "desconhecido"}).`
                );
                return null;
              }

              const cooldownUntil = row.cooldown_until ? new Date(row.cooldown_until).getTime() : null;
              let status: GeminiKeyStatus = "healthy";

              if (row.status === "cooling_down" || row.status === "exhausted_daily") {
                if (cooldownUntil && cooldownUntil > now) {
                  status = row.status;
                }
              } else if (row.status === "disabled") {
                status = "disabled";
              } else if (row.status === "invalid") {
                status = "invalid";
              }

              return {
                key: decrypted.key,
                label: row.label,
                dbId: row.id,
                priority: typeof row.priority === "number" ? row.priority : 1,
                supportsImageGeneration: Boolean(row.supports_image_generation),
                status,
                cooldownUntil,
                totalSuccesses: row.total_successes || 0,
                totalErrors: row.total_errors || 0,
                dailyRequestsCount: resolveDailyRequestsCount(row.daily_requests_count, row.last_used_at, now),
                lastUsedAt: row.last_used_at ? new Date(row.last_used_at).getTime() : null,
                source: "database",
              };
            })
            .filter((item: GeminiKeyInitOptions | null): item is GeminiKeyInitOptions => item !== null);

          if (keysToInit.length > 0) {
            console.log(
              `📦 [GeminiPool] Carregadas ${keysToInit.length} chave(s) ativa(s) do Supabase (tabela gemini_api_keys).`
            );

            return new GeminiPool(keysToInit, {
              ...options,
              supabaseClient: supabase,
            });
          }

          console.warn(
            `⚠️ [GeminiPool] Nenhuma chave do Supabase pôde ser inicializada após descriptografia. Aplicando fallback para variáveis de ambiente.`
          );
        }

        if (error) {
          console.warn(
            `⚠️ [GeminiPool] Falha ao consultar chaves no Supabase (${error.message}). Aplicando fallback para variáveis de ambiente.`
          );
        } else {
          console.log(
            `ℹ️ [GeminiPool] Tabela gemini_api_keys vazia no Supabase. Aplicando fallback para variáveis de ambiente.`
          );
        }
      } catch (err: any) {
        console.warn(
          `⚠️ [GeminiPool] Exceção ao consultar Supabase: ${err?.message || err}. Aplicando fallback para variáveis de ambiente.`
        );
      }
    }

    return GeminiPool.fromEnv({
      ...options,
      supabaseClient: supabase,
    });
  }

  /**
   * Constrói o pool a partir de variáveis de ambiente:
   * 1. Verifica `process.env.GEMINI_API_KEYS` (lista separada por vírgula ou quebra de linha)
   * 2. Fallback para `process.env.GEMINI_API_KEY` (chave única legada)
   */
  public static fromEnv(options?: GeminiPoolOptions): GeminiPool {
    const rawKeysEnv = process.env.GEMINI_API_KEYS;
    const rawSingleKeyEnv = process.env.GEMINI_API_KEY;

    let keyStrings: string[] = [];

    if (rawKeysEnv && rawKeysEnv.trim().length > 0) {
      keyStrings = rawKeysEnv
        .split(/[,\n]/)
        .map((k) => k.trim())
        .filter((k) => k.length > 0 && !k.startsWith("#") && !k.includes("your-google-ai"));
    }

    if (keyStrings.length === 0 && rawSingleKeyEnv && rawSingleKeyEnv.trim().length > 0) {
      const trimmed = rawSingleKeyEnv.trim();
      if (!trimmed.includes("your-google-ai")) {
        keyStrings = [trimmed];
      }
    }

    if (keyStrings.length === 0) {
      throw new Error(
        "❌ [GeminiPool] Nenhuma chave Gemini configurada. Defina GEMINI_API_KEYS ou GEMINI_API_KEY no ambiente ou cadastre na tabela gemini_api_keys."
      );
    }

    return new GeminiPool(keyStrings, options);
  }

  /**
   * Constrói um pool estritamente isolado de chaves Paid Tier habilitadas para geração de imagens (Nano Banana).
   * - Consulta apenas chaves do Supabase com `is_active = true AND supports_image_generation = true`.
   * - Combina (com deduplicação) com `GEMINI_IMAGE_API_KEYS` / `GEMINI_IMAGE_API_KEY` do ambiente.
   * - NUNCA utiliza `GEMINI_API_KEYS` / `GEMINI_API_KEY` nem chaves Free Tier (`supports_image_generation = false`).
   * - Retorna `null` (sem lançar exceção) se nenhuma chave Paid Tier de imagem estiver configurada.
   */
  public static async fromImageKeysOrEnv(
    supabase?: SupabaseClient | null,
    options?: GeminiPoolOptions
  ): Promise<GeminiPool | null> {
    const collected: GeminiKeyInitOptions[] = [];
    const seenKeys = new Set<string>();

    const isUsableKey = (raw: string): boolean => {
      const clean = raw.trim();
      if (clean.length < 10) return false;
      const lower = clean.toLowerCase();
      if (
        clean.startsWith("#") ||
        lower.includes("your-") ||
        lower.includes("your_") ||
        lower.includes("_example") ||
        lower.includes("placeholder")
      ) {
        return false;
      }
      return true;
    };

    // 1. Chaves de ambiente dedicadas para Nano Banana (GEMINI_IMAGE_API_KEY / GEMINI_IMAGE_API_KEYS)
    const rawMulti = process.env.GEMINI_IMAGE_API_KEYS || "";
    const rawSingle = process.env.GEMINI_IMAGE_API_KEY || "";
    const envRawList = [
      ...rawMulti.split(/[,\n]/),
      ...rawSingle.split(/[,\n]/),
    ]
      .map((k) => k.trim())
      .filter(isUsableKey);

    for (let i = 0; i < envRawList.length; i++) {
      const k = envRawList[i];
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);
      collected.push({
        key: k,
        label: `Chave Imagem ENV #${i + 1} (${maskApiKey(k)})`,
        dbId: null,
        priority: 1,
        supportsImageGeneration: true,
        status: "healthy",
        source: "environment",
      });
    }

    // 2. Chaves no Supabase explicitamente marcadas como supports_image_generation = true
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from("gemini_api_keys")
          .select("*")
          .eq("is_active", true)
          .eq("supports_image_generation", true)
          .order("priority", { ascending: true })
          .order("created_at", { ascending: true });

        if (!error && data && data.length > 0) {
          const now = Date.now();
          for (const row of data as any[]) {
            const decrypted = decryptApiKeyFromStorage(row.api_key);
            if (!decrypted.key || !isUsableKey(decrypted.key)) continue;
            if (seenKeys.has(decrypted.key)) continue;
            seenKeys.add(decrypted.key);

            const cooldownUntil = row.cooldown_until
              ? new Date(row.cooldown_until).getTime()
              : null;
            let status: GeminiKeyStatus = "healthy";
            if (row.status === "cooling_down" || row.status === "exhausted_daily") {
              if (cooldownUntil && cooldownUntil > now) {
                status = row.status;
              }
            } else if (row.status === "disabled") {
              status = "disabled";
            } else if (row.status === "invalid") {
              status = "invalid";
            }

            collected.push({
              key: decrypted.key,
              label: row.label,
              dbId: row.id,
              priority: typeof row.priority === "number" ? row.priority : 1,
              supportsImageGeneration: true,
              status,
              cooldownUntil,
              totalSuccesses: row.total_successes || 0,
              totalErrors: row.total_errors || 0,
              dailyRequestsCount: resolveDailyRequestsCount(
                row.daily_requests_count,
                row.last_used_at,
                now
              ),
              lastUsedAt: row.last_used_at ? new Date(row.last_used_at).getTime() : null,
              source: "database",
            });
          }
        } else if (error && !String(error.message || "").includes("supports_image_generation")) {
          console.warn(
            `⚠️ [GeminiPool:Image] Falha ao consultar chaves de imagem no Supabase (${error.message}).`
          );
        }
      } catch (err: any) {
        if (!String(err?.message || err).includes("supports_image_generation")) {
          console.warn(
            `⚠️ [GeminiPool:Image] Exceção ao consultar chaves de imagem no Supabase: ${err?.message || err}`
          );
        }
      }
    }

    if (collected.length === 0) {
      return null;
    }

    return new GeminiPool(collected, {
      ...options,
      supabaseClient: supabase,
    });
  }

  /**
   * Registra as chaves de API no pool interno
   */
  private registerKeys(rawKeys: Array<string | GeminiKeyInitOptions>): void {
    const seen = new Set<string>();

    for (let i = 0; i < rawKeys.length; i++) {
      const item = rawKeys[i];
      const keyString = (typeof item === "string" ? item : item.key || "").trim();

      if (!keyString || seen.has(keyString)) {
        continue;
      }
      seen.add(keyString);

      const isObj = typeof item === "object";
      const dbId = isObj && item.dbId ? item.dbId : null;
      const priority = isObj && typeof item.priority === "number" ? item.priority : 1;
      const supportsImageGeneration = isObj ? Boolean(item.supportsImageGeneration) : false;
      const source = isObj && item.source ? item.source : "environment";
      const initialStatus = isObj && item.status ? item.status : "healthy";
      const cooldownUntil = isObj && item.cooldownUntil ? item.cooldownUntil : null;
      const totalSuccesses = isObj && item.totalSuccesses ? item.totalSuccesses : 0;
      const totalErrors = isObj && item.totalErrors ? item.totalErrors : 0;
      const lastUsedAt = isObj && item.lastUsedAt ? item.lastUsedAt : null;
      const dailyRequestsCount =
        isObj && typeof item.dailyRequestsCount === "number"
          ? resolveDailyRequestsCount(item.dailyRequestsCount, lastUsedAt)
          : 0;

      const label =
        isObj && item.label
          ? item.label
          : `Chave #${this.entries.length + 1} (${maskApiKey(keyString)})`;

      this.entries.push({
        id: `gemini-key-${this.entries.length + 1}`,
        dbId,
        key: keyString,
        maskedKey: maskApiKey(keyString),
        label,
        priority,
        supportsImageGeneration,
        source,
        client: new GoogleGenAI({ apiKey: keyString }),
        status: initialStatus,
        cooldownUntil,
        totalSuccesses,
        totalErrors,
        dailyRequestsCount,
        consecutiveErrors: 0,
        lastUsedAt,
      });
    }

    if (this.entries.length === 0) {
      throw new Error("❌ [GeminiPool] Nenhuma chave válida foi informada para o pool.");
    }
  }

  /**
   * Retorna a quantidade total de chaves registradas
   */
  public get size(): number {
    return this.entries.length;
  }

  /**
   * Atualiza os status das chaves expiradas em cooldown de volta para 'healthy'
   */
  private refreshCooldowns(): void {
    const now = Date.now();
    for (const entry of this.entries) {
      if (
        (entry.status === "cooling_down" || entry.status === "exhausted_daily") &&
        entry.cooldownUntil &&
        entry.cooldownUntil <= now
      ) {
        entry.status = "healthy";
        entry.cooldownUntil = null;
        entry.consecutiveErrors = 0;
        if (this.options.logKeyRotation) {
          console.log(
            `🟢 [GeminiPool] Cooldown expirado. ${entry.label} reativada e pronta para novas requisições.`
          );
        }
      }
    }
  }

  /**
   * Retorna as chaves atualmente saudáveis
   */
  public getHealthyEntries(): GeminiKeyEntry[] {
    this.refreshCooldowns();
    return this.entries.filter((e) => e.status === "healthy");
  }

  /**
   * Retorna um cliente do GoogleGenAI diretamente (priorizando o tier de menor prioridade numérica)
   */
  public getPrimaryClient(): GoogleGenAI {
    const healthy = this.getHealthyEntries();
    if (healthy.length > 0) {
      const sorted = [...healthy].sort((a, b) => a.priority - b.priority);
      return sorted[0].client;
    }
    return this.entries[0].client;
  }

  /**
   * Seleciona a próxima chave saudável usando Priority-Tiered Round-Robin
   * (consome chaves saudáveis da maior prioridade / menor número primeiro, alternando em Round-Robin no mesmo nível)
   */
  private getNextHealthyEntry(): GeminiKeyEntry | null {
    const healthy = this.getHealthyEntries();
    if (healthy.length === 0) {
      return null;
    }

    const bestPriority = healthy.reduce(
      (min, entry) => (entry.priority < min ? entry.priority : min),
      healthy[0].priority
    );
    const tierEntries = healthy.filter((entry) => entry.priority === bestPriority);
    const currentIdx = this.tierIndices.get(bestPriority) ?? 0;
    const entry = tierEntries[currentIdx % tierEntries.length];
    this.tierIndices.set(bestPriority, (currentIdx + 1) % tierEntries.length);
    return entry;
  }

  /**
   * Executa uma operação com a Gemini API aplicando Round-Robin e Failover automático em caso de 429
   */
  public async execute<T>(
    operation: (ai: GoogleGenAI, keyEntry: GeminiKeyEntry) => Promise<T>,
    options?: GeminiExecuteOptions
  ): Promise<T> {
    const baseRetries = Math.max(this.options.maxRetriesPerOperation, this.entries.length);
    const maxRetries = Math.min(options?.maxRetries ?? baseRetries, this.entries.length * 2);
    const context = options?.contextName ? `[${options.contextName}] ` : "";
    const waitIfShort = options?.waitIfShortCooldown ?? this.options.waitIfShortCooldown;
    const maxWaitMs = options?.maxWaitMs ?? this.options.maxWaitMs;

    let attempts = 0;
    let transientAttempts = 0;
    const errorsEncountered: Array<{ key: string; error: string; isQuota: boolean }> = [];

    while (attempts < maxRetries) {
      attempts++;
      this.refreshCooldowns();

      let targetEntry = this.getNextHealthyEntry();

      // Se todas as chaves estiverem em cooldown/esgotadas
      if (!targetEntry) {
        const activeCooldowns = this.entries
          .filter((e) => e.cooldownUntil && e.cooldownUntil > Date.now())
          .map((e) => e.cooldownUntil! - Date.now())
          .sort((a, b) => a - b);

        const shortestMs = activeCooldowns[0] ?? null;

        if (waitIfShort && shortestMs && shortestMs <= maxWaitMs) {
          const waitSeconds = Math.ceil(shortestMs / 1000);
          console.warn(
            `⏳ [GeminiPool] ${context}Todas as ${this.entries.length} chaves estão em cooldown. Aguardando ${waitSeconds}s para liberação da próxima chave...`
          );
          await new Promise((resolve) => setTimeout(resolve, shortestMs + 500));
          this.refreshCooldowns();
          targetEntry = this.getNextHealthyEntry();
        }

        if (!targetEntry) {
          const shortestSec = shortestMs ? Math.ceil(shortestMs / 1000) : "indeterminado";
          throw new GeminiAllKeysExhaustedError(
            `❌ [GeminiPool] ${context}Todas as ${this.entries.length} chaves de API do Gemini estão com cota esgotada. Menor cooldown restante: ${shortestSec}s.`,
            shortestMs,
            this.entries.length
          );
        }
      }

      try {
        const attemptNow = Date.now();
        targetEntry.dailyRequestsCount =
          resolveDailyRequestsCount(targetEntry.dailyRequestsCount, targetEntry.lastUsedAt, attemptNow) + 1;
        targetEntry.lastUsedAt = attemptNow;
        const result = await operation(targetEntry.client, targetEntry);

        targetEntry.totalSuccesses++;
        targetEntry.consecutiveErrors = 0;
        targetEntry.lastErrorMessage = null;
        return result;
      } catch (error: any) {
        targetEntry.totalErrors++;
        targetEntry.consecutiveErrors++;
        targetEntry.lastErrorMessage = String(error?.message || error);

        const classification = classifyGeminiError(error);

        errorsEncountered.push({
          key: targetEntry.maskedKey,
          error: classification.rawMessage,
          isQuota: classification.isQuota,
        });

        // Chave inválida ou revogada (401/403/API_KEY_INVALID/PERMISSION_DENIED):
        // Isola imediatamente como 'invalid' em memória e, salvo quando isolateAuthErrorsFromDb=true
        // (ex.: erro de billing em geração de imagem), sincroniza o isolamento no Supabase.
        if (classification.isAuthInvalid) {
          targetEntry.status = "invalid";
          targetEntry.cooldownUntil = null;
          console.error(
            `🚫 [GeminiPool] ${context}${targetEntry.label} marcada como INVÁLIDA (401/403/API_KEY_INVALID).${options?.isolateAuthErrorsFromDb ? " Isolada apenas nesta operação de imagem." : " Isolada do pool até intervenção administrativa."}`
          );

          if (!options?.isolateAuthErrorsFromDb && targetEntry.dbId && this.options.supabaseClient) {
            void Promise.resolve(
              this.options.supabaseClient
                .from("gemini_api_keys")
                .update({
                  status: "invalid",
                  cooldown_until: null,
                  last_error_message: targetEntry.lastErrorMessage,
                  last_error_at: new Date().toISOString(),
                  total_errors: targetEntry.totalErrors,
                  daily_requests_count: targetEntry.dailyRequestsCount,
                  last_used_at: targetEntry.lastUsedAt
                    ? new Date(targetEntry.lastUsedAt).toISOString()
                    : null,
                })
                .eq("id", targetEntry.dbId)
            ).catch(() => {});
          }

          const remainingHealthy = this.getHealthyEntries().length;
          if (remainingHealthy > 0) {
            console.log(
              `🔄 [GeminiPool] ${context}Alternando automaticamente para a próxima chave saudável do pool (${remainingHealthy} disponíveis)...`
            );
          }
          continue;
        }

        // Erro transitório do serviço Gemini (ex: HTTP 503 / high demand):
        // Faz backoff curto e rotaciona de chave sem penalizar a cota da chave atual
        if (classification.isTransient) {
          transientAttempts++;
          if (transientAttempts <= this.options.maxTransientRetries && attempts < maxRetries) {
            const backoffMs = this.options.transientRetryBaseMs * transientAttempts;
            console.warn(
              `⏳ [GeminiPool] ${context}Erro transitório (503/alta demanda) em ${targetEntry.label}. Tentando novamente (${transientAttempts}/${this.options.maxTransientRetries}) em ${backoffMs}ms...`
            );
            await new Promise((resolve) => setTimeout(resolve, backoffMs));
            continue;
          }
          throw error;
        }

        // Erro não relacionado a cota (ex: parâmetro, JSON inválido ou rede irremediável)
        if (!classification.isQuota) {
          throw error;
        }

        // Tratamento de Quota Excedida (HTTP 429 / RESOURCE_EXHAUSTED)
        const now = Date.now();
        if (classification.isDaily) {
          targetEntry.status = "exhausted_daily";
          targetEntry.cooldownUntil = now + getMsUntilMidnightUtc();
          const hoursLeft = (getMsUntilMidnightUtc() / 3_600_000).toFixed(1);
          console.warn(
            `🔴 [GeminiPool] ${context}${targetEntry.label} esgotou a cota diária de requisições (RPD). Pausada por ~${hoursLeft}h até a virada UTC.`
          );
        } else {
          targetEntry.status = "cooling_down";
          targetEntry.cooldownUntil = now + this.options.rpmCooldownMs;
          const sec = Math.ceil(this.options.rpmCooldownMs / 1000);
          console.warn(
            `⚠️ [GeminiPool] ${context}${targetEntry.label} atingiu limite de requisições por minuto (RPM 429). Cooldown de ${sec}s aplicado.`
          );
        }

        // Sincronização em tempo real não-bloqueante no Supabase caso a chave seja gerenciada no banco
        if (targetEntry.dbId && this.options.supabaseClient) {
          void Promise.resolve(
            this.options.supabaseClient
              .from("gemini_api_keys")
              .update({
                status: targetEntry.status,
                cooldown_until: targetEntry.cooldownUntil
                  ? new Date(targetEntry.cooldownUntil).toISOString()
                  : null,
                last_error_message: targetEntry.lastErrorMessage,
                last_error_at: new Date().toISOString(),
                total_errors: targetEntry.totalErrors,
                daily_requests_count: targetEntry.dailyRequestsCount,
                last_used_at: targetEntry.lastUsedAt
                  ? new Date(targetEntry.lastUsedAt).toISOString()
                  : null,
              })
              .eq("id", targetEntry.dbId)
          ).catch(() => {});
        }

        const remainingHealthy = this.getHealthyEntries().length;
        if (remainingHealthy > 0) {
          console.log(
            `🔄 [GeminiPool] ${context}Alternando automaticamente para a próxima chave saudável do pool (${remainingHealthy} disponíveis)...`
          );
        }
      }
    }

    throw new GeminiAllKeysExhaustedError(
      `❌ [GeminiPool] ${context}Falha após ${attempts} tentativas em múltiplas chaves: ${JSON.stringify(
        errorsEncountered
      )}`,
      null,
      this.entries.length
    );
  }

  /**
   * Persiste e sincroniza as métricas acumuladas (sucessos, erros, status e última utilização)
   * de volta na tabela `gemini_api_keys` do Supabase.
   */
  public async persistTelemetryToSupabase(supabase?: SupabaseClient | null): Promise<void> {
    const client = supabase || this.options.supabaseClient;
    if (!client) {
      return;
    }

    const dbEntries = this.entries.filter((e) => e.dbId);
    if (dbEntries.length === 0) {
      return;
    }

    try {
      await Promise.all(
        dbEntries.map(async (entry) => {
          const resolvedDaily = resolveDailyRequestsCount(entry.dailyRequestsCount, entry.lastUsedAt);
          const updatePayload: Record<string, any> = {
            status: entry.status,
            cooldown_until: entry.cooldownUntil ? new Date(entry.cooldownUntil).toISOString() : null,
            total_successes: entry.totalSuccesses,
            total_errors: entry.totalErrors,
            total_requests: entry.totalSuccesses + entry.totalErrors,
            daily_requests_count: resolvedDaily,
            last_used_at: entry.lastUsedAt ? new Date(entry.lastUsedAt).toISOString() : null,
            last_error_message: entry.lastErrorMessage || null,
          };

          if (entry.lastErrorMessage) {
            updatePayload.last_error_at = new Date().toISOString();
          }

          const { error } = await client
            .from("gemini_api_keys")
            .update(updatePayload)
            .eq("id", entry.dbId!);

          if (error) {
            console.warn(
              `⚠️ [GeminiPool] Erro ao sincronizar telemetria da chave ${entry.label} no Supabase: ${error.message}`
            );
          }
        })
      );

      console.log(
        `💾 [GeminiPool] Telemetria de ${dbEntries.length} chave(s) sincronizada com sucesso no Supabase.`
      );
    } catch (err: any) {
      console.warn(`⚠️ [GeminiPool] Falha ao persistir telemetria no Supabase: ${err?.message || err}`);
    }
  }

  /**
   * Reseta manualmente cooldowns temporários (preservando chaves desabilitadas ou inválidas)
   */
  public resetCooldowns(): void {
    for (const entry of this.entries) {
      if (entry.status === "cooling_down" || entry.status === "exhausted_daily") {
        entry.status = "healthy";
        entry.cooldownUntil = null;
        entry.consecutiveErrors = 0;
      }
    }
    this.tierIndices.clear();
    console.log(`🔄 [GeminiPool] Cooldowns temporários resetados.`);
  }

  /**
   * Fornece um relatório do status atual de todas as chaves do pool
   */
  public getStatus(): GeminiPoolStatus {
    this.refreshCooldowns();
    const now = Date.now();

    const keys: GeminiKeyStatusSummary[] = this.entries.map((e) => {
      const remainingMs = e.cooldownUntil && e.cooldownUntil > now ? e.cooldownUntil - now : null;
      return {
        id: e.id,
        dbId: e.dbId,
        label: e.label,
        maskedKey: e.maskedKey,
        priority: e.priority,
        supportsImageGeneration: e.supportsImageGeneration,
        source: e.source,
        status: e.status,
        cooldownRemainingSeconds: remainingMs ? Math.ceil(remainingMs / 1000) : null,
        totalSuccesses: e.totalSuccesses,
        totalErrors: e.totalErrors,
        dailyRequestsCount: resolveDailyRequestsCount(e.dailyRequestsCount, e.lastUsedAt, now),
        lastUsedAt: e.lastUsedAt ? new Date(e.lastUsedAt).toISOString() : null,
        lastErrorMessage: e.lastErrorMessage || null,
      };
    });

    return {
      totalKeys: this.entries.length,
      healthyKeys: keys.filter((k) => k.status === "healthy").length,
      coolingDownKeys: keys.filter((k) => k.status === "cooling_down").length,
      exhaustedDailyKeys: keys.filter((k) => k.status === "exhausted_daily").length,
      disabledKeys: keys.filter((k) => k.status === "disabled").length,
      invalidKeys: keys.filter((k) => k.status === "invalid").length,
      keys,
    };
  }
}
