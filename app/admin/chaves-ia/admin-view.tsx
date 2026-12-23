"use client";

import React, { useState } from "react";
import {
  Cpu,
  Plus,
  RefreshCw,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Copy,
  Check,
  Trash2,
  Power,
  Zap,
  Clock,
  Search,
  Info,
  X,
  Database as DbIcon,
  Server,
  Image as ImageIcon,
} from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import {
  ExtendedGeminiApiKeyView,
  GeminiKeysAdminKPIs,
} from "@/lib/data/gemini-keys-admin";
import { GeminiApiKeyDbStatus } from "@/types/database";

interface AdminGeminiKeysViewProps {
  initialKeys: ExtendedGeminiApiKeyView[];
  initialKpis: GeminiKeysAdminKPIs;
}

export function AdminGeminiKeysView({
  initialKeys,
  initialKpis,
}: AdminGeminiKeysViewProps) {
  // Estados principais
  const [keys, setKeys] = useState<ExtendedGeminiApiKeyView[]>(initialKeys);
  const [kpis, setKpis] = useState<GeminiKeysAdminKPIs>(initialKpis);
  const [loading, setLoading] = useState(false);

  // Estados de filtros
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");

  // Estados de modais
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newApiKey, setNewApiKey] = useState("");
  const [newPriority, setNewPriority] = useState(1);
  const [newSupportsImages, setNewSupportsImages] = useState(false);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [addModalError, setAddModalError] = useState<string | null>(null);

  // Feedback e testes
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const notify = (text: string, type: "success" | "error" | "info" = "info") => {
    setActionFeedback({ type, text });
    setTimeout(() => setActionFeedback(null), 5000);
  };

  // Atualiza dados a partir do servidor
  const fetchKeys = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/gemini-keys");
      const data = await res.json();
      if (res.ok && data.success) {
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        notify(data.error || "Erro ao atualizar chaves", "error");
      }
    } catch {
      notify("Erro de rede ao conectar com a API de chaves.", "error");
    } finally {
      setLoading(false);
    }
  };

  // Copiar chave mascarada ou ID
  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  // Cadastrar nova chave
  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddModalError(null);

    if (!newLabel.trim() || !newApiKey.trim()) {
      const msg = "Preencha todos os campos obrigatórios.";
      setAddModalError(msg);
      notify(msg, "error");
      return;
    }

    setSubmittingAdd(true);
    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newLabel.trim(),
          api_key: newApiKey.trim(),
          priority: Number(newPriority) || 1,
          supports_image_generation: newSupportsImages,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        notify(data.message || "Chave cadastrada com sucesso no Supabase!", "success");
        setNewLabel("");
        setNewApiKey("");
        setNewPriority(1);
        setNewSupportsImages(false);
        setAddModalError(null);
        setShowAddModal(false);
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        const errMsg = data?.error || `Erro HTTP ${res.status} ao cadastrar chave.`;
        setAddModalError(errMsg);
        notify(errMsg, "error");
      }
    } catch {
      const netMsg = "Erro de rede ao cadastrar chave.";
      setAddModalError(netMsg);
      notify(netMsg, "error");
    } finally {
      setSubmittingAdd(false);
    }
  };

  // Alternar suporte a geração de imagens (Nano Banana Paid Tier)
  const handleToggleImageSupport = async (key: ExtendedGeminiApiKeyView) => {
    if (key.source === "environment") {
      notify("Chaves de ambiente de imagem devem ser definidas em GEMINI_IMAGE_API_KEY.", "info");
      return;
    }

    const nextVal = !Boolean(key.supports_image_generation);
    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: key.id,
          supports_image_generation: nextVal,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        notify(
          `Chave "${key.label}" ${nextVal ? "habilitada" : "removida"} para geração de capas Nano Banana.`,
          "success"
        );
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        notify(data.error || "Falha ao alterar flag de geração de imagens.", "error");
      }
    } catch {
      notify("Erro de rede ao atualizar flag de imagens.", "error");
    }
  };

  // Alternar ativação da chave
  const handleToggleActive = async (key: ExtendedGeminiApiKeyView) => {
    if (key.source === "environment") {
      notify("Chaves de ambiente não podem ser alteradas pelo banco de dados.", "info");
      return;
    }

    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: key.id,
          is_active: !key.is_active,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        notify(
          `Chave "${key.label}" ${!key.is_active ? "ativada" : "pausada"} com sucesso!`,
          "success"
        );
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        notify(data.error || "Falha ao alterar estado da chave.", "error");
      }
    } catch {
      notify("Erro de rede ao atualizar chave.", "error");
    }
  };

  // Resetar cooldown individual
  const handleResetCooldown = async (key: ExtendedGeminiApiKeyView) => {
    if (key.source === "environment") {
      notify("Chave de ambiente gerencia seu cooldown em memória durante a execução.", "info");
      return;
    }

    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: key.id,
          action: "reset_cooldown",
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        notify(`Cooldown da chave "${key.label}" resetado com sucesso!`, "success");
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        notify(data.error || "Falha ao resetar cooldown.", "error");
      }
    } catch {
      notify("Erro de conexão ao resetar cooldown.", "error");
    }
  };

  // Resetar todos os cooldowns
  const handleResetAllCooldowns = async () => {
    if (!confirm("Deseja resetar o cooldown de todas as chaves ativas do pool no Supabase?")) {
      return;
    }

    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_all" }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        notify("Todos os cooldowns foram resetados no banco de dados!", "success");
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        notify(data.error || "Falha ao resetar cooldowns.", "error");
      }
    } catch {
      notify("Erro de rede ao resetar cooldowns.", "error");
    }
  };

  // Excluir chave
  const handleDeleteKey = async (key: ExtendedGeminiApiKeyView) => {
    if (key.source === "environment") {
      notify("Chaves definidas em variáveis de ambiente devem ser removidas no .env ou no GitHub.", "info");
      return;
    }

    if (!confirm(`Tem certeza que deseja remover a chave "${key.label}" permanentemente do Supabase?`)) {
      return;
    }

    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: key.id }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        notify(`Chave "${key.label}" removida com sucesso.`, "success");
        setKeys(data.keys);
        setKpis(data.kpis);
      } else {
        notify(data.error || "Falha ao remover chave.", "error");
      }
    } catch {
      notify("Erro de rede ao remover chave.", "error");
    }
  };

  // Teste de conectividade (Ping)
  const handlePingKey = async (key: ExtendedGeminiApiKeyView) => {
    setTestingKeyId(key.id);
    try {
      const res = await fetch("/api/admin/gemini-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ping", id: key.id }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        notify(
          `⚡ [Ping Sucesso] ${data.message} (${data.latencyMs}ms)`,
          "success"
        );
      } else {
        notify(
          `❌ [Ping Falhou] ${data.message || data.error || "Chave não respondeu"}`,
          "error"
        );
      }
    } catch {
      notify("Erro de conexão ao testar chave no Google AI Studio.", "error");
    } finally {
      await fetchKeys();
      setTestingKeyId(null);
    }
  };

  // Badges de status
  const getStatusBadge = (status: GeminiApiKeyDbStatus, cooldownSec: number | null, isActive: boolean) => {
    if (!isActive) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700">
          <Power className="w-3 h-3 text-zinc-500" />
          Desativada
        </span>
      );
    }

    switch (status) {
      case "healthy":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
            <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
            Saudável (Ativa)
          </span>
        );
      case "cooling_down":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
            <Clock className="w-3 h-3 animate-spin text-amber-600 dark:text-amber-400" />
            Cooldown {cooldownSec ? `(${cooldownSec}s)` : "(RPM)"}
          </span>
        );
      case "exhausted_daily":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
            <AlertTriangle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
            Cota Diária Esgotada (RPD)
          </span>
        );
      case "invalid":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 dark:border-red-500/40">
            <XCircle className="w-3 h-3" />
            Chave Inválida/Revogada
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            {status}
          </span>
        );
    }
  };

  // Filtragem de chaves
  const filteredKeys = keys.filter((key) => {
    const matchesSearch =
      !search.trim() ||
      key.label.toLowerCase().includes(search.toLowerCase()) ||
      key.masked_key.toLowerCase().includes(search.toLowerCase());

    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "healthy" && key.is_active && key.status === "healthy") ||
      (statusFilter === "cooling_down" && key.is_active && key.status === "cooling_down") ||
      (statusFilter === "exhausted_daily" && key.is_active && key.status === "exhausted_daily") ||
      (statusFilter === "invalid" && key.is_active && key.status === "invalid") ||
      (statusFilter === "disabled" && !key.is_active);

    const matchesSource =
      sourceFilter === "all" || key.source === sourceFilter;

    return matchesSearch && matchesStatus && matchesSource;
  });

  return (
    <div className="w-full text-zinc-900 dark:text-zinc-100 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* ================================================================= */}
        {/* 1. NAVEGAÇÃO ADMINISTRATIVA UNIFICADA (7 MÓDULOS)                 */}
        {/* ================================================================= */}
        <AdminNav />

        {/* Feedback visual dinâmico de ações */}
        {actionFeedback && (
          <div
            className={`p-4 rounded-2xl border text-sm flex items-center justify-between gap-3 animate-in fade-in duration-200 ${
              actionFeedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : actionFeedback.type === "error"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
                : "bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {actionFeedback.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : actionFeedback.type === "error" ? (
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <span>{actionFeedback.text}</span>
            </div>
            <button
              onClick={() => setActionFeedback(null)}
              className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* 2. CABEÇALHO DO PAINEL DE CHAVES DE IA                            */}
        {/* ================================================================= */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-brand-purple/10 dark:bg-brand-purple/20 text-brand-purple border border-brand-purple/30">
                <Cpu className="w-3.5 h-3.5" />
                DevSecOps • AI Multi-Account
              </span>
              <span className="text-xs text-zinc-500 font-mono">Fase 3 • Rotação & Banco</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-zinc-900 dark:text-white tracking-tight mt-1.5">
              Gerenciador do Pool de Chaves Gemini
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-3xl">
              Cadastre múltiplas contas do Google AI Studio para multiplicar suas cotas gratuitas. O sistema distribui
              as matérias via Round-Robin e realiza failover automático instantâneo se ocorrer cota excedida (429).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={fetchKeys}
              disabled={loading}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-300 dark:hover:border-zinc-700 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm dark:shadow-none"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-brand-purple" : ""}`} />
              <span>Atualizar</span>
            </button>

            <button
              onClick={handleResetAllCooldowns}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resetar Cooldowns</span>
            </button>

            <button
              onClick={() => {
                setAddModalError(null);
                setShowAddModal(true);
              }}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-brand-purple to-indigo-600 hover:from-brand-purple/90 hover:to-indigo-500 text-white shadow-lg shadow-brand-purple/25 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar Chave</span>
            </button>
          </div>
        </header>

        {/* ================================================================= */}
        {/* 3. CARDS DE KPIS EM TEMPO REAL                                    */}
        {/* ================================================================= */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 backdrop-blur-sm shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Total de Chaves</span>
              <Cpu className="w-4 h-4 text-brand-purple" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-zinc-900 dark:text-white">{kpis.totalKeys}</span>
              <span className="text-xs text-zinc-500">
                ({kpis.databaseKeysCount} DB / {kpis.environmentKeysCount} ENV)
              </span>
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-2">
              Capacidade teórica: ~{kpis.activeKeys * 1500} requisições/dia
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-emerald-500/30 dark:border-emerald-500/20 backdrop-blur-sm shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Chaves Saudáveis</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400">{kpis.healthyKeys}</span>
              <span className="text-xs text-emerald-600/80 dark:text-emerald-500/80">
                de {kpis.activeKeys} ativas
              </span>
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-2">
              Prontas para receber novas redações imediatamente
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-amber-500/30 dark:border-amber-500/20 backdrop-blur-sm shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Em Cooldown / Esgotadas</span>
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-amber-600 dark:text-amber-400">
                {kpis.coolingDownKeys + kpis.exhaustedDailyKeys + kpis.invalidKeys}
              </span>
              <span className="text-xs text-zinc-500">
                ({kpis.coolingDownKeys} RPM / {kpis.exhaustedDailyKeys} RPD
                {kpis.invalidKeys > 0 ? ` / ${kpis.invalidKeys} inv.` : ""})
              </span>
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-2">
              Protegidas contra 429 pelo circuito em memória
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-cyan-500/30 dark:border-cyan-500/20 backdrop-blur-sm shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex items-center justify-between text-cyan-600 dark:text-cyan-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Taxa de Sucesso</span>
              <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-cyan-600 dark:text-cyan-400">{kpis.successRatePercentage}%</span>
              <span className="text-xs text-zinc-500">
                ({kpis.totalSuccesses} OK / {kpis.totalErrors} erros)
              </span>
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-2">
              Histórico acumulado de chamadas atendidas
            </p>
          </div>
        </div>

        {/* ================================================================= */}
        {/* 4. AVISO INFORMATIVO DE FONTES DE CHAVES                         */}
        {/* ================================================================= */}
        <div
          className={`p-4 rounded-2xl border flex items-start sm:items-center justify-between gap-4 ${
            kpis.imageEnabledKeys > 0 || kpis.hasEnvImageKey
              ? "bg-emerald-500/10 border-emerald-500/30"
              : "bg-amber-500/10 border-amber-500/30"
          }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            <ImageIcon
              className={`w-5 h-5 shrink-0 mt-0.5 sm:mt-0 ${
                kpis.imageEnabledKeys > 0 || kpis.hasEnvImageKey
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            />
            <div className="text-xs text-zinc-700 dark:text-zinc-300">
              <strong className="text-zinc-900 dark:text-white">
                Capas Editoriais Nano Banana (Paid Tier):
              </strong>{" "}
              {kpis.imageEnabledKeys > 0 || kpis.hasEnvImageKey ? (
                <>
                  Ativo ({kpis.imageEnabledKeys} chave(s) no Supabase
                  {kpis.hasEnvImageKey ? " + GEMINI_IMAGE_API_KEY no ambiente" : ""}). Chaves Free Tier permanecem 100% isoladas.
                </>
              ) : (
                <>
                  Nenhuma chave Paid Tier habilitada ainda. Defina{" "}
                  <code className="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                    GEMINI_IMAGE_API_KEY
                  </code>{" "}
                  ou marque uma chave paga abaixo como <strong>Imagens IA (Paid)</strong>. Sem chave paga, o portal usa artwork oficial + fallback gamer curado.
                </>
              )}
            </div>
          </div>
        </div>

        {!kpis.isDatabaseConfigured && (
          <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-start sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              <DbIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5 sm:mt-0" />
              <div className="text-xs text-zinc-700 dark:text-zinc-300">
                <strong className="text-indigo-700 dark:text-indigo-300">Dica DevSecOps:</strong> Atualmente as chaves estão sendo lidas
                das variáveis de ambiente (<code className="text-zinc-900 dark:text-white bg-white dark:bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">GEMINI_API_KEYS</code>).
                Clique em <strong className="text-zinc-900 dark:text-white">&ldquo;Adicionar Chave&rdquo;</strong> para salvá-las no Supabase e gerenciar contas sem precisar fazer novo deploy!
              </div>
            </div>
            <button
              onClick={() => {
                setAddModalError(null);
                setShowAddModal(true);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 cursor-pointer"
            >
              Cadastrar no Banco
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* 5. BARRA DE FILTROS E BUSCA                                       */}
        {/* ================================================================= */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm dark:shadow-none">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por apelido ou chave..."
              className="w-full bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-800/80 rounded-xl pl-9 pr-3.5 py-2 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-brand-purple transition-all"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-brand-purple"
            >
              <option value="all">Todos os Status</option>
              <option value="healthy">Apenas Saudáveis</option>
              <option value="cooling_down">Em Cooldown (RPM)</option>
              <option value="exhausted_daily">Cota Diária Esgotada</option>
              <option value="invalid">Inválidas / Revogadas</option>
              <option value="disabled">Desativadas</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-brand-purple"
            >
              <option value="all">Todas as Origens</option>
              <option value="database">Supabase DB</option>
              <option value="environment">Variáveis de Ambiente</option>
            </select>
          </div>
        </div>

        {/* ================================================================= */}
        {/* 6. LISTA DE CHAVES DE API CADASTRADAS                             */}
        {/* ================================================================= */}
        {filteredKeys.length === 0 ? (
          <div className="text-center py-16 p-8 bg-white dark:bg-zinc-900/30 border border-zinc-200/80 dark:border-zinc-800/60 rounded-3xl shadow-sm dark:shadow-none space-y-3">
            <Cpu className="w-10 h-10 text-zinc-400 dark:text-zinc-600 mx-auto" />
            <h3 className="text-base font-bold text-zinc-900 dark:text-white">Nenhuma chave encontrada</h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-sm mx-auto">
              Nenhuma chave corresponde aos filtros atuais. Cadastre uma nova chave no Supabase para iniciar o pool.
            </p>
            <button
              onClick={() => {
                setAddModalError(null);
                setShowAddModal(true);
              }}
              className="mt-2 px-4 py-2 rounded-xl text-xs font-bold bg-brand-purple text-white hover:bg-brand-purple/90 transition-all cursor-pointer"
            >
              Adicionar Chave Agora
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredKeys.map((key) => {
              const isTesting = testingKeyId === key.id;
              const isDbKey = key.source === "database";

              return (
                <div
                  key={key.id}
                  className={`p-5 rounded-3xl border transition-all space-y-4 shadow-sm dark:shadow-none ${
                    !key.is_active
                      ? "bg-zinc-100/70 dark:bg-zinc-900/30 border-zinc-200 dark:border-zinc-800/50 opacity-70"
                      : key.status === "invalid"
                      ? "bg-red-50/70 dark:bg-red-500/[0.04] border-red-500/30 dark:shadow-lg dark:shadow-red-500/5"
                      : key.status === "cooling_down"
                      ? "bg-amber-50/70 dark:bg-amber-500/[0.04] border-amber-500/30 dark:shadow-lg dark:shadow-amber-500/5"
                      : key.status === "exhausted_daily"
                      ? "bg-rose-50/70 dark:bg-rose-500/[0.04] border-rose-500/30 dark:shadow-lg dark:shadow-rose-500/5"
                      : "bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 dark:shadow-lg dark:shadow-black/20"
                  }`}
                >
                  {/* Topo do Card */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-white tracking-tight">
                          {key.label}
                        </h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700">
                          P{key.priority}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {getStatusBadge(key.status, key.cooldown_remaining_seconds, key.is_active)}

                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono ${
                            isDbKey
                              ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30"
                              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700"
                          }`}
                        >
                          {isDbKey ? <DbIcon className="w-2.5 h-2.5" /> : <Server className="w-2.5 h-2.5" />}
                          {isDbKey ? "Supabase DB" : "Variável ENV"}
                        </span>

                        {key.supports_image_generation && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-brand-purple/15 text-brand-purple border border-brand-purple/30">
                            <ImageIcon className="w-2.5 h-2.5" />
                            Imagens IA (Paid)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Botão de Copiar Máscara */}
                    <button
                      onClick={() => copyToClipboard(key.masked_key, key.id)}
                      title="Copiar identificador mascarado"
                      className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
                    >
                      {copiedId === key.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Chave Mascarada & Telemetria */}
                  <div className="bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-zinc-500 text-[11px]">Chave Segura:</span>
                      <span className="text-zinc-800 dark:text-zinc-200 font-bold tracking-wider">{key.masked_key}</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60 text-center">
                      <div>
                        <span className="block text-[10px] text-zinc-500 uppercase font-bold">Hoje (UTC)</span>
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{key.daily_requests_count}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500 uppercase font-bold">Sucessos</span>
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{key.total_successes}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500 uppercase font-bold">Erros</span>
                        <span className={`text-xs font-bold ${key.total_errors > 0 ? "text-amber-600 dark:text-amber-400" : "text-zinc-600 dark:text-zinc-400"}`}>
                          {key.total_errors}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-zinc-500 uppercase font-bold">Último Uso</span>
                        <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                          {key.last_used_at ? new Date(key.last_used_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "Nunca"}
                        </span>
                      </div>
                    </div>

                    {key.last_error_message && (
                      <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60 text-[11px] text-rose-600 dark:text-rose-400/90 truncate" title={key.last_error_message}>
                        <strong>Última Falha:</strong> {key.last_error_message}
                      </div>
                    )}
                  </div>

                  {/* Ações da Chave */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      {/* Botão de Teste (Ping) */}
                      <button
                        onClick={() => handlePingKey(key)}
                        disabled={isTesting}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-cyan-500/10 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Zap className={`w-3 h-3 ${isTesting ? "animate-spin" : "text-cyan-600 dark:text-cyan-400"}`} />
                        <span>{isTesting ? "Testando..." : "Ping"}</span>
                      </button>

                      {/* Botão de Reset de Cooldown */}
                      {isDbKey && (key.status === "cooling_down" || key.status === "exhausted_daily") && (
                        <button
                          onClick={() => handleResetCooldown(key)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Destravar</span>
                        </button>
                      )}
                    </div>

                    {/* Controles Administrativos (Apenas para Chaves do Banco de Dados) */}
                    {isDbKey && (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleToggleImageSupport(key)}
                          className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                            key.supports_image_generation
                              ? "bg-brand-purple/15 border-brand-purple/40 text-brand-purple hover:bg-brand-purple/25"
                              : "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-brand-purple"
                          }`}
                          title={
                            key.supports_image_generation
                              ? "Desabilitar uso desta chave para capas Nano Banana"
                              : "Habilitar esta chave (Paid Tier) para gerar capas Nano Banana"
                          }
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleToggleActive(key)}
                          className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                            key.is_active
                              ? "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400"
                              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
                          }`}
                          title={key.is_active ? "Pausar uso da chave" : "Reativar chave"}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleDeleteKey(key)}
                          className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                          title="Excluir chave permanentemente"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ================================================================= */}
        {/* 7. MODAL: ADICIONAR NOVA CHAVE NO SUPABASE                        */}
        {/* ================================================================= */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-brand-purple/30 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-brand-purple/10 dark:bg-brand-purple/20 text-brand-purple border border-brand-purple/30">
                    <Plus className="w-3 h-3" />
                    Multiplicador de Quota
                  </div>
                  <h3 className="text-xl font-black text-zinc-900 dark:text-white">Cadastrar Chave no Supabase</h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    A chave será armazenada de forma segura e usada automaticamente pelo cron no GitHub Actions.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setAddModalError(null);
                    setShowAddModal(false);
                  }}
                  className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAddKey} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Apelido da Conta / Projeto:
                  </label>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Ex: Conta Google Pessoal 03"
                    required
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-brand-purple"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Chave de API do Google AI Studio (AIzaSy...):
                  </label>
                  <input
                    type="password"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    placeholder="Cole a chave completa AIzaSy..."
                    required
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-brand-purple font-mono"
                  />
                  <span className="text-[11px] text-zinc-500">
                    Gere gratuitamente em:{" "}
                    <a
                      href="https://aistudio.google.com/app/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-purple hover:underline"
                    >
                      Google AI Studio API Keys
                    </a>
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Prioridade no Pool (1 = Máxima Prioridade):
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(Number(e.target.value))}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                  >
                    <option value={1}>1 - Alta Prioridade (Primeiras na rotação)</option>
                    <option value={2}>2 - Prioridade Média</option>
                    <option value={3}>3 - Backup / Contingência</option>
                  </select>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-brand-purple/5 border border-brand-purple/20 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newSupportsImages}
                    onChange={(e) => setNewSupportsImages(e.target.checked)}
                    className="mt-0.5 rounded border-zinc-400 text-brand-purple focus:ring-brand-purple"
                  />
                  <span className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    <strong className="text-zinc-900 dark:text-white">
                      Habilitada para geração de capas com Nano Banana (Paid Tier)
                    </strong>
                    <br />
                    Marque apenas se esta chave pertencer a um projeto Google AI com billing ativo. Chaves desmarcadas nunca serão usadas para gerar imagens.
                  </span>
                </label>

                {addModalError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 text-xs flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <span>{addModalError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAddModalError(null);
                      setShowAddModal(false);
                    }}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={submittingAdd}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-brand-purple to-indigo-600 hover:from-brand-purple/90 hover:to-indigo-500 text-white shadow-lg shadow-brand-purple/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {submittingAdd ? (
                      <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        <span>Salvar no Banco</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
