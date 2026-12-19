"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Headphones,
  CheckCircle2,
  AlertTriangle,
  Copy,
  ExternalLink,
  Trash2,
  Save,
  Rss,
  Mic,
  HardDrive,
} from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import type { PodcastEpisode, PodcastEpisodeStatus, PodcastSettings } from "@/types/database";
import type { PodcastAdminKPIs } from "@/lib/data/podcast-admin";
import { formatPodcastDuration } from "@/lib/data/podcast";

interface AdminPodcastViewProps {
  initialSettings: PodcastSettings;
  initialKpis: PodcastAdminKPIs;
  initialEpisodes: PodcastEpisode[];
}

export function AdminPodcastView({
  initialSettings,
  initialKpis,
  initialEpisodes,
}: AdminPodcastViewProps) {
  const [settings, setSettings] = useState<PodcastSettings>(initialSettings);
  const [kpis, setKpis] = useState<PodcastAdminKPIs>(initialKpis);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>(initialEpisodes);

  const [isEnabled, setIsEnabled] = useState(initialSettings.is_enabled);
  const [disabledReason, setDisabledReason] = useState(initialSettings.disabled_reason || "");
  const [publishMode, setPublishMode] = useState<"published" | "draft">(
    initialSettings.publish_mode === "draft" ? "draft" : "published"
  );
  const [autoPostSocials, setAutoPostSocials] = useState(
    initialSettings.auto_post_socials !== false
  );
  const [showTitle, setShowTitle] = useState(initialSettings.show_title);
  const [showDescription, setShowDescription] = useState(initialSettings.show_description);
  const [ownerEmail, setOwnerEmail] = useState(initialSettings.owner_email);
  const [spotifyShowUrl, setSpotifyShowUrl] = useState(initialSettings.spotify_show_url || "");
  const [coverImageUrl, setCoverImageUrl] = useState(initialSettings.cover_image_url || "");
  const [hostAName, setHostAName] = useState(initialSettings.host_a_name);
  const [hostAVoice, setHostAVoice] = useState(initialSettings.host_a_voice);
  const [hostBName, setHostBName] = useState(initialSettings.host_b_name);
  const [hostBVoice, setHostBVoice] = useState(initialSettings.host_b_voice);
  const [minArticles, setMinArticles] = useState(initialSettings.min_articles);
  const [maxArticles, setMaxArticles] = useState(initialSettings.max_articles);
  const [targetDuration, setTargetDuration] = useState(initialSettings.target_duration_minutes);

  const [saving, setSaving] = useState(false);
  const [busyEpisodeId, setBusyEpisodeId] = useState<string | null>(null);
  const [spotifyLinkDrafts, setSpotifyLinkDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleCopyRss = async () => {
    try {
      await navigator.clipboard.writeText(kpis.rssUrl);
      setFeedback({ type: "success", text: `Feed RSS copiado: ${kpis.rssUrl}` });
    } catch {
      setFeedback({ type: "error", text: "Não foi possível copiar automaticamente." });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/podcast", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_enabled: isEnabled,
          disabled_reason: disabledReason.trim() || null,
          publish_mode: publishMode,
          auto_post_socials: autoPostSocials,
          show_title: showTitle,
          show_description: showDescription,
          owner_email: ownerEmail,
          spotify_show_url: spotifyShowUrl.trim() || null,
          cover_image_url: coverImageUrl.trim() || null,
          host_a_name: hostAName,
          host_a_voice: hostAVoice,
          host_b_name: hostBName,
          host_b_voice: hostBVoice,
          min_articles: Number(minArticles),
          max_articles: Number(maxArticles),
          target_duration_minutes: Number(targetDuration),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Falha ao salvar configurações." });
        return;
      }
      setSettings(data.settings);
      if (data.kpis) setKpis(data.kpis);
      setFeedback({ type: "success", text: "Configurações do podcast salvas com sucesso." });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Erro de rede ao salvar." });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEpisode = async (
    episodeId: string,
    payload: { status?: PodcastEpisodeStatus; spotify_episode_url?: string | null }
  ) => {
    setBusyEpisodeId(episodeId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/podcast", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ episodeId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Falha ao atualizar episódio." });
        return;
      }
      setEpisodes((prev) => prev.map((ep) => (ep.id === episodeId ? data.episode : ep)));
      setFeedback({ type: "success", text: "Episódio atualizado e cache RSS revalidado." });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Erro de rede." });
    } finally {
      setBusyEpisodeId(null);
    }
  };

  const handleDeleteEpisode = async (ep: PodcastEpisode) => {
    if (!window.confirm(`Excluir Ep. #${ep.episode_number} ("${ep.title}") e remover o MP3 do R2?`)) {
      return;
    }
    setBusyEpisodeId(ep.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/podcast?id=${encodeURIComponent(ep.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Falha ao excluir episódio." });
        return;
      }
      setEpisodes((prev) => prev.filter((item) => item.id !== ep.id));
      setFeedback({
        type: "success",
        text: data.r2Deleted
          ? `Episódio #${ep.episode_number} e MP3 no R2 removidos.`
          : `Episódio #${ep.episode_number} removido do banco.`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Erro de rede ao excluir." });
    } finally {
      setBusyEpisodeId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <AdminNav />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-zinc-900 dark:text-white flex items-center gap-2.5">
            <Headphones className="w-6 h-6 text-[#1DB954]" />
            Boletim Diário em Podcast (Spotify RSS + R2)
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Gerenciamento do pipeline diário às 19:00 BRT, vozes multi-speaker (<code>gemini-3.8-flash-tts</code>) e feed RSS oficial.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyRss}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#1DB954]/60 transition-colors cursor-pointer"
          >
            <Rss className="w-4 h-4 text-orange-500" />
            <span>Copiar Feed RSS</span>
            <Copy className="w-3.5 h-3.5" />
          </button>
          <Link
            href="/podcast"
            target="_blank"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[#1DB954] text-black hover:opacity-90 transition-opacity"
          >
            <span>Abrir /podcast</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {kpis.serverConfigError && (
        <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-sm flex items-start gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{kpis.serverConfigError}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            feedback.type === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="text-xs text-zinc-500 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" /> Status do Pipeline
          </div>
          <div className="mt-1.5 text-lg font-bold text-zinc-900 dark:text-white">
            {settings.is_enabled ? "Ativo (19:00 BRT)" : "Pausado"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 truncate">
            Último: {kpis.lastGenerationStatus}
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="text-xs text-zinc-500 flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5" /> Cloudflare R2
          </div>
          <div className="mt-1.5 text-lg font-bold text-zinc-900 dark:text-white">
            {kpis.isR2Configured ? "Configurado" : "Pendente"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 truncate">
            {kpis.isR2Configured
              ? kpis.r2BucketName
              : `Faltando: ${[...kpis.r2MissingFields, ...kpis.r2InvalidFields].join(", ")}`}
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="text-xs text-zinc-500">Episódios</div>
          <div className="mt-1.5 text-lg font-bold text-zinc-900 dark:text-white">
            {kpis.publishedEpisodes} publicados / {kpis.draftEpisodes} rasc.
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">Total: {kpis.totalEpisodes}</div>
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="text-xs text-zinc-500">Duração Média</div>
          <div className="mt-1.5 text-lg font-bold text-zinc-900 dark:text-white">
            {formatPodcastDuration(kpis.averageDurationSeconds, "clock")}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 truncate">{kpis.rssUrl}</div>
        </div>
      </div>

      {/* Formulário de Configurações */}
      <form
        onSubmit={handleSaveSettings}
        className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
          <h2 className="font-bold text-base text-zinc-900 dark:text-white">
            Configurações do Programa & Automação
          </h2>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-brand-purple text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Salvando..." : "Salvar Configurações"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#1DB954]"
            />
            <div>
              <div className="text-xs font-bold text-zinc-900 dark:text-white">Chave Mestre Ativa</div>
              <div className="text-[11px] text-zinc-500">Habilita geração diária às 19:00 BRT</div>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPostSocials}
              onChange={(e) => setAutoPostSocials(e.target.checked)}
              className="w-4 h-4 accent-brand-purple"
            />
            <div>
              <div className="text-xs font-bold text-zinc-900 dark:text-white">Cross-Post Automático</div>
              <div className="text-[11px] text-zinc-500">Telegram, Discord, Facebook e X</div>
            </div>
          </label>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              Modo de Publicação
            </label>
            <select
              value={publishMode}
              onChange={(e) => setPublishMode(e.target.value as "published" | "draft")}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
            >
              <option value="published">Automático (Publica direto no RSS/Spotify)</option>
              <option value="draft">Rascunho (Aprovação manual antes do RSS)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Nome do Programa</label>
            <input
              type="text"
              value={showTitle}
              onChange={(e) => setShowTitle(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              URL Oficial no Spotify (Show)
            </label>
            <input
              type="url"
              placeholder="https://open.spotify.com/show/..."
              value={spotifyShowUrl}
              onChange={(e) => setSpotifyShowUrl(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              E-mail Proprietário (&lt;itunes:owner&gt;)
            </label>
            <input
              type="email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
              URL da Capa 3000×3000 (opcional)
            </label>
            <input
              type="text"
              placeholder="/podcast-cover.jpg"
              value={coverImageUrl}
              onChange={(e) => setCoverImageUrl(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Descrição do Programa (Spotify/RSS)</label>
          <textarea
            rows={2}
            value={showDescription}
            onChange={(e) => setShowDescription(e.target.value)}
            className="w-full p-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Apresentador A</label>
            <input
              type="text"
              value={hostAName}
              onChange={(e) => setHostAName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Voz A (Gemini TTS)</label>
            <input
              type="text"
              value={hostAVoice}
              onChange={(e) => setHostAVoice(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Apresentador B</label>
            <input
              type="text"
              value={hostBName}
              onChange={(e) => setHostBName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Voz B (Gemini TTS)</label>
            <input
              type="text"
              value={hostBVoice}
              onChange={(e) => setHostBVoice(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Mín. Matérias</label>
            <input
              type="number"
              min={1}
              max={5}
              value={minArticles}
              onChange={(e) => setMinArticles(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Máx. Matérias</label>
            <input
              type="number"
              min={2}
              max={10}
              value={maxArticles}
              onChange={(e) => setMaxArticles(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Duração-alvo (min)</label>
            <input
              type="number"
              min={3}
              max={12}
              value={targetDuration}
              onChange={(e) => setTargetDuration(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Motivo da pausa (se desligado)</label>
            <input
              type="text"
              value={disabledReason}
              onChange={(e) => setDisabledReason(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>
        </div>
      </form>

      {/* Instrução rápida Spotify RSS */}
      <div className="p-4 rounded-2xl border border-[#1DB954]/30 bg-[#1DB954]/5 text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
        <div className="font-bold text-zinc-900 dark:text-white">
          Vínculo único com o Spotify for Creators
        </div>
        <p>
          Assim que o primeiro episódio estiver publicado, cadastre <code className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800">{kpis.rssUrl}</code> em{" "}
          <strong>creators.spotify.com</strong> (opção &ldquo;Importar feed RSS&rdquo;). Todos os episódios futuros entrarão automaticamente no Spotify.
        </p>
        {kpis.lastGenerationLog && (
          <p className="text-[11px] text-zinc-500 pt-1">
            <strong>Último log:</strong> {kpis.lastGenerationLog}
          </p>
        )}
      </div>

      {/* Lista de episódios */}
      <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
        <h2 className="font-bold text-base text-zinc-900 dark:text-white">
          Episódios Gerados ({episodes.length})
        </h2>

        {episodes.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Nenhum episódio gerado ainda. Rode o workflow <code>cron-daily-podcast.yml</code> ou <code>npm run podcast:daily -- --dry-run</code>.
          </p>
        ) : (
          <div className="space-y-4">
            {episodes.map((ep) => {
              const linkDraft = spotifyLinkDrafts[ep.id] ?? ep.spotify_episode_url ?? "";
              return (
                <div
                  key={ep.id}
                  className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-brand-purple">
                          Ep. #{ep.episode_number}
                        </span>
                        <span className="text-[11px] text-zinc-500">{ep.edition_date}</span>
                        <span className="text-[11px] text-zinc-500">
                          {formatPodcastDuration(ep.duration_seconds, "clock")}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            ep.status === "published"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : ep.status === "draft"
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : "bg-zinc-500/15 text-zinc-500"
                          }`}
                        >
                          {ep.status}
                        </span>
                      </div>
                      <h3 className="font-bold text-sm text-zinc-900 dark:text-white mt-0.5">
                        {ep.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {ep.status !== "published" && (
                        <button
                          type="button"
                          disabled={busyEpisodeId === ep.id}
                          onClick={() => handleUpdateEpisode(ep.id, { status: "published" })}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                        >
                          Publicar
                        </button>
                      )}
                      {ep.status === "published" && (
                        <button
                          type="button"
                          disabled={busyEpisodeId === ep.id}
                          onClick={() => handleUpdateEpisode(ep.id, { status: "archived" })}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-zinc-300 dark:border-zinc-700 cursor-pointer disabled:opacity-50"
                        >
                          Arquivar
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyEpisodeId === ep.id}
                        onClick={() => handleDeleteEpisode(ep)}
                        aria-label={`Excluir episódio ${ep.episode_number}`}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <audio controls preload="none" src={ep.audio_url} className="w-full h-9" />

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      placeholder="Link direto do episódio no Spotify (opcional): https://open.spotify.com/episode/..."
                      value={linkDraft}
                      onChange={(e) =>
                        setSpotifyLinkDrafts((prev) => ({ ...prev, [ep.id]: e.target.value }))
                      }
                      className="flex-1 h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyEpisodeId === ep.id}
                      onClick={() =>
                        handleUpdateEpisode(ep.id, { spotify_episode_url: linkDraft.trim() || null })
                      }
                      className="px-3 h-9 rounded-lg text-xs font-semibold border border-zinc-300 dark:border-zinc-700 hover:border-[#1DB954] cursor-pointer disabled:opacity-50"
                    >
                      Salvar Link Spotify
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
