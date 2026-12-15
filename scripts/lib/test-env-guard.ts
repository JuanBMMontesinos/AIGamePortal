import dotenv from "dotenv";

export const SENSITIVE_OR_LIVE_ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "UPSTASH_REDIS_REST_KV_REST_API_URL",
  "UPSTASH_REDIS_REST_KV_REST_API_TOKEN",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
  "RESEND_API_KEY",
  "TURNSTILE_SECRET_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "TELEGRAM_CHANNEL_ID",
  "DISCORD_WEBHOOK_FREE_GAMES",
  "DISCORD_WEBHOOK_NEWS",
  "TWITTER_API_KEY",
  "TWITTER_API_SECRET",
  "TWITTER_ACCESS_TOKEN",
  "TWITTER_ACCESS_SECRET",
  "INSTAGRAM_ACCESS_TOKEN",
  "INSTAGRAM_BUSINESS_ACCOUNT_ID",
  "INSTAGRAM_USE_EDITORIAL_CARD",
  "META_GRAPH_API_VERSION",
  "FACEBOOK_PAGE_ID",
  "FACEBOOK_PAGE_ACCESS_TOKEN",
  "REDDIT_CLIENT_ID",
  "REDDIT_CLIENT_SECRET",
  "REDDIT_REFRESH_TOKEN",
  "REDDIT_SUBREDDIT",
  "REDDIT_USER_AGENT",
  "GEMINI_API_KEYS",
  "GEMINI_API_KEY",
  "GEMINI_KEYS_ENCRYPTION_SECRET",
  "RAWG_API_KEY",
] as const;

export interface TestEnvGuardOptions {
  requireLiveDb?: boolean;
  allowCliLiveFlags?: string[];
}

export function ensureIsolatedTestEnv(
  scriptName: string,
  options?: TestEnvGuardOptions
): { isLiveMode: boolean } {
  const allowLiveByEnv = process.env.ALLOW_LIVE_DB_TESTS === "true";
  const allowLiveByFlag = Boolean(
    options?.allowCliLiveFlags?.some((flag) => process.argv.includes(flag))
  );
  const isLiveMode = allowLiveByEnv || allowLiveByFlag;

  if (isLiveMode) {
    dotenv.config({ path: ".env.local" });
    dotenv.config();
    return { isLiveMode: true };
  }

  for (const key of SENSITIVE_OR_LIVE_ENV_KEYS) {
    delete process.env[key];
  }

  process.env.TEST_ISOLATED = "true";
  if (!process.env.NEXT_PUBLIC_SITE_URL) {
    process.env.NEXT_PUBLIC_SITE_URL = "https://madebyai.work";
  }

  if (options?.requireLiveDb) {
    console.log(
      `⏭️  [SKIP] ${scriptName}: requer ALLOW_LIVE_DB_TESTS=true contra banco de testes dedicado (proteção contra escrita em produção).`
    );
    process.exit(0);
  }

  return { isLiveMode: false };
}

export function shouldSkipLocalHttpProbe(): boolean {
  return process.env.TEST_ISOLATED === "true" || process.env.CI === "true";
}
