import dns from "node:dns/promises";
import net from "node:net";

export interface UrlSafetyResult {
  safe: boolean;
  url?: URL;
  reason?: string;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

const INTERNAL_HOSTNAMES = new Set([
  "localhost",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.internal",
  "metadata.google.internal",
]);

function stripIpv6Brackets(hostname: string): string {
  const lower = hostname.trim().toLowerCase();
  if (lower.startsWith("[") && lower.endsWith("]")) {
    return lower.slice(1, -1);
  }
  return lower;
}

function stripIpv6ZoneId(ip: string): string {
  const pctIndex = ip.indexOf("%");
  return pctIndex !== -1 ? ip.slice(0, pctIndex) : ip;
}

function isPrivateOrReservedIpv4(ipv4: string): boolean {
  const octets = ipv4.split(".").map((part) => Number(part));
  if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
    return true;
  }

  const [a, b, c] = octets;

  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (RFC 6598 CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (Loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local / Cloud IMDS)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF Protocol Assignments)
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (Benchmarking)
  if (a >= 224) return true; // Multicast & Reserved (224.0.0.0/4, 240.0.0.0/4)

  return false;
}

/**
 * Verifica se um endereço IP (v4, v6 ou IPv4-mapped IPv6) pertence a faixas privadas,
 * loopback, link-local, CGNAT, ULA ou reservadas.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleanIp = stripIpv6ZoneId(stripIpv6Brackets(rawIp));
  if (!cleanIp) return true;

  const ipVersion = net.isIP(cleanIp);
  if (ipVersion === 4) {
    return isPrivateOrReservedIpv4(cleanIp);
  }

  if (ipVersion !== 6) {
    return true;
  }

  // IPv4-mapped IPv6 em notação decimal (::ffff:127.0.0.1)
  if (cleanIp.startsWith("::ffff:") && cleanIp.includes(".")) {
    const mappedV4 = cleanIp.slice("::ffff:".length);
    return isPrivateOrReservedIpv4(mappedV4);
  }

  // IPv4-mapped IPv6 em notação hexadecimal (ex: ::ffff:7f00:1 ou ::ffff:7f00:0001)
  const hexMappedMatch = cleanIp.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (hexMappedMatch) {
    const hi = parseInt(hexMappedMatch[1], 16);
    const lo = parseInt(hexMappedMatch[2], 16);
    const reconstructedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateOrReservedIpv4(reconstructedV4);
  }

  // Loopback (::1) ou unspecified (:: / 0:0:0:0:0:0:0:1)
  const compact = cleanIp.replace(/(:0+)+:/g, "::");
  if (cleanIp === "::" || cleanIp === "::1" || compact === "::1" || compact === "::") {
    return true;
  }

  // Expanded check for IPv6 prefixes
  const normalizedHex = cleanIp.split(":")[0]?.padStart(4, "0").toLowerCase() || "";
  const firstWord = parseInt(normalizedHex, 16);

  // Unique Local Addresses: fc00::/7 (0xfc00..0xfdff)
  if (firstWord >= 0xfc00 && firstWord <= 0xfdff) {
    return true;
  }

  // Link-Local: fe80::/10 (0xfe80..0xfebf)
  if (firstWord >= 0xfe80 && firstWord <= 0xfebf) {
    return true;
  }

  // Multicast: ff00::/8 (0xff00..0xffff)
  if (firstWord >= 0xff00) {
    return true;
  }

  // Documentation prefix: 2001:db8::/32
  if (cleanIp.startsWith("2001:db8:") || cleanIp.startsWith("2001:0db8:")) {
    return true;
  }

  return false;
}

/**
 * Valida sintaxe, protocolo (http/https), credenciais embutidas e hostnames internos/IPs literais.
 */
export function isSafeExternalUrlSyntax(rawUrl: string): UrlSafetyResult {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { safe: false, reason: "URL vazia ou inválida" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { safe: false, reason: "URL malformada" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: `Protocolo não permitido: ${parsed.protocol}` };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, reason: "Credenciais embutidas na URL não são permitidas" };
  }

  const hostname = stripIpv6Brackets(parsed.hostname);
  if (!hostname) {
    return { safe: false, reason: "Hostname ausente" };
  }

  if (
    INTERNAL_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return { safe: false, reason: `Hostname interno bloqueado: ${hostname}` };
  }

  if (net.isIP(hostname) > 0 && isPrivateOrReservedIp(hostname)) {
    return { safe: false, reason: `IP privado/reservado bloqueado: ${hostname}` };
  }

  return { safe: true, url: parsed };
}

/**
 * Valida sintaxe da URL e resolução DNS (rejeitando se qualquer IP resolvido for privado/reservado).
 */
export async function validateExternalFetchUrl(
  rawUrl: string,
  lookupFn?: DnsLookupFn
): Promise<UrlSafetyResult> {
  const syntaxCheck = isSafeExternalUrlSyntax(rawUrl);
  if (!syntaxCheck.safe || !syntaxCheck.url) {
    return syntaxCheck;
  }

  const hostname = stripIpv6Brackets(syntaxCheck.url.hostname);
  if (net.isIP(hostname) > 0) {
    return syntaxCheck;
  }

  try {
    const records = lookupFn
      ? await lookupFn(hostname)
      : await dns.lookup(hostname, { all: true, verbatim: true });

    if (!Array.isArray(records) || records.length === 0) {
      return { safe: false, reason: `DNS sem registros para ${hostname}` };
    }

    for (const record of records) {
      if (!record?.address || isPrivateOrReservedIp(record.address)) {
        return {
          safe: false,
          reason: `DNS resolveu para IP privado/reservado (${record?.address || "desconhecido"})`,
        };
      }
    }

    return syntaxCheck;
  } catch (err: any) {
    return {
      safe: false,
      reason: `Falha na resolução DNS para ${hostname}: ${err?.message || err}`,
    };
  }
}

export interface SafeFetchOptions extends RequestInit {
  maxRedirects?: number;
  lookupFn?: DnsLookupFn;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Executa fetch HTTP externo com proteção anti-SSRF prévia e validação de cada salto de redirecionamento.
 */
export async function safeFetchExternal(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<Response> {
  const { maxRedirects = 3, lookupFn, ...fetchInit } = options;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateExternalFetchUrl(currentUrl, lookupFn);
    if (!check.safe || !check.url) {
      throw new Error(`[SSRF Blocked] ${check.reason || "URL externa bloqueada"}`);
    }

    const res = await fetch(check.url.toString(), {
      ...fetchInit,
      redirect: "manual",
    });

    if (!REDIRECT_STATUSES.has(res.status)) {
      return res;
    }

    const location = res.headers.get("location");
    if (!location) {
      return res;
    }

    if (hop === maxRedirects) {
      throw new Error(`[SSRF Blocked] Limite de ${maxRedirects} redirecionamentos excedido.`);
    }

    try {
      currentUrl = new URL(location, check.url).toString();
    } catch {
      throw new Error(`[SSRF Blocked] Cabeçalho Location de redirecionamento inválido.`);
    }
  }

  throw new Error(`[SSRF Blocked] Falha ao processar redirecionamentos externos.`);
}
