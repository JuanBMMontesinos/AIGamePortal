import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { NewsletterSubscriber, NewsletterSubscriberStatus } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Deriva o status do assinante de newsletter de forma retrocompatível
 * mesmo antes da execução da migration de Double Opt-In.
 */
export function deriveSubscriberStatus(
  row: Pick<NewsletterSubscriber, "is_active" | "unsubscribed_at" | "status">
): NewsletterSubscriberStatus {
  if (
    row.status === "pending" ||
    row.status === "confirmed" ||
    row.status === "unsubscribed"
  ) {
    return row.status;
  }
  if (row.is_active) {
    return "confirmed";
  }
  return row.unsubscribed_at ? "unsubscribed" : "pending";
}

export const DEFAULT_SITE_DOMAIN = "madebyaigames.work";
export const DEFAULT_SITE_URL = `https://${DEFAULT_SITE_DOMAIN}`;

export function getSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");
}

export function getSiteDomain(urlOverride?: string): string {
  const raw = (urlOverride || getSiteUrl()).trim();
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "[::1]" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local")
    ) {
      return DEFAULT_SITE_DOMAIN;
    }
    return host;
  } catch {
    return DEFAULT_SITE_DOMAIN;
  }
}

export function formatIsoWithTimezoneOffset(
  dateInput?: string | Date | null,
  offsetMinutes: number = -180
): string {
  let date = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(date.getTime())) {
    date = new Date();
  }

  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");

  const year = shifted.getUTCFullYear();
  const month = pad(shifted.getUTCMonth() + 1);
  const day = pad(shifted.getUTCDate());
  const hours = pad(shifted.getUTCHours());
  const minutes = pad(shifted.getUTCMinutes());
  const seconds = pad(shifted.getUTCSeconds());

  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offH = pad(Math.floor(absOffset / 60));
  const offM = pad(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offH}:${offM}`;
}

export function formatDate(dateString: string): string {
  try {
    const trimmed = (dateString || "").trim();
    const pureDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const date = pureDateMatch
      ? new Date(
          Number(pureDateMatch[1]),
          Number(pureDateMatch[2]) - 1,
          Number(pureDateMatch[3]),
          12,
          0,
          0
        )
      : new Date(trimmed);

    if (Number.isNaN(date.getTime())) {
      return dateString;
    }

    return format(date, "d 'de' MMMM 'de' yyyy", { locale: ptBR });
  } catch {
    return dateString;
  }
}

export function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    return formatDistanceToNow(date, { addSuffix: true, locale: ptBR });
  } catch {
    return dateString;
  }
}

export function calculateReadingTime(text: string): number {
  if (!text) return 1;
  const wordsPerMinute = 200;
  const words = text.trim().split(/\s+/).length;
  const minutes = Math.ceil(words / wordsPerMinute);
  return Math.max(1, minutes);
}

const UNCONFIRMED_PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /informa[çc][ãa]o\s+(?:ainda\s+)?n[ãa]o\s+confirmad/i,
  /n[ãa]o\s+(?:confirmad|divulgad|especificad|informad|anunciad|aplic[áa]vel|dispon[íi]vel)/i,
  /sem\s+(?:informa[çc][ãa]o|confirma[çc][ãa]o|data|plataforma)/i,
  /ainda\s+n[ãa]o\s+(?:confirmad|divulgad|anunciad|definid)/i,
  /est[uú]dio\/distribuidora/i,
  /^a\s+(?:confirmar|definir|anunciar)$/i,
];

const EXACT_UNCONFIRMED_VALUES = new Set([
  "-",
  "—",
  "–",
  "n/a",
  "na",
  "tba",
  "tbd",
  "indefinido",
  "indefinida",
  "desconhecido",
  "desconhecida",
]);

/**
 * Identifies unconfirmed/generic AI fallback strings that should not leak into UI badges or table cells.
 */
export function isUnconfirmedPlaceholder(value?: string | null): boolean {
  if (!value || typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (EXACT_UNCONFIRMED_VALUES.has(trimmed.toLowerCase())) return true;
  return UNCONFIRMED_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Returns `fallback` when `value` is empty or matches an unconfirmed AI placeholder; otherwise returns trimmed `value`.
 */
export function sanitizeMetadataText(value?: string | null, fallback: string = ""): string {
  if (isUnconfirmedPlaceholder(value)) return fallback;
  return value!.trim();
}

/**
 * Filters out unconfirmed placeholders and sentence-length strings from platform tag arrays, deduplicating case-insensitively.
 */
export function sanitizePlatformTags(
  platforms?: string[] | null,
  maxLength: number = 28
): string[] {
  if (!Array.isArray(platforms) || platforms.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of platforms) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > maxLength || isUnconfirmedPlaceholder(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

export function getMetacriticColor(score: number | null | undefined): {
  bg: string;
  text: string;
  border: string;
} {
  if (score === null || score === undefined) {
    return {
      bg: "bg-zinc-100 dark:bg-zinc-800",
      text: "text-zinc-600 dark:text-zinc-400",
      border: "border-zinc-300 dark:border-zinc-700",
    };
  }
  if (score >= 75) {
    return {
      bg: "bg-emerald-500/10",
      text: "text-emerald-600 dark:text-emerald-400",
      border: "border-emerald-500/40",
    };
  }
  if (score >= 50) {
    return {
      bg: "bg-amber-500/10",
      text: "text-amber-600 dark:text-amber-400",
      border: "border-amber-500/40",
    };
  }
  return {
    bg: "bg-rose-500/10",
    text: "text-rose-600 dark:text-rose-400",
    border: "border-rose-500/40",
  };
}

/**
 * Lista canônica de domínios e padrões curinga autorizados para Next.js Image Optimization
 * e ingestão de feeds RSS de notícias e produtos de lojas parceiras.
 */
export const ALLOWED_IMAGE_HOST_PATTERNS: readonly string[] = [
  // Domínio próprio (Cloudflare R2 custom domains: podcast.madebyaigames.work, media.madebyaigames.work, etc.)
  "*.madebyaigames.work",
  // Compatibilidade transitória para mídia/capas legadas no R2 durante a migração de domínio
  "*.madebyai.work",

  // Feeds Oficiais de Notícias e Comunicação de Games
  "blog.playstation.com",
  "*.playstation.com",
  "news.xbox.com",
  "*.xbox.com",
  "store-images.s-microsoft.com",
  "*.s-microsoft.com",
  "xboxwire.thesourcemediaassets.com",
  "*.thesourcemediaassets.com",
  "images.nintendolife.com",
  "*.nintendolife.com",
  "*.nintendo.com",
  "nintendoeverything.com",
  "*.nintendoeverything.com",
  "cdn.mos.cms.futurecdn.net",
  "*.futurecdn.net",
  "*.pcgamer.com",
  "pcgamer.com",
  "assets.reedpopservices.com",
  "*.reedpopservices.com",
  "assetsio.gnwcdn.com",
  "*.gnwcdn.com",
  "*.eurogamer.net",
  "eurogamer.net",
  "*.gamesindustry.biz",
  "gamesindustry.biz",

  // Mídia Editorial Geral e Banco de Imagens
  "images.unsplash.com",
  "*.ign.com",
  "ign.com",
  "assets-prd.ignimgs.com",
  "*.ignimgs.com",
  "*.gamespot.com",
  "gamespot.com",
  "*.polygon.com",
  "polygon.com",
  "www.videogameschronicle.com",
  "*.videogameschronicle.com",
  "videogameschronicle.com",
  "gematsu.com",
  "*.gematsu.com",
  "www.gematsu.com",
  "rockpapershotgun.com",
  "*.rockpapershotgun.com",
  "www.rockpapershotgun.com",
  "destructoid.com",
  "*.destructoid.com",
  "www.destructoid.com",
  "preview.redd.it",
  "i.redd.it",
  "external-preview.redd.it",
  "*.redd.it",
  "gamespress.com",
  "*.gamespress.com",
  "www.gamespress.com",
  "gamerpower.com",
  "*.gamerpower.com",

  // CDNs de Jogos e Plataformas
  "shared.fastly.steamstatic.com",
  "cdn.cloudflare.steamstatic.com",
  "cdn.akamai.steamstatic.com",
  "store.fastly.steamstatic.com",
  "*.steamstatic.com",
  "*.steampowered.com",
  "steampowered.com",
  "*.epicgames.com",
  "epicgames.com",
  "media.rawg.io",
  "images.igdb.com",

  // Lojas e Parceiros de Afiliados
  "m.media-amazon.com",
  "images-na.ssl-images-amazon.com",
  "*.media-amazon.com",
  "media-amazon.com",
  "images.kabum.com.br",
  "*.kabum.com.br",
  "static.kabum.com.br",
  "assets.nuuvem.com",
  "*.nuuvem.com",
] as const;

/**
 * Valida se um host ou URL de imagem pertence à lista explícita de domínios permitidos,
 * prevenindo ataques de Server-Side Request Forgery (SSRF) contra redes internas e serviços de metadados.
 */
export function isAllowedImageHost(urlOrHost: string): boolean {
  if (!urlOrHost || typeof urlOrHost !== "string") return false;

  let hostname = "";
  const trimmed = urlOrHost.trim().toLowerCase();

  try {
    if (trimmed.startsWith("https://")) {
      const parsed = new URL(trimmed);
      hostname = parsed.hostname.toLowerCase();
    } else if (trimmed.startsWith("http://")) {
      return false;
    } else if (!trimmed.includes("/") && !trimmed.includes(":") && !trimmed.includes("?")) {
      hostname = trimmed;
    } else {
      return false;
    }
  } catch {
    return false;
  }

  if (!hostname) return false;

  // 1. Bloqueio estrito de alvos SSRF e endereços não roteáveis/privados
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("127.") ||
    hostname === "0.0.0.0" ||
    hostname === "::1" ||
    hostname === "[::1]" ||
    hostname === "169.254.169.254" || // AWS / GCP / Azure IMDS
    hostname.startsWith("169.254.") || // Link-local
    hostname.startsWith("10.") || // RFC 1918 Class A
    hostname.startsWith("192.168.") || // RFC 1918 Class C
    hostname === "metadata.google.internal" ||
    hostname === "metadata.internal"
  ) {
    return false;
  }

  // RFC 1918 Class B: 172.16.0.0 - 172.31.255.255
  const matchClassB = hostname.match(/^172\.(1[6-9]|2[0-9]|3[0-1])\./);
  if (matchClassB) return false;

  // RFC 6598 Carrier-Grade NAT: 100.64.0.0 - 100.127.255.255
  const matchCgnat = hostname.match(/^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./);
  if (matchCgnat) return false;

  // 2. Validação contra lista explícita de padrões autorizados
  for (const pattern of ALLOWED_IMAGE_HOST_PATTERNS) {
    if (pattern.startsWith("*.")) {
      const domainRoot = pattern.slice(2).toLowerCase();
      if (hostname === domainRoot || hostname.endsWith("." + domainRoot)) {
        return true;
      }
    } else {
      if (hostname === pattern.toLowerCase()) {
        return true;
      }
    }
  }

  // 3. Permite o hostname exato configurado para o bucket R2 de capas (ex.: domínio customizado ou pub-xxx.r2.dev específico)
  const configuredR2Urls = [
    process.env.NEXT_PUBLIC_R2_COVERS_BASE_URL,
    process.env.R2_COVERS_PUBLIC_BASE_URL,
    process.env.R2_PUBLIC_BASE_URL,
  ];
  for (const rawBase of configuredR2Urls) {
    if (!rawBase || typeof rawBase !== "string") continue;
    try {
      const parsedBase = new URL(rawBase.trim());
      if (
        parsedBase.protocol === "https:" &&
        parsedBase.hostname.toLowerCase() === hostname
      ) {
        return true;
      }
    } catch {
      // Ignora valor malformado
    }
  }

  return false;
}

/**
 * Domínios e CDNs que bloqueiam hotlinking via Cloudflare Managed Challenge / CORP same-origin,
 * impedindo o carregamento direto como subrecurso <img> no navegador.
 */
export const HOTLINK_BLOCKED_IMAGE_HOSTS: readonly string[] = [
  "images.nintendolife.com",
  "videogameschronicle.com",
  "gematsu.com",
  "destructoid.com",
] as const;

/**
 * Verifica se a URL ou hostname pertence a um domínio com bloqueio ativo de hotlinking.
 */
export function isHotlinkBlockedImageHost(urlOrHost: string): boolean {
  if (!urlOrHost || typeof urlOrHost !== "string") return false;

  let hostname = "";
  const trimmed = urlOrHost.trim().toLowerCase();

  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      hostname = new URL(trimmed).hostname.toLowerCase();
    } else if (!trimmed.includes("/") && !trimmed.includes(":") && !trimmed.includes("?")) {
      hostname = trimmed;
    } else {
      return false;
    }
  } catch {
    return false;
  }

  if (!hostname) return false;

  return HOTLINK_BLOCKED_IMAGE_HOSTS.some(
    (blocked) => hostname === blocked || hostname.endsWith("." + blocked)
  );
}

/**
 * Decodifica entidades HTML de ampersand (`&amp;`, `&#38;`, `&#x26;`) repetidamente
 * em URLs raspadas de metatags ou feeds RSS.
 */
export function decodeHtmlEntitiesInUrl(url: string): string {
  if (!url || typeof url !== "string") return "";
  let current = url.trim();
  let previous = "";
  while (current !== previous) {
    previous = current;
    current = current.replace(/&amp;|&#38;|&#x26;/gi, "&");
  }
  return current;
}

/**
 * Valida se uma string é uma URL válida de imagem de capa HTTPS,
 * descartando áudios/vídeos, SVGs de placeholder, pixels de rastreamento e CDNs bloqueados.
 * Aplica também verificação de domínios autorizados para prevenção de SSRF.
 */
export function isValidImageUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith("https://")) return false;

  // Rejeita extensões de áudio e vídeo comumente encontradas em enclosures de podcasts
  if (/\.(mp3|wav|ogg|m4a|aac|flac|mp4|webm|mkv|avi)(\?.*)?$/i.test(trimmed)) {
    return false;
  }

  // Rejeita SVGs (geralmente ícones, logos ou placeholders 1x1, como o placeholder.svg do PlayStation Blog)
  if (/\.svg(\?.*)?$/i.test(trimmed)) {
    return false;
  }

  // Rejeita termos comuns de imagens de placeholder ou rastreadores
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("placeholder") ||
    lower.includes("blank.gif") ||
    lower.includes("pixel.gif") ||
    lower.includes("spacer.gif") ||
    lower.includes("/1x1.")
  ) {
    return false;
  }

  // Rejeita CDNs/domínios que utilizam Cloudflare Bot Challenge bloqueando hotlinking
  if (isHotlinkBlockedImageHost(trimmed)) {
    return false;
  }

  // Defesa em profundidade contra SSRF: validação de host autorizado
  return isAllowedImageHost(trimmed);
}


