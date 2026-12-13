/**
 * Testes isolados de alinhamento de variáveis de ambiente, precedência de webhooks (Opção A),
 * validação de URL, telemetria de Breaking News e configuração headless do Supabase Admin.
 *
 * IMPORTANTE: Não carrega `.env.local` e mocka `fetch` / cliente Supabase em memória
 * para não disparar mensagens reais para Telegram, Discord ou banco de produção.
 */

import fs from "fs";
import path from "path";
import { sendToTelegram, SocialArticlePayload } from "../lib/services/social-publisher";
import {
  isValidDiscordWebhookUrl,
  resolveDiscordWebhookUrl,
  recordDiscordNewsDispatchTelemetry,
} from "../lib/data/discord-admin";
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
  url: "https://aigameportal.com/noticias/teste-alinhamento-telegram-discord",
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
    // 2. TELEGRAM CHAT_ID vs CHANNEL_ID FALLBACK
    // ------------------------------------------------------------------------
    console.log("\n[2] Validando sendToTelegram (TELEGRAM_CHAT_ID || TELEGRAM_CHANNEL_ID):");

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

    const tgChannelOnly = await sendToTelegram(samplePayload, "<b>Teste</b>");
    assert(
      tgChannelOnly.success === true &&
        capturedTelegramPayloads[0]?.chatId === "@canal_fallback_actions",
      "2.1 sendToTelegram usa TELEGRAM_CHANNEL_ID quando TELEGRAM_CHAT_ID está ausente"
    );

    // 2.2 Precedência de TELEGRAM_CHAT_ID quando ambos existem
    process.env.TELEGRAM_CHAT_ID = "-100999888777";
    const tgBoth = await sendToTelegram(samplePayload, "<b>Teste 2</b>");
    assert(
      tgBoth.success === true &&
        capturedTelegramPayloads[1]?.chatId === "-100999888777",
      "2.2 TELEGRAM_CHAT_ID tem precedência quando ambas variáveis existem"
    );

    // 2.3 Ambos ausentes -> skipped: true
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.TELEGRAM_CHANNEL_ID;
    const tgMissing = await sendToTelegram(samplePayload, "<b>Teste 3</b>");
    assert(
      tgMissing.success === false && tgMissing.skipped === true,
      "2.3 sendToTelegram retorna skipped: true quando CHAT_ID e CHANNEL_ID estão ausentes"
    );

    // ------------------------------------------------------------------------
    // 3. RESOLUÇÃO DE WEBHOOKS DISCORD (OPÇÃO A: BANCO > ENV)
    // ------------------------------------------------------------------------
    console.log("\n[3] Validando resolveDiscordWebhookUrl (Opção A: Banco > ENV):");
    const dbUrl = "https://discord.com/api/webhooks/111111111111111111/db_override_token_xyz";
    const envUrl = "https://discord.com/api/webhooks/222222222222222222/env_fallback_token_abc";
    const exampleUrl = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_example_webhook_url";

    assert(
      resolveDiscordWebhookUrl(dbUrl, envUrl) === dbUrl,
      "3.1 DB override vence variável de ambiente quando ambos existem"
    );
    assert(
      resolveDiscordWebhookUrl(null, envUrl) === envUrl &&
        resolveDiscordWebhookUrl("   ", envUrl) === envUrl,
      "3.2 Fallback para ENV quando campo do banco é null ou vazio"
    );
    assert(
      resolveDiscordWebhookUrl(dbUrl, undefined) === dbUrl,
      "3.3 Banco funciona isoladamente quando ENV não está definida"
    );
    assert(
      resolveDiscordWebhookUrl(exampleUrl, envUrl) === envUrl &&
        resolveDiscordWebhookUrl(exampleUrl, exampleUrl) === null,
      "3.4 Placeholders example_webhook_url são ignorados com segurança"
    );

    // ------------------------------------------------------------------------
    // 4. VALIDAÇÃO DE WEBHOOK DISCORD (isValidDiscordWebhookUrl)
    // ------------------------------------------------------------------------
    console.log("\n[4] Validando isValidDiscordWebhookUrl:");
    assert(
      isValidDiscordWebhookUrl(dbUrl) === true &&
        isValidDiscordWebhookUrl("https://discordapp.com/api/webhooks/987654321/valid_Token-123") === true,
      "4.1 Aceita URLs oficiais discord.com e discordapp.com"
    );
    assert(
      isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123/abcd...wxyz") === false &&
        isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123/***") === false &&
        isValidDiscordWebhookUrl(exampleUrl) === false &&
        isValidDiscordWebhookUrl("http://discord.com/api/webhooks/123/token") === false &&
        isValidDiscordWebhookUrl("https://evil.example.com/api/webhooks/123/token") === false,
      "4.2 Rejeita URLs mascaradas, placeholders, sem HTTPS ou de outros domínios"
    );

    // ------------------------------------------------------------------------
    // 5. TELEMETRIA DE BREAKING NEWS (recordDiscordNewsDispatchTelemetry)
    // ------------------------------------------------------------------------
    console.log("\n[5] Validando recordDiscordNewsDispatchTelemetry:");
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

    assert(
      upsertCalls.length === 1 &&
        upsertCalls[0].table === "discord_settings" &&
        upsertCalls[0].payload.id === "default" &&
        upsertCalls[0].payload.last_news_dispatch_status === "success" &&
        typeof upsertCalls[0].payload.last_news_dispatched_at === "string" &&
        upsertCalls[0].payload.last_news_dispatch_log.length === 1000,
      "5.1 Persiste id='default', timestamp, status e log truncado em 1000 caracteres na tabela discord_settings"
    );

    // ------------------------------------------------------------------------
    // 6. VERIFICAÇÃO ESTÁTICA DO WORKFLOW GITHUB ACTIONS
    // ------------------------------------------------------------------------
    console.log("\n[6] Validando .github/workflows/cron-sync-news.yml:");
    const workflowPath = path.resolve(process.cwd(), ".github/workflows/cron-sync-news.yml");
    const workflowYaml = fs.readFileSync(workflowPath, "utf-8");

    assert(
      workflowYaml.includes("TELEGRAM_CHAT_ID:") &&
        workflowYaml.includes("TELEGRAM_CHANNEL_ID:") &&
        workflowYaml.includes("DISCORD_WEBHOOK_NEWS:"),
      "6.1 cron-sync-news.yml declara TELEGRAM_CHAT_ID, TELEGRAM_CHANNEL_ID e DISCORD_WEBHOOK_NEWS no env:"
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
