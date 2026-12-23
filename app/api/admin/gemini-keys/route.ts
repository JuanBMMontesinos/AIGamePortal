import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SECURITY_HEADERS, enforceAdminApiGuard } from "@/lib/utils/admin-auth";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import {
  getGeminiKeysAdmin,
  calculateGeminiKeysKPIs,
  createGeminiKeyAdmin,
  updateGeminiKeyAdmin,
  deleteGeminiKeyAdmin,
  resetGeminiKeyCooldownAdmin,
  resetAllCooldownsAdmin,
  testGeminiKeyPingAdmin,
} from "@/lib/data/gemini-keys-admin";

/**
 * GET /api/admin/gemini-keys
 * Consulta lista de chaves cadastradas e KPIs consolidados do pool
 */
export async function GET(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 60, windowSeconds: 60, prefix: "admin_gemini_keys_read" },
  });
  if (guardResponse) return guardResponse;

  try {
    const keys = await getGeminiKeysAdmin();
    const kpis = calculateGeminiKeysKPIs(keys);
    return NextResponse.json({ success: true, keys, kpis });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar chaves do Gemini", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/gemini-keys
 * - Criação de nova chave (padrão)
 * - Teste de ping (action: 'ping')
 * - Reset geral de cooldowns (action: 'reset_all')
 */
export async function POST(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_gemini_keys_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();

    // Ação: Teste de conectividade (Ping) — limite mais restritivo por acionar a Gemini API externa
    if (body.action === "ping") {
      const pingRl = await rateLimit(request, {
        limit: 10,
        windowSeconds: 60,
        prefix: "admin_gemini_keys_ping",
      });
      if (!pingRl.success) {
        const res = createRateLimitResponse(
          pingRl,
          "Limite de testes de conectividade (ping) excedido (máximo 10 por minuto). Por favor, aguarde."
        );
        for (const [k, v] of Object.entries(ADMIN_SECURITY_HEADERS)) {
          res.headers.set(k, v);
        }
        return res;
      }

      const target = body.id || body.api_key;
      if (!target) {
        return NextResponse.json({ error: "Chave ou ID não informado para teste." }, { status: 400 });
      }
      const pingResult = await testGeminiKeyPingAdmin(target);
      return NextResponse.json(pingResult);
    }

    // Ação: Reset de todos os cooldowns
    if (body.action === "reset_all") {
      const resetResult = await resetAllCooldownsAdmin();
      if (!resetResult.success) {
        return NextResponse.json({ error: resetResult.error }, { status: 400 });
      }
      const keys = await getGeminiKeysAdmin();
      const kpis = calculateGeminiKeysKPIs(keys);
      return NextResponse.json({ success: true, keys, kpis, message: "Todos os cooldowns foram resetados." });
    }

    // Ação padrão: Cadastrar nova chave
    const { label, api_key, priority, supports_image_generation } = body;
    const createResult = await createGeminiKeyAdmin({
      label,
      api_key,
      priority: Number(priority) || 1,
      supports_image_generation: Boolean(supports_image_generation),
    });

    if (!createResult.success) {
      return NextResponse.json({ error: createResult.error }, { status: 400 });
    }

    const keys = await getGeminiKeysAdmin();
    const kpis = calculateGeminiKeysKPIs(keys);
    return NextResponse.json({
      success: true,
      id: createResult.id,
      keys,
      kpis,
      message: "Chave cadastrada com sucesso no Supabase.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro interno ao processar requisição", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/gemini-keys
 * - Reset de cooldown individual (action: 'reset_cooldown')
 * - Atualização de campos (is_active, priority, label)
 */
export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_gemini_keys_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "ID da chave é obrigatório." }, { status: 400 });
    }

    if (body.action === "reset_cooldown") {
      const resetResult = await resetGeminiKeyCooldownAdmin(id);
      if (!resetResult.success) {
        return NextResponse.json({ error: resetResult.error }, { status: 400 });
      }
      const keys = await getGeminiKeysAdmin();
      const kpis = calculateGeminiKeysKPIs(keys);
      return NextResponse.json({ success: true, keys, kpis, message: "Cooldown resetado com sucesso." });
    }

    const payload: {
      is_active?: boolean;
      priority?: number;
      label?: string;
      supports_image_generation?: boolean;
    } = {};
    if (typeof body.is_active === "boolean") payload.is_active = body.is_active;
    if (typeof body.priority === "number") payload.priority = body.priority;
    if (typeof body.label === "string" && body.label.trim()) payload.label = body.label.trim();
    if (typeof body.supports_image_generation === "boolean") {
      payload.supports_image_generation = body.supports_image_generation;
    }

    const updateResult = await updateGeminiKeyAdmin(id, payload);
    if (!updateResult.success) {
      return NextResponse.json({ error: updateResult.error }, { status: 400 });
    }

    const keys = await getGeminiKeysAdmin();
    const kpis = calculateGeminiKeysKPIs(keys);
    return NextResponse.json({ success: true, keys, kpis, message: "Chave atualizada com sucesso." });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao atualizar chave", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/gemini-keys
 * Exclui uma chave permanente do banco de dados
 */
export async function DELETE(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_gemini_keys_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "ID da chave é obrigatório." }, { status: 400 });
    }

    const delResult = await deleteGeminiKeyAdmin(id);
    if (!delResult.success) {
      return NextResponse.json({ error: delResult.error }, { status: 400 });
    }

    const keys = await getGeminiKeysAdmin();
    const kpis = calculateGeminiKeysKPIs(keys);
    return NextResponse.json({ success: true, keys, kpis, message: "Chave removida com sucesso." });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao remover chave", details: err?.message },
      { status: 500 }
    );
  }
}
