import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_TELEGRAM_HANDLE,
  DEFAULT_TELEGRAM_URL,
  SOCIAL_LINKS,
  resolveTelegramPublicLink,
  resolveTelegramPublicUrl,
} from "@/lib/constants/socials";
import { resolveTelegramCredentials } from "@/lib/data/social-admin";

const ORIGINAL_TELEGRAM_ENV = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  TELEGRAM_CHANNEL_ID: process.env.TELEGRAM_CHANNEL_ID,
};

function restoreTelegramEnv() {
  for (const [key, value] of Object.entries(ORIGINAL_TELEGRAM_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

describe("Telegram Access & Single Source of Truth", () => {
  afterEach(() => {
    restoreTelegramEnv();
  });

  describe("resolveTelegramPublicUrl & resolveTelegramPublicLink", () => {
    it("faz fallback para o canal oficial @MadeByAiGames quando a URL está vazia ou ausente", () => {
      expect(resolveTelegramPublicUrl()).toBe(DEFAULT_TELEGRAM_URL);
      expect(resolveTelegramPublicUrl("")).toBe(DEFAULT_TELEGRAM_URL);
      expect(resolveTelegramPublicUrl("   ")).toBe(DEFAULT_TELEGRAM_URL);

      expect(resolveTelegramPublicLink(undefined)).toEqual({
        url: DEFAULT_TELEGRAM_URL,
        handle: DEFAULT_TELEGRAM_HANDLE,
        name: "Telegram",
        badge: "Canal Oficial",
        isBot: false,
      });

      expect(SOCIAL_LINKS.telegram.url).toBe("https://t.me/MadeByAiGames");
      expect(SOCIAL_LINKS.telegram.handle).toBe("@MadeByAiGames");
      expect(SOCIAL_LINKS.telegram.name).toBe("Telegram");
      expect(SOCIAL_LINKS.telegram.badge).toBe("Canal Oficial");
    });

    it("rejeita handles obsoletos e placeholders legados com fallback para o canal oficial", () => {
      const legacyOrPlaceholderValues = [
        "https://t.me/aigameportal_noticias",
        "https://t.me/AIGamePortal_Noticias/",
        "@aigameportal_noticias",
        "https://t.me/aigameportalbot",
        "https://t.me/seu_canal_telegram_example",
        "https://t.me/meucanal",
        "https://t.me/canal_exemplo",
      ];

      for (const candidate of legacyOrPlaceholderValues) {
        expect(resolveTelegramPublicUrl(candidate)).toBe(DEFAULT_TELEGRAM_URL);
        expect(resolveTelegramPublicLink(candidate)).toEqual({
          url: DEFAULT_TELEGRAM_URL,
          handle: DEFAULT_TELEGRAM_HANDLE,
          name: "Telegram",
          badge: "Canal Oficial",
          isBot: false,
        });
      }
    });

    it("rejeita URLs maliciosas, domínios externos e endpoints utilitários do Telegram", () => {
      const invalidUrls = [
        "javascript:alert(1)",
        "https://evil.com/MadeByAiGamesBot",
        "https://t.me/share/url?url=https://madebyaigames.work",
        "https://t.me/",
        "https://t.me/MadeByAiGamesBot/extra",
        "ftp://t.me/MadeByAiGamesBot",
        "@ab",
      ];

      for (const candidate of invalidUrls) {
        expect(resolveTelegramPublicUrl(candidate)).toBe(DEFAULT_TELEGRAM_URL);
      }
    });

    it("normaliza links válidos de bot, canal público e convites privados", () => {
      expect(resolveTelegramPublicLink("https://t.me/MadeByAiGamesBot")).toEqual({
        url: "https://t.me/MadeByAiGamesBot",
        handle: "@MadeByAiGamesBot",
        name: "Telegram Bot",
        badge: "Bot Oficial",
        isBot: true,
      });

      expect(resolveTelegramPublicLink("@MadeByAiGamesBot")).toEqual({
        url: "https://t.me/MadeByAiGamesBot",
        handle: "@MadeByAiGamesBot",
        name: "Telegram Bot",
        badge: "Bot Oficial",
        isBot: true,
      });

      expect(resolveTelegramPublicLink("https://telegram.me/MadeByAiGamesBot/")).toEqual({
        url: "https://t.me/MadeByAiGamesBot",
        handle: "@MadeByAiGamesBot",
        name: "Telegram Bot",
        badge: "Bot Oficial",
        isBot: true,
      });

      expect(resolveTelegramPublicLink("https://t.me/MadeByAiGames")).toEqual({
        url: "https://t.me/MadeByAiGames",
        handle: "@MadeByAiGames",
        name: "Telegram",
        badge: "Canal Oficial",
        isBot: false,
      });

      expect(resolveTelegramPublicLink("https://t.me/+AbCdEfGh1234")).toEqual({
        url: "https://t.me/+AbCdEfGh1234",
        handle: "Canal Oficial",
        name: "Telegram",
        badge: "Canal Oficial",
        isBot: false,
      });

      expect(resolveTelegramPublicLink("https://t.me/joinchat/AbCdEfGh1234")).toEqual({
        url: "https://t.me/joinchat/AbCdEfGh1234",
        handle: "Canal Oficial",
        name: "Telegram",
        badge: "Canal Oficial",
        isBot: false,
      });
    });
  });

  describe("resolveTelegramCredentials", () => {
    it("rejeita TELEGRAM_CHAT_ID legado (@aigameportal_noticias) e usa fallback válido de TELEGRAM_CHANNEL_ID", () => {
      process.env.TELEGRAM_BOT_TOKEN = "12345678:mock_telegram_bot_token_123456789012345";
      process.env.TELEGRAM_CHAT_ID = "@aigameportal_noticias";
      process.env.TELEGRAM_CHANNEL_ID = "1003831816";

      const resolved = resolveTelegramCredentials();
      expect(resolved.isConfigured).toBe(true);
      expect(resolved.chatId).toBe("1003831816");
      expect(resolved.chatIdSource).toBe("TELEGRAM_CHANNEL_ID");
      expect(resolved.missingFields).toEqual([]);
    });

    it("marca como não configurado quando TELEGRAM_CHAT_ID e TELEGRAM_CHANNEL_ID são placeholders", () => {
      process.env.TELEGRAM_BOT_TOKEN = "12345678:mock_telegram_bot_token_123456789012345";
      process.env.TELEGRAM_CHAT_ID = "@aigameportal_noticias";
      process.env.TELEGRAM_CHANNEL_ID = "@seu_canal_telegram_example";

      const resolved = resolveTelegramCredentials();
      expect(resolved.isConfigured).toBe(false);
      expect(resolved.chatId).toBeNull();
      expect(resolved.chatIdSource).toBe("none");
      expect(resolved.missingFields).toContain("TELEGRAM_CHAT_ID/TELEGRAM_CHANNEL_ID");
    });

    it("aceita IDs numéricos positivos, negativos de supergrupo/canal e usernames reais", () => {
      process.env.TELEGRAM_BOT_TOKEN = "12345678:mock_telegram_bot_token_123456789012345";
      delete process.env.TELEGRAM_CHANNEL_ID;

      for (const validId of ["1003831816", "-100999888777", "@MadeByAiGames"]) {
        process.env.TELEGRAM_CHAT_ID = validId;
        const resolved = resolveTelegramCredentials();
        expect(resolved.isConfigured).toBe(true);
        expect(resolved.chatId).toBe(validId);
        expect(resolved.chatIdSource).toBe("TELEGRAM_CHAT_ID");
      }
    });
  });

  describe("Regressão de código-fonte e configuração", () => {
    it("AdBanner.tsx consome exclusivamente SOCIAL_LINKS.telegram.url sem ler NEXT_PUBLIC_TELEGRAM_URL direto", () => {
      const adBannerPath = path.resolve(process.cwd(), "components", "AdBanner.tsx");
      const content = fs.readFileSync(adBannerPath, "utf8");

      expect(content).not.toContain("NEXT_PUBLIC_TELEGRAM_URL");
      expect(content).toContain("SOCIAL_LINKS.telegram.url");
    });

    it(".env.example não contém referência obsoleta a aigameportal_noticias", () => {
      const envExamplePath = path.resolve(process.cwd(), ".env.example");
      const content = fs.readFileSync(envExamplePath, "utf8");

      expect(content.toLowerCase()).not.toContain("aigameportal_noticias");
    });
  });
});
