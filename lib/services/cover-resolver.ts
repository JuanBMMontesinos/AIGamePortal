import { SupabaseClient } from "@supabase/supabase-js";
import type { CoverSource, GameHub, GameMetadata } from "@/types/database";
import {
  decodeHtmlEntitiesInUrl,
  getSiteDomain,
  isUnconfirmedPlaceholder,
  isValidImageUrl,
} from "../utils";
import { GeminiPool } from "./gemini-pool";
import {
  AiCoverFailureReason,
  generateAndUploadEditorialCover,
} from "./ai-cover-generator";
import { ResolvedR2Config } from "./r2-storage";

export const FALLBACK_COVERS_BY_CATEGORY: Record<string, string[]> = {
  playstation: [
    "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1592155931584-901ac15763e3?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1486572788966-cfd3df1f5b42?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1607853202273-797f1c22a38e?q=80&w=1200&auto=format&fit=crop",
  ],
  xbox: [
    "https://images.unsplash.com/photo-1621259182978-fbf93132d53d?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1605901309584-818e25960a8f?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1600080972464-8e5f35f63d08?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1612287230202-1ff1d85d1bdf?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1580327344181-c1163234e5a0?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1593305841991-05c297ba4575?q=80&w=1200&auto=format&fit=crop",
  ],
  nintendo: [
    "https://images.unsplash.com/photo-1578632767115-351597cf2477?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1563089145-599997674d42?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1578303512597-81e6cc155b3e?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1612036781124-847f8939b154?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1531525645387-7f14be1bdbbd?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1551103782-8ab07afd45c1?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1200&auto=format&fit=crop",
  ],
  "pc-gaming": [
    "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1598550476439-6847785fcea6?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1616588589676-62b3bd4ff6d2?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1593640408182-31c70c8268f5?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1547394765-185e1e68f34e?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1560253023-3ec5d502959f?q=80&w=1200&auto=format&fit=crop",
  ],
  hardware: [
    "https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1591488320449-011701bb6704?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1555680202-c86f0e12f086?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1562976540-1502c2145186?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1555617981-dac3880eac6e?q=80&w=1200&auto=format&fit=crop",
  ],
  industria: [
    "https://images.unsplash.com/photo-1542751110-97427bbecf20?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1511882150382-421056c89033?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1535223289827-42f1e9919769?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1614064641938-3bbee52942c7?q=80&w=1200&auto=format&fit=crop",
  ],
  geral: [
    "https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1493711662062-fa541adb3fc8?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1556438064-2d7646166914?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1633613286991-611fe299c4be?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1579373903781-fd5c0c30c4cd?q=80&w=1200&auto=format&fit=crop",
  ],
};

export interface ImageProbeResult {
  ok: boolean;
  status: number;
  contentType: string | null;
  width: number | null;
  reason?: string;
}

const GENERIC_NON_GAME_PATTERN =
  /^(?:the game awards|summer game fest|nintendo direct|state of play|xbox games showcase|steam next fest|steam awards|fanatical|black friday|winter sale|holiday sale|gog winter sale|playstation plus|xbox game pass|playstation 5 lineup|xbox game studios|prime day)\b/i;

export const THIRD_PARTY_PRESS_IMAGE_HOSTS: readonly string[] = [
  "nintendoeverything.com",
  "gnwcdn.com",
  "reedpopservices.com",
  "eurogamer.net",
  "gamesindustry.biz",
  "futurecdn.net",
  "pcgamer.com",
  "ignimgs.com",
  "ign.com",
  "gematsu.com",
  "videogameschronicle.com",
  "rockpapershotgun.com",
  "destructoid.com",
  "gamespot.com",
  "polygon.com",
  "redd.it",
] as const;

export const OFFICIAL_PRESS_IMAGE_HOSTS: readonly string[] = [
  "madebyaigames.work",
  // Compatibilidade transitória para mídia/capas legadas durante a migração de domínio
  "madebyai.work",
  "blog.playstation.com",
  "playstation.com",
  "xboxwire.thesourcemediaassets.com",
  "news.xbox.com",
  "xbox.com",
  "store-images.s-microsoft.com",
  "gamespress.com",
  "nintendo.com",
  "epicgames.com",
  "steamstatic.com",
  "steampowered.com",
  "media.rawg.io",
  "images.igdb.com",
  "images.unsplash.com",
] as const;

function extractHostname(urlOrHost: string): string {
  if (!urlOrHost || typeof urlOrHost !== "string") return "";
  const trimmed = urlOrHost.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return new URL(trimmed).hostname.toLowerCase();
    }
    if (!trimmed.includes("/") && !trimmed.includes(":") && !trimmed.includes("?")) {
      return trimmed;
    }
  } catch {
    return "";
  }
  return "";
}

function matchesHostList(hostname: string, list: readonly string[]): boolean {
  if (!hostname) return false;
  return list.some((entry) => hostname === entry || hostname.endsWith("." + entry));
}

/**
 * Indica se a URL pertence a um veículo jornalístico terceiro (hotlink a evitar).
 */
export function isThirdPartyPressImageHost(urlOrHost: string): boolean {
  const hostname = extractHostname(urlOrHost);
  return matchesHostList(hostname, THIRD_PARTY_PRESS_IMAGE_HOSTS);
}

/**
 * Indica se a URL pertence a press kit oficial, loja oficial, RAWG/Steam, R2 próprio ou banco licenciado.
 */
export function isOfficialOrSafeCoverHost(urlOrHost: string): boolean {
  const hostname = extractHostname(urlOrHost);
  return matchesHostList(hostname, OFFICIAL_PRESS_IMAGE_HOSTS);
}

/**
 * Indica se a URL é um fallback genérico hospedado no Unsplash.
 */
export function isUnsplashFallbackUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  return extractHostname(url) === "images.unsplash.com";
}

/**
 * Indica se a URL corresponde a uma capa editorial gerada por IA e hospedada no R2 do portal (`/covers/`).
 */
export function isAiGeneratedCoverUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:") return false;
    if (!parsed.pathname.includes("/covers/")) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "madebyaigames.work" ||
      host.endsWith(".madebyaigames.work") ||
      host === "madebyai.work" ||
      host.endsWith(".madebyai.work")
    ) {
      return true;
    }
    for (const rawBase of [
      process.env.NEXT_PUBLIC_R2_COVERS_BASE_URL,
      process.env.R2_COVERS_PUBLIC_BASE_URL,
      process.env.R2_PUBLIC_BASE_URL,
    ]) {
      if (!rawBase?.trim()) continue;
      try {
        if (new URL(rawBase.trim()).hostname.toLowerCase() === host) {
          return true;
        }
      } catch {}
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Identifica títulos genéricos de eventos, lineups ou promoções que não representam um jogo específico.
 */
export function isGenericNonGameTitle(title?: string | null): boolean {
  if (!title || isUnconfirmedPlaceholder(title)) return true;
  const trimmed = title.trim();
  if (trimmed.length < 2) return true;
  if (GENERIC_NON_GAME_PATTERN.test(trimmed)) return true;
  if (/\((?:novo t[íi]tulo|sem t[íi]tulo|t[íi]tulo provis[óo]rio|untitled)\)/i.test(trimmed)) {
    return true;
  }
  if (/\b(?:holiday sale|winter sale|black friday|prime day|lineup|promo[çc][ãa]o|ofertas?)\b/i.test(trimmed)) {
    return true;
  }
  return false;
}

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Seleciona deterministicamente uma capa fallback temática gamer para a categoria,
 * evitando repetir URLs já exibidas nos posts recentes (`recentUrls`).
 */
export function getFallbackCoverForCategory(
  categorySlug?: string | null,
  seedText?: string,
  recentUrls?: Iterable<string> | null
): string {
  const key = (categorySlug || "geral").trim().toLowerCase();
  const categoryCovers =
    FALLBACK_COVERS_BY_CATEGORY[key] || FALLBACK_COVERS_BY_CATEGORY.geral;

  const recentSet = new Set<string>();
  if (recentUrls) {
    for (const u of recentUrls) {
      if (typeof u === "string" && u.trim()) {
        recentSet.add(u.trim());
      }
    }
  }

  let pool = categoryCovers;
  if (recentSet.size > 0) {
    const unusedInCategory = categoryCovers.filter((u) => !recentSet.has(u));
    if (unusedInCategory.length > 0) {
      pool = unusedInCategory;
    } else if (key !== "geral") {
      const unusedInGeral = FALLBACK_COVERS_BY_CATEGORY.geral.filter(
        (u) => !recentSet.has(u)
      );
      if (unusedInGeral.length > 0) {
        pool = unusedInGeral;
      }
    }
  }

  const seed = seedText || "";
  const hash = Math.abs(
    seed.split("").reduce((acc, char, idx) => acc + char.charCodeAt(0) * (idx + 1), 0)
  );
  return pool[hash % pool.length];
}

/**
 * Le a largura (em pixels) dos cabecalhos PNG, JPEG ou WebP em um buffer parcial.
 */
export function extractImageWidthFromBuffer(buf: Buffer): number | null {
  if (buf.length < 24) return null;

  // PNG: assinatura 89 50 4E 47, IHDR width nos bytes 16..19
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return buf.readUInt32BE(16);
  }

  // WebP: RIFF....WEBP
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP" &&
    buf.length >= 30
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8 " && buf.length >= 30) {
      return buf.readUInt16LE(26) & 0x3fff;
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const b0 = buf[21];
      const b1 = buf[22];
      return 1 + (((b1 & 0x3f) << 8) | b0);
    }
    if (chunk === "VP8X" && buf.length >= 27) {
      return 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    }
  }

  // JPEG: FF D8 ... SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 8 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      if (
        marker === 0xd8 ||
        marker === 0xd9 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        offset += 2;
        continue;
      }
      const segLength = buf.readUInt16BE(offset + 2);
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 8 < buf.length) {
          return buf.readUInt16BE(offset + 7);
        }
        return null;
      }
      if (segLength < 2) break;
      offset += 2 + segLength;
    }
  }

  return null;
}

/**
 * Verifica remotamente (fail-closed) se uma URL de imagem responde com status 200/206,
 * Content-Type image/*, sem desafio Cloudflare ou CORP same-origin, e largura minima opcional.
 */
export async function probeRemoteImage(
  url: string,
  options?: { timeoutMs?: number; minWidth?: number }
): Promise<ImageProbeResult> {
  const cleanUrl = decodeHtmlEntitiesInUrl((url || "").trim());
  if (!isValidImageUrl(cleanUrl)) {
    return {
      ok: false,
      status: 0,
      contentType: null,
      width: null,
      reason: "invalid_url",
    };
  }

  try {
    const res = await fetch(cleanUrl, {
      headers: {
        Range: "bytes=0-65535",
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Referer: `https://${getSiteDomain()}/`,
      },
      signal: AbortSignal.timeout(options?.timeoutMs ?? 5000),
    });

    const contentType = res.headers.get("content-type");
    const cfMitigated = (res.headers.get("cf-mitigated") || "").toLowerCase();
    const corp = (res.headers.get("cross-origin-resource-policy") || "").toLowerCase();

    if (!res.ok && res.status !== 206) {
      return {
        ok: false,
        status: res.status,
        contentType,
        width: null,
        reason: `http_${res.status}`,
      };
    }

    if (!contentType || !contentType.toLowerCase().startsWith("image/")) {
      return {
        ok: false,
        status: res.status,
        contentType,
        width: null,
        reason: "non_image_content_type",
      };
    }

    if (cfMitigated.includes("challenge")) {
      return {
        ok: false,
        status: res.status,
        contentType,
        width: null,
        reason: "cloudflare_challenge",
      };
    }

    if (corp === "same-origin") {
      return {
        ok: false,
        status: res.status,
        contentType,
        width: null,
        reason: "corp_same_origin",
      };
    }

    const arrayBuffer = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    const width = extractImageWidthFromBuffer(buf);

    if (options?.minWidth && width !== null && width < options.minWidth) {
      return {
        ok: false,
        status: res.status,
        contentType,
        width,
        reason: "too_small",
      };
    }

    return {
      ok: true,
      status: res.status,
      contentType,
      width,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      contentType: null,
      width: null,
      reason: "network_error",
    };
  }
}

function normalizeGameTitle(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TITLE_STOPWORDS = new Set([
  "the",
  "of",
  "and",
  "for",
  "in",
  "on",
  "at",
  "to",
  "a",
  "an",
  "edition",
  "remastered",
  "definitive",
  "complete",
  "novo",
  "titulo",
]);

function extractOrdinalTokens(normText: string): string[] {
  const romanMap: Record<string, string> = {
    ii: "2",
    iii: "3",
    iv: "4",
    v: "5",
    vi: "6",
    vii: "7",
    viii: "8",
    ix: "9",
    x: "10",
  };
  return normText
    .split(" ")
    .map((t) => romanMap[t] || t)
    .filter((t) => /^\d+$/.test(t));
}

export function isGameNameMatch(query: string, candidateName: string): boolean {
  if (isGenericNonGameTitle(query)) return false;

  const normQuery = normalizeGameTitle(query);
  const normCandidate = normalizeGameTitle(candidateName);
  if (!normQuery || !normCandidate) return false;

  // Se houver numerais/sequências explícitos diferentes (ex.: "Halo 5" vs "Halo 3", "GTA 6" vs "GTA 5"), rejeita
  const queryNums = extractOrdinalTokens(normQuery);
  const candNums = extractOrdinalTokens(normCandidate);
  if (queryNums.length > 0 && candNums.length > 0) {
    const numMatch = queryNums.some((n) => candNums.includes(n));
    if (!numMatch) return false;
  }

  if (normCandidate === normQuery) {
    return true;
  }

  const queryTokens = normQuery
    .split(" ")
    .filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t));
  const candidateTokens = normCandidate
    .split(" ")
    .filter((t) => t.length >= 2 && !TITLE_STOPWORDS.has(t));

  if (queryTokens.length === 0 || candidateTokens.length === 0) return false;

  // Evita que query genérica de 1 palavra (ex.: "Halo") dê match em spin-off antigo ("Halo: Reach")
  if (queryTokens.length === 1 && candidateTokens.length > 1) {
    return false;
  }

  const candidateSet = new Set(candidateTokens);
  const querySet = new Set(queryTokens);

  let queryOverlap = 0;
  for (const token of querySet) {
    if (candidateSet.has(token)) queryOverlap++;
  }

  let candOverlap = 0;
  for (const token of candidateSet) {
    if (querySet.has(token)) candOverlap++;
  }

  const queryCoverage = queryOverlap / querySet.size;
  const candCoverage = candOverlap / candidateSet.size;

  // Exige cobertura bidirecional forte para evitar matches parciais enganosos
  return queryCoverage >= 0.7 && candCoverage >= 0.5;
}

const GAME_ACRONYM_EXPANSIONS: ReadonlyArray<[RegExp, string]> = [
  [/\bkotor\b/gi, "Knights of the Old Republic"],
  [/\bgta\b/gi, "Grand Theft Auto"],
  [/\btlou\b/gi, "The Last of Us"],
  [/\bmgs\b/gi, "Metal Gear Solid"],
  [/\brdr\b/gi, "Red Dead Redemption"],
  [/\bbg3\b/gi, "Baldur's Gate 3"],
  [/\bff(\d+|vii|viii|ix|x|xii|xiv|xv|xvi)\b/gi, "Final Fantasy $1"],
  [/\bff\b/gi, "Final Fantasy"],
  [/\bre(\d+)\b/gi, "Resident Evil $1"],
  [/\bgow\b/gi, "God of War"],
  [/\bac\b(?=\s+(?:shadows|mirage|valhalla|odyssey|origins|unity|black flag|ii|iii|iv|\d))/gi, "Assassin's Creed"],
  [/\bcod\b/gi, "Call of Duty"],
];

const EDITORIAL_SUFFIX_PATTERN =
  /\b(?:remake|remastered|remaster|dlc|expansion|patch|update|sequel|reboot|port|definitive edition|game of the year edition|goty edition|goty|switch 2 edition|next-gen update|directors cut|director's cut)\b/gi;

const ROMAN_TO_ARABIC: Record<string, string> = {
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
  x: "10",
};

function normalizeArtworkTokens(normText: string): string[] {
  return normText
    .split(" ")
    .map((t) => ROMAN_TO_ARABIC[t] || t)
    .filter((t) => (t.length >= 2 || /^\d+$/.test(t)) && !TITLE_STOPWORDS.has(t));
}

/**
 * Gera variantes normalizadas de busca para maximizar acerto de artwork oficial
 * em RAWG/Steam (expandindo siglas famosas como KOTOR/GTA e removendo sufixos editoriais como Remake/DLC).
 */
export function buildGameArtworkSearchQueries(gameName: string): string[] {
  if (!gameName || isUnconfirmedPlaceholder(gameName)) return [];

  const base = gameName
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (base.length < 2 || isGenericNonGameTitle(base)) return [];

  const candidates: string[] = [];
  const pushUnique = (value: string) => {
    const cleaned = value.replace(/[:\-–—\s]+$/, "").replace(/\s+/g, " ").trim();
    if (cleaned.length < 2 || isGenericNonGameTitle(cleaned)) return;
    if (!candidates.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      candidates.push(cleaned);
    }
  };

  let expanded = base;
  for (const [pattern, replacement] of GAME_ACRONYM_EXPANSIONS) {
    expanded = expanded.replace(pattern, replacement);
  }
  const strippedExpanded = expanded.replace(EDITORIAL_SUFFIX_PATTERN, " ");
  const strippedBase = base.replace(EDITORIAL_SUFFIX_PATTERN, " ");

  // Prioriza versão expandida sem sufixo editorial (ex: "Star Wars Knights of the Old Republic 2")
  if (expanded.toLowerCase() !== base.toLowerCase()) {
    pushUnique(strippedExpanded);
    pushUnique(expanded);
  }
  if (strippedBase.toLowerCase() !== base.toLowerCase()) {
    pushUnique(strippedBase);
  }
  pushUnique(base);

  return candidates.slice(0, 4);
}

/**
 * Matcher especializado para capas/artworks oficiais (RAWG/Steam):
 * - Mantém proteção contra ordinais trocados (`Halo 5` != `Halo 3`, `GTA 6` != `GTA 5`)
 *   e queries genéricas de 1 palavra (`Halo` != `Halo: Reach`).
 * - Aceita subtítulos oficiais e equivalência romano/arábico
 *   (ex: "Star Wars Knights of the Old Republic 2" -> "STAR WARS™ Knights of the Old Republic™ II - The Sith Lords").
 */
export function isArtworkNameMatch(query: string, candidateName: string): boolean {
  if (isGameNameMatch(query, candidateName)) return true;
  if (isGenericNonGameTitle(query)) return false;

  const normQuery = normalizeGameTitle(query);
  const normCandidate = normalizeGameTitle(candidateName);
  if (!normQuery || !normCandidate) return false;

  const queryNums = extractOrdinalTokens(normQuery);
  const candNums = extractOrdinalTokens(normCandidate);

  if (queryNums.length > 0) {
    if (candNums.length === 0) return false;
    const numMatch = queryNums.some((n) => candNums.includes(n));
    if (!numMatch) return false;
  } else if (candNums.some((n) => Number(n) >= 2)) {
    return false;
  }

  const queryTokens = normalizeArtworkTokens(normQuery);
  const candidateTokens = normalizeArtworkTokens(normCandidate);

  if (queryTokens.length === 0 || candidateTokens.length === 0) return false;

  // Evita que query genérica de 1 palavra (ex.: "Halo") dê match em spin-off ("Halo: Reach")
  if (queryTokens.length === 1 && candidateTokens.length > 1) {
    return false;
  }

  const querySet = new Set(queryTokens);
  const candSet = new Set(candidateTokens);

  let queryOverlap = 0;
  for (const t of querySet) {
    if (candSet.has(t)) queryOverlap++;
  }

  let candOverlap = 0;
  for (const t of candSet) {
    if (querySet.has(t)) candOverlap++;
  }

  const queryCoverage = queryOverlap / querySet.size;
  const candCoverage = candOverlap / candSet.size;

  if (queryCoverage < 0.75) return false;

  const joinedQuery = queryTokens.join(" ");
  const joinedCand = candidateTokens.join(" ");
  const isPrefix = joinedCand.startsWith(joinedQuery);

  return (
    candCoverage >= 0.4 ||
    isPrefix ||
    (querySet.size >= 3 && queryOverlap === querySet.size)
  );
}

/**
 * Busca artwork oficial verificada (RAWG e Steam Store) retornando a URL e o provedor de origem.
 */
export async function fetchGameArtworkWithSource(
  gameName: string,
  options?: { minWidth?: number }
): Promise<{ url: string; source: "rawg" | "steam" } | null> {
  const searchQueries = buildGameArtworkSearchQueries(gameName);
  if (searchQueries.length === 0) {
    return null;
  }

  const minWidth = options?.minWidth ?? 600;
  const rawgApiKey = process.env.RAWG_API_KEY?.trim();

  for (const cleanedName of searchQueries.slice(0, 3)) {
    // 1. Tentar RAWG Video Games Database API
    if (rawgApiKey) {
      try {
        const searchUrl = `https://api.rawg.io/api/games?key=${encodeURIComponent(
          rawgApiKey
        )}&search=${encodeURIComponent(cleanedName)}&page_size=6`;

        const res = await fetch(searchUrl, {
          headers: { "User-Agent": "MadeByAIGames/1.0" },
          signal: AbortSignal.timeout(5000),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{ name?: string; background_image?: string | null }>;
          };

          for (const item of data.results || []) {
            if (!item?.name || !item?.background_image) continue;
            if (!isArtworkNameMatch(cleanedName, item.name)) continue;

            const probe = await probeRemoteImage(item.background_image, {
              minWidth,
            });
            if (probe.ok) {
              return {
                url: decodeHtmlEntitiesInUrl(item.background_image),
                source: "rawg",
              };
            }
          }
        }
      } catch {
        // Continua para Steam Store fallback
      }
    }

    // 2. Fallback: Steam Store Search API
    try {
      const steamSearchUrl = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
        cleanedName
      )}&l=english&cc=US`;

      const steamRes = await fetch(steamSearchUrl, {
        headers: { "User-Agent": "MadeByAIGames/1.0" },
        signal: AbortSignal.timeout(5000),
      });

      if (steamRes.ok) {
        const steamData = (await steamRes.json()) as {
          items?: Array<{ id?: number; name?: string }>;
        };

        for (const item of (steamData.items || []).slice(0, 6)) {
          if (!item?.id || !item?.name) continue;
          if (!isArtworkNameMatch(cleanedName, item.name)) continue;

          const candidates: Array<{ url: string; reqMinWidth: number }> = [
            {
              url: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_hero.jpg`,
              reqMinWidth: minWidth,
            },
            {
              url: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/capsule_616x353.jpg`,
              reqMinWidth: Math.min(minWidth, 616),
            },
            {
              url: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`,
              reqMinWidth: Math.min(minWidth, 460),
            },
          ];

          for (const candidate of candidates) {
            const probe = await probeRemoteImage(candidate.url, {
              minWidth: candidate.reqMinWidth,
            });
            if (probe.ok) {
              return { url: candidate.url, source: "steam" };
            }
          }
        }
      }
    } catch {
      // Falha silenciosa permitindo tentar a próxima variante
    }
  }

  return null;
}

/**
 * Busca artwork oficial verificada (RAWG e Steam Store) para um nome de jogo.
 * Retorna null para títulos genéricos/eventos ou se nenhuma imagem passar em probeRemoteImage().
 */
export async function fetchGameArtworkUrl(
  gameName: string,
  options?: { minWidth?: number }
): Promise<string | null> {
  const result = await fetchGameArtworkWithSource(gameName, options);
  return result?.url ?? null;
}

export interface ResolveEditorialCoverParams {
  slug: string;
  title: string;
  excerpt?: string | null;
  tldr?: string[] | null;
  categorySlug?: string | null;
  scrapedImageUrl?: string | null;
  gameMetadata?: GameMetadata | null;
  hub?: Pick<GameHub, "banner_image_url" | "cover_image_url" | "name"> | null;
  recentCoverUrls?: Iterable<string> | null;
  supabase?: SupabaseClient | null;
  imagePool?: GeminiPool | null;
  r2Config?: ResolvedR2Config;
  allowAi?: boolean;
  forceAi?: boolean;
  ignoreDailyCap?: boolean;
  generatedTodayCount?: number;
  maxAiPerDay?: number;
  /** Injeção opcional para testes unitários */
  artworkFetcher?: (
    gameName: string,
    options?: { minWidth?: number }
  ) => Promise<{ url: string; source: "rawg" | "steam" } | null>;
  aiGenerator?: typeof generateAndUploadEditorialCover;
  imageProber?: typeof probeRemoteImage;
}

export interface ResolvedEditorialCover {
  url: string;
  source: CoverSource;
  alt: string;
  modelUsed?: string;
  skippedAiReason?: AiCoverFailureReason;
  aiError?: string;
}

/**
 * Orquestrador híbrido unificado de capas editoriais (5 camadas):
 * 1. Press kit oficial do feed (`press_kit`) — nunca hotlinks de imprensa terceira
 * 2. Artwork oficial verificada RAWG / Steam (`rawg` / `steam`) com matcher aprimorado
 * 3. Artwork validada do Game Hub associado (`hub`, excluindo Unsplash)
 * 4. Geração editorial sob demanda com Nano Banana 2.1 hospedada no Cloudflare R2 (`ai_generated`)
 * 5. Fallback gamer curado com anti-repetição contra capas recentes (`fallback`)
 */
export async function resolveEditorialCover(
  params: ResolveEditorialCoverParams
): Promise<ResolvedEditorialCover> {
  const alt = (params.title || "Notícia Gamer").trim();
  const artworkFetcher = params.artworkFetcher ?? fetchGameArtworkWithSource;
  const aiGenerator = params.aiGenerator ?? generateAndUploadEditorialCover;
  const imageProber = params.imageProber ?? probeRemoteImage;

  if (!params.forceAi) {
    // 1. Press kit oficial raspado do feed (sem imprensa terceira)
    if (
      params.scrapedImageUrl &&
      isValidImageUrl(params.scrapedImageUrl) &&
      !isThirdPartyPressImageHost(params.scrapedImageUrl) &&
      !isUnsplashFallbackUrl(params.scrapedImageUrl)
    ) {
      return {
        url: decodeHtmlEntitiesInUrl(params.scrapedImageUrl),
        source: "press_kit",
        alt,
      };
    }

    // 2. Artwork oficial via RAWG / Steam usando game_name ou nome do Hub
    const gameLookupCandidates = [
      params.gameMetadata?.game_name,
      params.hub?.name,
    ].filter((n): n is string => Boolean(n && n.trim()));

    const seenGameNames = new Set<string>();
    for (const candidateName of gameLookupCandidates) {
      const key = candidateName.trim().toLowerCase();
      if (seenGameNames.has(key)) continue;
      seenGameNames.add(key);

      const official = await artworkFetcher(candidateName, { minWidth: 600 });
      if (official && isValidImageUrl(official.url)) {
        return {
          url: official.url,
          source: official.source,
          alt,
        };
      }
    }

    // 3. Artwork do Game Hub associado (não-Unsplash e não imprensa terceira)
    if (params.hub) {
      for (const hubImgCandidate of [
        params.hub.banner_image_url,
        params.hub.cover_image_url,
      ]) {
        if (
          !hubImgCandidate ||
          !isValidImageUrl(hubImgCandidate) ||
          isThirdPartyPressImageHost(hubImgCandidate) ||
          isUnsplashFallbackUrl(hubImgCandidate)
        ) {
          continue;
        }
        const probe = await imageProber(hubImgCandidate, { minWidth: 460 });
        if (probe.ok) {
          return {
            url: decodeHtmlEntitiesInUrl(hubImgCandidate),
            source: "hub",
            alt,
          };
        }
      }
    }
  }

  // 4. Geração editorial sob demanda com Nano Banana 2.1 + Cloudflare R2
  let skippedAiReason: AiCoverFailureReason | undefined;
  let aiError: string | undefined;

  if (params.allowAi !== false || params.forceAi) {
    const aiRes = await aiGenerator({
      slug: params.slug,
      promptInput: {
        title: params.title,
        excerpt: params.excerpt,
        tldr: params.tldr,
        categorySlug: params.categorySlug,
        gameName: params.gameMetadata?.game_name || params.hub?.name || null,
        genre: params.gameMetadata?.genre || null,
        platforms: params.gameMetadata?.platforms || null,
      },
      supabase: params.supabase,
      imagePool: params.imagePool,
      r2Config: params.r2Config,
      ignoreDailyCap: params.ignoreDailyCap,
      generatedTodayCount: params.generatedTodayCount,
      maxPerDay: params.maxAiPerDay,
    });

    if (aiRes.ok && aiRes.url) {
      return {
        url: aiRes.url,
        source: "ai_generated",
        alt,
        modelUsed: aiRes.modelUsed,
      };
    }

    skippedAiReason = aiRes.reason;
    aiError = aiRes.error;
  }

  // 5. Fallback gamer curado com anti-repetição
  return {
    url: getFallbackCoverForCategory(
      params.categorySlug,
      params.title,
      params.recentCoverUrls
    ),
    source: "fallback",
    alt,
    skippedAiReason,
    aiError,
  };
}
