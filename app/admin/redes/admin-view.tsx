"use client";

import React, { useState } from "react";
import {
  Send,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sliders,
  Twitter,
  Camera,
  Info,
  Globe,
  MessageSquare,
  Zap,
  Filter,
  Link2,
  Link2Off,
  DollarSign,
  ShieldAlert,
} from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { SocialSettings, TwitterPriorityMode } from "@/types/database";
import type { SocialAdminKPIs } from "@/lib/data/social-admin";
import { TWITTER_CATEGORY_OPTIONS } from "@/lib/utils/news-priority";

interface AdminSocialViewProps {
  initialSettings: SocialSettings;
  initialKpis: SocialAdminKPIs;
}

export function AdminSocialView({ initialSettings, initialKpis }: AdminSocialViewProps) {
  // Estados de configurações
  const [settings, setSettings] = useState<SocialSettings>(initialSettings);
  const [kpis, setKpis] = useState<SocialAdminKPIs>(initialKpis);

  // Estados locais editáveis
  const [isTwitterEnabled, setIsTwitterEnabled] = useState(initialSettings.is_twitter_enabled);
  const [isTelegramEnabled, setIsTelegramEnabled] = useState(initialSettings.is_telegram_enabled);
  const [isInstagramEnabled, setIsInstagramEnabled] = useState(
    Boolean(initialSettings.is_instagram_enabled)
  );
  const [isFacebookEnabled, setIsFacebookEnabled] = useState(
    Boolean(initialSettings.is_facebook_enabled)
  );
  const [isRedditEnabled, setIsRedditEnabled] = useState(
    Boolean(initialSettings.is_reddit_enabled)
  );
  const [twitterReason, setTwitterReason] = useState(initialSettings.twitter_disabled_reason || "");
  const [telegramReason, setTelegramReason] = useState(initialSettings.telegram_disabled_reason || "");
  const [instagramReason, setInstagramReason] = useState(
    initialSettings.instagram_disabled_reason || ""
  );
  const [facebookReason, setFacebookReason] = useState(
    initialSettings.facebook_disabled_reason || ""
  );
  const [redditReason, setRedditReason] = useState(initialSettings.reddit_disabled_reason || "");
  const [redditSubreddit, setRedditSubreddit] = useState(
    initialSettings.reddit_target_subreddit || initialKpis.redditTargetSubreddit || "MadeByAiGames"
  );

  // Estados de prioridade, limite, auto-pausa e formato do X
  const [twitterPriorityMode, setTwitterPriorityMode] = useState<TwitterPriorityMode>(
    initialSettings.twitter_priority_mode || "official_only"
  );
  const [twitterMinReliability, setTwitterMinReliability] = useState<number>(
    Number.isFinite(initialSettings.twitter_min_reliability)
      ? initialSettings.twitter_min_reliability
      : 4
  );
  const [twitterAllowRumors, setTwitterAllowRumors] = useState<boolean>(
    Boolean(initialSettings.twitter_allow_rumors)
  );
  const [twitterAllowedCategories, setTwitterAllowedCategories] = useState<string[]>(
    Array.isArray(initialSettings.twitter_allowed_categories)
      ? initialSettings.twitter_allowed_categories
      : []
  );
  const [twitterDailyLimit, setTwitterDailyLimit] = useState<number>(
    Number.isFinite(initialSettings.twitter_daily_limit) ? initialSettings.twitter_daily_limit : 5
  );
  const [twitterAutoPauseEnabled, setTwitterAutoPauseEnabled] = useState<boolean>(
    initialSettings.twitter_auto_pause_enabled !== false
  );
  const [twitterIncludeUrl, setTwitterIncludeUrl] = useState<boolean>(
    Boolean(initialSettings.twitter_include_url)
  );

  // Estados de carregamento e feedback
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingTwitter, setTestingTwitter] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [testingFacebook, setTestingFacebook] = useState(false);
  const [testingInstagram, setTestingInstagram] = useState(false);
  const [testingReddit, setTestingReddit] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Formatação de datas
  const formatDate = (isoStr?: string | null) => {
    if (!isoStr) return "Nunca executado";
    try {
      const d = new Date(isoStr);
      return d.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return isoStr;
    }
  };

  const syncTwitterPolicyStates = (nextSettings: SocialSettings) => {
    setIsTwitterEnabled(nextSettings.is_twitter_enabled);
    setIsTelegramEnabled(nextSettings.is_telegram_enabled);
    setIsInstagramEnabled(Boolean(nextSettings.is_instagram_enabled));
    setIsFacebookEnabled(Boolean(nextSettings.is_facebook_enabled));
    setIsRedditEnabled(Boolean(nextSettings.is_reddit_enabled));
    setTwitterReason(nextSettings.twitter_disabled_reason || "");
    setTelegramReason(nextSettings.telegram_disabled_reason || "");
    setInstagramReason(nextSettings.instagram_disabled_reason || "");
    setFacebookReason(nextSettings.facebook_disabled_reason || "");
    setRedditReason(nextSettings.reddit_disabled_reason || "");
    setRedditSubreddit(nextSettings.reddit_target_subreddit || "MadeByAiGames");
    setTwitterPriorityMode(nextSettings.twitter_priority_mode || "official_only");
    setTwitterMinReliability(
      Number.isFinite(nextSettings.twitter_min_reliability)
        ? nextSettings.twitter_min_reliability
        : 4
    );
    setTwitterAllowRumors(Boolean(nextSettings.twitter_allow_rumors));
    setTwitterAllowedCategories(
      Array.isArray(nextSettings.twitter_allowed_categories)
        ? nextSettings.twitter_allowed_categories
        : []
    );
    setTwitterDailyLimit(
      Number.isFinite(nextSettings.twitter_daily_limit) ? nextSettings.twitter_daily_limit : 5
    );
    setTwitterAutoPauseEnabled(nextSettings.twitter_auto_pause_enabled !== false);
    setTwitterIncludeUrl(Boolean(nextSettings.twitter_include_url));
  };

  const toggleTwitterCategory = (slug: string) => {
    setTwitterAllowedCategories((prev) =>
      prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug]
    );
  };

  // Prévia ilustrativa do formato do tweet (com vs. sem URL)
  const sampleTweetPreview = twitterIncludeUrl
    ? [
        "🎮 PlayStation anuncia novo State of Play com grandes novidades para 2026",
        "▪️ Transmissão focada em jogos exclusivos do PS5.\n▪️ Estreias mundiais confirmadas para quinta-feira às 18h BRT.",
        "👉 https://madebyai.work/noticias/state-of-play-2026",
        "#PlayStation #PS5 #Games #Gaming",
      ].join("\n\n")
    : [
        "🎮 PlayStation anuncia novo State of Play com grandes novidades para 2026",
        "▪️ Transmissão focada em jogos exclusivos do PS5.\n▪️ Estreias mundiais confirmadas para quinta-feira às 18h BRT.",
        "🔗 Leia a matéria completa no link da bio!",
        "#PlayStation #PS5 #Games #Gaming",
      ].join("\n\n");

  const sampleTweetLength = twitterIncludeUrl
    ? sampleTweetPreview.replace(
        "https://madebyai.work/noticias/state-of-play-2026",
        "x".repeat(23)
      ).length
    : sampleTweetPreview.length;

  const estimatedCostPerTweet = twitterIncludeUrl ? 0.2 : 0.015;
  const estimatedMonthlyMaxCost =
    twitterDailyLimit > 0 ? twitterDailyLimit * 30 * estimatedCostPerTweet : null;

  // Salvar configurações
  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/social", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_twitter_enabled: isTwitterEnabled,
          is_telegram_enabled: isTelegramEnabled,
          is_instagram_enabled: isInstagramEnabled,
          is_facebook_enabled: isFacebookEnabled,
          is_reddit_enabled: isRedditEnabled,
          twitter_disabled_reason: twitterReason,
          telegram_disabled_reason: telegramReason,
          instagram_disabled_reason: instagramReason,
          facebook_disabled_reason: facebookReason,
          reddit_disabled_reason: redditReason,
          reddit_target_subreddit: redditSubreddit,
          twitter_priority_mode: twitterPriorityMode,
          twitter_min_reliability: twitterMinReliability,
          twitter_allow_rumors: twitterAllowRumors,
          twitter_allowed_categories: twitterAllowedCategories,
          twitter_daily_limit: twitterDailyLimit,
          twitter_auto_pause_enabled: twitterAutoPauseEnabled,
          twitter_include_url: twitterIncludeUrl,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setSettings(data.settings);
        syncTwitterPolicyStates(data.settings);
        setKpis((prev) => ({
          ...prev,
          isTwitterEnabled: data.settings.is_twitter_enabled,
          isTelegramEnabled: data.settings.is_telegram_enabled,
          isInstagramEnabled: Boolean(data.settings.is_instagram_enabled),
          isFacebookEnabled: Boolean(data.settings.is_facebook_enabled),
          isRedditEnabled: Boolean(data.settings.is_reddit_enabled),
          twitterDisabledReason: data.settings.twitter_disabled_reason,
          telegramDisabledReason: data.settings.telegram_disabled_reason,
          instagramDisabledReason: data.settings.instagram_disabled_reason,
          facebookDisabledReason: data.settings.facebook_disabled_reason,
          redditDisabledReason: data.settings.reddit_disabled_reason,
          redditTargetSubreddit: data.settings.reddit_target_subreddit || prev.redditTargetSubreddit,
          twitterPriorityMode: data.settings.twitter_priority_mode,
          twitterDailyLimit: data.settings.twitter_daily_limit,
          twitterIncludeUrl: Boolean(data.settings.twitter_include_url),
          twitterAutoPauseEnabled: data.settings.twitter_auto_pause_enabled !== false,
        }));
        setFeedback({
          type: "success",
          text: "Configurações de redes sociais salvas com sucesso!",
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao salvar alterações.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de rede ao conectar com o servidor.",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  // Disparo de teste para o X
  const handleTestTwitter = async () => {
    setTestingTwitter(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_twitter",
          include_url: twitterIncludeUrl,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: `🎉 Tweet de teste publicado com sucesso! (ID: ${data.tweetId || "OK"} • ${
            data.includeUrl ? "Com URL" : "Sem URL"
          })`,
        });
      } else {
        if (data.autoPaused) {
          setIsTwitterEnabled(false);
        }
        setFeedback({
          type: "error",
          text: data.error || "Falha ao enviar tweet de teste.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de conexão ao testar disparo no X.",
      });
    } finally {
      setTestingTwitter(false);
      refreshData();
    }
  };

  // Disparo de teste para o Telegram
  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_telegram" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: `✈️ Mensagem de teste enviada com sucesso para o Telegram! (Message ID: ${data.messageId || "OK"})`,
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Falha ao enviar mensagem de teste ao Telegram.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de conexão ao testar disparo no Telegram.",
      });
    } finally {
      setTestingTelegram(false);
      refreshData();
    }
  };

  // Disparo de teste para a Página do Facebook
  const handleTestFacebook = async () => {
    setTestingFacebook(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_facebook" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: `📘 Post de teste publicado com sucesso na Página do Facebook! (ID: ${data.postId || "OK"})`,
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Falha ao enviar post de teste ao Facebook.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de conexão ao testar disparo no Facebook.",
      });
    } finally {
      setTestingFacebook(false);
      refreshData();
    }
  };

  // Disparo de teste para o Instagram Business (Card Editorial 4:5)
  const handleTestInstagram = async () => {
    setTestingInstagram(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_instagram" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: `📸 Card Editorial 4:5 publicado com sucesso no Instagram! (ID: ${data.postId || "OK"})`,
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Falha ao testar publicação no Instagram.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de conexão ao testar disparo no Instagram.",
      });
    } finally {
      setTestingInstagram(false);
      refreshData();
    }
  };

  // Disparo de teste para o Reddit
  const handleTestReddit = async () => {
    setTestingReddit(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_reddit" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: `👽 Post de teste publicado com sucesso no Reddit! (ID: ${data.postId || "OK"})`,
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Falha ao testar publicação no Reddit.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de conexão ao testar disparo no Reddit.",
      });
    } finally {
      setTestingReddit(false);
      refreshData();
    }
  };

  // Atualizar dados da tela
  const refreshData = async () => {
    try {
      const res = await fetch("/api/admin/social");
      const data = await res.json();
      if (res.ok && data.settings) {
        setSettings(data.settings);
        setKpis(data.kpis);
        syncTwitterPolicyStates(data.settings);
      }
    } catch {
      // silêncio
    }
  };

  return (
    <div className="w-full text-zinc-900 dark:text-zinc-100 font-sans pb-16">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Barra de Navegação Administrativa Unificada */}
        <AdminNav />

        {/* ==================================================================== */}
        {/* 1. CABEÇALHO DO PAINEL                                                */}
        {/* ==================================================================== */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800/80 pb-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-sky-500/10 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 border border-sky-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Área Restrita do Administrador
              </span>
              <span className="text-xs text-zinc-500 font-mono">Fase 2 • Distribuição</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white mt-1.5">
              Painel de Redes Sociais
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              Gerencie o status de ativação, telemetria e testes de postagens automáticas no X (Twitter), Telegram, Facebook, Instagram e Reddit.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={refreshData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 text-zinc-700 dark:text-zinc-300 transition-colors shadow-sm dark:shadow-none cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>
        </header>

        {/* Diagnóstico de Infraestrutura Supabase (service_role / RLS) */}
        {(kpis.serverConfigError || kpis.isServiceRoleConfigured === false) && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-500/10 border border-red-500/40 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                Falha de Conexão Administrativa com o Supabase (social_settings)
              </p>
              <p className="text-xs opacity-90">
                {kpis.serverConfigError ||
                  "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor (RLS exige service_role)."}
              </p>
              <p className="text-[11px] opacity-80">
                Verifique <code className="font-mono font-bold">SUPABASE_SERVICE_ROLE_KEY</code> no ambiente{" "}
                <strong>Production</strong> da Vercel e faça um <strong>Redeploy</strong>.
              </p>
            </div>
          </div>
        )}

        {/* Banner de Feedback */}
        {feedback && (
          <div
            className={`p-4 rounded-2xl border text-sm flex items-start justify-between gap-3 animate-fadeIn ${
              feedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : feedback.type === "info"
                ? "bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300"
                : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              onClick={() => setFeedback(null)}
              className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* ==================================================================== */}
        {/* 2. CARDS INFORMATIVOS (X PAY-PER-USE & META BUSINESS PORTFOLIO) */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-gradient-to-r from-sky-50 via-blue-50/50 to-white dark:from-sky-950/40 dark:via-blue-950/20 dark:to-zinc-900 border border-sky-500/30 shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-sky-500/15 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 mt-0.5 sm:mt-0">
                  <Info className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>
                      Status do X (Twitter):{" "}
                      {isTwitterEnabled
                        ? "Envio Automático Ativo"
                        : settings.twitter_disabled_reason?.startsWith("Auto-pausado")
                        ? "Auto-pausado por Erro de API/Créditos"
                        : "Chave Mestre Desabilitada"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                        isTwitterEnabled
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                          : settings.twitter_disabled_reason?.startsWith("Auto-pausado")
                          ? "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40"
                          : "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                      }`}
                    >
                      {isTwitterEnabled
                        ? `${twitterIncludeUrl ? "Com URL (~$0,20)" : "Sem URL (~$0,015)"}`
                        : settings.twitter_disabled_reason?.startsWith("Auto-pausado")
                        ? "Auto-pausa Acionada"
                        : "Aguardando Créditos / Ativação"}
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    A API do X opera no modelo pré-pago (<em>pay-per-use</em>): posts sem link custam ~US$ 0,015 e posts com URL ~US$ 0,20.
                    Configure abaixo o filtro de prioridade, o teto diário e a auto-pausa antes de ativar em{" "}
                    <a
                      href="https://developer.x.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-600 dark:text-sky-400 hover:underline font-semibold"
                    >
                      developer.x.com ↗
                    </a>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-gradient-to-r from-indigo-50 via-pink-50/40 to-white dark:from-indigo-950/40 dark:via-pink-950/20 dark:to-zinc-900 border border-indigo-500/30 shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 shrink-0 mt-0.5 sm:mt-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>Meta Business Portfolio (Facebook & Instagram)</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40">
                      Live Mode + System User
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    No Facebook, posts feitos com App em <em>Development Mode</em> ficam ocultos ao público. Vincule sua Página e Instagram em{" "}
                    <a
                      href="https://business.facebook.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
                    >
                      business.facebook.com ↗
                    </a>
                    , gere um <strong>System User Token</strong> permanente e ative o <strong>Live Mode</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* 3. CARDS DE KPIS E STATUS DAS REDES */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {/* Card 1: X (Twitter) Status */}
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 shadow-sm dark:shadow-none space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                X / Twitter
              </span>
              <Twitter className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isTwitterEnabled ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-zinc-400 dark:bg-zinc-600"
                }`}
              />
              <span className="text-lg font-black text-zinc-900 dark:text-white">
                {isTwitterEnabled ? "Habilitado" : "Pausado"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              {kpis.isTwitterConfigured
                ? "@MadeByAiGames • OAuth 1.0a OK"
                : kpis.twitterPlaceholderFields?.length > 0
                ? `Placeholder: ${kpis.twitterPlaceholderFields.join(", ")}`
                : "Chaves ausentes no ambiente"}
            </p>
            <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
              Cota hoje: {kpis.twitterDailyCountToday} /{" "}
              {twitterDailyLimit > 0 ? `${twitterDailyLimit} tweets` : "Ilimitado"}
            </p>
          </div>

          {/* Card 2: Telegram Status */}
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 shadow-sm dark:shadow-none space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Telegram
              </span>
              <Send className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isTelegramEnabled ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-zinc-400 dark:bg-zinc-600"
                }`}
              />
              <span className="text-lg font-black text-zinc-900 dark:text-white">
                {isTelegramEnabled ? "Habilitado" : "Pausado"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 truncate" title={kpis.telegramChatId || undefined}>
              {kpis.isTelegramConfigured ? `Conectado (${kpis.telegramChatId})` : "Token ou Chat ID ausente"}
            </p>
          </div>

          {/* Card 3: Facebook Page Status */}
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 shadow-sm dark:shadow-none space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Facebook Page
              </span>
              <Globe className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isFacebookEnabled ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-zinc-400 dark:bg-zinc-600"
                }`}
              />
              <span className="text-lg font-black text-zinc-900 dark:text-white">
                {isFacebookEnabled ? "Habilitado" : "Pausado"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              {kpis.isFacebookConfigured ? "Graph API v25.0 pronta" : "Aguardando PAGE_ID e TOKEN"}
            </p>
          </div>

          {/* Card 4: Instagram Status */}
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 shadow-sm dark:shadow-none space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Instagram
              </span>
              <Camera className="w-4 h-4 text-pink-600 dark:text-pink-400" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isInstagramEnabled ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-zinc-400 dark:bg-zinc-600"
                }`}
              />
              <span className="text-lg font-black text-zinc-900 dark:text-white">
                {isInstagramEnabled ? "Habilitado" : "Pausado"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              {kpis.isInstagramConfigured ? "Card Editorial 4:5 + v25.0" : "Aguardando credenciais Meta"}
            </p>
          </div>

          {/* Card 5: Reddit Status */}
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 shadow-sm dark:shadow-none space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Reddit
              </span>
              <MessageSquare className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isRedditEnabled ? "bg-emerald-500 shadow-lg shadow-emerald-500/50" : "bg-zinc-400 dark:bg-zinc-600"
                }`}
              />
              <span className="text-lg font-black text-zinc-900 dark:text-white">
                {isRedditEnabled ? "Habilitado" : "Pausado"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 truncate">
              r/{redditSubreddit || "MadeByAiGames"} • {kpis.isRedditConfigured ? "OAuth2 pronto" : "Sem credenciais"}
            </p>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* 4. CHAVES MESTRAS DE CONTROLE & JUSTIFICATIVAS */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Card de Controle: X (Twitter) */}
          <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 flex items-center justify-center">
                  <Twitter className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    Controle do X (Twitter)
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Chave mestre de publicações no feed oficial do X
                  </p>
                </div>
              </div>

              {/* Botão de Teste */}
              <button
                type="button"
                onClick={handleTestTwitter}
                disabled={testingTwitter}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {testingTwitter ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Postando...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Testar Tweet</span>
                  </>
                )}
              </button>
            </div>

            {/* Switch de Ativação do X */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800/80">
              <div className="space-y-0.5">
                <label className="text-sm font-bold text-zinc-900 dark:text-white cursor-pointer" htmlFor="toggle-twitter">
                  Envios Automáticos para o X
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {isTwitterEnabled
                    ? "Posts liberados para cada nova notícia publicada."
                    : "Envios pausados pelo administrador (economiza requisições)."}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  id="toggle-twitter"
                  type="checkbox"
                  checked={isTwitterEnabled}
                  onChange={(e) => setIsTwitterEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500"></div>
              </label>
            </div>

            {/* Justificativa de Pausa do X */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Justificativa / Motivo da Pausa (X/Twitter)
              </label>
              <input
                type="text"
                value={twitterReason}
                onChange={(e) => setTwitterReason(e.target.value)}
                placeholder="Ex: Aguardando recarga de créditos no X Developer Portal..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-sky-500 transition-colors"
              />
              <p className="text-[11px] text-zinc-500">
                Esta mensagem é registrada nos logs e na telemetria caso o envio seja pulado.
              </p>
            </div>

            {/* Telemetria de Último Disparo do X */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800/60 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Último disparo:</span>
                <span className="text-zinc-700 dark:text-zinc-300">{formatDate(settings.last_twitter_dispatched_at)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Status do envio:</span>
                <span
                  className={`font-black uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
                    settings.last_twitter_dispatch_status === "success"
                      ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40"
                      : settings.last_twitter_dispatch_status === "skipped"
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700"
                      : settings.last_twitter_dispatch_status === "failed"
                      ? "bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 dark:border-red-500/40"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                  }`}
                >
                  {settings.last_twitter_dispatch_status || "idle"}
                </span>
              </div>
              {settings.last_twitter_dispatch_log && (
                <div className="pt-1">
                  <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-900/90 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 break-all">
                    {settings.last_twitter_dispatch_log}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Card de Controle: Telegram */}
          <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center">
                  <Send className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    Controle do Telegram
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Chave mestre de publicações no canal oficial do Telegram
                  </p>
                </div>
              </div>

              {/* Botão de Teste Telegram */}
              <button
                type="button"
                onClick={handleTestTelegram}
                disabled={testingTelegram}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 hover:bg-blue-500/25 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {testingTelegram ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Enviando...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Testar Mensagem</span>
                  </>
                )}
              </button>
            </div>

            {/* Switch de Ativação do Telegram */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800/80">
              <div className="space-y-0.5">
                <label className="text-sm font-bold text-zinc-900 dark:text-white cursor-pointer" htmlFor="toggle-telegram">
                  Envios Automáticos para o Telegram
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {isTelegramEnabled
                    ? "Posts liberados para cada nova notícia publicada."
                    : "Envios para o canal do Telegram pausados pelo administrador."}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  id="toggle-telegram"
                  type="checkbox"
                  checked={isTelegramEnabled}
                  onChange={(e) => setIsTelegramEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500"></div>
              </label>
            </div>

            {/* Justificativa de Pausa do Telegram */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Justificativa / Motivo da Pausa (Telegram)
              </label>
              <input
                type="text"
                value={telegramReason}
                onChange={(e) => setTelegramReason(e.target.value)}
                placeholder="Ex: Manutenção no canal oficial..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
              <p className="text-[11px] text-zinc-500">
                Opcional. Registrado nos logs caso as mensagens do canal sejam pausadas.
              </p>
            </div>

            {/* Telemetria de Último Disparo do Telegram */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800/60 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Último disparo:</span>
                <span className="text-zinc-700 dark:text-zinc-300">{formatDate(settings.last_telegram_dispatched_at)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Status do envio:</span>
                <span
                  className={`font-black uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
                    settings.last_telegram_dispatch_status === "success"
                      ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40"
                      : settings.last_telegram_dispatch_status === "skipped"
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700"
                      : settings.last_telegram_dispatch_status === "failed"
                      ? "bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 dark:border-red-500/40"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                  }`}
                >
                  {settings.last_telegram_dispatch_status || "idle"}
                </span>
              </div>
              {settings.last_telegram_dispatch_log && (
                <div className="pt-1">
                  <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-900/90 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 break-all">
                    {settings.last_telegram_dispatch_log}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Card de Controle: Instagram Business */}
          <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 pb-4 gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20 flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    Controle do Instagram
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Card Editorial 4:5 (1080x1350 JPEG) via Graph API v25.0
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTestInstagram}
                disabled={testingInstagram}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-500/30 hover:bg-pink-500/25 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {testingInstagram ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Postando...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Testar Instagram</span>
                  </>
                )}
              </button>
            </div>

            {/* Switch de Ativação do Instagram */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800/80">
              <div className="space-y-0.5">
                <label className="text-sm font-bold text-zinc-900 dark:text-white cursor-pointer" htmlFor="toggle-instagram">
                  Envios Automáticos para o Instagram
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {isInstagramEnabled
                    ? "Publicação com Card Editorial 4:5 ativa para todas as matérias."
                    : "Publicação no Instagram pausada pelo administrador."}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  id="toggle-instagram"
                  type="checkbox"
                  checked={isInstagramEnabled}
                  onChange={(e) => setIsInstagramEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-pink-500"></div>
              </label>
            </div>

            {/* Justificativa de Pausa do Instagram */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Justificativa / Motivo da Pausa (Instagram)
              </label>
              <input
                type="text"
                value={instagramReason}
                onChange={(e) => setInstagramReason(e.target.value)}
                placeholder="Ex: Aguardando validação da conta Business..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-pink-500 transition-colors"
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span>
                  {kpis.isInstagramConfigured
                    ? `Conta: ${kpis.instagramAccountIdMasked || "—"} • Token: ${kpis.instagramTokenMasked || "—"}`
                    : "Defina INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_BUSINESS_ACCOUNT_ID."}
                </span>
                <a
                  href="/api/social/instagram-card/__test__"
                  target="_blank"
                  rel="noreferrer"
                  className="text-pink-600 dark:text-pink-400 hover:underline font-semibold shrink-0"
                >
                  Preview Card 4:5 ↗
                </a>
              </div>
            </div>

            {/* Telemetria de Último Disparo do Instagram */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800/60 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Último disparo:</span>
                <span className="text-zinc-700 dark:text-zinc-300">{formatDate(settings.last_instagram_dispatched_at)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Status do envio:</span>
                <span
                  className={`font-black uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
                    settings.last_instagram_dispatch_status === "success"
                      ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40"
                      : settings.last_instagram_dispatch_status === "skipped"
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700"
                      : settings.last_instagram_dispatch_status === "failed"
                      ? "bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 dark:border-red-500/40"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                  }`}
                >
                  {settings.last_instagram_dispatch_status || "idle"}
                </span>
              </div>
              {settings.last_instagram_dispatch_log && (
                <div className="pt-1">
                  <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-900/90 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 break-all">
                    {settings.last_instagram_dispatch_log}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Card de Controle: Facebook (Página Oficial) */}
          <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 pb-4 gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-700 dark:text-blue-400 border border-blue-600/20 flex items-center justify-center">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    Controle do Facebook (Página)
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Link Card Open Graph via Meta Graph API v25.0
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTestFacebook}
                disabled={testingFacebook}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-600/30 hover:bg-blue-600/25 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {testingFacebook ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Postando...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Testar Facebook</span>
                  </>
                )}
              </button>
            </div>

            {/* Switch de Ativação do Facebook */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800/80">
              <div className="space-y-0.5">
                <label className="text-sm font-bold text-zinc-900 dark:text-white cursor-pointer" htmlFor="toggle-facebook">
                  Envios Automáticos para o Facebook
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {isFacebookEnabled
                    ? "Link Cards liberados na Página facebook.com/madebyaigames."
                    : "Envios para o Facebook pausados pelo administrador."}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  id="toggle-facebook"
                  type="checkbox"
                  checked={isFacebookEnabled}
                  onChange={(e) => setIsFacebookEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {/* Justificativa de Pausa do Facebook */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Justificativa / Motivo da Pausa (Facebook)
              </label>
              <input
                type="text"
                value={facebookReason}
                onChange={(e) => setFacebookReason(e.target.value)}
                placeholder="Ex: Aguardando configuração de System User Token e Live Mode..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-blue-600 transition-colors"
              />
              <p className="text-[11px] text-zinc-500">
                {kpis.isFacebookConfigured
                  ? `Page ID: ${kpis.facebookPageIdMasked || "—"} • Token: ${kpis.facebookTokenMasked || "—"}`
                  : "Defina FACEBOOK_PAGE_ID e FACEBOOK_PAGE_ACCESS_TOKEN."}
              </p>
            </div>

            {/* Telemetria de Último Disparo do Facebook */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800/60 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Último disparo:</span>
                <span className="text-zinc-700 dark:text-zinc-300">{formatDate(settings.last_facebook_dispatched_at)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Status do envio:</span>
                <span
                  className={`font-black uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
                    settings.last_facebook_dispatch_status === "success"
                      ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40"
                      : settings.last_facebook_dispatch_status === "skipped"
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700"
                      : settings.last_facebook_dispatch_status === "failed"
                      ? "bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 dark:border-red-500/40"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                  }`}
                >
                  {settings.last_facebook_dispatch_status || "idle"}
                </span>
              </div>
              {settings.last_facebook_dispatch_log && (
                <div className="pt-1">
                  <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-900/90 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 break-all">
                    {settings.last_facebook_dispatch_log}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Card de Controle: Reddit (Preparado / Pausado por padrão) */}
          <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 pb-4 gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-orange-600/10 text-orange-600 dark:text-orange-400 border border-orange-600/20 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    Controle do Reddit
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    OAuth2 preparado (use apenas subreddit oficial próprio)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTestReddit}
                disabled={testingReddit}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-orange-600/15 text-orange-700 dark:text-orange-300 border border-orange-600/30 hover:bg-orange-600/25 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {testingReddit ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Postando...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Testar Reddit</span>
                  </>
                )}
              </button>
            </div>

            {/* Switch de Ativação do Reddit */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800/80">
              <div className="space-y-0.5">
                <label className="text-sm font-bold text-zinc-900 dark:text-white cursor-pointer" htmlFor="toggle-reddit">
                  Envios Automáticos para o Reddit
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {isRedditEnabled
                    ? `Publicação ativa em r/${redditSubreddit || "MadeByAiGames"}.`
                    : "Pausado por padrão até aprovação na Responsible Builder Policy."}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  id="toggle-reddit"
                  type="checkbox"
                  checked={isRedditEnabled}
                  onChange={(e) => setIsRedditEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
              </label>
            </div>

            {/* Subreddit Oficial & Justificativa */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Subreddit Oficial de Destino (sem r/)
                </label>
                <input
                  type="text"
                  value={redditSubreddit}
                  onChange={(e) => setRedditSubreddit(e.target.value)}
                  placeholder="MadeByAiGames"
                  className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2 text-xs font-mono text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-orange-500 transition-colors"
                />
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  ⚠️ Nunca aponte para subreddits de terceiros (risco de bloqueio anti-spam do domínio).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Justificativa / Motivo da Pausa (Reddit)
                </label>
                <input
                  type="text"
                  value={redditReason}
                  onChange={(e) => setRedditReason(e.target.value)}
                  placeholder="Ex: Aguardando aprovação na Responsible Builder Policy..."
                  className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-orange-500 transition-colors"
                />
                <p className="text-[11px] text-zinc-500">
                  {kpis.isRedditConfigured
                    ? `Client ID: ${kpis.redditClientIdMasked || "—"} • Refresh: ${kpis.redditRefreshTokenMasked || "—"}`
                    : "Defina REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET e REDDIT_REFRESH_TOKEN."}
                </p>
              </div>
            </div>

            {/* Telemetria de Último Disparo do Reddit */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800/60 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Último disparo:</span>
                <span className="text-zinc-700 dark:text-zinc-300">{formatDate(settings.last_reddit_dispatched_at)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-600 dark:text-zinc-400">Status do envio:</span>
                <span
                  className={`font-black uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full ${
                    settings.last_reddit_dispatch_status === "success"
                      ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40"
                      : settings.last_reddit_dispatch_status === "skipped"
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700"
                      : settings.last_reddit_dispatch_status === "failed"
                      ? "bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 dark:border-red-500/40"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                  }`}
                >
                  {settings.last_reddit_dispatch_status || "idle"}
                </span>
              </div>
              {settings.last_reddit_dispatch_log && (
                <div className="pt-1">
                  <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-900/90 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 break-all">
                    {settings.last_reddit_dispatch_log}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* 5. POLÍTICA DE PRIORIDADE, AUTO-PAUSA E FORMATO DE URL DO X */}
        {/* ==================================================================== */}
        <section className="p-6 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800/80 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 flex items-center justify-center">
                <Filter className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                  Filtro de Prioridade, Auto-pausa &amp; Formato no X (@MadeByAiGames)
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Controle exatamente quais notícias são enviadas ao X, o teto diário de gastos e se o tweet inclui a URL do portal.
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold">
              <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                Teto estimado:{" "}
                {estimatedMonthlyMaxCost !== null
                  ? `~US$ ${estimatedMonthlyMaxCost.toFixed(2)}/mês`
                  : "Ilimitado (sem teto diário)"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Coluna Esquerda: Filtro de Prioridade + Categorias + Limite + Auto-pausa */}
            <div className="space-y-5">
              {/* Modo de Prioridade */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                  1. Filtro de Prioridade Editorial
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        value: "high_impact",
                        title: "Alto Impacto",
                        desc: "Apenas breaking news e anúncios maiores (nota >= 4, sem rumores).",
                      },
                      {
                        value: "official_only",
                        title: "Apenas Oficiais",
                        desc: "Bloqueia rumores e exige confiabilidade mínima.",
                      },
                      {
                        value: "all",
                        title: "Todas as Notícias",
                        desc: "Respeita nota mínima e opção de rumores abaixo.",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = twitterPriorityMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTwitterPriorityMode(opt.value)}
                        className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                          active
                            ? "bg-sky-500/10 border-sky-500 text-zinc-900 dark:text-white shadow-sm"
                            : "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600"
                        }`}
                      >
                        <div className="text-xs font-bold flex items-center justify-between gap-1">
                          <span>{opt.title}</span>
                          {active && <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
                        </div>
                        <p className="text-[11px] opacity-80 mt-1 leading-snug">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Confiabilidade Mínima & Limite Diário */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="twitter-min-reliability"
                    className="block text-xs font-bold text-zinc-700 dark:text-zinc-300"
                  >
                    Confiabilidade Mínima (1 a 5)
                  </label>
                  <select
                    id="twitter-min-reliability"
                    value={twitterMinReliability}
                    onChange={(e) => setTwitterMinReliability(Number(e.target.value))}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-sky-500"
                  >
                    <option value={5}>5/5 — Apenas fontes oficiais máximas</option>
                    <option value={4}>4/5 — Fontes oficiais e veículos top (Recomendado)</option>
                    <option value={3}>3/5 — Inclui registros e patentes</option>
                    <option value={2}>2/5 — Inclui leakers/datamines</option>
                    <option value={1}>1/5 — Qualquer confiabilidade</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="twitter-daily-limit"
                    className="block text-xs font-bold text-zinc-700 dark:text-zinc-300"
                  >
                    Limite Diário de Tweets (0 = ilimitado)
                  </label>
                  <input
                    id="twitter-daily-limit"
                    type="number"
                    min={0}
                    max={200}
                    value={twitterDailyLimit}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(200, Math.floor(Number(e.target.value) || 0)));
                      setTwitterDailyLimit(val);
                    }}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                  <p className="text-[11px] text-zinc-500">
                    Enviados hoje: <strong>{kpis.twitterDailyCountToday}</strong>{" "}
                    {twitterDailyLimit > 0 ? `/ ${twitterDailyLimit}` : "(sem teto diário)"}
                  </p>
                </div>
              </div>

              {/* Rumores & Auto-pausa */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`flex items-center justify-between p-3.5 rounded-2xl border ${
                    twitterPriorityMode === "all"
                      ? "bg-zinc-50 dark:bg-zinc-950 border-zinc-200/80 dark:border-zinc-800/80"
                      : "bg-zinc-100/60 dark:bg-zinc-950/40 border-zinc-200/50 dark:border-zinc-800/40 opacity-65"
                  }`}
                >
                  <div className="space-y-0.5 pr-2">
                    <label
                      htmlFor="toggle-twitter-rumors"
                      className="text-xs font-bold text-zinc-900 dark:text-white cursor-pointer"
                    >
                      Permitir Rumores
                    </label>
                    <p className="text-[11px] text-zinc-500 leading-tight">
                      {twitterPriorityMode === "all"
                        ? "Publica vazamentos com selo [RUMOR]."
                        : "Bloqueado pelo modo atual."}
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      id="toggle-twitter-rumors"
                      type="checkbox"
                      disabled={twitterPriorityMode !== "all"}
                      checked={twitterPriorityMode === "all" ? twitterAllowRumors : false}
                      onChange={(e) => setTwitterAllowRumors(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500 peer-disabled:cursor-not-allowed"></div>
                  </label>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800/80">
                  <div className="space-y-0.5 pr-2">
                    <label
                      htmlFor="toggle-twitter-autopause"
                      className="text-xs font-bold text-zinc-900 dark:text-white cursor-pointer flex items-center gap-1"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                      <span>Auto-pausa (402/401/403)</span>
                    </label>
                    <p className="text-[11px] text-zinc-500 leading-tight">
                      Desliga o X ao esgotar créditos ou falhar auth.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      id="toggle-twitter-autopause"
                      type="checkbox"
                      checked={twitterAutoPauseEnabled}
                      onChange={(e) => setTwitterAutoPauseEnabled(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>
              </div>

              {/* Categorias Permitidas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                    2. Categorias Permitidas no X
                  </label>
                  {twitterAllowedCategories.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTwitterAllowedCategories([])}
                      className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Todas (limpar filtro)
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {TWITTER_CATEGORY_OPTIONS.map((cat) => {
                    const selected = twitterAllowedCategories.includes(cat.slug);
                    return (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => toggleTwitterCategory(cat.slug)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          selected
                            ? "bg-sky-500 text-white border-sky-500 shadow-sm"
                            : "bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-800 hover:border-sky-500/50"
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-zinc-500">
                  {twitterAllowedCategories.length === 0
                    ? "Nenhuma categoria marcada: todas as categorias são elegíveis para o X."
                    : `Somente matérias de: ${twitterAllowedCategories.join(", ")}.`}
                </p>
              </div>
            </div>

            {/* Coluna Direita: Escolha Com URL / Sem URL + Prévia ao vivo */}
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                  3. Formato de Postagem (Com ou Sem URL)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setTwitterIncludeUrl(false)}
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                      !twitterIncludeUrl
                        ? "bg-emerald-500/10 border-emerald-500 text-zinc-900 dark:text-white shadow-sm"
                        : "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Link2Off className="w-4 h-4 text-emerald-500" />
                        Sem URL (Econômico)
                      </span>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        ~US$ 0,015/post
                      </span>
                    </div>
                    <p className="text-[11px] opacity-85 mt-1.5 leading-snug">
                      Omite links e domínios no texto (evita tarifa de link do X) e usa CTA para o link da bio.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTwitterIncludeUrl(true)}
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                      twitterIncludeUrl
                        ? "bg-sky-500/10 border-sky-500 text-zinc-900 dark:text-white shadow-sm"
                        : "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Link2 className="w-4 h-4 text-sky-500" />
                        Com URL (Tráfego Direto)
                      </span>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        ~US$ 0,20/post
                      </span>
                    </div>
                    <p className="text-[11px] opacity-85 mt-1.5 leading-snug">
                      Inclui o link canônico da notícia no tweet, exibindo o Twitter Card com capa do portal.
                    </p>
                  </button>
                </div>
              </div>

              {/* Prévia ao vivo do Tweet */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">
                    Prévia do Tweet ({twitterIncludeUrl ? "Com URL" : "Sem URL"})
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      sampleTweetLength <= 280 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                    }`}
                  >
                    {sampleTweetLength}/280 chars
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900/90 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 leading-relaxed">
                  {sampleTweetPreview}
                </pre>
                <p className="text-[11px] text-zinc-500">
                  Custo unitário estimado: <strong>US$ {estimatedCostPerTweet.toFixed(3)}</strong> por tweet publicado.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ==================================================================== */}
        {/* 6. BOTÃO PRINCIPAL DE SALVAR ALTERAÇÕES */}
        {/* ==================================================================== */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={refreshData}
            className="px-4 py-3 rounded-2xl text-xs font-bold bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-400 dark:hover:border-zinc-700 transition-all flex items-center gap-2 cursor-pointer shadow-sm dark:shadow-none"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Atualizar Dados</span>
          </button>

          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="px-6 py-3 rounded-2xl text-sm font-black bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white shadow-lg shadow-sky-500/25 hover:brightness-110 active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Sliders className="w-4 h-4" />
            <span>{savingSettings ? "Salvando..." : "Salvar Configurações de Redes"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
