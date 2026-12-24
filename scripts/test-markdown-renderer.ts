/**
 * Testes isolados para o ecossistema de renderização Markdown do portal:
 * - Parser estrutural de blocos (`lib/utils/markdown-blocks.ts`)
 * - Renderizador (`components/markdown-content.tsx` via react-dom/server)
 * - Divisor de anúncios (`lib/utils/content-parser.tsx`)
 * - Integração segura com links afiliados (`lib/services/affiliate-matcher.ts`)
 * - Sanitização XSS/SSRF (`sanitizeHref`, `isValidImageUrl`)
 *
 * Zero chamadas de rede ou banco de dados.
 */

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownContent, sanitizeHref } from "../components/markdown-content";
import {
  isTableSeparatorLine,
  parseMarkdownBlocks,
  splitTableCells,
} from "../lib/utils/markdown-blocks";
import { ParsedArticleContent, splitContentForMidArticleAd } from "../lib/utils/content-parser";
import { injectAffiliateLinks } from "../lib/services/affiliate-matcher";
import { AffiliateProduct } from "../types/database";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  ❌ [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
    failed++;
  }
}

function renderMd(markdown: string): string {
  return renderToStaticMarkup(React.createElement(MarkdownContent, { content: markdown }));
}

const sampleProducts: AffiliateProduct[] = [
  {
    id: "prod-dualsense",
    title: 'Controle DualSense 5 "Edição Especial" Sony',
    category: "Acessórios",
    keywords: ["DualSense", "Controle PS5"],
    store_name: "Amazon Brasil",
    affiliate_url: "https://www.amazon.com.br/dp/B0CL5KNB9Z?tag=aigameportal-20",
    image_url: "https://m.media-amazon.com/images/I/61TestImage.jpg",
    price_estimate: 429.9,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "prod-ps5",
    title: "PlayStation 5 Slim Digital",
    category: "Console",
    keywords: ["PS5", "PlayStation 5"],
    store_name: "Amazon Brasil",
    affiliate_url: "https://www.amazon.com.br/dp/B0CY8Q1234?tag=aigameportal-20",
    image_url: "https://m.media-amazon.com/images/I/61TestPs5.jpg",
    price_estimate: 3599.0,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

function runTests() {
  console.log("====================================================================");
  console.log("🧪 [Test Markdown Renderer] Suíte Isolada (Blocks, Inline, AdSplit, XSS)");
  console.log("====================================================================");

  // --------------------------------------------------------------------------
  // 1. TABELAS GFM (Alinhamento, escapes, placeholder, colada em heading)
  // --------------------------------------------------------------------------
  console.log("\n[1] Tabelas GFM:");
  const tableColada = [
    "### Ficha Técnica Rápida",
    "| Especificação | Detalhe | Nota |",
    "| :--- | :---: | ---: |",
    "| Modo \\| FPS | **60 FPS** | 95 |",
    "| Lançamento | Informação ainda não confirmada | - |",
  ].join("\n");

  const tableHtml = renderMd(tableColada);
  assert(
    tableHtml.includes("<h3") &&
      tableHtml.includes("Ficha Técnica Rápida</h3>") &&
      tableHtml.includes("<table") &&
      tableHtml.includes("text-left") &&
      tableHtml.includes("text-center") &&
      tableHtml.includes("text-right") &&
      tableHtml.includes("Modo | FPS") &&
      tableHtml.includes("<strong") &&
      tableHtml.includes("60 FPS</strong>") &&
      tableHtml.includes(">—<"),
    "1.1 Tabela colada em ### sem linha em branco renderiza <h3> + <table> com alinhamento, pipe escapado e placeholder '—'"
  );

  assert(
    isTableSeparatorLine("| - | - |") === true &&
      isTableSeparatorLine("---") === false &&
      splitTableCells('| <a href="/api/out/1" title="A | B">Item</a> | Ok |').length === 2,
    "1.2 Separador de 1 hífen é aceito, '---' não é tabela e splitTableCells não quebra em pipe dentro de <a>"
  );

  // --------------------------------------------------------------------------
  // 2. LISTAS ORDENADAS, NÃO-ORDENADAS E ANINHADAS
  // --------------------------------------------------------------------------
  console.log("\n[2] Listas ordenadas, não-ordenadas e sub-listas:");
  const listsMd = [
    "1. Primeiro passo",
    "",
    "2. Segundo passo",
    "  - Sub-item A",
    "  - Sub-item B",
    "",
    "Lista iniciada em 4:",
    "",
    "4. Item iniciado em 4",
    "5. Item seguinte",
    "",
    "+ Marcador plus",
    "* Marcador asterisco",
  ].join("\n");

  const listBlocks = parseMarkdownBlocks(listsMd);
  const listsHtml = renderMd(listsMd);
  assert(
    listBlocks[0]?.type === "ol" &&
      listsHtml.includes("<ol") &&
      listsHtml.includes('start="4"') &&
      listsHtml.includes("Sub-item A") &&
      listsHtml.includes("<ul") &&
      listsHtml.includes("Marcador plus"),
    "2.1 Suporta listas ordenadas (inclusive soltas e com start='4'), sub-listas e marcadores '+'"
  );

  // --------------------------------------------------------------------------
  // 3. BLOCOS DE CÓDIGO, CÓDIGO INLINE, DIVISORES, HEADINGS E BLOCKQUOTES
  // --------------------------------------------------------------------------
  console.log("\n[3] Blocos de código, código inline, divisores, headings e blockquotes:");
  const codeAndStructureMd = [
    "# Título H1 Rebaixado",
    "",
    "#### Subtítulo H4",
    "",
    "```ts",
    "// Comentário que não pode virar heading",
    "const total = 10 * 2 * 3;",
    "",
    "# não é título",
    "```",
    "",
    "~~~json",
    '{"ok": true}',
    "~~~",
    "",
    "Use `const x = 1 * 2;` para testar.",
    "",
    "---",
    "",
    "***",
    "",
    "> Primeira linha da citação",
    "> Segunda linha sem prefixo residual",
  ].join("\n");

  const structureHtml = renderMd(codeAndStructureMd);
  assert(
    !structureHtml.includes("<h1") &&
      structureHtml.includes("<h2") &&
      structureHtml.includes("<h4") &&
      structureHtml.includes(">ts<") &&
      structureHtml.includes(">json<") &&
      structureHtml.includes("# não é título") &&
      !structureHtml.includes("<em>2</em>") &&
      structureHtml.includes("<code") &&
      structureHtml.includes("<hr") &&
      !structureHtml.includes("&gt; Segunda linha") &&
      structureHtml.includes("Segunda linha sem prefixo residual"),
    "3.1 Renderiza # como <h2>, <h4>, cercas ``` e ~~~ com linhas em branco, <code> inline, <hr> e blockquote multilinha limpo"
  );

  // --------------------------------------------------------------------------
  // 4. FORMATAÇÃO INLINE & INTEGRAÇÃO COM LINKS DE AFILIADOS
  // --------------------------------------------------------------------------
  console.log("\n[4] Inline (links em negrito, URL com parênteses, asteriscos soltos e afiliados):");
  const inlineMd = [
    "Veja **[PlayStation Blog](https://blog.playstation.com)** e *[Wiki](https://en.wikipedia.org/wiki/Grand_Theft_Auto_(series))*.",
    "",
    "Oferta: ~~R$ 349,90~~ por ***R$ 249,90***. Rodando em 1080p * 60fps com flag fps_max_limit e _teste_.",
  ].join("\n");

  const inlineHtml = renderMd(inlineMd);
  assert(
    inlineHtml.includes("<strong") &&
      inlineHtml.includes('href="https://blog.playstation.com"') &&
      inlineHtml.includes("PlayStation Blog</a></strong>") &&
      inlineHtml.includes('href="https://en.wikipedia.org/wiki/Grand_Theft_Auto_(series)"') &&
      inlineHtml.includes("<del") &&
      inlineHtml.includes("R$ 349,90</del>") &&
      inlineHtml.includes("<em>R$ 249,90</em></strong>") &&
      inlineHtml.includes("1080p * 60fps") &&
      inlineHtml.includes("fps_max_limit") &&
      inlineHtml.includes("<em>teste</em>"),
    "4.1 Links dentro de **/***, URL com parênteses, <del>, ***bold+italic*** e proteção de '1080p * 60fps' e snake_case"
  );

  // Integração crítica: injectAffiliateLinks() + MarkdownContent com termo em **negrito**
  const rawArticleWithBold = [
    "O novo **DualSense** traz resposta tátil avançada para o **PS5**.",
    "",
    "Confira no [site do PS5](https://blog.playstation.com/ps5-pro) e teste `PS5` no console.",
    "",
    "| Hardware | Preço |",
    "| --- | --- |",
    "| **PS5** | R$ 3.599 |",
    "",
    "~~~bash",
    "echo PS5 DualSense",
    "~~~",
  ].join("\n");

  const affResult = injectAffiliateLinks(rawArticleWithBold, sampleProducts, {
    postId: "post-99",
    maxLinks: 3,
  });
  const affHtml = renderToStaticMarkup(
    React.createElement(ParsedArticleContent, {
      content: affResult.processedContent,
      paragraphThreshold: 3,
    })
  );

  assert(
    affHtml.includes('href="/api/out/prod-dualsense?postId=post-99"') &&
      affHtml.includes("DualSense</a></strong>") &&
      affHtml.includes('rel="sponsored nofollow"') &&
      !affHtml.includes("&lt;a href=") &&
      affHtml.includes('href="https://blog.playstation.com/ps5-pro"') &&
      affHtml.includes(">PS5</code>") &&
      affHtml.includes("echo PS5 DualSense") &&
      !affResult.processedContent.includes('title="Ver Controle DualSense 5 "Edição'),
    "4.2 Integração affiliate-matcher + MarkdownContent não vaza <a href=> em **negrito**, protege URLs/código/~~~ e escapa aspas no title"
  );

  // --------------------------------------------------------------------------
  // 5. SPLIT DE ANÚNCIO IN-ARTICLE (content-parser.tsx)
  // --------------------------------------------------------------------------
  console.log("\n[5] Divisor de anúncios (splitContentForMidArticleAd):");
  const articleWithCode = [
    "Parágrafo um sobre o anúncio oficial.",
    "",
    "```ts",
    "const a = 1;",
    "",
    "const b = 2;",
    "",
    "const c = 3;",
    "```",
    "",
    "Parágrafo dois com análise técnica.",
    "",
    "Parágrafo três com detalhes de lançamento.",
    "",
    "Parágrafo quatro de conclusão.",
  ].join("\n");

  const splitResult = splitContentForMidArticleAd(articleWithCode, 3);
  assert(
    splitResult.paragraphCount === 3 &&
      splitResult.beforeContent.includes("```ts") &&
      splitResult.beforeContent.includes("const c = 3;\n```") &&
      splitResult.beforeContent.includes("Parágrafo três") &&
      splitResult.afterContent.trim() === "Parágrafo quatro de conclusão.",
    "5.1 splitContentForMidArticleAd ignora linhas em branco dentro de blocos de código e divide após o 3º parágrafo real"
  );

  // --------------------------------------------------------------------------
  // 6. SEGURANÇA XSS E SSRF NO RENDERIZADOR
  // --------------------------------------------------------------------------
  console.log("\n[6] Segurança XSS (sanitizeHref) & SSRF (imagens Markdown):");
  assert(
    sanitizeHref("javascript:alert(1)").isSafe === false &&
      sanitizeHref("data:text/html,<script>alert(1)</script>").isSafe === false &&
      sanitizeHref("vbscript:msgbox(1)").isSafe === false &&
      sanitizeHref("//evil.com/phish").isSafe === false &&
      sanitizeHref("https://evil.com/\x00test").isSafe === false &&
      sanitizeHref("/api/out/prod-1").isSafe === true &&
      sanitizeHref("https://madebyaigames.work/noticias/abc").isSafe === true,
    "6.1 sanitizeHref bloqueia esquemas maliciosos, protocol-relative e caracteres de controle"
  );

  const xssAndImgMd = [
    "[Clique](javascript:alert(1)) e <a href=\"data:text/html,xss\" class=\"evil\">Payload</a>",
    "",
    "![Bloqueada](https://evil-attacker.example.com/hack.png)",
    "",
    "![Permitida](https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800)",
  ].join("\n");

  const secHtml = renderMd(xssAndImgMd);
  assert(
    !secHtml.includes("javascript:") &&
      !secHtml.includes("data:text/html") &&
      !secHtml.includes('class="evil"') &&
      !secHtml.includes("https://evil-attacker.example.com/hack.png") &&
      secHtml.includes('src="https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800"'),
    "6.2 Neutraliza links XSS, ignora classes arbitrárias em <a> e bloqueia imagens Markdown fora da allowlist SSRF"
  );

  console.log("\n====================================================================");
  console.log(`📊 RESULTADO: ${passed} PASSOU | ${failed} FALHOU`);
  console.log("====================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
