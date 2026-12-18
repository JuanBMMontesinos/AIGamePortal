/**
 * Parser determinístico de blocos Markdown (GFM) compartilhado entre
 * o renderizador (`components/markdown-content.tsx`), o divisor de anúncios
 * (`lib/utils/content-parser.tsx`) e o injetor de afiliados (`lib/services/affiliate-matcher.ts`).
 */

export type TableAlignment = "left" | "center" | "right";

export interface MarkdownListItem {
  text: string;
  children?: {
    ordered: boolean;
    start?: number;
    items: string[];
  };
}

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string; raw: string }
  | { type: "code"; language: string; code: string; raw: string }
  | { type: "hr"; raw: string }
  | { type: "table"; headers: string[]; alignments: TableAlignment[]; rows: string[][]; raw: string }
  | { type: "blockquote"; paragraphs: string[]; raw: string }
  | { type: "ul"; items: MarkdownListItem[]; raw: string }
  | { type: "ol"; start: number; items: MarkdownListItem[]; raw: string }
  | { type: "paragraph"; text: string; raw: string };

import { normalizeEscapedMarkdown } from "./markdown-sanitizer";

/**
 * Normaliza quebras de linha CRLF/CR e corrige Markdown escapado/colado legado.
 */
export function normalizeLineEndings(text: string): string {
  return normalizeEscapedMarkdown(text);
}

function hasTrailingUnescapedPipe(text: string): boolean {
  if (!text.endsWith("|")) return false;
  let backslashes = 0;
  for (let i = text.length - 2; i >= 0 && text[i] === "\\"; i--) {
    backslashes++;
  }
  return backslashes % 2 === 0;
}

/**
 * Divide uma linha de tabela GFM em células, respeitando pipes escapados (`\|`),
 * spans de código inline (`` `...` ``) e tags HTML (`<a ...>...</a>`).
 */
export function splitTableCells(rowLine: string): string[] {
  let inner = rowLine.trim();
  if (inner.startsWith("|")) {
    inner = inner.slice(1);
  }
  if (hasTrailingUnescapedPipe(inner)) {
    inner = inner.slice(0, -1);
  }

  const cells: string[] = [];
  let current = "";
  let inCodeLen = 0;
  let inHtmlTag = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];

    // Escape de pipe (\|) fora de código inline
    if (inCodeLen === 0 && ch === "\\" && i + 1 < inner.length && inner[i + 1] === "|") {
      current += "|";
      i++;
      continue;
    }

    // Código inline (conta crases consecutivas)
    if (!inHtmlTag && ch === "`") {
      let runLen = 1;
      while (i + runLen < inner.length && inner[i + runLen] === "`") {
        runLen++;
      }
      const ticks = "`".repeat(runLen);
      current += ticks;
      if (inCodeLen === 0) {
        // Só entra em modo código se existir fechamento compatível na linha
        if (inner.indexOf(ticks, i + runLen) !== -1) {
          inCodeLen = runLen;
        }
      } else if (runLen === inCodeLen) {
        inCodeLen = 0;
      }
      i += runLen - 1;
      continue;
    }

    // Tag HTML (<a ...> ou </a>) fora de código inline
    if (inCodeLen === 0) {
      if (!inHtmlTag && ch === "<" && i + 1 < inner.length && /[a-zA-Z/]/.test(inner[i + 1])) {
        if (inner.indexOf(">", i + 1) !== -1) {
          inHtmlTag = true;
        }
      } else if (inHtmlTag && ch === ">") {
        inHtmlTag = false;
      }
    }

    if (ch === "|" && inCodeLen === 0 && !inHtmlTag) {
      cells.push(current.trim());
      current = "";
      continue;
    }

    current += ch;
  }

  cells.push(current.trim());
  return cells;
}

/**
 * Verifica se uma linha representa um separador válido de tabela GFM (ex.: `| :--- | :---: | ---: |` ou `| - | - |`).
 */
export function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes("|")) return false;
  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

/**
 * Extrai o alinhamento de cada coluna a partir da linha separadora de uma tabela GFM.
 */
export function parseTableAlignments(separatorLine: string): TableAlignment[] {
  return splitTableCells(separatorLine).map((cell) => {
    const startsColon = cell.startsWith(":");
    const endsColon = cell.endsWith(":");
    if (startsColon && endsColon) return "center";
    if (endsColon) return "right";
    return "left";
  });
}

export function matchCodeFenceStart(
  line: string
): { fenceChar: "`" | "~"; fenceLen: number; language: string } | null {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  const fence = match[1];
  const fenceChar = fence[0] as "`" | "~";
  const info = match[2];
  // CommonMark: info string de fence com crase não pode conter crase
  if (fenceChar === "`" && info.includes("`")) {
    return null;
  }
  const language = info.trim().split(/\s+/)[0] || "";
  return { fenceChar, fenceLen: fence.length, language };
}

function isCodeFenceEnd(line: string, fenceChar: "`" | "~", minLen: number): boolean {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
  if (!match) return false;
  return match[1][0] === fenceChar && match[1].length >= minLen;
}

export function isHorizontalRuleLine(line: string): boolean {
  return /^ {0,3}(?:-\s*-\s*-+[-\s]*|\*\s*\*\s*\*+[*\s]*|_\s*_\s*_+[_\s]*)$/.test(line);
}

function matchHeadingLine(
  line: string
): { level: 1 | 2 | 3 | 4 | 5 | 6; text: string } | null {
  const match = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*(?:#+\s*)?$/);
  if (!match) return null;
  return {
    level: match[1].length as 1 | 2 | 3 | 4 | 5 | 6,
    text: match[2].trim(),
  };
}

interface ParsedListLine {
  ordered: boolean;
  start?: number;
  indent: number;
  text: string;
}

function matchListLine(line: string): ParsedListLine | null {
  const indentMatch = line.match(/^( *)/);
  const indent = indentMatch ? indentMatch[1].length : 0;
  const rest = line.slice(indent);

  const ulMatch = rest.match(/^([-*+])\s+(.*)$/);
  if (ulMatch) {
    return { ordered: false, indent, text: ulMatch[2] };
  }

  const olMatch = rest.match(/^(\d+)[.)]\s+(.*)$/);
  if (olMatch) {
    return { ordered: true, start: parseInt(olMatch[1], 10), indent, text: olMatch[2] };
  }

  return null;
}

function isBlockquoteLine(line: string): boolean {
  return /^ {0,3}>/.test(line);
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const headerLine = lines[index];
  if (!headerLine.includes("|")) return false;
  return isTableSeparatorLine(lines[index + 1]);
}

function startsStructuralBlock(lines: string[], index: number): boolean {
  const line = lines[index];
  if (matchCodeFenceStart(line)) return true;
  if (isHorizontalRuleLine(line)) return true;
  if (matchHeadingLine(line)) return true;
  if (isTableStart(lines, index)) return true;
  if (isBlockquoteLine(line)) return true;
  const listMatch = matchListLine(line);
  if (listMatch && listMatch.indent <= 3) return true;
  return false;
}

/**
 * Converte um texto Markdown (GFM) em uma lista tipada de blocos estruturais,
 * preservando `raw` para fatiamento não-destrutivo de conteúdo (ex.: inserção de anúncios).
 */
export function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  if (!content || !content.trim()) return [];

  const lines = normalizeLineEndings(content).split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Linhas em branco
    if (!line.trim()) {
      i++;
      continue;
    }

    // 2. Bloco de código fenced (``` ou ~~~)
    const fence = matchCodeFenceStart(line);
    if (fence) {
      const codeLines: string[] = [];
      const rawLines: string[] = [line];
      let j = i + 1;
      while (j < lines.length) {
        const candidate = lines[j];
        rawLines.push(candidate);
        if (isCodeFenceEnd(candidate, fence.fenceChar, fence.fenceLen)) {
          j++;
          break;
        }
        codeLines.push(candidate);
        j++;
      }
      blocks.push({
        type: "code",
        language: fence.language,
        code: codeLines.join("\n"),
        raw: rawLines.join("\n"),
      });
      i = j;
      continue;
    }

    // 3. Divisor horizontal (---, ***, ___) — avaliado antes de listas
    if (isHorizontalRuleLine(line)) {
      blocks.push({ type: "hr", raw: line });
      i++;
      continue;
    }

    // 4. Cabeçalho ATX (# ... ######) — consome exatamente 1 linha
    const heading = matchHeadingLine(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading.level,
        text: heading.text,
        raw: line,
      });
      i++;
      continue;
    }

    // 5. Tabela GFM
    if (isTableStart(lines, i)) {
      const headers = splitTableCells(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      const rawLines: string[] = [lines[i], lines[i + 1]];
      const rows: string[][] = [];
      let j = i + 2;

      while (j < lines.length) {
        const rowLine = lines[j];
        if (!rowLine.trim() || !rowLine.includes("|")) break;
        if (
          matchCodeFenceStart(rowLine) ||
          isHorizontalRuleLine(rowLine) ||
          matchHeadingLine(rowLine) ||
          isBlockquoteLine(rowLine)
        ) {
          break;
        }
        rows.push(splitTableCells(rowLine));
        rawLines.push(rowLine);
        j++;
      }

      blocks.push({
        type: "table",
        headers,
        alignments,
        rows,
        raw: rawLines.join("\n"),
      });
      i = j;
      continue;
    }

    // 6. Blockquote (> ...) incluindo múltiplas linhas e parágrafos internos
    if (isBlockquoteLine(line)) {
      const rawLines: string[] = [];
      const strippedLines: string[] = [];
      let j = i;

      while (j < lines.length && isBlockquoteLine(lines[j])) {
        rawLines.push(lines[j]);
        strippedLines.push(lines[j].replace(/^ {0,3}>\s?/, ""));
        j++;
      }

      const paragraphs: string[] = [];
      let currentPara: string[] = [];
      for (const sLine of strippedLines) {
        if (!sLine.trim()) {
          if (currentPara.length > 0) {
            paragraphs.push(currentPara.join(" ").trim());
            currentPara = [];
          }
        } else {
          currentPara.push(sLine.trim());
        }
      }
      if (currentPara.length > 0) {
        paragraphs.push(currentPara.join(" ").trim());
      }

      blocks.push({
        type: "blockquote",
        paragraphs: paragraphs.length > 0 ? paragraphs : [""],
        raw: rawLines.join("\n"),
      });
      i = j;
      continue;
    }

    // 7. Listas (ordenadas e não-ordenadas, incluindo sub-listas indentadas)
    const listStart = matchListLine(line);
    if (listStart && listStart.indent <= 3) {
      const isOrdered = listStart.ordered;
      const startNum = listStart.start ?? 1;
      const baseIndent = listStart.indent;
      const items: MarkdownListItem[] = [];
      const rawLines: string[] = [];
      let j = i;

      while (j < lines.length) {
        const cur = lines[j];

        // Linha em branco: só continua a lista se a próxima linha não-vazia for item irmão do mesmo tipo
        if (!cur.trim()) {
          let lookahead = j + 1;
          while (lookahead < lines.length && !lines[lookahead].trim()) {
            lookahead++;
          }
          if (lookahead < lines.length) {
            const nextList = matchListLine(lines[lookahead]);
            if (nextList && nextList.ordered === isOrdered && nextList.indent <= baseIndent + 1) {
              rawLines.push(...lines.slice(j, lookahead));
              j = lookahead;
              continue;
            }
          }
          break;
        }

        const itemMatch = matchListLine(cur);
        if (itemMatch) {
          // Item principal do mesmo nível
          if (itemMatch.indent <= baseIndent + 1) {
            if (itemMatch.ordered !== isOrdered) {
              break;
            }
            items.push({ text: itemMatch.text.trim() });
            rawLines.push(cur);
            j++;
            continue;
          }

          // Sub-item indentado
          if (items.length > 0 && itemMatch.indent >= baseIndent + 2) {
            const parent = items[items.length - 1];
            if (!parent.children) {
              parent.children = {
                ordered: itemMatch.ordered,
                start: itemMatch.start,
                items: [itemMatch.text.trim()],
              };
            } else {
              parent.children.items.push(itemMatch.text.trim());
            }
            rawLines.push(cur);
            j++;
            continue;
          }
        }

        // Se iniciar outro bloco estrutural, encerra a lista
        if (startsStructuralBlock(lines, j)) {
          break;
        }

        // Linha de continuação pertencente ao item atual
        if (items.length > 0) {
          const parent = items[items.length - 1];
          if (parent.children && parent.children.items.length > 0) {
            const lastIdx = parent.children.items.length - 1;
            parent.children.items[lastIdx] = `${parent.children.items[lastIdx]} ${cur.trim()}`;
          } else {
            parent.text = `${parent.text} ${cur.trim()}`;
          }
          rawLines.push(cur);
          j++;
          continue;
        }

        break;
      }

      if (isOrdered) {
        blocks.push({
          type: "ol",
          start: startNum,
          items,
          raw: rawLines.join("\n"),
        });
      } else {
        blocks.push({
          type: "ul",
          items,
          raw: rawLines.join("\n"),
        });
      }
      i = j;
      continue;
    }

    // 8. Parágrafo padrão — coleta até linha em branco ou novo bloco estrutural
    const paraLines: string[] = [line];
    let j = i + 1;
    while (j < lines.length) {
      const nextLine = lines[j];
      if (!nextLine.trim()) break;
      if (startsStructuralBlock(lines, j)) break;
      paraLines.push(nextLine);
      j++;
    }

    const rawParagraph = paraLines.join("\n");
    blocks.push({
      type: "paragraph",
      text: rawParagraph,
      raw: rawParagraph,
    });
    i = j;
  }

  return blocks;
}
