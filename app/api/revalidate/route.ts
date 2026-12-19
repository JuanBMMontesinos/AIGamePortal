import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { safeConstantTimeCompare } from "@/lib/utils/security";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";

interface RevalidateBodyPayload {
  slug?: string;
  categorySlug?: string;
  hubSlug?: string;
  podcastSlug?: string;
  path?: string;
  tag?: string;
  // Campos nativos de Supabase Database Webhooks
  type?: "INSERT" | "UPDATE" | "DELETE" | string;
  table?: string;
  schema?: string;
  record?: {
    slug?: string;
    status?: string;
    category_id?: string | null;
    game_hub_id?: string | null;
  } | null;
  old_record?: {
    slug?: string;
    status?: string;
    category_id?: string | null;
    game_hub_id?: string | null;
  } | null;
}

/**
 * Endpoint de Revalidação Incremental sob Demanda (ISR)
 * Suporta chamadas diretas do pipeline (`scripts/sync-news.ts`) e Webhooks do Supabase
 * (INSERT/UPDATE/DELETE na tabela `posts` ou `game_hubs`).
 */
export async function GET(request: NextRequest) {
  return handleRevalidation(request);
}

export async function POST(request: NextRequest) {
  return handleRevalidation(request);
}

function addRevalidatedPath(
  revalidatedPaths: string[],
  targetPath: string,
  type?: "layout" | "page"
) {
  if (!targetPath) return;
  if (type) {
    revalidatePath(targetPath, type);
  } else {
    revalidatePath(targetPath);
  }
  if (!revalidatedPaths.includes(targetPath)) {
    revalidatedPaths.push(targetPath);
  }
}

async function handleRevalidation(request: NextRequest) {
  // Rate Limit: 60 revalidações por IP por minuto (60s) para suportar lotes de publicação
  const rl = await rateLimit(request, {
    limit: 60,
    windowSeconds: 60,
    prefix: "revalidate",
  });

  if (!rl.success) {
    return createRateLimitResponse(
      rl,
      "Muitas requisições de revalidação de cache. Por favor, aguarde antes de tentar novamente."
    );
  }

  const searchParams = request.nextUrl.searchParams;
  let body: RevalidateBodyPayload = {};

  if (request.method === "POST") {
    const contentType = request.headers.get("content-type")?.toLowerCase() || "";
    if (contentType.includes("application/json")) {
      try {
        const parsed = await request.json();
        if (parsed && typeof parsed === "object") {
          body = parsed as RevalidateBodyPayload;
        }
      } catch {
        // Ignora corpo malformado mantendo compatibilidade com query params
      }
    }
  }

  // 1. Extração do token de autenticação (exclusivamente Header dedicado ou Bearer Token)
  let secret = request.headers.get("x-revalidate-secret")?.trim() || null;

  if (!secret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      secret = authHeader.slice(7).trim();
    }
  }

  const expectedSecret =
    process.env.REVALIDATION_SECRET?.trim() ||
    process.env.REVALIDATE_SECRET?.trim();

  if (!expectedSecret) {
    console.error(
      "[CRITICAL SECURITY] REVALIDATION_SECRET / REVALIDATE_SECRET não está configurada no ambiente do servidor!"
    );
    return NextResponse.json(
      {
        revalidated: false,
        message: "Erro de configuração de segurança do servidor: Chave de revalidação não configurada.",
      },
      { status: 500 }
    );
  }

  // 2. Validação de token de segurança em tempo constante
  if (!secret || !safeConstantTimeCompare(secret, expectedSecret)) {
    return NextResponse.json(
      {
        revalidated: false,
        message:
          "Token secreto de revalidação inválido ou ausente. Envie o segredo via cabeçalho x-revalidate-secret ou Authorization: Bearer.",
      },
      { status: 401 }
    );
  }

  // Extrai parâmetros da query string, corpo direto ou payload de Webhook do Supabase
  const isGameHubWebhook = body.table === "game_hubs";
  const resolvedSlug =
    searchParams.get("slug")?.trim() ||
    body.slug?.trim() ||
    (!isGameHubWebhook ? body.record?.slug?.trim() : undefined) ||
    "";
  const oldSlug = !isGameHubWebhook ? body.old_record?.slug?.trim() || "" : "";
  const resolvedCategorySlug =
    searchParams.get("categorySlug")?.trim() || body.categorySlug?.trim() || "";
  const resolvedHubSlug =
    searchParams.get("hubSlug")?.trim() ||
    body.hubSlug?.trim() ||
    (isGameHubWebhook ? body.record?.slug?.trim() : undefined) ||
    "";
  const resolvedPodcastSlug =
    searchParams.get("podcastSlug")?.trim() ||
    body.podcastSlug?.trim() ||
    (body.table === "podcast_episodes" ? body.record?.slug?.trim() : undefined) ||
    "";
  const resolvedPath = searchParams.get("path")?.trim() || body.path?.trim() || "";
  const resolvedTag = searchParams.get("tag")?.trim() || body.tag?.trim() || "";
  const hasHubReference = Boolean(body.record?.game_hub_id || body.old_record?.game_hub_id);

  const revalidatedPaths: string[] = [];

  try {
    if (resolvedTag) {
      revalidateTag(resolvedTag);
    }

    if (resolvedSlug || oldSlug) {
      if (resolvedSlug) {
        addRevalidatedPath(revalidatedPaths, `/noticias/${resolvedSlug}`);
      }
      if (oldSlug && oldSlug !== resolvedSlug) {
        addRevalidatedPath(revalidatedPaths, `/noticias/${oldSlug}`);
      }

      addRevalidatedPath(revalidatedPaths, "/");
      addRevalidatedPath(revalidatedPaths, "/sitemap.xml");
      addRevalidatedPath(revalidatedPaths, "/news-sitemap.xml");
      addRevalidatedPath(revalidatedPaths, "/feed.xml");

      if (resolvedCategorySlug) {
        addRevalidatedPath(revalidatedPaths, `/categoria/${resolvedCategorySlug}`);
      } else {
        addRevalidatedPath(revalidatedPaths, "/categoria/[slug]", "page");
      }

      if (resolvedHubSlug) {
        addRevalidatedPath(revalidatedPaths, `/jogos/${resolvedHubSlug}`);
        addRevalidatedPath(revalidatedPaths, "/jogos");
      } else if (hasHubReference) {
        addRevalidatedPath(revalidatedPaths, "/jogos/[slug]", "page");
        addRevalidatedPath(revalidatedPaths, "/jogos");
      }
    } else if (resolvedHubSlug) {
      addRevalidatedPath(revalidatedPaths, `/jogos/${resolvedHubSlug}`);
      addRevalidatedPath(revalidatedPaths, "/jogos");
      addRevalidatedPath(revalidatedPaths, "/sitemap.xml");
    }

    if (resolvedPodcastSlug || body.table === "podcast_episodes") {
      if (resolvedPodcastSlug) {
        addRevalidatedPath(revalidatedPaths, `/podcast/${resolvedPodcastSlug}`);
      }
      addRevalidatedPath(revalidatedPaths, "/podcast");
      addRevalidatedPath(revalidatedPaths, "/podcast.xml");
      addRevalidatedPath(revalidatedPaths, "/sitemap.xml");
      addRevalidatedPath(revalidatedPaths, "/");
    }

    if (resolvedPath) {
      addRevalidatedPath(revalidatedPaths, resolvedPath);
    }

    // Se nenhum parâmetro específico foi passado além do segredo, revalida a Home e os feeds
    if (
      !resolvedSlug &&
      !oldSlug &&
      !resolvedHubSlug &&
      !resolvedPodcastSlug &&
      body.table !== "podcast_episodes" &&
      !resolvedPath &&
      !resolvedTag
    ) {
      addRevalidatedPath(revalidatedPaths, "/");
      addRevalidatedPath(revalidatedPaths, "/sitemap.xml");
      addRevalidatedPath(revalidatedPaths, "/news-sitemap.xml");
      addRevalidatedPath(revalidatedPaths, "/feed.xml");
    }

    return NextResponse.json({
      revalidated: true,
      paths: revalidatedPaths,
      tag: resolvedTag || null,
      webhookType: body.type || null,
      timestamp: new Date().toISOString(),
      message: "Cache ISR atualizado com sucesso.",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        revalidated: false,
        message: "Erro interno durante a revalidação de cache.",
        error: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
