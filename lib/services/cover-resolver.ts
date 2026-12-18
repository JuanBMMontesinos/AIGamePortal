import {
  decodeHtmlEntitiesInUrl,
  isUnconfirmedPlaceholder,
  isValidImageUrl,
} from "../utils";

export const FALLBACK_COVERS_BY_CATEGORY: Record<string, string[]> = {
  playstation: [
    "https://images.unsplash.com/photo-1606813907291-d86efa9b94db?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=1200&auto=format&fit=crop",
  ],
  xbox: [
    "https://images.unsplash.com/photo-1621259182978-fbf93132d53d?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1605901309584-818e25960a8f?q=80&w=1200&auto=format&fit=crop",
  ],
  nintendo: [
    "https://images.unsplash.com/photo-1578632767115-351597cf2477?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1563089145-599997674d42?q=80&w=1200&auto=format&fit=crop",
  ],
  "pc-gaming": [
    "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=1200&auto=format&fit=crop",
  ],
  hardware: [
    "https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?q=80&w=1200&auto=format&fit=crop",
  ],
  industria: [
    "https://images.unsplash.com/photo-1551836022-d5d88e9218df?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=1200&auto=format&fit=crop",
  ],
  geral: [
    "https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?q=80&w=1200&auto=format&fit=crop",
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
 * Indica se a URL pertence a press kit oficial, loja oficial, RAWG/Steam ou banco licenciado.
 */
export function isOfficialOrSafeCoverHost(urlOrHost: string): boolean {
  const hostname = extractHostname(urlOrHost);
  return matchesHostList(hostname, OFFICIAL_PRESS_IMAGE_HOSTS);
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
 * Seleciona deterministicamente uma capa fallback tematica para a categoria.
 */
export function getFallbackCoverForCategory(
  categorySlug?: string | null,
  seedText?: string
): string {
  const key = (categorySlug || "geral").trim().toLowerCase();
  const categoryCovers =
    FALLBACK_COVERS_BY_CATEGORY[key] || FALLBACK_COVERS_BY_CATEGORY.geral;
  const seed = seedText || "";
  const hash = Math.abs(
    seed.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0)
  );
  return categoryCovers[hash % categoryCovers.length];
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
        Referer: "https://madebyai.work/",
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

/**
 * Busca artwork oficial verificada (RAWG e Steam Store) para um nome de jogo.
 * Retorna null para titulos genericos/eventos ou se nenhuma imagem passar em probeRemoteImage().
 */
export async function fetchGameArtworkUrl(
  gameName: string,
  options?: { minWidth?: number }
): Promise<string | null> {
  if (!gameName || isUnconfirmedPlaceholder(gameName)) {
    return null;
  }

  const rawTrimmed = gameName.trim();
  if (GENERIC_NON_GAME_PATTERN.test(rawTrimmed)) {
    return null;
  }

  const cleanedName = rawTrimmed
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleanedName.length < 2 || GENERIC_NON_GAME_PATTERN.test(cleanedName)) {
    return null;
  }

  const minWidth = options?.minWidth ?? 600;
  const rawgApiKey = process.env.RAWG_API_KEY?.trim();

  // 1. Tentar RAWG Video Games Database API
  if (rawgApiKey) {
    try {
      const searchUrl = `https://api.rawg.io/api/games?key=${encodeURIComponent(
        rawgApiKey
      )}&search=${encodeURIComponent(cleanedName)}&page_size=3`;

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
          if (!isGameNameMatch(cleanedName, item.name)) continue;

          const probe = await probeRemoteImage(item.background_image, {
            minWidth,
          });
          if (probe.ok) {
            return decodeHtmlEntitiesInUrl(item.background_image);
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

      for (const item of (steamData.items || []).slice(0, 3)) {
        if (!item?.id || !item?.name) continue;
        if (!isGameNameMatch(cleanedName, item.name)) continue;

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
            return candidate.url;
          }
        }
      }
    }
  } catch {
    // Falha silenciosa retornando null
  }

  return null;
}
