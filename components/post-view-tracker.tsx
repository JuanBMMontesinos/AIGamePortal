"use client";

import { useEffect } from "react";

interface PostViewTrackerProps {
  slug: string;
}

/**
 * Dispara o registro de visualização da notícia no client-side,
 * preservando o cache ISR/CDN estático da página do artigo.
 */
export function PostViewTracker({ slug }: PostViewTrackerProps) {
  useEffect(() => {
    if (!slug) return;

    const storageKey = `viewed_post:${slug}`;
    try {
      if (window.sessionStorage.getItem(storageKey)) {
        return;
      }
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // Ignora indisponibilidade de sessionStorage (ex.: modo privado restritivo)
    }

    fetch(`/api/posts/${encodeURIComponent(slug)}/view`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {});
  }, [slug]);

  return null;
}
