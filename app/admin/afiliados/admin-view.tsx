"use client";

import React, { useState } from "react";
import Image from "next/image";
import {
  ShieldCheck,
  ShoppingBag,
  ExternalLink,
  Plus,
  Trash2,
  RefreshCw,
  Sparkles,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  MousePointerClick,
  Layers,
  Pencil,
  AlertTriangle,
  Store,
} from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { AffiliateAdminItem, AffiliateKPIs } from "@/lib/data/affiliates";
import {
  AMAZON_DEFAULT_TAG,
  DEAD_AMAZON_ASINS,
  extractAmazonAsin,
  isAmazonSearchUrl,
  isDirectAmazonProductUrl,
  normalizeAmazonProductUrl,
} from "@/lib/services/affiliate-curation";

interface AdminViewProps {
  initialProducts: AffiliateAdminItem[];
  initialKpis: AffiliateKPIs;
}

type StatusFilter = "curated" | "all" | "paused";

interface ProductFormState {
  id?: string;
  title: string;
  store_name: string;
  category: string;
  affiliate_url: string;
  keywords: string;
  price_estimate: string;
  image_url: string;
  is_active: boolean;
}

const EMPTY_FORM: ProductFormState = {
  title: "",
  store_name: "Amazon Brasil",
  category: "Jogo",
  affiliate_url: "",
  keywords: "",
  price_estimate: "",
  image_url: "",
  is_active: true,
};

export function AdminAffiliatesView({
  initialProducts,
  initialKpis,
}: AdminViewProps) {
  const [products, setProducts] = useState<AffiliateAdminItem[]>(initialProducts);
  const [kpis, setKpis] = useState<AffiliateKPIs>(initialKpis);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedStore, setSelectedStore] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("curated");
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [formState, setFormState] = useState<ProductFormState>(EMPTY_FORM);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const notify = (msg: string) => {
    setActionMessage(msg);
    setTimeout(() => setActionMessage(null), 5000);
  };

  const refreshData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/affiliates");
      if (res.ok) {
        const data = await res.json();
        setProducts(data.products || []);
        setKpis(data.kpis || initialKpis);
        notify("Dados atualizados com sucesso!");
      }
    } catch {
      notify("Falha ao recarregar dados.");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    const nextStatus = !currentStatus;

    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, is_active: nextStatus } : p))
    );

    try {
      const res = await fetch("/api/admin/affiliates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, is_active: nextStatus }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProducts((prev) =>
          prev.map((p) => (p.id === id ? { ...p, is_active: currentStatus } : p))
        );
        notify(data.error || "Erro ao alterar status do produto.");
      } else {
        notify(`Produto ${nextStatus ? "ativado" : "pausado"} com sucesso!`);
      }
    } catch {
      setProducts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, is_active: currentStatus } : p))
      );
      notify("Falha de rede ao alterar status.");
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (
      !confirm(
        `Deseja realmente excluir "${title}"? Atenção: excluir também apaga o histórico de cliques associado a este registro (use Pausar para preservar métricas).`
      )
    ) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/affiliates?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setProducts((prev) => prev.filter((p) => p.id !== id));
        notify(`Produto "${title}" excluído.`);
      } else {
        notify("Erro ao excluir produto.");
      }
    } catch {
      notify("Falha de rede ao excluir.");
    }
  };

  const openCreateModal = () => {
    setFormState(EMPTY_FORM);
    setModalError(null);
    setModalMode("create");
  };

  const openEditModal = (product: AffiliateAdminItem) => {
    setFormState({
      id: product.id,
      title: product.title,
      store_name: product.store_name,
      category: product.category,
      affiliate_url: product.affiliate_url,
      keywords: (product.keywords || []).join(", "),
      price_estimate:
        typeof product.price_estimate === "number" ? String(product.price_estimate) : "",
      image_url: product.image_url || "",
      is_active: product.is_active,
    });
    setModalError(null);
    setModalMode("edit");
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (formState.store_name === "Amazon Brasil") {
      if (isAmazonSearchUrl(formState.affiliate_url)) {
        const msg =
          "Erro: Links de busca (/s?k=...) são proibidos. Informe o ASIN (10 caracteres) ou URL /dp/<ASIN>.";
        setModalError(msg);
        notify(msg);
        return;
      }
      if (!normalizeAmazonProductUrl(formState.affiliate_url, AMAZON_DEFAULT_TAG)) {
        const msg =
          "Erro: Informe um ASIN válido da Amazon Brasil (ex: B0FPGF9J2J) ou URL direta /dp/<ASIN>.";
        setModalError(msg);
        notify(msg);
        return;
      }
    }

    setSubmitting(true);
    try {
      const isEdit = modalMode === "edit" && formState.id;
      const res = await fetch("/api/admin/affiliates", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: formState.id } : {}),
          title: formState.title,
          store_name: formState.store_name,
          category: formState.category,
          affiliate_url: formState.affiliate_url,
          keywords: formState.keywords
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean),
          price_estimate: formState.price_estimate
            ? parseFloat(formState.price_estimate)
            : null,
          image_url: formState.image_url || undefined,
          is_active: formState.is_active,
        }),
      });

      if (res.ok) {
        setModalError(null);
        setModalMode(null);
        setFormState(EMPTY_FORM);
        notify(
          isEdit
            ? "Produto atualizado com sucesso!"
            : "Produto curado cadastrado com sucesso!"
        );
        refreshData();
      } else {
        const err = await res.json().catch(() => ({}));
        const errMsg = `Erro: ${err?.error || `HTTP ${res.status} — não foi possível salvar.`}`;
        setModalError(errMsg);
        notify(errMsg);
      }
    } catch {
      const netMsg = "Falha de comunicação com o servidor.";
      setModalError(netMsg);
      notify(netMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // Filtros
  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.keywords.some((k) => k.toLowerCase().includes(search.toLowerCase())) ||
      p.affiliate_url.toLowerCase().includes(search.toLowerCase());

    const matchesStore =
      selectedStore === "all" || p.store_name === selectedStore;

    const isDirect = isDirectAmazonProductUrl(p.affiliate_url);
    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "curated"
        ? p.is_active && (p.store_name !== "Amazon Brasil" || isDirect)
        : !p.is_active || (p.store_name === "Amazon Brasil" && !isDirect);

    return matchesSearch && matchesStore && matchesStatus;
  });

  const amazonUrlInputIsSearch =
    formState.store_name === "Amazon Brasil" && isAmazonSearchUrl(formState.affiliate_url);
  const amazonCanonicalPreview =
    formState.store_name === "Amazon Brasil"
      ? normalizeAmazonProductUrl(formState.affiliate_url, AMAZON_DEFAULT_TAG)
      : null;

  return (
    <div className="w-full text-zinc-900 dark:text-zinc-100 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Barra de Navegação Administrativa Unificada */}
        <AdminNav />

        {/* Cabeçalho Principal do Painel */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-brand-purple/10 dark:bg-brand-purple/20 text-brand-purple border border-brand-purple/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Área Restrita do Administrador
              </span>
              <span className="text-xs text-zinc-500 font-mono">Curadoria v3.1</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-zinc-900 dark:text-white tracking-tight mt-1.5">
              Gestão de Afiliados & Monetização
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              Catálogo curado com links diretos verificados (/dp/&lt;ASIN&gt;), bloqueio de buscas genéricas e métricas preservadas.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={refreshData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 text-zinc-700 dark:text-zinc-300 transition-colors shadow-sm dark:shadow-none"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Atualizar
            </button>

            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-brand-purple to-brand-cyan text-white shadow-md shadow-brand-purple/20 hover:brightness-110 transition-all"
            >
              <Plus className="w-4 h-4" />
              Novo Produto Curado
            </button>
          </div>
        </header>

        {/* Notificação Temporária */}
        {actionMessage && (
          <div className="p-3.5 rounded-xl bg-brand-purple/10 dark:bg-brand-purple/20 border border-brand-purple/30 dark:border-brand-purple/40 text-brand-purple dark:text-brand-cyan text-xs font-semibold flex items-center gap-2 animate-fadeIn">
            <Sparkles className="w-4 h-4 text-brand-purple dark:text-brand-cyan shrink-0" />
            {actionMessage}
          </div>
        )}

        {/* Status Oficial das Lojas Parceiras */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-emerald-500/30 shadow-sm dark:shadow-none relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">Loja Oficial Ativa</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40">
                <CheckCircle2 className="w-3 h-3" />
                Curadoria /dp/ Ativa
              </span>
            </div>
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mt-1">Amazon Brasil</h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Tag Vinculada:{" "}
              <code className="text-cyan-700 dark:text-brand-cyan font-bold bg-zinc-100 dark:bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">
                {AMAZON_DEFAULT_TAG}
              </code>
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">Parceiro Pendente</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700">
                <XCircle className="w-3 h-3" />
                Inativo
              </span>
            </div>
            <h3 className="text-lg font-black text-zinc-700 dark:text-zinc-300 mt-1">KaBuM!</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Aguardando aprovação no programa de associados.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">Parceiro Pendente</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700">
                <XCircle className="w-3 h-3" />
                Inativo
              </span>
            </div>
            <h3 className="text-lg font-black text-zinc-700 dark:text-zinc-300 mt-1">Nuuvem Games</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Aguardando aprovação no programa de associados.
            </p>
          </div>
        </section>

        {/* Cards de Métricas / KPIs */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400 text-xs font-bold">
              <span>Total no Catálogo</span>
              <Layers className="w-4 h-4 text-brand-purple" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-white mt-2">
              {kpis.total_products}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400 text-xs font-bold">
              <span>Produtos Ativos</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
              {kpis.active_products}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400 text-xs font-bold">
              <span>Pausados / Legado</span>
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 mt-2">
              {kpis.inactive_products}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400 text-xs font-bold">
              <span>Cliques Gerados</span>
              <MousePointerClick className="w-4 h-4 text-cyan-600 dark:text-brand-cyan" />
            </div>
            <div className="text-2xl sm:text-3xl font-black text-cyan-700 dark:text-brand-cyan mt-2">
              {kpis.total_clicks}
            </div>
          </div>
        </section>

        {/* Barra de Filtros e Busca */}
        <section className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-zinc-900/90 p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Buscar por produto, ASIN ou keyword..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl pl-9 pr-4 py-2 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-brand-purple"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 font-semibold focus:outline-none focus:border-brand-purple"
            >
              <option value="curated">Curados Ativos (/dp/)</option>
              <option value="paused">Pausados / Legado</option>
              <option value="all">Todos ({products.length})</option>
            </select>

            <select
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-brand-purple"
            >
              <option value="all">Todas as Lojas</option>
              <option value="Amazon Brasil">Amazon Brasil</option>
              <option value="KaBuM!">KaBuM!</option>
              <option value="Nuuvem">Nuuvem</option>
            </select>
          </div>
        </section>

        {/* Tabela Interativa de Produtos */}
        <section className="bg-white dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 uppercase tracking-wider font-bold border-b border-zinc-200 dark:border-zinc-800 text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">Produto</th>
                  <th className="py-3.5 px-3">Tipo de Link / ASIN</th>
                  <th className="py-3.5 px-3">Categoria</th>
                  <th className="py-3.5 px-3">Preço Ref.</th>
                  <th className="py-3.5 px-3 text-center">Cliques</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Ações</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/60">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-zinc-500 text-xs">
                      Nenhum produto encontrado com os filtros atuais.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((product) => {
                    const asin = extractAmazonAsin(product.affiliate_url);
                    const isSearch = isAmazonSearchUrl(product.affiliate_url);
                    const isDead = asin ? DEAD_AMAZON_ASINS.includes(asin) : false;

                    return (
                      <tr
                        key={product.id}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors group"
                      >
                        {/* Título e Capa */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-950 shrink-0 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
                              {product.image_url ? (
                                <Image
                                  src={product.image_url}
                                  alt={product.title}
                                  fill
                                  sizes="44px"
                                  className="object-cover"
                                />
                              ) : (
                                <ShoppingBag className="w-5 h-5 text-zinc-400 dark:text-zinc-600" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-zinc-900 dark:text-white group-hover:text-brand-purple dark:group-hover:text-brand-cyan transition-colors line-clamp-1 max-w-xs sm:max-w-sm">
                                {product.title}
                              </div>
                              <div className="text-[10px] text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                                {product.store_name} • Keywords:{" "}
                                {product.keywords.slice(0, 3).join(", ")}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Tipo de Link / ASIN */}
                        <td className="py-3.5 px-3">
                          {product.store_name === "Amazon Brasil" ? (
                            isSearch ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                <AlertTriangle className="w-3 h-3" />
                                Busca Genérica (Legado)
                              </span>
                            ) : asin ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] font-bold border ${
                                  isDead
                                    ? "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30"
                                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                                }`}
                              >
                                ASIN: {asin}
                                {isDead ? " (Indisponível)" : ""}
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                                URL Externa
                              </span>
                            )
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                              {product.store_name}
                            </span>
                          )}
                        </td>

                        {/* Categoria */}
                        <td className="py-3.5 px-3 text-zinc-700 dark:text-zinc-300 font-medium">
                          {product.category}
                        </td>

                        {/* Preço Estimado */}
                        <td className="py-3.5 px-3 font-semibold text-emerald-600 dark:text-emerald-400">
                          {product.price_estimate
                            ? `R$ ${product.price_estimate.toLocaleString("pt-BR", {
                                minimumFractionDigits: 2,
                              })}`
                            : "—"}
                        </td>

                        {/* Cliques */}
                        <td className="py-3.5 px-3 text-center">
                          <span className="font-mono font-bold text-cyan-700 dark:text-brand-cyan bg-zinc-100 dark:bg-zinc-950 px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">
                            {product.clicks_count || 0}
                          </span>
                        </td>

                        {/* Toggle de Ativação Liga/Desliga */}
                        <td className="py-3.5 px-4 text-center">
                          <button
                            onClick={() =>
                              handleToggleActive(product.id, product.is_active)
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider transition-all ${
                              product.is_active
                                ? "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 dark:border-emerald-500/40 hover:bg-emerald-500/25 dark:hover:bg-emerald-500/30"
                                : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-300"
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                product.is_active
                                  ? "bg-emerald-500 dark:bg-emerald-400 animate-pulse"
                                  : "bg-zinc-400 dark:bg-zinc-600"
                              }`}
                            />
                            {product.is_active ? "Ativo" : "Pausado"}
                          </button>
                        </td>

                        {/* Ações */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openEditModal(product)}
                              className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-brand-cyan/20 dark:hover:bg-brand-cyan/30 transition-colors"
                              title="Editar Produto / Trocar ASIN"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <a
                              href={product.affiliate_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors"
                              title="Ver na Amazon (Conferir Estoque)"
                            >
                              <Store className="w-3.5 h-3.5" />
                            </a>

                            <a
                              href={`/api/out/${encodeURIComponent(product.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-white hover:bg-brand-purple transition-colors"
                              title="Testar Redirecionamento /api/out"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>

                            <button
                              onClick={() => handleDelete(product.id, product.title)}
                              className="p-1.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors"
                              title="Excluir Produto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Modal de Cadastro / Edição de Produto Curado */}
        {modalMode && (
          <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-zinc-900 border border-brand-purple/40 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <h3 className="text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">
                  {modalMode === "edit" ? (
                    <Pencil className="w-5 h-5 text-cyan-600 dark:text-brand-cyan" />
                  ) : (
                    <Plus className="w-5 h-5 text-cyan-600 dark:text-brand-cyan" />
                  )}
                  {modalMode === "edit"
                    ? "Editar Produto Afiliado"
                    : "Cadastrar Produto Curado"}
                </h3>
                <button
                  onClick={() => {
                    setModalError(null);
                    setModalMode(null);
                  }}
                  className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitForm} className="space-y-3.5 text-xs">
                <div>
                  <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                    Nome Oficial do Produto *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Console PlayStation 5 Slim Digital 825GB — Pacote ASTRO BOT"
                    value={formState.title}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                      Loja Parceira *
                    </label>
                    <select
                      value={formState.store_name}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, store_name: e.target.value }))
                      }
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                    >
                      <option value="Amazon Brasil">Amazon Brasil (Ativo)</option>
                      <option value="KaBuM!">KaBuM! (Pendente)</option>
                      <option value="Nuuvem">Nuuvem (Pendente)</option>
                      <option value="Mercado Livre">Mercado Livre</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                      Categoria *
                    </label>
                    <select
                      value={formState.category}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, category: e.target.value }))
                      }
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                    >
                      <option value="Jogo">Jogo</option>
                      <option value="Console">Console</option>
                      <option value="Hardware">Hardware</option>
                      <option value="Acessórios">Acessórios</option>
                      <option value="PC">PC</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                    {formState.store_name === "Amazon Brasil"
                      ? "ASIN (10 dígitos) ou URL Direta /dp/<ASIN> *"
                      : "URL com Tag de Afiliado *"}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={
                      formState.store_name === "Amazon Brasil"
                        ? "Ex: B0FPGF9J2J ou https://www.amazon.com.br/dp/B0FPGF9J2J"
                        : "https://..."
                    }
                    value={formState.affiliate_url}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, affiliate_url: e.target.value }))
                    }
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple font-mono"
                  />

                  {amazonUrlInputIsSearch && (
                    <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Links de busca (/s?k=...) são bloqueados. Cole o link direto da página do produto (/dp/ASIN) ou apenas o ASIN.
                    </p>
                  )}

                  {amazonCanonicalPreview && (
                    <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 break-all">
                      URL Canônica: <code>{amazonCanonicalPreview}</code>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                    Palavras-chave para Match no Texto (separadas por vírgula) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: ps5, playstation 5, ps5 slim"
                    value={formState.keywords}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, keywords: e.target.value }))
                    }
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                      Preço de Referência (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Ex: 4599.00"
                      value={formState.price_estimate}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          price_estimate: e.target.value,
                        }))
                      }
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 dark:text-zinc-300 font-bold mb-1">
                      URL da Imagem (m.media-amazon.com)
                    </label>
                    <input
                      type="url"
                      placeholder="https://m.media-amazon.com/images/I/..."
                      value={formState.image_url}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, image_url: e.target.value }))
                      }
                      className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="product-is-active"
                    type="checkbox"
                    checked={formState.is_active}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, is_active: e.target.checked }))
                    }
                    className="rounded border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-brand-purple focus:ring-brand-purple"
                  />
                  <label htmlFor="product-is-active" className="text-zinc-700 dark:text-zinc-300 font-semibold">
                    Manter produto ativo no portal
                  </label>
                </div>

                {modalError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 text-xs flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setModalMode(null);
                    }}
                    className="px-4 py-2 rounded-xl text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl font-bold bg-gradient-to-r from-brand-purple to-brand-cyan text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {submitting
                      ? "Salvando..."
                      : modalMode === "edit"
                      ? "Salvar Alterações"
                      : "Cadastrar Oferta"}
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
