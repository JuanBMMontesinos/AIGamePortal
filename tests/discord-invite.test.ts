import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_DISCORD_INVITE_URL, SOCIAL_LINKS } from "@/lib/constants/socials";
import {
  extractDiscordInviteCode,
  getPublicDiscordInviteUrl,
  isValidDiscordInviteUrl,
  normalizeDiscordInviteUrl,
  resolveDiscordInviteUrl,
  resolveDiscordInviteUrlWithSource,
} from "@/lib/data/discord-admin";

describe("Discord Server Invite Resolution & Validation", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  it("exposes the permanent default Discord invite URL", () => {
    expect(DEFAULT_DISCORD_INVITE_URL).toBe("https://discord.gg/9DuYpkecY9");
    expect(SOCIAL_LINKS.discord.url).toBe("https://discord.gg/9DuYpkecY9");
  });

  it("extracts, validates and normalizes official Discord invite URLs", () => {
    expect(extractDiscordInviteCode("https://discord.gg/9DuYpkecY9")).toBe("9DuYpkecY9");
    expect(extractDiscordInviteCode("https://www.discord.gg/9DuYpkecY9/")).toBe("9DuYpkecY9");
    expect(extractDiscordInviteCode("https://discord.com/invite/madebyai-2026")).toBe("madebyai-2026");
    expect(extractDiscordInviteCode("https://discordapp.com/invite/9DuYpkecY9")).toBe("9DuYpkecY9");
    expect(extractDiscordInviteCode("https://ptb.discord.com/invite/9DuYpkecY9")).toBe("9DuYpkecY9");
    expect(extractDiscordInviteCode("https://canary.discord.com/invite/9DuYpkecY9/")).toBe("9DuYpkecY9");

    expect(isValidDiscordInviteUrl("https://discord.com/invite/9DuYpkecY9")).toBe(true);
    expect(normalizeDiscordInviteUrl("  https://discord.com/invite/9DuYpkecY9/  ")).toBe(
      "https://discord.gg/9DuYpkecY9"
    );
  });

  it("rejects non-HTTPS, fake domains, webhooks, embedded credentials and malformed invite paths", () => {
    const invalidUrls = [
      "",
      "   ",
      null,
      undefined,
      "http://discord.gg/9DuYpkecY9",
      "javascript:alert(1)",
      "https://discord.gg/",
      "https://discord.gg/a",
      "https://discord.gg/9DuYpkecY9/extra",
      "https://discord.com/channels/123/456",
      "https://discord.com/api/webhooks/123456789/token_abc",
      "https://user:pass@discord.gg/9DuYpkecY9",
      "https://discord.gg:8443/9DuYpkecY9",
      "https://evil-discord.gg/9DuYpkecY9",
      "https://example.com/invite/9DuYpkecY9",
    ];

    for (const url of invalidUrls) {
      expect(extractDiscordInviteCode(url)).toBeNull();
      expect(isValidDiscordInviteUrl(url)).toBe(false);
      expect(normalizeDiscordInviteUrl(url)).toBeNull();
    }
  });

  it("resolves Discord invite URL with precedence: database > env > default", () => {
    const dbUrl = "https://discord.com/invite/DbServerCode";
    const envUrl = "https://discord.gg/EnvServerCode";

    expect(resolveDiscordInviteUrlWithSource(dbUrl, envUrl)).toEqual({
      url: "https://discord.gg/DbServerCode",
      source: "database",
    });

    expect(resolveDiscordInviteUrlWithSource(null, envUrl)).toEqual({
      url: "https://discord.gg/EnvServerCode",
      source: "env",
    });

    // Banco inválido cai com segurança para ENV válido
    expect(resolveDiscordInviteUrlWithSource("https://evil.com/invite/abc", envUrl)).toEqual({
      url: "https://discord.gg/EnvServerCode",
      source: "env",
    });

    // Ambos ausentes ou inválidos caem para o convite permanente padrão
    expect(resolveDiscordInviteUrlWithSource(null, null)).toEqual({
      url: DEFAULT_DISCORD_INVITE_URL,
      source: "default",
    });
    expect(resolveDiscordInviteUrl("http://discord.gg/invalid", "notaurl")).toBe(
      DEFAULT_DISCORD_INVITE_URL
    );
  });

  it("degrades gracefully in getPublicDiscordInviteUrl without Supabase configured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.NEXT_PUBLIC_DISCORD_URL;

    expect(await getPublicDiscordInviteUrl()).toBe(DEFAULT_DISCORD_INVITE_URL);

    process.env.NEXT_PUBLIC_DISCORD_URL = "https://discord.com/invite/CustomEnv99";
    expect(await getPublicDiscordInviteUrl()).toBe("https://discord.gg/CustomEnv99");
  });

  it("keeps discord_settings RLS strict in the invite_url migration and exposes SECURITY DEFINER RPC", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "supabase",
      "migrations",
      "20261215000001_discord_invite_url.sql"
    );
    expect(fs.existsSync(migrationPath)).toBe(true);

    const sql = fs.readFileSync(migrationPath, "utf8");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS invite_url TEXT");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_discord_public_invite()");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).not.toMatch(/CREATE\s+POLICY[\s\S]*TO\s+anon/i);
  });
});
