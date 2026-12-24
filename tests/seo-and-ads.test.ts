import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isValidAdsenseSlotId } from "../components/AdBanner";
import { Pagination } from "../components/pagination";
import { EDITORIAL_CONTACT_EMAIL, EDITORIAL_RESPONSIBLE_NAME } from "../lib/constants/contact";
import {
  ADSENSE_ADS_TXT_LINE,
  DEFAULT_ADSENSE_CLIENT_ID,
  getAdsenseScriptSrc,
  normalizeAdsenseClientId,
  resolveAdsenseClientId,
} from "../lib/config/adsense";
import {
  CONSENT_STORAGE_KEY,
  buildConsentBootstrapScript,
} from "../lib/config/consent";
import {
  DEFAULT_MIN_EDITORIAL_WORDS,
  countEditorialWords,
  evaluateArticleDepth,
  resolvePostPublishStatus,
} from "../lib/utils/markdown-sanitizer";
import { computeHomeFeedPagination, HOME_GRID_PAGE_SIZE } from "../lib/data/api";
import robots from "../app/robots";

const ROOT = path.resolve(__dirname, "..");

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("SEO, AdSense, Consent Mode v2, institutional compliance & depth gate regressions", () => {
  it("provides a valid public/ads.txt matching AdSense publisher ID", () => {
    const adsPath = path.join(ROOT, "public", "ads.txt");
    expect(fs.existsSync(adsPath)).toBe(true);
    const content = fs.readFileSync(adsPath, "utf-8");
    expect(content.trim()).toBe(ADSENSE_ADS_TXT_LINE);
    expect(content).toContain("google.com, pub-5055819087281911, DIRECT, f08c47fec0942fa0");
  });

  it("strictly validates and normalizes AdSense publisher IDs while rejecting placeholders and customer IDs", () => {
    expect(normalizeAdsenseClientId("ca-pub-5055819087281911")).toBe("ca-pub-5055819087281911");
    expect(normalizeAdsenseClientId("pub-5055819087281911")).toBe("ca-pub-5055819087281911");
    expect(normalizeAdsenseClientId("5055819087281911")).toBe("ca-pub-5055819087281911");
    expect(normalizeAdsenseClientId("  CA-PUB-5055819087281911  ")).toBe("ca-pub-5055819087281911");

    // Rejeita placeholders e Customer ID de 10 dígitos
    expect(normalizeAdsenseClientId("ca-pub-XXXXXXXXXXXXXXXX")).toBeNull();
    expect(normalizeAdsenseClientId("3781269196")).toBeNull();
    expect(normalizeAdsenseClientId("ca-pub-3781269196")).toBeNull();
    expect(normalizeAdsenseClientId("1234567890123456")).toBeNull();
    expect(normalizeAdsenseClientId("0000000000000000")).toBeNull();
    expect(normalizeAdsenseClientId("1111111111111111")).toBeNull();
    expect(normalizeAdsenseClientId("")).toBeNull();
    expect(normalizeAdsenseClientId(null)).toBeNull();

    expect(resolveAdsenseClientId("ca-pub-XXXXXXXXXXXXXXXX")).toBe(DEFAULT_ADSENSE_CLIENT_ID);
    expect(resolveAdsenseClientId("3781269196")).toBe(DEFAULT_ADSENSE_CLIENT_ID);
    expect(resolveAdsenseClientId(null)).toBe(DEFAULT_ADSENSE_CLIENT_ID);
    expect(getAdsenseScriptSrc(null)).toBe(
      "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5055819087281911"
    );
  });

  it("rejects fake placeholder AdSense slots and accepts real numeric slot IDs", () => {
    expect(isValidAdsenseSlotId("1234567890")).toBe(false);
    expect(isValidAdsenseSlotId("1234567891")).toBe(false);
    expect(isValidAdsenseSlotId("0000000000")).toBe(false);
    expect(isValidAdsenseSlotId("")).toBe(false);
    expect(isValidAdsenseSlotId("abc12345")).toBe(false);
    expect(isValidAdsenseSlotId("9876543210")).toBe(true);
  });

  it("keeps public UI free of legacy fake emails, internal SEO jargon, and 'Anti-Alucinação' claims", () => {
    expect(EDITORIAL_CONTACT_EMAIL).toBe("madebyaigames@gmail.com");
    expect(EDITORIAL_RESPONSIBLE_NAME).toBe("Juan Montesinos");

    const targets = [
      ...collectSourceFiles(path.join(ROOT, "app")),
      ...collectSourceFiles(path.join(ROOT, "components")),
    ];

    const forbidden = [
      "madebyaigames.com",
      "SEO de Cauda Longa",
      "SEO Long-Tail",
      "Anti-Alucinação",
    ];

    for (const file of targets) {
      const content = fs.readFileSync(file, "utf-8");
      for (const term of forbidden) {
        expect(content, `Forbidden term "${term}" found in ${file}`).not.toContain(term);
      }
    }
  });

  it("renders dedicated /pagina/N links for Home pagination when pagePathPrefix is set", () => {
    const html = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 2,
        totalPages: 5,
        baseUrl: "/",
        pagePathPrefix: "/pagina",
      })
    );
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/pagina/3"');
    expect(html).not.toContain("?page=");
  });

  it("isolates adsbygoogle.js inside app/(editorial)/layout.tsx while keeping account meta and Consent Mode v2 in app/layout.tsx", () => {
    const rootLayoutSrc = fs.readFileSync(path.join(ROOT, "app", "layout.tsx"), "utf-8");
    const editorialLayoutSrc = fs.readFileSync(
      path.join(ROOT, "app", "(editorial)", "layout.tsx"),
      "utf-8"
    );

    expect(rootLayoutSrc).toContain('"google-adsense-account": ADSENSE_CLIENT_ID');
    expect(rootLayoutSrc).toContain("resolveAdsenseClientId()");
    expect(rootLayoutSrc).toContain("buildConsentBootstrapScript()");
    expect(rootLayoutSrc).toContain('id="consent-mode-bootstrap"');
    expect(rootLayoutSrc).not.toContain("pagead2.googlesyndication.com/pagead/js/adsbygoogle.js");

    expect(editorialLayoutSrc).toContain("getAdsenseScriptSrc()");
    expect(editorialLayoutSrc).toContain('crossOrigin="anonymous"');

    // Non-editorial routes remain outside app/(editorial)
    expect(fs.existsSync(path.join(ROOT, "app", "admin", "layout.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "app", "busca", "page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "app", "newsletter", "confirm", "page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "app", "(editorial)", "admin"))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, "app", "(editorial)", "busca"))).toBe(false);
  });

  it("builds a valid synchronous Google Consent Mode v2 bootstrap script", () => {
    const script = buildConsentBootstrapScript();
    expect(script).toContain(CONSENT_STORAGE_KEY);
    expect(script).toContain("'consent','default'");
    expect(script).toContain("ad_storage");
    expect(script).toContain("ad_user_data");
    expect(script).toContain("ad_personalization");
    expect(script).toContain("analytics_storage");
    expect(script).toContain("requestNonPersonalizedAds");
  });

  it("configures AdSense SafeFrame/CMP CSP domains and /ads.txt text/plain headers in next.config.ts", () => {
    const nextConfigSrc = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf-8");
    expect(nextConfigSrc).toContain("https://*.safeframe.googlesyndication.com");
    expect(nextConfigSrc).toContain("https://ep2.adtrafficquality.google");
    expect(nextConfigSrc).toContain("https://fundingchoicesmessages.google.com");
    expect(nextConfigSrc).toContain("https://csi.gstatic.com");
    expect(nextConfigSrc).toContain('source: "/ads.txt"');
    expect(nextConfigSrc).toContain("text/plain; charset=utf-8");
  });

  it("provides /sobre, /contato, mandatory AdSense disclosures in /privacidade, and navigation links", () => {
    const sobrePath = path.join(ROOT, "app", "(editorial)", "sobre", "page.tsx");
    const contatoPath = path.join(ROOT, "app", "(editorial)", "contato", "page.tsx");
    const privacidadePath = path.join(ROOT, "app", "(editorial)", "privacidade", "page.tsx");
    const headerSrc = fs.readFileSync(path.join(ROOT, "components", "header.tsx"), "utf-8");
    const footerSrc = fs.readFileSync(path.join(ROOT, "components", "footer.tsx"), "utf-8");

    expect(fs.existsSync(sobrePath)).toBe(true);
    expect(fs.existsSync(contatoPath)).toBe(true);

    const privacidadeSrc = fs.readFileSync(privacidadePath, "utf-8");
    expect(privacidadeSrc).toContain("https://adssettings.google.com");
    expect(privacidadeSrc).toContain("https://policies.google.com/technologies/partner-sites");
    expect(privacidadeSrc).toContain("https://www.aboutads.info/choices/");
    expect(privacidadeSrc).toContain("EDITORIAL_CONTACT_EMAIL");

    expect(headerSrc).toContain('href="/sobre"');
    expect(headerSrc).toContain('href="/contato"');
    expect(footerSrc).toContain('href="/sobre"');
    expect(footerSrc).toContain('href="/contato"');
  });

  it("allows Mediapartners-Google and Google-Display-Ads-Bot in robots.ts while preserving wildcard rules[0]", () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    expect(rules[0]?.userAgent).toBe("*");
    expect(rules[0]?.disallow).toEqual(["/api/", "/admin/", "/newsletter/"]);
    expect(rules.some((r) => r?.userAgent === "Mediapartners-Google")).toBe(true);
    expect(rules.some((r) => r?.userAgent === "Google-Display-Ads-Bot")).toBe(true);
  });

  it("evaluates editorial word depth and holds thin articles as draft even when PUBLISH_MODE is published", () => {
    expect(DEFAULT_MIN_EDITORIAL_WORDS).toBe(400);

    const shortMarkdown = `
## Resumo rápido

| Campo | Valor |
| --- | --- |
| Plataforma | PS5 |

Confira mais detalhes em https://example.com/noticias/jogo-novo com [link oficial](https://example.com).
`;
    expect(countEditorialWords(shortMarkdown)).toBeLessThan(30);
    const shortEval = evaluateArticleDepth(shortMarkdown, 400);
    expect(shortEval.meetsDepth).toBe(false);
    expect(resolvePostPublishStatus("published", shortEval.meetsDepth)).toEqual({
      status: "draft",
      heldForDepth: true,
    });
    expect(resolvePostPublishStatus("draft", shortEval.meetsDepth)).toEqual({
      status: "draft",
      heldForDepth: false,
    });

    const richMarkdown = Array.from(
      { length: 430 },
      (_, idx) => `palavra${idx}`
    ).join(" ");
    const richEval = evaluateArticleDepth(richMarkdown, 400);
    expect(richEval.wordCount).toBe(430);
    expect(richEval.meetsDepth).toBe(true);
    expect(resolvePostPublishStatus("published", richEval.meetsDepth)).toEqual({
      status: "published",
      heldForDepth: false,
    });
  });

  it("computes hero-aware home feed pagination windows in exact even grid pairs", () => {
    expect(HOME_GRID_PAGE_SIZE % 2).toBe(0);
    expect(HOME_GRID_PAGE_SIZE).toBe(14);

    const p1 = computeHomeFeedPagination(1, 889);
    expect(p1).toEqual({
      safePage: 1,
      safeGridSize: 14,
      offset: 0,
      fetchCount: 15,
      totalPages: 64,
    });

    const p2 = computeHomeFeedPagination(2, 889);
    expect(p2).toEqual({
      safePage: 2,
      safeGridSize: 14,
      offset: 15,
      fetchCount: 14,
      totalPages: 64,
    });

    const p3 = computeHomeFeedPagination(3, 889);
    expect(p3).toEqual({
      safePage: 3,
      safeGridSize: 14,
      offset: 29,
      fetchCount: 14,
      totalPages: 64,
    });

    expect(computeHomeFeedPagination(1, 15).totalPages).toBe(1);
    expect(computeHomeFeedPagination(1, 16).totalPages).toBe(2);
  });
});
