import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { createAdminClient } from "../lib/supabase/server";
import {
  isLogEligibleForAutoRetry,
  reprocessFailedLogTask,
} from "../lib/services/dlq-reprocessor";
import type { AISystemLog } from "../types/database";

function parseNumericArg(prefix: string, fallback: number): number {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  if (!arg) return fallback;
  const val = Number(arg.slice(prefix.length));
  return Number.isFinite(val) && val > 0 ? Math.floor(val) : fallback;
}

function parseStringArg(prefix: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length).trim() || null : null;
}

async function runDlqReprocessor() {
  const dryRun = process.argv.includes("--dry-run");
  const limit = parseNumericArg("--limit=", 20);
  const hours = parseNumericArg("--hours=", 72);
  const serviceFilter = parseStringArg("--service=");

  console.log("====================================================================");
  console.log("🔁 [Made By AI Games] Reprocessamento de Tarefas Falhas (DLQ)");
  console.log("====================================================================");
  console.log(
    `⚙️ Modo: ${dryRun ? "DRY-RUN (Simulação)" : "EXECUÇÃO REAL"} | Limite: ${limit} | Janela: ${hours}h${
      serviceFilter ? ` | Serviço: ${serviceFilter}` : ""
    }`
  );

  const supabase = createAdminClient();
  if (!supabase) {
    console.error(
      "❌ [DLQ] SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausentes. Não é possível consultar ai_system_logs."
    );
    process.exit(1);
  }

  const cutoffIso = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

  let query = supabase
    .from("ai_system_logs")
    .select("*")
    .eq("task_completed", false)
    .eq("is_retryable", true)
    .is("resolved_at", null)
    .gte("created_at", cutoffIso)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (serviceFilter) {
    query = query.eq("service", serviceFilter);
  }

  const { data: logs, error } = await query;
  if (error) {
    console.error(`❌ [DLQ] Falha ao consultar ai_system_logs: ${error.message}`);
    process.exit(1);
  }

  const candidates = (logs || []) as AISystemLog[];
  const eligible = candidates.filter((log) => isLogEligibleForAutoRetry(log));

  console.log(
    `📋 Logs pendentes encontrados: ${candidates.length} | Elegíveis para retry automático: ${eligible.length}`
  );

  let succeeded = 0;
  let skipped = 0;
  let failed = 0;

  for (const log of eligible) {
    const result = await reprocessFailedLogTask(log, {
      dryRun,
      actor: "dlq_cli",
      supabase,
    });

    if (result.success) {
      succeeded++;
      console.log(`  ✅ ${result.message}`);
    } else if (result.skipped || result.unsupported) {
      skipped++;
      console.warn(`  ⏭️ ${result.message}`);
    } else {
      failed++;
      console.error(`  ❌ ${result.message}`);
    }
  }

  console.log("--------------------------------------------------------------------");
  console.log(
    `📊 Resumo DLQ: Elegíveis=${eligible.length} | Sucessos=${succeeded} | Pulados=${skipped} | Falhas=${failed}`
  );
  console.log("====================================================================");
}

if (require.main === module || process.argv[1]?.endsWith("reprocess-failed-tasks.ts")) {
  runDlqReprocessor().catch((err) => {
    console.error("💥 Erro fatal no script DLQ:", err);
    process.exit(1);
  });
}
