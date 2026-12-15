import { NextRequest, NextResponse } from "next/server";
import { createAdminClient, createServerClient } from "@/lib/supabase/server";
import { renderInstagramEditorialCardJpeg } from "@/lib/services/instagram-card";

export const runtime = "nodejs";

const VALID_SLUG_REGEX = /^[a-z0-9-]{1,140}$/;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const cleanSlug = (slug || "").trim();

  if (cleanSlug === "__test__") {
    const jpegBuffer = await renderInstagramEditorialCardJpeg({
      title: "Made By AI Games • Card Editorial Automático 4:5",
      category: "Geral",
      coverImageUrl: null,
      isRumor: false,
      tldr: [
        "Validação visual do card 1080x1350 JPEG sRGB para publicação automática no Instagram.",
      ],
    });

    return new NextResponse(new Uint8Array(jpegBuffer), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(jpegBuffer.byteLength),
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (!VALID_SLUG_REGEX.test(cleanSlug)) {
    return NextResponse.json({ error: "Slug inválido." }, { status: 400 });
  }

  const supabase = createAdminClient() || createServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Banco de dados indisponível." }, { status: 503 });
  }

  const { data: postRow, error } = await supabase
    .from("posts")
    .select("title, slug, tldr, cover_image_url, is_rumor, categories(name, slug)")
    .eq("slug", cleanSlug)
    .eq("status", "published")
    .maybeSingle();

  if (error || !postRow) {
    return NextResponse.json({ error: "Matéria não encontrada." }, { status: 404 });
  }

  const row = postRow as any;
  const categoryName =
    (Array.isArray(row.categories) ? row.categories[0]?.name : row.categories?.name) ||
    (Array.isArray(row.categories) ? row.categories[0]?.slug : row.categories?.slug) ||
    "Geral";

  const jpegBuffer = await renderInstagramEditorialCardJpeg({
    title: row.title,
    category: categoryName,
    coverImageUrl: row.cover_image_url,
    isRumor: Boolean(row.is_rumor),
    tldr: row.tldr,
  });

  return new NextResponse(new Uint8Array(jpegBuffer), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(jpegBuffer.byteLength),
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      "Cloudflare-CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
