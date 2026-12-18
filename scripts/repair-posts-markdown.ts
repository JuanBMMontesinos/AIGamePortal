import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import {
  normalizeEscapedMarkdown,
  validateArticleMarkdown,
} from "../lib/utils/markdown-sanitizer";
import { evaluateEditorialRelevance } from "../lib/services/content-filter";
import { ParsedArticleContent } from "../lib/utils/content-parser";
import { GeminiPool } from "../lib/services/gemini-pool";
import { GEMINI_GENERATION_MODELS } from "../lib/config/gemini-models";

const DRY_RUN = process.argv.includes("--dry-run");

interface PostRow {
  id: string;
  slug: string;
  title: string;
  content: string;
  tldr: string[] | null;
  excerpt: string | null;
  status: string;
  published_at: string;
  source_original_url: string | null;
  source_original_title: string | null;
  sources: { name?: string } | null;
}

function needsMarkdownRepair(content: string): boolean {
  if (!content) return false;
  if (content.includes("\\n") || content.includes("\\r")) return true;
  if (/[^\n#][ \t]+#{2,6}[ \t]/.test(content)) return true;
  if (/#{2,6}[ \t]+[^\n#]{2,110}[ \t]+##(?:[ \t]|$)/.test(content)) return true;
  if (/<br\s*\/?>|<\/?p(?:\s[^>]*)?>/i.test(content)) return true;
  if (/^ {0,3}#{1,6}[ \t]+.{140,}/m.test(content)) return true;
  if (
    content.includes("|") &&
    /\|[ \t]+\|/.test(content) &&
    (/\|[ \t]*:?-{2,}:?[ \t]*\|/.test(content) ||
      (/^[ \t]*\|/m.test(content) && (content.match(/\|[ \t]+\|/g) || []).length >= 2))
  ) {
    return true;
  }
  const validation = validateArticleMarkdown(content);
  const formattingIssues = validation.issues.filter(
    (issue) => issue !== "repetitive_llm_loop" && issue !== "runaway_sentence"
  );
  return formattingIssues.length > 0;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

async function splitOversizedHeadingsWithGemini(
  ai: GeminiPool,
  markdown: string,
  slug: string
): Promise<string | null> {
  const prompt = `Você é um formatador técnico de Markdown.
Sua ÚNICA tarefa é inserir quebras de linha dupla (\\n\\n) onde um título Markdown (## ou ###) ficou colado no início do parágrafo seguinte na mesma linha.

REGRAS ESTRITAS:
1. NÃO altere, NÃO reescreva, NÃO resuma e NÃO remova nenhuma palavra, número, link ou tabela do texto original.
2. Mantenha exatamente todas as palavras na mesma ordem. Apenas separe o título do corpo com \\n\\n.
3. Retorne EXCLUSIVAMENTE o Markdown formatado, sem cercas de código nem explicações.

MARKDOWN:
${markdown}`;

  for (const model of GEMINI_GENERATION_MODELS) {
    try {
      const response = await ai.execute(
        (client) =>
          client.models.generateContent({
            model,
            config: {
              maxOutputTokens: 8192,
              temperature: 0,
            },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
          }),
        { contextName: `SplitHeading:${model}:${slug}`, waitIfShortCooldown: true }
      );
      const raw = response.text?.trim() || "";
      if (!raw) continue;

      const normalized = normalizeEscapedMarkdown(raw);
      const origWords = countWords(markdown);
      const nextWords = countWords(normalized);
      if (origWords === 0 || nextWords < origWords * 0.95 || nextWords > origWords * 1.05) {
        continue;
      }

      const origCheck = validateArticleMarkdown(markdown);
      const nextCheck = validateArticleMarkdown(normalized);
      if (
        !nextCheck.issues.includes("oversized_heading_block") &&
        (nextCheck.valid || nextCheck.issues.length < origCheck.issues.length)
      ) {
        return normalized;
      }
    } catch {
      // tenta próximo modelo
    }
  }
  return null;
}

async function main() {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceKey) {
    console.error("❌ SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios.");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log("====================================================================");
  console.log(
    `🧹 [Repair Posts] Modo: ${DRY_RUN ? "DRY-RUN (sem escrita)" : "PRODUÇÃO (atualizando Supabase)"}`
  );
  console.log("====================================================================\n");

  const allPosts: PostRow[] = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from("posts")
      .select(
        "id, slug, title, content, tldr, excerpt, status, published_at, source_original_url, source_original_title, sources(name)"
      )
      .order("published_at", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(`Erro ao consultar posts: ${error.message}`);
    if (!data || data.length === 0) break;
    allPosts.push(...(data as unknown as PostRow[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  console.log(`📦 Total de posts carregados: ${allPosts.length}\n`);

  let ai: GeminiPool | null = null;
  if (!DRY_RUN) {
    try {
      ai = await GeminiPool.fromSupabaseOrEnv(supabase, { waitIfShortCooldown: true });
    } catch (err: any) {
      console.warn(`⚠️ Pool Gemini indisponível para split de títulos (${err?.message}).`);
    }
  }

  // 1. Reparo de Markdown
  let mdRepaired = 0;
  const updatedSlugs: string[] = [];

  console.log("📌 [1/4] Verificando Markdown/\\n/tabelas nos posts...");
  for (const post of allPosts) {
    if (!needsMarkdownRepair(post.content || "")) continue;

    let fixed = normalizeEscapedMarkdown(post.content || "");
    let postValidation = validateArticleMarkdown(fixed);
    let llmSplitNote = "";

    if (postValidation.issues.includes("oversized_heading_block")) {
      if (ai && !DRY_RUN) {
        const llmFixed = await splitOversizedHeadingsWithGemini(ai, fixed, post.slug);
        if (llmFixed) {
          fixed = llmFixed;
          postValidation = validateArticleMarkdown(fixed);
          llmSplitNote = " + LLM_SPLIT";
        }
      } else {
        llmSplitNote = " [precisa split LLM]";
      }
    }

    const html = renderToStaticMarkup(
      React.createElement(ParsedArticleContent, { content: fixed })
    );
    const plainText = html.replace(/<[^>]+>/g, " ");
    const remainingIssues: string[] = [];
    if (plainText.includes("\\n")) remainingIssues.push("LITERAL_\\n");
    if (/(?:^|\s)#{2,6}\s/.test(plainText)) remainingIssues.push("RAW_##");
    if (/\|\s*:?-{3,}/.test(plainText)) remainingIssues.push("RAW_TABLE");

    console.log(
      `  🔧 [${post.published_at?.slice(0, 10)}] ${post.slug} -> ${
        remainingIssues.length === 0 ? "LIMPO" : `AVISO(${remainingIssues.join(",")})`
      }${!postValidation.valid ? ` [${postValidation.issues.join(",")}]` : ""}${llmSplitNote}`
    );

    if (!DRY_RUN && fixed !== post.content) {
      const { error } = await supabase
        .from("posts")
        .update({ content: fixed, updated_at: new Date().toISOString() })
        .eq("id", post.id);
      if (error) {
        console.error(`    ❌ Erro ao atualizar ${post.slug}: ${error.message}`);
        continue;
      }
    }
    updatedSlugs.push(post.slug);
    mdRepaired++;
  }
  console.log(`  → ${mdRepaired} post(s) com Markdown reparado.\n`);

  // 2. Correção factual do TL;DR da matéria de GTA 6
  console.log("📌 [2/4] Corrigindo contradição TL;DR vs corpo na matéria de GTA 6...");
  const gtaPost = allPosts.find(
    (p) => p.slug === "gta-6-lidera-receita-jogadores-ativos-consoles-newzoo"
  );
  let gtaFixed = false;
  if (gtaPost && Array.isArray(gtaPost.tldr)) {
    const updatedTldr = gtaPost.tldr.map((bullet) =>
      bullet.replace(/Fortnite assumiu a liderança/gi, "Fortnite manteve a liderança")
    );
    if (JSON.stringify(updatedTldr) !== JSON.stringify(gtaPost.tldr)) {
      console.log("  ✅ TL;DR corrigido:", JSON.stringify(updatedTldr));
      if (!DRY_RUN) {
        const { error } = await supabase
          .from("posts")
          .update({ tldr: updatedTldr, updated_at: new Date().toISOString() })
          .eq("id", gtaPost.id);
        if (error) {
          console.error(`  ❌ Erro ao corrigir GTA 6 TL;DR: ${error.message}`);
        } else {
          gtaFixed = true;
          updatedSlugs.push(gtaPost.slug);
        }
      } else {
        gtaFixed = true;
      }
    } else {
      console.log("  ℹ️ TL;DR da matéria de GTA 6 já está alinhado.");
    }
  }
  console.log("");

  // 3. Arquivamento cirúrgico de ofertas estrangeiras / produtos não-gamer
  console.log("📌 [3/4] Identificando matérias fora de tema / ofertas estrangeiras (status=published)...");
  const archiveCandidates: Array<{ post: PostRow; reason: string }> = [];
  for (const post of allPosts) {
    if (post.status !== "published") continue;
    const relevance = evaluateEditorialRelevance({
      title: post.title,
      originalTitle: post.source_original_title,
      url: post.source_original_url,
      excerpt: post.excerpt,
      sourceName: post.sources?.name,
    });
    if (!relevance.allowed) {
      archiveCandidates.push({ post, reason: relevance.reason || "OFF_TOPIC" });
    }
  }

  console.log(`  Encontrados ${archiveCandidates.length} candidato(s) ao arquivamento:`);
  for (const { post, reason } of archiveCandidates) {
    console.log(
      `  🗄️ [${post.published_at?.slice(0, 10)}] (${reason} | ${post.sources?.name || "?"}) ${post.title}`
    );
    console.log(`     orig: ${post.source_original_title}`);
    if (!DRY_RUN) {
      const { error } = await supabase
        .from("posts")
        .update({ status: "archived", updated_at: new Date().toISOString() })
        .eq("id", post.id);
      if (error) {
        console.error(`     ❌ Erro ao arquivar ${post.slug}: ${error.message}`);
      } else {
        updatedSlugs.push(post.slug);
      }
    }
  }
  console.log("");

  // 4. Atualizar feed da IGN na tabela sources
  console.log("📌 [4/4] Verificando URL do feed IGN Games na tabela sources...");
  const { data: ignOld } = await supabase
    .from("sources")
    .select("id, name, feed_url, is_active")
    .eq("feed_url", "https://feeds.feedburner.com/ign/all")
    .maybeSingle();

  if (ignOld) {
    console.log("  🔄 Feed antigo da IGN encontrado (ign/all) -> atualizando para ign/games-all.");
    if (!DRY_RUN) {
      const { data: ignNew } = await supabase
        .from("sources")
        .select("id")
        .eq("feed_url", "https://feeds.feedburner.com/ign/games-all")
        .maybeSingle();

      if (ignNew) {
        await supabase.from("sources").update({ is_active: false }).eq("id", ignOld.id);
      } else {
        await supabase
          .from("sources")
          .update({ feed_url: "https://feeds.feedburner.com/ign/games-all" })
          .eq("id", ignOld.id);
      }
    }
  } else {
    console.log("  ℹ️ Tabela sources já atualizada.");
  }

  // Revalidação ISR
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const revalidateSecret = (
    process.env.REVALIDATION_SECRET ||
    process.env.REVALIDATE_SECRET ||
    ""
  ).trim();

  if (!DRY_RUN && siteUrl && revalidateSecret && updatedSlugs.length > 0) {
    console.log(`\n🚀 Revalidando cache ISR em ${siteUrl}...`);
    const uniqueSlugs = Array.from(new Set(updatedSlugs)).slice(0, 60);
    for (const payload of [{}, ...uniqueSlugs.map((slug) => ({ slug }))]) {
      try {
        await fetch(`${siteUrl}/api/revalidate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-revalidate-secret": revalidateSecret,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        // não-bloqueante
      }
    }
  }

  console.log("\n====================================================================");
  console.log(
    `✅ Resumo: Markdown=${mdRepaired} | GTA6_TLDR=${gtaFixed ? 1 : 0} | Arquivados=${archiveCandidates.length}`
  );
  console.log("====================================================================");
}

main().catch((err) => {
  console.error("💥 Erro fatal em repair-posts-markdown:", err);
  process.exit(1);
});
