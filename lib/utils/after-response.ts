import { after, NextRequest } from "next/server";

export const BOT_USER_AGENT_REGEX =
  /bot|crawler|spider|slurp|facebookexternalhit|twitterbot|whatsapp|telegrambot|discordbot|headlesschrome|lighthouse|pingdom|uptime|curl|wget|python-requests/i;

/**
 * Detecta cabeçalhos padrão de prefetch/prerender (Next.js App Router e navegadores)
 * para evitar gravação de cliques fantasmas antes de um clique real do usuário.
 */
export function isPrefetchRequest(request: NextRequest): boolean {
  const secPurpose = (request.headers.get("sec-purpose") || "").toLowerCase();
  const purpose = (request.headers.get("purpose") || "").toLowerCase();
  const nextRouterPrefetch = request.headers.get("next-router-prefetch");
  const middlewarePrefetch = request.headers.get("x-middleware-prefetch");

  return (
    secPurpose.includes("prefetch") ||
    secPurpose.includes("prerender") ||
    purpose.includes("prefetch") ||
    purpose.includes("prerender") ||
    nextRouterPrefetch === "1" ||
    middlewarePrefetch === "1"
  );
}

/**
 * Identifica User-Agents conhecidos de crawlers, link-previews e scripts automatizados.
 */
export function isBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent || typeof userAgent !== "string") return false;
  return BOT_USER_AGENT_REGEX.test(userAgent);
}

/**
 * Indica se o tracking analítico deve ser ignorado para a requisição atual
 * (preservando o redirecionamento normalmente para o cliente).
 */
export function shouldSkipAnalyticsTracking(request: NextRequest): boolean {
  return isPrefetchRequest(request) || isBotUserAgent(request.headers.get("user-agent"));
}

function isOutsideRequestScopeError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { __NEXT_ERROR_CODE?: unknown }).__NEXT_ERROR_CODE;
  if (code === "E468") return true;
  const message = (err as { message?: unknown }).message;
  return typeof message === "string" && message.includes("outside a request scope");
}

/**
 * Agenda execução pós-resposta via `after()` de `next/server` (garantindo que a função
 * serverless na Vercel não congele após retornar HTTP 307), com fallback seguro apenas
 * quando invocado fora de um escopo de requisição HTTP (ex: testes diretos de Route Handler).
 */
export async function scheduleAfterResponse(
  task: () => Promise<unknown>,
  onError?: (err: unknown) => void
): Promise<void> {
  const runSafely = async () => {
    try {
      await task();
    } catch (err) {
      if (onError) {
        onError(err);
      }
    }
  };

  try {
    after(runSafely);
  } catch (err) {
    if (isOutsideRequestScopeError(err)) {
      await runSafely();
      return;
    }
    if (onError) {
      onError(err);
    }
  }
}
