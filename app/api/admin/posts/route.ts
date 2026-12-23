import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ADMIN_SECURITY_HEADERS, enforceAdminApiGuard } from "@/lib/utils/admin-auth";
import { createRateLimitResponse, rateLimit } from "@/lib/utils/rate-limit";
import {
  getAdminPostsList,
  resolveAdminPostCover,
  updateAdminPost,
  type AdminPostStatusFilter,
} from "@/lib/data/posts-admin";

function revalidatePostPaths(post: {
  slug: string;
  category_slug: string | null;
  hub_slug: string | null;
}) {
  try {
    revalidatePath("/");
    revalidatePath(`/noticias/${post.slug}`);
    revalidatePath("/sitemap.xml");
    revalidatePath("/news-sitemap.xml");
    revalidatePath("/feed.xml");
    if (post.category_slug) {
      revalidatePath(`/categoria/${post.category_slug}`);
    }
    if (post.hub_slug) {
      revalidatePath(`/jogos/${post.hub_slug}`);
      revalidatePath("/jogos");
    }
  } catch {
    // Ignora erro de revalidação fora do runtime Next
  }
}

export async function GET(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 60, windowSeconds: 60, prefix: "admin_posts_read" },
  });
  if (guardResponse) return guardResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const rawStatus = sp.get("status") || "all";
    const status: AdminPostStatusFilter =
      rawStatus === "draft" ||
      rawStatus === "published" ||
      rawStatus === "archived"
        ? rawStatus
        : "all";
    const search = sp.get("q") || "";
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const limit = Math.max(1, Math.min(50, parseInt(sp.get("limit") || "20", 10) || 20));

    const result = await getAdminPostsList({ status, search, page, limit });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar matérias", details: err?.message },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_posts_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";

    if (!id) {
      return NextResponse.json({ error: "Campo obrigatório: id" }, { status: 400 });
    }

    const result = await updateAdminPost(id, {
      title: typeof body.title === "string" ? body.title : undefined,
      excerpt: body.excerpt !== undefined ? (body.excerpt ? String(body.excerpt) : null) : undefined,
      tldr: Array.isArray(body.tldr) ? body.tldr.map(String) : undefined,
      content: typeof body.content === "string" ? body.content : undefined,
      cover_image_url:
        body.cover_image_url !== undefined
          ? body.cover_image_url
            ? String(body.cover_image_url)
            : null
          : undefined,
      cover_image_alt:
        body.cover_image_alt !== undefined
          ? body.cover_image_alt
            ? String(body.cover_image_alt)
            : null
          : undefined,
      status: body.status,
    });

    if (!result.success || !result.post) {
      return NextResponse.json(
        { error: result.error || "Erro ao atualizar matéria" },
        { status: 400 }
      );
    }

    revalidatePostPaths(result.post);

    return NextResponse.json({ success: true, post: result.post });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao processar edição", details: err?.message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_posts_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    if (body?.action !== "resolve_cover") {
      return NextResponse.json({ error: "Ação não suportada." }, { status: 400 });
    }

    const coverRl = await rateLimit(request, {
      limit: 10,
      windowSeconds: 60,
      prefix: "admin_posts_cover_resolve",
    });
    if (!coverRl.success) {
      const res = createRateLimitResponse(
        coverRl,
        "Limite de resolução/geração de capas excedido (máx. 10 por minuto). Aguarde um instante."
      );
      for (const [k, v] of Object.entries(ADMIN_SECURITY_HEADERS)) {
        res.headers.set(k, v);
      }
      return res;
    }

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const mode = body?.mode === "ai" ? "ai" : body?.mode === "official" ? "official" : null;

    if (!id || !mode) {
      return NextResponse.json(
        { error: "Campos obrigatórios: id e mode ('official' | 'ai')." },
        { status: 400 }
      );
    }

    const result = await resolveAdminPostCover(id, mode);
    if (!result.success || !result.post) {
      return NextResponse.json(
        { error: result.error || "Falha ao resolver capa da matéria." },
        { status: 400 }
      );
    }

    revalidatePostPaths(result.post);

    return NextResponse.json({
      success: true,
      post: result.post,
      source: result.source,
      modelUsed: result.modelUsed,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao resolver capa", details: err?.message },
      { status: 500 }
    );
  }
}
