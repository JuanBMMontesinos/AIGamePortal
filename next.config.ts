import type { NextConfig } from "next";

function resolveExtraR2ImageHosts(): string[] {
  const hosts = new Set<string>();
  for (const raw of [
    process.env.R2_COVERS_PUBLIC_BASE_URL,
    process.env.NEXT_PUBLIC_R2_COVERS_BASE_URL,
    process.env.R2_PUBLIC_BASE_URL,
  ]) {
    if (!raw?.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (
        parsed.protocol === "https:" &&
        parsed.hostname &&
        parsed.hostname !== "localhost" &&
        parsed.hostname !== "127.0.0.1" &&
        parsed.hostname !== "madebyaigames.work" &&
        !parsed.hostname.endsWith(".madebyaigames.work") &&
        parsed.hostname !== "madebyai.work" &&
        !parsed.hostname.endsWith(".madebyai.work")
      ) {
        hosts.add(parsed.hostname.toLowerCase());
      }
    } catch {
      // ignora URL inválida
    }
  }
  return Array.from(hosts);
}

function resolvePublicR2CoversOrigin(): string | null {
  for (const raw of [
    process.env.NEXT_PUBLIC_R2_COVERS_BASE_URL,
    process.env.R2_COVERS_PUBLIC_BASE_URL,
    process.env.R2_PUBLIC_BASE_URL,
  ]) {
    if (!raw?.trim()) continue;
    const lower = raw.trim().toLowerCase();
    if (
      lower.includes("_example") ||
      lower.includes("placeholder") ||
      lower.includes("your-r2")
    ) {
      continue;
    }
    try {
      const parsed = new URL(raw.trim());
      if (
        parsed.protocol === "https:" &&
        parsed.hostname &&
        parsed.hostname !== "localhost" &&
        parsed.hostname !== "127.0.0.1"
      ) {
        return parsed.origin;
      }
    } catch {
      // ignora URL inválida
    }
  }
  return null;
}

const extraR2ImageHosts = resolveExtraR2ImageHosts();
const resolvedPublicR2CoversOrigin = resolvePublicR2CoversOrigin();

const nextConfig: NextConfig = {
  ...(resolvedPublicR2CoversOrigin
    ? {
        env: {
          NEXT_PUBLIC_R2_COVERS_BASE_URL: resolvedPublicR2CoversOrigin,
        },
      }
    : {}),
  serverExternalPackages: ["@supabase/supabase-js", "sharp"],
  outputFileTracingIncludes: {
    "/api/social/instagram-card/[slug]": [
      "./node_modules/@fontsource/inter/files/inter-latin-400-normal.woff",
      "./node_modules/@fontsource/inter/files/inter-latin-700-normal.woff",
      "./node_modules/@fontsource/inter/files/inter-latin-800-normal.woff",
      "./public/logo-icon.jpg",
      "./public/og-image.png",
    ],
  },
  images: {
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400, // 24 horas de cache para imagens otimizadas
    remotePatterns: [
      // Domínio próprio e Cloudflare R2 (capas editoriais & mídia própria)
      { protocol: "https", hostname: "*.madebyaigames.work" },
      // Compatibilidade transitória para mídia/capas legadas no R2 durante a migração de domínio
      { protocol: "https", hostname: "*.madebyai.work" },
      ...extraR2ImageHosts.map((hostname) => ({
        protocol: "https" as const,
        hostname,
      })),

      // Fontes Oficiais de Notícias e Comunicação de Games
      { protocol: "https", hostname: "*.playstation.com" },
      { protocol: "https", hostname: "*.xbox.com" },
      { protocol: "https", hostname: "*.s-microsoft.com" },
      { protocol: "https", hostname: "*.thesourcemediaassets.com" },
      { protocol: "https", hostname: "*.nintendolife.com" },
      { protocol: "https", hostname: "*.nintendo.com" },
      { protocol: "https", hostname: "nintendoeverything.com" },
      { protocol: "https", hostname: "*.nintendoeverything.com" },
      { protocol: "https", hostname: "cdn.mos.cms.futurecdn.net" }, // PC Gamer / Future
      { protocol: "https", hostname: "*.futurecdn.net" },
      { protocol: "https", hostname: "*.pcgamer.com" },
      { protocol: "https", hostname: "pcgamer.com" },
      { protocol: "https", hostname: "assets.reedpopservices.com" }, // Eurogamer & GamesIndustry
      { protocol: "https", hostname: "*.reedpopservices.com" },
      { protocol: "https", hostname: "*.gnwcdn.com" }, // Gamer Network CDN (Eurogamer, etc.)
      { protocol: "https", hostname: "*.eurogamer.net" },
      { protocol: "https", hostname: "*.gamesindustry.biz" },

      // CDNs de Jogos e Plataformas
      { protocol: "https", hostname: "**.steamstatic.com" },
      { protocol: "https", hostname: "*.steampowered.com" },
      { protocol: "https", hostname: "*.epicgames.com" },
      { protocol: "https", hostname: "media.rawg.io" },
      { protocol: "https", hostname: "images.igdb.com" },

      // Lojas e Parceiros de Afiliados (Amazon, KaBuM!, Nuuvem)
      { protocol: "https", hostname: "images-na.ssl-images-amazon.com" },
      { protocol: "https", hostname: "*.media-amazon.com" },
      { protocol: "https", hostname: "*.kabum.com.br" },
      { protocol: "https", hostname: "*.nuuvem.com" },

      // Mídia Editorial Geral e Banco de Imagens
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "*.ign.com" },
      { protocol: "https", hostname: "*.ignimgs.com" },
      { protocol: "https", hostname: "*.gamespot.com" },
      { protocol: "https", hostname: "*.polygon.com" },
      { protocol: "https", hostname: "videogameschronicle.com" },
      { protocol: "https", hostname: "*.videogameschronicle.com" },
      { protocol: "https", hostname: "gematsu.com" },
      { protocol: "https", hostname: "*.gematsu.com" },
      { protocol: "https", hostname: "rockpapershotgun.com" },
      { protocol: "https", hostname: "*.rockpapershotgun.com" },
      { protocol: "https", hostname: "destructoid.com" },
      { protocol: "https", hostname: "*.destructoid.com" },
      { protocol: "https", hostname: "*.redd.it" },
      { protocol: "https", hostname: "gamespress.com" },
      { protocol: "https", hostname: "*.gamespress.com" },
      { protocol: "https", hostname: "gamerpower.com" },
      { protocol: "https", hostname: "*.gamerpower.com" },
    ],
  },
  async headers() {
    // Resolve origin pública configurada para o bucket Cloudflare R2 (evita wildcard global https:)
    const podcastMediaOrigins = new Set<string>([
      "'self'",
      "https://podcast.madebyaigames.work",
      // Compatibilidade transitória para episódios legados no R2 durante a migração
      "https://podcast.madebyai.work",
    ]);
    const rawR2Base = process.env.R2_PUBLIC_BASE_URL?.trim();
    if (rawR2Base) {
      try {
        const parsed = new URL(rawR2Base);
        if (parsed.protocol === "https:") {
          podcastMediaOrigins.add(parsed.origin);
        }
      } catch {
        // Ignora URL inválida sem quebrar headers
      }
    }
    const mediaSrcDirective = `media-src ${Array.from(podcastMediaOrigins).join(" ")}`;

    const extraImgOrigins = extraR2ImageHosts.map((host) => `https://${host}`);
    const imgSrcDirective = [
      "img-src 'self' data: blob: https://*.madebyaigames.work https://*.madebyai.work",
      ...extraImgOrigins,
      "https://images.unsplash.com https://*.steamstatic.com https://*.steampowered.com https://*.playstation.com https://*.xbox.com https://*.s-microsoft.com https://*.thesourcemediaassets.com https://*.nintendo.com https://*.nintendolife.com https://nintendoeverything.com https://*.nintendoeverything.com https://m.media-amazon.com https://images-na.ssl-images-amazon.com https://*.media-amazon.com https://*.kabum.com.br https://*.nuuvem.com https://*.epicgames.com https://media.rawg.io https://images.igdb.com https://pcgamer.com https://*.pcgamer.com https://*.futurecdn.net https://*.eurogamer.net https://*.gamesindustry.biz https://*.reedpopservices.com https://*.gnwcdn.com https://*.ign.com https://*.ignimgs.com https://*.gamespot.com https://*.polygon.com https://videogameschronicle.com https://*.videogameschronicle.com https://gematsu.com https://*.gematsu.com https://rockpapershotgun.com https://*.rockpapershotgun.com https://destructoid.com https://*.destructoid.com https://preview.redd.it https://i.redd.it https://external-preview.redd.it https://*.redd.it https://gamespress.com https://*.gamespress.com https://gamerpower.com https://*.gamerpower.com https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.gstatic.com https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com https://www.google.com https://www.google.com.br",
    ].join(" ");

    // Content Security Policy (CSP) estruturado para Next.js 15, Google AdSense, SafeFrame, CMP, Supabase, Google Fonts, CDNs parceiras e áudio R2
    const contentSecurityPolicy = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://pagead2.googlesyndication.com https://adservice.google.com https://www.googletagservices.com https://tpc.googlesyndication.com https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com https://partner.googleadservices.com https://securepubads.g.doubleclick.net https://googleads.g.doubleclick.net https://www.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fundingchoicesmessages.google.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      imgSrcDirective,
      mediaSrcDirective,
      "connect-src 'self' https://*.supabase.co https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com https://adservice.google.com https://csi.gstatic.com https://tpc.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://rawg.io https://api.rawg.io",
      "frame-src 'self' https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com https://pagead2.googlesyndication.com https://*.safeframe.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "upgrade-insecure-requests",
    ].join("; ");

    return [
      // Cabeçalhos dedicados para verificação de publicadores (Google AdSense / IAB Tech Lab)
      {
        source: "/ads.txt",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          {
            key: "Cache-Control",
            value: "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      // Cabeçalhos de Segurança HTTP Completos (Fase 1 Hardening)
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
        ],
      },
      // Edge Caching Otimizado para Notícias (Sustenta picos de +100k views com zero custo)
      {
        source: "/noticias/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "Cloudflare-CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
        ],
      },
      // Edge Caching para Feeds por Categoria
      {
        source: "/categoria/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "Cloudflare-CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
        ],
      },
      // Edge Caching para Hubs de Jogos
      {
        source: "/jogos/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "Cloudflare-CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
        ],
      },
      // Edge Caching para Páginas de Podcast
      {
        source: "/podcast/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
          {
            key: "Cloudflare-CDN-Cache-Control",
            value: "public, s-maxage=1800, stale-while-revalidate=86400",
          },
        ],
      },
      // Cache de Edge para Cards Editoriais do Instagram (4:5 JPEG)
      {
        source: "/api/social/instagram-card/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=86400, stale-while-revalidate=604800",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=86400, stale-while-revalidate=604800",
          },
          {
            key: "Cloudflare-CDN-Cache-Control",
            value: "public, s-maxage=86400, stale-while-revalidate=604800",
          },
        ],
      },
      // Métricas Públicas Sanitizadas com Cache de 5 minutos (CDN e Browser)
      {
        source: "/api/metrics/public",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=300, stale-while-revalidate=600",
          },
          {
            key: "CDN-Cache-Control",
            value: "public, s-maxage=300, stale-while-revalidate=600",
          },
        ],
      },
    ];
  },
};

export default nextConfig;

