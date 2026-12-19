"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Rss,
  Headphones,
  ExternalLink,
} from "lucide-react";
import { formatPodcastDuration } from "@/lib/data/podcast";

export interface PodcastAudioPlayerProps {
  title: string;
  episodeNumber: number;
  audioUrl: string;
  durationSeconds: number;
  slug?: string;
  spotifyUrl?: string | null;
  rssUrl?: string;
  variant?: "full" | "compact";
  className?: string;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

export function PodcastAudioPlayer({
  title,
  episodeNumber,
  audioUrl,
  durationSeconds,
  slug,
  spotifyUrl,
  rssUrl = "/podcast.xml",
  variant = "full",
  className = "",
}: PodcastAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSeconds || 0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const playbackRate = SPEED_OPTIONS[speedIndex];
  const safeSpotifyUrl =
    spotifyUrl && /^https:\/\/open\.spotify\.com\//i.test(spotifyUrl) ? spotifyUrl : null;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setErrorMsg(null);

    try {
      if (audio.paused) {
        await audio.play();
      } else {
        audio.pause();
      }
    } catch {
      setErrorMsg("Não foi possível iniciar o áudio neste navegador. Tente novamente.");
      setIsPlaying(false);
    }
  };

  const skipBy = (deltaSeconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const max = duration || durationSeconds || 0;
    const next = Math.max(0, Math.min(max > 0 ? max : Number.MAX_SAFE_INTEGER, audio.currentTime + deltaSeconds));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    const target = Number.parseFloat(e.target.value);
    if (!Number.isFinite(target)) return;
    if (audio) audio.currentTime = target;
    setCurrentTime(target);
  };

  const cycleSpeed = () => {
    setSpeedIndex((prev) => (prev + 1) % SPEED_OPTIONS.length);
  };

  const effectiveDuration = Math.max(1, duration || durationSeconds || 1);
  const progressPercent = Math.min(100, (currentTime / effectiveDuration) * 100);

  if (variant === "compact") {
    return (
      <div
        className={`rounded-2xl border border-[#1DB954]/30 bg-gradient-to-br from-[#1DB954]/10 via-white to-brand-purple/5 dark:from-[#1DB954]/15 dark:via-gamer-900 dark:to-brand-purple/10 p-4 shadow-sm space-y-3 ${className}`}
      >
        <audio
          ref={audioRef}
          preload="none"
          src={audioUrl}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
              setDuration(Math.round(e.currentTarget.duration));
            }
          }}
        />

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? `Pausar episódio ${episodeNumber}` : `Ouvir episódio ${episodeNumber}`}
              className="w-10 h-10 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-sm cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-[#1DB954] flex items-center gap-1">
                <Headphones className="w-3 h-3 shrink-0" />
                Ep. #{episodeNumber} • {formatPodcastDuration(effectiveDuration, "clock")}
              </div>
              <Link
                href={slug ? `/podcast/${slug}` : "/podcast"}
                className="text-xs font-bold text-zinc-900 dark:text-white line-clamp-2 hover:text-brand-purple transition-colors leading-snug"
              >
                {title}
              </Link>
            </div>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={effectiveDuration}
          step={1}
          value={Math.min(currentTime, effectiveDuration)}
          onChange={handleSeek}
          aria-label="Progresso do episódio"
          className="w-full h-1.5 rounded-lg appearance-none bg-zinc-300 dark:bg-gamer-700 accent-[#1DB954] cursor-pointer"
        />

        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="tabular-nums">
            {formatPodcastDuration(currentTime, "clock")} / {formatPodcastDuration(effectiveDuration, "clock")}
          </span>
          <div className="flex items-center gap-2">
            {safeSpotifyUrl && (
              <a
                href={safeSpotifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-700 dark:text-[#1DB954] hover:underline"
              >
                Spotify
              </a>
            )}
            <Link href="/podcast" className="font-semibold hover:text-brand-purple transition-colors">
              Todos →
            </Link>
          </div>
        </div>

        {errorMsg && <p className="text-[11px] text-rose-500">{errorMsg}</p>}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 p-5 sm:p-6 shadow-md space-y-4 ${className}`}
    >
      <audio
        ref={audioRef}
        preload="metadata"
        src={audioUrl}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(Math.round(e.currentTarget.duration));
          }
        }}
        onError={() => {
          setErrorMsg("Arquivo de áudio temporariamente indisponível.");
          setIsPlaying(false);
        }}
      />

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? `Pausar episódio ${episodeNumber}` : `Reproduzir episódio ${episodeNumber}`}
          className="w-14 h-14 rounded-2xl bg-[#1DB954] hover:bg-[#1ed760] text-black flex items-center justify-center shrink-0 transition-all active:scale-95 shadow-lg shadow-[#1DB954]/20 cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="w-6 h-6 fill-current" />
          ) : (
            <Play className="w-6 h-6 fill-current ml-0.5" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-[#1DB954] flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5 shrink-0" />
            <span>Episódio #{episodeNumber}</span>
          </div>
          <h3 className="font-bold text-base sm:text-lg text-zinc-900 dark:text-white leading-snug line-clamp-2">
            {title}
          </h3>
        </div>
      </div>

      {/* Barra de progresso */}
      <div className="space-y-1.5">
        <div className="relative flex items-center">
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={1}
            value={Math.min(currentTime, effectiveDuration)}
            onChange={handleSeek}
            aria-label="Posição da reprodução do podcast"
            style={{
              background: `linear-gradient(to right, #1DB954 ${progressPercent}%, rgba(113,113,122,0.3) ${progressPercent}%)`,
            }}
            className="w-full h-2 rounded-full appearance-none accent-[#1DB954] cursor-pointer"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          <span>{formatPodcastDuration(currentTime, "clock")}</span>
          <span>{formatPodcastDuration(effectiveDuration, "clock")}</span>
        </div>
      </div>

      {/* Controles secundários e links */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => skipBy(-15)}
            aria-label="Voltar 15 segundos"
            title="Voltar 15s"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-gamer-700 text-zinc-700 dark:text-zinc-300 hover:border-brand-purple/50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>15s</span>
          </button>

          <button
            type="button"
            onClick={() => skipBy(15)}
            aria-label="Avançar 15 segundos"
            title="Avançar 15s"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-gamer-700 text-zinc-700 dark:text-zinc-300 hover:border-brand-purple/50 transition-colors cursor-pointer"
          >
            <span>15s</span>
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Velocidade de reprodução: ${playbackRate}x`}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold tabular-nums border border-zinc-200 dark:border-gamer-700 text-zinc-700 dark:text-zinc-300 hover:border-brand-purple/50 transition-colors cursor-pointer"
          >
            {playbackRate}x
          </button>
        </div>

        <div className="flex items-center gap-2">
          {safeSpotifyUrl && (
            <a
              href={safeSpotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1DB954] hover:bg-[#1ed760] text-black transition-colors"
            >
              <span>Ouvir no Spotify</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <a
            href={rssUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-gamer-700 text-zinc-700 dark:text-zinc-300 hover:border-orange-500/60 hover:text-orange-500 transition-colors"
          >
            <Rss className="w-3.5 h-3.5" />
            <span>RSS</span>
          </a>
        </div>
      </div>

      {errorMsg && <p className="text-xs text-rose-500">{errorMsg}</p>}
    </div>
  );
}
