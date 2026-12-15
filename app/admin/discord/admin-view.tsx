"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MessageSquare,
  Gift,
  Flame,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Send,
  RefreshCw,
  Search,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Sliders,
  BellOff,
  Activity,
  Calendar,
  Link2,
  Trash2,
} from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { DiscordSettings, FreeGameHistory } from "@/types/database";
import type {
  DiscordAdminKPIs,
  DiscordInviteSource,
  DiscordWebhookSource,
} from "@/lib/data/discord-admin";

interface AdminDiscordViewProps {
  initialSettings: DiscordSettings;
  initialKpis: DiscordAdminKPIs;
  initialHistory: {
    items: FreeGameHistory[];
    total: number;
    page: number;
    totalPages: number;
  };
}

export function AdminDiscordView({
  initialSettings,
  initialKpis,
  initialHistory,
}: AdminDiscordViewProps) {
  const router = useRouter();

  // Estados de configurações
  const [settings, setSettings] = useState<DiscordSettings>(initialSettings);
  const [kpis, setKpis] = useState<DiscordAdminKPIs>(initialKpis);
  const [history, setHistory] = useState(initialHistory);

  // Estados locais para inputs editáveis
  const [isDealsEnabled, setIsDealsEnabled] = useState(initialSettings.is_deals_enabled);
  const [isNewsEnabled, setIsNewsEnabled] = useState(initialSettings.is_news_enabled);
  const [dealsReason, setDealsReason] = useState(initialSettings.deals_disabled_reason || "");
  const [newsReason, setNewsReason] = useState(initialSettings.news_disabled_reason || "");
  const [dealsWebhookInput, setDealsWebhookInput] = useState("");
  const [newsWebhookInput, setNewsWebhookInput] = useState("");
  const [inviteUrlInput, setInviteUrlInput] = useState(initialSettings.invite_url || "");

  // Estados de carregamento e feedback
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingInviteUrl, setSavingInviteUrl] = useState(false);
  const [verifyingInvite, setVerifyingInvite] = useState(false);
  const [inviteCheckResult, setInviteCheckResult] = useState<{
    valid: boolean;
    isPermanent?: boolean;
    expiresAt?: string | null;
    guildName?: string | null;
    channelName?: string | null;
    memberCount?: number | null;
    normalizedUrl?: string;
    message: string;
  } | null>(null);
  const [savingDealsWebhook, setSavingDealsWebhook] = useState(false);
  const [savingNewsWebhook, setSavingNewsWebhook] = useState(false);
  const [testingDeals, setTestingDeals] = useState(false);
  const [testingNews, setTestingNews] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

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

  const getStatusBadgeClasses = (status?: string | null) => {
    switch ((status || "idle").toLowerCase()) {
      case "success":
        return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30";
      case "failed":
        return "bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30";
      case "skipped":
        return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30";
      default:
        return "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700";
    }
  };

  const getWebhookSourceBadge = (source?: DiscordWebhookSource) => {
    switch (source) {
      case "database":
        return {
          label: "Override no Banco (Supabase)",
          classes: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30",
        };
      case "env":
        return {
          label: "Variável de Ambiente (.env)",
          classes: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30",
        };
      default:
        return {
          label: "Não configurado",
          classes: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30",
        };
    }
  };

  const getInviteSourceBadge = (source?: DiscordInviteSource) => {
    switch (source) {
      case "database":
        return {
          label: "Override no Banco (Supabase)",
          classes: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30",
        };
      case "env":
        return {
          label: "Variável de Ambiente (.env)",
          classes: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30",
        };
      default:
        return {
          label: "Padrão do Código",
          classes: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30",
        };
    }
  };

  // Atualiza KPIs, configurações e histórico sem recarregar a página inteira
  const refreshDashboardData = async () => {
    try {
      const params = new URLSearchParams();
      params.set("page", String(history.page || 1));
      params.set("limit", "15");
      if (searchTerm && searchTerm.trim()) {
        params.set("search", searchTerm.trim());
      }
      const res = await fetch(`/api/admin/discord?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        if (data.settings) {
          setSettings(data.settings);
          setInviteUrlInput(data.settings.invite_url || "");
        }
        if (data.kpis) setKpis(data.kpis);
        if (data.history) setHistory(data.history);
      }
    } catch {
      // Silêncio não-bloqueante
    }
  };

  // Salvar configurações no backend
  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/discord", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_deals_enabled: isDealsEnabled,
          is_news_enabled: isNewsEnabled,
          deals_disabled_reason: dealsReason,
          news_disabled_reason: newsReason,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setSettings(data.settings);
        setFeedback({
          type: "success",
          text: "Configurações do Discord salvas com sucesso!",
        });
        await refreshDashboardData();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao salvar configurações.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao salvar configurações.",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  // Disparo de teste de Deal
  const handleTestDeal = async () => {
    setTestingDeals(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/discord", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_deal" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: "Alerta de teste de Jogo Grátis enviado com sucesso para o canal do Discord!",
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Falha ao enviar alerta de teste de jogo grátis.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao testar webhook de jogos grátis.",
      });
    } finally {
      setTestingDeals(false);
      await refreshDashboardData();
    }
  };

  // Disparo de teste de Breaking News
  const handleTestNews = async () => {
    setTestingNews(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/discord", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_news" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text: "Alerta de teste de Breaking News enviado com sucesso para o canal do Discord!",
        });
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Falha ao enviar alerta de teste de Breaking News.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao testar webhook de notícias.",
      });
    } finally {
      setTestingNews(false);
      await refreshDashboardData();
    }
  };

  // Salvar link público de convite do Discord no banco (Banco > .env > Padrão)
  const handleSaveInviteUrl = async () => {
    const trimmed = inviteUrlInput.trim();
    if (!trimmed) {
      setFeedback({
        type: "error",
        text: "Informe o link de convite do Discord (ex: https://discord.gg/codigo) antes de salvar.",
      });
      return;
    }

    setSavingInviteUrl(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/discord", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invite_url: trimmed }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setInviteUrlInput(data.settings?.invite_url || trimmed);
        setInviteCheckResult(null);
        setFeedback({
          type: "success",
          text: "Link de convite do Discord salvo e aplicado em todo o portal!",
        });
        await refreshDashboardData();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao salvar link de convite do Discord.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao salvar link de convite do Discord.",
      });
    } finally {
      setSavingInviteUrl(false);
    }
  };

  // Remover override de convite do banco para voltar ao fallback (.env ou padrão do código)
  const handleClearInviteOverride = async () => {
    setSavingInviteUrl(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/discord", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invite_url: null }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setInviteUrlInput("");
        setInviteCheckResult(null);
        setFeedback({
          type: "success",
          text: "Override do convite removido. O portal agora usa NEXT_PUBLIC_DISCORD_URL (.env) ou o padrão do código.",
        });
        await refreshDashboardData();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao remover override de convite.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao remover override de convite.",
      });
    } finally {
      setSavingInviteUrl(false);
    }
  };

  // Validar link de convite ao vivo na API do Discord
  const handleVerifyInvite = async () => {
    setVerifyingInvite(true);
    setInviteCheckResult(null);

    try {
      const candidate = inviteUrlInput.trim();
      const res = await fetch("/api/admin/discord", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_invite",
          ...(candidate ? { invite_url: candidate } : {}),
        }),
      });

      const data = await res.json();

      if (res.ok && data.valid) {
        setInviteCheckResult({
          valid: true,
          isPermanent: data.isPermanent,
          expiresAt: data.expiresAt ?? null,
          guildName: data.guildName ?? null,
          channelName: data.channelName ?? null,
          memberCount: typeof data.memberCount === "number" ? data.memberCount : null,
          normalizedUrl: data.normalizedUrl,
          message: data.message,
        });
      } else {
        setInviteCheckResult({
          valid: false,
          normalizedUrl: data.normalizedUrl,
          message: data.error || "Não foi possível validar o convite no Discord.",
        });
      }
    } catch (err: any) {
      setInviteCheckResult({
        valid: false,
        message: err?.message || "Erro de rede ao validar convite na API do Discord.",
      });
    } finally {
      setVerifyingInvite(false);
    }
  };

  // Salvar override de Webhook no banco (Opção A: Banco > ENV)
  const handleSaveWebhookOverride = async (channel: "deals" | "news") => {
    const rawValue = (channel === "deals" ? dealsWebhookInput : newsWebhookInput).trim();
    if (!rawValue) {
      setFeedback({
        type: "error",
        text: "Informe a URL completa do Webhook do Discord antes de salvar o override.",
      });
      return;
    }

    const setLoading = channel === "deals" ? setSavingDealsWebhook : setSavingNewsWebhook;
    setLoading(true);
    setFeedback(null);

    try {
      const bodyPayload =
        channel === "deals"
          ? { deals_webhook_url: rawValue }
          : { news_webhook_url: rawValue };

      const res = await fetch("/api/admin/discord", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        if (channel === "deals") {
          setDealsWebhookInput("");
        } else {
          setNewsWebhookInput("");
        }
        setFeedback({
          type: "success",
          text:
            channel === "deals"
              ? "Override de Webhook (Jogos Grátis) salvo no banco com sucesso!"
              : "Override de Webhook (Breaking News) salvo no banco com sucesso!",
        });
        await refreshDashboardData();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao salvar override de webhook.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao salvar override de webhook.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Remover override do banco para voltar a usar variável de ambiente (.env)
  const handleClearWebhookOverride = async (channel: "deals" | "news") => {
    const setLoading = channel === "deals" ? setSavingDealsWebhook : setSavingNewsWebhook;
    setLoading(true);
    setFeedback(null);

    try {
      const bodyPayload =
        channel === "deals"
          ? { deals_webhook_url: null }
          : { news_webhook_url: null };

      const res = await fetch("/api/admin/discord", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setFeedback({
          type: "success",
          text:
            channel === "deals"
              ? "Override de Jogos Grátis removido. O canal agora usa DISCORD_WEBHOOK_FREE_GAMES (.env) se configurado."
              : "Override de Breaking News removido. O canal agora usa DISCORD_WEBHOOK_NEWS (.env) se configurado.",
        });
        await refreshDashboardData();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao remover override de webhook.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de rede ao remover override de webhook.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Busca e paginação no histórico
  const fetchHistoryPage = async (page: number, search?: string) => {
    setLoadingHistory(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "15");
      if (search && search.trim()) {
        params.set("search", search.trim());
      }

      const res = await fetch(`/api/admin/discord?${params.toString()}`);
      const data = await res.json();

      if (res.ok && data.history) {
        setHistory(data.history);
      }
    } catch (err) {
      console.error("Erro ao paginar histórico:", err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchHistoryPage(1, searchTerm);
  };

  return (
    <div className="w-full text-zinc-900 dark:text-zinc-100 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Barra de Navegação Administrativa Unificada */}
        <AdminNav />

        {/* ==================================================================== */}
        {/* 1. CABEÇALHO DO PAINEL                                                */}
        {/* ==================================================================== */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Área Restrita do Administrador
              </span>
              <span className="text-xs text-zinc-500 font-mono">Fase 4 • Automação</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white mt-1.5">
              Painel do Discord
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              Gerencie com segurança o link de convite público, a habilitação e os disparos de Jogos Grátis e Breaking News para o Discord.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={refreshDashboardData}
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
                Falha de Conexão Administrativa com o Supabase (discord_settings)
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
            className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm transition-all ${
              feedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0 text-red-600 dark:text-red-400" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              onClick={() => setFeedback(null)}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer font-bold px-2 py-1"
            >
              ✕ Fechar
            </button>
          </div>
        )}

        {/* ==================================================================== */}
        {/* 2. CENTRO DE CONTROLE: CHAVES MESTRAS DE HABILITAÇÃO */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Jogos Grátis (Deals) */}
          <div
            className={`rounded-3xl border p-6 sm:p-7 space-y-6 transition-all relative overflow-hidden backdrop-blur-sm shadow-sm dark:shadow-none ${
              isDealsEnabled
                ? "bg-white dark:bg-zinc-900/90 border-emerald-500/40 dark:shadow-xl dark:shadow-emerald-500/5"
                : "bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    isDealsEnabled ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  <Gift className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">
                    Alertas de Jogos Grátis
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Epic Games Store, Steam, GOG, Prime Gaming e consoles
                  </p>
                </div>
              </div>

              {/* Toggle Switch */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDealsEnabled}
                  onChange={(e) => setIsDealsEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-14 h-7 bg-zinc-300 dark:bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[4px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Badge de Status Atual */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200/80 dark:border-zinc-800/80 text-xs">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">Status do Envio de Jogos:</span>
              {isDealsEnabled ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                  HABILITADO (Disparando via Cron)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400">
                  <BellOff className="w-3.5 h-3.5" />
                  DESABILITADO (Envios Pausados)
                </span>
              )}
            </div>

            {/* Justificativa quando desabilitado */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Motivo / Justificativa da Pausa
              </label>
              <input
                type="text"
                value={dealsReason}
                onChange={(e) => setDealsReason(e.target.value)}
                placeholder="Ex: Pausado temporariamente para manutenção..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />
              <p className="text-[11px] text-zinc-500">
                Este motivo é registrado no banco e exibido nos logs do bot durante a checagem.
              </p>
            </div>
          </div>

          {/* Card 2: Breaking News (5/5) */}
          <div
            className={`rounded-3xl border p-6 sm:p-7 space-y-6 transition-all relative overflow-hidden backdrop-blur-sm shadow-sm dark:shadow-none ${
              isNewsEnabled
                ? "bg-white dark:bg-zinc-900/90 border-red-500/40 dark:shadow-xl dark:shadow-red-500/5"
                : "bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    isNewsEnabled ? "bg-red-600 text-white shadow-lg shadow-red-600/20" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  <Flame className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">
                    Alertas de Breaking News
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Anúncios de hardware, trailers mundiais e grandes revelações (5/5)
                  </p>
                </div>
              </div>

              {/* Toggle Switch */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isNewsEnabled}
                  onChange={(e) => setIsNewsEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-14 h-7 bg-zinc-300 dark:bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[4px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-red-600"></div>
              </label>
            </div>

            {/* Badge de Status Atual */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200/80 dark:border-zinc-800/80 text-xs">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">Status do Envio de Notícias:</span>
              {isNewsEnabled ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-red-600 dark:text-red-400">
                  <span className="w-2 h-2 rounded-full bg-red-500 dark:bg-red-400 animate-pulse" />
                  HABILITADO (Disparando no Pipeline)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-bold text-zinc-600 dark:text-zinc-400">
                  <BellOff className="w-3.5 h-3.5" />
                  DESABILITADO (Envios Pausados)
                </span>
              )}
            </div>

            {/* Justificativa quando desabilitado */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Motivo / Justificativa da Pausa
              </label>
              <input
                type="text"
                value={newsReason}
                onChange={(e) => setNewsReason(e.target.value)}
                placeholder="Ex: Pausado pelo editor-chefe durante recesso..."
                className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-red-500 transition-colors"
              />
              <p className="text-[11px] text-zinc-500">
                Garante que notícias urgentes do pipeline não sejam disparadas no Discord até autorização.
              </p>
            </div>
          </div>
        </div>

        {/* Botão de Salvar Alterações de Configurações */}
        <div className="flex justify-end">
          <button
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="px-6 py-3 rounded-2xl font-black text-sm bg-gradient-to-r from-emerald-500 via-teal-600 to-indigo-600 text-white shadow-lg shadow-emerald-500/20 hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
          >
            <Sliders className="w-4 h-4" />
            <span>{savingSettings ? "Salvando Alterações..." : "Salvar Configurações de Envio"}</span>
          </button>
        </div>

        {/* ==================================================================== */}
        {/* 2.5 LINK PÚBLICO DE CONVITE DO SERVIDOR                              */}
        {/* ==================================================================== */}
        <div className="bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-7 space-y-5 shadow-sm dark:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#5865F2]/15 text-[#5865F2] border border-[#5865F2]/30 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-zinc-900 dark:text-white flex items-center gap-2">
                  Link Público de Convite do Servidor
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Atualiza imediatamente o ícone do Discord no topo, menu mobile, barra lateral, artigos e rodapé sem precisar redeployar na Vercel.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                  getInviteSourceBadge(kpis.inviteUrlSource).classes
                }`}
              >
                {getInviteSourceBadge(kpis.inviteUrlSource).label}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5 space-y-1.5">
              <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 block">
                Link Ativo no Portal (Precedência: Banco &gt; .env &gt; Padrão):
              </span>
              <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2">
                <span className="text-xs font-mono text-zinc-800 dark:text-zinc-200 truncate flex-1">
                  {kpis.inviteUrl}
                </span>
                <a
                  href={kpis.inviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5865F2] hover:underline shrink-0"
                >
                  <span>Abrir convite</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-1.5">
              <label
                htmlFor="discord-invite-url-input"
                className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5 text-[#5865F2]" />
                <span>Editar Link de Convite (discord.gg/codigo ou discord.com/invite/codigo)</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="discord-invite-url-input"
                  type="url"
                  value={inviteUrlInput}
                  onChange={(e) => setInviteUrlInput(e.target.value)}
                  placeholder="https://discord.gg/9DuYpkecY9"
                  className="flex-1 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3.5 py-2 text-xs font-mono text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-[#5865F2] transition-colors"
                />
                <button
                  type="button"
                  onClick={handleVerifyInvite}
                  disabled={verifyingInvite || savingInviteUrl}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#5865F2]/10 hover:bg-[#5865F2]/20 text-[#5865F2] dark:text-indigo-300 border border-[#5865F2]/30 transition-colors disabled:opacity-40 cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{verifyingInvite ? "Validando..." : "Validar no Discord"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveInviteUrl}
                  disabled={savingInviteUrl || !inviteUrlInput.trim()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#5865F2] hover:bg-[#4752C4] text-white transition-colors disabled:opacity-40 cursor-pointer shrink-0 shadow-sm"
                >
                  {savingInviteUrl ? "Salvando..." : "Salvar Link de Convite"}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span>
              Dica: no Discord, configure <strong>Expirar após: Nunca</strong> e{" "}
              <strong>Número máximo de usos: Sem limite</strong> para evitar que o convite expire.
            </span>
            {kpis.hasInviteDbOverride && (
              <button
                type="button"
                onClick={handleClearInviteOverride}
                disabled={savingInviteUrl}
                className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remover override do banco (voltar ao padrão)</span>
              </button>
            )}
          </div>

          {inviteCheckResult && (
            <div
              className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                !inviteCheckResult.valid
                  ? "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
                  : inviteCheckResult.isPermanent
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
              }`}
            >
              {inviteCheckResult.valid && inviteCheckResult.isPermanent ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    inviteCheckResult.valid
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                />
              )}
              <div className="space-y-1">
                <p className="font-semibold">{inviteCheckResult.message}</p>
                {inviteCheckResult.valid && (
                  <p className="text-[11px] opacity-85">
                    {inviteCheckResult.normalizedUrl ? `URL normalizada: ${inviteCheckResult.normalizedUrl}` : ""}
                    {inviteCheckResult.isPermanent ? " • Expiração: Permanente (Nunca expira)" : ""}
                    {typeof inviteCheckResult.memberCount === "number"
                      ? ` • Membros estimados: ${inviteCheckResult.memberCount}`
                      : ""}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ==================================================================== */}
        {/* 3. DIAGNÓSTICO & TESTE DE WEBHOOKS EM TEMPO REAL */}
        {/* ==================================================================== */}
        <div className="bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-7 space-y-6 shadow-sm dark:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div>
              <h2 className="text-base font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                Diagnóstico & Validação de Webhooks
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Verifique as conexões e envie mensagens de teste controladas para homologar os canais do Discord.
              </p>
            </div>
            <span className="text-[11px] text-zinc-500">
              Tokens protegidos por mascaramento de segurança
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Diagnóstico Deals */}
            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200/80 dark:border-zinc-800/80 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gift className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-bold text-zinc-900 dark:text-white">Canal de Jogos Grátis</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      getWebhookSourceBadge(kpis.dealsWebhookSource).classes
                    }`}
                  >
                    {getWebhookSourceBadge(kpis.dealsWebhookSource).label}
                  </span>
                  {kpis.isDealsWebhookConfigured && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                      Conectado
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">Webhook Ativo (Precedência: Banco &gt; .env):</span>
                <p className="text-xs font-mono bg-white dark:bg-zinc-900 px-3 py-2 rounded-xl text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 truncate">
                  {kpis.dealsWebhookMasked || "Não configurado (discord_settings ou DISCORD_WEBHOOK_FREE_GAMES)"}
                </p>
              </div>

              <div className="space-y-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/70">
                <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Override no Banco (deals_webhook_url)</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={dealsWebhookInput}
                    onChange={(e) => setDealsWebhookInput(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="flex-1 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveWebhookOverride("deals")}
                    disabled={savingDealsWebhook || !dealsWebhookInput.trim()}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white border border-zinc-300 dark:border-zinc-700 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    {savingDealsWebhook ? "Salvando..." : "Salvar Override"}
                  </button>
                </div>
                {kpis.hasDealsDbOverride && (
                  <button
                    type="button"
                    onClick={() => handleClearWebhookOverride("deals")}
                    disabled={savingDealsWebhook}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover override do banco (voltar para DISCORD_WEBHOOK_FREE_GAMES)</span>
                  </button>
                )}
              </div>

              <button
                onClick={handleTestDeal}
                disabled={testingDeals || !kpis.isDealsWebhookConfigured}
                className="w-full py-2.5 rounded-xl font-bold text-xs bg-emerald-500/15 dark:bg-emerald-600/20 hover:bg-emerald-500/25 dark:hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-2 transition-all disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testingDeals ? "Enviando Teste..." : "Disparar Alerta de Teste (Deals)"}</span>
              </button>
            </div>

            {/* Diagnóstico News */}
            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200/80 dark:border-zinc-800/80 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-red-600 dark:text-red-400" />
                  <span className="text-xs font-bold text-zinc-900 dark:text-white">Canal de Breaking News</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      getWebhookSourceBadge(kpis.newsWebhookSource).classes
                    }`}
                  >
                    {getWebhookSourceBadge(kpis.newsWebhookSource).label}
                  </span>
                  {kpis.isNewsWebhookConfigured && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                      Conectado
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">Webhook Ativo (Precedência: Banco &gt; .env):</span>
                <p className="text-xs font-mono bg-white dark:bg-zinc-900 px-3 py-2 rounded-xl text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 truncate">
                  {kpis.newsWebhookMasked || "Não configurado (discord_settings ou DISCORD_WEBHOOK_NEWS)"}
                </p>
              </div>

              <div className="space-y-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/70">
                <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  <span>Override no Banco (news_webhook_url)</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={newsWebhookInput}
                    onChange={(e) => setNewsWebhookInput(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="flex-1 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-red-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveWebhookOverride("news")}
                    disabled={savingNewsWebhook || !newsWebhookInput.trim()}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white border border-zinc-300 dark:border-zinc-700 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    {savingNewsWebhook ? "Salvando..." : "Salvar Override"}
                  </button>
                </div>
                {kpis.hasNewsDbOverride && (
                  <button
                    type="button"
                    onClick={() => handleClearWebhookOverride("news")}
                    disabled={savingNewsWebhook}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover override do banco (voltar para DISCORD_WEBHOOK_NEWS)</span>
                  </button>
                )}
              </div>

              <button
                onClick={handleTestNews}
                disabled={testingNews || !kpis.isNewsWebhookConfigured}
                className="w-full py-2.5 rounded-xl font-bold text-xs bg-red-500/15 dark:bg-red-600/20 hover:bg-red-500/25 dark:hover:bg-red-600/30 border border-red-500/30 text-red-700 dark:text-red-300 flex items-center justify-center gap-2 transition-all disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testingNews ? "Enviando Teste..." : "Disparar Alerta de Teste (News)"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* 4. CARDS DE KPIS E TELEMETRIA */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
              <span className="text-xs font-medium">Total de Ofertas Notificadas</span>
              <Gift className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-2xl font-black text-zinc-900 dark:text-white">{kpis.totalFreeGamesPosted}</p>
            <p className="text-[11px] text-zinc-500">Registros em free_games_history</p>
          </div>

          <div className="bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
              <span className="text-xs font-medium">Último Ciclo de Jogos Grátis</span>
              <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-white">
              {formatDate(kpis.lastDealsDispatchedAt)}
            </p>
            <div className="text-[11px] text-zinc-500 flex items-center gap-1.5">
              <span>Status:</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${getStatusBadgeClasses(
                  kpis.lastDealsDispatchStatus
                )}`}
              >
                {kpis.lastDealsDispatchStatus || "idle"}
              </span>
            </div>
            {kpis.lastDealsDispatchLog && (
              <p
                className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate"
                title={kpis.lastDealsDispatchLog}
              >
                {kpis.lastDealsDispatchLog}
              </p>
            )}
          </div>

          <div className="bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
              <span className="text-xs font-medium">Último Disparo de Breaking News</span>
              <Flame className="w-4 h-4 text-red-600 dark:text-red-400" />
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-white">
              {formatDate(kpis.lastNewsDispatchedAt)}
            </p>
            <div className="text-[11px] text-zinc-500 flex items-center gap-1.5">
              <span>Status:</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${getStatusBadgeClasses(
                  kpis.lastNewsDispatchStatus
                )}`}
              >
                {kpis.lastNewsDispatchStatus || "idle"}
              </span>
            </div>
            {kpis.lastNewsDispatchLog && (
              <p
                className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate"
                title={kpis.lastNewsDispatchLog}
              >
                {kpis.lastNewsDispatchLog}
              </p>
            )}
          </div>

          <div className="bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 space-y-2 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
              <span className="text-xs font-medium">Frequência dos Crons</span>
              <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-white">Deals: 2h • News: 4h</p>
            <p className="text-[11px] text-zinc-500">GitHub Actions (cron-discord-deals / cron-sync-news)</p>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* 5. HISTÓRICO DE OFERTAS NOTIFICADAS */}
        {/* ==================================================================== */}
        <div className="bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-7 space-y-6 shadow-sm dark:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <Gift className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                Histórico de Jogos Notificados no Discord
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Lista de gratuidades já registradas no banco para prevenção de alertas duplicados.
              </p>
            </div>

            {/* Formulário de Busca */}
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 max-w-sm w-full">
              <div className="relative w-full">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
                <input
                  type="text"
                  placeholder="Buscar jogo ou plataforma..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer shrink-0"
              >
                Buscar
              </button>
            </form>
          </div>

          {/* Tabela de Ofertas */}
          <div className="overflow-x-auto rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-950/60">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-100 dark:bg-zinc-900/80 text-zinc-600 dark:text-zinc-400 font-bold border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="py-3 px-4">Jogo</th>
                  <th className="py-3 px-4">Plataforma</th>
                  <th className="py-3 px-4">Preço Original</th>
                  <th className="py-3 px-4">Enviado em</th>
                  <th className="py-3 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/60">
                {loadingHistory ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-zinc-500">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-emerald-600 dark:text-emerald-400" />
                      Carregando ofertas...
                    </td>
                  </tr>
                ) : history.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-zinc-500">
                      Nenhuma oferta gratuita encontrada no histórico.
                    </td>
                  </tr>
                ) : (
                  history.items.map((item) => (
                    <tr key={item.id} className="hover:bg-zinc-100/70 dark:hover:bg-zinc-900/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.title}
                              className="w-10 h-10 rounded-lg object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 dark:text-zinc-600 shrink-0">
                              <Gift className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-zinc-900 dark:text-white truncate max-w-xs sm:max-w-sm">
                              {item.title}
                            </p>
                            <span className="text-[10px] text-zinc-500 font-mono">
                              ID: {item.deal_id}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-200/80 dark:bg-zinc-800/80 text-[11px] font-medium">
                          {item.platform || "PC"}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-emerald-600 dark:text-emerald-400">
                        {item.worth || "Grátis"}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">
                        {formatDate(item.posted_at)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {item.giveaway_url ? (
                          <a
                            href={item.giveaway_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors"
                          >
                            <span>Ver Oferta</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Paginação */}
          {history.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-zinc-500">
                Página {history.page} de {history.totalPages} ({history.total} ofertas registradas)
              </span>

              <div className="flex items-center gap-2">
                <button
                  disabled={history.page <= 1 || loadingHistory}
                  onClick={() => fetchHistoryPage(history.page - 1, searchTerm)}
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>

                <button
                  disabled={history.page >= history.totalPages || loadingHistory}
                  onClick={() => fetchHistoryPage(history.page + 1, searchTerm)}
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                >
                  <span>Próxima</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
