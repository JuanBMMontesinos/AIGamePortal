import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { enforceAdminApiGuard } from "@/lib/utils/admin-auth";
import {
  getAdminPostsList,
  updateAdminPost,
  type AdminPostStatusFilter,
} from "@/lib/data/posts-admin";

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
      status: body.status,
    });

    if (!result.success || !result.post) {
      return NextResponse.json(
        { error: result.error || "Erro ao atualizar matéria" },
        { status: 400 }
      );
    }

    try {
      revalidatePath("/");
      revalidatePath(`/noticias/${result.post.slug}`);
      revalidatePath("/sitemap.xml");
      revalidatePath("/news-sitemap.xml");
      revalidatePath("/feed.xml");
      if (result.post.category_slug) {
        revalidatePath(`/categoria/${result.post.category_slug}`);
      }
      if (result.post.hub_slug) {
        revalidatePath(`/jogos/${result.post.hub_slug}`);
        revalidatePath("/jogos");
      }
    } catch {
      // Ignora erro de revalidação fora do runtime Next
    }

    return NextResponse.json({ success: true, post: result.post });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao processar edição", details: err?.message },
      { status: 500 }
    );
  }
}
