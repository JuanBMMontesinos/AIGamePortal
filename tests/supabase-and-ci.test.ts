import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseClientConfig,
  hasSupabaseUrlConfig,
} from "@/lib/supabase/server";

describe("Supabase Client Hardening & GitHub Actions Workflows", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  it("enforces strict fail-closed createAdminClient and supports SUPABASE_SECRET_KEY fallback", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_key_for_test_only";

    expect(hasSupabaseUrlConfig()).toBe(true);
    expect(hasSupabaseClientConfig()).toBe(true);
    expect(hasSupabaseAdminConfig()).toBe(false);
    expect(createAdminClient()).toBeNull();

    process.env.SUPABASE_SECRET_KEY = "sb_secret_test_key_valid_length_2026_123456";
    expect(hasSupabaseAdminConfig()).toBe(true);
    expect(createAdminClient()).not.toBeNull();
  });

  it("keeps ci.yml hardened with read-only permissions and zero production secrets", () => {
    const ciPath = path.resolve(process.cwd(), ".github/workflows/ci.yml");
    const ciContent = fs.readFileSync(ciPath, "utf8");

    expect(ciContent).toMatch(/^permissions\s*:\s*\r?\n\s+contents\s*:\s*read\b/m);
    expect(ciContent).not.toContain("environment: Production");
    expect(ciContent).not.toMatch(/secrets\.(SUPABASE_|RESEND_|TELEGRAM_|TWITTER_|DISCORD_|GEMINI_)/);
    expect(ciContent).toContain("npm run typecheck");
    expect(ciContent).toContain("npm run lint");
    expect(ciContent).toContain("npm test");
    expect(ciContent).toContain("npm run test:scripts");
    expect(ciContent).toContain("npm run build");
  });

  it("keeps cron workflows free of on:push triggers and locked to Production environment", () => {
    const crons = [
      "cron-discord-deals.yml",
      "cron-sync-affiliates.yml",
      "cron-sync-news.yml",
      "cron-weekly-newsletter.yml",
    ];

    for (const file of crons) {
      const content = fs.readFileSync(
        path.resolve(process.cwd(), ".github/workflows", file),
        "utf8"
      );
      expect(content).not.toMatch(/^\s*(push|pull_request)\s*:/m);
      expect(content).toMatch(/^\s+environment\s*:\s*Production\b/m);
      expect(content).toMatch(/^permissions\s*:\s*\r?\n\s+contents\s*:\s*read\b/m);
    }
  });

  it("prioritizes vars.NEXT_PUBLIC_SITE_URL over secrets.NEXT_PUBLIC_SITE_URL in production workflows", () => {
    const workflowsWithSiteUrl = [
      "cron-sync-news.yml",
      "cron-daily-podcast.yml",
      "cron-discord-deals.yml",
      "cron-weekly-newsletter.yml",
      "backfill-editorial-covers.yml",
    ];

    for (const file of workflowsWithSiteUrl) {
      const content = fs.readFileSync(
        path.resolve(process.cwd(), ".github/workflows", file),
        "utf8"
      );
      expect(content).toContain(
        "NEXT_PUBLIC_SITE_URL: ${{ vars.NEXT_PUBLIC_SITE_URL || secrets.NEXT_PUBLIC_SITE_URL }}"
      );
      expect(content).not.toContain(
        "NEXT_PUBLIC_SITE_URL: ${{ secrets.NEXT_PUBLIC_SITE_URL || vars.NEXT_PUBLIC_SITE_URL }}"
      );
    }
  });
});
