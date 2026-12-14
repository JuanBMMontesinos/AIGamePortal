import { NextRequest, NextResponse } from "next/server";
import {
  getAllAffiliateProductsAdmin,
  getAffiliateKPIs,
  toggleAffiliateProductActive,
  createAffiliateProductAdmin,
  updateAffiliateProductAdmin,
  deleteAffiliateProductAdmin,
} from "@/lib/data/affiliates";
import { enforceAdminApiGuard } from "@/lib/utils/admin-auth";

function parseKeywordsInput(keywords: unknown): string[] {
  if (Array.isArray(keywords)) {
    return keywords.map((k) => String(k).trim()).filter(Boolean);
  }
  if (typeof keywords === "string") {
    return keywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Listagem e KPIs para o Painel Admin
 */
export async function GET(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 60, windowSeconds: 60, prefix: "admin_affiliates_read" },
  });
  if (guardResponse) return guardResponse;

  try {
    const [products, kpis] = await Promise.all([
      getAllAffiliateProductsAdmin(),
      getAffiliateKPIs(),
    ]);

    return NextResponse.json({ products, kpis });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar dados de afiliados", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * Cadastro de Novo Produto Afiliado (com validação estrita de ASIN /dp/ para Amazon Brasil)
 */
export async function POST(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_affiliates_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const {
      title,
      category,
      keywords,
      store_name,
      affiliate_url,
      image_url,
      price_estimate,
      is_active,
    } = body;

    if (!title || !store_name || !affiliate_url) {
      return NextResponse.json(
        { error: "Campos obrigatórios: title, store_name, affiliate_url" },
        { status: 400 }
      );
    }

    const result = await createAffiliateProductAdmin({
      title,
      category: category || "Jogo",
      keywords: parseKeywordsInput(keywords),
      store_name,
      affiliate_url,
      image_url:
        image_url ||
        "https://m.media-amazon.com/images/I/71WCygaQDAL._AC_SX679_.jpg",
      price_estimate: price_estimate ? Number(price_estimate) : null,
      is_active: is_active ?? true,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ success: true, product: result.product });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

/**
 * Edição Completa de Produto Afiliado Existente (preserva ID e histórico de cliques)
 */
export async function PUT(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_affiliates_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const {
      id,
      title,
      category,
      keywords,
      store_name,
      affiliate_url,
      image_url,
      price_estimate,
      is_active,
    } = body;

    if (!id || !title || !store_name || !affiliate_url) {
      return NextResponse.json(
        { error: "Campos obrigatórios: id, title, store_name, affiliate_url" },
        { status: 400 }
      );
    }

    const result = await updateAffiliateProductAdmin(id, {
      title,
      category: category || "Jogo",
      keywords: parseKeywordsInput(keywords),
      store_name,
      affiliate_url,
      image_url: image_url || undefined,
      price_estimate:
        price_estimate !== null && price_estimate !== undefined && price_estimate !== ""
          ? Number(price_estimate)
          : null,
      is_active: typeof is_active === "boolean" ? is_active : undefined,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ success: true, product: result.product });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

/**
 * Atualização / Toggle de Status (is_active)
 */
export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_affiliates_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const { id, is_active } = body;

    if (!id || typeof is_active !== "boolean") {
      return NextResponse.json(
        { error: "Parâmetros 'id' e 'is_active' são obrigatórios." },
        { status: 400 }
      );
    }

    const result = await toggleAffiliateProductActive(id, is_active);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ success: true, is_active });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

/**
 * Exclusão de Produto
 */
export async function DELETE(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_affiliates_write" },
  });
  if (guardResponse) return guardResponse;

  const searchParams = request.nextUrl.searchParams;
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "ID do produto é obrigatório." }, { status: 400 });
  }

  const result = await deleteAffiliateProductAdmin(id);
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
