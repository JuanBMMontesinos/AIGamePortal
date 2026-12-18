import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isValidAdsenseSlotId } from "../components/AdBanner";
import { Pagination } from "../components/pagination";
import { EDITORIAL_CONTACT_EMAIL, EDITORIAL_RESPONSIBLE_NAME } from "../lib/constants/contact";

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

describe("SEO, ads.txt, editorial copy & pagination regressions", () => {
  it("provides a valid public/ads.txt matching AdSense publisher ID", () => {
    const adsPath = path.join(ROOT, "public", "ads.txt");
    expect(fs.existsSync(adsPath)).toBe(true);
    const content = fs.readFileSync(adsPath, "utf-8");
    expect(content).toContain("google.com, pub-5055819087281911, DIRECT, f08c47fec0942fa0");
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

  it("exposes google-adsense-account meta and head verification script in app/layout.tsx", async () => {
    const layoutPath = path.join(ROOT, "app", "layout.tsx");
    const layoutSrc = fs.readFileSync(layoutPath, "utf-8");
    expect(layoutSrc).toContain('"google-adsense-account": ADSENSE_CLIENT_ID');
    expect(layoutSrc).toContain("<head>");
    expect(layoutSrc).toContain("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}");
    expect(layoutSrc).toContain("ca-pub-5055819087281911");
  });
});
