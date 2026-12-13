/**
 * ==============================================================================
 * PROJETO: Made By AI Games (Fase 4 - Bot de Alertas de Jogos Grátis para o Discord)
 * SCRIPT: scripts/discord-bot.ts
 * ==============================================================================
 *
 * Execução autônoma (Serverless/Cron/CLI):
 * - Consulta a API pública da GamerPower para identificar novas ofertas de jogos 100% gratuitos.
 * - Compara com a tabela Supabase `free_games_history` (com fallback local para desenvolvimento).
 * - Envia Rich Embeds profissionais para o webhook do Discord com capa HD, plataformas,
 *   preço original riscado, data limite e botões interativos de resgate.
 *
 * USO:
 *  npx tsx scripts/discord-bot.ts
 *  npx tsx scripts/discord-bot.ts --dry-run
 *  npx tsx scripts/discord-bot.ts --limit=3
 *  npx tsx scripts/discord-bot.ts --force
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { Database } from "../types/database";
import {
  sendDiscordFreeGameAlert,
  FreeGameDeal,
  sanitizeDealTitle,
  formatDealPrice,
  formatExpiryDate,
} from "../lib/services/discord-notifier";
import { logAITask, logAISuccess, logAIFailure, logSocialDispatch } from "../lib/services/logger";
import {
  resolveDiscordWebhookWithSource,
  recordDiscordDealsDispatchTelemetry,
} from "../lib/data/discord-admin";

// ==============================================================================
// CONFIGURAÇÕES & VARIÁVEIS DE AMBIENTE
// ==============================================================================

const GAMERPOWER_API_URL = "https://www.gamerpower.com/api/giveaways?type=game";
const ENV_DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_FREE_GAMES || "";
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const LOCAL_HISTORY_PATH = path.resolve(process.cwd(), "scratch", "free_games_history.json");

// Parse de argumentos CLI
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run") || process.env.DRY_RUN === "true";
const isForce = args.includes("--force");
const limitArg = args.find((arg) => arg.startsWith("--limit="))?.split("=")[1];
const maxDealsPerRun = limitArg ? parseInt(limitArg, 10) : 5;

// Inicialização segura do cliente Supabase
const isSupabaseLive = Boolean(
  SUPABASE_URL &&
    SUPABASE_KEY &&
    !SUPABASE_URL.includes("your-project") &&
    SUPABASE_URL.startsWith("http")
);

const supabase: SupabaseClient<Database> | null = isSupabaseLive
  ? createClient<Database>(SUPABASE_URL, SUPABASE_KEY)
  : null;

// ==============================================================================
// GERENCIADOR DE HISTÓRICO DUAL (SUPABASE + FALLBACK LOCAL)
// ==============================================================================

/**
 * Carrega a lista local de IDs em caso de fallback
 */
function loadLocalHistory(): Set<string> {
  try {
    if (fs.existsSync(LOCAL_HISTORY_PATH)) {
      const raw = fs.readFileSync(LOCAL_HISTORY_PATH, "utf-8");
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        return new Set(list.map(String));
      }
    }
  } catch (err: any) {
    console.warn(`  ⚠️ [LocalHistory] Erro ao ler histórico local: ${err?.message || err}`);
  }
  return new Set();
}

/**
 * Salva no arquivo local de histórico
 */
function saveLocalHistory(dealId: string): void {
  try {
    const dir = path.dirname(LOCAL_HISTORY_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const current = Array.from(loadLocalHistory());
    if (!current.includes(dealId)) {
      current.push(dealId);
      fs.writeFileSync(LOCAL_HISTORY_PATH, JSON.stringify(current, null, 2), "utf-8");
    }
  } catch (err: any) {
    console.warn(`  ⚠️ [LocalHistory] Erro ao salvar histórico local: ${err?.message || err}`);
  }
}

/**
 * Verifica se uma oferta já foi disparada anteriormente
 */
async function hasDealBeenPosted(dealId: string): Promise<boolean> {
  if (isForce) return false;

  // 1. Tenta consulta via Supabase
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("free_games_history")
        .select("id")
        .eq("deal_id", dealId)
        .maybeSingle();

      if (!error && data) {
        return true;
      }
    } catch (dbErr: any) {
      console.warn(`  ⚠️ [Supabase] Erro ao consultar free_games_history: ${dbErr?.message || dbErr}. Usando fallback local.`);
    }
  }

  // 2. Fallback para histórico local
  const localSet = loadLocalHistory();
  return localSet.has(dealId);
}

/**
 * Registra a oferta no histórico como postada
 */
async function markDealAsPosted(deal: FreeGameDeal): Promise<void> {
  const dealIdStr = String(deal.id);

  // Sempre grava no arquivo local para garantir redundância
  saveLocalHistory(dealIdStr);

  // Grava no banco de dados Supabase caso disponível
  if (supabase) {
    try {
      let expiresAt: string | null = null;
      if (deal.end_date && deal.end_date !== "N/A") {
        const parsed = new Date(deal.end_date.replace(" ", "T"));
        if (!isNaN(parsed.getTime())) {
          expiresAt = parsed.toISOString();
        }
      }

      const { error } = await (supabase.from("free_games_history") as any).insert({
        deal_id: dealIdStr,
        title: sanitizeDealTitle(deal.title),
        platform: deal.platforms || null,
        worth: deal.worth || null,
        giveaway_url: deal.open_giveaway_url,
        image_url: deal.image || deal.thumbnail || null,
        expires_at: expiresAt,
        posted_at: new Date().toISOString(),
      });

      if (error) {
        console.warn(`  ⚠️ [Supabase] Falha ao registrar oferta no banco: ${error.message}`);
      }
    } catch (insertErr: any) {
      console.warn(`  ⚠️ [Supabase] Exceção ao gravar no banco: ${insertErr?.message || insertErr}`);
    }
  }
}

/**
 * Verifica se os envios de jogos grátis estão autorizados no painel administrativo (/admin/discord)
 * e resolve o webhook ativo seguindo a precedência Opção A (Banco > ENV).
 */
async function checkDealsEnabled(): Promise<{
  isEnabled: boolean;
  reason: string | null;
  webhookUrl: string | null;
  webhookSource: "database" | "env" | "none";
}> {
  const envFallback = resolveDiscordWebhookWithSource(null, ENV_DISCORD_WEBHOOK_URL);

  if (!supabase) {
    return {
      isEnabled: false,
      reason: "Supabase não conectado (padrão de segurança: desabilitado).",
      webhookUrl: envFallback.url,
      webhookSource: envFallback.source,
    };
  }

  try {
    const { data, error } = await supabase
      .from("discord_settings")
      .select("is_deals_enabled, deals_disabled_reason, deals_webhook_url")
      .eq("id", "default")
      .maybeSingle();

    if (error || !data) {
      return {
        isEnabled: false,
        reason: "Configuração discord_settings não encontrada (padrão de segurança: desabilitado).",
        webhookUrl: envFallback.url,
        webhookSource: envFallback.source,
      };
    }

    const row = data as any;
    const activeResolution = resolveDiscordWebhookWithSource(
      row.deals_webhook_url,
      ENV_DISCORD_WEBHOOK_URL
    );

    return {
      isEnabled: row.is_deals_enabled === true,
      reason: row.deals_disabled_reason || "Envios de jogos grátis desabilitados no painel /admin/discord",
      webhookUrl: activeResolution.url,
      webhookSource: activeResolution.source,
    };
  } catch (err: any) {
    return {
      isEnabled: false,
      reason: err?.message || "Erro ao consultar configurações do Discord.",
      webhookUrl: envFallback.url,
      webhookSource: envFallback.source,
    };
  }
}

// ==============================================================================
// CONSUMO DA API DE JOGOS GRÁTIS
// ==============================================================================

/**
 * Busca a lista de ofertas ativas da GamerPower
 */
async function fetchGiveaways(): Promise<FreeGameDeal[]> {
  console.log(`🌐 [GamerPower] Consultando API de gratuidades: ${GAMERPOWER_API_URL}`);

  try {
    const res = await fetch(GAMERPOWER_API_URL, {
      headers: {
        "User-Agent": "MadeByAIGames-DiscordBot/1.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      await logAITask({
        service: "social_discord",
        action: "fetch_giveaways",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "GAMERPOWER_API_ERROR",
        message: `Falha na API GamerPower (HTTP ${res.status}): ${errText.slice(0, 200)}`,
        error: `HTTP ${res.status}: ${errText}`,
        metadata: { endpoint: GAMERPOWER_API_URL, http_status: res.status },
        is_retryable: true,
      });
      throw new Error(`Falha na API GamerPower (HTTP ${res.status}): ${errText}`);
    }

    const data = await res.json();
    if (!Array.isArray(data)) {
      await logAITask({
        service: "social_discord",
        action: "fetch_giveaways",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "GAMERPOWER_API_ERROR",
        message: "Formato inesperado de resposta da API GamerPower (não é um array)",
        error: "Resposta não é um array",
        metadata: { endpoint: GAMERPOWER_API_URL },
      });
      throw new Error("Formato inesperado de resposta da API GamerPower (não é um array)");
    }

    return data as FreeGameDeal[];
  } catch (err: any) {
    if (!err?.message?.includes("Falha na API GamerPower")) {
      await logAITask({
        service: "social_discord",
        action: "fetch_giveaways",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "GAMERPOWER_API_ERROR",
        message: `Erro ao consultar API GamerPower: ${err?.message || err}`,
        error: err,
        metadata: { endpoint: GAMERPOWER_API_URL },
        is_retryable: true,
      });
    }
    throw err;
  }
}

// ==============================================================================
// ORQUESTRADOR PRINCIPAL DO BOT
// ==============================================================================

async function runDiscordDealsBot() {
  const startTime = Date.now();

  console.log("====================================================================");
  console.log("🤖 [Made By AI Games] Bot de Alertas de Jogos Grátis para Discord");
  console.log("====================================================================");
  console.log(`⏱️ Início da execução: ${new Date().toISOString()}`);
  console.log(`🧪 Modo Dry-Run: ${isDryRun ? "ATIVADO (Sem envios reais)" : "DESATIVADO"}`);
  console.log(`🎯 Limite por ciclo: ${maxDealsPerRun} ofertas`);
  // 0. Verifica se o envio está autorizado no painel administrativo (/admin/discord)
  const { isEnabled, reason, webhookUrl: activeWebhookUrl, webhookSource } = await checkDealsEnabled();
  const webhookLabel =
    webhookSource === "database"
      ? "CONFIGURADO (Override Supabase DB)"
      : webhookSource === "env"
      ? "CONFIGURADO (Variável de Ambiente)"
      : "AUSENTE (dry-run recomendado)";

  console.log(`💾 Persistência Supabase: ${supabase ? "CONECTADO" : "FALLBACK LOCAL"}`);
  console.log(`📢 Webhook Alvo: ${webhookLabel}`);
  console.log("--------------------------------------------------------------------\n");

  console.log("🔒 [0/2] Verificando autorização de envio no painel administrativo...");

  if (!isEnabled) {
    if (isDryRun || isForce) {
      console.log("⚠️ [AVISO] O envio de alertas está DESABILITADO no painel administrativo.");
      console.log(`📌 Motivo registrado: "${reason}"`);
      console.log(`🧪 Flag --${isDryRun ? "dry-run" : "force"} ativa: Continuando execução apenas para simulação.`);
    } else {
      console.log("🛑 [BLOQUEIO DE SEGURANÇA] O envio de alertas para o Discord está DESABILITADO.");
      console.log(`📌 Motivo da pausa: "${reason}"`);
      console.log("💡 Para reativar, acesse o painel administrativo: /admin/discord");
      await recordDiscordDealsDispatchTelemetry(
        "skipped",
        `Envio pausado via painel admin. Motivo: ${reason}`,
        supabase
      );
      return;
    }
  }

  let deals: FreeGameDeal[] = [];

  try {
    deals = await fetchGiveaways();
    console.log(`📦 [GamerPower] Total de ofertas encontradas na API: ${deals.length}`);
  } catch (err: any) {
    console.error(`❌ [GamerPower] Erro fatal ao buscar ofertas: ${err?.message || err}`);
    if (!isDryRun) {
      await recordDiscordDealsDispatchTelemetry(
        "failed",
        `Falha ao consultar API GamerPower: ${err?.message || err}`,
        supabase
      );
    }
    process.exit(1);
  }

  // Filtragem inicial: apenas tipo "Game" e ativas (se a chave status existir)
  const candidateDeals = deals.filter((d) => {
    const isGame = !d.type || d.type.toLowerCase() === "game";
    const isActive = !d.status || d.status.toLowerCase() === "active";
    return isGame && isActive;
  });

  console.log(`🎮 [Filtro] Ofertas válidas de jogos completos: ${candidateDeals.length}`);

  let totalPosted = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let missingWebhookSkipped = false;

  for (const deal of candidateDeals) {
    if (totalPosted >= maxDealsPerRun) {
      console.log(`\n🛑 Limite de ${maxDealsPerRun} novos alertas atingido para esta execução. Encerrando ciclo.`);
      break;
    }

    const dealIdStr = String(deal.id);
    const cleanTitle = sanitizeDealTitle(deal.title);

    // 1. Checagem de duplicação
    const alreadyPosted = await hasDealBeenPosted(dealIdStr);
    if (alreadyPosted) {
      totalSkipped++;
      continue;
    }

    console.log(`\n✨ Nova oportunidade detectada: [ID ${dealIdStr}] "${cleanTitle}"`);
    console.log(`   Plataforma: ${deal.platforms || "PC"}`);
    console.log(`   Preço Original: ${formatDealPrice(deal.worth)}`);
    console.log(`   Validade: ${formatExpiryDate(deal.end_date)}`);
    console.log(`   URL: ${deal.open_giveaway_url}`);

    // 2. Modo Dry-run: Apenas exibe o preview sem disparar
    if (isDryRun) {
      console.log(`   🧪 [DRY-RUN] Embed simulado com sucesso. Nenhuma mensagem enviada ao Discord.`);
      totalPosted++;
      continue;
    }

    // 3. Envio real para o Webhook do Discord
    if (!activeWebhookUrl) {
      const skipMsg =
        "Webhook de jogos grátis não configurado (nem em discord_settings.deals_webhook_url nem em DISCORD_WEBHOOK_FREE_GAMES). Ciclo de envios ignorado.";
      console.warn(`   ⚠️ ${skipMsg}`);
      await logSocialDispatch(
        "discord",
        "skipped",
        skipMsg,
        { missing_credentials: true, candidate_deals: candidateDeals.length },
        undefined,
        { action: "free_game_alert" }
      );
      await recordDiscordDealsDispatchTelemetry("skipped", skipMsg, supabase);
      missingWebhookSkipped = true;
      break;
    }

    try {
      const sendResult = await sendDiscordFreeGameAlert(deal, activeWebhookUrl);

      if (sendResult.success) {
        await markDealAsPosted(deal);
        totalPosted++;

        // Delay de segurança de 1.5s entre disparos para respeitar o rate-limit do Discord
        await new Promise((resolve) => setTimeout(resolve, 1500));
      } else {
        console.error(`   ❌ Erro ao enviar para Discord: ${sendResult.error}`);
        totalErrors++;
      }
    } catch (postErr: any) {
      console.error(`   ❌ Exceção ao processar deal ${dealIdStr}: ${postErr?.message || postErr}`);
      totalErrors++;
    }
  }

  // ==============================================================================
  // RELATÓRIO FINAL
  // ==============================================================================
  const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log("\n====================================================================");
  console.log("📊 [Made By AI Games] Relatório de Execução do Discord Bot");
  console.log("====================================================================");
  console.log(`⏱️ Tempo total de execução: ${durationSec}s`);
  console.log(`📢 Novos alertas enviados: ${totalPosted}`);
  console.log(`⏭️ Ofertas já notificadas (puladas): ${totalSkipped}`);
  console.log(`⚠️ Erros encontrados: ${totalErrors}`);
  console.log("====================================================================\n");

  if (!isDryRun && !missingWebhookSkipped) {
    if (totalErrors > 0 && totalPosted === 0) {
      await recordDiscordDealsDispatchTelemetry(
        "failed",
        `Execução falhou com ${totalErrors} erros. Nenhuma oferta enviada.`,
        supabase
      );
      await logAIFailure("social_discord", "deals_dispatch_cycle", `Ciclo de jogos grátis falhou com ${totalErrors} erros. Nenhuma oferta enviada.`, {
        failureReasonCode: "DISCORD_WEBHOOK_ERROR",
        metadata: { totalErrors, totalSkipped, durationSec },
      });
    } else {
      const summaryLog =
        totalErrors > 0
          ? `Executado com sucesso parcial. ${totalPosted} nova(s) oferta(s) enviada(s) ao Discord, ${totalSkipped} já existente(s) pulada(s), ${totalErrors} erro(s).`
          : `Executado com sucesso. ${totalPosted} novas ofertas enviadas ao Discord, ${totalSkipped} já existentes puladas.`;

      await recordDiscordDealsDispatchTelemetry("success", summaryLog, supabase);
      await logAISuccess("social_discord", "deals_dispatch_cycle", `Ciclo de jogos grátis concluído: ${totalPosted} novos alertas enviados, ${totalSkipped} pulados, ${totalErrors} erro(s).`, {
        totalPosted,
        totalSkipped,
        totalErrors,
        durationSec,
      });
    }
  }

  if (totalErrors > 0 && totalPosted === 0 && !isDryRun) {
    process.exit(1);
  }
}

// Execução
runDiscordDealsBot().catch((fatalErr) => {
  console.error("💥 Erro não tratado no Discord Bot:", fatalErr);
  process.exit(1);
});
