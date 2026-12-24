"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyEmailButtonProps {
  email: string;
  className?: string;
}

export function CopyEmailButton({ email, className }: CopyEmailButtonProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(email);
        setCopied(true);
        return;
      }
    } catch {
      // Fallback para ambientes onde a Clipboard API não está disponível
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = email;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
    } catch {
      // Ignora silenciosamente se o navegador bloquear cópia programática
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copiar endereço de e-mail ${email}`}
        className={
          className ||
          "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-100 dark:bg-gamer-850 hover:bg-zinc-200 dark:hover:bg-gamer-800 border border-zinc-300 dark:border-gamer-700 text-zinc-800 dark:text-zinc-100 transition-colors cursor-pointer"
        }
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-500" />
            <span>Copiado!</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5 text-brand-purple" />
            <span>Copiar E-mail</span>
          </>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? `Endereço ${email} copiado para a área de transferência.` : ""}
      </span>
    </>
  );
}
