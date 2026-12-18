export interface EditorialRelevanceInput {
  title?: string | null;
  originalTitle?: string | null;
  url?: string | null;
  excerpt?: string | null;
  sourceName?: string | null;
}

export interface EditorialRelevanceResult {
  allowed: boolean;
  reason?: string;
}

const FOREIGN_REGION_EXCLUSIVITY_PATTERNS: readonly RegExp[] = [
  /\((?:philippines|for southeast asia|uk|us|japan|asia)\s+only\)/i,
  /\b(?:philippines only|for southeast asia)\b/i,
  /\bamazon\s+uk\b/i,
  /\bamazon\.co\.uk\b/i,
  /\b(?:best buy|walmart|target|currys|argos|costco|sam'?s club|newegg)\b/i,
  /\baliexpress\b/i,
  /\bprime\s+big\s+deal\s+days\b/i,
  /\boctober\s+prime\s+day\b/i,
];

const NON_GAMING_RETAIL_PATTERNS: readonly RegExp[] = [
  /\b(?:ecovacs|deebot|roomba|roborock)\b/i,
  /\b(?:electric\s+bike|e-bike|bicicleta\s+el[ée]trica)\b/i,
  /\b5th\s+wheel\s+(?:ab17|electric)\b/i,
  /\b(?:philips\s+)?multigroom\b/i,
  /\b(?:barbeador|oneblade|electric\s+shaver)\b/i,
  /\baudible(?:'s)?\s+(?:holiday\s+)?deal\b/i,
  /\boferta\s+do\s+audible\b/i,
  /\bc4\s+(?:has\s+its\s+.*)?energy\s+drink/i,
  /\bc4\s+energy\s+drink\b/i,
  /\broller\s*blade\s*(?:style\s+)?caster\s+wheels\b/i,
  /\brodinhas\s+estilo\s+patins\b/i,
  /\b(?:tolkien'?s|lord of the rings).*books.*(?:save|deal|sale|desconto)/i,
  /\blivros\s+de\s+tolkien\b/i,
  /\bmanga\s+is\s+on\s+sale\b/i,
  /\bmang[áa]\s+de\s+.*promo[çc][ãa]o\b/i,
];

const CONTEXTUAL_HOUSEHOLD_PATTERNS: readonly RegExp[] = [
  /\b(?:robot\s+vacuum|aspirador(?:es)?\s+(?:rob[ôo]|inteligente)|air\s*fryer|fritadeira|toothbrush|escova\s+de\s+dentes|mattress|colch[ãa]o|cafeteira|liquidificador)\b/i,
];

const RETAIL_STORE_CONTEXT_REGEX =
  /\b(?:amazon|walmart|target|best\s+buy|aliexpress|ebay|mercado\s+livre|magalu|shopee|kabum)\b/i;

const RETAIL_PROMO_CONTEXT_REGEX =
  /\b(deal|deals|sale|off|price|grab|save|black\s+friday|prime\s+day|holiday\s+sale|discount|cheap|lowest|desconto|oferta|promo[çc][ãa]o|menor\s+pre[çc]o)\b/i;

const POUND_PRICE_REGEX = /£\s?\d+(?:[.,]\d+)?(?![mk]\b)/i;

const IGN_RETAIL_DEAL_PATTERNS: readonly RegExp[] = [
  /\/articles\/[^/]*(?:-deal(?:-|$)|-deals(?:-|$)|prime-day|black-friday-deals)/i,
  /\b(?:is\s+on\s+sale\s+at\s+amazon|dips\s+below\s+\$|slashing\s+\$\d+\s+off|drops\s+to\s+a\s+new\s+low)\b/i,
  /\btoday\s+only\s+in\s+best\s+buy\b/i,
  /\bsave\s+(?:big\s+on|\$\d+\s+off)\b/i,
  /\bfor\s+as\s+little\s+as\s+(?:\$|£)\d+/i,
  /\bfor\s+\$\d+(?:\.\d+)?\s+(?:during|at|on|shipped)\b/i,
  /\bis\s+nearly\s+half\s+price\b/i,
];

/**
 * Filtro editorial determinístico para impedir ingestão de ofertas estrangeiras irrelevantes
 * (Amazon UK/US, Best Buy, AliExpress, Filipinas/SEA) e produtos não-gamer (aspiradores, bikes, barbeadores).
 * Preserva jogos legítimos (ex.: RoomBattle) e notícias corporativas/jurídicas da indústria.
 */
export function evaluateEditorialRelevance(
  input: EditorialRelevanceInput
): EditorialRelevanceResult {
  const title = (input.title || "").trim();
  const originalTitle = (input.originalTitle || "").trim();
  const url = (input.url || "").trim();
  const excerpt = (input.excerpt || "").trim();
  const sourceName = (input.sourceName || "").trim();

  const titleAndUrl = `${title} ${originalTitle} ${url}`.trim();
  const fullContext = `${titleAndUrl} ${excerpt}`.trim();

  if (!fullContext) {
    return { allowed: true };
  }

  for (const rx of FOREIGN_REGION_EXCLUSIVITY_PATTERNS) {
    if (rx.test(titleAndUrl)) {
      return { allowed: false, reason: "FOREIGN_RETAIL_OR_REGION" };
    }
  }

  // Preço de varejo em libra esterlina (£19, £32) em contexto comercial, sem bloquear indenizações judiciais (£3.4m)
  if (POUND_PRICE_REGEX.test(titleAndUrl) && RETAIL_PROMO_CONTEXT_REGEX.test(titleAndUrl)) {
    return { allowed: false, reason: "UK_RETAIL_PRICE_OFFER" };
  }

  for (const rx of NON_GAMING_RETAIL_PATTERNS) {
    if (rx.test(titleAndUrl) || rx.test(excerpt)) {
      return { allowed: false, reason: "NON_GAMING_PRODUCT_OFFER" };
    }
  }

  if (RETAIL_PROMO_CONTEXT_REGEX.test(fullContext) || RETAIL_STORE_CONTEXT_REGEX.test(fullContext)) {
    for (const rx of CONTEXTUAL_HOUSEHOLD_PATTERNS) {
      if (rx.test(titleAndUrl) || rx.test(excerpt)) {
        return { allowed: false, reason: "NON_GAMING_PRODUCT_OFFER" };
      }
    }
  }

  const isIgn =
    sourceName.toLowerCase().includes("ign") ||
    /(?:^|\/\/|\.)ign\.com\//i.test(url);

  if (isIgn) {
    for (const rx of IGN_RETAIL_DEAL_PATTERNS) {
      if (rx.test(titleAndUrl)) {
        return { allowed: false, reason: "IGN_US_UK_RETAIL_DEAL" };
      }
    }
  }

  return { allowed: true };
}
