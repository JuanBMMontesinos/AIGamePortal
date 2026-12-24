import { spawnSync } from "child_process";
import path from "path";
import { SENSITIVE_OR_LIVE_ENV_KEYS } from "./lib/test-env-guard";

const ISOLATED_SUITES = [
  "scripts/test-affiliate-curation.ts",
  "scripts/test-affiliate-tracking.ts",
  "scripts/test-dispatch-alignment.ts",
  "scripts/test-distributed-cache.ts",
  "scripts/test-gemini-pool.ts",
  "scripts/test-logger.ts",
  "scripts/test-markdown-renderer.ts",
  "scripts/test-metrics-and-pulse.ts",
  "scripts/test-newsletter-audit.ts",
  "scripts/test-phase2-logging.ts",
  "scripts/test-phase3-security.ts",
  "scripts/test-phase4-security.ts",
  "scripts/test-phase5.ts",
  "scripts/test-phase6.ts",
  "scripts/test-phase7.ts",
  "scripts/test-social-publisher.ts",
] as const;

function buildSanitizedEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of SENSITIVE_OR_LIVE_ENV_KEYS) {
    delete env[key];
  }
  delete env.ALLOW_LIVE_DB_TESTS;
  env.TEST_ISOLATED = "true";
  env.CI = "true";
  env.NEXT_PUBLIC_SITE_URL = "https://madebyaigames.work";
  return env;
}

function main() {
  const tsxCliPath = path.resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
  const sanitizedEnv = buildSanitizedEnv();
  const results: Array<{ suite: string; passed: boolean; durationMs: number }> = [];

  console.log("====================================================================");
  console.log(`🧪 [CI Regression Runner] Executando ${ISOLATED_SUITES.length} suítes isoladas`);
  console.log("====================================================================");

  for (const suite of ISOLATED_SUITES) {
    const start = Date.now();
    console.log(`\n▶ [${results.length + 1}/${ISOLATED_SUITES.length}] ${suite}`);

    const proc = spawnSync(process.execPath, [tsxCliPath, suite], {
      cwd: process.cwd(),
      env: sanitizedEnv,
      stdio: "inherit",
    });

    const durationMs = Date.now() - start;
    const passed = proc.status === 0;
    results.push({ suite, passed, durationMs });

    if (!passed) {
      console.error(
        `\n❌ Suíte falhou: ${suite} (código de saída: ${proc.status ?? "null"})`
      );
      process.exit(proc.status ?? 1);
    }
  }

  const totalMs = results.reduce((acc, r) => acc + r.durationMs, 0);
  console.log("\n====================================================================");
  console.log("📊 RESUMO DAS SUÍTES ISOLADAS:");
  for (const item of results) {
    console.log(`  ✅ ${item.suite} (${(item.durationMs / 1000).toFixed(2)}s)`);
  }
  console.log(
    `\n🎉 TODAS AS ${results.length}/${ISOLATED_SUITES.length} SUÍTES PASSARAM EM ${(totalMs / 1000).toFixed(2)}s!`
  );
  console.log("====================================================================");
}

main();
