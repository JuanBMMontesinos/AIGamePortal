import {
  GeminiPool,
  maskApiKey,
  classifyGeminiError,
  GeminiAllKeysExhaustedError,
} from "../lib/services/gemini-pool";

async function runGeminiPoolTests() {
  console.log("====================================================================");
  console.log("🧪 INICIANDO TESTES UNITÁRIOS E DE INTEGRAÇÃO DO GEMINI KEY POOL");
  console.log("====================================================================\n");

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    totalTests++;
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passedTests++;
    } else {
      console.error(`  ❌ [FAIL] ${testName}${detail ? ` -> ${detail}` : ""}`);
    }
  }

  // TESTE 1: Mascaramento Seguro de Chaves
  console.log("📌 1. Testando Mascaramento de Chaves (maskApiKey):");
  assert(
    maskApiKey("AIzaSyA1234567890abcdef") === "AIzaSyA1...cdef",
    "Mascara chave longa mantendo prefixo e sufixo de 4 caracteres"
  );
  assert(
    maskApiKey("shortkey") === "••••••••",
    "Mascara chave curta como asteriscos de segurança"
  );
  assert(maskApiKey("") === "empty_key", "Retorna empty_key para string vazia");

  // TESTE 2: Classificação de Erros de Quota vs Segurança
  console.log("\n📌 2. Testando Classificação de Erros (classifyGeminiError):");
  const errRpm = {
    status: 429,
    message: "Resource has been exhausted (e.g. check quota). Queries per minute exceeded.",
  };
  const classRpm = classifyGeminiError(errRpm);
  assert(classRpm.isQuota === true, "Identifica erro HTTP 429 como quota");
  assert(classRpm.isDaily === false, "Identifica limite de minuto (RPM)");

  const errRpd = {
    message: "429 Quota exceeded for quota metric 'Requests per day' and limit 'Requests per day'",
  };
  const classRpd = classifyGeminiError(errRpd);
  assert(classRpd.isQuota === true, "Identifica mensagem com 429 no texto como quota");
  assert(classRpd.isDaily === true, "Identifica limite diário (RPD)");

  const errSafety = {
    message: "Response was blocked due to SAFETY policy violation.",
  };
  const classSafety = classifyGeminiError(errSafety);
  assert(classSafety.isQuota === false, "Não confunde erro de SAFETY com quota");
  assert(classSafety.isSafety === true, "Identifica erro de SAFETY");

  // TESTE 3: Inicialização do Pool e Deduplicação
  console.log("\n📌 3. Testando Inicialização do Pool e Deduplicação:");
  const testKeys = [
    "AIzaSyDummyKeyNumber1AAA",
    "AIzaSyDummyKeyNumber2BBB",
    "AIzaSyDummyKeyNumber1AAA", // Duplicata proposital
    "  AIzaSyDummyKeyNumber3CCC  ",
  ];
  const pool = new GeminiPool(testKeys, { rpmCooldownMs: 500, logKeyRotation: false });
  assert(pool.size === 3, "Deduplica chaves idênticas e remove espaços");

  const statusInit = pool.getStatus();
  assert(statusInit.totalKeys === 3, "Total de 3 chaves registradas");
  assert(statusInit.healthyKeys === 3, "Todas as 3 chaves inicializam saudáveis");

  // TESTE 4: Rotação e Failover Automático com 429
  console.log("\n📌 4. Testando Failover e Isolamento de Chave Esgotada:");
  let executionCount = 0;
  const usedKeys: string[] = [];

  // Operação simulada que falha com 429 na primeira chave tentada e sucede na segunda
  const result = await pool.execute(
    async (ai, entry) => {
      executionCount++;
      usedKeys.push(entry.maskedKey);

      if (entry.key === "AIzaSyDummyKeyNumber1AAA") {
        throw {
          status: 429,
          message: "Quota exceeded for quota metric 'Queries per minute'",
        };
      }
      return `Sucesso com ${entry.label}!`;
    },
    { contextName: "TesteFailover" }
  );

  assert(result.startsWith("Sucesso com"), "Operação completou com sucesso via failover");
  assert(executionCount === 2, "Executou 2 tentativas (falhou na 1ª, sucedeu na 2ª)");

  const statusAfter = pool.getStatus();
  assert(statusAfter.healthyKeys === 2, "1 chave colocada em cooling_down e 2 permanecem saudáveis");
  assert(statusAfter.coolingDownKeys === 1, "Exatamente 1 chave em cooldown");

  // TESTE 5: Auto-recuperação após expiração do cooldown
  console.log("\n📌 5. Testando Auto-recuperação do Cooldown:");
  console.log("  ⏳ Aguardando 600ms para expiração do cooldown de teste...");
  await new Promise((resolve) => setTimeout(resolve, 600));

  const statusRecovered = pool.getStatus();
  assert(
    statusRecovered.healthyKeys === 3,
    "Chave em cooldown se auto-recuperou e voltou a ser saudável"
  );
  assert(statusRecovered.coolingDownKeys === 0, "Nenhuma chave em cooldown após tempo expirado");

  // TESTE 6: Exaustão Total de Chaves
  console.log("\n📌 6. Testando Exceção GeminiAllKeysExhaustedError quando todas esgotam:");
  let caughtExhaustion = false;
  try {
    await pool.execute(async () => {
      throw { status: 429, message: "RESOURCE_EXHAUSTED" };
    });
  } catch (err: any) {
    if (err instanceof GeminiAllKeysExhaustedError) {
      caughtExhaustion = true;
    }
  }
  assert(
    caughtExhaustion === true,
    "Lança GeminiAllKeysExhaustedError quando todas as chaves atingem quota"
  );

  // TESTE 7: Carregamento a partir do Supabase (Mock)
  console.log("\n📌 7. Testando Carregamento de Chaves do Supabase (fromSupabaseOrEnv):");
  const mockDbRows = [
    {
      id: "uuid-key-db-1",
      label: "Conta Google 01 - DB",
      api_key: "AIzaSyFromSupabaseKey111",
      is_active: true,
      priority: 1,
      status: "healthy",
      cooldown_until: null,
      total_successes: 42,
      total_errors: 1,
      last_used_at: new Date().toISOString(),
    },
    {
      id: "uuid-key-db-2",
      label: "Conta Google 02 - DB",
      api_key: "AIzaSyFromSupabaseKey222",
      is_active: true,
      priority: 2,
      status: "healthy",
      cooldown_until: null,
      total_successes: 10,
      total_errors: 0,
      last_used_at: null,
    },
  ];

  let queriedTable = "";
  const mockSupabase: any = {
    from: (table: string) => {
      queriedTable = table;
      return {
        select: () => ({
          eq: (field: string, val: any) => ({
            order: (f1: string, opts1: any) => ({
              order: (f2: string, opts2: any) => {
                return Promise.resolve({ data: mockDbRows, error: null });
              },
            }),
          }),
        }),
      };
    },
  };

  const poolFromDb = await GeminiPool.fromSupabaseOrEnv(mockSupabase, { logKeyRotation: false });
  assert(queriedTable === "gemini_api_keys", "Consultou a tabela gemini_api_keys no Supabase");
  assert(poolFromDb.size === 2, "Carregou exatamente 2 chaves do banco de dados");

  const statusDb = poolFromDb.getStatus();
  assert(statusDb.keys[0].source === "database", "Origem da chave identificada como database");
  assert(statusDb.keys[0].dbId === "uuid-key-db-1", "ID do banco de dados preservado na chave");
  assert(statusDb.keys[0].totalSuccesses === 42, "Métricas prévias de sucesso preservadas do banco");

  // TESTE 8: Sincronização de Telemetria de Volta para o Supabase
  console.log("\n📌 8. Testando Persistência de Telemetria (persistTelemetryToSupabase):");
  const updatedRecords: Record<string, any> = {};
  const mockSupabaseWithUpdate: any = {
    from: () => ({
      update: (payload: any) => ({
        eq: (field: string, id: string) => {
          updatedRecords[id] = payload;
          return Promise.resolve({ error: null });
        },
      }),
    }),
  };

  // Executa uma operação para gerar telemetria
  await poolFromDb.execute(async () => "Operação com chave do banco");
  await poolFromDb.persistTelemetryToSupabase(mockSupabaseWithUpdate);

  assert(
    Boolean(updatedRecords["uuid-key-db-1"]),
    "Atualizou registro da chave 1 no Supabase com novo estado"
  );
  assert(
    updatedRecords["uuid-key-db-1"].total_successes === 43,
    "Incrementou total_successes acumulados no payload do Supabase (42 -> 43)"
  );
  assert(
    updatedRecords["uuid-key-db-1"].status === "healthy",
    "Persistiu status healthy da chave"
  );

  // TESTE 9: Fallback para Variáveis de Ambiente quando Supabase está vazio
  console.log("\n📌 9. Testando Fallback para Variáveis de Ambiente:");
  process.env.GEMINI_API_KEYS = "AIzaSyEnvKeyOne111,AIzaSyEnvKeyTwo222";
  const mockEmptySupabase: any = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            order: () => Promise.resolve({ data: [], error: null }),
          }),
        }),
      }),
    }),
  };

  const poolFallback = await GeminiPool.fromSupabaseOrEnv(mockEmptySupabase, { logKeyRotation: false });
  assert(poolFallback.size === 2, "Fallback carregou chaves de GEMINI_API_KEYS com sucesso");
  const fallbackStatus = poolFallback.getStatus();
  assert(fallbackStatus.keys[0].source === "environment", "Identificou origem como environment no fallback");

  // TESTE 10: Pool com 10 chaves tenta todas as 10 antes de esgotar
  console.log("\n📌 10. Testando Cobertura Completa de Pool com 10 Chaves:");
  const tenKeys = Array.from({ length: 10 }, (_, idx) => `AIzaSyTenKeyPoolItem${String(idx + 1).padStart(2, "0")}AAA`);
  const tenPool = new GeminiPool(tenKeys, { rpmCooldownMs: 5000, logKeyRotation: false });
  let tenKeyAttempts = 0;
  let tenKeyCaughtExhausted = false;
  try {
    await tenPool.execute(async () => {
      tenKeyAttempts++;
      throw { status: 429, message: "RESOURCE_EXHAUSTED" };
    });
  } catch (err) {
    if (err instanceof GeminiAllKeysExhaustedError) {
      tenKeyCaughtExhausted = true;
    }
  }
  assert(tenKeyAttempts === 10, `Pool de 10 chaves tentou todas as 10 chaves (tentativas: ${tenKeyAttempts})`);
  assert(tenKeyCaughtExhausted, "Lançou GeminiAllKeysExhaustedError após tentar todas as 10 chaves");

  // TESTE 11: Classificação e Retry de Erro Transitório (HTTP 503 UNAVAILABLE)
  console.log("\n📌 11. Testando Retry de Erro Transitório HTTP 503 sem Penalizar Cota:");
  const err503 = {
    status: 503,
    message: "This model is currently experiencing high demand. UNAVAILABLE",
  };
  const class503 = classifyGeminiError(err503);
  assert(class503.isTransient === true && class503.isQuota === false, "Classifica HTTP 503 como transitório e não cota");

  const transientPool = new GeminiPool(
    ["AIzaSyTransientKey111111", "AIzaSyTransientKey222222"],
    { maxTransientRetries: 2, transientRetryBaseMs: 10, logKeyRotation: false }
  );
  let transientCalls = 0;
  const transientResult = await transientPool.execute(async (_ai, entry) => {
    transientCalls++;
    if (transientCalls === 1) {
      throw err503;
    }
    return `Recuperado em ${entry.id}`;
  });
  assert(transientCalls === 2, `Executou retry automático após HTTP 503 (chamadas: ${transientCalls})`);
  assert(transientResult.startsWith("Recuperado em"), "Retornou resultado com sucesso após recuperação de 503");
  assert(transientPool.getStatus().coolingDownKeys === 0, "Erro 503 não colocou nenhuma chave em cooling_down");

  // Quando todos os retries transitórios falham com 503, relança o erro 503 original (não GeminiAllKeysExhaustedError)
  const failing503Pool = new GeminiPool(
    ["AIzaSyFail503Key1111111", "AIzaSyFail503Key2222222"],
    { maxTransientRetries: 2, transientRetryBaseMs: 10, logKeyRotation: false }
  );
  let rethrewOriginal503 = false;
  let threwExhaustedOn503 = false;
  try {
    await failing503Pool.execute(async () => {
      throw err503;
    });
  } catch (err: any) {
    if (err instanceof GeminiAllKeysExhaustedError) {
      threwExhaustedOn503 = true;
    } else if (err?.status === 503) {
      rethrewOriginal503 = true;
    }
  }
  assert(rethrewOriginal503 && !threwExhaustedOn503, "Relançou erro 503 original ao esgotar maxTransientRetries sem confundir com cota");

  // ==========================================================================
  // TESTE 11: Chaves Inválidas (401/403/API_KEY_INVALID), Priority Tiers & Daily Count
  // ==========================================================================
  console.log("\n📋 Teste 11: Auto-isolamento de chave inválida, prioridade por tier e contador diário...");
  const authInvalidClass = classifyGeminiError({ status: 403, message: "API_KEY_INVALID" });
  const generic400Class = classifyGeminiError({ status: 400, message: "INVALID_ARGUMENT: bad json" });
  assert(authInvalidClass.isAuthInvalid && !authInvalidClass.isQuota, "Erro 403/API_KEY_INVALID classificado como isAuthInvalid");
  assert(!generic400Class.isAuthInvalid, "Erro 400 genérico NÃO é classificado como chave inválida");

  const priorityPool = new GeminiPool(
    [
      { key: "AIzaSyTier1BadKey1111111", label: "Tier1-Bad", priority: 1 },
      { key: "AIzaSyTier1GoodKey222222", label: "Tier1-Good", priority: 1 },
      { key: "AIzaSyTier2BackupKey3333", label: "Tier2-Backup", priority: 2 },
    ],
    { logKeyRotation: false }
  );

  const usedOnInvalid = await priorityPool.execute(async (_ai, entry) => {
    if (entry.label === "Tier1-Bad") {
      const err: any = new Error("API key not valid (API_KEY_INVALID)");
      err.status = 401;
      throw err;
    }
    return entry.label;
  });
  assert(usedOnInvalid === "Tier1-Good", "Chave inválida isolada e rotacionada para outra chave saudável do Tier 1");
  assert(priorityPool.getStatus().invalidKeys === 1, "Status reporta 1 chave inválida");
  assert(
    priorityPool.getStatus().keys.find((k) => k.label === "Tier1-Good")?.dailyRequestsCount === 1,
    "Contador diário UTC incrementado corretamente"
  );

  priorityPool.resetCooldowns();
  assert(
    priorityPool.getStatus().keys.find((k) => k.label === "Tier1-Bad")?.status === "invalid",
    "resetCooldowns() preserva chave com status invalid"
  );

  console.log("\n====================================================================");
  console.log(`📊 RESULTADO DOS TESTES: ${passedTests}/${totalTests} PASSARAM`);
  console.log("====================================================================");

  if (passedTests === totalTests) {
    console.log("🎉 TODOS OS TESTES PASSARAM COM SUCESSO!\n");
    process.exit(0);
  } else {
    console.error("❌ ALGUNS TESTES FALHARAM.\n");
    process.exit(1);
  }
}

runGeminiPoolTests().catch((err) => {
  console.error("❌ Erro fatal nos testes:", err);
  process.exit(1);
});
