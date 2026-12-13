import { AffiliateProduct } from "@/types/database";
import { isCuratedProductEligible } from "@/lib/services/affiliate-curation";
import {
  isHorizontalRuleLine,
  isTableSeparatorLine,
  matchCodeFenceStart,
} from "@/lib/utils/markdown-blocks";

export interface AffiliateMatchResult {
  processedContent: string;
  matchedProducts: AffiliateProduct[];
  linksCount: number;
}

export interface AffiliateMatchOptions {
  maxLinks?: number;
  postId?: string | null;
}

interface FlattenedKeyword {
  keyword: string;
  product: AffiliateProduct;
}

/**
 * Escapa caracteres especiais para uso seguro em Expressões Regulares
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function findProtectedMarkdownLinkEnd(line: string, bracketIdx: number): number {
  let depth = 1;
  let pos = bracketIdx + 1;
  while (pos < line.length && depth > 0) {
    if (line[pos] === "\\" && pos + 1 < line.length) {
      pos += 2;
      continue;
    }
    if (line[pos] === "[") depth++;
    else if (line[pos] === "]") depth--;
    pos++;
  }
  if (depth !== 0 || line[pos] !== "(") return -1;

  let parenDepth = 1;
  let urlPos = pos + 1;
  while (urlPos < line.length && parenDepth > 0) {
    if (line[urlPos] === "\\" && urlPos + 1 < line.length) {
      urlPos += 2;
      continue;
    }
    if (line[urlPos] === "(") parenDepth++;
    else if (line[urlPos] === ")") parenDepth--;
    urlPos++;
  }
  return parenDepth === 0 ? urlPos : -1;
}

/**
 * Mapeia intervalos na linha que não devem receber links de afiliados:
 * código inline (`...`), tags HTML / blocos <a>...</a>, links/imagens Markdown [label](url) e URLs nuas.
 */
function getProtectedRanges(line: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let i = 0;

  while (i < line.length) {
    // 1. Código inline (`...` ou ``...``)
    if (line[i] === "`") {
      let run = 1;
      while (i + run < line.length && line[i + run] === "`") run++;
      const ticks = "`".repeat(run);
      const closeIdx = line.indexOf(ticks, i + run);
      if (closeIdx !== -1) {
        ranges.push([i, closeIdx + run]);
        i = closeIdx + run;
        continue;
      }
      i += run;
      continue;
    }

    // 2. Bloco <a ...>...</a> ou tag HTML <...>
    if (line[i] === "<" && i + 1 < line.length && /[a-zA-Z/]/.test(line[i + 1])) {
      const anchorMatch = line.slice(i).match(/^<a\s+[^>]*>[\s\S]*?<\/a>/i);
      if (anchorMatch) {
        ranges.push([i, i + anchorMatch[0].length]);
        i += anchorMatch[0].length;
        continue;
      }
      const closeTag = line.indexOf(">", i + 1);
      if (closeTag !== -1) {
        ranges.push([i, closeTag + 1]);
        i = closeTag + 1;
        continue;
      }
    }

    // 3. Imagem ou Link Markdown !?[...](...)
    if ((line[i] === "!" && line[i + 1] === "[") || line[i] === "[") {
      const bracketIdx = line[i] === "!" ? i + 1 : i;
      const linkEnd = findProtectedMarkdownLinkEnd(line, bracketIdx);
      if (linkEnd !== -1) {
        ranges.push([i, linkEnd]);
        i = linkEnd;
        continue;
      }
    }

    // 4. URLs nuas (http:// ou https://)
    if (line.startsWith("http://", i) || line.startsWith("https://", i)) {
      const urlMatch = line.slice(i).match(/^https?:\/\/[^\s<>"')]+/);
      if (urlMatch) {
        ranges.push([i, i + urlMatch[0].length]);
        i += urlMatch[0].length;
        continue;
      }
    }

    i++;
  }

  return ranges;
}

/**
 * Injeta links contextuais de afiliados no conteúdo Markdown de uma notícia.
 *
 * Diretrizes E-E-A-T e Google Search:
 * - Adiciona estritamente `rel="sponsored nofollow"` e `target="_blank"`.
 * - Limita a densidade para 2 a 3 links contextuais por artigo.
 * - Evita substituições dentro de cabeçalhos (#, ##, ###), blocos de código ou links pré-existentes.
 */
export function injectAffiliateLinks(
  content: string,
  products: AffiliateProduct[],
  options: AffiliateMatchOptions = {}
): AffiliateMatchResult {
  const { maxLinks = 3, postId = null } = options;

  if (!content || !products || products.length === 0 || maxLinks <= 0) {
    return {
      processedContent: content,
      matchedProducts: [],
      linksCount: 0,
    };
  }

  // Filtrar apenas produtos ativos, curados e com link direto /dp/<ASIN>
  const activeProducts = products.filter(
    (p) => isCuratedProductEligible(p) && p.keywords && p.keywords.length > 0
  );

  if (activeProducts.length === 0) {
    return {
      processedContent: content,
      matchedProducts: [],
      linksCount: 0,
    };
  }

  // Aplainar lista de keywords associadas a cada produto
  const keywordMap: FlattenedKeyword[] = [];
  for (const product of activeProducts) {
    for (const kw of product.keywords) {
      const cleanKw = kw.trim();
      if (cleanKw.length >= 3) {
        keywordMap.push({ keyword: cleanKw, product });
      }
    }
  }

  // Ordenar palavras-chave por tamanho decrescente para priorizar termos mais específicos
  // (ex: "PlayStation 5 Pro" antes de "PS5", "GeForce RTX 4070" antes de "RTX")
  keywordMap.sort((a, b) => b.keyword.length - a.keyword.length);

  const matchedProducts: AffiliateProduct[] = [];
  const usedProductIds = new Set<string>();
  let currentLinksCount = 0;

  // Processar linha a linha protegendo títulos, blocos de código (``` / ~~~),
  // separadores de tabela, código inline e links Markdown/HTML existentes
  const lines = content.split("\n");
  const processedLines: string[] = [];
  let activeFence: { char: "`" | "~"; len: number } | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const trimmed = line.trim();

    if (activeFence) {
      processedLines.push(line);
      const closeMatch = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === activeFence.char &&
        closeMatch[1].length >= activeFence.len
      ) {
        activeFence = null;
      }
      continue;
    }

    const fenceStart = matchCodeFenceStart(line);
    if (fenceStart) {
      activeFence = { char: fenceStart.fenceChar, len: fenceStart.fenceLen };
      processedLines.push(line);
      continue;
    }

    // Ignora cabeçalhos, divisores horizontais e linhas separadoras de tabela
    if (
      /^ {0,3}#{1,6}\s/.test(line) ||
      isHorizontalRuleLine(trimmed) ||
      isTableSeparatorLine(trimmed)
    ) {
      processedLines.push(line);
      continue;
    }

    // Se a cota limite de links já foi atingida, preserva o restante do texto inalterado
    if (currentLinksCount >= maxLinks) {
      processedLines.push(line);
      continue;
    }

    let modifiedLine = line;

    // Tentar casar palavras-chave na linha atual fora de zonas protegidas
    for (const { keyword, product } of keywordMap) {
      if (currentLinksCount >= maxLinks) break;
      if (usedProductIds.has(product.id)) continue;

      const protectedRanges = getProtectedRanges(modifiedLine);
      const escaped = escapeRegExp(keyword);
      const regex = new RegExp(`\\b(${escaped})\\b`, "gi");

      let match: RegExpExecArray | null;
      while ((match = regex.exec(modifiedLine)) !== null) {
        const matchedText = match[0];
        const matchIndex = match.index;
        const matchEnd = matchIndex + matchedText.length;

        const isProtected = protectedRanges.some(
          ([start, end]) => matchIndex < end && matchEnd > start
        );
        if (isProtected) continue;

        const textBefore = modifiedLine.substring(0, matchIndex);
        const textAfter = modifiedLine.substring(matchEnd);

        // Montar URL de saída protegida via redirect e tracking
        const outUrl = `/api/out/${encodeURIComponent(product.id)}${
          postId ? `?postId=${encodeURIComponent(postId)}` : ""
        }`;

        const safeTitle = escapeHtmlAttr(`Ver ${product.title} na ${product.store_name}`);

        // Formatar tag HTML com rel="sponsored nofollow" e target="_blank" (Obrigatório Google E-E-A-T)
        const affiliateAnchor = `<a href="${outUrl}" rel="sponsored nofollow" target="_blank" class="affiliate-link font-semibold text-brand-purple hover:text-brand-cyan underline decoration-brand-purple/40 hover:decoration-brand-cyan transition-colors" title="${safeTitle}">${matchedText}</a>`;

        modifiedLine = textBefore + affiliateAnchor + textAfter;
        usedProductIds.add(product.id);
        matchedProducts.push(product);
        currentLinksCount++;
        break;
      }
    }

    processedLines.push(modifiedLine);
  }

  return {
    processedContent: processedLines.join("\n"),
    matchedProducts,
    linksCount: currentLinksCount,
  };
}
