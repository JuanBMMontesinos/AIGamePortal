import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import { SupabaseClient } from "@supabase/supabase-js";
import {
  GEMINI_GENERATION_MODELS,
  PRIMARY_TTS_MODEL,
} from "../config/gemini-models";
import { GeminiPool } from "./gemini-pool";
import {
  Database,
  PodcastScriptBlock,
  PodcastScriptTurn,
  PodcastSettings,
  Post,
} from "@/types/database";
import { getSiteUrl } from "../utils";

const execFileAsync = promisify(execFile);

export interface SelectedPodcastArticle {
  id: string;
  title: string;
  slug: string;
  categoryName: string;
  categorySlug: string;
  tldr: string[];
  excerpt: string;
  isRumor: boolean;
  reliabilityScore: number;
  viewsCount: number;
  publishedAt: string;
  url: string;
  sourceName: string;
}

export interface GeneratedPodcastScript {
  title: string;
  slug: string;
  summary: string;
  showNotesMarkdown: string;
  blocks: PodcastScriptBlock[];
  scriptModel: string;
}

/**
 * Calcula a data no fuso horário BRT (America/Sao_Paulo, UTC-3) no formato YYYY-MM-DD.
 */
export function getBrtDateKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Normaliza slug seguro para URL do episódio.
 */
export function slugifyPodcastTitle(editionDate: string, title: string): string {
  const cleanTitle = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  return `edicao-${editionDate}-${cleanTitle || "boletim-gamer"}`;
}

/**
 * Ranqueia e seleciona matérias das últimas N horas equilibrando relevância,
 * confiabilidade, engajamento (views) e diversidade de categorias.
 */
export function rankAndSelectPodcastArticles(
  rawPosts: Post[],
  options: {
    maxArticles?: number;
    minArticles?: number;
    siteUrl?: string;
  } = {}
): SelectedPodcastArticle[] {
  const maxArticles = Math.max(2, Math.min(10, options.maxArticles ?? 6));
  const siteUrl = (options.siteUrl || getSiteUrl()).replace(/\/+$/, "");

  const candidates: (SelectedPodcastArticle & { score: number })[] = rawPosts
    .filter((post) => Boolean(post.id && post.title && post.slug))
    .map((post) => {
      const reliability = Number.isFinite(Number(post.reliability_score))
        ? Math.max(1, Math.min(5, Number(post.reliability_score)))
        : 3;
      const views = Math.max(0, Number(post.views_count) || 0);
      const isRumor = Boolean(post.is_rumor);
      const tldr = Array.isArray(post.tldr)
        ? post.tldr.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        : [];

      // Fórmula de score: prioriza notícias oficiais/alta confiabilidade + tração de leitura
      const rumorPenalty = isRumor && reliability < 3 ? -12 : isRumor ? -3 : 4;
      const score = reliability * 10 + Math.min(30, Math.log1p(views) * 5) + rumorPenalty + (tldr.length > 0 ? 3 : 0);

      const categorySlug = post.categories?.slug || "geral";
      const categoryName = post.categories?.name || "Geral";

      return {
        id: post.id,
        title: post.title.trim(),
        slug: post.slug.trim(),
        categoryName,
        categorySlug,
        tldr,
        excerpt: (post.excerpt || "").trim(),
        isRumor,
        reliabilityScore: reliability,
        viewsCount: views,
        publishedAt: post.published_at,
        url: `${siteUrl}/noticias/${post.slug.trim()}`,
        sourceName: post.sources?.name || "Fonte Oficial",
        score,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });

  // Passagem 1: favorece diversidade (até 2 matérias por categoria inicialmente)
  const selected: SelectedPodcastArticle[] = [];
  const categoryCount = new Map<string, number>();
  const deferred: typeof candidates = [];

  for (const candidate of candidates) {
    if (selected.length >= maxArticles) break;
    const count = categoryCount.get(candidate.categorySlug) || 0;
    if (count < 2) {
      const { score: _score, ...clean } = candidate;
      void _score;
      selected.push(clean);
      categoryCount.set(candidate.categorySlug, count + 1);
    } else {
      deferred.push(candidate);
    }
  }

  // Passagem 2: completa o restante se ainda houver espaço
  for (const candidate of deferred) {
    if (selected.length >= maxArticles) break;
    const { score: _score, ...clean } = candidate;
    void _score;
    selected.push(clean);
  }

  return selected;
}

/**
 * Busca no Supabase os artigos publicados nas últimas `lookbackHours` horas
 * e aplica o algoritmo de seleção e diversidade.
 */
export async function selectDailyPodcastArticles(
  supabase: SupabaseClient<Database>,
  options: {
    lookbackHours?: number;
    maxArticles?: number;
    minArticles?: number;
    siteUrl?: string;
    now?: Date;
  } = {}
): Promise<SelectedPodcastArticle[]> {
  const lookbackHours = Math.max(6, Math.min(72, options.lookbackHours ?? 24));
  const now = options.now ?? new Date();
  const sinceIso = new Date(now.getTime() - lookbackHours * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("posts")
    .select(
      "id, title, slug, tldr, excerpt, content, is_rumor, reliability_score, views_count, published_at, categories(id, name, slug), sources(id, name)"
    )
    .eq("status", "published")
    .gte("published_at", sinceIso)
    .order("published_at", { ascending: false })
    .limit(40);

  if (error || !data) {
    throw new Error(`Falha ao consultar matérias das últimas ${lookbackHours}h: ${error?.message || "sem dados"}`);
  }

  return rankAndSelectPodcastArticles(data as unknown as Post[], {
    maxArticles: options.maxArticles,
    minArticles: options.minArticles,
    siteUrl: options.siteUrl,
  });
}

/**
 * Valida e sanitiza os blocos do roteiro multi-speaker retornados pela IA.
 */
export function validatePodcastScriptBlocks(
  rawBlocks: unknown,
  allowedSpeakers: string[]
): PodcastScriptBlock[] {
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0) {
    throw new Error("Roteiro inválido: nenhum bloco retornado pelo modelo.");
  }

  const normalizedAllowed = new Set(allowedSpeakers.map((s) => s.trim()));
  const fallbackSpeaker = allowedSpeakers[0]?.trim() || "Lucas";
  const validated: PodcastScriptBlock[] = [];

  for (let i = 0; i < rawBlocks.length; i++) {
    const rawBlock = rawBlocks[i] as Record<string, any>;
    if (!rawBlock || !Array.isArray(rawBlock.turns)) continue;

    const turns: PodcastScriptTurn[] = [];
    for (const rawTurn of rawBlock.turns) {
      const text = typeof rawTurn?.text === "string" ? rawTurn.text.trim() : "";
      if (!text) continue;
      const rawSpeaker = typeof rawTurn?.speaker === "string" ? rawTurn.speaker.trim() : "";
      const speaker = normalizedAllowed.has(rawSpeaker) ? rawSpeaker : fallbackSpeaker;
      const style =
        typeof rawTurn?.style === "string" && rawTurn.style.trim()
          ? rawTurn.style.trim().slice(0, 80)
          : "conversational, engaging and natural Brazilian Portuguese";

      turns.push({ speaker, style, text });
    }

    if (turns.length === 0) continue;

    validated.push({
      id: typeof rawBlock.id === "string" && rawBlock.id.trim() ? rawBlock.id.trim() : `block-${i + 1}`,
      heading:
        typeof rawBlock.heading === "string" && rawBlock.heading.trim()
          ? rawBlock.heading.trim()
          : `Bloco ${i + 1}`,
      post_slug:
        typeof rawBlock.post_slug === "string" && rawBlock.post_slug.trim()
          ? rawBlock.post_slug.trim()
          : null,
      turns,
    });
  }

  const totalTurns = validated.reduce((sum, block) => sum + block.turns.length, 0);
  if (validated.length === 0 || totalTurns < 4) {
    throw new Error("Roteiro inválido: número insuficiente de falas válidas.");
  }

  return validated;
}

/**
 * Monta show notes garantidamente consistentes com os links reais das matérias.
 */
export function buildShowNotesMarkdown(
  articles: SelectedPodcastArticle[],
  summary: string,
  showTitle: string
): string {
  const articleList = articles
    .map((article) => {
      const badge = article.isRumor ? "**[Rumor]** " : "";
      const brief = article.tldr[0] || article.excerpt || "";
      return `- ${badge}[${article.title}](${article.url})${brief ? ` — ${brief}` : ""}`;
    })
    .join("\n");

  return [
    summary.trim(),
    "",
    "## Notícias comentadas neste episódio",
    articleList,
    "",
    `> *Este episódio do **${showTitle}** foi roteirizado e narrado em português do Brasil com apoio de inteligência artificial a partir da cobertura editorial do portal Made By AI Games, sob supervisão editorial.*`,
  ].join("\n");
}

/**
 * Gera roteiro jornalístico multi-speaker em pt-BR via GeminiPool (JSON Schema estrito).
 */
export async function generatePodcastScript(
  pool: GeminiPool,
  articles: SelectedPodcastArticle[],
  settings: Pick<
    PodcastSettings,
    "show_title" | "host_a_name" | "host_b_name" | "target_duration_minutes"
  >,
  editionDate: string
): Promise<GeneratedPodcastScript> {
  const hostA = settings.host_a_name?.trim() || "Lucas";
  const hostB = settings.host_b_name?.trim() || "Maya";
  const targetMinutes = Math.max(3, Math.min(12, settings.target_duration_minutes || 7));
  const targetWords = targetMinutes * 140; // ~140 palavras/min em diálogo natural pt-BR

  const articlesContext = articles
    .map(
      (a, idx) => `### Matéria ${idx + 1}
- Slug: ${a.slug}
- Título: ${a.title}
- Categoria: ${a.categoryName}
- Status Editorial: ${a.isRumor ? `RUMOR/VAZAMENTO (confiabilidade ${a.reliabilityScore}/5)` : `Confirmado/Oficial (confiabilidade ${a.reliabilityScore}/5)`}
- Fonte Original: ${a.sourceName}
- Resumo TL;DR:
${a.tldr.map((b) => `  * ${b}`).join("\n") || `  * ${a.excerpt}`}
- Contexto adicional: ${a.excerpt}`
    )
    .join("\n\n");

  const systemInstruction = `Você é o roteirista sênior do podcast diário "${settings.show_title}", do portal brasileiro Made By AI Games.
Escreva um bate-papo dinâmico, natural e bem-humorado entre dois apresentadores brasileiros:
- ${hostA}: curioso, entusiasta de tecnologia/gameplay, conduz as transições.
- ${hostB}: analítica, contextualiza o mercado e o impacto para jogadores no Brasil.

REGRAS INEGOCIÁVEIS:
1. Idioma: Português do Brasil (pt-BR) oral e fluido, sem clichês robóticos ("mergulhe de cabeça", "vale ressaltar", "em suma", "no vibrante mundo dos games").
2. Anti-alucinação estrita: cite APENAS fatos, datas, valores, plataformas e nomes explicitamente presentes nas matérias fornecidas. Nunca invente preços em R$, datas ou especificações ausentes.
3. Transparência de rumores: se uma matéria tiver status RUMOR/VAZAMENTO, os apresentadores DEVEM deixar claro na fala que ainda é rumor/vazamento não confirmado oficialmente.
4. Transparência de IA: na abertura ou no encerramento, mencione brevemente e de forma natural que o boletim é gerado com apoio de IA pelo portal Made By AI Games.
5. Tamanho-alvo: aproximadamente ${targetWords} palavras no total (cerca de ${targetMinutes} minutos de áudio), divididas em:
   - 1 bloco de abertura ("abertura"),
   - 1 bloco para cada notícia fornecida (usando o campo post_slug exato),
   - 1 bloco de encerramento ("encerramento") convidando o ouvinte a conferir os links nas notas do episódio e seguir o canal no Spotify/Telegram.
6. Cada turno deve usar exatamente speaker="${hostA}" ou speaker="${hostB}", estilo curto em inglês no campo style (ex: "warm and upbeat", "thoughtful and analytical"), e texto limpo pronto para leitura em voz alta (sem markdown, sem URLs cruas, sem emojis, sem asteriscos).`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Título atrativo e objetivo do episódio (máx. 95 caracteres).",
      },
      summary: {
        type: Type.STRING,
        description: "Resumo envolvente do episódio em 2 a 3 frases curtas para Spotify e SEO.",
      },
      blocks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            heading: { type: Type.STRING },
            post_slug: { type: Type.STRING, nullable: true },
            turns: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  speaker: { type: Type.STRING },
                  style: { type: Type.STRING },
                  text: { type: Type.STRING },
                },
                required: ["speaker", "style", "text"],
              },
            },
          },
          required: ["id", "heading", "turns"],
        },
      },
    },
    required: ["title", "summary", "blocks"],
  };

  let lastError: unknown;
  for (const modelName of GEMINI_GENERATION_MODELS) {
    try {
      const parsed = await pool.execute(
        async (ai) => {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: `Edição de ${editionDate} (horário de Brasília). Monte o roteiro com base exclusivamente nas matérias abaixo:\n\n${articlesContext}`,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema,
            },
          });

          const text = response.text?.trim();
          if (!text) {
            throw new Error(`Resposta vazia do modelo ${modelName}`);
          }
          return JSON.parse(text) as {
            title?: string;
            summary?: string;
            blocks?: unknown;
          };
        },
        { contextName: `podcast-script:${modelName}` }
      );

      const title =
        parsed.title?.trim().slice(0, 110) ||
        `${settings.show_title} — Edição ${editionDate}`;
      const summary =
        parsed.summary?.trim() ||
        `Os principais destaques gamer de ${editionDate}: ${articles
          .slice(0, 3)
          .map((a) => a.title)
          .join("; ")}.`;
      const blocks = validatePodcastScriptBlocks(parsed.blocks, [hostA, hostB]);

      return {
        title,
        slug: slugifyPodcastTitle(editionDate, title),
        summary,
        showNotesMarkdown: buildShowNotesMarkdown(articles, summary, settings.show_title),
        blocks,
        scriptModel: modelName,
      };
    } catch (err) {
      lastError = err;
      console.warn(`  ⚠️ [PodcastScript] Modelo ${modelName} falhou, tentando fallback:`, err instanceof Error ? err.message : String(err));
    }
  }

  throw new Error(
    `Todos os modelos de roteiro falharam: ${lastError instanceof Error ? lastError.message : String(lastError)}`
  );
}

/**
 * Sintetiza cada bloco do roteiro em WAV 24kHz mono usando `gemini-3.8-flash-tts`
 * (endpoint Interactions v1beta) com Round-Robin/Failover via GeminiPool.
 */
export async function synthesizePodcastBlocks(
  pool: GeminiPool,
  blocks: PodcastScriptBlock[],
  settings: Pick<
    PodcastSettings,
    "host_a_name" | "host_a_voice" | "host_b_name" | "host_b_voice"
  >,
  tempDir: string,
  modelName: string = PRIMARY_TTS_MODEL
): Promise<string[]> {
  await fs.mkdir(tempDir, { recursive: true });
  const hostA = settings.host_a_name?.trim() || "Lucas";
  const hostAVoice = settings.host_a_voice?.trim() || "Puck";
  const hostB = settings.host_b_name?.trim() || "Maya";
  const hostBVoice = settings.host_b_voice?.trim() || "Kore";

  const wavPaths: string[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const wavPath = path.join(tempDir, `block-${String(i + 1).padStart(2, "0")}.wav`);

    const contentItems = block.turns.map((turn) => ({
      type: "text" as const,
      text: turn.text,
      annotations: [
        {
          type: "speech_metadata" as const,
          speaker: turn.speaker,
          style: turn.style || "conversational and engaging",
        },
      ],
    }));

    const audioBase64 = await pool.execute(
      async (_legacyAi, keyEntry) => {
        // Cliente v1beta pontual reaproveitando a chave saudável rotacionada pelo GeminiPool
        const betaClient = new GoogleGenAI({
          apiKey: keyEntry.key,
          httpOptions: { apiVersion: "v1beta" },
        });

        const interaction = await (betaClient as any).interactions.create({
          model: modelName,
          input: [
            {
              type: "user_input",
              content: contentItems,
            },
          ],
          response_format: {
            type: "audio",
            mime_type: "audio/wav",
          },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: hostA, voice: hostAVoice },
                { speaker: hostB, voice: hostBVoice },
              ],
            },
          },
        });

        const data = interaction?.output_audio?.data;
        if (typeof data !== "string" || data.length === 0) {
          throw new Error(`TTS retornou áudio vazio no bloco "${block.heading}"`);
        }
        return data;
      },
      { contextName: `podcast-tts:block-${i + 1}` }
    );

    await fs.writeFile(wavPath, Buffer.from(audioBase64, "base64"));
    wavPaths.push(wavPath);
  }

  return wavPaths;
}

/**
 * Verifica se ffmpeg e ffprobe estão disponíveis no PATH do sistema.
 */
export async function verifyFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"]);
    await execFileAsync("ffprobe", ["-version"]);
    return true;
  } catch {
    return false;
  }
}

async function fileExists(filePath?: string | null): Promise<boolean> {
  if (!filePath) return false;
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lê a duração exata (em segundos inteiros) de um arquivo de áudio via ffprobe.
 */
export async function probeAudioDurationSeconds(filePath: string): Promise<number> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]);
  const parsed = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`ffprobe retornou duração inválida para ${path.basename(filePath)}: "${stdout.trim()}"`);
  }
  return Math.round(parsed);
}

/**
 * Concatena os blocos WAV, adiciona silêncio limpo entre seções, vinheta/encerramento
 * opcionais, normaliza volume (-16 LUFS) e exporta MP3 CBR 128 kbps 44.1 kHz compatível
 * com Spotify for Creators, Apple Podcasts e players HTML5.
 */
export async function masterPodcastAudioWithFfmpeg(params: {
  blockWavPaths: string[];
  outputMp3Path: string;
  tempDir: string;
  introPath?: string | null;
  outroPath?: string | null;
  metadata?: {
    title?: string;
    artist?: string;
    album?: string;
    date?: string;
  };
}): Promise<{ mp3Path: string; durationSeconds: number; sizeBytes: number }> {
  if (params.blockWavPaths.length === 0) {
    throw new Error("Nenhum bloco WAV fornecido para masterização.");
  }

  const hasIntro = await fileExists(params.introPath);
  const hasOutro = await fileExists(params.outroPath);
  const channels = hasIntro || hasOutro ? "2" : "1";

  // 1. Cria silêncio de 400ms para separar blocos sem cortes bruscos
  const pausePath = path.join(params.tempDir, "pause-400ms.wav");
  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `anullsrc=r=44100:cl=${channels === "2" ? "stereo" : "mono"}`,
    "-t",
    "0.4",
    "-ar",
    "44100",
    "-ac",
    channels,
    "-c:a",
    "pcm_s16le",
    pausePath,
  ]);

  // 2. Normaliza cada segmento para 44.1kHz PCM uniforme antes da concatenação
  const normalizedSegments: string[] = [];
  const normalizeSegment = async (inputPath: string, outName: string) => {
    const outPath = path.join(params.tempDir, outName);
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      inputPath,
      "-ar",
      "44100",
      "-ac",
      channels,
      "-c:a",
      "pcm_s16le",
      outPath,
    ]);
    return outPath;
  };

  if (hasIntro && params.introPath) {
    normalizedSegments.push(await normalizeSegment(params.introPath, "seg-intro.wav"));
    normalizedSegments.push(pausePath);
  }

  for (let i = 0; i < params.blockWavPaths.length; i++) {
    normalizedSegments.push(
      await normalizeSegment(params.blockWavPaths[i], `seg-block-${String(i + 1).padStart(2, "0")}.wav`)
    );
    if (i < params.blockWavPaths.length - 1) {
      normalizedSegments.push(pausePath);
    }
  }

  if (hasOutro && params.outroPath) {
    normalizedSegments.push(pausePath);
    normalizedSegments.push(await normalizeSegment(params.outroPath, "seg-outro.wav"));
  }

  // 3. Arquivo de lista para demuxer concat (caminhos escapados com segurança)
  const concatListPath = path.join(params.tempDir, "concat-list.txt");
  const listContent = normalizedSegments
    .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
    .join("\n");
  await fs.writeFile(concatListPath, listContent, "utf-8");

  // 4. Concatenação + loudnorm (-16 LUFS padrão podcast) + encode MP3 CBR 128k + ID3
  const ffmpegArgs = [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatListPath,
    "-af",
    "loudnorm=I=-16:TP=-1.5:LRA=11",
    "-ar",
    "44100",
    "-ac",
    channels,
    "-codec:a",
    "libmp3lame",
    "-b:a",
    "128k",
    "-write_id3v2",
    "1",
  ];

  if (params.metadata?.title) ffmpegArgs.push("-metadata", `title=${params.metadata.title}`);
  if (params.metadata?.artist) ffmpegArgs.push("-metadata", `artist=${params.metadata.artist}`);
  if (params.metadata?.album) ffmpegArgs.push("-metadata", `album=${params.metadata.album}`);
  if (params.metadata?.date) ffmpegArgs.push("-metadata", `date=${params.metadata.date}`);
  ffmpegArgs.push("-metadata", "genre=Podcast");
  ffmpegArgs.push(params.outputMp3Path);

  await execFileAsync("ffmpeg", ffmpegArgs);

  const [durationSeconds, stat] = await Promise.all([
    probeAudioDurationSeconds(params.outputMp3Path),
    fs.stat(params.outputMp3Path),
  ]);

  if (stat.size <= 0) {
    throw new Error("MP3 masterizado resultou em arquivo de 0 bytes.");
  }

  return {
    mp3Path: params.outputMp3Path,
    durationSeconds,
    sizeBytes: stat.size,
  };
}
