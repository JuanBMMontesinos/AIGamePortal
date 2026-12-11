import { NextRequest, NextResponse } from "next/server";
import { createAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/utils/rate-limit";

export const dynamic = "force-dynamic";

const SLUG_REGEX = /^[a-z0-9-]+$/i;
const BOT_USER_AGENT_REGEX =
  /bot|crawler|spider|slurp|facebookexternalhit|twitterbot|whatsapp|telegrambot|discordbot|headlesschrome|lighthouse|pingdom|uptime|curl|wget|python-requests/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
};

/**
 * Endpoint leve para contabilizar visualizações de notícias sem quebrar o cache ISR/CDN da página.
 * Rota: POST /api/posts/[slug]/view
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const cleanSlug = typeof slug === "string" ? slug.trim() : "";

  if (!cleanSlug || cleanSlug.length > 200 || !SLUG_REGEX.test(cleanSlug)) {
    return NextResponse.json(
      { counted: false },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const userAgent = request.headers.get("user-agent") || "";
  if (BOT_USER_AGENT_REGEX.test(userAgent)) {
    return NextResponse.json(
      { counted: false },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await rateLimit(request, {
    limit: 1,
    windowSeconds: 300,
    prefix: `post_view:${cleanSlug}`,
  });

  if (!rl.success) {
    return NextResponse.json(
      { counted: false },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json(
      { counted: false },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { counted: false },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    // Tenta incremento atômico via RPC do Supabase
    const { error: rpcError } = await (supabase as any).rpc("increment_post_views", {
      post_slug: cleanSlug,
    });

    if (!rpcError) {
      return NextResponse.json(
        { counted: true },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // Fallback caso a migration da RPC ainda não tenha sido aplicada no banco
    const { data: post, error: fetchError } = await supabase
      .from("posts")
      .select("id, views_count")
      .eq("slug", cleanSlug)
      .eq("status", "published")
      .maybeSingle();

    if (fetchError || !post) {
      return NextResponse.json(
        { counted: false },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const row = post as { id: string; views_count: number | null };
    const nextViews = (row.views_count || 0) + 1;

    const { error: updateError } = await (supabase.from("posts") as any)
      .update({ views_count: nextViews })
      .eq("id", row.id);

    if (updateError) {
      console.error("[PostView] Erro ao incrementar views_count (fallback):", updateError);
      return NextResponse.json(
        { counted: false },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { counted: true },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[PostView] Exceção ao registrar visualização:", err);
    return NextResponse.json(
      { counted: false },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }
}
