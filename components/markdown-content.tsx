import * as React from "react";
import { isUnconfirmedPlaceholder, isValidImageUrl } from "@/lib/utils";
import {
  MarkdownListItem,
  parseMarkdownBlocks,
  TableAlignment,
} from "@/lib/utils/markdown-blocks";

interface MarkdownContentProps {
  content: string;
}

const MAX_INLINE_DEPTH = 6;

const AFFILIATE_LINK_CLASS =
  "affiliate-link font-semibold text-brand-purple hover:text-brand-cyan underline decoration-brand-purple/40 hover:decoration-brand-cyan transition-colors";
const STANDARD_LINK_CLASS = "text-brand-purple hover:underline";

const ALIGNMENT_CLASSES: Record<TableAlignment, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

function renderListItems(items: MarkdownListItem[], keyPrefix: string): React.ReactNode {
  return items.map((item, itemIdx) => (
    <li key={`${keyPrefix}-${itemIdx}`}>
      {renderInline(item.text)}
      {item.children && item.children.items.length > 0 && (
        item.children.ordered ? (
          <ol
            start={item.children.start && item.children.start !== 1 ? item.children.start : undefined}
            className="list-decimal pl-6 space-y-1.5 mt-2"
          >
            {item.children.items.map((subItem, subIdx) => (
              <li key={`${keyPrefix}-${itemIdx}-sub-${subIdx}`}>{renderInline(subItem)}</li>
            ))}
          </ol>
        ) : (
          <ul className="list-disc pl-6 space-y-1.5 mt-2">
            {item.children.items.map((subItem, subIdx) => (
              <li key={`${keyPrefix}-${itemIdx}-sub-${subIdx}`}>{renderInline(subItem)}</li>
            ))}
          </ul>
        )
      )}
    </li>
  ));
}

function renderParagraphLines(text: string): React.ReactNode {
  const rawLines = text.split("\n");
  const segments: string[] = [];
  let buffer = "";

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const hasHardBreak = i < rawLines.length - 1 && (line.endsWith("  ") || line.endsWith("\\"));
    const cleanLine = line.endsWith("\\") ? line.slice(0, -1).trimEnd() : line.trimEnd();

    buffer = buffer ? `${buffer} ${cleanLine.trimStart()}` : cleanLine;

    if (hasHardBreak) {
      segments.push(buffer);
      buffer = "";
    }
  }
  if (buffer) {
    segments.push(buffer);
  }

  if (segments.length <= 1) {
    return renderInline(segments[0] ?? "");
  }

  return segments.map((seg, idx) => (
    <React.Fragment key={idx}>
      {idx > 0 && <br />}
      {renderInline(seg)}
    </React.Fragment>
  ));
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  if (!content) return null;

  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="article-content space-y-6 text-zinc-700 dark:text-zinc-300 leading-relaxed text-base sm:text-lg">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case "heading": {
            // Rebaixa # para <h2> a fim de preservar um único <h1> por página (SEO)
            if (block.level <= 2) {
              return (
                <h2
                  key={idx}
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight pt-4 text-zinc-900 dark:text-white"
                >
                  {renderInline(block.text)}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3
                  key={idx}
                  className="text-xl sm:text-2xl font-bold tracking-tight pt-2 text-zinc-900 dark:text-white"
                >
                  {renderInline(block.text)}
                </h3>
              );
            }
            return (
              <h4
                key={idx}
                className="text-lg sm:text-xl font-bold tracking-tight pt-2 text-zinc-900 dark:text-white"
              >
                {renderInline(block.text)}
              </h4>
            );
          }

          case "code":
            return (
              <div
                key={idx}
                className="my-6 overflow-hidden rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-zinc-950 text-zinc-100 shadow-sm"
              >
                {block.language && (
                  <div className="px-4 py-1.5 text-[11px] font-mono uppercase tracking-wider text-zinc-400 bg-zinc-900/90 border-b border-zinc-800/80">
                    {block.language}
                  </div>
                )}
                <pre className="p-4 overflow-x-auto text-sm leading-relaxed font-mono text-zinc-100">
                  <code>{block.code}</code>
                </pre>
              </div>
            );

          case "hr":
            return (
              <hr
                key={idx}
                className="my-8 border-t border-zinc-200 dark:border-gamer-800"
              />
            );

          case "blockquote":
            return (
              <blockquote
                key={idx}
                className="border-l-4 border-brand-purple pl-4 py-2 my-4 space-y-2 italic text-zinc-600 dark:text-zinc-300 bg-brand-purple/5 rounded-r-xl"
              >
                {block.paragraphs.map((para, pIdx) => (
                  <p key={pIdx} className="leading-relaxed last:mb-0">
                    {renderInline(para)}
                  </p>
                ))}
              </blockquote>
            );

          case "ul":
            return (
              <ul key={idx} className="list-disc pl-6 space-y-2 my-4">
                {renderListItems(block.items, `ul-${idx}`)}
              </ul>
            );

          case "ol":
            return (
              <ol
                key={idx}
                start={block.start !== 1 ? block.start : undefined}
                className="list-decimal pl-6 space-y-2 my-4"
              >
                {renderListItems(block.items, `ol-${idx}`)}
              </ol>
            );

          case "table":
            return (
              <div
                key={idx}
                className="my-6 overflow-x-auto rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900/70 shadow-sm"
              >
                <table className="w-full text-left border-collapse text-sm sm:text-base">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-gamer-800 bg-zinc-50 dark:bg-gamer-850/80">
                      {block.headers.map((header, hIdx) => {
                        const alignClass = ALIGNMENT_CLASSES[block.alignments[hIdx] ?? "left"];
                        return (
                          <th
                            key={hIdx}
                            className={`px-4 py-3 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 whitespace-nowrap ${alignClass}`}
                          >
                            {renderInline(header)}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-gamer-800/70">
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="hover:bg-zinc-50/70 dark:hover:bg-gamer-850/40 transition-colors"
                      >
                        {block.headers.map((_, cIdx) => {
                          const rawCell = row[cIdx] ?? "";
                          const cleanCell = isUnconfirmedPlaceholder(rawCell) ? "—" : rawCell;
                          const alignClass = ALIGNMENT_CLASSES[block.alignments[cIdx] ?? "left"];
                          return (
                            <td
                              key={cIdx}
                              className={`px-4 py-3 text-zinc-700 dark:text-zinc-200 align-top ${alignClass}`}
                            >
                              {cleanCell === "—" ? (
                                <span className="text-zinc-400 dark:text-zinc-500">—</span>
                              ) : (
                                renderInline(cleanCell)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case "paragraph":
          default:
            return (
              <p key={idx} className="leading-relaxed">
                {renderParagraphLines(block.text)}
              </p>
            );
        }
      })}
    </div>
  );
}

/**
 * Validador e sanitizador de URLs para mitigar XSS via Markdown / links HTML.
 *
 * Permite estritamente:
 * - Protocolos web seguros: http: e https:
 * - Protocolos de contato: mailto:
 * - Caminhos relativos seguros: iniciados por '/' (rejeitando '//' protocol-relative)
 * - Âncoras internas: iniciadas por '#'
 *
 * Bloqueia e neutraliza esquemas perigosos como:
 * - javascript: (execução arbitrária de código)
 * - data: (injeção de payloads HTML/SVG/JS codificados)
 * - vbscript: (execução de scripts legados)
 * - Esquemas desconhecidos ou malformados
 */
export function sanitizeHref(rawHref: string): { isSafe: boolean; href: string } {
  if (!rawHref) {
    return { isSafe: false, href: "#" };
  }

  const trimmed = rawHref.trim();

  // Rejeita strings com caracteres de controle nulos ou invisíveis
  if (/[\x00-\x1F\x7F]/.test(trimmed)) {
    return { isSafe: false, href: "#" };
  }

  // 1. Caminhos relativos seguros (ex: /noticias/..., /api/out/...)
  // Bloqueia '//' (protocol-relative) para impedir open redirect / evasão
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { isSafe: true, href: trimmed };
  }

  // 2. Âncoras de página (ex: #topico, #resumo)
  if (trimmed.startsWith("#")) {
    return { isSafe: true, href: trimmed };
  }

  // 3. Protocolos absolutos permitidos
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();

    if (protocol === "https:" || protocol === "http:" || protocol === "mailto:") {
      return { isSafe: true, href: trimmed };
    }
  } catch {
    return { isSafe: false, href: "#" };
  }

  return { isSafe: false, href: "#" };
}

function decodeHtmlAttrEntities(value: string): string {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function findClosingBackticks(text: string, from: number, len: number): number {
  let idx = from;
  while (idx < text.length) {
    if (text[idx] === "`") {
      let run = 1;
      while (idx + run < text.length && text[idx + run] === "`") {
        run++;
      }
      if (run === len) return idx;
      idx += run;
    } else {
      idx++;
    }
  }
  return -1;
}

function parseMarkdownBracketLink(
  text: string,
  bracketIndex: number
): { label: string; url: string; endIndex: number } | null {
  if (text[bracketIndex] !== "[") return null;

  let depth = 1;
  let pos = bracketIndex + 1;

  while (pos < text.length && depth > 0) {
    const ch = text[pos];
    if (ch === "\\" && pos + 1 < text.length) {
      pos += 2;
      continue;
    }
    if (ch === "`") {
      let run = 1;
      while (pos + run < text.length && text[pos + run] === "`") run++;
      const closeTick = findClosingBackticks(text, pos + run, run);
      if (closeTick !== -1) {
        pos = closeTick + run;
        continue;
      }
    }
    if (ch === "[") depth++;
    else if (ch === "]") depth--;
    pos++;
  }

  if (depth !== 0) return null;

  const closeBracket = pos - 1;
  if (text[closeBracket + 1] !== "(") return null;

  const label = text.slice(bracketIndex + 1, closeBracket);
  let urlPos = closeBracket + 2;
  let parenDepth = 1;

  while (urlPos < text.length && parenDepth > 0) {
    const ch = text[urlPos];
    if (ch === "\\" && urlPos + 1 < text.length) {
      urlPos += 2;
      continue;
    }
    if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth--;
    urlPos++;
  }

  if (parenDepth !== 0) return null;

  const rawInsideParens = text.slice(closeBracket + 2, urlPos - 1).trim();
  // Remove título opcional após a URL: [texto](https://exemplo.com "título")
  const titleSplit = rawInsideParens.match(/^(\S+)\s+["'][\s\S]*["']$/);
  const rawUrl = titleSplit ? titleSplit[1] : rawInsideParens;
  const cleanUrl =
    rawUrl.startsWith("<") && rawUrl.endsWith(">") ? rawUrl.slice(1, -1) : rawUrl;

  return {
    label,
    url: decodeHtmlAttrEntities(cleanUrl),
    endIndex: urlPos,
  };
}

function findClosingDelimiter(
  text: string,
  from: number,
  delim: string,
  requireWordBoundary: boolean
): number {
  let pos = from;
  while (pos <= text.length - delim.length) {
    const ch = text[pos];

    // Pula caractere escapado
    if (ch === "\\" && pos + 1 < text.length) {
      pos += 2;
      continue;
    }

    // Pula spans de código inline (`...`)
    if (ch === "`") {
      let run = 1;
      while (pos + run < text.length && text[pos + run] === "`") run++;
      const closeTick = findClosingBackticks(text, pos + run, run);
      if (closeTick !== -1) {
        pos = closeTick + run;
        continue;
      }
    }

    // Pula tags HTML (<a ...> ou </a>) para não capturar delimitadores em atributos
    if (ch === "<" && pos + 1 < text.length && /[a-zA-Z/]/.test(text[pos + 1])) {
      const closeTag = text.indexOf(">", pos + 1);
      if (closeTag !== -1) {
        pos = closeTag + 1;
        continue;
      }
    }

    if (text.startsWith(delim, pos)) {
      const prevChar = pos > 0 ? text[pos - 1] : "";
      const nextIndex = pos + delim.length;
      const nextChar = nextIndex < text.length ? text[nextIndex] : "";

      // Ao buscar delimitador unitário (* ou _), ignora pares duplos (** ou __)
      if (delim.length === 1 && nextChar === delim) {
        pos += 2;
        continue;
      }

      const validBefore = prevChar !== "" && !/\s/.test(prevChar);
      const validBoundary = !requireWordBoundary || nextChar === "" || !/\w/.test(nextChar);

      if (validBefore && validBoundary) {
        return pos;
      }
    }

    pos++;
  }
  return -1;
}

function renderAnchorElement(
  attrsString: string,
  innerText: string,
  key: React.Key,
  depth: number
): React.ReactNode {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrsString)) !== null) {
    attrs[match[1].toLowerCase()] = decodeHtmlAttrEntities(match[2] ?? match[3] ?? "");
  }

  const rawHref = attrs.href ?? "#";
  const { isSafe, href } = sanitizeHref(rawHref);

  if (!isSafe) {
    return (
      <span
        key={key}
        className="text-zinc-600 dark:text-zinc-400"
        title="Link bloqueado por segurança"
      >
        {renderInline(innerText, depth + 1)}
      </span>
    );
  }

  const isAffiliate = href.startsWith("/api/out/");
  const isExternal = href.startsWith("http://") || href.startsWith("https://");
  const target = attrs.target === "_blank" || isAffiliate || isExternal ? "_blank" : undefined;

  let rel: string | undefined;
  if (isAffiliate) {
    rel = "sponsored nofollow";
  } else if (target === "_blank" || isExternal) {
    rel = "noopener noreferrer";
  } else if (attrs.rel) {
    rel = attrs.rel;
  }

  const className = isAffiliate ? AFFILIATE_LINK_CLASS : STANDARD_LINK_CLASS;

  return (
    <a
      key={key}
      href={href}
      rel={rel}
      target={target}
      title={attrs.title || undefined}
      className={className}
    >
      {renderInline(innerText, depth + 1)}
    </a>
  );
}

/**
 * Processador inline recursivo com proteção de profundidade e suporte a:
 * 1. Código inline (`código`)
 * 2. Tags HTML <a> (ex.: links de afiliados com rel="sponsored nofollow")
 * 3. Imagens Markdown ![alt](url) validadas contra SSRF (isValidImageUrl)
 * 4. Links Markdown [texto](url) com suporte a parênteses na URL e sanitizeHref()
 * 5. ***negrito+itálico***, **negrito**, __negrito__, ~~tachado~~, *itálico* e _itálico_
 */
function renderInline(text: string, depth: number = 0): React.ReactNode {
  if (!text) return null;
  if (depth >= MAX_INLINE_DEPTH) return text;

  const nodes: React.ReactNode[] = [];
  let plainBuffer = "";
  let keyCounter = 0;
  let i = 0;

  const flushPlain = () => {
    if (plainBuffer) {
      nodes.push(plainBuffer);
      plainBuffer = "";
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // 0. Escape Markdown (\*, \_, \`, \[, \], \|, \\, etc.)
    if (ch === "\\" && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!|~<>]/.test(text[i + 1])) {
      plainBuffer += text[i + 1];
      i += 2;
      continue;
    }

    // 1. Código inline (`...` ou ``...``)
    if (ch === "`") {
      let run = 1;
      while (i + run < text.length && text[i + run] === "`") run++;
      const closeIdx = findClosingBackticks(text, i + run, run);
      if (closeIdx !== -1) {
        flushPlain();
        let codeContent = text.slice(i + run, closeIdx);
        if (
          codeContent.length >= 2 &&
          codeContent.startsWith(" ") &&
          codeContent.endsWith(" ") &&
          codeContent.trim().length > 0
        ) {
          codeContent = codeContent.slice(1, -1);
        }
        nodes.push(
          <code
            key={keyCounter++}
            className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-gamer-850 text-brand-purple dark:text-brand-cyan font-mono text-[0.9em] border border-zinc-200/80 dark:border-gamer-800"
          >
            {codeContent}
          </code>
        );
        i = closeIdx + run;
        continue;
      }
      plainBuffer += "`".repeat(run);
      i += run;
      continue;
    }

    // 2. Tag HTML <a ...>...</a>
    if (ch === "<" && (text.startsWith("<a ", i) || text.startsWith("<A ", i))) {
      const anchorMatch = text.slice(i).match(/^<a\s+([^>]*)>([\s\S]*?)<\/a>/i);
      if (anchorMatch) {
        flushPlain();
        nodes.push(renderAnchorElement(anchorMatch[1], anchorMatch[2], keyCounter++, depth));
        i += anchorMatch[0].length;
        continue;
      }
    }

    // 3. Imagem Markdown ![alt](url) com validação SSRF
    if (ch === "!" && text[i + 1] === "[") {
      const parsedImg = parseMarkdownBracketLink(text, i + 1);
      if (parsedImg) {
        flushPlain();
        if (isValidImageUrl(parsedImg.url)) {
          nodes.push(
            <img
              key={keyCounter++}
              src={parsedImg.url.trim()}
              alt={parsedImg.label}
              loading="lazy"
              className="my-4 max-w-full rounded-xl border border-zinc-200 dark:border-gamer-800"
            />
          );
        } else {
          nodes.push(
            <span
              key={keyCounter++}
              className="text-zinc-500 dark:text-zinc-400 italic"
              title="Imagem bloqueada por segurança"
            >
              {parsedImg.label || "Imagem removida por segurança"}
            </span>
          );
        }
        i = parsedImg.endIndex;
        continue;
      }
    }

    // 4. Link Markdown [texto](url)
    if (ch === "[") {
      const parsedLink = parseMarkdownBracketLink(text, i);
      if (parsedLink) {
        flushPlain();
        const { isSafe, href } = sanitizeHref(parsedLink.url);

        if (!isSafe) {
          nodes.push(
            <span
              key={keyCounter++}
              className="text-zinc-600 dark:text-zinc-400"
              title="Link bloqueado por segurança"
            >
              {renderInline(parsedLink.label, depth + 1)}
            </span>
          );
        } else {
          const isAffiliate = href.startsWith("/api/out/");
          const isExternal = href.startsWith("http://") || href.startsWith("https://");
          nodes.push(
            <a
              key={keyCounter++}
              href={href}
              rel={
                isAffiliate
                  ? "sponsored nofollow"
                  : isExternal
                  ? "noopener noreferrer"
                  : undefined
              }
              target={isAffiliate || isExternal ? "_blank" : undefined}
              className={isAffiliate ? AFFILIATE_LINK_CLASS : STANDARD_LINK_CLASS}
            >
              {renderInline(parsedLink.label, depth + 1)}
            </a>
          );
        }
        i = parsedLink.endIndex;
        continue;
      }
    }

    // 5. Negrito + Itálico (***...***)
    if (text.startsWith("***", i)) {
      const nextChar = text[i + 3] ?? "";
      if (nextChar && !/\s/.test(nextChar)) {
        const closeIdx = findClosingDelimiter(text, i + 3, "***", false);
        if (closeIdx !== -1 && closeIdx > i + 3) {
          flushPlain();
          const inner = text.slice(i + 3, closeIdx);
          nodes.push(
            <strong key={keyCounter++} className="font-bold text-zinc-950 dark:text-white">
              <em>{renderInline(inner, depth + 1)}</em>
            </strong>
          );
          i = closeIdx + 3;
          continue;
        }
      }
    }

    // 6. Negrito (**...** ou __...__)
    if (text.startsWith("**", i) || text.startsWith("__", i)) {
      const delim = text.startsWith("**", i) ? "**" : "__";
      const isUnderscore = delim === "__";
      const prevChar = i > 0 ? text[i - 1] : "";
      const nextChar = text[i + 2] ?? "";
      const validStart =
        Boolean(nextChar) &&
        !/\s/.test(nextChar) &&
        (!isUnderscore || prevChar === "" || !/\w/.test(prevChar));

      if (validStart) {
        const closeIdx = findClosingDelimiter(text, i + 2, delim, isUnderscore);
        if (closeIdx !== -1 && closeIdx > i + 2) {
          flushPlain();
          const inner = text.slice(i + 2, closeIdx);
          nodes.push(
            <strong key={keyCounter++} className="font-bold text-zinc-950 dark:text-white">
              {renderInline(inner, depth + 1)}
            </strong>
          );
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 7. Tachado (~~...~~)
    if (text.startsWith("~~", i)) {
      const nextChar = text[i + 2] ?? "";
      if (nextChar && !/\s/.test(nextChar)) {
        const closeIdx = findClosingDelimiter(text, i + 2, "~~", false);
        if (closeIdx !== -1 && closeIdx > i + 2) {
          flushPlain();
          const inner = text.slice(i + 2, closeIdx);
          nodes.push(
            <del key={keyCounter++} className="line-through text-zinc-500 dark:text-zinc-400">
              {renderInline(inner, depth + 1)}
            </del>
          );
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 8. Itálico (*...* ou _..._)
    if (ch === "*" || ch === "_") {
      const isUnderscore = ch === "_";
      const prevChar = i > 0 ? text[i - 1] : "";
      const nextChar = text[i + 1] ?? "";
      const validStart =
        Boolean(nextChar) &&
        !/\s/.test(nextChar) &&
        nextChar !== ch &&
        (!isUnderscore || prevChar === "" || !/\w/.test(prevChar));

      if (validStart) {
        const closeIdx = findClosingDelimiter(text, i + 1, ch, isUnderscore);
        if (closeIdx !== -1 && closeIdx > i + 1) {
          flushPlain();
          const inner = text.slice(i + 1, closeIdx);
          nodes.push(<em key={keyCounter++}>{renderInline(inner, depth + 1)}</em>);
          i = closeIdx + 1;
          continue;
        }
      }
    }

    plainBuffer += ch;
    i++;
  }

  flushPlain();
  return nodes.length === 1 ? nodes[0] : nodes;
}
