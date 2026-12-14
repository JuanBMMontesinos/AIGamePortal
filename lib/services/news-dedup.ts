export interface RecentPostTitleRef {
  id: string;
  title: string;
  slug: string;
}

export interface LexicalDuplicateMatch extends RecentPostTitleRef {
  similarity: number;
}

export interface OfficialFeedSeed {
  name: string;
  url: string;
  websiteUrl: string;
  defaultCategorySlug: string;
  isCommunityOrRumor?: boolean;
}

export interface DbSourceRow {
  id: string;
  name: string;
  feed_url: string;
  website_url?: string | null;
  is_active: boolean;
}

export interface ActiveFeedSource extends OfficialFeedSeed {
  sourceId: string | null;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "into",
  "are",
  "was",
  "will",
  "para",
  "com",
  "dos",
  "das",
  "uma",
  "uns",
  "umas",
  "por",
  "que",
  "sobre",
  "novo",
  "nova",
  "novos",
  "novas",
  "mais",
  "apos",
]);

function normalizeTextForComparison(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extrai tokens normalizados (com >= 3 caracteres e sem stop words comuns) para comparação léxica.
 */
export function normalizeDedupTokens(title: string): Set<string> {
  const normalized = normalizeTextForComparison(title);
  const tokens = new Set<string>();

  for (const part of normalized.split(/\s+/)) {
    const clean = part.replace(/^-+|-+$/g, "");
    if (clean.length >= 3 && !STOP_WORDS.has(clean)) {
      tokens.add(clean);
    }
  }

  return tokens;
}

/**
 * Calcula similaridade de Jaccard entre dois títulos após normalização e remoção de stop words.
 */
export function calculateTitleSimilarity(titleA: string, titleB: string): number {
  const normA = normalizeTextForComparison(titleA);
  const normB = normalizeTextForComparison(titleB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const tokensA = normalizeDedupTokens(titleA);
  const tokensB = normalizeDedupTokens(titleB);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection++;
  }

  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Busca duplicata léxica provável entre os posts recentes (fallback caso o embedding falhe).
 */
export function findLexicalDuplicate(
  candidateTitle: string,
  recentPosts: RecentPostTitleRef[],
  threshold: number = 0.65
): LexicalDuplicateMatch | null {
  const normCandidate = normalizeTextForComparison(candidateTitle);
  if (!normCandidate) return null;

  const candidateTokens = normalizeDedupTokens(candidateTitle);
  let bestMatch: LexicalDuplicateMatch | null = null;

  for (const post of recentPosts) {
    if (!post?.title) continue;
    const normExisting = normalizeTextForComparison(post.title);

    if (normCandidate === normExisting) {
      return {
        id: post.id,
        title: post.title,
        slug: post.slug,
        similarity: 1,
      };
    }

    const existingTokens = normalizeDedupTokens(post.title);
    if (candidateTokens.size === 0 || existingTokens.size === 0) continue;

    let intersection = 0;
    for (const token of candidateTokens) {
      if (existingTokens.has(token)) intersection++;
    }

    if (intersection < 3) continue;

    const union = candidateTokens.size + existingTokens.size - intersection;
    const similarity = union > 0 ? intersection / union : 0;

    if (similarity >= threshold && (!bestMatch || similarity > bestMatch.similarity)) {
      bestMatch = {
        id: post.id,
        title: post.title,
        slug: post.slug,
        similarity,
      };
    }
  }

  return bestMatch;
}

/**
 * Mescla as fontes cadastradas no Supabase com a lista canônica OFFICIAL_FEEDS:
 * - Nunca reativa uma fonte explicitamente marcada como `is_active: false` no banco.
 * - Identifica apenas as fontes oficiais ainda não existentes no banco para seed inicial (`feedsToInsert`).
 * - Inclui fontes personalizadas adicionais cadastradas diretamente no Supabase.
 */
export function mergeHybridFeedSources(
  dbRows: DbSourceRow[],
  officialFeeds: OfficialFeedSeed[]
): {
  feedsToInsert: Array<{ name: string; feed_url: string; website_url: string; is_active: boolean }>;
  activeFeeds: ActiveFeedSource[];
} {
  const dbByUrl = new Map<string, DbSourceRow>();
  for (const row of dbRows) {
    if (row?.feed_url) {
      dbByUrl.set(row.feed_url.trim(), row);
    }
  }

  const officialByUrl = new Map<string, OfficialFeedSeed>();
  const feedsToInsert: Array<{
    name: string;
    feed_url: string;
    website_url: string;
    is_active: boolean;
  }> = [];

  for (const seed of officialFeeds) {
    const cleanUrl = seed.url.trim();
    officialByUrl.set(cleanUrl, seed);
    if (!dbByUrl.has(cleanUrl)) {
      feedsToInsert.push({
        name: seed.name,
        feed_url: cleanUrl,
        website_url: seed.websiteUrl,
        is_active: true,
      });
    }
  }

  const activeFeeds: ActiveFeedSource[] = [];
  const seenUrls = new Set<string>();

  for (const row of dbRows) {
    const cleanUrl = row.feed_url.trim();
    if (!cleanUrl || seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);

    if (!row.is_active) {
      continue;
    }

    const official = officialByUrl.get(cleanUrl);
    activeFeeds.push({
      sourceId: row.id,
      name: official?.name || row.name,
      url: cleanUrl,
      websiteUrl: official?.websiteUrl || row.website_url || cleanUrl,
      defaultCategorySlug: official?.defaultCategorySlug || "geral",
      isCommunityOrRumor: official?.isCommunityOrRumor ?? cleanUrl.includes("reddit.com"),
    });
  }

  return { feedsToInsert, activeFeeds };
}
