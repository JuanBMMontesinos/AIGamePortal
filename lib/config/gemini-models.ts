/**
 * Catálogo centralizado e oficial de modelos da API Gemini (@google/genai).
 *
 * Mantém uma única fonte da verdade para modelos de geração, embeddings
 * e verificação (ping) usados em cron jobs, matchers de hub e painel admin.
 *
 * Notas de ciclo de vida:
 * - `text-embedding-004` foi descontinuado oficialmente em 14/01/2026;
 *   utilizar apenas a família `gemini-embedding-*`.
 * - Na família Gemini 3.6+, parâmetros de amostragem legados
 *   (`temperature`, `topP`, `topK`) estão depreciados pela API oficial
 *   e não devem ser enviados nas chamadas `generateContent`.
 */

export const GEMINI_GENERATION_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
] as const;

export const GEMINI_EMBEDDING_MODELS = [
  "gemini-embedding-001",
  "gemini-embedding-2",
] as const;

export const GEMINI_PING_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
] as const;

export const GEMINI_TTS_MODELS = [
  "gemini-3.8-flash-tts",
] as const;

export const GEMINI_IMAGE_MODELS = [
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-lite-image",
] as const;

export const PRIMARY_EMBEDDING_MODEL = GEMINI_EMBEDDING_MODELS[0];
export const PRIMARY_TTS_MODEL = GEMINI_TTS_MODELS[0];
export const PRIMARY_IMAGE_MODEL = GEMINI_IMAGE_MODELS[0];
