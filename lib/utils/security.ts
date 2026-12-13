import crypto from "crypto";

/**
 * Utilitário de comparação de strings em tempo constante para mitigação de Timing Attacks.
 *
 * Em cenários de autenticação de tokens, webhooks ou senhas de administração, a comparação
 * tradicional por operadores de igualdade (`===` ou `!==`) sofre de curto-circuito (early-exit),
 * permitindo que atacantes descubram o segredo caractere por caractere medindo a latência
 * da resposta em nanossegundos/microssegundos.
 *
 * Além disso, o método nativo `crypto.timingSafeEqual` do Node.js lança uma exceção `RangeError`
 * caso os buffers de entrada tenham comprimentos (length) diferentes.
 *
 * Esta função soluciona ambos os problemas através de pré-hashing com SHA-256:
 * 1. Ambas as entradas são computadas como digests SHA-256 (sempre exatamente 32 bytes cada).
 * 2. O `crypto.timingSafeEqual` compara os dois digests de tamanho idêntico em tempo estritamente constante.
 * 3. Nenhuma informação sobre o comprimento real da chave ou conteúdo é vazada através do tempo de execução.
 *
 * @param a Primeira string a comparar (ex: segredo fornecido pelo cliente/requisição)
 * @param b Segunda string a comparar (ex: segredo esperado no ambiente/banco)
 * @returns `true` se as strings forem estritamente idênticas; `false` caso contrário.
 */
export function safeConstantTimeCompare(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  // Gera digests SHA-256 em Buffer de 32 bytes para normalizar o comprimento
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();

  return crypto.timingSafeEqual(hashA, hashB);
}

function getUnsubscribeSecret(): string {
  const secret = (
    process.env.NEWSLETTER_UNSUBSCRIBE_SECRET ||
    process.env.ADMIN_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  if (!secret) {
    console.error(
      "[Security CRITICAL] Nenhum segredo configurado para tokens de cancelamento de newsletter. " +
        "Defina NEWSLETTER_UNSUBSCRIBE_SECRET, ADMIN_SECRET_KEY ou SUPABASE_SERVICE_ROLE_KEY."
    );
    return "";
  }

  return secret;
}

/**
 * Gera um token criptográfico HMAC-SHA256 para links de cancelamento de inscrição (Unsubscribe).
 *
 * Garante que apenas quem recebeu o link gerado pelo servidor consiga solicitar o cancelamento
 * de determinado e-mail, neutralizando enumeração forjada por terceiros ou robôs.
 * Se nenhuma chave de assinatura estiver presente nas variáveis de ambiente, adota fail-closed
 * e retorna string vazia, impedindo o uso de segredos estáticos inseguros.
 *
 * @param email Endereço de e-mail do assinante
 * @returns Token hexadecimal de 64 caracteres ou string vazia em caso de ausência de segredo
 */
export function generateUnsubscribeToken(email: string): string {
  if (!email || typeof email !== "string") return "";
  const secret = getUnsubscribeSecret();
  if (!secret) {
    console.error("[Security] Geração de token de cancelamento abortada: segredo ausente.");
    return "";
  }
  const normalized = email.trim().toLowerCase();
  return crypto.createHmac("sha256", secret).update(normalized).digest("hex");
}

/**
 * Valida o token de descadastro contra o e-mail informado.
 * Utiliza safeConstantTimeCompare para mitigar ataques de temporização.
 * Em caso de segredo não configurado no servidor, falha de forma segura (fail-closed) retornando false.
 *
 * @param email Endereço de e-mail a validar
 * @param token Token fornecido na requisição
 * @returns true se a assinatura do token for válida
 */
export function verifyUnsubscribeToken(email: string, token: string): boolean {
  if (!email || !token || typeof email !== "string" || typeof token !== "string") {
    return false;
  }
  const secret = getUnsubscribeSecret();
  if (!secret) {
    console.error("[Security] Verificação de token de cancelamento abortada: segredo ausente.");
    return false;
  }
  const expectedToken = generateUnsubscribeToken(email);
  if (!expectedToken) return false;
  return safeConstantTimeCompare(token.trim(), expectedToken);
}

const DEFAULT_CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * Gera um token HMAC-SHA256 com expiração (padrão 48h) e separação de domínio (`confirm:`)
 * para confirmação de posse de e-mail via Double Opt-In.
 */
export function generateSubscribeConfirmToken(
  email: string,
  ttlMs: number = DEFAULT_CONFIRM_TTL_MS
): { token: string; expiresAt: number } | null {
  if (!email || typeof email !== "string") return null;
  const secret = getUnsubscribeSecret();
  if (!secret) {
    console.error("[Security] Geração de token de confirmação abortada: segredo ausente.");
    return null;
  }

  const normalized = email.trim().toLowerCase();
  const safeTtl = Number.isFinite(ttlMs) ? Math.floor(ttlMs) : DEFAULT_CONFIRM_TTL_MS;
  const expiresAt = Math.floor(Date.now() + safeTtl);
  const token = crypto
    .createHmac("sha256", secret)
    .update(`confirm:${normalized}:${expiresAt}`)
    .digest("hex");

  return { token, expiresAt };
}

/**
 * Valida token HMAC-SHA256 e prazo de expiração para confirmação de inscrição (Double Opt-In).
 */
export function verifySubscribeConfirmToken(
  email: string,
  token: string,
  expiresAt: number | string
): { valid: boolean; expired: boolean } {
  if (!email || !token || typeof email !== "string" || typeof token !== "string") {
    return { valid: false, expired: false };
  }

  const secret = getUnsubscribeSecret();
  if (!secret) {
    console.error("[Security] Verificação de token de confirmação abortada: segredo ausente.");
    return { valid: false, expired: false };
  }

  const expNum = Number(expiresAt);
  if (!Number.isFinite(expNum) || !Number.isInteger(expNum) || expNum <= 0) {
    return { valid: false, expired: false };
  }

  if (Date.now() > expNum) {
    return { valid: false, expired: true };
  }

  const normalized = email.trim().toLowerCase();
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`confirm:${normalized}:${expNum}`)
    .digest("hex");

  return {
    valid: safeConstantTimeCompare(token.trim(), expected),
    expired: false,
  };
}

const BLOCKED_TEST_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "localhost",
  "madebyai.games",
]);

const BLOCKED_TEST_TLDS = [".example", ".test", ".invalid", ".localhost"];

const LOCAL_DEV_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Valida proteção CSRF Same-Site para origens permitidas (domínio apex e www).
 * Requisições sem Origin e sem Referer (ex: agentes RFC 8058 One-Click) são permitidas,
 * pois são autenticadas pelo token criptográfico HMAC-SHA256.
 * Quando Origin está presente, valida exclusivamente Origin (impedindo bypass via Referer).
 */
export function isAllowedSameSiteOrigin(
  origin: string | null,
  referer: string | null,
  siteUrl: string
): boolean {
  if (!origin && !referer) {
    return true;
  }

  try {
    const allowedUrl = new URL(siteUrl);
    const baseHostname = allowedUrl.hostname.toLowerCase();
    const apexHostname = baseHostname.replace(/^www\./, "");
    const allowedHostnames = new Set([baseHostname, apexHostname, `www.${apexHostname}`]);
    const allowLocalhost =
      process.env.NODE_ENV !== "production" || LOCAL_DEV_HOSTNAMES.has(baseHostname);

    const isHostnameAllowed = (hostname: string): boolean => {
      const normalized = hostname.toLowerCase();
      if (allowedHostnames.has(normalized)) {
        return true;
      }
      if (allowLocalhost && LOCAL_DEV_HOSTNAMES.has(normalized)) {
        return true;
      }
      return false;
    };

    if (origin) {
      const originUrl = new URL(origin);
      return isHostnameAllowed(originUrl.hostname);
    }

    if (referer) {
      const refererUrl = new URL(referer);
      return isHostnameAllowed(refererUrl.hostname);
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Identifica e-mails de domínios reservados para testes (RFC 2606 e domínios internos de teste),
 * evitando poluição da base e risco de hard bounce na Resend.
 */
export function isBlockedTestEmail(email: string): boolean {
  if (!email || typeof email !== "string") return true;
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1 || atIndex === normalized.length - 1) return true;

  const domain = normalized.slice(atIndex + 1);
  if (BLOCKED_TEST_DOMAINS.has(domain)) {
    return true;
  }

  return BLOCKED_TEST_TLDS.some((suffix) => domain.endsWith(suffix));
}

/**
 * Mascara endereço de e-mail para exibição segura em logs e auditoria (LGPD).
 * Ex: "gamer@dominio.com" -> "ga***@dominio.com"
 */
export function maskEmailForLog(email: string): string {
  if (!email || typeof email !== "string") return "invalid_email";
  const clean = email.trim().toLowerCase();
  const atIndex = clean.indexOf("@");
  if (atIndex <= 0) return "***";

  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}
