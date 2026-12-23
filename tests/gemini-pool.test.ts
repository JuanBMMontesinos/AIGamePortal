import { describe, expect, it } from "vitest";
import {
  GEMINI_EMBEDDING_MODELS,
  GEMINI_GENERATION_MODELS,
  GEMINI_IMAGE_MODELS,
  GEMINI_PING_MODELS,
  PRIMARY_EMBEDDING_MODEL,
  PRIMARY_IMAGE_MODEL,
} from "@/lib/config/gemini-models";
import {
  GeminiAllKeysExhaustedError,
  GeminiPool,
  classifyGeminiError,
  resolveDailyRequestsCount,
} from "@/lib/services/gemini-pool";
import {
  decryptApiKeyFromStorage,
  encryptApiKeyForStorage,
  isEncryptedApiKey,
  isGeminiKeyEncryptionConfigured,
} from "@/lib/utils/key-crypto";

describe("Catálogo centralizado de modelos Gemini", () => {
  it("remove text-embedding-004 descontinuado e mantém modelos oficiais ativos", () => {
    expect(GEMINI_EMBEDDING_MODELS).toEqual(["gemini-embedding-001", "gemini-embedding-2"]);
    expect(GEMINI_EMBEDDING_MODELS as readonly string[]).not.toContain("text-embedding-004");
    expect(PRIMARY_EMBEDDING_MODEL).toBe("gemini-embedding-001");

    expect(GEMINI_GENERATION_MODELS).toContain("gemini-3.8-flash");
    expect(GEMINI_GENERATION_MODELS).toContain("gemini-3.6-flash");
    expect(GEMINI_GENERATION_MODELS).toContain("gemini-3.5-flash-lite");
    expect(GEMINI_GENERATION_MODELS).toContain("gemini-flash-latest");
    expect(GEMINI_PING_MODELS).toContain("gemini-3.5-flash-lite");
    expect(GEMINI_IMAGE_MODELS).toEqual([
      "gemini-nano-banana-2.1",
      "gemini-3.1-flash-lite-image",
    ]);
    expect(PRIMARY_IMAGE_MODEL).toBe("gemini-nano-banana-2.1");
  });
});

describe("Criptografia opt-in em repouso de chaves Gemini", () => {
  it("mantém compatibilidade zero-downtime quando segredo está ausente", () => {
    expect(isGeminiKeyEncryptionConfigured(undefined)).toBe(false);
    const plain = "AIzaSyTestPlainKey123456";
    const stored = encryptApiKeyForStorage(plain, undefined);
    expect(stored).toBe(plain);
    expect(isEncryptedApiKey(stored)).toBe(false);

    const decrypted = decryptApiKeyFromStorage(stored, undefined);
    expect(decrypted).toEqual({ key: plain, isEncrypted: false });
  });

  it("criptografa e descriptografa com AES-256-GCM quando segredo está configurado", () => {
    const secret = "super-secret-passphrase-for-gemini-keys";
    const plain = "AIzaSySensitiveRealKey9999";

    expect(isGeminiKeyEncryptionConfigured(secret)).toBe(true);
    const encrypted = encryptApiKeyForStorage(plain, secret);
    expect(isEncryptedApiKey(encrypted)).toBe(true);
    expect(encrypted).not.toContain(plain);

    const ok = decryptApiKeyFromStorage(encrypted, secret);
    expect(ok).toEqual({ key: plain, isEncrypted: true });

    const wrongSecret = decryptApiKeyFromStorage(encrypted, "wrong-secret");
    expect(wrongSecret.key).toBeNull();
    expect(wrongSecret.error).toBe("decryption_failed");

    const missingSecret = decryptApiKeyFromStorage(encrypted, undefined);
    expect(missingSecret.key).toBeNull();
    expect(missingSecret.error).toBe("missing_encryption_secret");
  });
});

describe("GeminiPool - Classificação de erros, Priority Tiers, Daily Count e Invalid Isolation", () => {
  it("classifica 401/403/API_KEY_INVALID como isAuthInvalid sem confundir com erro 400 genérico", () => {
    expect(classifyGeminiError({ status: 401, message: "Request had invalid authentication credentials" }).isAuthInvalid).toBe(true);
    expect(classifyGeminiError({ status: 403, message: "PERMISSION_DENIED" }).isAuthInvalid).toBe(true);
    expect(classifyGeminiError(new Error("API key not valid. Please pass a valid API key. API_KEY_INVALID")).isAuthInvalid).toBe(true);

    const generic400 = classifyGeminiError({
      status: 400,
      message: "400 Bad Request: INVALID_ARGUMENT in generation_config",
    });
    expect(generic400.isAuthInvalid).toBe(false);
    expect(generic400.isQuota).toBe(false);
  });

  it("executa Priority-Tiered Round-Robin dentro do menor tier numérico e cai para tier 2 sob 429", async () => {
    const pool = new GeminiPool(
      [
        { key: "AIzaSyTier1KeyA11111111", label: "Tier1-A", priority: 1 },
        { key: "AIzaSyTier1KeyB22222222", label: "Tier1-B", priority: 1 },
        { key: "AIzaSyTier2KeyC33333333", label: "Tier2-C", priority: 2 },
      ],
      { rpmCooldownMs: 60_000, logKeyRotation: false }
    );

    const callOrder: string[] = [];
    for (let i = 0; i < 4; i++) {
      await pool.execute(async (_ai, entry) => {
        callOrder.push(entry.label);
        return "ok";
      });
    }
    expect(callOrder).toEqual(["Tier1-A", "Tier1-B", "Tier1-A", "Tier1-B"]);

    // Força 429 em Tier1-A e Tier1-B para verificar failover ao Tier2-C
    let attemptsOnTier = 0;
    const result = await pool.execute(async (_ai, entry) => {
      attemptsOnTier++;
      if (entry.priority === 1) {
        const err: any = new Error("429 Quota exceeded");
        err.status = 429;
        throw err;
      }
      return entry.label;
    });

    expect(result).toBe("Tier2-C");
    expect(attemptsOnTier).toBe(3);
  });

  it("isola chave com 401/API_KEY_INVALID como invalid, rotaciona e não restaura em resetCooldowns()", async () => {
    const pool = new GeminiPool(
      [
        { key: "AIzaSyRevokedKey11111111", label: "Revogada", priority: 1 },
        { key: "AIzaSyValidKey2222222222", label: "Válida", priority: 1 },
        { key: "AIzaSyCoolingKey33333333", label: "Cooldown", priority: 2, status: "cooling_down", cooldownUntil: Date.now() + 60_000 },
        { key: "AIzaSyDisabledKey4444444", label: "Disabled", priority: 2, status: "disabled" },
      ],
      { logKeyRotation: false }
    );

    const chosen = await pool.execute(async (_ai, entry) => {
      if (entry.label === "Revogada") {
        const err: any = new Error("API key not valid (API_KEY_INVALID)");
        err.status = 403;
        throw err;
      }
      return entry.label;
    });

    expect(chosen).toBe("Válida");
    const statusBeforeReset = pool.getStatus();
    expect(statusBeforeReset.invalidKeys).toBe(1);
    expect(statusBeforeReset.keys.find((k) => k.label === "Revogada")?.status).toBe("invalid");

    pool.resetCooldowns();
    const statusAfterReset = pool.getStatus();
    expect(statusAfterReset.keys.find((k) => k.label === "Revogada")?.status).toBe("invalid");
    expect(statusAfterReset.keys.find((k) => k.label === "Disabled")?.status).toBe("disabled");
    expect(statusAfterReset.keys.find((k) => k.label === "Cooldown")?.status).toBe("healthy");
  });

  it("lança GeminiAllKeysExhaustedError quando todas as chaves ficam invalid", async () => {
    const pool = new GeminiPool(["AIzaSyBadKey11111111"], { logKeyRotation: false });
    await expect(
      pool.execute(async () => {
        const err: any = new Error("API_KEY_INVALID");
        err.status = 401;
        throw err;
      })
    ).rejects.toBeInstanceOf(GeminiAllKeysExhaustedError);
    expect(pool.getStatus().invalidKeys).toBe(1);
  });

  it("incrementa dailyRequestsCount por chamada e reseta na virada do dia UTC", async () => {
    const yesterdayUtc = Date.UTC(2026, 8, 10, 23, 59, 0);
    const todayUtc = Date.UTC(2026, 8, 11, 0, 1, 0);
    expect(resolveDailyRequestsCount(42, yesterdayUtc, todayUtc)).toBe(0);
    expect(resolveDailyRequestsCount(42, todayUtc, todayUtc)).toBe(42);

    const pool = new GeminiPool(
      [
        {
          key: "AIzaSyDailyCounterKey111",
          label: "Daily",
          dailyRequestsCount: 15,
          lastUsedAt: yesterdayUtc,
        },
      ],
      { logKeyRotation: false }
    );

    // Antes de executar hoje, o contador de ontem deve resolver para 0
    expect(pool.getStatus().keys[0].dailyRequestsCount).toBe(0);
    await pool.execute(async () => "ok");
    expect(pool.getStatus().keys[0].dailyRequestsCount).toBe(1);
  });

  it("descriptografa chaves enc:v1 no fromSupabaseOrEnv e preserva status invalid", async () => {
    const prevSecret = process.env.GEMINI_KEYS_ENCRYPTION_SECRET;
    process.env.GEMINI_KEYS_ENCRYPTION_SECRET = "vitest-secret-123";
    try {
      const encryptedValid = encryptApiKeyForStorage("AIzaSyEncryptedHealthy11");
      const encryptedInvalid = encryptApiKeyForStorage("AIzaSyEncryptedInvalid22");

      const mockSupabase = {
        from: () => ({
          select: () => ({
            eq: () => ({
              order: () => ({
                order: async () => ({
                  data: [
                    {
                      id: "row-1",
                      label: "Enc Saudável",
                      api_key: encryptedValid,
                      priority: 1,
                      status: "healthy",
                      daily_requests_count: 5,
                      last_used_at: new Date().toISOString(),
                    },
                    {
                      id: "row-2",
                      label: "Enc Inválida",
                      api_key: encryptedInvalid,
                      priority: 1,
                      status: "invalid",
                      daily_requests_count: 2,
                      last_used_at: new Date().toISOString(),
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      } as any;

      const pool = await GeminiPool.fromSupabaseOrEnv(mockSupabase, { logKeyRotation: false });
      const status = pool.getStatus();
      expect(status.totalKeys).toBe(2);
      expect(status.healthyKeys).toBe(1);
      expect(status.invalidKeys).toBe(1);
      expect(status.keys[0].dailyRequestsCount).toBe(5);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.GEMINI_KEYS_ENCRYPTION_SECRET;
      } else {
        process.env.GEMINI_KEYS_ENCRYPTION_SECRET = prevSecret;
      }
    }
  });

  it("isola erros de autenticação em chamadas de imagem (isolateAuthErrorsFromDb=true) sem marcar chave no DB como invalid", async () => {
    let dbUpdateCalled = false;
    const mockSupabase = {
      from: () => ({
        update: () => {
          dbUpdateCalled = true;
          return { eq: async () => ({ error: null }) };
        },
      }),
    } as any;

    const pool = new GeminiPool(
      [
        {
          key: "AIzaSySharedKeyBillingOff111",
          label: "Shared",
          dbId: "db-id-1",
          supportsImageGeneration: true,
          source: "database",
        },
      ],
      { supabaseClient: mockSupabase, logKeyRotation: false }
    );

    await expect(
      pool.execute(
        async () => {
          const err: any = new Error("PERMISSION_DENIED: Billing not enabled");
          err.status = 403;
          throw err;
        },
        { isolateAuthErrorsFromDb: true }
      )
    ).rejects.toBeInstanceOf(GeminiAllKeysExhaustedError);

    expect(dbUpdateCalled).toBe(false);
  });
});
