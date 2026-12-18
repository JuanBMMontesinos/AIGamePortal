import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isValidAdsenseSlotId } from "../components/AdBanner";
import { Pagination } from "../components/pagination";
import { EDITORIAL_CONTACT_EMAIL, EDITORIAL_RESPONSIBLE_NAME } from "../lib/constants/contact";
import { computeHomeFeedPagination, HOME_GRID_PAGE_SIZE } from "../lib/data/api";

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
