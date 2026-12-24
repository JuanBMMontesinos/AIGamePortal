"use client";

import React, { useState } from "react";
import {
  FileText,
  Search,
  CheckCircle2,
  Archive,
  Clock,
  Pencil,
  ExternalLink,
  RefreshCw,
  Eye,
  Code2,
  Wand2,
  X,
  AlertCircle,
  Image as ImageIcon,
  Sparkles,
  ImageDown,
} from "lucide-react";
import type {
  AdminPostListItem,
  AdminPostsKpis,
  AdminPostsListResult,
  AdminPostStatusFilter,
} from "@/lib/data/posts-admin";
import { MarkdownContent } from "@/components/markdown-content";
import { normalizeEscapedMarkdown } from "@/lib/utils/markdown-sanitizer";

interface AdminPostsViewProps {
  initialData: AdminPostsListResult;
}

export function AdminPostsView({ initialData }: AdminPostsViewProps) {
  const [posts, setPosts] = useState<AdminPostListItem[]>(initialData.posts);
  const [kpis, setKpis] = useState<AdminPostsKpis>(initialData.kpis);
  const [page, setPage] = useState<number>(initialData.page);
  const [totalPages, setTotalPages] = useState<number>(initialData.totalPages);
  const [total, setTotal] = useState<number>(initialData.total);
  const [statusFilter, setStatusFilter] = useState<AdminPostStatusFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<AdminPostListItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editExcerpt, setEditExcerpt] = useState("");
  const [editTldr, setEditTldr] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editCoverUrl, setEditCoverUrl] = useState("");
  const [editCoverSource, setEditCoverSource] = useState<string | null>(null);
  const [resolvingCoverMode, setResolvingCoverMode] = useState<"official" | "ai" | null>(null);
  const [editStatus, setEditStatus] = useState<"draft" | "published" | "archived">("published");
  const [previewMode, setPreviewMode] = useState<"edit" | "preview">("edit");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchPosts = async (
    nextStatus: AdminPostStatusFilter = statusFilter,
    nextSearch: string = search,
    nextPage: number = page
  ) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: nextStatus,
        page: String(nextPage),
        limit: "20",
      });
      if (nextSearch.trim()) params.set("q", nextSearch.trim());
      const res = await fetch(`/api/admin/posts?${params.toString()}`);
      if (!res.ok) {
        notify("Erro ao atualizar lista de matérias.");
        return;
      }
      const data = (await res.json()) as AdminPostsListResult;
      setPosts(data.posts);
      setKpis(data.kpis);
      setPage(data.page);
      setTotalPages(data.totalPages);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  };

  const openEditor = (post: AdminPostListItem) => {
    setEditingPost(post);
    setEditTitle(post.title);
    setEditExcerpt(post.excerpt || "");
    setEditTldr(post.tldr.join("\n"));
    setEditContent(post.content);
    setEditCoverUrl(post.cover_image_url || "");
    setEditCoverSource(post.cover_source || null);
    setResolvingCoverMode(null);
    setEditStatus(post.status);
    setPreviewMode("edit");
    setModalError(null);
  };

  const handleResolveCover = async (mode: "official" | "ai") => {
    if (!editingPost) return;
    setResolvingCoverMode(mode);
    setModalError(null);
    try {
      const res = await fetch("/api/admin/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "resolve_cover",
          id: editingPost.id,
          mode,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.post) {
        setModalError(json.error || "Falha ao resolver capa da matéria.");
        return;
      }
      setEditCoverUrl(json.post.cover_image_url || "");
      setEditCoverSource(json.post.cover_source || json.source || null);
      setEditingPost(json.post);
      notify(
        mode === "ai"
          ? `Capa editorial gerada via Nano Banana (${json.modelUsed || "IA"}) e cache revalidado!`
          : `Artwork oficial (${json.source || "oficial"}) aplicada e cache revalidado!`
      );
      await fetchPosts(statusFilter, search, page);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Erro de rede ao resolver capa.");
    } finally {
      setResolvingCoverMode(null);
    }
  };

  const handleQuickStatus = async (
    post: AdminPostListItem,
    nextStatus: "published" | "archived" | "draft"
  ) => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/posts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: post.id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify(json.error || "Falha ao alterar status da matéria.");
        return;
      }
      notify(`Matéria "${post.title.slice(0, 40)}..." atualizada para ${nextStatus}.`);
      await fetchPosts(statusFilter, search, page);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost) return;
    setSaving(true);
    setModalError(null);

    try {
      const res = await fetch("/api/admin/posts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingPost.id,
          title: editTitle,
          excerpt: editExcerpt || null,
          tldr: editTldr
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean),
          content: editContent,
          cover_image_url: editCoverUrl.trim() || undefined,
          status: editStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setModalError(json.error || "Falha ao salvar alterações.");
        return;
      }
      setEditingPost(null);
      notify("Matéria salva e cache revalidado.");
      await fetchPosts(statusFilter, search, page);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : "Erro de rede ao salvar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-brand-purple" />
            <span>Revisão Editorial de Matérias</span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            Aprove rascunhos, corrija títulos/TL;DR/Markdown e arquive matérias fora do padrão.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchPosts(statusFilter, search, page)}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
          {toast}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Publicadas</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {kpis.published}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Rascunhos (Revisão)</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {kpis.draft}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Arquivadas</div>
          <div className="text-2xl font-black text-zinc-600 dark:text-zinc-400 mt-1">
            {kpis.archived}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Publicadas Hoje (BRT)</div>
          <div className="text-2xl font-black text-brand-purple mt-1">
            {kpis.published_today}
          </div>
        </div>
      </div>

      {/* Filtros & Busca */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-wrap gap-1.5">
          {(["all", "draft", "published", "archived"] as AdminPostStatusFilter[]).map((st) => {
            const labels: Record<AdminPostStatusFilter, string> = {
              all: "Todas",
              draft: "Rascunhos",
              published: "Publicadas",
              archived: "Arquivadas",
            };
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  fetchPosts(st, search, 1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-brand-purple text-white"
                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                }`}
              >
                {labels[st]}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchPosts(statusFilter, search, 1);
          }}
          className="flex items-center gap-2 flex-1 md:max-w-sm"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título ou slug..."
              className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl pl-8 pr-3 py-2 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-brand-purple text-white text-xs font-bold cursor-pointer"
          >
            Filtrar
          </button>
        </form>
      </div>

      {/* Lista de Matérias */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-zinc-500 dark:text-zinc-400 text-[11px] uppercase">
                <th className="px-4 py-3">Matéria</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Fonte</th>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {posts.map((post) => {
                const hasSyntaxDefect =
                  post.content.includes("\\n") || /[^\n#]\s+#{2,6}\s/.test(post.content);
                const isUnsplashFallback = Boolean(
                  post.cover_image_url && post.cover_image_url.includes("images.unsplash.com")
                );
                const coverBadge =
                  post.cover_source === "ai_generated"
                    ? { label: "Nano Banana IA", cls: "bg-brand-purple/15 text-brand-purple" }
                    : post.cover_source === "rawg" || post.cover_source === "steam" || post.cover_source === "press_kit" || post.cover_source === "hub"
                    ? { label: `Oficial (${post.cover_source})`, cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" }
                    : post.cover_source === "manual"
                    ? { label: "Manual", cls: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400" }
                    : isUnsplashFallback
                    ? { label: "Fallback Unsplash", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400" }
                    : null;
                return (
                  <tr key={post.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-3 max-w-md">
                      <div className="flex items-start gap-3">
                        <div className="w-20 aspect-[16/9] rounded-lg overflow-hidden bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0 mt-0.5 flex items-center justify-center">
                          {post.cover_image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={post.cover_image_url}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-zinc-600" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-zinc-900 dark:text-white line-clamp-2">
                            {post.title}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>/noticias/{post.slug}</span>
                            {coverBadge && (
                              <span className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${coverBadge.cls}`}>
                                {coverBadge.label}
                              </span>
                            )}
                            {hasSyntaxDefect && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 font-bold text-[10px]">
                                Markdown precisa revisão
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {post.status === "published" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" /> Publicada
                        </span>
                      )}
                      {post.status === "draft" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                          <Clock className="w-3 h-3" /> Rascunho
                        </span>
                      )}
                      {post.status === "archived" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700">
                          <Archive className="w-3 h-3" /> Arquivada
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {post.source_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500 whitespace-nowrap">
                      {new Date(post.published_at).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditor(post)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-brand-purple/10 text-brand-purple hover:bg-brand-purple hover:text-white transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Editar
                        </button>
                        {post.status !== "published" ? (
                          <button
                            type="button"
                            onClick={() => handleQuickStatus(post, "published")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Publicar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleQuickStatus(post, "archived")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <Archive className="w-3 h-3" /> Arquivar
                          </button>
                        )}
                        {post.status === "published" && (
                          <a
                            href={`/noticias/${post.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-brand-cyan"
                            title="Abrir matéria no portal"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {posts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">
                    Nenhuma matéria encontrada para os filtros selecionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
            <span>
              Página {page} de {totalPages} ({total} matérias)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => fetchPosts(statusFilter, search, page - 1)}
                className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => fetchPosts(statusFilter, search, page + 1)}
                className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Edição / Revisão */}
      {editingPost && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-3">
              <h2 className="text-lg font-black text-zinc-900 dark:text-white">
                Editar & Revisar Matéria
              </h2>
              <button
                type="button"
                onClick={() => setEditingPost(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">
                    Título
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as "published" | "draft" | "archived")
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  >
                    <option value="published">Publicada</option>
                    <option value="draft">Rascunho</option>
                    <option value="archived">Arquivada</option>
                  </select>
                </div>
              </div>

              {/* Capa Editorial */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-brand-purple" />
                    <span>Capa Editorial</span>
                    {editCoverSource && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-purple/15 text-brand-purple">
                        {editCoverSource}
                      </span>
                    )}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={resolvingCoverMode !== null}
                      onClick={() => handleResolveCover("official")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      <ImageDown className="w-3.5 h-3.5" />
                      <span>
                        {resolvingCoverMode === "official"
                          ? "Buscando..."
                          : "Buscar Artwork Oficial"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={resolvingCoverMode !== null}
                      onClick={() => handleResolveCover("ai")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-brand-purple/15 text-brand-purple border border-brand-purple/30 hover:bg-brand-purple hover:text-white disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {resolvingCoverMode === "ai"
                          ? "Gerando com Nano Banana..."
                          : "Gerar Capa com Nano Banana (IA)"}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div className="aspect-[16/9] rounded-xl overflow-hidden bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
                    {editCoverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={editCoverUrl}
                        alt="Preview da capa editorial"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-zinc-600" />
                    )}
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <input
                      type="url"
                      value={editCoverUrl}
                      onChange={(e) => setEditCoverUrl(e.target.value)}
                      placeholder="https://media.madebyaigames.work/covers/..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-white"
                    />
                    <p className="text-[11px] text-zinc-500">
                      Aceita apenas domínios seguros da allowlist (R2 próprio, Steam, RAWG, press kits oficiais ou Unsplash). Hotlinks de imprensa terceira são bloqueados automaticamente.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">
                  Resumo (Excerpt)
                </label>
                <textarea
                  rows={2}
                  value={editExcerpt}
                  onChange={(e) => setEditExcerpt(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm text-zinc-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">
                  TL;DR (1 tópico por linha)
                </label>
                <textarea
                  rows={4}
                  value={editTldr}
                  onChange={(e) => setEditTldr(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm text-zinc-900 dark:text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
                    Corpo (Markdown)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditContent(normalizeEscapedMarkdown(editContent))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" /> Limpar \\n / ##
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode(previewMode === "edit" ? "preview" : "edit")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                    >
                      {previewMode === "edit" ? (
                        <>
                          <Eye className="w-3 h-3" /> Preview
                        </>
                      ) : (
                        <>
                          <Code2 className="w-3 h-3" /> Editor
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {previewMode === "edit" ? (
                  <textarea
                    rows={12}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono text-xs text-zinc-900 dark:text-white"
                  />
                ) : (
                  <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 max-h-96 overflow-y-auto">
                    <MarkdownContent content={normalizeEscapedMarkdown(editContent)} />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setEditingPost(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-brand-purple text-white shadow-neon-purple disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Salvando..." : "Salvar Alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
