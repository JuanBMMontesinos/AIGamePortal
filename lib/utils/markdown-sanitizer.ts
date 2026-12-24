export interface ArticleMarkdownValidation {
  valid: boolean;
  issues: string[];
}

export interface HubSynopsisValidation {
  valid: boolean;
  reasons: string[];
}

const CODE_FENCE_SPLIT_REGEX = /(^ {0,3}(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}(?:`{3,}|~{3,})\s*$)/gm;

function splitTrailingDelimiterPunctuation(text: string): string {
  // Se houver *** isolado em sua própria linha, normaliza para ---
  return text.replace(/^\s*\*{3,}\s*$/gm, "---");
}

function splitInlineHtmlBreaks(segment: string): string {
  const lines = segment.split("\n");
  return lines
    .map((line) => {
      if (line.trim().startsWith("|")) return line;
      return line
        .replace(/[ \t]*<br\s*\/?>[ \t]*/gi, "\n\n")
        .replace(/[ \t]*<\/?p(?:\s[^>]*)?>[ \t]*/gi, "\n\n");
    })
    .join("\n");
}

function fixCollapsedGfmTables(segment: string): string {
  const lines = segment.split("\n");
  const out: string[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    const hasRowBoundary = /\|\s+\|/.test(line);
    const hasSeparator = /\|\s*:?-{2,}:?\s*\|/.test(line);
    const rowBoundaryCount = (line.match(/\|\s+\|/g) || []).length;

    // Detecta tabela GFM colapsada em uma linha (com separador ou com >= 2 quebras "| |")
    if (
      line.includes("|") &&
      hasRowBoundary &&
      (hasSeparator || (trimmedLine.startsWith("|") && rowBoundaryCount >= 2))
    ) {
      const normalized = line
        .replace(/\|\s+\|(?=\s*[^|]*\|)/g, "|\n|")
        .replace(/([^\n])[ \t]+(\|[^\n]*\|\s*\n\|\s*:?-{2,}:?)/g, "$1\n\n$2");
      const tableLines = normalized
        .split("\n")
        .map((tl) => tl.trim())
        .filter(Boolean);

      // Se uma tabela colapsada começou sem linha separadora "| --- | --- |", injeta após o cabeçalho
      const firstTableIdx = tableLines.findIndex((tl) => tl.startsWith("|") && tl.endsWith("|"));
      if (
        firstTableIdx !== -1 &&
        firstTableIdx + 1 < tableLines.length &&
        !/^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(tableLines[firstTableIdx + 1])
      ) {
        const colCount = Math.max(
          2,
          tableLines[firstTableIdx].split("|").slice(1, -1).length
        );
        const sepRow = `| ${Array(colCount).fill("---").join(" | ")} |`;
        tableLines.splice(firstTableIdx + 1, 0, sepRow);
      }

      for (const tl of tableLines) {
        out.push(tl);
      }
      continue;
    }
    out.push(line);
  }

  return out.join("\n");
}

function fixInlineHeadings(segment: string): string {
  // 1. Padrão pareado "## Subtítulo ## Parágrafo/Tabela..." ANTES de dividir ## inline genérico
  // Só trata como fechamento pareado quando o título interno tem até 9 palavras (sem espaço duplo)
  // e o conteúdo após o ## de fechamento começa com tabela "|" ou contém frase (>= 40 chars ou pontuação).
  let text = segment.replace(
    /(^|[^\n#][ \t]+)(#{2,6}[ \t]+[^\s#][^\n#]{1,80}?)[ \t]+#{2,6}(?:[ \t]+(?=(?:\||[^\n#]*[.!?]))|[ \t]*$)/gm,
    (match, prefix: string, heading: string) => {
      const headingBody = heading.replace(/^#{2,6}[ \t]+/, "");
      if (/[ \t]{2,}/.test(headingBody) || /[.!?]/.test(headingBody)) {
        return match;
      }
      const cleanPrefix = prefix.trimEnd();
      return `${cleanPrefix ? `${cleanPrefix}\n\n` : ""}${heading.trimEnd()}\n\n`;
    }
  );

  // 2. Cabeçalhos ATX colados após texto na mesma linha (sem quantificador guloso [^\n]+)
  text = text.replace(/([^\n#])[ \t]+(#{2,6}[ \t]+)/g, "$1\n\n$2");

  // 3. Separa cabeçalho colado direto com tabela GFM ("## Ficha Técnica Rápida | Item | Detalhe |")
  text = text.replace(
    /^( {0,3}#{2,6}[ \t]+[^\n|]{3,100}?)[ \t]+(\|[^\n]*\|)$/gm,
    "$1\n\n$2"
  );

  // 4. Cabeçalhos onde título e primeiro parágrafo ficaram na mesma linha
  const splitHeadingLines = text.split("\n").map((line) => {
    const trimmed = line.trim();
    if (!/^ {0,3}#{2,6}[ \t]+/.test(trimmed)) {
      return line;
    }

    // 4a. Título separado por 2+ espaços ("## Título do bloco  Primeiro parágrafo...")
    const doubleSpaceMatch = line.match(
      /^( {0,3}#{2,6}[ \t]+[^\n]{4,120}?)[ \t]{2,}(\S[\s\S]*)$/
    );
    if (
      doubleSpaceMatch &&
      (doubleSpaceMatch[2].trim().length >= 15 || doubleSpaceMatch[2].trim().startsWith("|"))
    ) {
      return `${doubleSpaceMatch[1].trimEnd()}\n\n${doubleSpaceMatch[2].trimStart()}`;
    }

    // 4b. Título longo encerrado por pontuação final antes do parágrafo ("## Título. Primeiro parágrafo...")
    if (trimmed.length > 140) {
      const punctMatch = line.match(
        /^( {0,3}#{2,6}[ \t]+[^\n]{10,120}?[.!?])[ \t]+([A-ZÀ-Ý0-9"“‘'][\s\S]*)$/
      );
      if (punctMatch) {
        let headingPart = punctMatch[1].trimEnd();
        if (headingPart.endsWith(".") && !headingPart.endsWith("...")) {
          headingPart = headingPart.slice(0, -1).trimEnd();
        }
        return `${headingPart}\n\n${punctMatch[2].trimStart()}`;
      }
    }

    return line;
  });
  text = splitHeadingLines.join("\n");

  // 5. Separa múltiplos parágrafos colados por 2+ espaços horizontais em linhas corridas longas
  text = text
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (t.length <= 350 || t.startsWith("|") || /^#{1,6}[ \t]/.test(t)) {
        return line;
      }
      return line.replace(/([.!?])[ \t]{2,}([A-ZÀ-Ý0-9])/g, "$1\n\n$2");
    })
    .join("\n");

  // 6. Garante linha em branco antes e depois de linhas de cabeçalho ATX
  const lines = text.split("\n");
  const rebuilt: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    const isHeading = /^ {0,3}#{1,6}[ \t]+\S/.test(cur);
    if (isHeading && rebuilt.length > 0 && rebuilt[rebuilt.length - 1].trim() !== "") {
      rebuilt.push("");
    }
    rebuilt.push(cur);
    if (isHeading && i + 1 < lines.length && lines[i + 1].trim() !== "") {
      rebuilt.push("");
    }
  }

  return rebuilt.join("\n");
}

function fixOrphanBoldPerParagraph(segment: string): string {
  const paragraphs = segment.split(/\n{2,}/);
  const fixed = paragraphs.map((para) => {
    const trimmed = para.trim();
    if (!trimmed) return "";

    // Não altera tabelas, blockquotes, headings ou listas multi-linha complexas sem necessidade
    const lines = para.split("\n").map((l) => {
      // Remove código inline antes de contar **
      const withoutInlineCode = l.replace(/`+[^`]*`+/g, "");
      const matches = withoutInlineCode.match(/\*\*/g);
      if (!matches || matches.length % 2 === 0) {
        return l;
      }

      // Se a linha termina com ** solto ou começa com ** sem fechamento, remove o marcador órfão
      const strippedTrailing = l.replace(/\*\*\s*$/, "");
      if (strippedTrailing !== l) {
        return strippedTrailing;
      }
      const lastIdx = l.lastIndexOf("**");
      if (lastIdx !== -1) {
        return l.slice(0, lastIdx) + l.slice(lastIdx + 2);
      }
      return l;
    });

    return lines.join("\n");
  });

  return fixed.join("\n\n");
}

function sanitizeProseSegment(segment: string): string {
  let text = segment.replace(/\r\n?/g, "\n");

  // Converte sequências literais JSON duplamente escapadas (\\n, \\r\\n, \\t, \\")
  if (text.includes("\\n") || text.includes("\\r")) {
    text = text.replace(/\\r\\n|\\n/g, "\n").replace(/\\r/g, "\n");
  }
  if (text.includes("\\t")) {
    text = text.replace(/\\t/g, " ");
  }
  if (text.includes('\\"')) {
    text = text.replace(/\\"/g, '"');
  }

  text = splitTrailingDelimiterPunctuation(text);
  text = splitInlineHtmlBreaks(text);
  text = fixInlineHeadings(text);
  text = fixCollapsedGfmTables(text);
  text = fixOrphanBoldPerParagraph(text);

  // Separa separadores --- colados antes/depois de texto
  text = text.replace(/([^\n])\n(---\s*\n)/g, "$1\n\n$2");
  text = text.replace(/(\n---)\n([^\n])/g, "$1\n\n$2");

  // Normaliza excesso de linhas em branco
  text = text.replace(/\n{3,}/g, "\n\n");

  return text;
}

/**
 * Normaliza Markdown gerado com sequências escapadas (`\\n\\n`), cabeçalhos `##`
 * colados inline, tabelas GFM colapsadas e negritos órfãos, preservando blocos de código.
 */
export function normalizeEscapedMarkdown(raw: string): string {
  if (!raw || typeof raw !== "string") return "";

  const normalizedLineEndings = raw.replace(/\r\n?/g, "\n");
  const parts = normalizedLineEndings.split(CODE_FENCE_SPLIT_REGEX);

  const sanitized = parts
    .map((part) => {
      if (!part) return "";
      if (/^ {0,3}(?:`{3,}|~{3,})/.test(part)) {
        return part;
      }
      return sanitizeProseSegment(part);
    })
    .join("");

  return sanitized.replace(/\n{3,}/g, "\n\n").trim();
}

function hasRepeatedNgramLoop(text: string, n: number = 5, threshold: number = 3): boolean {
  const words = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length < n * threshold) return false;

  const counts = new Map<string, number>();
  for (let i = 0; i <= words.length - n; i++) {
    const gram = words.slice(i, i + n).join(" ");
    const next = (counts.get(gram) || 0) + 1;
    if (next >= threshold) {
      return true;
    }
    counts.set(gram, next);
  }
  return false;
}

/**
 * Valida estruturalmente o corpo Markdown de uma matéria antes de publicar.
 */
export function validateArticleMarkdown(content: string): ArticleMarkdownValidation {
  const issues: string[] = [];
  if (!content || !content.trim()) {
    return { valid: false, issues: ["empty_content"] };
  }

  const withoutCode = content.replace(/```[\s\S]*?```/g, "").replace(/~~~[\s\S]*?~~~/g, "");

  if (withoutCode.includes("\\n")) {
    issues.push("literal_escaped_newline");
  }

  const lines = withoutCode.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^#{1,6}[ \t]/.test(trimmed) && trimmed.length > 180) {
      issues.push("oversized_heading_block");
      break;
    }
    if (/[^\n#][ \t]+#{2,6}[ \t]/.test(line)) {
      issues.push("inline_heading_marker");
      break;
    }
    if (!trimmed.startsWith("|") && /\|\s*:?-{2,}:?\s*\|/.test(line)) {
      issues.push("collapsed_table_separator");
      break;
    }
  }

  const paragraphs = withoutCode.split(/\n{2,}/);
  for (const para of paragraphs) {
    const cleaned = para.replace(/`+[^`]*`+/g, "");
    const matches = cleaned.match(/\*\*/g);
    if (matches && matches.length % 2 !== 0) {
      issues.push("unbalanced_bold_markers");
      break;
    }
  }

  // Avalia sentenças longas apenas em blocos de prosa narrativa (ignora tabelas GFM, listas, headings e citações)
  const narrativeParagraphs: string[] = [];
  let currentNarrative: string[] = [];
  for (const rawLine of lines) {
    const t = rawLine.trim();
    const isNonNarrative =
      !t ||
      t.startsWith("|") ||
      /^[-*+][ \t]/.test(t) ||
      /^\d+[.)][ \t]/.test(t) ||
      /^>[ \t]?/.test(t) ||
      /^#{1,6}(?:[ \t]|$)/.test(t) ||
      /^(?:---+|\*\*\*+)$/.test(t);

    if (isNonNarrative) {
      if (currentNarrative.length > 0) {
        narrativeParagraphs.push(currentNarrative.join(" "));
        currentNarrative = [];
      }
      continue;
    }
    currentNarrative.push(t);
  }
  if (currentNarrative.length > 0) {
    narrativeParagraphs.push(currentNarrative.join(" "));
  }

  let maxSentenceWords = 0;
  for (const np of narrativeParagraphs) {
    const sentences = np.split(/[.!?]+/).filter((s) => s.trim().length > 0);
    for (const sentence of sentences) {
      const words = sentence.trim().split(/\s+/).length;
      if (words > maxSentenceWords) {
        maxSentenceWords = words;
      }
    }
  }
  if (maxSentenceWords > 120) {
    issues.push("runaway_sentence");
  }

  if (hasRepeatedNgramLoop(withoutCode, 6, 4)) {
    issues.push("repetitive_llm_loop");
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

/**
 * Converte uma sinopse para texto plano seguro (sem `\\n` literal, Markdown cru ou blocos extensos),
 * com truncamento opcional por limite de caracteres em fronteira de frase/palavra.
 */
export function sanitizePlainSynopsis(
  text?: string | null,
  maxChars?: number
): string {
  if (!text || typeof text !== "string") return "";

  let clean = text
    .replace(/\r\n?/g, "\n")
    .replace(/\\r\\n|\\n/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\\"/g, '"');

  // Remove blocos de código e headings Markdown
  clean = clean
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^ {0,3}#{1,6}\s+/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*\*|___|\*\*|__|~~|`)/g, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "");

  // Remove itálicos *texto* preservando asteriscos matemáticos isolados
  clean = clean.replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, "$1$2");

  clean = clean
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n")
    .trim();

  if (typeof maxChars === "number" && maxChars > 0 && clean.length > maxChars) {
    const slice = clean.slice(0, maxChars);
    const lastSentenceEnd = Math.max(
      slice.lastIndexOf(". "),
      slice.lastIndexOf("! "),
      slice.lastIndexOf("? ")
    );
    if (lastSentenceEnd >= Math.floor(maxChars * 0.55)) {
      return slice.slice(0, lastSentenceEnd + 1).trim();
    }
    const lastSpace = slice.lastIndexOf(" ");
    const cut = lastSpace > Math.floor(maxChars * 0.5) ? slice.slice(0, lastSpace) : slice;
    return `${cut.replace(/[,;:\-]+$/, "").trim()}…`;
  }

  return clean;
}

/**
 * Valida a sinopse de um Game Hub contra corrupção de texto, loops de repetição,
 * frases gigantes e vazamento de Markdown/código.
 */
export function validateHubSynopsis(synopsis?: string | null): HubSynopsisValidation {
  const reasons: string[] = [];
  const raw = (synopsis || "").trim();

  if (!raw || raw.length < 60) {
    reasons.push("too_short");
    return { valid: false, reasons };
  }

  if (raw.includes("\\n") || raw.includes("\\r")) {
    reasons.push("literal_escaped_newline");
  }

  if (/\*\*|##\s|```|\|\s*:?-{2,}/.test(raw)) {
    reasons.push("raw_markdown_syntax");
  }

  if (raw.length > 1500) {
    reasons.push("too_long_chars");
  }

  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length > 250) {
    reasons.push("too_many_words");
  }

  const sentences = raw.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const maxSentenceWords = Math.max(
    0,
    ...sentences.map((s) => s.trim().split(/\s+/).length)
  );
  if (maxSentenceWords > 75) {
    reasons.push("runaway_sentence");
  }

  if (hasRepeatedNgramLoop(raw, 4, 3)) {
    reasons.push("repetitive_ngram_loop");
  }

  if (words.length >= 80) {
    const normalizedWords = words.map((w) =>
      w
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\w]/g, "")
    ).filter(Boolean);
    const uniqueRatio = new Set(normalizedWords).size / Math.max(1, normalizedWords.length);
    if (uniqueRatio < 0.42) {
      reasons.push("low_lexical_diversity");
    }
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}

export const DEFAULT_MIN_EDITORIAL_WORDS = 400;

export interface ArticleDepthEvaluation {
  wordCount: number;
  minWords: number;
  meetsDepth: boolean;
}

export interface PostPublishResolution {
  status: "draft" | "published";
  heldForDepth: boolean;
}

/**
 * Conta palavras editoriais reais em um corpo Markdown, removendo blocos de código,
 * URLs brutas, linhas separadoras de tabela e pontuação de formatação.
 */
export function countEditorialWords(content?: string | null): number {
  if (!content || typeof content !== "string") return 0;

  const cleaned = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, " $1 ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, " $1 ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/^\|(?:\s*:?-{2,}:?\s*\|)+\s*$/gm, " ")
    .replace(/^ {0,3}#{1,6}\s+/gm, " ")
    .replace(/[|*_~`>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return 0;

  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+|[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+$/g, ""))
    .filter((t) => /^[A-Za-zÀ-ÖØ-öø-ÿ0-9]{2,}$|^\d+$/.test(t));

  return tokens.length;
}

/**
 * Avalia se a matéria atinge a profundidade mínima recomendada para revisão do Google AdSense.
 */
export function evaluateArticleDepth(
  content?: string | null,
  minWords: number = DEFAULT_MIN_EDITORIAL_WORDS
): ArticleDepthEvaluation {
  const safeMin = Math.max(0, Math.floor(Number.isFinite(minWords) ? minWords : DEFAULT_MIN_EDITORIAL_WORDS));
  const wordCount = countEditorialWords(content);
  return {
    wordCount,
    minWords: safeMin,
    meetsDepth: safeMin === 0 || wordCount >= safeMin,
  };
}

/**
 * Resolve o status efetivo de publicação de uma matéria considerando o PUBLISH_MODE
 * configurado e o resultado do gate de profundidade editorial.
 */
export function resolvePostPublishStatus(
  configuredMode: "draft" | "published",
  meetsDepth: boolean
): PostPublishResolution {
  if (configuredMode === "draft") {
    return { status: "draft", heldForDepth: false };
  }
  if (!meetsDepth) {
    return { status: "draft", heldForDepth: true };
  }
  return { status: "published", heldForDepth: false };
}

