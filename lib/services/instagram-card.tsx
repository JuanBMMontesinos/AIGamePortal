import React from "react";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { getSiteDomain, getSiteUrl, isValidImageUrl } from "../utils";
import { safeFetchExternal } from "../utils/url-safety";

export const INSTAGRAM_CARD_WIDTH = 1080;
export const INSTAGRAM_CARD_HEIGHT = 1350;

export interface InstagramCardInput {
  title: string;
  category?: string | null;
  coverImageUrl?: string | null;
  isRumor?: boolean;
  tldr?: string[] | string | null;
}

interface LoadedFonts {
  regular: Buffer;
  bold: Buffer;
  extrabold: Buffer;
}

let cachedFontsPromise: Promise<LoadedFonts | null> | null = null;
let cachedBrandIconDataUriPromise: Promise<string | null> | null = null;
let cachedFallbackCoverPromise: Promise<Buffer | null> | null = null;

const CATEGORY_COLORS: Record<string, { label: string; bg: string; accent: string }> = {
  playstation: { label: "PLAYSTATION", bg: "#2563eb", accent: "#3b82f6" },
  xbox: { label: "XBOX", bg: "#16a34a", accent: "#22c55e" },
  nintendo: { label: "NINTENDO", bg: "#dc2626", accent: "#ef4444" },
  "pc-gaming": { label: "PC GAMING", bg: "#7c3aed", accent: "#a855f7" },
  "pc gaming": { label: "PC GAMING", bg: "#7c3aed", accent: "#a855f7" },
  hardware: { label: "HARDWARE", bg: "#0891b2", accent: "#06b6d4" },
  industria: { label: "INDÚSTRIA", bg: "#4f46e5", accent: "#6366f1" },
  indústria: { label: "INDÚSTRIA", bg: "#4f46e5", accent: "#6366f1" },
  geral: { label: "GAMES", bg: "#7c3aed", accent: "#a855f7" },
};

function resolveCategoryStyle(category?: string | null): { label: string; bg: string; accent: string } {
  const raw = (category || "geral").trim();
  const key = raw.toLowerCase();
  if (CATEGORY_COLORS[key]) {
    return CATEGORY_COLORS[key];
  }
  const normalizedLabel = raw
    .replace(/-/g, " ")
    .toUpperCase()
    .slice(0, 18);
  return {
    label: normalizedLabel || "GAMES",
    bg: "#7c3aed",
    accent: "#a855f7",
  };
}

function extractCardSubtitle(tldr?: string[] | string | null): string {
  let first = "";
  if (Array.isArray(tldr)) {
    first = tldr.find((item) => typeof item === "string" && item.trim().length > 0)?.trim() || "";
  } else if (typeof tldr === "string") {
    first =
      tldr
        .split(/\n|•|▪|-/)
        .map((s) => s.trim())
        .find((s) => s.length > 5) || "";
  }

  const cleaned = first.replace(/^[•▪\-\*]\s*/, "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= 125) return cleaned;
  return `${cleaned.slice(0, 122).trim()}...`;
}

async function loadInterFonts(): Promise<LoadedFonts | null> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      try {
        const filesDir = path.resolve(process.cwd(), "node_modules/@fontsource/inter/files");
        const [regular, bold, extrabold] = await Promise.all([
          fs.readFile(path.join(filesDir, "inter-latin-400-normal.woff")),
          fs.readFile(path.join(filesDir, "inter-latin-700-normal.woff")),
          fs.readFile(path.join(filesDir, "inter-latin-800-normal.woff")),
        ]);
        return { regular, bold, extrabold };
      } catch {
        return null;
      }
    })();
  }
  return cachedFontsPromise;
}

async function loadBrandIconDataUri(): Promise<string | null> {
  if (!cachedBrandIconDataUriPromise) {
    cachedBrandIconDataUriPromise = (async () => {
      try {
        const iconPath = path.resolve(process.cwd(), "public/logo-icon.jpg");
        const raw = await fs.readFile(iconPath);
        const pngBuf = await sharp(raw)
          .resize(44, 44, { fit: "cover" })
          .png()
          .toBuffer();
        return `data:image/png;base64,${pngBuf.toString("base64")}`;
      } catch {
        return null;
      }
    })();
  }
  return cachedBrandIconDataUriPromise;
}

async function loadFallbackCoverBuffer(): Promise<Buffer | null> {
  if (!cachedFallbackCoverPromise) {
    cachedFallbackCoverPromise = (async () => {
      for (const relPath of ["public/og-image.png", "public/logo-banner.jpg", "public/logo.png"]) {
        try {
          return await fs.readFile(path.resolve(process.cwd(), relPath));
        } catch {
          // tenta próximo asset local
        }
      }
      return null;
    })();
  }
  return cachedFallbackCoverPromise;
}

async function fetchCoverImageBuffer(coverImageUrl?: string | null): Promise<Buffer | null> {
  if (!coverImageUrl || !isValidImageUrl(coverImageUrl)) {
    return null;
  }

  try {
    const res = await safeFetchExternal(coverImageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Referer: `https://${getSiteDomain()}/`,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("image/")) return null;

    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > 15 * 1024 * 1024) {
      return null;
    }
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

async function buildBaseCanvasPng(coverImageUrl?: string | null): Promise<Buffer> {
  const remoteBuffer = await fetchCoverImageBuffer(coverImageUrl);
  if (remoteBuffer) {
    try {
      return await sharp(remoteBuffer)
        .rotate()
        .resize(INSTAGRAM_CARD_WIDTH, INSTAGRAM_CARD_HEIGHT, {
          fit: "cover",
          position: "attention",
        })
        .png()
        .toBuffer();
    } catch {
      // Se o buffer remoto estiver corrompido ou em formato não decodificável, cai no fallback local
    }
  }

  const localFallback = await loadFallbackCoverBuffer();
  if (localFallback) {
    try {
      return await sharp(localFallback)
        .rotate()
        .resize(INSTAGRAM_CARD_WIDTH, INSTAGRAM_CARD_HEIGHT, {
          fit: "cover",
          position: "centre",
        })
        .png()
        .toBuffer();
    } catch {
      // Fallback final sólido
    }
  }

  return await sharp({
    create: {
      width: INSTAGRAM_CARD_WIDTH,
      height: INSTAGRAM_CARD_HEIGHT,
      channels: 3,
      background: { r: 15, g: 15, b: 24 },
    },
  })
    .png()
    .toBuffer();
}

/**
 * Gera o Card Editorial 4:5 (1080x1350) em JPEG sRGB para publicação automática no Instagram.
 * Combina foto de capa recortada inteligentemente (sharp) com overlay tipográfico (ImageResponse).
 */
export async function renderInstagramEditorialCardJpeg(
  input: InstagramCardInput
): Promise<Buffer> {
  const rawTitle = (input.title || "Notícia Gamer").replace(/\s+/g, " ").trim();
  const title = rawTitle.length > 140 ? `${rawTitle.slice(0, 137).trim()}...` : rawTitle;
  const titleFontSize = title.length <= 55 ? 56 : title.length <= 85 ? 48 : 42;
  const subtitle = extractCardSubtitle(input.tldr);
  const categoryStyle = resolveCategoryStyle(input.category);
  const accentColor = input.isRumor ? "#f59e0b" : categoryStyle.accent;

  const [baseCanvasPng, fonts, brandIconDataUri] = await Promise.all([
    buildBaseCanvasPng(input.coverImageUrl),
    loadInterFonts(),
    loadBrandIconDataUri(),
  ]);

  const overlayResponse = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "transparent",
          fontFamily: "Inter",
        }}
      >
        {/* Faixa superior: Badges de Categoria/Rumor + Assinatura da Marca */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "46px 52px 80px 52px",
            backgroundImage:
              "linear-gradient(to bottom, rgba(9, 9, 11, 0.82) 0%, rgba(9, 9, 11, 0.42) 60%, rgba(9, 9, 11, 0) 100%)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "10px 20px",
                borderRadius: "999px",
                backgroundColor: categoryStyle.bg,
                color: "#ffffff",
                fontSize: "20px",
                fontWeight: 800,
                letterSpacing: "1.4px",
              }}
            >
              {categoryStyle.label}
            </div>

            {input.isRumor ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  backgroundColor: "#d97706",
                  color: "#ffffff",
                  fontSize: "20px",
                  fontWeight: 800,
                  letterSpacing: "1.2px",
                }}
              >
                RUMOR
              </div>
            ) : null}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "12px",
              padding: "8px 18px 8px 10px",
              borderRadius: "999px",
              backgroundColor: "rgba(15, 23, 42, 0.78)",
              border: "1px solid rgba(255, 255, 255, 0.22)",
            }}
          >
            {brandIconDataUri ? (
              <img
                src={brandIconDataUri}
                width={36}
                height={36}
                alt="Made By AI Games"
                style={{ borderRadius: "999px" }}
              />
            ) : null}
            <span
              style={{
                color: "#f8fafc",
                fontSize: "19px",
                fontWeight: 800,
                letterSpacing: "0.8px",
              }}
            >
              MADE BY AI GAMES
            </span>
          </div>
        </div>

        {/* Bloco editorial inferior: Manchete + Subtítulo + CTA Link na Bio */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            padding: "140px 52px 46px 52px",
            backgroundImage:
              "linear-gradient(to top, rgba(9, 9, 11, 0.98) 0%, rgba(9, 9, 11, 0.92) 52%, rgba(9, 9, 11, 0.62) 78%, rgba(9, 9, 11, 0) 100%)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "stretch",
              gap: "22px",
            }}
          >
            <div
              style={{
                width: "8px",
                borderRadius: "999px",
                backgroundColor: accentColor,
                flexShrink: 0,
              }}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: "18px", flex: 1 }}>
              <div
                style={{
                  display: "flex",
                  color: "#ffffff",
                  fontSize: `${titleFontSize}px`,
                  fontWeight: 800,
                  lineHeight: 1.15,
                  letterSpacing: "-0.02em",
                }}
              >
                {title}
              </div>

              {subtitle ? (
                <div
                  style={{
                    display: "flex",
                    color: "#d4d4d8",
                    fontSize: "24px",
                    fontWeight: 400,
                    lineHeight: 1.38,
                  }}
                >
                  {subtitle}
                </div>
              ) : null}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginTop: "32px",
              paddingTop: "22px",
              borderTop: "1px solid rgba(255, 255, 255, 0.16)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "10px 20px",
                borderRadius: "12px",
                backgroundColor: accentColor,
                color: "#ffffff",
                fontSize: "19px",
                fontWeight: 800,
                letterSpacing: "0.8px",
              }}
            >
              LINK COMPLETO NA BIO
            </div>

            <div
              style={{
                display: "flex",
                color: "#a1a1aa",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              {getSiteDomain()} • @madebyaigames
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: INSTAGRAM_CARD_WIDTH,
      height: INSTAGRAM_CARD_HEIGHT,
      ...(fonts
        ? {
            fonts: [
              { name: "Inter", data: fonts.regular, weight: 400, style: "normal" as const },
              { name: "Inter", data: fonts.bold, weight: 700, style: "normal" as const },
              { name: "Inter", data: fonts.extrabold, weight: 800, style: "normal" as const },
            ],
          }
        : {}),
    }
  );

  const overlayPngBuffer = Buffer.from(await overlayResponse.arrayBuffer());

  return await sharp(baseCanvasPng)
    .composite([{ input: overlayPngBuffer, top: 0, left: 0 }])
    .toColorspace("srgb")
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}

function isPublicHttpsOrigin(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local")
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolve a URL pública da imagem a ser enviada para a Meta Graph API no Instagram.
 * Por padrão aponta para `/api/social/instagram-card/[slug]` (Card Editorial 4:5 JPEG),
 * com fallback seguro para `coverImageUrl` se `INSTAGRAM_USE_EDITORIAL_CARD=false`
 * ou se o ambiente estiver em localhost sem origem HTTPS pública.
 */
export function resolveInstagramEditorialCardUrl(payload: {
  slug: string;
  url?: string | null;
  coverImageUrl?: string | null;
}): string | null {
  const useEditorialCard = process.env.INSTAGRAM_USE_EDITORIAL_CARD !== "false";
  const fallbackCover =
    payload.coverImageUrl && isValidImageUrl(payload.coverImageUrl)
      ? payload.coverImageUrl
      : null;

  if (!useEditorialCard) {
    return fallbackCover;
  }

  const slug = (payload.slug || "").trim();
  const origin = isPublicHttpsOrigin(payload.url) || isPublicHttpsOrigin(getSiteUrl());

  if (origin && /^[a-z0-9_-]{1,140}$/i.test(slug)) {
    return `${origin}/api/social/instagram-card/${encodeURIComponent(slug)}`;
  }

  return fallbackCover;
}
