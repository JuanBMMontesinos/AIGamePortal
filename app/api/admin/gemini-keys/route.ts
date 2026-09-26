import { NextRequest, NextResponse } from "next/server";
import { isServerAdminAuthenticated } from "@/lib/utils/admin-auth";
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
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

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
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  try {
    const body = await request.json();

    // Ação: Teste de conectividade (Ping)
    if (body.action === "ping") {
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
    const { label, api_key, priority } = body;
    const createResult = await createGeminiKeyAdmin({ label, api_key, priority: Number(priority) || 1 });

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
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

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

    const payload: { is_active?: boolean; priority?: number; label?: string } = {};
    if (typeof body.is_active === "boolean") payload.is_active = body.is_active;
    if (typeof body.priority === "number") payload.priority = body.priority;
    if (typeof body.label === "string" && body.label.trim()) payload.label = body.label.trim();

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
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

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
