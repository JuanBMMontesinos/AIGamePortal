import type { SocialSettings } from "@/types/database";

export interface TwitterCategoryOption {
  slug: string;
  label: string;
}

export const TWITTER_CATEGORY_OPTIONS: readonly TwitterCategoryOption[] = [
  { slug: "playstation", label: "PlayStation" },
  { slug: "xbox", label: "Xbox" },
  { slug: "nintendo", label: "Nintendo" },
  { slug: "pc-gaming", label: "PC Gaming" },
  { slug: "hardware", label: "Hardware" },
  { slug: "industria", label: "Indústria" },
  { slug: "geral", label: "Geral" },
] as const;

export const VALID_TWITTER_CATEGORY_SLUGS = new Set<string>(
  TWITTER_CATEGORY_OPTIONS.map((opt) => opt.slug)
);

/**
 * Normaliza o nome ou slug de uma categoria para o formato canônico de slug (sem acentos, minúsculo).
 */
export function normalizeCategorySlug(category?: string | null): string {
  const normalized = (category || "geral")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/--+/g, "-");

  return normalized || "geral";
}

/**
 * Avalia se uma notícia tem perfil de alto impacto / Breaking News na indústria gamer.
 * Compartilhado entre o pipeline de alertas do Discord e o filtro de prioridade do X.
 */
export function isHighImpactBreakingNews(
  title: string,
  content: string,
  reliabilityScore: number,
  category?: string
): boolean {
  // Apenas fontes de altíssima confiabilidade (nota 4 ou 5) podem acionar breaking news
  if (reliabilityScore < 4) return false;

  const textToScan = `${title} ${content.slice(0, 1000)}`.toLowerCase();

  // Padrões de alto impacto na indústria gamer
  const impactPatterns = [
    // Hardware e Novos Consoles
    /\b(switch\s*2|playstation\s*6|ps6|xbox\s*next|novo\s*console|sucessor\s*do|novo\s*hardware)\b/i,
    // Revelações Globais e Grandes Franquias
    /\b(anunciado\s*oficialmente|revelado\s*oficialmente|data\s*de\s*lan[çc]amento\s*confirmada|world\s*premiere|gta\s*6|gta\s*vi|novo\s*trailer\s*mundial)\b/i,
    // Terremotos na Indústria (Cancelamentos, Fechamentos, Aquisições)
    /\b(est[uú]dio\s*fechado|encerra\s*atividades|fechamento\s*de\s*est[uú]dio|cancelamento\s*definitivo|cancelado\s*pela|aquisi[çc][ãa]o\s*bilion[áa]ria|comprada\s*pela)\b/i,
  ];

  const hasHighImpactMatch = impactPatterns.some((pattern) => pattern.test(textToScan));

  // Categoria Hardware / Indústria de fontes oficiais tem peso adicional
  const normCategory = normalizeCategorySlug(category);
  const isOfficialHardware =
    (normCategory === "hardware" || normCategory === "industria") &&
    reliabilityScore === 5;

  return (
    hasHighImpactMatch ||
    (isOfficialHardware && /\b(novo|an[úu]ncio|revela[çc][ãa]o)\b/i.test(textToScan))
  );
}

/**
 * Retorna a chave de data diária (YYYY-MM-DD) no fuso oficial de Brasília (America/Sao_Paulo).
 */
export function getTwitterQuotaDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export interface TwitterPriorityInput {
  title: string;
  content?: string;
  category?: string;
  isRumor?: boolean;
  reliabilityScore?: number;
}

export type TwitterPriorityPolicy = Pick<
  SocialSettings,
  | "twitter_priority_mode"
  | "twitter_min_reliability"
  | "twitter_allow_rumors"
  | "twitter_allowed_categories"
>;

/**
 * Avalia se uma notícia atende aos critérios editoriais configurados para publicação no X.
 */
export function evaluateTwitterPriorityFilter(
  payload: TwitterPriorityInput,
  settings: TwitterPriorityPolicy
): { allowed: boolean; reason?: string } {
  const isRumor = Boolean(payload.isRumor);
  const score =
    typeof payload.reliabilityScore === "number" && Number.isFinite(payload.reliabilityScore)
      ? payload.reliabilityScore
      : isRumor
      ? 2
      : 5;

  const allowedCategories = Array.isArray(settings.twitter_allowed_categories)
    ? settings.twitter_allowed_categories.map((c) => normalizeCategorySlug(c)).filter(Boolean)
    : [];

  if (allowedCategories.length > 0) {
    const categorySlug = normalizeCategorySlug(payload.category);
    if (!allowedCategories.includes(categorySlug)) {
      return {
        allowed: false,
        reason: `Categoria "${categorySlug}" fora das categorias permitidas para o X (${allowedCategories.join(", ")}).`,
      };
    }
  }

  const mode = settings.twitter_priority_mode || "official_only";
  const minReliability =
    typeof settings.twitter_min_reliability === "number" &&
    Number.isFinite(settings.twitter_min_reliability)
      ? Math.max(1, Math.min(5, Math.round(settings.twitter_min_reliability)))
      : 4;

  if (mode === "high_impact") {
    if (isRumor) {
      return {
        allowed: false,
        reason: "Modo de prioridade 'high_impact' bloqueia rumores e vazamentos no X.",
      };
    }
    const requiredScore = Math.max(4, minReliability);
    if (score < requiredScore) {
      return {
        allowed: false,
        reason: `Confiabilidade ${score}/5 abaixo do mínimo (${requiredScore}/5) exigido no modo 'high_impact'.`,
      };
    }
    if (!isHighImpactBreakingNews(payload.title, payload.content || "", score, payload.category)) {
      return {
        allowed: false,
        reason: "Notícia não atingiu critérios de alto impacto (Breaking News) configurados para o X.",
      };
    }
    return { allowed: true };
  }

  if (mode === "official_only") {
    if (isRumor) {
      return {
        allowed: false,
        reason: "Modo de prioridade 'official_only' bloqueia notícias marcadas como rumor no X.",
      };
    }
    if (score < minReliability) {
      return {
        allowed: false,
        reason: `Confiabilidade ${score}/5 abaixo do mínimo (${minReliability}/5) configurado para o X.`,
      };
    }
    return { allowed: true };
  }

  // Modo 'all'
  if (isRumor && !settings.twitter_allow_rumors) {
    return {
      allowed: false,
      reason: "Envio de rumores no X está desabilitado nas configurações (twitter_allow_rumors=false).",
    };
  }
  if (score < minReliability) {
    return {
      allowed: false,
      reason: `Confiabilidade ${score}/5 abaixo do mínimo (${minReliability}/5) configurado para o X.`,
    };
  }

  return { allowed: true };
}
