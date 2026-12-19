import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GeminiPool } from "../lib/services/gemini-pool";
import { PRIMARY_TTS_MODEL } from "../lib/config/gemini-models";
import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseUrlConfig,
} from "../lib/supabase/server";
import { getSiteUrl } from "../lib/utils";
import {
  formatPodcastDuration,
  getPublicPodcastShowMeta,
} from "../lib/data/podcast";
import {
  getPodcastSettingsAdmin,
  recordPodcastGenerationTelemetry,
} from "../lib/data/podcast-admin";
import {
  buildEpisodeObjectKey,
  deletePodcastObjectFromR2,
  resolveR2Config,
  uploadPodcastAudioToR2,
} from "../lib/services/r2-storage";
import {
  generatePodcastScript,
  getBrtDateKey,
  masterPodcastAudioWithFfmpeg,
  selectDailyPodcastArticles,
  synthesizePodcastBlocks,
  verifyFfmpegAvailable,
} from "../lib/services/podcast-generator";
import { publishPodcastEpisodeToSocials } from "../lib/services/social-publisher";
import { sendDiscordPodcastAlert } from "../lib/services/discord-notifier";
import { getDiscordSettingsAdmin, resolveDiscordWebhookUrl } from "../lib/data/discord-admin";
import { logAIFailure, logAISuccess, logAITask } from "../lib/services/logger";
import { PodcastEpisode } from "../types/database";

const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run") || process.env.DRY_RUN === "true";
const isForce = args.includes("--force");
const skipSocials = args.includes("--skip-socials");
const forceDraft = args.includes("--draft");
const hoursArg = args.find((a) => a.startsWith("--hours="));
const lookbackHours = hoursArg ? Number.parseInt(hoursArg.split("=")[1], 10) || 24 : 24;

async function triggerPodcastRevalidation(podcastSlug: string): Promise<void> {
  const siteUrl = getSiteUrl();
  const secret = (process.env.REVALIDATION_SECRET || process.env.REVALIDATE_SECRET || "").trim();
  if (!secret) {
    console.warn("  ⚠️ [PodcastRevalidate] REVALIDATE_SECRET ausente — revalidação ISR pulada.");
    return;
  }

  try {
    const res = await fetch(`${siteUrl}/api/revalidate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidate-secret": secret,
      },
      body: JSON.stringify({ podcastSlug }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(`  ⚠️ [PodcastRevalidate] HTTP ${res.status} ao revalidar cache.`);
    } else {
      console.log("  ✅ [PodcastRevalidate] Cache ISR atualizado (/podcast, /podcast.xml, /sitemap.xml).");
    }
  } catch (err: any) {
    console.warn(`  ⚠️ [PodcastRevalidate] Falha de rede: ${err?.message || err}`);
  }
}

async function runDailyPodcast() {
  const startedAt = Date.now();
  const editionDate = getBrtDateKey();
  const siteUrl = getSiteUrl();
  let tempDir: string | null = null;
  let uploadedObjectKey: string | null = null;

  console.log("====================================================================");
  console.log("🎙️ [Made By AI Games] Boletim Diário em Podcast (Spotify RSS + R2)");
  console.log("====================================================================");
  console.log(`📅 Edição (BRT): ${editionDate} | Janela: últimas ${lookbackHours}h`);
  console.log(`🧪 Dry-Run: ${isDryRun ? "ATIVADO" : "DESATIVADO"} | Force: ${isForce ? "SIM" : "NÃO"}`);
  console.log("--------------------------------------------------------------------\n");

  if (hasSupabaseUrlConfig() && !hasSupabaseAdminConfig()) {
    console.error("❌ [ERRO CRÍTICO] SUPABASE_SERVICE_ROLE_KEY ausente (obrigatória para tabelas com RLS).");
    process.exit(1);
  }

  const supabase = createAdminClient();
  if (!supabase) {
    console.error("❌ [ERRO CRÍTICO] Supabase não configurado.");
    process.exit(1);
  }

  try {
    // 1. Verificar chave mestre administrativa
    const settings = await getPodcastSettingsAdmin();
    if (!settings.is_enabled && !isForce && !isDryRun) {
      const reason = settings.disabled_reason || "Podcast pausado pelo administrador em /admin/podcast.";
      console.log(`ℹ️ [Podcast] ${reason} Execução encerrada com status skipped.`);
      await recordPodcastGenerationTelemetry("skipped", reason);
      await logAITask({
        service: "podcast_pipeline",
        action: "daily_generation",
        level: "info",
        status: "skipped",
        task_completed: true,
        message: reason,
        metadata: { edition_date: editionDate, disabled_by_admin: true },
      });
      return;
    }

    // 2. Validar Cloudflare R2 (exceto em dry-run)
    const r2Config = resolveR2Config();
    if (!r2Config.isConfigured && !isDryRun) {
      const details = [
        ...r2Config.missingFields.map((f) => `${f} (ausente)`),
        ...r2Config.invalidFields.map((f) => `${f} (inválida — exige HTTPS público)`),
      ].join(", ");
      const errMsg = `Cloudflare R2 não configurado corretamente: ${details}`;
      console.error(`❌ [Podcast] ${errMsg}`);
      await recordPodcastGenerationTelemetry("failed", errMsg);
      await logAIFailure("podcast_storage", "validate_r2", errMsg, {
        failureReasonCode: "PODCAST_R2_NOT_CONFIGURED",
        metadata: {
          edition_date: editionDate,
          missing: r2Config.missingFields,
          invalid: r2Config.invalidFields,
        },
      });
      process.exit(1);
    }

    // 3. Verificar se já existe episódio para edition_date (idempotência)
    const { data: existingToday } = await supabase
      .from("podcast_episodes")
      .select("id, episode_number, slug, title")
      .eq("edition_date", editionDate)
      .maybeSingle();

    if (existingToday && !isForce && !isDryRun) {
      const row = existingToday as { id: string; episode_number: number; slug: string; title: string };
      const msg = `Edição de ${editionDate} já existe (Ep. #${row.episode_number}: "${row.title}"). Use --force para regerar.`;
      console.log(`ℹ️ [Podcast] ${msg}`);
      await recordPodcastGenerationTelemetry("skipped", msg);
      return;
    }

    // 4. Selecionar notícias publicadas nas últimas N horas
    console.log("📰 [1/6] Selecionando destaques das últimas matérias publicadas...");
    const articles = await selectDailyPodcastArticles(supabase, {
      lookbackHours,
      maxArticles: settings.max_articles,
      minArticles: settings.min_articles,
      siteUrl,
    });

    if (articles.length < settings.min_articles) {
      const msg = `Matérias insuficientes nas últimas ${lookbackHours}h (${articles.length}/${settings.min_articles}). Geração pulada.`;
      console.log(`ℹ️ [Podcast] ${msg}`);
      await recordPodcastGenerationTelemetry("skipped", msg);
      await logAITask({
        service: "podcast_pipeline",
        action: "daily_generation",
        level: "warn",
        status: "skipped",
        task_completed: true,
        failure_reason_code: "PODCAST_INSUFFICIENT_ARTICLES",
        message: msg,
        metadata: { edition_date: editionDate, found: articles.length, required: settings.min_articles },
      });
      return;
    }
    console.log(`  ✅ ${articles.length} matérias selecionadas.`);

    // 5. Inicializar GeminiPool
    const pool = await GeminiPool.fromSupabaseOrEnv(supabase, { logKeyRotation: true });

    // 6. Gerar roteiro multi-speaker JSON
    console.log("✍️ [2/6] Gerando roteiro multi-speaker em pt-BR via Gemini...");
    const script = await generatePodcastScript(pool, articles, settings, editionDate);
    console.log(`  ✅ Roteiro gerado (${script.scriptModel}): "${script.title}" (${script.blocks.length} blocos).`);

    // 7. Checar ffmpeg/ffprobe
    const hasFfmpeg = await verifyFfmpegAvailable();
    if (!hasFfmpeg) {
      if (isDryRun) {
        console.warn("  ⚠️ [Dry-Run] ffmpeg/ffprobe não encontrados no PATH — exibindo prévia do roteiro sem gerar áudio.");
        console.log("\n📋 Prévia do Roteiro:");
        console.log(JSON.stringify({ title: script.title, summary: script.summary, blocks: script.blocks.length }, null, 2));
        return;
      }
      throw new Error("ffmpeg e/ou ffprobe não encontrados no PATH do ambiente.");
    }

    // 8. Sintetizar blocos via gemini-3.8-flash-tts (v1beta)
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "madebyai-podcast-"));
    console.log(`🗣️ [3/6] Sintetizando áudio multi-speaker (${PRIMARY_TTS_MODEL}) em ${script.blocks.length} blocos...`);
    const blockWavPaths = await synthesizePodcastBlocks(
      pool,
      script.blocks,
      settings,
      tempDir,
      PRIMARY_TTS_MODEL
    );
    console.log(`  ✅ ${blockWavPaths.length} blocos WAV sintetizados.`);

    // 9. Masterizar em MP3 CBR 128 kbps (-16 LUFS)
    console.log("🎛️ [4/6] Masterizando MP3 CBR 128 kbps (-16 LUFS) via ffmpeg...");
    const outputMp3Path = path.join(tempDir, `${script.slug}.mp3`);
    const { durationSeconds, sizeBytes } = await masterPodcastAudioWithFfmpeg({
      blockWavPaths,
      outputMp3Path,
      tempDir,
      introPath: process.env.PODCAST_INTRO_PATH?.trim() || null,
      outroPath: process.env.PODCAST_OUTRO_PATH?.trim() || null,
      metadata: {
        title: script.title,
        artist: settings.show_author,
        album: settings.show_title,
        date: editionDate,
      },
    });
    const durationFormatted = formatPodcastDuration(durationSeconds, "clock");
    console.log(
      `  ✅ MP3 pronto: ${durationFormatted} (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB).`
    );

    if (isDryRun) {
      const dryRunOut = path.resolve(process.cwd(), ".tmp", `${script.slug}.mp3`);
      await fs.mkdir(path.dirname(dryRunOut), { recursive: true });
      await fs.copyFile(outputMp3Path, dryRunOut);
      console.log(`🧪 [Dry-Run] Concluído! Prévia salva em: ${dryRunOut}`);
      return;
    }

    // 10. Calcular episode_number
    let nextEpisodeNumber = 1;
    const { data: latestEp } = await supabase
      .from("podcast_episodes")
      .select("episode_number")
      .order("episode_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingToday && isForce) {
      nextEpisodeNumber = Number((existingToday as any).episode_number) || 1;
    } else if (latestEp && Number.isFinite(Number((latestEp as any).episode_number))) {
      nextEpisodeNumber = Number((latestEp as any).episode_number) + 1;
    }

    // 11. Upload ao Cloudflare R2 (chave imutável nova mesmo com --force)
    console.log("☁️ [5/6] Enviando MP3 para Cloudflare R2...");
    const objectKey = buildEpisodeObjectKey(editionDate, script.slug, "mp3");
    const uploadResult = await uploadPodcastAudioToR2({
      localFilePath: outputMp3Path,
      objectKey,
      contentType: "audio/mpeg",
      config: r2Config,
    });
    uploadedObjectKey = uploadResult.objectKey;
    console.log(`  ✅ Upload confirmado: ${uploadResult.publicUrl} (${uploadResult.sizeBytes} bytes).`);

    // 12. Persistir episódio no Supabase (com rollback no R2 em caso de erro)
    const effectiveMode = forceDraft
      ? "draft"
      : process.env.PODCAST_PUBLISH_MODE === "draft"
      ? "draft"
      : settings.publish_mode === "draft"
      ? "draft"
      : "published";

    const showMeta = getPublicPodcastShowMeta({
      title: settings.show_title,
      author: settings.show_author,
      description: settings.show_description,
      ownerName: settings.owner_name,
      ownerEmail: settings.owner_email,
      coverImageUrl: settings.cover_image_url,
      spotifyShowUrl: settings.spotify_show_url,
    });

    const nowIso = new Date().toISOString();
    const recordPayload = {
      episode_number: nextEpisodeNumber,
      edition_date: editionDate,
      title: script.title,
      slug: script.slug,
      summary: script.summary,
      show_notes_markdown: script.showNotesMarkdown,
      script_json: script.blocks,
      source_post_ids: articles.map((a) => a.id),
      audio_url: uploadResult.publicUrl,
      audio_object_key: uploadResult.objectKey,
      audio_size_bytes: uploadResult.sizeBytes,
      duration_seconds: durationSeconds,
      cover_image_url: showMeta.coverImageUrl,
      status: effectiveMode,
      published_at: effectiveMode === "published" ? nowIso : null,
      tts_model: PRIMARY_TTS_MODEL,
      script_model: script.scriptModel,
      updated_at: nowIso,
    };

    const { data: savedRow, error: dbError } =
      existingToday && isForce
        ? await (supabase.from("podcast_episodes") as any)
            .update(recordPayload)
            .eq("id", (existingToday as any).id)
            .select()
            .single()
        : await (supabase.from("podcast_episodes") as any)
            .insert(recordPayload)
            .select()
            .single();

    if (dbError || !savedRow) {
      // Rollback best-effort no R2 para evitar arquivo órfão
      if (uploadedObjectKey) {
        await deletePodcastObjectFromR2(uploadedObjectKey, r2Config);
      }
      throw new Error(`Falha ao gravar episódio no Supabase: ${dbError?.message || "sem retorno"}`);
    }

    const savedEpisode = savedRow as PodcastEpisode;
    uploadedObjectKey = null; // Persistido com sucesso — não fazer rollback

    console.log(
      `  ✅ Episódio #${savedEpisode.episode_number} salvo (${effectiveMode}) — ${siteUrl}/podcast/${savedEpisode.slug}`
    );

    // 13. Revalidação ISR & Divulgação Cruzada
    if (effectiveMode === "published") {
      console.log("📢 [6/6] Revalidando cache ISR e divulgando nos canais ativos...");
      await triggerPodcastRevalidation(savedEpisode.slug);

      if (!skipSocials && settings.auto_post_socials !== false) {
        const episodeUrl = `${siteUrl}/podcast/${savedEpisode.slug}`;
        const highlights = articles.slice(0, 4).map((a) => a.title);

        await publishPodcastEpisodeToSocials({
          episodeNumber: savedEpisode.episode_number,
          title: savedEpisode.title,
          slug: savedEpisode.slug,
          url: episodeUrl,
          summary: savedEpisode.summary,
          highlights,
          durationFormatted,
          coverImageUrl: showMeta.coverImageUrl,
          spotifyUrl: showMeta.spotifyShowUrl,
        });

        try {
          const discordSettings = await getDiscordSettingsAdmin();
          if (discordSettings.is_news_enabled) {
            const webhookUrl = resolveDiscordWebhookUrl(
              discordSettings.news_webhook_url,
              process.env.DISCORD_WEBHOOK_NEWS
            );
            await sendDiscordPodcastAlert(
              {
                episodeNumber: savedEpisode.episode_number,
                title: savedEpisode.title,
                slug: savedEpisode.slug,
                url: episodeUrl,
                summary: savedEpisode.summary,
                highlights,
                durationFormatted,
                coverImageUrl: showMeta.coverImageUrl,
                spotifyUrl: showMeta.spotifyShowUrl,
              },
              webhookUrl
            );
          }
        } catch (discErr: any) {
          console.warn(`  ⚠️ [Podcast:Discord] Erro não-bloqueante: ${discErr?.message || discErr}`);
        }
      }
    }

    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    const summaryLog = `Ep. #${savedEpisode.episode_number} (${durationFormatted}, ${(uploadResult.sizeBytes / (1024 * 1024)).toFixed(2)} MB) salvo como ${effectiveMode} em ${elapsedSec}s.`;
    await recordPodcastGenerationTelemetry("success", summaryLog);
    await logAISuccess("podcast_pipeline", "daily_generation", summaryLog, {
      episode_number: savedEpisode.episode_number,
      slug: savedEpisode.slug,
      edition_date: editionDate,
      duration_seconds: durationSeconds,
      size_bytes: uploadResult.sizeBytes,
      status: effectiveMode,
      articles_count: articles.length,
      tts_model: PRIMARY_TTS_MODEL,
      script_model: script.scriptModel,
    });

    console.log(`\n🎉 [Podcast] Pipeline finalizado com sucesso! ${summaryLog}`);
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    console.error(`\n❌ [Podcast] Falha no pipeline diário: ${errMsg}`);
    await recordPodcastGenerationTelemetry("failed", errMsg);
    await logAIFailure("podcast_pipeline", "daily_generation", errMsg, {
      failureReasonCode:
        errMsg.toLowerCase().includes("ffmpeg") || errMsg.toLowerCase().includes("ffprobe")
          ? "PODCAST_FFMPEG_ERROR"
          : errMsg.toLowerCase().includes("tts")
          ? "PODCAST_TTS_ERROR"
          : errMsg.toLowerCase().includes("roteiro")
          ? "PODCAST_SCRIPT_INVALID"
          : "PODCAST_R2_UPLOAD_ERROR",
      error: err,
      metadata: { edition_date: editionDate },
    });
    process.exitCode = 1;
  } finally {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

runDailyPodcast();
