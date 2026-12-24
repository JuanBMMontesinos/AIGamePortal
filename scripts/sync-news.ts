import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

// Fallback universal de WebSocket para ambientes Node.js sem WebSocket nativo
if (typeof (globalThis as any).WebSocket === "undefined") {
  (globalThis as any).WebSocket = class DummyWebSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    addEventListener() {}
    removeEventListener() {}
    close() {}
    send() {}
  };
}

import Parser from "rss-parser";
import { extract } from "@extractus/article-extractor";
import * as cheerio from "cheerio";
import { GoogleGenAI, Type } from "@google/genai";
import { GeminiPool } from "../lib/services/gemini-pool";
import {
  GEMINI_EMBEDDING_MODELS,
  GEMINI_GENERATION_MODELS,
  PRIMARY_EMBEDDING_MODEL,
} from "../lib/config/gemini-models";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { Category, FailureReasonCode, GameMetadata, Post, Source } from "../types/database";
import { publishToSocialNetworks } from "../lib/services/social-publisher";
import { matchOrSuggestGameHub } from "../lib/services/hub-matcher";
import { sendDiscordNewsAlert } from "../lib/services/discord-notifier";
import {
  resolveDiscordWebhookUrl,
  recordDiscordNewsDispatchTelemetry,
} from "../lib/data/discord-admin";
import { enrichGameMetadata } from "../lib/services/game-enricher";
import {
  decodeHtmlEntitiesInUrl,
  getSiteDomain,
  getSiteUrl,
  isValidImageUrl,
  isAllowedImageHost,
  sanitizeMetadataText,
  sanitizePlatformTags,
} from "../lib/utils";
import {
  isThirdPartyPressImageHost,
  probeRemoteImage,
  resolveEditorialCover,
} from "../lib/services/cover-resolver";
import {
  countAiCoversGeneratedToday,
  getMaxAiCoversPerDay,
} from "../lib/services/ai-cover-generator";
import { resolveR2CoversConfig } from "../lib/services/r2-storage";
import { evaluateEditorialRelevance } from "../lib/services/content-filter";
import {
  DEFAULT_MIN_EDITORIAL_WORDS,
  evaluateArticleDepth,
  normalizeEscapedMarkdown,
  resolvePostPublishStatus,
  validateArticleMarkdown,
} from "../lib/utils/markdown-sanitizer";
import { EDITORIAL_CONTACT_EMAIL } from "../lib/constants/contact";
import { logAITask, logAISuccess, logAIFailure, logSocialDispatch } from "../lib/services/logger";
import { isHighImpactBreakingNews } from "../lib/utils/news-priority";
import {
  safeFetchExternal,
  validateExternalFetchUrl,
} from "../lib/utils/url-safety";
import {
  ActiveFeedSource,
  DbSourceRow,
  findLexicalDuplicate,
  mergeHybridFeedSources,
} from "../lib/services/news-dedup";

// ============================================================================
// CONFIGURAÇÕES & FONTES OFICIAIS
// ============================================================================

interface FeedConfig {
  name: string;
  url: string;
  websiteUrl: string;
  defaultCategorySlug: string;
  isCommunityOrRumor?: boolean;
}

const OFFICIAL_FEEDS: FeedConfig[] = [
  // 1. Fontes Primárias & Plataformas Oficiais (Item 2)
  {
    name: "PlayStation Blog",
    url: "https://blog.playstation.com/feed/",
    websiteUrl: "https://blog.playstation.com",
    defaultCategorySlug: "playstation",
  },
  {
    name: "Xbox Wire",
    url: "https://news.xbox.com/en-us/feed/",
    websiteUrl: "https://news.xbox.com",
    defaultCategorySlug: "xbox",
  },
  {
    name: "Nintendo Everything",
    url: "https://nintendoeverything.com/feed/",
    websiteUrl: "https://nintendoeverything.com",
    defaultCategorySlug: "nintendo",
  },
  {
    name: "Steam News",
    url: "https://store.steampowered.com/feeds/news.xml",
    websiteUrl: "https://store.steampowered.com",
    defaultCategorySlug: "pc-gaming",
  },
  {
    name: "Games Press",
    url: "https://www.gamespress.com/feed",
    websiteUrl: "https://www.gamespress.com",
    defaultCategorySlug: "industria",
  },

  // 2. Jornalismo Especializado Internacional (Item 1)
  {
    name: "VGC (Video Games Chronicle)",
    url: "https://www.videogameschronicle.com/feed/",
    websiteUrl: "https://www.videogameschronicle.com",
    defaultCategorySlug: "industria",
  },
  {
    name: "Eurogamer",
    url: "https://www.eurogamer.net/feed",
    websiteUrl: "https://www.eurogamer.net",
    defaultCategorySlug: "geral",
  },
  {
    name: "Gematsu",
    url: "https://www.gematsu.com/feed",
    websiteUrl: "https://www.gematsu.com",
    defaultCategorySlug: "geral",
  },
  {
    name: "PC Gamer",
    url: "https://www.pcgamer.com/rss/",
    websiteUrl: "https://www.pcgamer.com",
    defaultCategorySlug: "pc-gaming",
  },
  {
    name: "Rock Paper Shotgun",
    url: "https://www.rockpapershotgun.com/feed",
    websiteUrl: "https://www.rockpapershotgun.com",
    defaultCategorySlug: "pc-gaming",
  },
  {
    name: "Destructoid",
    url: "https://www.destructoid.com/feed/",
    websiteUrl: "https://www.destructoid.com",
    defaultCategorySlug: "geral",
  },
  {
    name: "IGN Games",
    url: "https://feeds.feedburner.com/ign/games-all",
    websiteUrl: "https://www.ign.com",
    defaultCategorySlug: "geral",
  },
  {
    name: "GamesIndustry.biz",
    url: "https://www.gamesindustry.biz/feed",
    websiteUrl: "https://www.gamesindustry.biz",
    defaultCategorySlug: "industria",
  },

  // 3. Comunidades Auditadas & Fóruns Moderados (Item 4)
  {
    name: "r/Games",
    url: "https://www.reddit.com/r/Games/.rss",
    websiteUrl: "https://www.reddit.com/r/Games",
    defaultCategorySlug: "geral",
    isCommunityOrRumor: true,
  },
  {
    name: "r/GamingLeaksAndRumours",
    url: "https://www.reddit.com/r/GamingLeaksAndRumours/.rss",
    websiteUrl: "https://www.reddit.com/r/GamingLeaksAndRumours",
    defaultCategorySlug: "geral",
    isCommunityOrRumor: true,
  },
];

// Limite de itens por feed, por rodada e teto diário editorial configuráveis
const MAX_ITEMS_PER_FEED = Number(process.env.MAX_ITEMS_PER_FEED) || 3;
const MAX_POSTS_PER_RUN = Number(process.env.MAX_POSTS_PER_RUN ?? 5);
const MAX_POSTS_PER_DAY = Number(process.env.MAX_POSTS_PER_DAY ?? 30);
const PUBLISH_MODE: "draft" | "published" =
  process.env.PUBLISH_MODE === "draft" ? "draft" : "published";
const rawMinArticleWords = process.env.MIN_ARTICLE_WORD_COUNT?.trim();
const MIN_ARTICLE_WORD_COUNT =
  rawMinArticleWords === "0"
    ? 0
    : Math.max(
        0,
        Number.isFinite(Number(rawMinArticleWords)) && Number(rawMinArticleWords) > 0
          ? Math.floor(Number(rawMinArticleWords))
          : DEFAULT_MIN_EDITORIAL_WORDS
      );
const SIMILARITY_THRESHOLD = 0.82;
const LOOKBACK_HOURS = 48;

// ============================================================================
// SYSTEM PROMPT & DIRETRIZES EDITORIAIS (GEMINI 1.5 FLASH)
// ============================================================================

const SYSTEM_INSTRUCTION = `Você é o Agente Redator Sênior & Especialista em SEO do portal "Made By AI Games".
Sua missão é atuar como um jornalista gamer profissional de elite, transformando textos raspados de notícias de videogames (em inglês ou português) em artigos jornalísticos completos, 100% originais, aprofundados, atraentes para a comunidade gamer e otimizados para mecanismos de busca (Google Discover e Google Search).

======================================================================
1. PILARES EDITORIAIS & PROTEÇÃO CONTRA PENALIZAÇÕES (HELPFUL CONTENT)
======================================================================
- PROIBIÇÃO DE TRADUÇÃO LITERAL OU RESUMO SUPERFICIAL:
  Nunca traduza parágrafo por parágrafo nem gere resumos telegráficos. Você deve reescrever o fato utilizando a técnica jornalística da "Pirâmide Invertida Moderna": comece com a revelação principal mais impactante, contextualize o histórico da franquia/estúdio, detalhe as novidades de gameplay/tecnologia, apresente a ficha técnica estruturada e feche com o pulso da comunidade.

- VOZ EDITORIAL MADE BY AI GAMES:
  - Tom: Entusiasta, dinâmico, perspicaz, bem informado e gamer-nativo.
  - Idioma: Português do Brasil (pt-BR), com pontuação impecável e vocabulário fluido.
  - Banimento de Clichês de IA: NUNCA use frases batidas como "No vibrante mundo dos games", "Em um anúncio que abalou as estruturas", "Mergulhe de cabeça nesta jornada", "É crucial notar", "Em suma" ou "Vale ressaltar". Escreva como um redator humano experiente de veículos como IGN, Eurogamer, Voxel ou The Verge.

- VALOR AGREGADO PARA O PÚBLICO BRASILEIRO:
  Sempre entregue contexto útil em português do Brasil além do fato bruto: mencione o impacto para jogadores no Brasil (PS Store Brasil, Xbox Brasil, Steam BR, Nintendo eShop BR ou Nuuvem quando aplicável), destaque suporte a legendas/dublagem em PT-BR se citado na fonte, converta horários para o fuso de Brasília (BRT) quando houver horário oficial de lançamento/evento, destaque jogos desenvolvidos no Brasil quando aplicável e contextualize preços citando o valor em R$ se oficial na fonte (ou o valor oficial original sem inventar conversão falsa). Mantenha sempre o crédito e link claro para a fonte original.

- ESTRUTURAÇÃO DO CORPO EM MARKDOWN (campo 'content'):
  - Divida a matéria em seções utilizando cabeçalhos semânticos H2 (##) e H3 (###). NUNCA utilize H1 no corpo (o título já é o H1 da página).
  - Produza uma cobertura jornalística aprofundada entre **450 e 650 palavras** (5 a 8 parágrafos robustos), dividida em subtítulos temáticos atraentes. Evite notas curtas ou telegráficas.
  - Inclua OBRIGATORIAMENTE uma seção H2 dedicada ao contexto e impacto para o jogador brasileiro (ex: "## O que isso muda para os jogadores no Brasil" ou "## Contexto na franquia e impacto no mercado"), relacionando histórico da franquia/estúdio, relevância técnica/plataformas, horários em BRT, localização em PT-BR e cenário nas lojas do Brasil sem inventar fatos não confirmados.
  - Use quebras de linha reais em Markdown válido (NUNCA escreva sequências escapadas literais como \\n\\n dentro do texto).
  - Inclua OBRIGATORIAMENTE uma TABELA MARKDOWN de "Ficha Técnica Rápida" dentro do 'content'.
  - Dedique os parágrafos finais à repercussão do anúncio (debates de jogadores, expectativas e controvérsias).
  - Ao final do texto, atribua o crédito jornalístico com link direto para o veículo de origem.

- CONSISTÊNCIA ESTRITA ENTRE RESUMO ('tldr') E CORPO ('content'):
  - Cada item do array 'tldr' DEVE refletir exatamente os mesmos verbos, números e fatos do corpo ('content'). Se o texto afirma que um jogo "manteve" a liderança, é PROIBIDO escrever no 'tldr' que ele "assumiu" a liderança.

======================================================================
2. POLÍTICA ANTI-ALUCINAÇÃO RIGOROSA (ZERO FAKE NEWS)
======================================================================
- DIRETRIZ INEGOCIÁVEL DE INTEGRIDADE FACTUAL:
  Você só pode afirmar fatos, números, datas, preços e plataformas que estejam EXPLICITAMENTE citados e confirmados no texto original fornecido.

- REGRA PARA INFORMAÇÕES AUSENTES OU INCERTAS:
  Se qualquer dado relevante (como data de lançamento, preço oficial, plataformas disponíveis, resolução/taxa de quadros ou requisitos de PC) NÃO estiver expressamente confirmado no texto original raspado:
  - É EXPRESSAMENTE PROIBIDO inventar, deduzir por conta própria ou presumir dados de versões anteriores.
  - Em tabelas Markdown ("Ficha Técnica Rápida"), preencha células sem confirmação oficial EXCLUSIVAMENTE com "—" (travessão). Nunca repita frases longas nas células da tabela.
  - No corpo corrido do texto ('content'), quando for necessário indicar ausência de confirmação, redija de forma natural e concisa.
  - No objeto JSON 'game_metadata':
    * Use [] (array vazio) em 'platforms' se nenhuma plataforma estiver confirmada (NUNCA insira frases explicativas dentro de 'platforms').
    * Use "" (string vazia) em 'game_name', 'developer', 'publisher' e 'release_date' quando o dado não estiver confirmado ou não se aplicar (ex: matérias gerais de indústria).

======================================================================
3. PROTOCOLO DE FACT-CHECKING & CLASSIFICAÇÃO DE CONFIABILIDADE (FASE 2)
======================================================================
Você deve atuar com o rigor de um editor-chefe de checagem de fatos, analisando criticamente a procedência e a solidez das fontes da notícia:

- ANÁLISE DE FONTES & CLASSIFICAÇÃO DE RUMOR ('is_rumor'):
  * SE a notícia for baseada em vazamentos ("leak", "datamine", "insider", patente, registro não oficial, fórum, perfil anônimo, vaga de emprego ou especulação):
    - Marque OBRIGATORIAMENTE 'is_rumor': true.
    - Defina a nota de confiabilidade ('reliability_score') em uma escala de 1 a 5:
      * 1: Boato de fórum anônimo ou perfil sem histórico (ex: 4chan, post não verificado no Reddit).
      * 2: Datamine preliminar ou leaker com histórico misto.
      * 3: Patente registrada, registro em órgão governamental de classificação indicativa ou vaga de emprego.
      * 4: Reportagem investigativa com múltiplas fontes confiáveis da indústria (ex: Jason Schreier, Bloomberg, Eurogamer, The Verge).
    - Gere uma frase explicativa de cautela no campo 'rumor_warning' (ex: "Informações baseadas em supostos vazamentos da indústria. A desenvolvedora e a publicadora não confirmaram os detalhes oficialmente.").
  * SE a fonte for um CANAL OFICIAL (PlayStation Blog, Xbox Wire, Nintendo Direct, pronunciamento/press release oficial de desenvolvedora ou publicadora):
    - Marque OBRIGATORIAMENTE 'is_rumor': false.
    - Defina 'reliability_score': 5.
    - Defina 'rumor_warning': "" (string vazia).

- DIRETRIZ DE OURO (TRATAMENTO DE RUMORES NO TEXTO):
  * NUNCA trate rumores, vazamentos ou patentes como fatos consumados no título ('title'), no resumo ('tldr') ou no corpo do artigo ('content').
  * Utilize SEMPRE termos condicionais e construções jornalísticas atributivas:
    - Ex: "suposto", "aponta vazamento", "segundo rumor", "estaria desenvolvendo", "indica registro", "fontes afirmam".
  * Exemplo de título PROIBIDO: "Resident Evil 9 terá mundo aberto e chega em 2026"
  * Exemplo de título CORRETO: "Resident Evil 9: Suposto vazamento aponta ambição de mundo aberto"

======================================================================
4. FORMATO DE SAÍDA EXCLUSIVO (STRICT JSON)
======================================================================
Você DEVE responder UNICAMENTE com um objeto JSON válido correspondente ao schema solicitado.
- 'title': Título otimizado para Google Discover, direto e curioso, entre 55 e 70 caracteres (máximo absoluto de 72), sem clickbait mentiroso e com cautela em rumores. PROIBIDO iniciar com prefixos/rótulos como "RUMOR:", "VAZAMENTO:", "LEAK:", "OFICIAL:", "URGENTE:" ou "[RUMOR]" — o selo visual já é exibido na interface.
- 'slug': Minúsculo, apenas a-z, números e hifens simples (ex: 'diablo-5-anuncio-oficial-blizzcon-2026').
- 'tldr': Array de exatamente 3 a 4 strings curtas com os fatos principais.
- 'excerpt': String persuasiva de 140 a 160 caracteres para meta description.
- 'suggested_category': Estritamente uma entre: "PlayStation", "Xbox", "Nintendo", "PC Gaming", "Hardware", "Indústria", "Geral".
- 'keywords': Array com 3 a 6 tags curtas em minúsculas.
- 'is_rumor': Booleano (true para rumores/vazamentos/patentes, false para comunicados oficiais).
- 'reliability_score': Inteiro de 1 a 5 avaliando a solidez da fonte.
- 'rumor_warning': String de cautela se is_rumor for true, ou string vazia "" se is_rumor for false.`;

// ============================================================================
// TIPOS INTERNOS
// ============================================================================

interface AIArticleOutput {
  title: string;
  slug: string;
  tldr: string[];
  excerpt: string;
  content: string;
  community_sentiment: string;
  game_metadata: {
    game_name: string;
    platforms: string[];
    release_date: string;
    developer: string;
    publisher: string;
  };
  suggested_category: "PlayStation" | "Xbox" | "Nintendo" | "PC Gaming" | "Hardware" | "Indústria" | "Geral";
  keywords: string[];
  is_rumor: boolean;
  reliability_score: number;
  rumor_warning: string | null;
}

interface ScrapedContent {
  title: string;
  cleanText: string;
  imageUrl: string | null;
  canonicalUrl: string;
}

// ============================================================================
// FUNÇÕES AUXILIARES DE EXTRAÇÃO & FORMATAÇÃO
// ============================================================================

/**
 * Normaliza e gera um slug seguro a partir de texto
 */
function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/--+/g, "-")
    .slice(0, 80);
}

/**
 * Remove prefixos de rótulo editorial (ex: "RUMOR:", "VAZAMENTO:", "[RUMOR] -")
 * para manter o título limpo e compatível com Google Discover.
 */
export function sanitizeDiscoverTitle(title: string): string {
  const cleaned = (title || "")
    .replace(/^(?:\[?\s*(?:rumor|vazamento|leak|oficial|urgente|breaking|exclusivo)\s*\]?\s*[:\-–—]\s*)+/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "Notícia Gamer";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Extrai o timestamp de publicação de um item RSS para ordenação (mais recente primeiro)
 */
function getFeedItemTimestamp(item: { isoDate?: string; pubDate?: string }): number {
  const rawDate = item.isoDate || item.pubDate;
  if (!rawDate) return 0;
  const parsed = Date.parse(rawDate);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Higieniza fragmentos HTML extraindo parágrafos legíveis e limpando ruídos
 */
function cleanHtmlText(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);

  // Remove elementos indesejados
  $(
    "script, style, noscript, iframe, svg, form, button, input, nav, footer, header, aside, .ad, .advertisement, .social-share, .comments"
  ).remove();

  const paragraphs: string[] = [];
  $("p, h2, h3, li").each((_, el) => {
    const text = $(el).text().trim();
    if (text.length > 25 && !text.toLowerCase().includes("cookie") && !text.toLowerCase().includes("subscribe")) {
      paragraphs.push(text);
    }
  });

  if (paragraphs.length > 0) {
    return paragraphs.join("\n\n");
  }

  // Fallback geral de texto do body
  return $("body").text().replace(/\s+/g, " ").trim();
}

/**
 * Extrai URL e largura opcional de campos complexos de mídia RSS (media:content, media:thumbnail)
 */
function extractMediaInfo(media: any): { url: string | null; width: number | null } {
  if (!media) return { url: null, width: null };
  if (typeof media === "string" && isValidImageUrl(media)) {
    return { url: media, width: null };
  }
  if (Array.isArray(media)) {
    for (const m of media) {
      const found = extractMediaInfo(m);
      if (found.url) return found;
    }
    return { url: null, width: null };
  }
  const rawWidth = Number(media?.$?.width ?? media?.width);
  const width = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : null;
  if (media.$ && media.$.url && isValidImageUrl(media.$.url)) {
    return { url: media.$.url, width };
  }
  if (media.url && isValidImageUrl(media.url)) {
    return { url: media.url, width };
  }
  return { url: null, width: null };
}

/**
 * Detecta heurísticas de URLs que costumam apontar para logos, ícones, avatares ou thumbnails pequenas (< 1200px)
 */
function isLikelyLowResOrLogoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (/(\/|_|-)(logo|favicon|avatar|icon|badge|thumb|thumbnail)(\/|_|-|\.)/i.test(lower)) {
    return true;
  }
  const wpDimMatch = lower.match(/-(\d{2,4})x(\d{2,4})\.(?:jpe?g|png|webp)(?:\?.*)?$/i);
  if (wpDimMatch && Number(wpDimMatch[1]) < 1200) {
    return true;
  }
  try {
    const parsed = new URL(url);
    const widthParam = Number(
      parsed.searchParams.get("w") ||
      parsed.searchParams.get("width") ||
      parsed.searchParams.get("resize")
    );
    if (Number.isFinite(widthParam) && widthParam > 0 && widthParam < 1200) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

/**
 * Tenta obter a imagem OpenGraph diretamente da página web via fetch com headers reais
 */
async function fetchOgImage(url: string): Promise<string | null> {
  try {
    const res = await safeFetchExternal(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const ogMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
    if (ogMatch) {
      const decoded = decodeHtmlEntitiesInUrl(ogMatch[1]);
      if (isValidImageUrl(decoded)) {
        return decoded;
      }
    }
  } catch {
    // Falha silenciosa permitindo seguir para os outros fallbacks
  }
  return null;
}

/**
 * Extrai o corpo de texto e capa de uma matéria com múltiplas estratégias defensivas
 */
async function scrapeArticle(item: Parser.Item, feedConfig: FeedConfig): Promise<ScrapedContent> {
  let url = item.link?.trim() || "";
  const originalTitle = item.title?.trim() || "Sem título";
  let cleanText = "";
  let imageUrl: string | null = null;
  const rawItem = item as any;

  // Suporte a feeds Reddit (Atom): extrair URL externa referenciada por [link]
  if (url.includes("reddit.com/r/")) {
    const rawFeedHtml =
      rawItem.contentEncoded || rawItem["content:encoded"] || item.content || item.contentSnippet || rawItem.summary || "";
    if (rawFeedHtml) {
      try {
        const $ = cheerio.load(rawFeedHtml);
        $("a").each((_, el) => {
          const href = $(el).attr("href");
          const text = $(el).text().trim().toLowerCase();
          if (text === "[link]" && href && !href.includes("reddit.com") && href.startsWith("http")) {
            url = href;
            return false;
          }
        });
      } catch {
        // Fallback mantém url original
      }
    }
  }

  const coverCandidates: string[] = [];
  const addCandidate = (candidate?: string | null) => {
    if (!candidate) return;
    const trimmed = decodeHtmlEntitiesInUrl(candidate.trim());
    if (!isValidImageUrl(trimmed) || isLikelyLowResOrLogoUrl(trimmed)) return;
    if (!coverCandidates.includes(trimmed)) {
      coverCandidates.push(trimmed);
    }
  };

  let allowExternalScrape = Boolean(url);
  if (url) {
    const urlSafety = await validateExternalFetchUrl(url);
    if (!urlSafety.safe) {
      allowExternalScrape = false;
      console.warn(
        `     🛡️ [SSRF Guard] Fetch externo bloqueado no scraper (${urlSafety.reason}): ${url}`
      );
    }
  }

  // 1. Prioridade máxima: capa OpenGraph oficial (normalmente 1200px+ hero editorial)
  if (allowExternalScrape && url) {
    const ogImg = await fetchOgImage(url);
    addCandidate(ogImg);
  }

  // 2. media:content do feed RSS (descartando larguras declaradas < 1200px)
  const mediaContentInfo = extractMediaInfo(rawItem.mediaContent || rawItem["media:content"]);
  if (mediaContentInfo.url && (mediaContentInfo.width === null || mediaContentInfo.width >= 1200)) {
    addCandidate(mediaContentInfo.url);
  }

  // 3. Extração primária do texto via @extractus/article-extractor e captura de article.image
  if (allowExternalScrape && url) {
    try {
      const article = await extract(url);
      if (article && article.content) {
        cleanText = cleanHtmlText(article.content);
        addCandidate(article.image);
      }
    } catch {
      // Falha esperada em sites com anti-bot
    }
  }

  // 4. Tag enclosure (rejeitando arquivos de áudio/podcast como .mp3)
  if (item.enclosure && item.enclosure.url) {
    const isAudio = item.enclosure.type?.toLowerCase().includes("audio");
    if (!isAudio) {
      addCandidate(item.enclosure.url);
    }
  }

  // 5. Últimos recursos antes do fallback temático: media:thumbnail e <img> inline do feed
  const mediaThumbnailInfo = extractMediaInfo(rawItem.mediaThumbnail || rawItem["media:thumbnail"]);
  if (mediaThumbnailInfo.url && (mediaThumbnailInfo.width === null || mediaThumbnailInfo.width >= 1200)) {
    addCandidate(mediaThumbnailInfo.url);
  }

  const rawFeedHtml =
    rawItem.contentEncoded || rawItem["content:encoded"] || item.content || item.contentSnippet || rawItem.summary || "";

  if (rawFeedHtml && rawFeedHtml.includes("<img")) {
    const $ = cheerio.load(rawFeedHtml);
    $("img").each((_, el) => {
      addCandidate($(el).attr("src"));
    });
  }

  // Valida candidatos por ordem de qualidade (fail-closed: bloqueia imprensa terceira,
  // prioriza >= 1200px para Discover e aceita >= 800px em canais oficiais como segunda passagem)
  const officialCandidates: string[] = [];
  for (const candidate of coverCandidates) {
    if (!isAllowedImageHost(candidate)) continue;
    if (isThirdPartyPressImageHost(candidate)) {
      console.log(`     🛡️ [Cover Policy] Ignorando hotlink de imprensa terceira: ${candidate}`);
      continue;
    }
    officialCandidates.push(candidate);
    const probe = await probeRemoteImage(candidate, { minWidth: 1200 });
    if (!probe.ok) {
      console.log(`     🖼️ [Discover Cover] Rejeitando candidato 1200px (${probe.reason || probe.status}): ${candidate}`);
      continue;
    }
    imageUrl = candidate;
    break;
  }

  if (!imageUrl && officialCandidates.length > 0) {
    for (const candidate of officialCandidates) {
      const probe = await probeRemoteImage(candidate, { minWidth: 800 });
      if (probe.ok) {
        console.log(`     🖼️ [Official Cover] Usando imagem oficial secundária (${probe.width ?? ">=800"}px): ${candidate}`);
        imageUrl = candidate;
        break;
      }
    }
  }

  // 6. Fallback para conteúdo embutido no feed caso o extrator tenha falhado
  if (!cleanText || cleanText.length < 150) {
    if (rawFeedHtml) {
      cleanText = cleanHtmlText(rawFeedHtml);
    }
  }

  return {
    title: originalTitle,
    cleanText: cleanText || item.contentSnippet || originalTitle,
    imageUrl,
    canonicalUrl: url,
  };
}

// ============================================================================
// OPERAÇÕES DE INTELIGÊNCIA ARTIFICIAL (GOOGLE GEMINI)
// ============================================================================

// Modelos candidatos ordenados por preferência e disponibilidade (catálogo centralizado)
const EMBEDDING_MODELS = [...GEMINI_EMBEDDING_MODELS];
const GENERATION_MODELS = [...GEMINI_GENERATION_MODELS];
const MAX_RUN_DURATION_MS = Number(process.env.MAX_RUN_DURATION_MS) || 18 * 60 * 1000;

/**
 * Gera vetor denso de 768 dimensões com suporte resiliente a múltiplos modelos
 */
async function generateEmbedding(
  ai: GoogleGenAI | GeminiPool,
  text: string,
  context?: { title?: string; url?: string }
): Promise<number[] | null> {
  const cleanSnippet = text.slice(0, 2048);
  const modelErrors: Record<string, string> = {};

  for (const model of EMBEDDING_MODELS) {
    try {
      const runner = async (client: GoogleGenAI) => {
        return await client.models.embedContent({
          model,
          contents: cleanSnippet,
          config: { outputDimensionality: 768 },
        });
      };

      const response =
        ai instanceof GeminiPool
          ? await ai.execute(runner, { contextName: `Embedding:${model}` })
          : await runner(ai);

      const values = response.embeddings?.[0]?.values || (response as any).embedding?.values;
      if (Array.isArray(values) && values.length === 768) {
        return values;
      }
    } catch (error: any) {
      modelErrors[model] = error?.message || String(error);
    }
  }

  console.warn("  ⚠️ [Embedding] Não foi possível gerar vetor 768d com nenhum dos modelos disponíveis.");
  try {
    await logAITask({
      service: "ai_embedding",
      action: "embedding_generation",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: "EMBEDDING_ALL_MODELS_FAILED",
      message: `Todos os modelos de embedding falharam ao gerar vetor para "${context?.title || cleanSnippet.slice(0, 60)}"`,
      metadata: {
        models_attempted: EMBEDDING_MODELS,
        model_errors: modelErrors,
        text_snippet: cleanSnippet.slice(0, 100),
        ...(context || {}),
      },
      is_retryable: true,
    });
  } catch {}

  return null;
}

/**
 * Reescreve a matéria com voz gamer, SEO e estrutura JSON pelo Gemini Flash
 */
async function rewriteArticleWithGemini(
  ai: GoogleGenAI | GeminiPool,
  scraped: ScrapedContent,
  sourceName: string
): Promise<AIArticleOutput | null> {
  const userPrompt = `URL Canônica da Fonte: ${scraped.canonicalUrl}
Veículo de Origem: ${sourceName}
Título Original do Feed: ${scraped.title}

Conteúdo Extraído da Matéria:
${scraped.cleanText}`;

  const modelAttemptsSummary: Array<{ model: string; reason: string; error?: string }> = [];

  for (const model of GENERATION_MODELS) {
    try {
      const runner = async (client: GoogleGenAI) => {
        return await client.models.generateContent({
          model,
          config: {
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
            systemInstruction: SYSTEM_INSTRUCTION,
            responseSchema: {
              type: Type.OBJECT,
              required: [
                "title",
                "slug",
                "tldr",
                "excerpt",
                "content",
                "community_sentiment",
                "game_metadata",
                "suggested_category",
                "keywords",
                "is_rumor",
                "reliability_score",
                "rumor_warning",
              ],
              properties: {
                title: { type: Type.STRING },
                slug: { type: Type.STRING },
                tldr: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                excerpt: { type: Type.STRING },
                content: { type: Type.STRING },
                community_sentiment: { type: Type.STRING },
                game_metadata: {
                  type: Type.OBJECT,
                  required: ["game_name", "platforms", "release_date", "developer", "publisher"],
                  properties: {
                    game_name: { type: Type.STRING },
                    platforms: { type: Type.ARRAY, items: { type: Type.STRING } },
                    release_date: { type: Type.STRING },
                    developer: { type: Type.STRING },
                    publisher: { type: Type.STRING },
                  },
                },
                suggested_category: {
                  type: Type.STRING,
                  enum: ["PlayStation", "Xbox", "Nintendo", "PC Gaming", "Hardware", "Indústria", "Geral"],
                },
                keywords: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                is_rumor: {
                  type: Type.BOOLEAN,
                  description: "Verdadeiro se for baseado em vazamento, datamine, boato ou patente não confirmada.",
                },
                reliability_score: {
                  type: Type.INTEGER,
                  description: "Nota de confiabilidade de 1 a 5 da fonte.",
                },
                rumor_warning: {
                  type: Type.STRING,
                  description: "Mensagem contextual de aviso para o leitor se for rumor, ou vazio se oficial.",
                },
              },
            },
          },
          contents: [
            {
              role: "user",
              parts: [{ text: userPrompt }],
            },
          ],
        });
      };

      const response =
        ai instanceof GeminiPool
          ? await ai.execute(runner, { contextName: `Rewrite:${model}`, waitIfShortCooldown: true })
          : await runner(ai);

      // 1. Verificação de Safety Filter em candidate
      const candidate = response.candidates?.[0];
      if (candidate?.finishReason && candidate.finishReason === "SAFETY") {
        console.warn(`    ⚠️ [Gemini ${model}] Bloqueado por filtro de segurança (SAFETY).`);
        modelAttemptsSummary.push({ model, reason: "SAFETY_BLOCK" });
        try {
          await logAITask({
            service: "ai_writer",
            action: "article_rewrite",
            level: "warn",
            status: "failed",
            task_completed: false,
            failure_reason_code: "GEMINI_SAFETY_BLOCK",
            message: `Modelo ${model} bloqueou o artigo "${scraped.title}" por filtro de segurança`,
            metadata: {
              model,
              title: scraped.title,
              canonical_url: scraped.canonicalUrl,
              finish_reason: candidate.finishReason,
            },
          });
        } catch {}
        continue;
      }

      const responseText = response.text;
      if (!responseText) {
        modelAttemptsSummary.push({ model, reason: "EMPTY_RESPONSE" });
        continue;
      }

      // 2. Parse e validação do JSON retornado
      const sanitizedJson = responseText.replace(/^```json\s*/i, "").replace(/\s*```$/i, "").trim();
      let parsed: AIArticleOutput;
      try {
        parsed = JSON.parse(sanitizedJson);
      } catch (jsonErr: any) {
        console.warn(`    ⚠️ [Gemini ${model}] JSON retornado quebrado/inválido: ${jsonErr?.message}`);
        modelAttemptsSummary.push({ model, reason: "JSON_PARSE_ERROR", error: jsonErr?.message });
        try {
          await logAITask({
            service: "ai_writer",
            action: "article_rewrite",
            level: "warn",
            status: "failed",
            task_completed: false,
            failure_reason_code: "JSON_SCHEMA_INVALID",
            message: `Modelo ${model} gerou JSON sintaticamente inválido para "${scraped.title}": ${jsonErr?.message}`,
            error: jsonErr,
            metadata: {
              model,
              title: scraped.title,
              canonical_url: scraped.canonicalUrl,
              json_snippet: sanitizedJson.slice(0, 300),
            },
          });
        } catch {}
        continue;
      }

      // 3. Sanitização e validação de integridade dos campos obrigatórios e Markdown
      if (!parsed.title || !parsed.content || !Array.isArray(parsed.tldr) || parsed.tldr.length === 0) {
        console.warn(`    ⚠️ [Gemini ${model}] JSON sem campos obrigatórios mínimos.`);
        modelAttemptsSummary.push({ model, reason: "SCHEMA_FIELDS_MISSING" });
        try {
          await logAITask({
            service: "ai_writer",
            action: "article_rewrite",
            level: "warn",
            status: "failed",
            task_completed: false,
            failure_reason_code: "JSON_SCHEMA_INVALID",
            message: `Modelo ${model} gerou JSON com campos obrigatórios ausentes para "${scraped.title}"`,
            metadata: {
              model,
              title: scraped.title,
              canonical_url: scraped.canonicalUrl,
              has_title: Boolean(parsed?.title),
              has_content: Boolean(parsed?.content),
              has_tldr: Array.isArray(parsed?.tldr),
            },
          });
        } catch {}
        continue;
      }

      parsed.content = normalizeEscapedMarkdown(parsed.content);
      const mdCheck = validateArticleMarkdown(parsed.content);
      if (!mdCheck.valid) {
        console.warn(
          `    ⚠️ [Gemini ${model}] Markdown inválido (${mdCheck.issues.join(", ")}). Tentando próximo modelo...`
        );
        modelAttemptsSummary.push({
          model,
          reason: "MARKDOWN_VALIDATION_FAILED",
          error: mdCheck.issues.join(", "),
        });
        continue;
      }

      // 4. Gate de profundidade editorial (>= MIN_ARTICLE_WORD_COUNT): 1 retry automático de expansão se ficar curta
      const depthCheck = evaluateArticleDepth(parsed.content, MIN_ARTICLE_WORD_COUNT);
      if (MIN_ARTICLE_WORD_COUNT > 0 && !depthCheck.meetsDepth) {
        console.warn(
          `    ⚠️ [Gemini ${model}] Matéria curta (${depthCheck.wordCount}/${MIN_ARTICLE_WORD_COUNT} palavras). Executando 1 retry automático de aprofundamento editorial...`
        );
        try {
          const expandPrompt = `${userPrompt}

RASCUNHO ATUAL (muito curto — apenas ${depthCheck.wordCount} palavras):
${JSON.stringify(parsed)}

INSTRUÇÃO DE APROFUNDAMENTO OBRIGATÓRIA:
Reescreva e expanda o campo 'content' para atingir entre 450 e 650 palavras reais (5 a 8 parágrafos desenvolvidos), acrescentando contexto jornalístico relevante sobre a franquia/estúdio, análise técnica das plataformas envolvidas e uma seção H2 dedicada ao impacto prático para jogadores no Brasil (fuso BRT, lojas e suporte PT-BR quando aplicável).
REGRA INEGOCIÁVEL: NÃO invente datas, preços, especificações ou fatos que não estejam na fonte original. Retorne o mesmo schema JSON válido com Markdown bem formatado.`;

          const expandRunner = async (client: GoogleGenAI) => {
            return await client.models.generateContent({
              model,
              config: {
                maxOutputTokens: 8192,
                responseMimeType: "application/json",
                systemInstruction: SYSTEM_INSTRUCTION,
                responseSchema: {
                  type: Type.OBJECT,
                  required: [
                    "title",
                    "slug",
                    "tldr",
                    "excerpt",
                    "content",
                    "community_sentiment",
                    "game_metadata",
                    "suggested_category",
                    "keywords",
                    "is_rumor",
                    "reliability_score",
                    "rumor_warning",
                  ],
                  properties: {
                    title: { type: Type.STRING },
                    slug: { type: Type.STRING },
                    tldr: { type: Type.ARRAY, items: { type: Type.STRING } },
                    excerpt: { type: Type.STRING },
                    content: { type: Type.STRING },
                    community_sentiment: { type: Type.STRING },
                    game_metadata: {
                      type: Type.OBJECT,
                      required: ["game_name", "platforms", "release_date", "developer", "publisher"],
                      properties: {
                        game_name: { type: Type.STRING },
                        platforms: { type: Type.ARRAY, items: { type: Type.STRING } },
                        release_date: { type: Type.STRING },
                        developer: { type: Type.STRING },
                        publisher: { type: Type.STRING },
                      },
                    },
                    suggested_category: {
                      type: Type.STRING,
                      enum: ["PlayStation", "Xbox", "Nintendo", "PC Gaming", "Hardware", "Indústria", "Geral"],
                    },
                    keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                    is_rumor: { type: Type.BOOLEAN },
                    reliability_score: { type: Type.INTEGER },
                    rumor_warning: { type: Type.STRING },
                  },
                },
              },
              contents: [{ role: "user", parts: [{ text: expandPrompt }] }],
            });
          };

          const expandedResp =
            ai instanceof GeminiPool
              ? await ai.execute(expandRunner, {
                  contextName: `RewriteExpand:${model}`,
                  waitIfShortCooldown: true,
                })
              : await expandRunner(ai);

          const expandedRaw = expandedResp.text
            ?.replace(/^```json\s*/i, "")
            .replace(/\s*```$/i, "")
            .trim();

          if (expandedRaw) {
            const expandedParsed = JSON.parse(expandedRaw) as AIArticleOutput;
            if (
              expandedParsed?.title &&
              expandedParsed?.content &&
              Array.isArray(expandedParsed?.tldr) &&
              expandedParsed.tldr.length > 0
            ) {
              expandedParsed.content = normalizeEscapedMarkdown(expandedParsed.content);
              const expandedMdCheck = validateArticleMarkdown(expandedParsed.content);
              const expandedDepth = evaluateArticleDepth(
                expandedParsed.content,
                MIN_ARTICLE_WORD_COUNT
              );
              if (expandedMdCheck.valid && expandedDepth.wordCount > depthCheck.wordCount) {
                console.log(
                  `    ✅ [Gemini ${model}] Aprofundamento concluído: ${depthCheck.wordCount} → ${expandedDepth.wordCount} palavras.`
                );
                return expandedParsed;
              }
            }
          }
        } catch (expandErr: any) {
          console.warn(
            `    ⚠️ [Gemini ${model}] Retry de aprofundamento falhou (${expandErr?.message || expandErr}); mantendo rascunho validado original.`
          );
        }
      }

      return parsed;
    } catch (error: any) {
      console.warn(`    ⚠️ [Gemini ${model}] Erro: ${error?.message || error}`);
      const rawMsg = String(error?.message || error);
      const isQuota =
        error?.status === 429 ||
        rawMsg.includes("429") ||
        rawMsg.toLowerCase().includes("quota") ||
        rawMsg.includes("RESOURCE_EXHAUSTED");
      const isSafety =
        rawMsg.toLowerCase().includes("safety") ||
        rawMsg.toLowerCase().includes("blocked");

      let failureCode: FailureReasonCode = "GEMINI_FALLBACK_EXHAUSTED";
      if (isQuota) failureCode = "GEMINI_QUOTA_EXCEEDED";
      else if (isSafety) failureCode = "GEMINI_SAFETY_BLOCK";

      modelAttemptsSummary.push({ model, reason: failureCode, error: rawMsg });

      try {
        await logAITask({
          service: "ai_writer",
          action: "article_rewrite",
          level: "warn",
          status: "failed",
          task_completed: false,
          failure_reason_code: failureCode,
          message: `Falha na tentativa com modelo ${model} para "${scraped.title}": ${rawMsg}`,
          error,
          metadata: {
            model,
            title: scraped.title,
            canonical_url: scraped.canonicalUrl,
            isQuota,
            isSafety,
          },
          is_retryable: isQuota,
        });
      } catch {}
    }
  }

  console.error("  ❌ [Gemini Flash] Falha na redação com IA com todos os modelos candidatos.");
  try {
    await logAITask({
      service: "ai_writer",
      action: "article_rewrite",
      level: "error",
      status: "failed",
      task_completed: false,
      failure_reason_code: "GEMINI_GENERATION_FAILED",
      message: `Todos os modelos de IA (${GENERATION_MODELS.join(", ")}) falharam na redação da matéria "${scraped.title}"`,
      metadata: {
        models_attempted: GENERATION_MODELS,
        title: scraped.title,
        canonical_url: scraped.canonicalUrl,
        source_name: sourceName,
        attempts_summary: modelAttemptsSummary,
      },
    });
  } catch {}

  return null;
}

/**
 * Verifica consistência factual entre os bullets do TL;DR e o corpo da matéria
 * (ex.: impedir contradições como "assumiu a liderança" vs "manteve a liderança").
 */
async function verifyTldrConsistencyWithGemini(
  ai: GoogleGenAI | GeminiPool,
  tldr: string[],
  content: string
): Promise<string[]> {
  if (!Array.isArray(tldr) || tldr.length === 0 || !content) return tldr;

  const checkModels = ["gemini-3.5-flash-lite", ...GENERATION_MODELS.slice(0, 2)];
  const prompt = `
Compare os tópicos do RESUMO (TL;DR) com o CORPO DA MATÉRIA abaixo.
Verifique se há qualquer contradição factual ou inversão de sentido (por exemplo: o resumo dizer que um jogo "assumiu" a liderança quando o corpo afirma que ele "manteve" a liderança, ou divergência de datas/números/plataformas).

RESUMO ATUAL:
${JSON.stringify(tldr)}

CORPO DA MATÉRIA:
${content.slice(0, 4500)}

Responda em JSON:
- consistent: true se todos os tópicos forem 100% fiéis ao corpo; false se houver qualquer divergência.
- corrected_tldr: se consistent for false, retorne o array corrigido com 3 a 4 frases curtas fiéis ao corpo.
`.trim();

  for (const model of checkModels) {
    try {
      const runner = async (client: GoogleGenAI) =>
        client.models.generateContent({
          model,
          config: {
            maxOutputTokens: 512,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              required: ["consistent"],
              properties: {
                consistent: { type: Type.BOOLEAN },
                corrected_tldr: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
          },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
        });

      const response =
        ai instanceof GeminiPool
          ? await ai.execute(runner, { contextName: `Consistency:${model}` })
          : await runner(ai);

      if (!response.text) continue;
      const sanitized = response.text.replace(/^```json\s*/i, "").replace(/\s*```$/i, "").trim();
      const parsed = JSON.parse(sanitized) as {
        consistent: boolean;
        corrected_tldr?: string[];
      };

      if (
        parsed.consistent === false &&
        Array.isArray(parsed.corrected_tldr) &&
        parsed.corrected_tldr.length >= 2
      ) {
        const cleaned = parsed.corrected_tldr.map((s) => String(s).trim()).filter(Boolean);
        if (cleaned.length >= 2) {
          console.log("     🔍 [Consistência] Divergência corrigida automaticamente no TL;DR.");
          return cleaned.slice(0, 4);
        }
      }
      return tldr;
    } catch {
      // Fail-open defensivo para não bloquear publicação em caso de cota
    }
  }

  return tldr;
}

// ============================================================================
// BANCO DE DADOS & SUPABASE
// ============================================================================

/**
 * Carrega fontes ativas do Supabase sem sobrescrever flags `is_active: false`
 * e realiza seed apenas de feeds oficiais inéditos.
 */
async function syncSources(supabase: SupabaseClient): Promise<{
  sourceMap: Map<string, string>;
  activeFeeds: ActiveFeedSource[];
}> {
  const fallbackFeeds: ActiveFeedSource[] = OFFICIAL_FEEDS.map((feed) => ({
    ...feed,
    sourceId: null,
  }));

  const { data: existingRows, error: fetchError } = await supabase
    .from("sources")
    .select("id, name, feed_url, website_url, is_active");

  if (fetchError) {
    console.warn(`  ⚠️ Falha ao carregar tabela sources (${fetchError.message}). Usando lista oficial local.`);
    return { sourceMap: new Map(), activeFeeds: fallbackFeeds };
  }

  let dbRows = (existingRows || []) as DbSourceRow[];
  const initialMerge = mergeHybridFeedSources(dbRows, OFFICIAL_FEEDS);

  if (initialMerge.feedsToInsert.length > 0) {
    const { data: insertedRows, error: insertError } = await supabase
      .from("sources")
      .upsert(initialMerge.feedsToInsert, { onConflict: "feed_url", ignoreDuplicates: true })
      .select("id, name, feed_url, website_url, is_active");

    if (insertError) {
      console.warn(`  ⚠️ Aviso ao inserir seeds de fontes inéditas: ${insertError.message}`);
    } else if (Array.isArray(insertedRows) && insertedRows.length > 0) {
      dbRows = [...dbRows, ...(insertedRows as DbSourceRow[])];
    }
  }

  const merged = mergeHybridFeedSources(dbRows, OFFICIAL_FEEDS);
  const sourceMap = new Map<string, string>();
  for (const row of dbRows) {
    if (row.id && row.feed_url) {
      sourceMap.set(row.feed_url.trim(), row.id);
    }
  }

  return {
    sourceMap,
    activeFeeds: merged.activeFeeds.length > 0 ? merged.activeFeeds : fallbackFeeds,
  };
}

/**
 * Carrega o mapa de categorias (nome e slug -> category_id)
 */
async function loadCategories(supabase: SupabaseClient): Promise<Map<string, string>> {
  const categoryMap = new Map<string, string>();

  const { data: categories, error } = await supabase.from("categories").select("id, name, slug");

  if (error || !categories) {
    console.warn("  ⚠️ Não foi possível carregar categorias do Supabase:", error?.message);
    return categoryMap;
  }

  for (const cat of categories as { id: string; name: string; slug: string }[]) {
    categoryMap.set(cat.slug.toLowerCase(), cat.id);
    categoryMap.set(cat.name.toLowerCase(), cat.id);
  }

  return categoryMap;
}

/**
 * Resolve a categoria mais adequada a partir da sugestão da IA
 */
function resolveCategoryId(
  suggestedCategory: string,
  defaultSlug: string,
  categoryMap: Map<string, string>
): string | null {
  const normalizedSuggestion = (suggestedCategory || "").toLowerCase().trim();
  const normalizedDefault = (defaultSlug || "geral").toLowerCase().trim();

  return (
    categoryMap.get(normalizedSuggestion) ||
    categoryMap.get(slugify(normalizedSuggestion)) ||
    categoryMap.get(normalizedDefault) ||
    categoryMap.get("geral") ||
    null
  );
}

// ============================================================================
// REVALIDAÇÃO DE CACHE (ISR NEXT.JS)
// ============================================================================

async function triggerISRRevalidation(
  siteUrl: string,
  secret: string,
  payload: { slug: string; categorySlug?: string | null; hubSlug?: string | null }
): Promise<boolean> {
  if (!secret) {
    console.warn("  ⚠️ [ISR Revalidate] REVALIDATE_SECRET não configurado; pulando revalidação remota.");
    return false;
  }

  const cleanBaseUrl = siteUrl.replace(/\/+$/, "");
  const targetUrl = `${cleanBaseUrl}/api/revalidate`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidate-secret": secret,
        "User-Agent": "MadeByAIGames-Ingestion/1.0",
      },
      body: JSON.stringify({
        slug: payload.slug,
        categorySlug: payload.categorySlug || undefined,
        hubSlug: payload.hubSlug || undefined,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      console.log(`  🚀 [ISR Revalidate] Sucesso para /noticias/${payload.slug} (status: ${res.status})`);
      return true;
    } else {
      console.warn(`  ⚠️ [ISR Revalidate] Endpoint retornou HTTP ${res.status}: ${await res.text().catch(() => "")}`);
      return false;
    }
  } catch (error: any) {
    console.warn(`  ⚠️ [ISR Revalidate] Não foi possível contatar ${targetUrl}: ${error?.message || error}`);
    return false;
  }
}

/**
 * Avalia se a notícia tem impacto crítico (Nível 5/5) para disparar alerta urgente no Discord
 * Exemplos: Anúncios de novos consoles, trailers mundiais, aquisições de peso ou encerramentos de estúdios.
 */
/**
 * Consulta autorização de Breaking News no painel admin e resolve o webhook (Opção A: Banco > ENV)
 */
async function getDiscordNewsConfig(supabase: SupabaseClient): Promise<{
  isEnabled: boolean;
  reason: string | null;
  webhookUrl: string | null;
  hadError?: boolean;
}> {
  const envFallback = resolveDiscordWebhookUrl(null, process.env.DISCORD_WEBHOOK_NEWS);
  try {
    const { data, error } = await supabase
      .from("discord_settings")
      .select("is_news_enabled, news_disabled_reason, news_webhook_url")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      return {
        isEnabled: false,
        reason: `Erro ao consultar discord_settings: ${error.message}`,
        webhookUrl: envFallback,
        hadError: true,
      };
    }

    const row = data as any;
    return {
      isEnabled: Boolean(row && row.is_news_enabled === true),
      reason: row?.news_disabled_reason || null,
      webhookUrl: resolveDiscordWebhookUrl(row?.news_webhook_url, process.env.DISCORD_WEBHOOK_NEWS),
      hadError: false,
    };
  } catch (err: any) {
    return {
      isEnabled: false,
      reason: `Erro ao consultar discord_settings: ${err?.message || err}`,
      webhookUrl: envFallback,
      hadError: true,
    };
  }
}

// ============================================================================
// PIPELINE PRINCIPAL DE EXECUÇÃO
// ============================================================================

export async function runNewsSync() {
  const startTime = Date.now();
  console.log("====================================================================");
  console.log("🎮 [Made By AI Games] Iniciando Pipeline de Ingestão de Notícias Gamer");
  console.log(`🕒 Data/Hora: ${new Date().toISOString()}`);
  console.log("====================================================================");

  // 1. Validação de credenciais de ambiente
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const revalidateSecret =
    process.env.REVALIDATE_SECRET ||
    process.env.REVALIDATION_SECRET ||
    "";
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    getSiteUrl()
  ).replace(/\/+$/, "");

  if (!supabaseUrl || !supabaseKey) {
    console.error("❌ ERRO CRÍTICO: Credenciais do Supabase ausentes (SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY).");
    process.exit(1);
  }

  // 2. Inicialização do Cliente do Banco de Dados Supabase
  const supabase: SupabaseClient = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });

  // 3. Inicialização Inteligente do Pool de IA Gemini (Supabase com fallback para ENV)
  let ai: GeminiPool;
  try {
    ai = await GeminiPool.fromSupabaseOrEnv(supabase, { waitIfShortCooldown: true });
    const poolStatus = ai.getStatus();
    console.log(`\n🤖 [GeminiPool] Inicializado com sucesso (${poolStatus.totalKeys} chave(s) de API ativa(s)):`);
    for (const key of poolStatus.keys) {
      const srcBadge = key.source === "database" ? "[Fonte: Supabase DB]" : "[Fonte: Variáveis de Ambiente]";
      console.log(`   - ${key.label} [Status: ${key.status}] ${srcBadge}`);
    }
  } catch (poolErr: any) {
    console.error(`❌ ERRO CRÍTICO NO POOL GEMINI: ${poolErr?.message || poolErr}`);
    process.exit(1);
  }

  // 4. Inicialização do Parser RSS
  const parser = new Parser({
    headers: {
      "User-Agent": `MadeByAIGames/1.0 (Gaming News Portal; +https://${getSiteDomain()}; ${EDITORIAL_CONTACT_EMAIL})`,
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
    },
    customFields: {
      item: [
        ["media:content", "mediaContent"],
        ["media:thumbnail", "mediaThumbnail"],
        ["content:encoded", "contentEncoded"],
      ],
    },
    timeout: 15000,
  });

  // 3. Carregar Fontes e Categorias do Supabase
  console.log("\n📦 Carregando fontes e categorias no Supabase...");
  const [{ sourceMap, activeFeeds }, categoryMap] = await Promise.all([
    syncSources(supabase),
    loadCategories(supabase),
  ]);
  console.log(
    `✅ Fontes ativas para coleta: ${activeFeeds.length} (${sourceMap.size} no banco) | Categorias indexadas: ${categoryMap.size / 2}`
  );

  // 3.1 Verificar cota diária editorial (MAX_POSTS_PER_DAY) no fuso de Brasília (-03:00)
  let postsPublishedToday = 0;
  if (MAX_POSTS_PER_DAY > 0) {
    const nowBr = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const startOfDayBrUtc = new Date(
      Date.UTC(nowBr.getUTCFullYear(), nowBr.getUTCMonth(), nowBr.getUTCDate(), 3, 0, 0)
    ).toISOString();
    const { count: todayCount } = await supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .gte("created_at", startOfDayBrUtc);
    postsPublishedToday = todayCount ?? 0;
    console.log(
      `\n📅 [Cadência Editorial] Modo: ${PUBLISH_MODE.toUpperCase()} | Por rodada: ${MAX_POSTS_PER_RUN > 0 ? MAX_POSTS_PER_RUN : "ilimitado"} | Matérias criadas hoje (BRT): ${postsPublishedToday}/${MAX_POSTS_PER_DAY}`
    );
    if (postsPublishedToday >= MAX_POSTS_PER_DAY) {
      console.log(
        `✅ Teto diário editorial atingido (${postsPublishedToday}/${MAX_POSTS_PER_DAY}). Encerrando ciclo sem excesso de volume.`
      );
      await ai.persistTelemetryToSupabase(supabase);
      return;
    }
  }

  // 3.2 Inicializar pool isolado de imagens (Paid Tier), R2 de capas e anti-repetição da Home
  const imagePool = await GeminiPool.fromImageKeysOrEnv(supabase);
  const r2CoversConfig = resolveR2CoversConfig();
  const maxAiCoversPerDay = getMaxAiCoversPerDay();
  let aiCoversGeneratedToday = await countAiCoversGeneratedToday(supabase);

  const recentCoverUrls = new Set<string>();
  try {
    const { data: recentCoverRows } = await supabase
      .from("posts")
      .select("cover_image_url")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(25);
    for (const row of (recentCoverRows || []) as Array<{ cover_image_url?: string | null }>) {
      if (row.cover_image_url) recentCoverUrls.add(row.cover_image_url);
    }
  } catch {
    // Segue sem pré-aquecimento de anti-repetição
  }

  console.log(
    `🎨 [Capas Editoriais] Nano Banana Paid Keys: ${imagePool ? imagePool.size : 0} | R2 Capas: ${r2CoversConfig.isConfigured ? "ATIVO" : "INATIVO"} | Capas IA hoje (BRT): ${aiCoversGeneratedToday}/${maxAiCoversPerDay === 0 ? "∞" : maxAiCoversPerDay}`
  );

  // 4. Métricas da Execução
  let totalFeedsRead = 0;
  let totalItemsInspected = 0;
  let totalUrlDuplicates = 0;
  let totalSemanticDuplicates = 0;
  let totalPublished = 0;
  let totalErrors = 0;
  const coverSourceStats: Record<string, number> = {
    press_kit: 0,
    rawg: 0,
    steam: 0,
    hub: 0,
    ai_generated: 0,
    fallback: 0,
  };

  // 5. Iteração pelas fontes ativas (Supabase + Seeds Oficiais)
  let timeLimitReached = false;
  let dailyCapReached = false;
  let runCapReached = false;
  for (const feedConfig of activeFeeds) {
    if (MAX_POSTS_PER_RUN > 0 && totalPublished >= MAX_POSTS_PER_RUN) {
      runCapReached = true;
      console.log(
        `\n📅 [Cadência Editorial] Teto por rodada atingido (${totalPublished}/${MAX_POSTS_PER_RUN}). Encerrando ciclo.`
      );
      break;
    }
    if (MAX_POSTS_PER_DAY > 0 && postsPublishedToday + totalPublished >= MAX_POSTS_PER_DAY) {
      dailyCapReached = true;
      console.log(
        `\n📅 [Cadência Editorial] Teto diário atingido (${postsPublishedToday + totalPublished}/${MAX_POSTS_PER_DAY}). Encerrando ciclo.`
      );
      break;
    }
    if (Date.now() - startTime >= MAX_RUN_DURATION_MS) {
      timeLimitReached = true;
      console.warn(
        `\n⏳ Tempo limite suave de execução atingido (${Math.round(MAX_RUN_DURATION_MS / 1000)}s). Encerrando loop de feeds graciosamente para persistir telemetria.`
      );
      break;
    }
    console.log(`\n📡 [Feed] Lendo: ${feedConfig.name} (${feedConfig.url})`);
    if (feedConfig.url.includes("reddit.com")) {
      // Pausa defensiva preventiva para respeitar o rate-limit do Reddit
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }

    let feedData: Parser.Output<Parser.Item>;
    try {
      feedData = await parser.parseURL(feedConfig.url);
      totalFeedsRead++;
    } catch (feedError: any) {
      if (feedConfig.url.includes("reddit.com") && feedError?.message?.includes("429")) {
        console.warn(`  ⏳ [Reddit Rate Limit] Aguardando 3s para retentativa em "${feedConfig.name}"...`);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        try {
          feedData = await parser.parseURL(feedConfig.url);
          totalFeedsRead++;
        } catch (retryErr: any) {
          console.error(`❌ Falha persistente ao obter feed "${feedConfig.name}": ${retryErr?.message || retryErr}`);
          totalErrors++;
          try {
            await logAITask({
              service: "rss_scraper",
              action: "scrape_feed",
              level: "warn",
              status: "failed",
              task_completed: false,
              failure_reason_code: "RSS_FEED_UNREACHABLE",
              message: `Falha persistente ao obter feed RSS "${feedConfig.name}" (${feedConfig.url}): ${retryErr?.message || retryErr}`,
              error: retryErr,
              metadata: {
                feed_name: feedConfig.name,
                feed_url: feedConfig.url,
                default_category: feedConfig.defaultCategorySlug,
              },
              is_retryable: true,
            });
          } catch {}
          continue;
        }
      } else {
        console.error(`❌ Falha ao obter feed "${feedConfig.name}": ${feedError?.message || feedError}`);
        totalErrors++;
        try {
          await logAITask({
            service: "rss_scraper",
            action: "scrape_feed",
            level: "warn",
            status: "failed",
            task_completed: false,
            failure_reason_code: "RSS_FEED_UNREACHABLE",
            message: `Falha ao obter feed RSS "${feedConfig.name}" (${feedConfig.url}): ${feedError?.message || feedError}`,
            error: feedError,
            metadata: {
              feed_name: feedConfig.name,
              feed_url: feedConfig.url,
              default_category: feedConfig.defaultCategorySlug,
            },
            is_retryable: true,
          });
        } catch {}
        continue; // Não interrompe os demais feeds
      }
    }

    const itemsToProcess = [...(feedData.items || [])]
      .sort((a, b) => getFeedItemTimestamp(b) - getFeedItemTimestamp(a))
      .slice(0, MAX_ITEMS_PER_FEED);
    console.log(`  🔎 ${itemsToProcess.length} itens recentes selecionados para análise.`);

    for (const item of itemsToProcess) {
      if (MAX_POSTS_PER_RUN > 0 && totalPublished >= MAX_POSTS_PER_RUN) {
        runCapReached = true;
        console.log(
          `\n📅 [Cadência Editorial] Teto por rodada atingido (${totalPublished}/${MAX_POSTS_PER_RUN}). Encerrando ciclo.`
        );
        break;
      }
      if (MAX_POSTS_PER_DAY > 0 && postsPublishedToday + totalPublished >= MAX_POSTS_PER_DAY) {
        dailyCapReached = true;
        console.log(
          `\n📅 [Cadência Editorial] Teto diário atingido (${postsPublishedToday + totalPublished}/${MAX_POSTS_PER_DAY}). Encerrando ciclo.`
        );
        break;
      }
      if (Date.now() - startTime >= MAX_RUN_DURATION_MS) {
        timeLimitReached = true;
        console.warn(
          `\n⏳ Tempo limite suave de execução atingido (${Math.round(MAX_RUN_DURATION_MS / 1000)}s). Encerrando processamento de itens graciosamente para persistir telemetria.`
        );
        break;
      }
      const itemStartTime = Date.now();
      totalItemsInspected++;
      const itemUrl = (item.link || "").trim();
      const itemTitle = (item.title || "").trim();

      if (!itemUrl) {
        continue;
      }

      console.log(`\n  👉 Avaliando: "${itemTitle}"`);
      console.log(`     URL: ${itemUrl}`);

      // ----------------------------------------------------------------------
      // PASSO A: Deduplicação Determinística (URL original no banco)
      // ----------------------------------------------------------------------
      try {
        const { data: existingPost } = await supabase
          .from("posts")
          .select("id, title, slug")
          .eq("source_original_url", itemUrl)
          .maybeSingle();

        if (existingPost) {
          const post = existingPost as { id: string; title: string; slug: string };
          console.log(`     ⏭️ [Deduplicação URL] Matéria já publicada com esta URL: "${post.title}". Pulando.`);
          totalUrlDuplicates++;
          continue;
        }
      } catch (err: any) {
        console.warn(`     ⚠️ Erro ao consultar URL original no banco: ${err?.message || err}`);
      }

      // ----------------------------------------------------------------------
      // PASSO A.1: Filtro Editorial Pré-IA (bloqueia ofertas estrangeiras / não-gamer)
      // ----------------------------------------------------------------------
      const preRelevance = evaluateEditorialRelevance({
        title: itemTitle,
        originalTitle: itemTitle,
        url: itemUrl,
        excerpt: item.contentSnippet || "",
        sourceName: feedConfig.name,
      });
      if (!preRelevance.allowed) {
        console.log(`     🚫 [Filtro Editorial] Item ignorado antes da IA (${preRelevance.reason}): "${itemTitle}"`);
        continue;
      }

      // ----------------------------------------------------------------------
      // PASSO B: Extração e Limpeza do Conteúdo
      // ----------------------------------------------------------------------
      console.log("     🧹 Extraindo corpo textual da matéria...");
      const scraped = await scrapeArticle(item, feedConfig);

      const postScrapeRelevance = evaluateEditorialRelevance({
        title: scraped.title,
        originalTitle: itemTitle,
        url: scraped.canonicalUrl || itemUrl,
        excerpt: scraped.cleanText.slice(0, 400),
        sourceName: feedConfig.name,
      });
      if (!postScrapeRelevance.allowed) {
        console.log(`     🚫 [Filtro Editorial] Conteúdo filtrado após raspagem (${postScrapeRelevance.reason}).`);
        continue;
      }

      if (!scraped.cleanText || scraped.cleanText.length < 80) {
        console.log("     ⚠️ Conteúdo extraído insuficiente para redação de qualidade. Pulando item.");
        try {
          await logAITask({
            service: "rss_scraper",
            action: "content_extraction",
            level: "info",
            status: "aborted",
            task_completed: false,
            failure_reason_code: "CONTENT_TOO_SHORT",
            message: `Conteúdo extraído insuficiente (${scraped.cleanText?.length || 0} caracteres) para "${itemTitle}". Item ignorado.`,
            metadata: {
              url: itemUrl,
              title: itemTitle,
              content_length: scraped.cleanText?.length || 0,
              feed_name: feedConfig.name,
            },
          });
        } catch {}
        continue;
      }

      // ----------------------------------------------------------------------
      // PASSO C: Deduplicação Semântica via pgvector (${PRIMARY_EMBEDDING_MODEL})
      // ----------------------------------------------------------------------
      console.log(`     🧠 Gerando vetor de embedding (${PRIMARY_EMBEDDING_MODEL})...`);
      const embeddingText = `${itemTitle}\n\n${scraped.cleanText.slice(0, 1200)}`;
      const embedding = await generateEmbedding(ai, embeddingText, { title: itemTitle, url: itemUrl });

      if (embedding) {
        try {
          const { data: matches, error: rpcError } = await supabase.rpc("match_recent_articles", {
            query_embedding: embedding,
            match_threshold: SIMILARITY_THRESHOLD,
            hours_limit: LOOKBACK_HOURS,
          });

          if (rpcError) {
            console.warn(`     ⚠️ Erro na RPC match_recent_articles: ${rpcError.message}`);
            try {
              await logAITask({
                service: "database",
                action: "vector_search",
                level: "warn",
                status: "failed",
                task_completed: false,
                failure_reason_code: "PGVECTOR_RPC_ERROR",
                message: `Erro na busca vetorial match_recent_articles: ${rpcError.message}`,
                error: rpcError,
                metadata: {
                  match_threshold: SIMILARITY_THRESHOLD,
                  hours_limit: LOOKBACK_HOURS,
                  item_title: itemTitle,
                },
              });
            } catch {}
          } else if (matches && Array.isArray(matches) && matches.length > 0) {
            const bestMatch = matches[0] as {
              id: string;
              title: string;
              slug: string;
              similarity: number;
              published_at: string;
              source_original_url: string;
            };
            const simPercentage = (bestMatch.similarity * 100).toFixed(1);
            console.log(
              `     🛑 [Deduplicação Semântica] Conteúdo duplicado detectado! Similaridade: ${simPercentage}% (>= 82%)`
            );
            console.log(`        Match recente: "${bestMatch.title}" (/noticias/${bestMatch.slug})`);
            totalSemanticDuplicates++;
            continue; // Pula notícia já coberta recentemente
          } else {
            console.log("     ✅ Nenhuma cobertura recente similar encontrada. Notícia inédita!");
          }
        } catch (rpcCatch: any) {
          console.warn(`     ⚠️ Falha na execução da busca vetorial: ${rpcCatch?.message || rpcCatch}`);
          try {
            await logAITask({
              service: "database",
              action: "vector_search",
              level: "warn",
              status: "failed",
              task_completed: false,
              failure_reason_code: "PGVECTOR_RPC_ERROR",
              message: `Exceção na busca vetorial match_recent_articles: ${rpcCatch?.message || rpcCatch}`,
              error: rpcCatch,
              metadata: {
                item_title: itemTitle,
              },
            });
          } catch {}
        }
      } else {
        const requireEmbeddingDedup = process.env.REQUIRE_EMBEDDING_DEDUP === "true";
        if (requireEmbeddingDedup) {
          console.warn(
            "     🛑 [Deduplicação Estrita] Embedding falhou e REQUIRE_EMBEDDING_DEDUP=true. Abortando publicação para evitar duplicata."
          );
          totalErrors++;
          try {
            await logAITask({
              service: "ai_embedding",
              action: "embedding_dedup_guard",
              level: "warn",
              status: "aborted",
              task_completed: false,
              failure_reason_code: "EMBEDDING_ALL_MODELS_FAILED",
              message: `Publicação suspensa por falta de embedding (REQUIRE_EMBEDDING_DEDUP=true): "${itemTitle}"`,
              metadata: { title: itemTitle, url: itemUrl },
              is_retryable: true,
            });
          } catch {}
          continue;
        }

        // Opção A: Fallback léxico contra matérias das últimas 48h
        const cutoffIso = new Date(Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000).toISOString();
        const { data: recentPosts, error: recentError } = await supabase
          .from("posts")
          .select("id, title, slug")
          .gte("published_at", cutoffIso)
          .limit(200);

        if (recentError) {
          console.warn(
            `     ⚠️ [Deduplicação Fallback] Erro ao consultar posts recentes (${recentError.message}). Pulando item por precaução.`
          );
          totalErrors++;
          continue;
        }

        const lexicalMatch = findLexicalDuplicate(
          itemTitle,
          (recentPosts || []) as Array<{ id: string; title: string; slug: string }>
        );

        if (lexicalMatch) {
          const simPct = (lexicalMatch.similarity * 100).toFixed(0);
          console.log(
            `     🛑 [Deduplicação Léxica Fallback] Conteúdo similar detectado (${simPct}%): "${lexicalMatch.title}" (/noticias/${lexicalMatch.slug})`
          );
          totalSemanticDuplicates++;
          continue;
        }
        console.log(
          "     ℹ️ [Deduplicação Léxica Fallback] Nenhuma duplicata por título encontrada nas últimas 48h."
        );
      }

      // ----------------------------------------------------------------------
      // PASSO D: Redação e Otimização SEO com Catálogo Gemini Flash
      // ----------------------------------------------------------------------
      console.log("     ✍️ Redigindo artigo jornalístico com Catálogo Gemini Flash...");
      const generated = await rewriteArticleWithGemini(ai, scraped, feedConfig.name);

      if (!generated) {
        console.log("     ❌ Não foi possível gerar o artigo estruturado. Pulando.");
        totalErrors++;
        continue;
      }

      // ----------------------------------------------------------------------
      // PASSO E: Persistência no Supabase
      // ----------------------------------------------------------------------
      try {
        // Sanitização Discover: remove prefixos como "RUMOR:" ou "VAZAMENTO:" do título
        const sanitizedTitle = sanitizeDiscoverTitle(generated.title);

        // Garantir slug único
        let finalSlug = slugify(generated.slug || sanitizedTitle);
        const { data: slugMatch } = await supabase.from("posts").select("id").eq("slug", finalSlug).maybeSingle();
        if (slugMatch) {
          finalSlug = `${finalSlug}-${Date.now().toString().slice(-4)}`;
        }

        const categoryId = resolveCategoryId(generated.suggested_category, feedConfig.defaultCategorySlug, categoryMap);
        const sourceId = sourceMap.get(feedConfig.url) || null;

        // Fact-Checking & Confiabilidade (Fase 2 + Item 4)
        let isRumor = Boolean(generated.is_rumor);
        let rawScore = Number(generated.reliability_score);

        // Salvaguarda mandatória para feeds especializados em rumores ou vazamentos
        if (feedConfig.name.includes("GamingLeaksAndRumours") || feedConfig.isCommunityOrRumor && isRumor) {
          isRumor = true;
          rawScore = Math.min(isNaN(rawScore) ? 2 : rawScore, 3);
        }

        const reliabilityScore = !isNaN(rawScore) ? Math.max(1, Math.min(5, Math.round(rawScore))) : (isRumor ? 2 : 5);
        const rumorWarning = isRumor
          ? (generated.rumor_warning?.trim() || "Atenção: Esta notícia é baseada em rumores, vazamentos ou discussões comunitárias não confirmadas oficialmente pelas publicadoras envolvidas. Trate os detalhes com cautela.")
          : null;

        console.log(`     🔎 [Fact-Checking] Rumor: ${isRumor ? "SIM ⚠️ (Vazamento/Especulação)" : "NÃO ✅ (Canal Oficial)"} | Confiabilidade: ${reliabilityScore}/5`);
        if (isRumor && rumorWarning) {
          console.log(`        Aviso Editorial: "${rumorWarning}"`);
        }

        // --------------------------------------------------------------------
        // Enriquecimento Estruturado de Metadados (Item 3: RAWG / OpenCritic)
        // --------------------------------------------------------------------
        const initialGameName = sanitizeMetadataText(generated.game_metadata?.game_name);
        let enrichedGameMetadata: GameMetadata = {
          game_name: initialGameName,
          platforms: sanitizePlatformTags(generated.game_metadata?.platforms),
          release_date: sanitizeMetadataText(generated.game_metadata?.release_date) || null,
          developer: sanitizeMetadataText(generated.game_metadata?.developer) || null,
          publisher: sanitizeMetadataText(generated.game_metadata?.publisher) || null,
          metacritic_score: null,
          genre: null,
        };
        if (initialGameName) {
          console.log(`     🎲 [Enriquecimento API] Validando dados para "${initialGameName}"...`);
          try {
            enrichedGameMetadata = await enrichGameMetadata(
              initialGameName,
              enrichedGameMetadata
            );
          } catch (enrichErr: any) {
            console.warn(`     ⚠️ Aviso no enriquecedor de metadados: ${enrichErr?.message || enrichErr}`);
            try {
              await logAITask({
                service: "game_enricher",
                action: "enrich_metadata",
                level: "warn",
                status: "failed",
                task_completed: false,
                message: `Falha não-bloqueante no enriquecimento para "${initialGameName}": ${enrichErr?.message || enrichErr}`,
                error: enrichErr,
                metadata: {
                  game_name: initialGameName,
                },
              });
            } catch {}
          }
        }

        // Sanitização final de metadados antes de associar Hub e salvar no Supabase
        enrichedGameMetadata = {
          game_name: sanitizeMetadataText(enrichedGameMetadata.game_name) || undefined,
          platforms: sanitizePlatformTags(enrichedGameMetadata.platforms),
          release_date: sanitizeMetadataText(enrichedGameMetadata.release_date) || null,
          developer: sanitizeMetadataText(enrichedGameMetadata.developer) || null,
          publisher: sanitizeMetadataText(enrichedGameMetadata.publisher) || null,
          metacritic_score: enrichedGameMetadata.metacritic_score ?? null,
          genre: sanitizeMetadataText(enrichedGameMetadata.genre) || null,
        };

        // --------------------------------------------------------------------
        // Auto-Clustering de Tópicos & Hubs de Jogos Permanentes (Fase 4)
        // --------------------------------------------------------------------
        const resolvedCategorySlug = slugify(
          generated.suggested_category || feedConfig.defaultCategorySlug || "geral"
        );
        const officialScrapedCandidate =
          scraped.imageUrl &&
          isValidImageUrl(scraped.imageUrl) &&
          !isThirdPartyPressImageHost(scraped.imageUrl)
            ? scraped.imageUrl
            : null;

        console.log("     🎮 Avaliando associação a Hubs de Jogos Permanentes...");
        let gameHubId: string | null = null;
        let associatedHubSlug: string | null = null;
        let associatedHub: {
          banner_image_url: string;
          cover_image_url: string;
          name: string;
        } | null = null;

        try {
          const hubMatch = await matchOrSuggestGameHub({
            supabase,
            title: generated.title,
            content: generated.content,
            gameMetadata: enrichedGameMetadata,
            aiClient: ai,
            autoCreate: true,
            defaultCoverUrl: officialScrapedCandidate,
          });

          if (hubMatch.matched && hubMatch.hubId) {
            gameHubId = hubMatch.hubId;
            associatedHubSlug = hubMatch.hub?.slug || null;
            if (hubMatch.hub) {
              associatedHub = {
                banner_image_url: hubMatch.hub.banner_image_url,
                cover_image_url: hubMatch.hub.cover_image_url,
                name: hubMatch.hub.name,
              };
            }
            console.log(`     🎯 [Game Hub] Matéria vinculada ao Hub: "${hubMatch.hub?.name}" (/jogos/${associatedHubSlug}) ${hubMatch.isNew ? "(✨ Hub Criado pela IA)" : ""}`);
          } else {
            console.log("     ℹ️ [Game Hub] Nenhum Hub associado para esta matéria geral.");
          }
        } catch (hubErr: any) {
          console.warn(`     ⚠️ Erro ao processar Hub de Jogo: ${hubErr?.message || hubErr}`);
        }

        // --------------------------------------------------------------------
        // Resolução Híbrida de Capa (Press Kit -> RAWG/Steam -> Hub -> Nano Banana -> Fallback Gamer)
        // --------------------------------------------------------------------
        const resolvedCover = await resolveEditorialCover({
          slug: finalSlug,
          title: sanitizedTitle,
          excerpt: generated.excerpt || scraped.cleanText.slice(0, 155),
          tldr: generated.tldr,
          categorySlug: resolvedCategorySlug || feedConfig.defaultCategorySlug,
          scrapedImageUrl: officialScrapedCandidate,
          gameMetadata: enrichedGameMetadata,
          hub: associatedHub,
          recentCoverUrls,
          supabase,
          imagePool,
          r2Config: r2CoversConfig,
          allowAi: true,
          generatedTodayCount: aiCoversGeneratedToday,
          maxAiPerDay: maxAiCoversPerDay,
        });

        const safeCoverImageUrl = resolvedCover.url;
        recentCoverUrls.add(safeCoverImageUrl);
        if (resolvedCover.source === "ai_generated") {
          aiCoversGeneratedToday++;
        }
        coverSourceStats[resolvedCover.source] =
          (coverSourceStats[resolvedCover.source] || 0) + 1;
        console.log(
          `     🖼️ [Cover Resolver] Origem: ${resolvedCover.source}${resolvedCover.modelUsed ? ` (${resolvedCover.modelUsed})` : ""}${resolvedCover.skippedAiReason ? ` [IA ignorada: ${resolvedCover.skippedAiReason}]` : ""} -> ${safeCoverImageUrl}`
        );

        const verifiedTldr = await verifyTldrConsistencyWithGemini(
          ai,
          generated.tldr,
          generated.content
        );

        const normalizedContent = normalizeEscapedMarkdown(generated.content);
        const finalDepth = evaluateArticleDepth(normalizedContent, MIN_ARTICLE_WORD_COUNT);
        const { status: effectiveStatus, heldForDepth } = resolvePostPublishStatus(
          PUBLISH_MODE,
          MIN_ARTICLE_WORD_COUNT === 0 || finalDepth.meetsDepth
        );

        const newPost: Record<string, any> = {
          title: sanitizedTitle,
          slug: finalSlug,
          tldr: verifiedTldr,
          content: normalizedContent,
          excerpt: generated.excerpt || scraped.cleanText.slice(0, 155),
          cover_image_url: safeCoverImageUrl,
          cover_image_alt: sanitizedTitle,
          cover_source: resolvedCover.source,
          category_id: categoryId,
          source_id: sourceId,
          game_hub_id: gameHubId,
          source_original_url: itemUrl,
          source_original_title: itemTitle,
          game_metadata: enrichedGameMetadata || {},
          community_sentiment: generated.community_sentiment || null,
          embedding: embedding || null,
          is_rumor: isRumor,
          reliability_score: reliabilityScore,
          rumor_warning: rumorWarning,
          status: effectiveStatus,
          views_count: 0,
          published_at: new Date().toISOString(),
        };

        let { data: insertedPost, error: insertError } = await supabase
          .from("posts")
          .insert(newPost as any)
          .select("id, title, slug")
          .single();

        if (insertError && String(insertError.message || "").includes("cover_source")) {
          console.warn("     ⚠️ Coluna cover_source ainda não migrada no Supabase; salvando post sem cover_source.");
          delete newPost.cover_source;
          const retry = await supabase
            .from("posts")
            .insert(newPost as any)
            .select("id, title, slug")
            .single();
          insertedPost = retry.data;
          insertError = retry.error;
        }

        if (insertError || !insertedPost) {
          try {
            await logAITask({
              service: "database",
              action: "post_insert",
              level: "critical",
              status: "failed",
              task_completed: false,
              failure_reason_code: "DATABASE_INSERT_ERROR",
              message: `Falha crítica ao persistir matéria "${newPost.title}" no Supabase: ${insertError?.message || "Registro retornado nulo"}`,
              error: insertError,
              metadata: {
                title: newPost.title,
                slug: finalSlug,
                category_id: categoryId,
                source_id: sourceId,
                source_url: itemUrl,
              },
            });
          } catch {}
          throw new Error(`Erro no insert do Supabase: ${insertError?.message}`);
        }

        const saved = insertedPost as { id: string; title: string; slug: string };
        const itemDurationMs = Date.now() - itemStartTime;
        console.log(`     🎉 Artigo publicado com sucesso! (${itemDurationMs}ms)`);
        console.log(`        Título: "${saved.title}"`);
        console.log(`        Slug: /noticias/${saved.slug}`);
        totalPublished++;

        try {
          await logAISuccess(
            "ai_writer",
            "article_rewrite",
            `Matéria "${saved.title}" publicada com sucesso em ${itemDurationMs}ms`,
            {
              post_id: saved.id,
              slug: saved.slug,
              title: saved.title,
              total_generation_ms: itemDurationMs,
              category_id: categoryId,
              source_id: sourceId,
              is_rumor: isRumor,
              reliability_score: reliabilityScore,
              game_hub_id: gameHubId,
              source_name: feedConfig.name,
              source_url: itemUrl,
              word_count: finalDepth.wordCount,
              min_required_words: MIN_ARTICLE_WORD_COUNT,
              held_for_editorial_depth: heldForDepth,
              effective_status: effectiveStatus,
            }
          );
        } catch {}

        if (effectiveStatus === "published") {
          // ------------------------------------------------------------------
          // PASSO F: Revalidação On-Demand do Cache Next.js (ISR)
          // ------------------------------------------------------------------
          await triggerISRRevalidation(siteUrl, revalidateSecret, {
            slug: saved.slug,
            categorySlug: resolvedCategorySlug,
            hubSlug: associatedHubSlug,
          });

          // ------------------------------------------------------------------
          // PASSO G: Distribuição Multi-canal Automática
          // ------------------------------------------------------------------
          const canonicalArticleUrl = `${siteUrl.replace(/\/+$/, "")}/noticias/${saved.slug}`;
          await publishToSocialNetworks({
            title: saved.title,
            slug: saved.slug,
            url: canonicalArticleUrl,
            tldr: verifiedTldr || [],
            content: newPost.content,
            category: resolvedCategorySlug || feedConfig.defaultCategorySlug || generated.suggested_category || "geral",
            coverImageUrl: safeCoverImageUrl,
            isRumor: isRumor,
            reliabilityScore: reliabilityScore,
            platforms: generated.game_metadata?.platforms,
          });

          // ------------------------------------------------------------------
          // PASSO G.1: Alerta de Breaking News no Discord (Impacto 5/5)
          // ------------------------------------------------------------------
          if (isHighImpactBreakingNews(saved.title, newPost.content, reliabilityScore, generated.suggested_category)) {
            try {
              const discordNewsConfig = await getDiscordNewsConfig(supabase);
              if (discordNewsConfig.isEnabled) {
                console.log(`        🔥 [DiscordBreakingNews] Notícia de alto impacto detectada (5/5). Disparando alerta prioritário no Discord...`);
                const newsResult = await sendDiscordNewsAlert(
                  {
                    title: saved.title,
                    slug: saved.slug,
                    url: canonicalArticleUrl,
                    tldr: verifiedTldr || [],
                    excerpt: generated.excerpt,
                    category: feedConfig.defaultCategorySlug || generated.suggested_category || "geral",
                    coverImageUrl: safeCoverImageUrl,
                    isRumor: isRumor,
                    reliabilityScore: reliabilityScore,
                    platforms: generated.game_metadata?.platforms,
                    sourceName: feedConfig.name,
                  },
                  discordNewsConfig.webhookUrl
                );

                if (newsResult.success) {
                  await recordDiscordNewsDispatchTelemetry(
                    "success",
                    `Breaking News "${saved.title}" enviado com sucesso (Message ID: ${newsResult.messageId || "N/A"})`,
                    supabase
                  );
                } else if (newsResult.skipped) {
                  await recordDiscordNewsDispatchTelemetry(
                    "skipped",
                    `Breaking News "${saved.title}" ignorado: ${newsResult.error || "Webhook news_webhook_url / DISCORD_WEBHOOK_NEWS não configurado"}`,
                    supabase
                  );
                } else {
                  await recordDiscordNewsDispatchTelemetry(
                    "failed",
                    `Falha ao enviar Breaking News "${saved.title}": ${newsResult.error || "Erro desconhecido"}`,
                    supabase
                  );
                }
              } else if (discordNewsConfig.hadError) {
                const errorReason =
                  discordNewsConfig.reason || "Erro desconhecido ao consultar discord_settings";
                console.warn(`        ⚠️ [DiscordBreakingNews] Falha ao verificar configuração no Supabase: ${errorReason}`);
                await recordDiscordNewsDispatchTelemetry(
                  "failed",
                  `Breaking News "${saved.title}" falhou ao ler discord_settings: ${errorReason}`,
                  supabase
                );
                await logSocialDispatch(
                  "discord",
                  "failed",
                  `Falha ao ler discord_settings para Breaking News "${saved.title}": ${errorReason}`,
                  { slug: saved.slug, title: saved.title },
                  undefined,
                  { action: "breaking_news_alert" }
                );
              } else {
                const disabledReason =
                  discordNewsConfig.reason || "Envio de Breaking News desabilitado em /admin/discord";
                console.log(`        ℹ️ [DiscordBreakingNews] Notícia de alto impacto detectada (5/5), mas disparos para Discord estão DESABILITADOS em /admin/discord.`);
                await recordDiscordNewsDispatchTelemetry(
                  "skipped",
                  `Breaking News "${saved.title}" ignorado: ${disabledReason}`,
                  supabase
                );
                await logSocialDispatch(
                  "discord",
                  "skipped",
                  `Breaking News "${saved.title}" ignorado: ${disabledReason}`,
                  { disabled_by_admin: true, slug: saved.slug, title: saved.title },
                  undefined,
                  { action: "breaking_news_alert" }
                );
              }
            } catch (discordErr: any) {
              console.warn(`        ⚠️ [DiscordBreakingNews] Erro não-bloqueante ao despachar para Discord: ${discordErr?.message || discordErr}`);
              await recordDiscordNewsDispatchTelemetry(
                "failed",
                `Exceção ao despachar Breaking News "${saved.title}": ${discordErr?.message || discordErr}`,
                supabase
              );
            }
          }
        } else if (heldForDepth) {
          console.log(
            `     📝 [DEPTH_GATE] Matéria salva em rascunho (${finalDepth.wordCount}/${MIN_ARTICLE_WORD_COUNT} palavras) para revisão humana em /admin/materias.`
          );
        } else {
          console.log(`     📝 [PUBLISH_MODE=draft] Matéria salva em rascunho para revisão humana em /admin/materias.`);
        }

        // --------------------------------------------------------------------
        // PASSO H: Monetização Curada (Auto-cadastro de buscas /s?k= desativado)
        // O catálogo de monetização utiliza estritamente links diretos /dp/<ASIN>
        // verificados e curados para evitar falsos positivos (ex: "Twine" -> barbante).
        // --------------------------------------------------------------------
      } catch (insertCatch: any) {
        console.error(`     ❌ Erro ao salvar artigo no Supabase: ${insertCatch?.message || insertCatch}`);
        totalErrors++;
      }
    }
    if (timeLimitReached || dailyCapReached || runCapReached) {
      break;
    }
  }

  // ==========================================================================
  // RELATÓRIO FINAL CONSOLIDADO
  // ==========================================================================
  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log("\n====================================================================");
  console.log("📊 [Made By AI Games] Relatório de Execução do Pipeline");
  console.log("====================================================================");
  console.log(`⏱️ Tempo total decorrido: ${durationSec}s`);
  console.log(`📡 Feeds processados com sucesso: ${totalFeedsRead}/${activeFeeds.length}`);
  console.log(`🔎 Total de itens analisados: ${totalItemsInspected}`);
  console.log(`⏭️ Duplicatas descartadas por URL: ${totalUrlDuplicates}`);
  console.log(`🛑 Duplicatas semânticas (pgvector >= 82%): ${totalSemanticDuplicates}`);
  console.log(`🎉 Artigos inéditos publicados: ${totalPublished}`);
  console.log(
    `🖼️ Origem das capas: PressKit=${coverSourceStats.press_kit} | RAWG=${coverSourceStats.rawg} | Steam=${coverSourceStats.steam} | Hub=${coverSourceStats.hub} | NanoBananaIA=${coverSourceStats.ai_generated} | Fallback=${coverSourceStats.fallback}`
  );
  console.log(`⚠️ Falhas ou erros pontuais: ${totalErrors}`);

  const poolTelemetry = ai.getStatus();
  console.log("\n🤖 Telemetria do Pool de Chaves Gemini:");
  console.log(`   Total de chaves: ${poolTelemetry.totalKeys} | Saudáveis: ${poolTelemetry.healthyKeys} | Em Cooldown: ${poolTelemetry.coolingDownKeys} | Esgotadas Diárias: ${poolTelemetry.exhaustedDailyKeys}`);
  for (const k of poolTelemetry.keys) {
    const cdInfo = k.cooldownRemainingSeconds ? ` (Cooldown: ${k.cooldownRemainingSeconds}s)` : "";
    console.log(`   - ${k.label}: ${k.totalSuccesses} sucesso(s), ${k.totalErrors} erro(s) [${k.status}]${cdInfo}`);
  }

  // 5. Persistência de telemetria e estado das chaves no Supabase
  await ai.persistTelemetryToSupabase(supabase);

  console.log("====================================================================\n");
}

// Execução direta via CLI (tsx scripts/sync-news.ts)
if (require.main === module || process.argv[1]?.endsWith("sync-news.ts")) {
  runNewsSync().catch((err) => {
    console.error("💥 Erro fatal não tratado no pipeline de notícias:", err);
    process.exit(1);
  });
}
