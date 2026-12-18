import { NextResponse } from "next/server";
import { createAdminClient, createServerClient, hasSupabaseUrlConfig } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Endpoint público de monitoramento de frescor do pipeline de notícias.
 * Retorna HTTP 200 quando há publicações recentes (<= 48h) e HTTP 503 se o robô parar.
 */
export async function GET() {
  if (!hasSupabaseUrlConfig()) {
    return NextResponse.json(
      {
        status: "unconfigured",
        message: "Supabase não configurado.",
      },
      { status: 503 }
    );
  }

  const supabase = createAdminClient() || createServerClient();
  if (!supabase) {
    return NextResponse.json(
      {
        status: "unavailable",
        message: "Cliente Supabase indisponível.",
      },
      { status: 503 }
    );
  }

  try {
    const now = Date.now();
    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [{ data: latestRow }, { count: count24h }, { count: count7d }] =
      await Promise.all([
        supabase
          .from("posts")
          .select("published_at")
          .eq("status", "published")
          .order("published_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("posts")
          .select("id", { count: "exact", head: true })
          .eq("status", "published")
          .gte("published_at", oneDayAgo),
        supabase
          .from("posts")
          .select("id", { count: "exact", head: true })
          .eq("status", "published")
          .gte("published_at", sevenDaysAgo),
      ]);

    const latestPublishedAt = (latestRow as { published_at?: string } | null)?.published_at || null;
    const hoursSinceLastPost = latestPublishedAt
      ? Math.round(((now - Date.parse(latestPublishedAt)) / (1000 * 60 * 60)) * 10) / 10
      : null;

    const isStale = hoursSinceLastPost === null || hoursSinceLastPost > 48;

    return NextResponse.json(
      {
        status: isStale ? "stale" : "ok",
        latest_published_at: latestPublishedAt,
        hours_since_last_post: hoursSinceLastPost,
        posts_last_24h: count24h ?? 0,
        posts_last_7d: count7d ?? 0,
        checked_at: new Date(now).toISOString(),
      },
      { status: isStale ? 503 : 200 }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Erro ao verificar saúde do pipeline.",
      },
      { status: 500 }
    );
  }
}
