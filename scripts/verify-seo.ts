import fs from "node:fs";
import path from "node:path";
import { GET as getNewsSitemap } from "../app/news-sitemap.xml/route";
import { GET as getRssFeed } from "../app/feed.xml/route";
import sitemap from "../app/sitemap";
import robots from "../app/robots";
import { generateMetadata } from "../app/(editorial)/noticias/[slug]/page";
import { buildNewsArticleGraph } from "../lib/seo/structured-data";
import { MOCK_POSTS } from "../lib/data/mock-news";
import {
  getSiteDomain,
  getSiteUrl,
  isUnconfirmedPlaceholder,
  sanitizeMetadataText,
  sanitizePlatformTags,
} from "../lib/utils";
import { sanitizeDiscoverTitle } from "./sync-news";

async function verify() {
  console.log("=== 0. TESTANDO FALLBACK CANÔNICO (madebyaigames.work) ===");
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  const fallbackUrl = getSiteUrl();
  if (fallbackUrl !== "https://madebyaigames.work") {
    throw new Error(`Fallback de getSiteUrl() deveria ser https://madebyaigames.work, recebeu: ${fallbackUrl}`);
  }
  const fallbackDomain = getSiteDomain();
  if (fallbackDomain !== "madebyaigames.work") {
    throw new Error(`Fallback de getSiteDomain() deveria ser madebyaigames.work, recebeu: ${fallbackDomain}`);
  }
  console.log(`✓ Fallback getSiteUrl() / getSiteDomain() verificado: ${fallbackUrl} (${fallbackDomain})`);
  if (prevSiteUrl !== undefined) {
    process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  }

  console.log("\n=== 1. TESTANDO ROBOTS.TS ===");
  const robotsConfig = robots();
  console.log("Robots sitemaps:", robotsConfig.sitemap);
  if (!Array.isArray(robotsConfig.sitemap) || robotsConfig.sitemap.length !== 2) {
    throw new Error("Robots sitemap configuration is invalid");
  }
  const rulesList = Array.isArray(robotsConfig.rules) ? robotsConfig.rules : [robotsConfig.rules];
  const rules = rulesList[0];
  const disallowList = Array.isArray(rules?.disallow) ? rules.disallow : [rules?.disallow];
  if (!disallowList.includes("/api/") || !disallowList.includes("/admin/")) {
    throw new Error(`Robots disallow deve conter /api/ e /admin/, recebeu: ${JSON.stringify(disallowList)}`);
  }
  const hasMediapartners = rulesList.some((r) => r?.userAgent === "Mediapartners-Google");
  if (!hasMediapartners) {
    throw new Error("Robots.ts deve liberar explicitamente o crawler Mediapartners-Google.");
  }
  console.log("✓ Robots.ts configurado com sitemaps, Mediapartners-Google e disallow /api/ + /admin/.");

  console.log("\n=== 2. TESTANDO LAYOUT.TSX E (EDITORIAL)/LAYOUT.TSX METADATA ===");
  const layoutSource = fs.readFileSync(path.join(process.cwd(), "app", "layout.tsx"), "utf8");
  const editorialLayoutSource = fs.readFileSync(
    path.join(process.cwd(), "app", "(editorial)", "layout.tsx"),
    "utf8"
  );
  const requiredLayoutPatterns = [
    /["']max-image-preview["']\s*:\s*["']large["']/,
    /["']max-snippet["']\s*:\s*-1/,
    /googleBot\s*:\s*\{/,
    /["']application\/rss\+xml["']\s*:/,
    /["']google-adsense-account["']\s*:/,
    /buildConsentBootstrapScript/,
  ];
  for (const pattern of requiredLayoutPatterns) {
    if (!pattern.test(layoutSource)) {
      throw new Error(`Pattern obrigatório ausente em app/layout.tsx: ${pattern}`);
    }
  }
  if (!editorialLayoutSource.includes("getAdsenseScriptSrc()")) {
    throw new Error("app/(editorial)/layout.tsx deve injetar getAdsenseScriptSrc().");
  }
  console.log("✓ app/layout.tsx e app/(editorial)/layout.tsx validados (Discover, RSS, Consent Mode v2 e AdSense isolado).");

  console.log("\n=== 3. TESTANDO SITEMAP.TS (PADRÃO) ===");
  const sitemapEntries = await sitemap();
  console.log(`Total de URLs no sitemap: ${sitemapEntries.length}`);
  const expectedBase = getSiteUrl();
  const homeEntry = sitemapEntries.find((e) => e.url === expectedBase || e.url === `${expectedBase}/`);
  const sobreEntry = sitemapEntries.find((e) => e.url === `${expectedBase}/sobre`);
  const contatoEntry = sitemapEntries.find((e) => e.url === `${expectedBase}/contato`);
  const newsEntries = sitemapEntries.filter((e) => e.url.includes("/noticias/"));
  const catEntries = sitemapEntries.filter((e) => e.url.includes("/categoria/"));
  console.log(`- Notícias indexadas: ${newsEntries.length}`);
  console.log(`- Categorias indexadas: ${catEntries.length}`);
  console.log(`- Home priority: ${homeEntry?.priority}, freq: ${homeEntry?.changeFrequency}`);
  if (!homeEntry || !homeEntry.lastModified) {
    throw new Error(`Home entry ausente ou sem lastModified no sitemap para ${expectedBase}`);
  }
  if (!sobreEntry || !contatoEntry) {
    throw new Error("Rotas institucionais /sobre e /contato devem constar no sitemap.ts");
  }
  if (newsEntries.length === 0 || catEntries.length === 0) {
    throw new Error("Sitemap.ts não retornou matérias ou categorias");
  }
  console.log("✓ Sitemap.ts funcionando perfeitamente.");

  console.log("\n=== 4. TESTANDO GOOGLE NEWS SITEMAP XML ===");
  const newsRes = await getNewsSitemap();
  const xml = await newsRes.text();
  console.log("Header Content-Type:", newsRes.headers.get("content-type"));
  if (!xml.includes('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"')) {
    throw new Error("Namespace do Google News ausente!");
  }
  if (xml.includes("<url>")) {
    if (!xml.includes("<news:publication>") || !xml.includes("<news:language>pt</news:language>")) {
      throw new Error("Tags estruturais do Google News ausentes ou com idioma diferente de 'pt'!");
    }
    if (!xml.includes("<news:title>")) {
      throw new Error("Tag news:title ausente!");
    }
    if (!/-03:00<\/news:publication_date>/.test(xml)) {
      throw new Error("Tag news:publication_date deve incluir fuso horário -03:00!");
    }
  }
  console.log("✓ Google News Sitemap XML validado com conformidade (<news:language>pt</news:language> e -03:00).");

  console.log("\n=== 5. TESTANDO RSS FEED (/feed.xml) ===");
  const rssRes = await getRssFeed();
  if (rssRes.status !== 200) {
    throw new Error(`RSS /feed.xml retornou status ${rssRes.status}`);
  }
  const rssContentType = rssRes.headers.get("content-type") || "";
  if (!rssContentType.includes("application/rss+xml")) {
    throw new Error(`Content-Type inválido para /feed.xml: ${rssContentType}`);
  }
  const rssXml = await rssRes.text();
  for (const marker of ["<rss version=\"2.0\"", "<atom:link", "<item>", "<content:encoded>", "<media:content"]) {
    if (!rssXml.includes(marker)) {
      throw new Error(`Elemento obrigatório ausente em /feed.xml: ${marker}`);
    }
  }
  console.log("✓ RSS Feed /feed.xml validado com 100% de conformidade.");

  console.log("\n=== 6. TESTANDO GENERATEMETADATA EM NOTICIAS/[SLUG] ===");
  const metadata = await generateMetadata({
    params: Promise.resolve({ slug: "ghost-of-yotei-gameplay-ps5-pro-combate" }),
  });
  console.log("Title:", metadata.title);
  const robotsInfo = metadata.robots as any;
  if (!robotsInfo || robotsInfo["max-image-preview"] !== "large") {
    throw new Error("Metatag max-image-preview: large ausente em robots!");
  }
  const ogInfo = metadata.openGraph as any;
  if (!ogInfo?.title || !ogInfo?.images?.length || !String(ogInfo.publishedTime).endsWith("-03:00")) {
    throw new Error(`OpenGraph dinâmico inválido: ${JSON.stringify(ogInfo)}`);
  }
  console.log("✓ Metadata robots (max-image-preview: large) e OpenGraph dinâmico (-03:00) validados.");

  console.log("\n=== 7. TESTANDO JSON-LD NEWSARTICLE ===");
  const graph = buildNewsArticleGraph(MOCK_POSTS[0], expectedBase);
  const newsNode = graph["@graph"][0] as any;
  if (newsNode["@type"] !== "NewsArticle") {
    throw new Error("Node principal do grafo JSON-LD não é NewsArticle");
  }
  if (!newsNode.headline || !Array.isArray(newsNode.image) || newsNode.image.length === 0) {
    throw new Error("NewsArticle sem headline ou image");
  }
  if (!String(newsNode.datePublished).endsWith("-03:00") || !String(newsNode.dateModified).endsWith("-03:00")) {
    throw new Error(`Datas do NewsArticle sem fuso -03:00: ${newsNode.datePublished} / ${newsNode.dateModified}`);
  }
  if (newsNode.author?.url !== `${expectedBase}/transparencia-editorial`) {
    throw new Error(`Author URL incorreta no NewsArticle: ${newsNode.author?.url}`);
  }
  if (newsNode.publisher?.logo?.width !== 600 || newsNode.publisher?.logo?.height !== 60) {
    throw new Error("Logo do publisher diferente de 600x60");
  }
  console.log("✓ Schema NewsArticle validado com headline, image, ISO -03:00, author e publisher.");

  console.log("\n=== 8. TESTANDO SANITIZE_DISCOVER_TITLE ===");
  const cases: Array<[string, string]> = [
    ["RUMOR: Resident Evil 9 terá mundo aberto em 2026", "Resident Evil 9 terá mundo aberto em 2026"],
    ["VAZAMENTO: Novo Nintendo Direct acontece na quinta-feira", "Novo Nintendo Direct acontece na quinta-feira"],
    ["[RUMOR] - PlayStation 6 pode chegar com novo chip AMD", "PlayStation 6 pode chegar com novo chip AMD"],
  ];
  for (const [input, expected] of cases) {
    const actual = sanitizeDiscoverTitle(input);
    if (actual !== expected) {
      throw new Error(`sanitizeDiscoverTitle("${input}") retornou "${actual}", esperado "${expected}"`);
    }
  }
  console.log("✓ sanitizeDiscoverTitle removeu todos os prefixos de rumor/vazamento.");

  console.log("\n=== 9. TESTANDO SANITIZAÇÃO DE METADADOS E PLATAFORMAS ===");
  if (
    !isUnconfirmedPlaceholder("Informação ainda não confirmada oficialmente pelo estúdio/distribuidora.") ||
    !isUnconfirmedPlaceholder("Não divulgada oficialmente") ||
    !isUnconfirmedPlaceholder("N/A") ||
    isUnconfirmedPlaceholder("PlayStation 5")
  ) {
    throw new Error("isUnconfirmedPlaceholder falhou na detecção de placeholders!");
  }
  if (
    sanitizeMetadataText("Informação ainda não confirmada oficialmente pelo estúdio/distribuidora.", "—") !== "—" ||
    sanitizeMetadataText("2026-11-19") !== "2026-11-19"
  ) {
    throw new Error("sanitizeMetadataText falhou!");
  }
  const cleanPlatforms = sanitizePlatformTags([
    "PlayStation 5",
    "Informação ainda não confirmada oficialmente pelo estúdio/distribuidora.",
    "pc",
    "PC",
    "Xbox Series X|S",
    "Uma frase muito longa explicando que ainda não há confirmação oficial",
  ]);
  if (
    cleanPlatforms.length !== 3 ||
    cleanPlatforms[0] !== "PlayStation 5" ||
    cleanPlatforms[1] !== "pc" ||
    cleanPlatforms[2] !== "Xbox Series X|S"
  ) {
    throw new Error(`sanitizePlatformTags retornou resultado inesperado: ${JSON.stringify(cleanPlatforms)}`);
  }
  console.log("✓ Helpers de sanitização de metadados e plataformas validados.");

  console.log("\nTODOS OS TESTES DE SEO FORAM CONCLUÍDOS COM SUCESSO!");
}

verify().catch((err) => {
  console.error("Erro na validação:", err);
  process.exit(1);
});
