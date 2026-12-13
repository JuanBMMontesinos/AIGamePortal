export interface UpstashRestConfig {
  url: string;
  token: string;
}

export interface UpstashPipelineItem {
  result?: unknown;
  error?: string;
}

/**
 * Resolve o primeiro par válido (URL REST HTTP + token read/write) suportando
 * variáveis diretas do Upstash e variáveis provisionadas pela integração Vercel Storage/KV.
 * Rejeita URLs não-HTTP (como `rediss://`) e valores vazios.
 */
export function getUpstashRestConfig(): UpstashRestConfig | null {
  const candidates: Array<[string | undefined, string | undefined]> = [
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [
      process.env.UPSTASH_REDIS_REST_KV_REST_API_URL,
      process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN,
    ],
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
  ];

  for (const [rawUrl, rawToken] of candidates) {
    const url = (rawUrl || "").trim().replace(/\/+$/, "");
    const token = (rawToken || "").trim();
    if (url && token && /^https?:\/\//i.test(url)) {
      return { url, token };
    }
  }

  return null;
}

export function isUpstashRestConfigured(): boolean {
  return getUpstashRestConfig() !== null;
}

/**
 * Executa um lote de comandos Redis via Upstash REST `/pipeline` com timeout controlado.
 * Retorna `null` de forma resiliente quando não configurado, em erro HTTP ou timeout.
 */
export async function upstashPipeline(
  commands: Array<Array<string | number>>,
  timeoutMs: number = 1200
): Promise<UpstashPipelineItem[] | null> {
  const config = getUpstashRestConfig();
  if (!config || commands.length === 0) {
    return null;
  }

  const { url, token } = config;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.warn(`[UpstashREST] HTTP ${response.status} ao executar pipeline.`);
      return null;
    }

    const data = await response.json();
    if (!Array.isArray(data)) {
      console.warn("[UpstashREST] Resposta inesperada (não é array) ao executar pipeline.");
      return null;
    }

    return data as UpstashPipelineItem[];
  } catch (err) {
    console.warn("[UpstashREST] Falha de comunicação REST:", err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function upstashGetJson<T>(
  key: string,
  timeoutMs: number = 900
): Promise<T | null> {
  const items = await upstashPipeline([["GET", key]], timeoutMs);
  const raw = items?.[0]?.result;
  if (typeof raw !== "string" || raw.length === 0) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function upstashSetJson<T>(
  key: string,
  value: T,
  ttlSeconds: number,
  timeoutMs: number = 900
): Promise<boolean> {
  const safeTtl = Math.max(1, Math.floor(ttlSeconds));
  const items = await upstashPipeline(
    [["SET", key, JSON.stringify(value), "EX", String(safeTtl)]],
    timeoutMs
  );
  return items !== null;
}

export async function upstashDel(key: string, timeoutMs: number = 800): Promise<boolean> {
  const items = await upstashPipeline([["DEL", key]], timeoutMs);
  return items !== null;
}
