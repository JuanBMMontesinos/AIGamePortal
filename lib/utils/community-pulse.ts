import { Post } from "@/types/database";
import { sanitizeMetadataText } from "@/lib/utils";

export type PulseSentimentTone = "hype" | "positive" | "mixed" | "critical" | "discussion";

export interface CommunityPulseItem {
  name: string;
  badgeLabel: string;
  tone: PulseSentimentTone;
  summary: string;
  colorClass: string;
  badgeBgClass: string;
  slug: string;
}

export interface SentimentClassification {
  tone: PulseSentimentTone;
  badgeLabel: string;
  colorClass: string;
  badgeBgClass: string;
}

/**
 * Classifica qualitativamente a recepção real descrita em `post.community_sentiment`,
 * sem fabricar porcentagens numéricas ou assumir positividade por padrão.
 */
export function classifyCommunitySentiment(
  sentimentText: string
): SentimentClassification {
  const s = (sentimentText || "").toLowerCase();

  // 1. Críticas, frustração, polêmica ou alertas (prioridade para não mascarar notícias negativas)
  if (
    s.includes("crítica") ||
    s.includes("critica") ||
    s.includes("reclama") ||
    s.includes("frustra") ||
    s.includes("polêmica") ||
    s.includes("polemica") ||
    s.includes("negativ") ||
    s.includes("preocupa") ||
    s.includes("cancelamento") ||
    s.includes("adiamento") ||
    s.includes("demiss") ||
    s.includes("decepç") ||
    s.includes("decepc") ||
    s.includes("boicote") ||
    s.includes("revolta")
  ) {
    return {
      tone: "critical",
      badgeLabel: "Críticas / Alerta",
      colorClass: "text-rose-500 dark:text-rose-400",
      badgeBgClass: "bg-rose-500/10 border-rose-500/30",
    };
  }

  // 2. Opiniões divididas, cautela ou debate
  if (
    s.includes("cautela") ||
    s.includes("debate") ||
    s.includes("divid") ||
    s.includes("misto") ||
    s.includes("mista") ||
    s.includes("ceticismo") ||
    s.includes("dúvida") ||
    s.includes("duvida")
  ) {
    return {
      tone: "mixed",
      badgeLabel: "Opiniões Divididas",
      colorClass: "text-amber-500 dark:text-amber-400",
      badgeBgClass: "bg-amber-500/10 border-amber-500/30",
    };
  }

  // 3. Hype alto / empolgação intensa
  if (
    s.includes("hype") ||
    s.includes("grande empolgação") ||
    s.includes("explosiv") ||
    s.includes("euforia") ||
    s.includes("muito positivo") ||
    s.includes("entusiasmo intenso")
  ) {
    return {
      tone: "hype",
      badgeLabel: "Hype Alto",
      colorClass: "text-brand-purple",
      badgeBgClass: "bg-brand-purple/10 border-brand-purple/30",
    };
  }

  // 4. Recepção positiva explícita
  if (
    s.includes("entusiasmo") ||
    s.includes("celebrou") ||
    s.includes("positivo") ||
    s.includes("positiva") ||
    s.includes("elogi") ||
    s.includes("otimism") ||
    s.includes("aprov") ||
    s.includes("empolga")
  ) {
    return {
      tone: "positive",
      badgeLabel: "Recepção Positiva",
      colorClass: "text-emerald-500 dark:text-emerald-400",
      badgeBgClass: "bg-emerald-500/10 border-emerald-500/30",
    };
  }

  // 5. Fallback neutro/honesto
  return {
    tone: "discussion",
    badgeLabel: "Em Discussão",
    colorClass: "text-brand-cyan",
    badgeBgClass: "bg-brand-cyan/10 border-brand-cyan/30",
  };
}

function formatPulseSummary(text: string, maxLength: number = 115): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 3).trim()}...`;
}

/**
 * Extrai itens reais de "Pulso da Comunidade" apenas de matérias com `community_sentiment` válido.
 * Retorna lista vazia se não houver matérias elegíveis (nunca injeta slugs ou notas fictícias).
 */
export function extractCommunityPulseItems(
  posts: Post[] = [],
  maxItems: number = 3
): CommunityPulseItem[] {
  const items: CommunityPulseItem[] = [];
  const seenNames = new Set<string>();

  for (const post of posts) {
    const cleanSentiment = sanitizeMetadataText(post.community_sentiment);
    if (!cleanSentiment || !post.slug) continue;

    let rawName = sanitizeMetadataText(post.game_metadata?.game_name);
    if (!rawName || rawName.toLowerCase().includes("share of")) {
      const parts = (post.title || "").split(/[:–—]/);
      rawName = parts[0]?.trim() || post.title || "";
    }

    if (!rawName) continue;

    const cleanName = rawName.length > 28 ? `${rawName.slice(0, 27)}...` : rawName;
    const lowerKey = cleanName.toLowerCase();
    if (seenNames.has(lowerKey)) continue;
    seenNames.add(lowerKey);

    const classification = classifyCommunitySentiment(cleanSentiment);

    items.push({
      name: cleanName,
      badgeLabel: classification.badgeLabel,
      tone: classification.tone,
      summary: formatPulseSummary(cleanSentiment),
      colorClass: classification.colorClass,
      badgeBgClass: classification.badgeBgClass,
      slug: post.slug,
    });

    if (items.length >= maxItems) break;
  }

  return items;
}
