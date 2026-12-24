/**
 * Testes isolados de alinhamento de variáveis de ambiente, precedência de webhooks (Opção A),
 * validação de URL, telemetria de Breaking News e configuração headless do Supabase Admin.
 *
 * IMPORTANTE: Não carrega `.env.local` e mocka `fetch` / cliente Supabase em memória
 * para não disparar mensagens reais para Telegram, Discord ou banco de produção.
 */

import fs from "fs";
import path from "path";
import {
  sendToTelegram,
  generateSocialCopy,
  getTelegramVisibleLength,
  truncateTelegramCaption,
  SocialArticlePayload,
} from "../lib/services/social-publisher";
import {
  resolveTelegramCredentials,
  getSocialSettingsAdmin,
} from "../lib/data/social-admin";
import {
  isValidDiscordWebhookUrl,
  resolveDiscordWebhookUrl,
  resolveDiscordWebhookWithSource,
  maskDiscordWebhookUrl,
  recordDiscordDealsDispatchTelemetry,
  recordDiscordNewsDispatchTelemetry,
} from "../lib/data/discord-admin";
import {
  sendDiscordFreeGameAlert,
  sendDiscordNewsAlert,
} from "../lib/services/discord-notifier";
import { isAllowedImageHost, isValidImageUrl } from "../lib/utils";
import {
  hasSupabaseClientConfig,
  hasSupabaseAdminConfig,
  createAdminClient,
} from "../lib/supabase/server";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  ❌ [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
    failed++;
  }
}

const samplePayload: SocialArticlePayload = {
  title: "Teste de Alinhamento Telegram & Discord",
  slug: "teste-alinhamento-telegram-discord",
  url: "https://madebyaigames.work/noticias/teste-alinhamento-telegram-discord",
  tldr: ["Ponto 1 de teste", "Ponto 2 de teste"],
  category: "geral",
  coverImageUrl: null,
  isRumor: false,
  reliabilityScore: 5,
};

async function runTests() {
  console.log("====================================================================");
  console.log("🧪 [Test Dispatch Alignment] Suíte Isolada (Mocked Fetch & DB)");
  console.log("====================================================================");

  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  const clearSupabaseEnv = () => {
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  };

  try {
    // ------------------------------------------------------------------------
    // 1. SUPABASE ADMIN CLIENT HEADLESS (GITHUB ACTIONS)
    // ------------------------------------------------------------------------
    console.log("\n[1] Validando lib/supabase/server.ts sem NEXT_PUBLIC_SUPABASE_ANON_KEY:");
    clearSupabaseEnv();
    process.env.SUPABASE_URL = "https://mock-project.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.mock_service_role_key_payload";

    assert(
      hasSupabaseClientConfig() === false,
      "1.1 hasSupabaseClientConfig() retorna false quando ANON_KEY está ausente"
    );
    assert(
      hasSupabaseAdminConfig() === true,
      "1.2 hasSupabaseAdminConfig() retorna true com SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY sem ANON_KEY"
    );
    assert(
      createAdminClient() !== null,
      "1.3 createAdminClient() retorna instância válida em ambiente headless (GitHub Actions)"
    );

    // Limpa env do Supabase para isolar os testes do Telegram (usa DEFAULT_SOCIAL_SETTINGS sem I/O)
    clearSupabaseEnv();

    // ------------------------------------------------------------------------
    // 2. TELEGRAM CREDENTIALS, FAIL-CLOSED RLS, ESCAPE & TRUNCAMENTO 1024
    // ------------------------------------------------------------------------
    console.log("\n[2] Validando Telegram (credenciais, fail-closed, escape HTML e limite 1024):");

    const capturedTelegramPayloads: Array<{ url: string; chatId: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      capturedTelegramPayloads.push({ url, chatId: body.chat_id });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 9901 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    // 2.1 Apenas TELEGRAM_CHANNEL_ID definido
    process.env.TELEGRAM_BOT_TOKEN = "12345678:mock_telegram_bot_token_123456789012345";
    delete process.env.TELEGRAM_CHAT_ID;
    process.env.TELEGRAM_CHANNEL_ID = "@canal_fallback_actions";

    const tgCredsChannel = resolveTelegramCredentials();
    assert(
      tgCredsChannel.isConfigured === true &&
        tgCredsChannel.chatId === "@canal_fallback_actions" &&
        tgCredsChannel.chatIdSource === "TELEGRAM_CHANNEL_ID",
      "2.1 resolveTelegramCredentials identifica TELEGRAM_CHANNEL_ID como origem no fallback"
    );

    const tgChannelOnly = await sendToTelegram(samplePayload, "<b>Teste</b>");
    assert(
      tgChannelOnly.success === true &&
        capturedTelegramPayloads[0]?.chatId === "@canal_fallback_actions",
      "2.2 sendToTelegram usa TELEGRAM_CHANNEL_ID quando TELEGRAM_CHAT_ID está ausente"
    );

    // 2.3 Precedência de TELEGRAM_CHAT_ID quando ambos existem
    process.env.TELEGRAM_CHAT_ID = "-100999888777";
    const tgCredsBoth = resolveTelegramCredentials();
    const tgBoth = await sendToTelegram(samplePayload, "<b>Teste 2</b>");
    assert(
      tgBoth.success === true &&
        capturedTelegramPayloads[1]?.chatId === "-100999888777" &&
        tgCredsBoth.chatIdSource === "TELEGRAM_CHAT_ID",
      "2.3 TELEGRAM_CHAT_ID tem precedência quando ambas variáveis existem"
    );

    // 2.4 Placeholder _example no token é rejeitado
    process.env.TELEGRAM_BOT_TOKEN = "123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ_example";
    const tgPlaceholder = resolveTelegramCredentials();
    assert(
      tgPlaceholder.isConfigured === false &&
        tgPlaceholder.botToken === null &&
        tgPlaceholder.missingFields.includes("TELEGRAM_BOT_TOKEN"),
      "2.4 resolveTelegramCredentials rejeita placeholder _example em TELEGRAM_BOT_TOKEN"
    );

    // 2.4b Placeholder/legado em TELEGRAM_CHAT_ID é rejeitado
    process.env.TELEGRAM_BOT_TOKEN = "12345678:mock_telegram_bot_token_123456789012345";
    process.env.TELEGRAM_CHAT_ID = "@aigameportal_noticias";
    delete process.env.TELEGRAM_CHANNEL_ID;
    const tgPlaceholderChat = resolveTelegramCredentials();
    assert(
      tgPlaceholderChat.isConfigured === false &&
        tgPlaceholderChat.chatId === null &&
        tgPlaceholderChat.missingFields.includes("TELEGRAM_CHAT_ID/TELEGRAM_CHANNEL_ID"),
      "2.4b resolveTelegramCredentials rejeita chat ID legado @aigameportal_noticias"
    );

    // 2.5 Ambos ausentes -> skipped: true
    process.env.TELEGRAM_BOT_TOKEN = "12345678:mock_telegram_bot_token_123456789012345";
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.TELEGRAM_CHANNEL_ID;
    const tgMissing = await sendToTelegram(samplePayload, "<b>Teste 3</b>");
    assert(
      tgMissing.success === false && tgMissing.skipped === true,
      "2.5 sendToTelegram retorna skipped: true quando CHAT_ID e CHANNEL_ID estão ausentes"
    );

    // 2.6 Fail-closed em getSocialSettingsAdmin quando há SUPABASE_URL sem SERVICE_ROLE_KEY
    process.env.SUPABASE_URL = "https://mock-project.supabase.co";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const failClosedSettings = await getSocialSettingsAdmin();
    assert(
      failClosedSettings.is_telegram_enabled === false &&
        failClosedSettings.is_twitter_enabled === false,
      "2.6 getSocialSettingsAdmin aplica fail-closed quando SUPABASE_URL existe sem SERVICE_ROLE_KEY"
    );
    clearSupabaseEnv();

    // 2.7 Escape HTML na URL/hashtags e limite de 1024 caracteres visíveis no Telegram
    const longUrl = "https://madebyaigames.work/noticias/teste?a=1&b=<tag>&c=valor";
    const longCopy = generateSocialCopy({
      ...samplePayload,
      title: "Título muito longo ".repeat(20),
      url: longUrl,
      tldr: ["Bullet muito extenso ".repeat(45), "Outro bullet extenso ".repeat(45)],
    });
    const truncatedDirect = truncateTelegramCaption(
      `<b>${"Texto longo ".repeat(110)}</b>`,
      1024
    );
    assert(
      getTelegramVisibleLength(longCopy.telegram) <= 1024 &&
        longCopy.telegram.includes("a=1&amp;b=&lt;tag&gt;&amp;c=valor") &&
        getTelegramVisibleLength(truncatedDirect) <= 1024 &&
        truncatedDirect.endsWith("</b>"),
      "2.7 Copy do Telegram escapa HTML em URLs e respeita <= 1024 chars visíveis sem quebrar tags"
    );

    // ------------------------------------------------------------------------
    // 3. RESOLUÇÃO DE WEBHOOKS DISCORD (OPÇÃO A: BANCO > ENV)
    // ------------------------------------------------------------------------
    console.log("\n[3] Validando resolveDiscordWebhookUrl (Opção A: Banco > ENV):");
    const dbUrl = "https://discord.com/api/webhooks/111111111111111111/db_override_token_xyz";
    const envUrl = "https://discord.com/api/webhooks/222222222222222222/env_fallback_token_abc";
    const exampleUrl = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_example_webhook_url";
    const maskedDbUrl = "https://discord.com/api/webhooks/111111111111111111/abcd...wxyz";

    assert(
      resolveDiscordWebhookUrl(dbUrl, envUrl) === dbUrl &&
        resolveDiscordWebhookWithSource(dbUrl, envUrl).source === "database",
      "3.1 DB override válido vence variável de ambiente quando ambos existem"
    );
    assert(
      resolveDiscordWebhookUrl(null, envUrl) === envUrl &&
        resolveDiscordWebhookUrl("   ", envUrl) === envUrl &&
        resolveDiscordWebhookWithSource(null, envUrl).source === "env",
      "3.2 Fallback para ENV quando campo do banco é null ou vazio"
    );
    assert(
      resolveDiscordWebhookUrl(dbUrl, undefined) === dbUrl,
      "3.3 Banco funciona isoladamente quando ENV não está definida"
    );
    assert(
      resolveDiscordWebhookUrl(exampleUrl, envUrl) === envUrl &&
        resolveDiscordWebhookUrl(exampleUrl, exampleUrl) === null &&
        resolveDiscordWebhookUrl(maskedDbUrl, envUrl) === envUrl,
      "3.4 Placeholders e URLs mascaradas/corrompidas no banco caem com segurança no ENV válido"
    );

    // ------------------------------------------------------------------------
    // 4. VALIDAÇÃO, MASCARAMENTO E PROTEÇÃO DE PLACEHOLDER NO NOTIFIER
    // ------------------------------------------------------------------------
    console.log("\n[4] Validando isValidDiscordWebhookUrl, maskDiscordWebhookUrl e discord-notifier:");
    assert(
      isValidDiscordWebhookUrl(dbUrl) === true &&
        isValidDiscordWebhookUrl("https://discordapp.com/api/webhooks/987654321/valid_Token-123") === true &&
        isValidDiscordWebhookUrl("https://ptb.discord.com/api/webhooks/987654321/valid_Token-123") === true &&
        isValidDiscordWebhookUrl("https://canary.discord.com/api/webhooks/987654321/valid_Token-123?thread_id=42") === true,
      "4.1 Aceita URLs oficiais discord.com, discordapp.com, ptb. e canary. (com ou sem query thread_id)"
    );
    assert(
      isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123/abcd...wxyz") === false &&
        isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123/***") === false &&
        isValidDiscordWebhookUrl(exampleUrl) === false &&
        isValidDiscordWebhookUrl("http://discord.com/api/webhooks/123/token") === false &&
        isValidDiscordWebhookUrl("https://evil.example.com/api/webhooks/123/token") === false,
      "4.2 Rejeita URLs mascaradas, placeholders, sem HTTPS ou de outros domínios"
    );

    const maskedWithThread = maskDiscordWebhookUrl(
      "https://ptb.discord.com/api/webhooks/987654321/superSecretWebhookTokenXYZ?thread_id=555"
    );
    assert(
      maskedWithThread === "https://ptb.discord.com/api/webhooks/987654321/supe...nXYZ?thread_id=555",
      "4.3 maskDiscordWebhookUrl preserva host e ?thread_id=... mascarando apenas o token"
    );

    let discordFetchCount = 0;
    globalThis.fetch = (async () => {
      discordFetchCount++;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    process.env.DISCORD_WEBHOOK_NEWS = exampleUrl;
    process.env.DISCORD_WEBHOOK_FREE_GAMES = exampleUrl;

    const skippedNewsPlaceholder = await sendDiscordNewsAlert(samplePayload);
    const skippedDealPlaceholder = await sendDiscordFreeGameAlert({
      id: 1,
      title: "Jogo Teste",
      open_giveaway_url: "https://gamerpower.com/test",
    });
    assert(
      skippedNewsPlaceholder.skipped === true &&
        skippedDealPlaceholder.skipped === true &&
        discordFetchCount === 0,
      "4.4 sendDiscordNewsAlert e sendDiscordFreeGameAlert retornam skipped: true sem chamar fetch para placeholder example_webhook_url"
    );

    // ------------------------------------------------------------------------
    // 5. TELEMETRIA DE BREAKING NEWS & DEALS (DISCORD)
    // ------------------------------------------------------------------------
    console.log("\n[5] Validando recordDiscordNewsDispatchTelemetry & recordDiscordDealsDispatchTelemetry:");
    const upsertCalls: Array<{ table: string; payload: Record<string, any> }> = [];
    const mockSupabase = {
      from: (table: string) => ({
        upsert: async (payload: Record<string, any>) => {
          upsertCalls.push({ table, payload });
          return { data: payload, error: null };
        },
      }),
    } as any;

    const longLog = "A".repeat(1200);
    await recordDiscordNewsDispatchTelemetry("success", longLog, mockSupabase);
    await recordDiscordDealsDispatchTelemetry("failed", longLog, mockSupabase);

    assert(
      upsertCalls.length === 2 &&
        upsertCalls[0].table === "discord_settings" &&
        upsertCalls[0].payload.id === "default" &&
        upsertCalls[0].payload.last_news_dispatch_status === "success" &&
        typeof upsertCalls[0].payload.last_news_dispatched_at === "string" &&
        upsertCalls[0].payload.last_news_dispatch_log.length === 1000 &&
        upsertCalls[1].payload.last_deals_dispatch_status === "failed" &&
        typeof upsertCalls[1].payload.last_deals_dispatched_at === "string" &&
        upsertCalls[1].payload.last_deals_dispatch_log.length === 1000,
      "5.1 Persiste id='default', timestamps, status e logs truncados em 1000 chars para News e Deals"
    );

    const mockSupabaseError = {
      from: () => ({
        upsert: async () => ({ data: null, error: { message: "RLS denied mock" } }),
      }),
    } as any;
    let errorTelemetryThrew = false;
    try {
      await recordDiscordDealsDispatchTelemetry("failed", "Erro simulado", mockSupabaseError);
    } catch {
      errorTelemetryThrew = true;
    }
    assert(
      errorTelemetryThrew === false,
      "5.2 Telemetria trata erro SQL/RLS do upsert graciosamente sem lançar exceção"
    );

    // ------------------------------------------------------------------------
    // 6. VERIFICAÇÃO ESTÁTICA DOS WORKFLOWS GITHUB ACTIONS
    // ------------------------------------------------------------------------
    console.log("\n[6] Validando workflows .github/workflows/cron-sync-news.yml e cron-discord-deals.yml:");
    const syncWorkflowYaml = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/cron-sync-news.yml"),
      "utf-8"
    );
    const dealsWorkflowYaml = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/cron-discord-deals.yml"),
      "utf-8"
    );

    assert(
      syncWorkflowYaml.includes("environment: Production") &&
        syncWorkflowYaml.includes("TELEGRAM_CHAT_ID:") &&
        syncWorkflowYaml.includes("TELEGRAM_CHANNEL_ID:") &&
        syncWorkflowYaml.includes("vars.TELEGRAM_") &&
        syncWorkflowYaml.includes("DISCORD_WEBHOOK_NEWS:"),
      "6.1 cron-sync-news.yml declara environment: Production, vars.TELEGRAM_*, TELEGRAM_CHAT_ID, TELEGRAM_CHANNEL_ID e DISCORD_WEBHOOK_NEWS"
    );
    assert(
      dealsWorkflowYaml.includes("environment: Production") &&
        dealsWorkflowYaml.includes("vars.SUPABASE_URL") &&
        dealsWorkflowYaml.includes("vars.NEXT_PUBLIC_SITE_URL") &&
        dealsWorkflowYaml.includes("DISCORD_WEBHOOK_FREE_GAMES:"),
      "6.2 cron-discord-deals.yml declara environment: Production, fallbacks vars.* e DISCORD_WEBHOOK_FREE_GAMES"
    );
    assert(
      !/^\s*push\s*:/m.test(syncWorkflowYaml) &&
        !/^\s*push\s*:/m.test(dealsWorkflowYaml) &&
        /^permissions\s*:\s*\r?\n\s+contents\s*:\s*read\b/m.test(syncWorkflowYaml) &&
        /^permissions\s*:\s*\r?\n\s+contents\s*:\s*read\b/m.test(dealsWorkflowYaml),
      "6.3 cron-sync-news.yml e cron-discord-deals.yml removem gatilho push: e aplicam permissions: contents: read"
    );
    assert(
      /dry_run:\s*\r?\n[\s\S]*?default:\s*false\b/.test(dealsWorkflowYaml) &&
        dealsWorkflowYaml.includes("INPUT_DRY_RUN: ${{ github.event.inputs.dry_run }}") &&
        dealsWorkflowYaml.includes('if [ "$INPUT_DRY_RUN" = "true" ]; then'),
      "6.4 cron-discord-deals.yml suporta workflow_dispatch.inputs.dry_run (default false) via env INPUT_DRY_RUN sem interpolação em run:"
    );

    // ------------------------------------------------------------------------
    // 7. ALLOWLIST GAMERPOWER (ITEM 4 ADJACENTE)
    // ------------------------------------------------------------------------
    console.log("\n[7] Validando allowlist de imagens da GamerPower no Discord:");
    const gamerPowerImg = "https://www.gamerpower.com/offers/1b/675f8d0e1a2b3.jpg";
    assert(
      isAllowedImageHost(gamerPowerImg) === true && isValidImageUrl(gamerPowerImg) === true,
      "7.1 isAllowedImageHost e isValidImageUrl autorizam capas de www.gamerpower.com"
    );

    let capturedDiscordPayload: any = null;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedDiscordPayload = init?.body ? JSON.parse(String(init.body)) : null;
      return new Response(JSON.stringify({ id: "msg_gp_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const dealWithImgResult = await sendDiscordFreeGameAlert(
      {
        id: 777,
        title: "Free Game GamerPower",
        worth: "$19.99",
        platforms: "PC, Steam",
        open_giveaway_url: "https://www.gamerpower.com/open/test-game",
        image: gamerPowerImg,
      },
      envUrl
    );
    assert(
      dealWithImgResult.success === true &&
        capturedDiscordPayload?.embeds?.[0]?.image?.url === gamerPowerImg,
      "7.2 sendDiscordFreeGameAlert inclui embeds[0].image.url para capas da GamerPower"
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  }

  console.log("\n====================================================================");
  console.log(`📊 RESULTADO: ${passed} PASSOU | ${failed} FALHOU`);
  console.log("====================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("💥 Erro inesperado nos testes:", err);
  process.exit(1);
});
