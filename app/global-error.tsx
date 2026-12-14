"use client";

import { useEffect } from "react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error("[Global ErrorBoundary]", {
      message: error?.message,
      digest: error?.digest,
    });
  }, [error]);

  return (
    <html lang="pt-BR" className="dark">
      <body className="min-h-screen bg-[#0a0a0f] text-zinc-100 antialiased flex items-center justify-center px-4">
        <main className="max-w-md w-full rounded-3xl border border-zinc-800 bg-zinc-950/90 p-8 text-center shadow-2xl">
          <span className="inline-block text-xs font-bold uppercase tracking-widest text-purple-400 mb-3">
            Erro Crítico de Aplicação
          </span>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight mb-3">
            O portal enfrentou uma falha
          </h1>

          <p className="text-sm text-zinc-400 leading-relaxed mb-6">
            Ocorreu um erro inesperado ao renderizar o layout principal. Tente recarregar a página ou voltar para a tela inicial.
          </p>

          {error?.digest && (
            <div className="mb-6 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-400">
              Código de referência: {error.digest}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm transition-colors cursor-pointer"
            >
              Tentar novamente
            </button>

            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-800 font-bold text-sm transition-colors"
            >
              Voltar para o Início
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
