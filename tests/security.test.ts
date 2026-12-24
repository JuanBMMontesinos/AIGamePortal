import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  generateSubscribeConfirmToken,
  generateUnsubscribeToken,
  isAllowedSameSiteOrigin,
  isBlockedTestEmail,
  maskEmailForLog,
  safeConstantTimeCompare,
  verifySubscribeConfirmToken,
  verifyUnsubscribeToken,
} from "@/lib/utils/security";
import { getSiteDomain, isValidImageUrl } from "@/lib/utils";
import {
  createAdminSessionToken,
  verifyAdminSessionToken,
} from "@/lib/utils/admin-auth";

describe("Security & Allowlists", () => {
  const originalUnsubSecret = process.env.NEWSLETTER_UNSUBSCRIBE_SECRET;
  const originalAdminSecret = process.env.ADMIN_SECRET_KEY;

  beforeEach(() => {
    process.env.NEWSLETTER_UNSUBSCRIBE_SECRET = "vitest_unsubscribe_secret_key_2026";
    process.env.ADMIN_SECRET_KEY = "vitest_admin_secret_key_2026_123456";
  });

  afterEach(() => {
    if (originalUnsubSecret !== undefined) {
      process.env.NEWSLETTER_UNSUBSCRIBE_SECRET = originalUnsubSecret;
    } else {
      delete process.env.NEWSLETTER_UNSUBSCRIBE_SECRET;
    }
    if (originalAdminSecret !== undefined) {
      process.env.ADMIN_SECRET_KEY = originalAdminSecret;
    } else {
      delete process.env.ADMIN_SECRET_KEY;
    }
  });

  it("validates constant-time comparison across mismatched lengths", () => {
    expect(safeConstantTimeCompare("abc123", "abc123")).toBe(true);
    expect(safeConstantTimeCompare("abc123", "abc124")).toBe(false);
    expect(safeConstantTimeCompare("abc", "abcdef")).toBe(false);
    expect(safeConstantTimeCompare(null, "abc")).toBe(false);
  });

  it("enforces fail-closed HMAC tokens for newsletter unsubscribe & double opt-in", () => {
    const email = "gamer@gmail.com";
    const unsubToken = generateUnsubscribeToken(email);
    expect(unsubToken).toHaveLength(64);
    expect(verifyUnsubscribeToken(email, unsubToken)).toBe(true);
    expect(verifyUnsubscribeToken("other@gmail.com", unsubToken)).toBe(false);

    const confirm = generateSubscribeConfirmToken(email, 60_000);
    expect(confirm).not.toBeNull();
    expect(
      verifySubscribeConfirmToken(email, confirm!.token, confirm!.expiresAt)
    ).toEqual({ valid: true, expired: false });

    // Isolamento cruzado entre tokens de unsubscribe e confirm
    expect(
      verifySubscribeConfirmToken(email, unsubToken, confirm!.expiresAt).valid
    ).toBe(false);

    // Token expirado
    const expired = generateSubscribeConfirmToken(email, -5_000);
    expect(
      verifySubscribeConfirmToken(email, expired!.token, expired!.expiresAt)
    ).toEqual({ valid: false, expired: true });

    // Sem segredo configurado -> fail-closed
    delete process.env.NEWSLETTER_UNSUBSCRIBE_SECRET;
    delete process.env.ADMIN_SECRET_KEY;
    expect(generateUnsubscribeToken(email)).toBe("");
    expect(verifyUnsubscribeToken(email, unsubToken)).toBe(false);
  });

  it("enforces same-site CSRF origin rules without substring spoof", () => {
    const siteUrl = "https://madebyaigames.work";
    expect(isAllowedSameSiteOrigin("https://madebyaigames.work", null, siteUrl)).toBe(true);
    expect(isAllowedSameSiteOrigin("https://www.madebyaigames.work", null, siteUrl)).toBe(true);
    expect(isAllowedSameSiteOrigin(null, null, siteUrl)).toBe(true);
    expect(isAllowedSameSiteOrigin("https://evil.com", "https://madebyaigames.work", siteUrl)).toBe(false);
    expect(isAllowedSameSiteOrigin("https://localhost.attacker.com", null, siteUrl)).toBe(false);
  });

  it("derives canonical site domain safely avoiding localhost leakage", () => {
    expect(getSiteDomain("https://madebyaigames.work")).toBe("madebyaigames.work");
    expect(getSiteDomain("https://www.madebyaigames.work/noticias/abc")).toBe("madebyaigames.work");
    expect(getSiteDomain("http://localhost:3000")).toBe("madebyaigames.work");
    expect(getSiteDomain("http://127.0.0.1:3000")).toBe("madebyaigames.work");
    expect(getSiteDomain("not-a-valid-url")).toBe("madebyaigames.work");
  });

  it("blocks reserved test email domains and masks emails for logs", () => {
    expect(isBlockedTestEmail("user@example.com")).toBe(true);
    expect(isBlockedTestEmail("bot@madebyai.games")).toBe(true);
    expect(isBlockedTestEmail("player@gmail.com")).toBe(false);
    expect(maskEmailForLog("leonardo@gmail.com")).toMatch(/^le\*+@gmail\.com$/);
  });

  it("validates allowed image CDNs including GamerPower and first-party R2 hosts and blocks SSRF/unsafe assets", () => {
    expect(isValidImageUrl("https://www.gamerpower.com/offers/1b/6728c.jpg")).toBe(true);
    expect(isValidImageUrl("https://shared.fastly.steamstatic.com/store_item/header.jpg")).toBe(true);
    expect(isValidImageUrl("https://podcast.madebyaigames.work/covers/2026/12/test-abc123.jpg")).toBe(true);
    expect(isValidImageUrl("https://media.madebyaigames.work/covers/2026/12/test-abc123.jpg")).toBe(true);
    expect(isValidImageUrl("https://podcast.madebyai.work/covers/2026/12/test-abc123.jpg")).toBe(true);
    expect(isValidImageUrl("https://media.madebyai.work/covers/2026/12/test-abc123.jpg")).toBe(true);
    expect(isValidImageUrl("https://pub-untrusted.r2.dev/covers/test.jpg")).toBe(false);
    expect(isValidImageUrl("http://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isValidImageUrl("http://127.0.0.1:8080/logo.png")).toBe(false);
    expect(isValidImageUrl("https://example.com/pixel.svg")).toBe(false);
  });

  it("issues and verifies HMAC-SHA256 admin session tokens", () => {
    const token = createAdminSessionToken();
    expect(token).toContain(".");
    expect(verifyAdminSessionToken(token)).toBe(true);
    expect(verifyAdminSessionToken(`${token.slice(0, -1)}x`)).toBe(false);

    delete process.env.ADMIN_SECRET_KEY;
    expect(verifyAdminSessionToken(token)).toBe(false);
  });
});
