import { NextRequest, NextResponse } from "next/server";
import {
  autoPauseTwitterChannel,
  getSocialSettingsAdmin,
  updateSocialSettingsAdmin,
  getSocialKPIsAdmin,
  recordSocialDispatchTelemetry,
  resolveFacebookCredentials,
  resolveInstagramCredentials,
  resolveRedditCredentials,
  resolveTelegramCredentials,
  resolveTwitterCredentials,
  sanitizeSubredditName,
} from "@/lib/data/social-admin";
import {
  getMetaGraphApiVersion,
  resetTwitterRuntimeGuards,
  waitForInstagramContainerReady,
} from "@/lib/services/social-publisher";
import { TwitterApi } from "twitter-api-v2";
import { rateLimit, createRateLimitResponse } from "@/lib/utils/rate-limit";
import { enforceAdminApiGuard, isServerAdminAuthenticated } from "@/lib/utils/admin-auth";
import { getSiteUrl } from "@/lib/utils";
import { logSocialDispatch } from "@/lib/services/logger";
import { VALID_TWITTER_CATEGORY_SLUGS, normalizeCategorySlug } from "@/lib/utils/news-priority";
import type { TwitterPriorityMode } from "@/types/database";

/**
 * GET /api/admin/social
 * Consulta configurações atuais, credenciais mascaradas e telemetria de disparos
 */
export async function GET(request: NextRequest) {
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  try {
    const [settings, kpis] = await Promise.all([
      getSocialSettingsAdmin(),
      getSocialKPIsAdmin(),
    ]);

    return NextResponse.json({ settings, kpis });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Falha ao carregar configurações sociais", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/social
 * Atualiza status de habilitação (is_twitter_enabled, is_telegram_enabled) e motivos de pausa
 */
export async function PATCH(request: NextRequest) {
  const guardResponse = await enforceAdminApiGuard(request, {
    rateLimit: { limit: 30, windowSeconds: 60, prefix: "admin_social_write" },
  });
  if (guardResponse) return guardResponse;

  try {
    const body = await request.json();
    const {
      is_twitter_enabled,
      is_telegram_enabled,
      is_instagram_enabled,
      is_facebook_enabled,
      is_reddit_enabled,
      twitter_disabled_reason,
      telegram_disabled_reason,
      instagram_disabled_reason,
      facebook_disabled_reason,
      reddit_disabled_reason,
      reddit_target_subreddit,
      twitter_priority_mode,
      twitter_min_reliability,
      twitter_allow_rumors,
      twitter_allowed_categories,
      twitter_daily_limit,
      twitter_auto_pause_enabled,
      twitter_include_url,
    } = body;

    const payload: Record<string, any> = {};

    if (typeof is_twitter_enabled === "boolean") {
      payload.is_twitter_enabled = is_twitter_enabled;
    }
    if (typeof is_telegram_enabled === "boolean") {
      payload.is_telegram_enabled = is_telegram_enabled;
    }
    if (typeof is_instagram_enabled === "boolean") {
      payload.is_instagram_enabled = is_instagram_enabled;
    }
    if (typeof is_facebook_enabled === "boolean") {
      payload.is_facebook_enabled = is_facebook_enabled;
    }
    if (typeof is_reddit_enabled === "boolean") {
      payload.is_reddit_enabled = is_reddit_enabled;
    }
    if (typeof twitter_disabled_reason === "string") {
      payload.twitter_disabled_reason = twitter_disabled_reason.trim() || null;
    }
    if (typeof telegram_disabled_reason === "string") {
      payload.telegram_disabled_reason = telegram_disabled_reason.trim() || null;
    }
    if (typeof instagram_disabled_reason === "string") {
      payload.instagram_disabled_reason = instagram_disabled_reason.trim() || null;
    }
    if (typeof facebook_disabled_reason === "string") {
      payload.facebook_disabled_reason = facebook_disabled_reason.trim() || null;
    }
    if (typeof reddit_disabled_reason === "string") {
      payload.reddit_disabled_reason = reddit_disabled_reason.trim() || null;
    }
    if (typeof reddit_target_subreddit === "string") {
      const trimmedSub = reddit_target_subreddit.trim();
      if (trimmedSub) {
        const cleanSub = sanitizeSubredditName(trimmedSub);
        if (!cleanSub) {
          return NextResponse.json(
            { error: "Nome de subreddit inválido. Use de 3 a 21 caracteres alfanuméricos ou underscore (ex: MadeByAiGames)." },
            { status: 400 }
          );
        }
        payload.reddit_target_subreddit = cleanSub;
      } else {
        payload.reddit_target_subreddit = "MadeByAiGames";
      }
    }

    if (twitter_priority_mode !== undefined) {
      const validModes: TwitterPriorityMode[] = ["all", "official_only", "high_impact"];
      if (typeof twitter_priority_mode !== "string" || !validModes.includes(twitter_priority_mode as TwitterPriorityMode)) {
        return NextResponse.json(
          { error: "twitter_priority_mode inválido. Valores aceitos: all, official_only, high_impact." },
          { status: 400 }
        );
      }
      payload.twitter_priority_mode = twitter_priority_mode;
    }

    if (twitter_min_reliability !== undefined) {
      const parsedMin = Number(twitter_min_reliability);
      if (!Number.isInteger(parsedMin) || parsedMin < 1 || parsedMin > 5) {
        return NextResponse.json(
          { error: "twitter_min_reliability inválido. Informe um inteiro entre 1 e 5." },
          { status: 400 }
        );
      }
      payload.twitter_min_reliability = parsedMin;
    }

    if (twitter_allow_rumors !== undefined) {
      if (typeof twitter_allow_rumors !== "boolean") {
        return NextResponse.json(
          { error: "twitter_allow_rumors inválido. Esperado booleano." },
          { status: 400 }
        );
      }
      payload.twitter_allow_rumors = twitter_allow_rumors;
    }

    if (twitter_allowed_categories !== undefined) {
      if (!Array.isArray(twitter_allowed_categories)) {
        return NextResponse.json(
          { error: "twitter_allowed_categories inválido. Esperado array de slugs de categorias." },
          { status: 400 }
        );
      }
      const normalizedCategories: string[] = [];
      for (const rawCat of twitter_allowed_categories) {
        if (typeof rawCat !== "string") {
          return NextResponse.json(
            { error: "twitter_allowed_categories deve conter apenas strings." },
            { status: 400 }
          );
        }
        const slug = normalizeCategorySlug(rawCat);
        if (!VALID_TWITTER_CATEGORY_SLUGS.has(slug)) {
          return NextResponse.json(
            { error: `Categoria inválida em twitter_allowed_categories: "${rawCat}".` },
            { status: 400 }
          );
        }
        if (!normalizedCategories.includes(slug)) {
          normalizedCategories.push(slug);
        }
      }
      payload.twitter_allowed_categories = normalizedCategories;
    }

    if (twitter_daily_limit !== undefined) {
      const parsedLimit = Number(twitter_daily_limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 0 || parsedLimit > 200) {
        return NextResponse.json(
          { error: "twitter_daily_limit inválido. Informe um inteiro entre 0 e 200." },
          { status: 400 }
        );
      }
      payload.twitter_daily_limit = parsedLimit;
    }

    if (twitter_auto_pause_enabled !== undefined) {
      if (typeof twitter_auto_pause_enabled !== "boolean") {
        return NextResponse.json(
          { error: "twitter_auto_pause_enabled inválido. Esperado booleano." },
          { status: 400 }
        );
      }
      payload.twitter_auto_pause_enabled = twitter_auto_pause_enabled;
    }

    if (twitter_include_url !== undefined) {
      if (typeof twitter_include_url !== "boolean") {
        return NextResponse.json(
          { error: "twitter_include_url inválido. Esperado booleano." },
          { status: 400 }
        );
      }
      payload.twitter_include_url = twitter_include_url;
    }

    const result = await updateSocialSettingsAdmin(payload);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    if (payload.is_twitter_enabled === true) {
      resetTwitterRuntimeGuards();
    }

    return NextResponse.json({
      success: true,
      message: "Configurações de redes sociais atualizadas com sucesso.",
      settings: result.settings,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao atualizar configurações de redes sociais", details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/social
 * Disparos controlados de teste para validação de conexões e créditos
 */
export async function POST(request: NextRequest) {
  if (!(await isServerAdminAuthenticated(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  // Rate limit: Máximo de 3 disparos de teste por minuto por IP
  const rl = await rateLimit(request, {
    limit: 3,
    windowSeconds: 60,
    prefix: "admin_social_test",
  });

  if (!rl.success) {
    return createRateLimitResponse(
      rl,
      "Limite de disparos de teste de redes sociais excedido (máximo 3 por minuto). Por favor, aguarde."
    );
  }

  try {
    const body = await request.json();
    const action = body?.action;

    // 1. Teste de conexão e envio de Tweet no X
    if (action === "test_twitter") {
      const twitter = resolveTwitterCredentials();

      if (
        !twitter.isConfigured ||
        !twitter.apiKey ||
        !twitter.apiSecret ||
        !twitter.accessToken ||
        !twitter.accessSecret
      ) {
        const msg =
          twitter.placeholderFields.length > 0
            ? `Credenciais do X contêm valores placeholder (${twitter.placeholderFields.join(", ")}). Substitua pelas chaves reais.`
            : `Credenciais do X (Twitter) não configuradas no servidor (${twitter.missingFields.join(", ")}).`;
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      const settings = await getSocialSettingsAdmin();
      const includeUrl =
        typeof body?.include_url === "boolean"
          ? body.include_url
          : Boolean(settings.twitter_include_url);

      const client = new TwitterApi({
        appKey: twitter.apiKey,
        appSecret: twitter.apiSecret,
        accessToken: twitter.accessToken,
        accessSecret: twitter.accessSecret,
      });

      const timestamp = new Date().toLocaleString("pt-BR");
      const testCopy = includeUrl
        ? `🎮 Made By AI Games • Teste Operacional do Portal\n\nValidação de integração de API executada em ${timestamp}.\n\n👉 ${getSiteUrl()}\n\n#MadeByAiGames #Games`
        : `🎮 Made By AI Games • Teste Operacional do Portal\n\nValidação de integração de API (modo econômico sem URL) executada via Painel Administrativo em ${timestamp}.\n\n#MadeByAiGames #Games`;

      try {
        const tweet = await client.readWrite.v2.tweet(testCopy);
        const tweetId = tweet.data?.id;

        await recordSocialDispatchTelemetry(
          "twitter",
          "success",
          `Tweet de teste postado com sucesso via Painel Admin (ID: ${tweetId})`
        );

        return NextResponse.json({
          success: true,
          message: "Tweet de teste publicado com sucesso no X!",
          tweetId,
          includeUrl,
          data: tweet.data,
        });
      } catch (tweetErr: any) {
        let errorDetail = tweetErr?.message || String(tweetErr);
        if (tweetErr?.data?.detail) {
          errorDetail = `${errorDetail} - ${tweetErr.data.detail}`;
        }

        const httpStatus = Number(tweetErr?.code || tweetErr?.status || tweetErr?.data?.status || 0);
        let isFatalAuthOrCredits = false;
        let reasonTag = "TWITTER_ERROR";

        if (httpStatus === 402 || tweetErr?.data?.detail?.includes("credits depleted")) {
          errorDetail = "Saldo de créditos esgotado no X (HTTP 402 credits depleted). Adicione saldo em developer.x.com.";
          isFatalAuthOrCredits = true;
          reasonTag = "TWITTER_CREDITS_DEPLETED";
        } else if (httpStatus === 401 || errorDetail.toLowerCase().includes("unauthorized")) {
          errorDetail = `Credenciais inválidas ou expiradas no X (HTTP 401 Unauthorized). Detalhe: ${errorDetail}`;
          isFatalAuthOrCredits = true;
          reasonTag = "TWITTER_UNAUTHORIZED_401";
        } else if (httpStatus === 403 || tweetErr?.data?.type?.includes("oauth1-permissions")) {
          errorDetail = `Permissão insuficiente no X Developer Portal (HTTP 403 Forbidden). Regere os tokens com Read and Write. Detalhe: ${errorDetail}`;
          isFatalAuthOrCredits = true;
          reasonTag = "TWITTER_FORBIDDEN_403";
        }

        let autoPaused = false;
        if (isFatalAuthOrCredits && settings.twitter_auto_pause_enabled !== false) {
          const autoPauseReason = `Auto-pausado (${reasonTag}): ${errorDetail.slice(0, 350)}`;
          autoPaused = await autoPauseTwitterChannel(autoPauseReason);
        }

        if (!autoPaused) {
          await recordSocialDispatchTelemetry("twitter", "failed", errorDetail);
        }

        return NextResponse.json(
          {
            error: `Falha ao postar no X: ${errorDetail}`,
            autoPaused,
            details: tweetErr?.data || tweetErr?.message,
            code: httpStatus || tweetErr?.code || tweetErr?.status,
          },
          { status: 502 }
        );
      }
    }

    // 2. Teste de envio de Mensagem para o Telegram
    if (action === "test_telegram") {
      const telegram = resolveTelegramCredentials();

      if (!telegram.isConfigured || !telegram.botToken || !telegram.chatId) {
        return NextResponse.json(
          {
            error: `Credenciais do Telegram não configuradas no servidor (${telegram.missingFields.join(", ")}).`,
          },
          { status: 400 }
        );
      }

      const siteUrl = getSiteUrl();
      const testText = `🎮 <b>Made By AI Games • Teste Administrativo</b>\n\nDisparo de teste homologado com sucesso a partir do Painel de Redes Sociais (<code>/admin/redes</code>).\n\n🕒 ${new Date().toLocaleString("pt-BR")}`;

      try {
        const res = await fetch(`https://api.telegram.org/bot${telegram.botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: telegram.chatId,
            text: testText,
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [[{ text: "Acessar Portal 🎮", url: siteUrl }]],
            },
          }),
          signal: AbortSignal.timeout(10000),
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok && data.ok) {
          const msgId = data.result?.message_id;
          const successMsg = `Mensagem de teste enviada com sucesso via Painel Admin (ID: ${msgId})`;
          await recordSocialDispatchTelemetry("telegram", "success", successMsg);
          await logSocialDispatch("telegram", "success", successMsg, {
            message_id: msgId,
            chat_id: telegram.chatId,
            chat_id_source: telegram.chatIdSource,
            test: true,
          });

          return NextResponse.json({
            success: true,
            message: "Mensagem de teste enviada com sucesso para o Telegram!",
            messageId: msgId,
          });
        } else {
          const errMsg = data.description || `HTTP ${res.status}`;
          await recordSocialDispatchTelemetry("telegram", "failed", errMsg);
          await logSocialDispatch(
            "telegram",
            "failed",
            `Falha no envio de teste ao Telegram: ${errMsg}`,
            { chat_id: telegram.chatId, chat_id_source: telegram.chatIdSource, test: true }
          );

          return NextResponse.json(
            { error: `Falha no envio ao Telegram: ${errMsg}`, details: data },
            { status: 502 }
          );
        }
      } catch (tgErr: any) {
        const errMsg = tgErr?.message || String(tgErr);
        await recordSocialDispatchTelemetry("telegram", "failed", errMsg);
        await logSocialDispatch(
          "telegram",
          "failed",
          `Exceção no teste do Telegram: ${errMsg}`,
          { chat_id: telegram.chatId, chat_id_source: telegram.chatIdSource, test: true },
          tgErr
        );

        return NextResponse.json(
          { error: `Falha de rede/timeout ao enviar para o Telegram: ${errMsg}` },
          { status: 502 }
        );
      }
    }

    // 3. Teste de publicação na Página do Facebook (Meta Graph API)
    if (action === "test_facebook") {
      const fb = resolveFacebookCredentials();
      if (!fb.isConfigured || !fb.pageId || !fb.accessToken) {
        return NextResponse.json(
          {
            error: `Credenciais do Facebook não configuradas (${fb.missingFields.join(", ")}).`,
          },
          { status: 400 }
        );
      }

      const siteUrl = getSiteUrl();
      const graphVersion = getMetaGraphApiVersion();
      const testMessage = `🎮 Made By AI Games • Teste Operacional do Portal\n\nValidação de integração com a Meta Graph API (${graphVersion}) executada via Painel Administrativo (/admin/redes) em ${new Date().toLocaleString("pt-BR")}.\n\n#MadeByAiGames #Games`;

      try {
        const res = await fetch(
          `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(fb.pageId)}/feed`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: testMessage,
              link: siteUrl,
              access_token: fb.accessToken,
            }),
            signal: AbortSignal.timeout(15000),
          }
        );

        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.id) {
          const postId = String(data.id);
          const successMsg = `Post de teste publicado na Página do Facebook via Painel Admin (ID: ${postId})`;
          await recordSocialDispatchTelemetry("facebook", "success", successMsg);
          await logSocialDispatch("facebook", "success", successMsg, {
            post_id: postId,
            page_id: fb.pageId,
            graph_version: graphVersion,
            test: true,
          });

          return NextResponse.json({
            success: true,
            message: "Post de teste publicado com sucesso na Página do Facebook!",
            postId,
          });
        }

        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        await recordSocialDispatchTelemetry("facebook", "failed", errMsg);
        await logSocialDispatch(
          "facebook",
          "failed",
          `Falha no teste do Facebook: ${errMsg}`,
          { page_id: fb.pageId, graph_version: graphVersion, test: true },
          data
        );
        return NextResponse.json(
          { error: `Falha ao postar no Facebook: ${errMsg}`, details: data },
          { status: 502 }
        );
      } catch (fbErr: any) {
        const errMsg = fbErr?.message || String(fbErr);
        await recordSocialDispatchTelemetry("facebook", "failed", errMsg);
        await logSocialDispatch(
          "facebook",
          "failed",
          `Exceção no teste do Facebook: ${errMsg}`,
          { page_id: fb.pageId, test: true },
          fbErr
        );
        return NextResponse.json(
          { error: `Falha de rede/timeout ao enviar para o Facebook: ${errMsg}` },
          { status: 502 }
        );
      }
    }

    // 4. Teste de publicação no Instagram Business com Card Editorial 4:5
    if (action === "test_instagram") {
      const ig = resolveInstagramCredentials();
      if (!ig.isConfigured || !ig.accessToken || !ig.accountId) {
        return NextResponse.json(
          {
            error: `Credenciais do Instagram não configuradas (${ig.missingFields.join(", ")}).`,
          },
          { status: 400 }
        );
      }

      const siteUrl = getSiteUrl();
      if (
        !siteUrl.startsWith("https://") ||
        siteUrl.includes("localhost") ||
        siteUrl.includes("127.0.0.1")
      ) {
        return NextResponse.json(
          {
            error:
              "O teste do Instagram exige NEXT_PUBLIC_SITE_URL público em HTTPS para que a Meta consiga baixar o Card Editorial (/api/social/instagram-card/__test__).",
          },
          { status: 400 }
        );
      }

      const graphVersion = getMetaGraphApiVersion();
      const cardImageUrl = `${siteUrl}/api/social/instagram-card/__test__`;
      const caption = `🎮 Made By AI Games • Teste Operacional do Card Editorial 4:5\n\nValidação de integração com a Meta Graph API (${graphVersion}) executada em ${new Date().toLocaleString("pt-BR")}.\n\n🔗 Acesse o portal pelo link na bio (madebyai.work)\n\n#MadeByAiGames #Games`;

      try {
        const containerRes = await fetch(
          `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(ig.accountId)}/media`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image_url: cardImageUrl,
              caption,
              access_token: ig.accessToken,
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        const containerData = await containerRes.json().catch(() => ({}));
        if (!containerRes.ok || !containerData?.id) {
          const errMsg = containerData?.error?.message || `HTTP ${containerRes.status} ao criar container`;
          await recordSocialDispatchTelemetry("instagram", "failed", errMsg);
          return NextResponse.json(
            { error: `Falha ao criar container no Instagram: ${errMsg}`, details: containerData },
            { status: 502 }
          );
        }

        const creationId = String(containerData.id);
        const readiness = await waitForInstagramContainerReady(creationId, ig.accessToken, {
          graphApiVersion: graphVersion,
        });
        if (!readiness.ready) {
          const errMsg = readiness.error || `Container não ficou pronto (${readiness.statusCode})`;
          await recordSocialDispatchTelemetry("instagram", "failed", errMsg);
          return NextResponse.json({ error: errMsg }, { status: 502 });
        }

        const publishRes = await fetch(
          `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(ig.accountId)}/media_publish`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              creation_id: creationId,
              access_token: ig.accessToken,
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        const publishData = await publishRes.json().catch(() => ({}));
        if (!publishRes.ok || !publishData?.id) {
          const errMsg = publishData?.error?.message || `HTTP ${publishRes.status} ao publicar mídia`;
          await recordSocialDispatchTelemetry("instagram", "failed", errMsg);
          return NextResponse.json(
            { error: `Falha ao publicar no Instagram: ${errMsg}`, details: publishData },
            { status: 502 }
          );
        }

        const postId = String(publishData.id);
        const successMsg = `Post de teste publicado no Instagram via Painel Admin (ID: ${postId})`;
        await recordSocialDispatchTelemetry("instagram", "success", successMsg);
        await logSocialDispatch("instagram", "success", successMsg, {
          post_id: postId,
          container_id: creationId,
          image_url: cardImageUrl,
          graph_version: graphVersion,
          test: true,
        });

        return NextResponse.json({
          success: true,
          message: "Card Editorial 4:5 publicado com sucesso no Instagram!",
          postId,
        });
      } catch (igErr: any) {
        const errMsg = igErr?.message || String(igErr);
        await recordSocialDispatchTelemetry("instagram", "failed", errMsg);
        return NextResponse.json(
          { error: `Falha de rede/timeout ao testar Instagram: ${errMsg}` },
          { status: 502 }
        );
      }
    }

    // 5. Teste de conexão e envio no Reddit (OAuth2)
    if (action === "test_reddit") {
      const settings = await getSocialSettingsAdmin();
      const reddit = resolveRedditCredentials(settings.reddit_target_subreddit);
      if (!reddit.isConfigured || !reddit.clientId || !reddit.clientSecret || !reddit.refreshToken) {
        return NextResponse.json(
          {
            error: `Credenciais do Reddit não configuradas (${reddit.missingFields.join(", ")}).`,
          },
          { status: 400 }
        );
      }

      try {
        const basicAuth = Buffer.from(`${reddit.clientId}:${reddit.clientSecret}`).toString("base64");
        const tokenRes = await fetch("https://www.reddit.com/api/v1/access_token", {
          method: "POST",
          headers: {
            Authorization: `Basic ${basicAuth}`,
            "User-Agent": reddit.userAgent,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: reddit.refreshToken,
          }).toString(),
          signal: AbortSignal.timeout(10000),
        });

        const tokenData = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData?.access_token) {
          const errMsg = tokenData?.error_description || tokenData?.error || `HTTP ${tokenRes.status}`;
          await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
          return NextResponse.json(
            { error: `Falha OAuth2 no Reddit: ${errMsg}`, details: tokenData },
            { status: 502 }
          );
        }

        const submitRes = await fetch("https://oauth.reddit.com/api/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            "User-Agent": reddit.userAgent,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            api_type: "json",
            kind: "self",
            sr: reddit.subreddit,
            title: `Made By AI Games • Teste Operacional (${new Date().toLocaleString("pt-BR")})`,
            text: `Validação automatizada de conexão OAuth2 via Painel Administrativo (/admin/redes).\n\nPortal: ${getSiteUrl()}`,
          }).toString(),
          signal: AbortSignal.timeout(15000),
        });

        const submitData = await submitRes.json().catch(() => ({}));
        const jsonErr = Array.isArray(submitData?.json?.errors) ? submitData.json.errors[0] : null;
        if (!submitRes.ok || jsonErr) {
          const errMsg = jsonErr ? jsonErr.join(": ") : submitData?.message || `HTTP ${submitRes.status}`;
          await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
          return NextResponse.json(
            { error: `Falha ao postar no Reddit r/${reddit.subreddit}: ${errMsg}`, details: submitData },
            { status: 502 }
          );
        }

        const postId = submitData?.json?.data?.id || submitData?.json?.data?.name || "OK";
        const successMsg = `Post de teste publicado em r/${reddit.subreddit} via Painel Admin (ID: ${postId})`;
        await recordSocialDispatchTelemetry("reddit", "success", successMsg);
        await logSocialDispatch("reddit", "success", successMsg, {
          post_id: postId,
          subreddit: reddit.subreddit,
          test: true,
        });

        return NextResponse.json({
          success: true,
          message: `Post de teste publicado com sucesso em r/${reddit.subreddit}!`,
          postId,
        });
      } catch (rdErr: any) {
        const errMsg = rdErr?.message || String(rdErr);
        await recordSocialDispatchTelemetry("reddit", "failed", errMsg);
        return NextResponse.json(
          { error: `Falha de rede/timeout ao testar Reddit: ${errMsg}` },
          { status: 502 }
        );
      }
    }

    return NextResponse.json(
      {
        error:
          "Ação não reconhecida. Use 'test_twitter', 'test_telegram', 'test_facebook', 'test_instagram' ou 'test_reddit'.",
      },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Exceção ao processar teste social", details: err?.message },
      { status: 500 }
    );
  }
}
