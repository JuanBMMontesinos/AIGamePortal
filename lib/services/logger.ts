import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { isUpstashRestConfigured, upstashPipeline } from "@/lib/utils/upstash-rest";
import {
  AISystemLog,
  Database,
  FailureReasonCode,
  LogLevel,
  LogService,
  LogStatus,
} from "@/types/database";

// ============================================================================
// REGEXES CRIPTOGRÁFICAS PARA SANITIZAÇÃO DE SEGREDOS (CWE-532)
// ============================================================================

const SECRET_PATTERNS = [
  // Chaves do Google Gemini / Google AI Studio (AIza... e AQ....)
  {
    regex: /\bAIza[0-9A-Za-z-_]{30,45}\b/g,
    replacement: "[REDACTED_GEMINI_KEY]",
  },
  {
    regex: /\bAQ\.[A-Za-z0-9_-]{30,}\b/g,
    replacement: "[REDACTED_GEMINI_KEY]",
  },
  // Tokens de Bot do Telegram (ex: 123456789:ABCdefGHIjklMNOpqrsTUVwxyz123456789)
  {
    regex: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g,
    replacement: "[REDACTED_TELEGRAM_TOKEN]",
  },
  // URLs de Webhook do Discord com Token
  {
    regex: /https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/gi,
    replacement: "https://discord.com/api/webhooks/[REDACTED_DISCORD_WEBHOOK]",
  },
  // Tokens JWT (Supabase, Auth0, Bearer tokens)
  {
    regex: /\beyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*\b/g,
    replacement: "[REDACTED_JWT_TOKEN]",
  },
  // Chaves de API do Resend (re_...)
  {
    regex: /\bre_[A-Za-z0-9_]{20,}\b/g,
    replacement: "[REDACTED_RESEND_KEY]",
  },
  // Credenciais Bearer do X / Twitter
  {
    regex: /\bBearer\s+[A-Za-z0-9%_-]{20,}\b/gi,
    replacement: "Bearer [REDACTED_TWITTER_BEARER]",
  },
  // Chaves de API do X / Twitter em query strings ou pares chave-valor
  {
    regex: /(?:oauth_token|oauth_token_secret|oauth_consumer_key|consumer_secret|access_token|access_token_secret)=([A-Za-z0-9_-]+)/gi,
    replacement: "$1=[REDACTED_TWITTER_CREDENTIAL]",
  },
  // Tokens de Acesso Meta Graph API / Instagram / Facebook (EAA...)
  {
    regex: /\bEAA[A-Za-z0-9_-]{50,}\b/g,
    replacement: "[REDACTED_META_TOKEN]",
  },
  // Headers Basic Auth (ex: OAuth2 client_id:client_secret do Reddit)
  {
    regex: /\bBasic\s+[A-Za-z0-9+/=]{16,}\b/gi,
    replacement: "Basic [REDACTED_BASIC_AUTH]",
  },
  // Credenciais OAuth2 em query strings ou form-urlencoded (Reddit/Meta)
  {
    regex: /(refresh_token|client_secret)=([A-Za-z0-9._-]+)/gi,
    replacement: "$1=[REDACTED_OAUTH_CREDENTIAL]",
  },
  // Cookies de sessão sensíveis
  {
    regex: /(connect\.sid|sb-[a-z0-9-]+-auth-token|admin_session|session_token)=([^;]+)/gi,
    replacement: "$1=[REDACTED_COOKIE]",
  },
];

// Nomes de chaves de objetos que contêm segredos
const SENSITIVE_KEY_PATTERN = /^(password|passwd|secret|apiKey|api_key|apiSecret|api_secret|clientSecret|client_secret|token|accessToken|access_token|refreshToken|refresh_token|auth|authorization|privateKey|private_key|serviceRoleKey|service_role_key)$/i;

// ============================================================================
// HIGIENIZAÇÃO DE TEXTO & LOG INJECTION (CWE-117)
// ============================================================================

/**
 * Remove sequências de escape ANSI e quebras de linha de campos de texto simples
 * para prevenir ataques de Log Injection (CWE-117).
 */
export function sanitizeSingleLine(text: string | null | undefined): string {
  if (!text) return "";
  let sanitized = String(text);

  // Aplica remoção de segredos
  sanitized = sanitizeStringSecrets(sanitized);

  // Remove caracteres de escape ANSI
  sanitized = sanitized.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");

  // Substitui quebras de linha CRLF por espaço simples
  sanitized = sanitized.replace(/[\r\n]+/g, " ");

  // Remove caracteres de controle não-imprimíveis (ASCII 0-8, 11-12, 14-31, 127)
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

  return sanitized.trim();
}

/**
 * Aplica todas as expressões regulares criptográficas em uma string
 */
function sanitizeStringSecrets(str: string): string {
  let result = str;
  for (const { regex, replacement } of SECRET_PATTERNS) {
    result = result.replace(regex, replacement);
  }
  return result;
}

/**
 * Sanitiza stack traces e mensagens de erro com limite defensivo de 4000 caracteres
 */
export function sanitizeErrorDetails(error: unknown): string | null {
  if (!error) return null;

  let rawErrorStr = "";
  if (error instanceof Error) {
    rawErrorStr = error.stack || `${error.name}: ${error.message}`;
  } else if (typeof error === "object") {
    try {
      rawErrorStr = JSON.stringify(sanitizeLogPayload(error), null, 2);
    } catch {
      rawErrorStr = String(error);
    }
  } else {
    rawErrorStr = String(error);
  }

  // Mascara segredos
  let sanitized = sanitizeStringSecrets(rawErrorStr);

  // Remove caracteres ANSI
  sanitized = sanitized.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");

  // Limite defensivo estrito de 4000 caracteres conforme especificação do banco
  if (sanitized.length > 4000) {
    sanitized = sanitized.slice(0, 3950) + "\n... [TRUNCATED_ERROR_DETAILS_MAX_4000_CHARS]";
  }

  return sanitized;
}

/**
 * Sanitizador universal de payloads para telemetria (CWE-532).
 * Percorre recursivamente objetos, arrays e strings mascarando segredos e prevenindo ciclos.
 */
export function sanitizeLogPayload<T>(data: T, visited = new WeakSet<object>()): T {
  if (data === null || data === undefined) {
    return data;
  }

  if (typeof data === "string") {
    return sanitizeStringSecrets(data) as unknown as T;
  }

  if (typeof data === "number" || typeof data === "boolean") {
    return data;
  }

  if (data instanceof Error) {
    return {
      name: data.name,
      message: sanitizeStringSecrets(data.message),
      stack: sanitizeErrorDetails(data.stack),
    } as unknown as T;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeLogPayload(item, visited)) as unknown as T;
  }

  if (typeof data === "object") {
    // Prevenção contra referências circulares
    if (visited.has(data as object)) {
      return "[CIRCULAR_REFERENCE]" as unknown as T;
    }
    visited.add(data as object);

    const sanitizedObj: Record<string, any> = {};
    for (const [key, value] of Object.entries(data)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        sanitizedObj[key] = "[REDACTED_SECRET]";
      } else {
        sanitizedObj[key] = sanitizeLogPayload(value, visited);
      }
    }
    return sanitizedObj as T;
  }

  return String(data) as unknown as T;
}

// ============================================================================
// RESILIENT CLIENT GETTER (COMPATÍVEL COM NEXT.JS E NODE SCRIPTS/CLI)
// ============================================================================

let cachedSupabaseClient: SupabaseClient<Database> | null = null;

function getSupabaseAdmin(): SupabaseClient<Database> | null {
  if (cachedSupabaseClient) {
    return cachedSupabaseClient;
  }

  // 1. Tenta obter o cliente através de createAdminClient()
  try {
    const admin = createAdminClient();
    if (admin) {
      cachedSupabaseClient = admin;
      return cachedSupabaseClient;
    }
  } catch {
    // Ignora erro e tenta fallback dinâmico
  }

  // 2. Fallback dinâmico (resolve casos em que dotenv foi carregado após a importação estática de módulos)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (
    supabaseUrl &&
    serviceRoleKey &&
    supabaseUrl.startsWith("http") &&
    serviceRoleKey.length > 20 &&
    !serviceRoleKey.includes("your-service-role")
  ) {
    cachedSupabaseClient = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
      },
    });
    return cachedSupabaseClient;
  }

  return null;
}

// ============================================================================
// DE-DUPLICAÇÃO MULTI-ASSINATURA (MEMÓRIA + UPSTASH REDIS DISTRIBUÍDO)
// ============================================================================

interface ErrorDedupEntry {
  signature: string;
  id: string;
  minuteTimestamp: number;
  repeatCount: number;
  lastRecord: AISystemLog;
}

const MAX_LOCAL_DEDUP_ENTRIES = 200;
const REDIS_DEDUP_TTL_SECONDS = 90;
const localErrorDedupCache = new Map<string, ErrorDedupEntry>();

/**
 * Gera hash hexadecimal determinístico de 16 chars (dual FNV-1a 32-bit, zero dependências Node/Edge).
 */
function hashErrorSignature(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function pruneLocalDedupCache(currentMinute: number): void {
  for (const [key, entry] of localErrorDedupCache.entries()) {
    if (entry.minuteTimestamp !== currentMinute) {
      localErrorDedupCache.delete(key);
    }
  }

  while (localErrorDedupCache.size >= MAX_LOCAL_DEDUP_ENTRIES) {
    const oldestKey = localErrorDedupCache.keys().next().value;
    if (!oldestKey) break;
    localErrorDedupCache.delete(oldestKey);
  }
}

/**
 * Reseta o cache de de-duplicação (útil para suítes de testes unitários)
 */
export function resetLoggerDeduplicationCache(): void {
  localErrorDedupCache.clear();
}

// ============================================================================
// INTERFACES DO MOTOR DE LOGGING
// ============================================================================

export interface CreateLogParams {
  service: LogService;
  action: string;
  level: LogLevel;
  status: LogStatus;
  task_completed?: boolean;
  failure_reason_code?: FailureReasonCode | null;
  message: string;
  error?: unknown;
  metadata?: Record<string, any>;
  is_retryable?: boolean;
}

export interface FailureLogOptions {
  level?: "error" | "critical";
  status?: "failed" | "aborted" | "retry_exhausted";
  failureReasonCode?: FailureReasonCode;
  error?: unknown;
  metadata?: Record<string, any>;
  is_retryable?: boolean;
}

// ============================================================================
// MOTOR PRINCIPAL DE LOGGING
// ============================================================================

/**
 * Registra um evento no sistema centralizado de logs com sanitização completa
 * e gravação no banco Supabase (public.ai_system_logs).
 */
export async function logAITask(params: CreateLogParams): Promise<AISystemLog> {
  const {
    service,
    action,
    level,
    status,
    task_completed = status === "success",
    failure_reason_code = null,
    message,
    error,
    metadata = {},
    is_retryable = false,
  } = params;

  // 1. Sanitização estrita de Log Injection (CWE-117)
  const cleanService = sanitizeSingleLine(service) as LogService;
  const cleanAction = sanitizeSingleLine(action);
  const cleanMessage = sanitizeSingleLine(message);
  const cleanFailureReason = failure_reason_code
    ? (sanitizeSingleLine(failure_reason_code) as FailureReasonCode)
    : null;

  // 2. Sanitização estrita de Segredos (CWE-532)
  const cleanErrorDetails = sanitizeErrorDetails(error);
  const cleanMetadata = sanitizeLogPayload(metadata) || {};

  // 3. De-duplicação multi-assinatura (Memória L1 + Upstash Redis L2 no mesmo minuto)
  const isErrorLevel = level === "error" || level === "critical";
  const currentMinute = Math.floor(Date.now() / 60000);
  const errorSignature = `${cleanService}|${cleanAction}|${cleanFailureReason || "NONE"}|${cleanMessage}`;
  const signatureHash = hashErrorSignature(errorSignature);
  const localDedupKey = `${currentMinute}:${signatureHash}`;
  const redisMetaKey = `logger:dedup:meta:${currentMinute}:${signatureHash}`;
  const redisCountKey = `logger:dedup:count:${currentMinute}:${signatureHash}`;
  const hasRedisDedup = isErrorLevel && isUpstashRestConfigured();

  if (isErrorLevel) {
    pruneLocalDedupCache(currentMinute);
    const localEntry = localErrorDedupCache.get(localDedupKey);

    if (localEntry) {
      localEntry.repeatCount += 1;
      let effectiveRepeat = localEntry.repeatCount;

      if (hasRedisDedup) {
        const incrRes = await upstashPipeline(
          [
            ["INCR", redisCountKey],
            ["EXPIRE", redisCountKey, String(REDIS_DEDUP_TTL_SECONDS)],
          ],
          600
        );
        const redisCount = typeof incrRes?.[0]?.result === "number" ? incrRes[0].result : 0;
        if (redisCount > 0) {
          effectiveRepeat = Math.max(effectiveRepeat, redisCount);
          localEntry.repeatCount = effectiveRepeat;
        }
      }

      console.warn(
        `[AI_LOGGER_SUPPRESSED][${cleanService}] ${cleanAction}: Repetição #${effectiveRepeat} suprimida no mesmo minuto.`
      );

      const client = getSupabaseAdmin();
      if (client && localEntry.id) {
        try {
          await (client.from("ai_system_logs") as any)
            .update({ repeat_count: effectiveRepeat })
            .eq("id", localEntry.id);
        } catch {
          // Ignora silenciosamente para não interromper fluxo principal
        }
      }

      localEntry.lastRecord = { ...localEntry.lastRecord, repeat_count: effectiveRepeat };
      return { ...localEntry.lastRecord };
    }

    if (hasRedisDedup) {
      const metaRes = await upstashPipeline([["GET", redisMetaKey]], 600);
      const rawMeta = metaRes?.[0]?.result;
      if (typeof rawMeta === "string" && rawMeta.length > 0) {
        try {
          const parsed = JSON.parse(rawMeta) as { id?: string; record?: AISystemLog };
          if (parsed && parsed.id && parsed.record) {
            const incrRes = await upstashPipeline(
              [
                ["INCR", redisCountKey],
                ["EXPIRE", redisCountKey, String(REDIS_DEDUP_TTL_SECONDS)],
              ],
              600
            );
            const redisCount = typeof incrRes?.[0]?.result === "number" ? incrRes[0].result : 2;
            const effectiveRepeat = Math.max(2, redisCount);

            const hydratedRecord: AISystemLog = {
              ...parsed.record,
              repeat_count: effectiveRepeat,
            };

            localErrorDedupCache.set(localDedupKey, {
              signature: errorSignature,
              id: parsed.id,
              minuteTimestamp: currentMinute,
              repeatCount: effectiveRepeat,
              lastRecord: { ...hydratedRecord },
            });

            console.warn(
              `[AI_LOGGER_SUPPRESSED][${cleanService}] ${cleanAction}: Repetição #${effectiveRepeat} suprimida entre instâncias no mesmo minuto.`
            );

            const client = getSupabaseAdmin();
            if (client && parsed.id) {
              try {
                await (client.from("ai_system_logs") as any)
                  .update({ repeat_count: effectiveRepeat })
                  .eq("id", parsed.id);
              } catch {
                // Ignora silenciosamente
              }
            }

            return { ...hydratedRecord };
          }
        } catch {
          // JSON malformado no Redis: segue para inserção normal
        }
      }
    }
  }

  // 4. Monta objeto de log pronto para persistência
  const logPayload: Omit<AISystemLog, "id" | "created_at"> & { id?: string; created_at?: string } = {
    service: cleanService,
    action: cleanAction,
    level,
    status,
    task_completed,
    failure_reason_code: cleanFailureReason,
    message: cleanMessage,
    error_details: cleanErrorDetails,
    metadata: cleanMetadata,
    is_retryable,
    repeat_count: 1,
    resolved_at: null,
    resolved_by: null,
  };

  // 5. Emissão formatada no console do servidor / CLI
  const consolePrefix = `[AI_LOGGER][${level.toUpperCase()}][${cleanService}] ${cleanAction}:`;
  if (level === "error" || level === "critical") {
    console.error(`${consolePrefix} ${cleanMessage}`, {
      task_completed,
      failure_reason_code: cleanFailureReason,
      error_details: cleanErrorDetails,
    });
  } else if (level === "warn") {
    console.warn(`${consolePrefix} ${cleanMessage}`, { task_completed, failure_reason_code: cleanFailureReason });
  } else {
    console.log(`${consolePrefix} ${cleanMessage}`);
  }

  // 6. Inserção no Supabase (não-bloqueante em relação a falhas de conexão)
  const client = getSupabaseAdmin();
  let createdRecord: AISystemLog = {
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `log_${Date.now()}`,
    created_at: new Date().toISOString(),
    ...logPayload,
  };

  if (client) {
    try {
      const { data, error: dbError } = await (client.from("ai_system_logs") as any)
        .insert(logPayload)
        .select()
        .single();

      if (dbError) {
        // Se a tabela ainda não foi criada no Supabase remoto ou houve erro de rede, apenas avisa defensivamente
        console.warn(`[AI_LOGGER_DB_NOTICE] Não foi possível persistir no Supabase: ${dbError.message}`);
      } else if (data) {
        createdRecord = data as AISystemLog;
      }
    } catch (insertEx: any) {
      console.warn(`[AI_LOGGER_DB_NOTICE] Exceção ao gravar no Supabase: ${insertEx?.message}`);
    }
  }

  // 7. Atualiza caches local e distribuído (Upstash REST) para de-duplicação futura
  if (isErrorLevel) {
    const cachedSnapshot = { ...createdRecord };
    localErrorDedupCache.set(localDedupKey, {
      signature: errorSignature,
      id: createdRecord.id,
      minuteTimestamp: currentMinute,
      repeatCount: 1,
      lastRecord: cachedSnapshot,
    });

    if (hasRedisDedup) {
      await upstashPipeline(
        [
          [
            "SET",
            redisMetaKey,
            JSON.stringify({ id: createdRecord.id, record: cachedSnapshot }),
            "EX",
            String(REDIS_DEDUP_TTL_SECONDS),
            "NX",
          ],
          ["SET", redisCountKey, "1", "EX", String(REDIS_DEDUP_TTL_SECONDS), "NX"],
        ],
        600
      );
    }
  }

  return { ...createdRecord };
}

// ============================================================================
// MÉTODOS UTILITÁRIOS ESPECÍFICOS
// ============================================================================

/**
 * Atalho para registrar sucesso em operações de IA
 */
export async function logAISuccess(
  service: LogService,
  action: string,
  message: string,
  metadata?: Record<string, any>
): Promise<AISystemLog> {
  return logAITask({
    service,
    action,
    level: "info",
    status: "success",
    task_completed: true,
    message,
    metadata,
  });
}

/**
 * Atalho para registrar falhas em operações de IA com flag task_completed = false
 */
export async function logAIFailure(
  service: LogService,
  action: string,
  message: string,
  options: FailureLogOptions = {}
): Promise<AISystemLog> {
  const {
    level = "error",
    status = "failed",
    failureReasonCode = "DATABASE_INSERT_ERROR",
    error,
    metadata,
    is_retryable = false,
  } = options;

  return logAITask({
    service,
    action,
    level,
    status,
    task_completed: false, // Flag primária: a IA não concluiu a tarefa com sucesso
    failure_reason_code: failureReasonCode,
    message,
    error,
    metadata,
    is_retryable,
  });
}

export interface SocialDispatchOptions {
  failureReasonCode?: FailureReasonCode | null;
  action?: string;
  isRetryable?: boolean;
}

/**
 * Atalho para registrar o resultado de publicações nas redes sociais e canais
 */
export async function logSocialDispatch(
  network: "x" | "telegram" | "discord" | "instagram" | "facebook" | "reddit",
  status: "success" | "failed" | "skipped",
  message: string,
  metadata?: Record<string, any>,
  error?: unknown,
  optionsOrCode?: FailureReasonCode | SocialDispatchOptions | null
): Promise<AISystemLog> {
  const serviceMap: Record<string, LogService> = {
    x: "social_x",
    telegram: "social_telegram",
    discord: "social_discord",
    instagram: "social_instagram",
    facebook: "social_facebook",
    reddit: "social_reddit",
  };

  const service = serviceMap[network] || "system";
  let customCode: FailureReasonCode | null = null;
  let customAction = "publish_post";
  let isRetryable: boolean | undefined = undefined;

  if (typeof optionsOrCode === "string") {
    customCode = optionsOrCode;
  } else if (optionsOrCode && typeof optionsOrCode === "object") {
    customCode = optionsOrCode.failureReasonCode || null;
    if (optionsOrCode.action) customAction = optionsOrCode.action;
    if (typeof optionsOrCode.isRetryable === "boolean") isRetryable = optionsOrCode.isRetryable;
  }

  const action = customAction;
  const level: LogLevel = status === "success" ? "info" : status === "skipped" ? "warn" : "error";
  const task_completed = status === "success" || status === "skipped";

  let failure_reason_code: FailureReasonCode | null = customCode;
  if (!failure_reason_code && status === "failed") {
    if (network === "x") failure_reason_code = "TWITTER_FORBIDDEN_403";
    else if (network === "telegram") failure_reason_code = "TELEGRAM_PARSE_ERROR";
    else if (network === "discord") failure_reason_code = "DISCORD_WEBHOOK_ERROR";
    else if (network === "instagram") failure_reason_code = "INSTAGRAM_API_ERROR";
    else if (network === "facebook") failure_reason_code = "FACEBOOK_API_ERROR";
    else if (network === "reddit") failure_reason_code = "REDDIT_API_ERROR";
  }

  return logAITask({
    service,
    action,
    level,
    status,
    task_completed,
    failure_reason_code,
    message,
    error,
    metadata,
    is_retryable: isRetryable !== undefined ? isRetryable : status === "failed",
  });
}
