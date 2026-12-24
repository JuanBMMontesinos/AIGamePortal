export const DEFAULT_ADSENSE_CLIENT_ID = "ca-pub-5055819087281911";
export const DEFAULT_ADSENSE_PUBLISHER_ID = "pub-5055819087281911";
export const ADSENSE_CERTIFICATION_AUTHORITY_ID = "f08c47fec0942fa0";
export const ADSENSE_ADS_TXT_LINE = `google.com, ${DEFAULT_ADSENSE_PUBLISHER_ID}, DIRECT, ${ADSENSE_CERTIFICATION_AUTHORITY_ID}`;
export const ADSENSE_SCRIPT_BASE_URL =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";

const PLACEHOLDER_PUBLISHER_DIGITS = new Set([
  "0000000000000000",
  "1234567890123456",
]);

/**
 * Normalizes and strictly validates a Google AdSense Publisher ID (`ca-pub-<16 digits>`).
 * Rejects placeholders (e.g. `ca-pub-XXXXXXXXXXXXXXXX`, `1234567890123456`) and
 * 10-digit Google Customer IDs (e.g. `3781269196`).
 */
export function normalizeAdsenseClientId(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;

  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  let digits = trimmed;
  if (digits.startsWith("ca-pub-")) {
    digits = digits.slice("ca-pub-".length);
  } else if (digits.startsWith("pub-")) {
    digits = digits.slice("pub-".length);
  }

  if (!/^\d{16}$/.test(digits)) {
    return null;
  }

  if (PLACEHOLDER_PUBLISHER_DIGITS.has(digits) || /^(\d)\1{15}$/.test(digits)) {
    return null;
  }

  return `ca-pub-${digits}`;
}

/**
 * Resolves the canonical AdSense Client ID from an override or `NEXT_PUBLIC_ADSENSE_CLIENT_ID`,
 * always falling back to the verified portal publisher ID when missing or invalid.
 */
export function resolveAdsenseClientId(raw?: string | null): string {
  const candidate =
    raw !== undefined ? raw : process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID;
  return normalizeAdsenseClientId(candidate) ?? DEFAULT_ADSENSE_CLIENT_ID;
}

/**
 * Builds the canonical Google AdSense script URL for the `<head>` verification/tag loader.
 */
export function getAdsenseScriptSrc(raw?: string | null): string {
  return `${ADSENSE_SCRIPT_BASE_URL}?client=${resolveAdsenseClientId(raw)}`;
}
