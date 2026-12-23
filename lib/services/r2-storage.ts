import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

export interface ResolvedR2Config {
  accountId: string | null;
  accessKeyId: string | null;
  secretAccessKey: string | null;
  bucketName: string | null;
  publicBaseUrl: string | null;
  isConfigured: boolean;
  missingFields: string[];
  invalidFields: string[];
}

const PLACEHOLDER_TOKENS = [
  "_example",
  "placeholder",
  "your-r2",
  "your_r2",
  "seu-bucket",
  "sua-chave",
  "changeme",
];

function isPlaceholderValue(value: string): boolean {
  const lower = value.trim().toLowerCase();
  if (!lower) return true;
  return PLACEHOLDER_TOKENS.some((token) => lower.includes(token));
}

function normalizePublicBaseUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed || isPlaceholderValue(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return null;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Resolve e valida as credenciais S3-compatible do Cloudflare R2 a partir do ambiente.
 * Exige HTTPS público válido em R2_PUBLIC_BASE_URL para compatibilidade com Spotify RSS.
 */
export function resolveR2Config(env: NodeJS.ProcessEnv = process.env): ResolvedR2Config {
  const rawAccountId = env.R2_ACCOUNT_ID?.trim() || "";
  const rawAccessKeyId = env.R2_ACCESS_KEY_ID?.trim() || "";
  const rawSecretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const rawBucketName = env.R2_BUCKET_NAME?.trim() || "";
  const rawPublicBaseUrl = env.R2_PUBLIC_BASE_URL?.trim() || "";

  const accountId = isPlaceholderValue(rawAccountId) ? null : rawAccountId;
  const accessKeyId = isPlaceholderValue(rawAccessKeyId) ? null : rawAccessKeyId;
  const secretAccessKey = isPlaceholderValue(rawSecretAccessKey) ? null : rawSecretAccessKey;
  const bucketName = isPlaceholderValue(rawBucketName) ? null : rawBucketName;
  const publicBaseUrl = rawPublicBaseUrl ? normalizePublicBaseUrl(rawPublicBaseUrl) : null;

  const missingFields: string[] = [];
  const invalidFields: string[] = [];

  if (!accountId) missingFields.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missingFields.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missingFields.push("R2_SECRET_ACCESS_KEY");
  if (!bucketName) missingFields.push("R2_BUCKET_NAME");
  if (!rawPublicBaseUrl) {
    missingFields.push("R2_PUBLIC_BASE_URL");
  } else if (!publicBaseUrl) {
    invalidFields.push("R2_PUBLIC_BASE_URL");
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl,
    isConfigured: Boolean(
      accountId && accessKeyId && secretAccessKey && bucketName && publicBaseUrl
    ),
    missingFields,
    invalidFields,
  };
}

/**
 * Gera uma chave imutável no bucket R2 para evitar problemas de cache no crawler do Spotify.
 * O Spotify não rebaixa o MP3 se o mesmo nome de arquivo/URL for sobrescrito.
 */
export function buildEpisodeObjectKey(
  editionDate: string,
  slug: string,
  extension = "mp3",
  uniqueSuffix?: string
): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(editionDate)
    ? editionDate
    : new Date().toISOString().slice(0, 10);
  const [year, month] = safeDate.split("-");
  const safeSlug =
    slug
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "episodio";
  const safeExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "mp3";
  const suffix = (uniqueSuffix || crypto.randomBytes(3).toString("hex"))
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();

  return `episodes/${year}/${month}/${safeDate}-${safeSlug}-${suffix}.${safeExt}`;
}

export function createR2S3Client(config: ResolvedR2Config): S3Client {
  if (!config.isConfigured || !config.accountId || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error(
      `Cloudflare R2 não configurado (${[...config.missingFields, ...config.invalidFields].join(", ")}).`
    );
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export interface UploadPodcastAudioResult {
  objectKey: string;
  publicUrl: string;
  sizeBytes: number;
  etag?: string;
}

/**
 * Faz upload de arquivo MP3 para o Cloudflare R2 e confirma o ContentLength via HEAD
 * para garantir o atributo length exato na tag <enclosure> do feed RSS.
 */
export async function uploadPodcastAudioToR2(params: {
  localFilePath: string;
  objectKey: string;
  contentType?: string;
  config?: ResolvedR2Config;
}): Promise<UploadPodcastAudioResult> {
  const config = params.config ?? resolveR2Config();
  if (!config.isConfigured || !config.bucketName || !config.publicBaseUrl) {
    throw new Error(
      `Cloudflare R2 não configurado (${[...config.missingFields, ...config.invalidFields].join(", ")}).`
    );
  }

  const fileBuffer = await fs.readFile(params.localFilePath);
  if (fileBuffer.byteLength === 0) {
    throw new Error(`Arquivo de áudio vazio: ${path.basename(params.localFilePath)}`);
  }

  const client = createR2S3Client(config);
  const contentType = params.contentType || "audio/mpeg";
  const normalizedKey = params.objectKey.replace(/^\/+/, "");

  const putRes = await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: normalizedKey,
      Body: fileBuffer,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  let verifiedSize = fileBuffer.byteLength;
  try {
    const headRes = await client.send(
      new HeadObjectCommand({
        Bucket: config.bucketName,
        Key: normalizedKey,
      })
    );
    if (typeof headRes.ContentLength === "number" && headRes.ContentLength > 0) {
      verifiedSize = headRes.ContentLength;
    }
  } catch {
    // Fallback seguro para o tamanho real do buffer enviado
  }

  return {
    objectKey: normalizedKey,
    publicUrl: `${config.publicBaseUrl}/${normalizedKey}`,
    sizeBytes: verifiedSize,
    etag: putRes.ETag,
  };
}

/**
 * Remove um objeto do bucket Cloudflare R2 (usado em rollback ou exclusão pelo admin).
 */
export async function deletePodcastObjectFromR2(
  objectKey: string,
  configOverride?: ResolvedR2Config
): Promise<{ success: boolean; skipped?: boolean; error?: string }> {
  const config = configOverride ?? resolveR2Config();
  if (!config.isConfigured || !config.bucketName) {
    return { success: false, skipped: true, error: "Cloudflare R2 não configurado." };
  }

  const normalizedKey = objectKey.trim().replace(/^\/+/, "");
  if (!normalizedKey) {
    return { success: false, skipped: true, error: "Chave de objeto vazia." };
  }

  try {
    const client = createR2S3Client(config);
    await client.send(
      new DeleteObjectCommand({
        Bucket: config.bucketName,
        Key: normalizedKey,
      })
    );
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Resolve e valida as credenciais S3-compatible do Cloudflare R2 para capas editoriais.
 * Prioriza R2_COVERS_BUCKET_NAME / R2_COVERS_PUBLIC_BASE_URL quando configurados,
 * fazendo fallback automático para o bucket atual do R2 (R2_BUCKET_NAME / R2_PUBLIC_BASE_URL)
 * sob o prefixo covers/YYYY/MM/.
 */
export function resolveR2CoversConfig(env: NodeJS.ProcessEnv = process.env): ResolvedR2Config {
  const rawCoversBucket = env.R2_COVERS_BUCKET_NAME?.trim() || "";
  const rawCoversPublicUrl = env.R2_COVERS_PUBLIC_BASE_URL?.trim() || "";

  const effectiveEnv: NodeJS.ProcessEnv = {
    ...env,
    R2_BUCKET_NAME:
      rawCoversBucket && !isPlaceholderValue(rawCoversBucket)
        ? rawCoversBucket
        : env.R2_BUCKET_NAME,
    R2_PUBLIC_BASE_URL:
      rawCoversPublicUrl && !isPlaceholderValue(rawCoversPublicUrl)
        ? rawCoversPublicUrl
        : env.R2_PUBLIC_BASE_URL,
  };

  return resolveR2Config(effectiveEnv);
}

/**
 * Gera uma chave imutável no bucket R2 para capas editoriais (covers/YYYY/MM/<slug>-<6hex>.<ext>).
 */
export function buildCoverObjectKey(
  slug: string,
  extension = "jpg",
  uniqueSuffix?: string,
  date: Date = new Date()
): string {
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const safeSlug =
    (slug || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "capa";
  const safeExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
  const suffix = (uniqueSuffix || crypto.randomBytes(3).toString("hex"))
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();

  return `covers/${year}/${month}/${safeSlug}-${suffix}.${safeExt}`;
}

export interface UploadCoverImageResult {
  objectKey: string;
  publicUrl: string;
  sizeBytes: number;
  etag?: string;
}

/**
 * Faz upload de capa editorial otimizada (JPEG/WebP) para o Cloudflare R2 com cache imutável.
 */
export async function uploadCoverImageToR2(params: {
  imageBuffer: Buffer;
  objectKey: string;
  contentType?: string;
  config?: ResolvedR2Config;
}): Promise<UploadCoverImageResult> {
  const config = params.config ?? resolveR2CoversConfig();
  if (!config.isConfigured || !config.bucketName || !config.publicBaseUrl) {
    throw new Error(
      `Cloudflare R2 (capas) não configurado (${[...config.missingFields, ...config.invalidFields].join(", ")}).`
    );
  }

  if (!params.imageBuffer || params.imageBuffer.byteLength === 0) {
    throw new Error("Buffer de imagem de capa vazio.");
  }

  const client = createR2S3Client(config);
  const contentType = params.contentType || "image/jpeg";
  const normalizedKey = params.objectKey.replace(/^\/+/, "");

  const putRes = await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: normalizedKey,
      Body: params.imageBuffer,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return {
    objectKey: normalizedKey,
    publicUrl: `${config.publicBaseUrl}/${normalizedKey}`,
    sizeBytes: params.imageBuffer.byteLength,
    etag: putRes.ETag,
  };
}

/**
 * Extrai a origin pública configurada para uso em Content-Security-Policy (media-src).
 */
export function resolveConfiguredR2MediaOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.R2_PUBLIC_BASE_URL?.trim();
  if (!raw) return null;
  const normalized = normalizePublicBaseUrl(raw);
  if (!normalized) return null;
  try {
    return new URL(normalized).origin;
  } catch {
    return null;
  }
}

/**
 * Extrai origins públicas HTTPS configuradas para capas hospedadas no Cloudflare R2 (CSP img-src).
 */
export function resolveConfiguredR2CoverOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = new Set<string>();
  for (const raw of [
    env.R2_COVERS_PUBLIC_BASE_URL,
    env.NEXT_PUBLIC_R2_COVERS_BASE_URL,
    env.R2_PUBLIC_BASE_URL,
  ]) {
    if (!raw?.trim()) continue;
    const normalized = normalizePublicBaseUrl(raw);
    if (!normalized) continue;
    try {
      origins.add(new URL(normalized).origin);
    } catch {
      // ignora URL inválida
    }
  }
  return Array.from(origins);
}
