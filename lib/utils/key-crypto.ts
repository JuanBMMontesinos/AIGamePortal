import crypto from "node:crypto";

const ENCRYPTED_PREFIX = "enc:v1:";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

export interface DecryptedApiKeyResult {
  key: string | null;
  isEncrypted: boolean;
  error?: "empty" | "missing_encryption_secret" | "malformed_ciphertext" | "decryption_failed";
}

function deriveAes256Key(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret.trim(), "utf8").digest();
}

/**
 * Indica se a criptografia em repouso para chaves Gemini está habilitada no ambiente.
 */
export function isGeminiKeyEncryptionConfigured(
  secret: string | undefined = process.env.GEMINI_KEYS_ENCRYPTION_SECRET
): boolean {
  return typeof secret === "string" && secret.trim().length > 0;
}

/**
 * Verifica se o valor armazenado usa o envelope criptográfico `enc:v1:`.
 */
export function isEncryptedApiKey(storedValue: string | null | undefined): boolean {
  return typeof storedValue === "string" && storedValue.startsWith(ENCRYPTED_PREFIX);
}

/**
 * Criptografa uma chave de API com AES-256-GCM quando `GEMINI_KEYS_ENCRYPTION_SECRET` está definida.
 * Caso o segredo não esteja configurado (opt-in / zero-downtime), preserva o texto plano.
 */
export function encryptApiKeyForStorage(
  plaintextKey: string,
  secret: string | undefined = process.env.GEMINI_KEYS_ENCRYPTION_SECRET
): string {
  const normalized = plaintextKey.trim();
  if (!normalized || isEncryptedApiKey(normalized)) {
    return normalized;
  }

  if (!isGeminiKeyEncryptionConfigured(secret)) {
    return normalized;
  }

  const keyBytes = deriveAes256Key(secret!);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyBytes, iv);
  const ciphertext = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString("base64url")}:${authTag.toString("base64url")}:${ciphertext.toString("base64url")}`;
}

/**
 * Descriptografa uma chave armazenada no Supabase.
 * Mantém compatibilidade zero-downtime com registros legados em texto plano.
 */
export function decryptApiKeyFromStorage(
  storedValue: string | null | undefined,
  secret: string | undefined = process.env.GEMINI_KEYS_ENCRYPTION_SECRET
): DecryptedApiKeyResult {
  const trimmed = typeof storedValue === "string" ? storedValue.trim() : "";
  if (!trimmed) {
    return { key: null, isEncrypted: false, error: "empty" };
  }

  if (!isEncryptedApiKey(trimmed)) {
    return { key: trimmed, isEncrypted: false };
  }

  if (!isGeminiKeyEncryptionConfigured(secret)) {
    return { key: null, isEncrypted: true, error: "missing_encryption_secret" };
  }

  const parts = trimmed.split(":");
  if (parts.length !== 5 || parts[0] !== "enc" || parts[1] !== "v1") {
    return { key: null, isEncrypted: true, error: "malformed_ciphertext" };
  }

  try {
    const iv = Buffer.from(parts[2], "base64url");
    const authTag = Buffer.from(parts[3], "base64url");
    const ciphertext = Buffer.from(parts[4], "base64url");

    if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES || ciphertext.length === 0) {
      return { key: null, isEncrypted: true, error: "malformed_ciphertext" };
    }

    const keyBytes = deriveAes256Key(secret!);
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBytes, iv);
    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8").trim();
    if (!plaintext) {
      return { key: null, isEncrypted: true, error: "decryption_failed" };
    }

    return { key: plaintext, isEncrypted: true };
  } catch {
    return { key: null, isEncrypted: true, error: "decryption_failed" };
  }
}
