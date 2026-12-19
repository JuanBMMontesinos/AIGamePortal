export const DEFAULT_TELEGRAM_URL = "https://t.me/MadeByAiGames";
export const DEFAULT_TELEGRAM_HANDLE = "@MadeByAiGames";

const BLOCKED_TELEGRAM_SEGMENTS = new Set([
  "aigameportal_noticias",
  "aigameportalbot",
  "share",
  "meucanal",
  "seu_canal",
  "canal_exemplo",
  "iv",
  "proxy",
  "socks",
  "addstickers",
]);

const BLOCKED_TELEGRAM_SUBSTRINGS = [
  "_example",
  "placeholder",
  "your-telegram",
  "seudominio",
];

const ALLOWED_TELEGRAM_HOSTS = new Set([
  "t.me",
  "www.t.me",
  "telegram.me",
  "www.telegram.me",
]);

const TELEGRAM_USERNAME_REGEX = /^[A-Za-z0-9_]{5,32}$/;
const TELEGRAM_INVITE_HASH_REGEX = /^[A-Za-z0-9_-]{8,}$/;

function isBlockedTelegramSegment(segment: string): boolean {
  const lower = segment.toLowerCase();
  if (BLOCKED_TELEGRAM_SEGMENTS.has(lower)) {
    return true;
  }
  return BLOCKED_TELEGRAM_SUBSTRINGS.some((substring) => lower.includes(substring));
}

/**
 * Normaliza e valida uma URL pública do Telegram (bot, canal público ou link de convite),
 * rejeitando handles obsoletos/placeholders ou domínios inválidos.
 */
export function resolveTelegramPublicUrl(rawUrl?: string | null): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return DEFAULT_TELEGRAM_URL;
  }

  if (trimmed.startsWith("@")) {
    const username = trimmed.slice(1);
    if (TELEGRAM_USERNAME_REGEX.test(username) && !isBlockedTelegramSegment(username)) {
      return `https://t.me/${username}`;
    }
    return DEFAULT_TELEGRAM_URL;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return DEFAULT_TELEGRAM_URL;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return DEFAULT_TELEGRAM_URL;
  }

  if (!ALLOWED_TELEGRAM_HOSTS.has(parsed.hostname.toLowerCase())) {
    return DEFAULT_TELEGRAM_URL;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return DEFAULT_TELEGRAM_URL;
  }

  if (isBlockedTelegramSegment(segments[0])) {
    return DEFAULT_TELEGRAM_URL;
  }

  if (segments.length === 1) {
    const target = segments[0];
    if (TELEGRAM_USERNAME_REGEX.test(target)) {
      return `https://t.me/${target}`;
    }
    if (target.startsWith("+") && TELEGRAM_INVITE_HASH_REGEX.test(target.slice(1))) {
      return `https://t.me/${target}`;
    }
    return DEFAULT_TELEGRAM_URL;
  }

  if (
    segments.length === 2 &&
    segments[0].toLowerCase() === "joinchat" &&
    TELEGRAM_INVITE_HASH_REGEX.test(segments[1])
  ) {
    return `https://t.me/joinchat/${segments[1]}`;
  }

  return DEFAULT_TELEGRAM_URL;
}

export interface ResolvedTelegramPublicLink {
  url: string;
  handle: string;
  name: string;
  badge: string;
  isBot: boolean;
}

/**
 * Deriva URL, handle, nome e badge coerentes para o destino público do Telegram.
 */
export function resolveTelegramPublicLink(rawUrl?: string | null): ResolvedTelegramPublicLink {
  const url = resolveTelegramPublicUrl(rawUrl);
  const target = url.slice("https://t.me/".length);

  if (target.startsWith("+") || target.toLowerCase().startsWith("joinchat/")) {
    return {
      url,
      handle: "Canal Oficial",
      name: "Telegram",
      badge: "Canal Oficial",
      isBot: false,
    };
  }

  const isBot = target.toLowerCase().endsWith("bot");
  return {
    url,
    handle: `@${target}`,
    name: isBot ? "Telegram Bot" : "Telegram",
    badge: isBot ? "Bot Oficial" : "Canal Oficial",
    isBot,
  };
}

const telegramLink = resolveTelegramPublicLink(process.env.NEXT_PUBLIC_TELEGRAM_URL);

export function resolveSpotifyPodcastUrl(rawUrl?: string | null): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return "/podcast";
  }

  const lower = trimmed.toLowerCase();
  if (lower.includes("placeholder") || lower.includes("_example")) {
    return "/podcast";
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "/podcast";
    if (parsed.hostname.toLowerCase() !== "open.spotify.com") return "/podcast";
    if (!/^\/(?:intl-[a-z-]+\/)?(?:show|episode)\/[A-Za-z0-9]+/i.test(parsed.pathname)) {
      return "/podcast";
    }
    return parsed.toString();
  } catch {
    return "/podcast";
  }
}

export interface SocialLink {
  id: "x" | "discord" | "youtube" | "telegram" | "instagram" | "facebook" | "spotify";
  name: string;
  handle: string;
  url: string;
  description: string;
  badge?: string;
  brandColor: string;
  hoverColorClass: string;
}

export const DEFAULT_DISCORD_INVITE_URL = "https://discord.gg/9DuYpkecY9";

export const SOCIAL_LINKS: Record<SocialLink["id"], SocialLink> = {
  x: {
    id: "x",
    name: "X (Twitter)",
    handle: "@MadeByAiGames",
    url: process.env.NEXT_PUBLIC_X_URL || "https://x.com/MadeByAiGames",
    description: "Cobertura em tempo real e breaking news",
    brandColor: "#000000",
    hoverColorClass: "hover:text-zinc-900 dark:hover:text-white hover:border-zinc-500",
  },
  discord: {
    id: "discord",
    name: "Discord",
    handle: "Comunidade VIP",
    url: process.env.NEXT_PUBLIC_DISCORD_URL?.trim() || DEFAULT_DISCORD_INVITE_URL,
    description: "Alertas de jogos grátis e chat gamer",
    badge: "Jogos Grátis",
    brandColor: "#5865F2",
    hoverColorClass: "hover:text-[#5865F2] hover:border-[#5865F2]/50",
  },
  youtube: {
    id: "youtube",
    name: "YouTube",
    handle: "@madebyaigames",
    url: process.env.NEXT_PUBLIC_YOUTUBE_URL || "https://www.youtube.com/@madebyaigames",
    description: "Trailers, gameplays e resumos em vídeo",
    brandColor: "#FF0000",
    hoverColorClass: "hover:text-[#FF0000] hover:border-[#FF0000]/50",
  },
  telegram: {
    id: "telegram",
    name: telegramLink.name,
    handle: telegramLink.handle,
    url: telegramLink.url,
    description: "Alertas instantâneos no celular",
    badge: telegramLink.badge,
    brandColor: "#229ED9",
    hoverColorClass: "hover:text-[#229ED9] hover:border-[#229ED9]/50",
  },
  instagram: {
    id: "instagram",
    name: "Instagram",
    handle: "@madebyaigames",
    url: process.env.NEXT_PUBLIC_INSTAGRAM_URL || "https://www.instagram.com/madebyaigames/",
    description: "Destaques visuais e bastidores gamer",
    brandColor: "#E1306C",
    hoverColorClass: "hover:text-[#E1306C] hover:border-[#E1306C]/50",
  },
  facebook: {
    id: "facebook",
    name: "Facebook",
    handle: "@madebyaigames",
    url: process.env.NEXT_PUBLIC_FACEBOOK_URL || "https://www.facebook.com/madebyaigames/",
    description: "Notícias e discussões na página oficial",
    brandColor: "#1877F2",
    hoverColorClass: "hover:text-[#1877F2] hover:border-[#1877F2]/50",
  },
  spotify: {
    id: "spotify",
    name: "Spotify Podcast",
    handle: "Boletim Diário",
    url: resolveSpotifyPodcastUrl(process.env.NEXT_PUBLIC_SPOTIFY_PODCAST_URL),
    description: "Resumo diário em áudio das notícias gamer",
    badge: "Podcast",
    brandColor: "#1DB954",
    hoverColorClass: "hover:text-[#1DB954] hover:border-[#1DB954]/50",
  },
};

export const SOCIAL_LINKS_ARRAY: SocialLink[] = Object.values(SOCIAL_LINKS);
