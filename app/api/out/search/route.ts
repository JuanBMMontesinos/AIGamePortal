import { NextRequest, NextResponse } from "next/server";
import { recordAffiliateClick } from "@/lib/data/affiliates";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { buildSafeAmazonSearchUrl } from "@/lib/services/affiliate-curation";
import {
  scheduleAfterResponse,
  shouldSkipAnalyticsTracking,
} from "@/lib/utils/after-response";

export const dynamic = "force-dynamic";

/**
 * Endpoint de Smart Search Fallback (Forma 2 de Automação de Afiliados)
 * Rota: GET /api/out/search?q=...&postId=...&ref=...
 *
 * 1. Aplica Rate Limiting anti-fraude (30 buscas/minuto por IP).
 * 2. Recebe a query de busca (ex: nome do jogo ou console citado no artigo).
 * 3. Registra o evento de clique na tabela `affiliate_clicks` via `after()` do `next/server`
 *    (ignorando requisições de prefetch/bots para evitar falsos positivos e garantindo persistência serverless pós-307).
 * 4. Redireciona com HTTP 307 para a busca oficial da Amazon Brasil com a tag aigameportal-20.
 */
export async function GET(request: NextRequest) {
  // 1. Rate Limit Anti-Click Fraud e Anti-DoS: máximo de 30 requisições por minuto por IP
  const rl = await rateLimit(request, {
    limit: 30,
    windowSeconds: 60,
    prefix: "affiliate_search",
  });

  if (!rl.success) {
    return createRateLimitResponse(
      rl,
      "Muitas buscas de afiliados registradas em curto período. Proteção anti-fraude ativada. Aguarde antes de tentar novamente."
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const rawQuery = searchParams.get("q") || "Jogos PS5 Xbox Nintendo PC";
  const category = searchParams.get("category") || undefined;
  const postId = searchParams.get("postId");
  const directRef = searchParams.get("ref");
  const headerReferer = request.headers.get("referer");
  const userAgent = request.headers.get("user-agent") || "";
  const referrer = directRef || headerReferer || "";

  const amazonTag = process.env.NEXT_PUBLIC_AMAZON_AFFILIATE_TAG || "aigameportal-20";
  const cleanQuery = rawQuery.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Games";
  const targetUrl = buildSafeAmazonSearchUrl(cleanQuery, category, amazonTag);

  // Registro pós-resposta via after() do clique de busca inteligente
  if (!shouldSkipAnalyticsTracking(request)) {
    await scheduleAfterResponse(
      () =>
        recordAffiliateClick({
          productId: `smart-search-${cleanQuery.toLowerCase().replace(/\s+/g, "-").slice(0, 30)}`,
          postId: postId || null,
          referrer: referrer || null,
          userAgent: userAgent || null,
        }),
      (err) => {
        console.error("[Affiliate Smart Search] Erro ao registrar clique:", err);
      }
    );
  }

  const response = NextResponse.redirect(targetUrl, { status: 307 });
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");

  return response;
}
