"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cookie, SlidersHorizontal, Check, X } from "lucide-react";
import {
  CONSENT_STORAGE_KEY,
  applyConsentModeUpdate,
} from "@/lib/config/consent";

interface CookieConsentState {
  version: number;
  essential: true;
  adsAndAnalytics: boolean;
  updatedAt: string;
}

export function CookieConsentBanner() {
  const pathname = usePathname();
  const isAdminRoute = Boolean(pathname?.startsWith("/admin"));

  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [adsAndAnalytics, setAdsAndAnalytics] = useState(true);

  const persistConsent = useCallback((allowAdsAndAnalytics: boolean) => {
    const payload: CookieConsentState = {
      version: 1,
      essential: true,
      adsAndAnalytics: allowAdsAndAnalytics,
      updatedAt: new Date().toISOString(),
    };

    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Silencioso caso storage esteja bloqueado pelo navegador
    }

    setAdsAndAnalytics(allowAdsAndAnalytics);
    applyConsentModeUpdate(allowAdsAndAnalytics);
    setVisible(false);
    setShowCustomize(false);
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<CookieConsentState>;
        const adsAllowed = Boolean(parsed?.adsAndAnalytics);
        setAdsAndAnalytics(adsAllowed);
        applyConsentModeUpdate(adsAllowed);
        setVisible(false);
      } else if (!isAdminRoute) {
        setVisible(true);
      }
    } catch {
      if (!isAdminRoute) {
        setVisible(true);
      }
    }

    const handleOpenPreferences = () => {
      if (isAdminRoute) return;
      setShowCustomize(true);
      setVisible(true);
    };

    window.addEventListener("open-cookie-preferences", handleOpenPreferences);
    return () => {
      window.removeEventListener("open-cookie-preferences", handleOpenPreferences);
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (!visible || isAdminRoute) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showCustomize) {
        setShowCustomize(false);
      } else {
        persistConsent(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [visible, isAdminRoute, showCustomize, persistConsent]);

  if (!visible || isAdminRoute) return null;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      className="fixed bottom-4 left-4 right-4 z-50 max-w-4xl mx-auto rounded-2xl border border-zinc-200 dark:border-gamer-700 bg-white/95 dark:bg-gamer-950/95 backdrop-blur-xl shadow-2xl p-4 sm:p-6 text-zinc-900 dark:text-zinc-100"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-purple/15 text-brand-purple border border-brand-purple/30 flex items-center justify-center shrink-0 mt-0.5">
              <Cookie className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <h2
                id="cookie-consent-title"
                className="text-sm sm:text-base font-black tracking-tight"
              >
                Sua privacidade e cookies no Made By AI Games
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Usamos armazenamento essencial para segurança e preferência de tema, e cookies de publicidade/analytics (Google AdSense) para sustentar o portal gratuitamente. Veja a{" "}
                <Link href="/privacidade" className="text-brand-purple hover:underline font-semibold">
                  Política de Privacidade
                </Link>{" "}
                e os{" "}
                <Link href="/termos" className="text-brand-purple hover:underline font-semibold">
                  Termos de Uso
                </Link>
                .
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => persistConsent(false)}
            aria-label="Manter apenas cookies essenciais"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-gamer-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showCustomize && (
          <div className="rounded-xl border border-zinc-200 dark:border-gamer-800 bg-zinc-50 dark:bg-gamer-900/80 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-bold text-zinc-900 dark:text-white">Cookies Essenciais</span>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Sempre ativos para segurança, sessão e tema claro/escuro.
                </p>
              </div>
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                Obrigatório
              </span>
            </div>

            <label className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-gamer-800 cursor-pointer">
              <div>
                <span className="font-bold text-zinc-900 dark:text-white">
                  Publicidade Personalizada & Analytics (AdSense)
                </span>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Permite anúncios relevantes em vez de anúncios não personalizados.
                </p>
              </div>
              <input
                type="checkbox"
                checked={adsAndAnalytics}
                onChange={(e) => setAdsAndAnalytics(e.target.checked)}
                className="w-4 h-4 accent-brand-purple cursor-pointer"
              />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowCustomize((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-100 dark:bg-gamer-850 hover:bg-zinc-200 dark:hover:bg-gamer-800 border border-zinc-200 dark:border-gamer-700 text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{showCustomize ? "Ocultar Opções" : "Personalizar"}</span>
          </button>

          <button
            type="button"
            onClick={() => persistConsent(false)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-zinc-200/80 dark:bg-gamer-800 hover:bg-zinc-300 dark:hover:bg-gamer-700 text-zinc-900 dark:text-zinc-100 cursor-pointer transition-colors"
          >
            Apenas Essenciais
          </button>

          {showCustomize ? (
            <button
              type="button"
              onClick={() => persistConsent(adsAndAnalytics)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-brand-purple hover:bg-brand-purple/90 text-white shadow-neon-purple cursor-pointer transition-all"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Salvar Preferências</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => persistConsent(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-brand-purple hover:bg-brand-purple/90 text-white shadow-neon-purple cursor-pointer transition-all"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Aceitar Todos</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
