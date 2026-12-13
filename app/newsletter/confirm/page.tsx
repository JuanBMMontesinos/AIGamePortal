"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useState, Suspense } from "react";
import {
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  RefreshCw,
  MailCheck,
  ShieldCheck,
} from "lucide-react";

function ConfirmContent() {
  const searchParams = useSearchParams();
  const statusParam = searchParams.get("status");
  const emailParam = searchParams.get("email") || "";
  const tokenParam = searchParams.get("token") || "";
  const expParam = searchParams.get("exp") || "";

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const email = emailParam.trim().toLowerCase();
  const token = tokenParam.trim();
  const exp = expParam.trim();
  const hasValidParams = Boolean(email && token && exp && statusParam !== "invalid_link");

  const handleConfirm = async () => {
    if (!email || !token || !exp) {
      setErrorMessage("Parâmetros de confirmação ausentes no link.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/newsletter/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token, exp }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setConfirmed(true);
      } else {
        setErrorMessage(
          data.error ||
            "Não foi possível confirmar sua inscrição. O link pode ter expirado ou ser inválido."
        );
      }
    } catch {
      setErrorMessage("Erro de comunicação com o servidor. Por favor, tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md w-full mx-auto my-12 p-8 rounded-3xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 shadow-xl text-center space-y-6 transition-all">
      {/* Icon Badge */}
      <div className="mx-auto w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-gamer-800 border border-zinc-200 dark:border-gamer-700 flex items-center justify-center">
        {confirmed ? (
          <CheckCircle2 className="w-8 h-8 text-emerald-500 animate-bounce" />
        ) : hasValidParams ? (
          <MailCheck className="w-8 h-8 text-brand-cyan" />
        ) : (
          <AlertCircle className="w-8 h-8 text-rose-500" />
        )}
      </div>

      {/* 1. INSCRIÇÃO CONFIRMADA */}
      {confirmed && (
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
            Inscrição Confirmada! 🎮
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Seu e-mail <strong className="text-brand-cyan">{email}</strong> foi validado com sucesso.
            Nos vemos todo domingo com as principais novidades e ofertas gamer!
          </p>
        </div>
      )}

      {/* 2. CONFIRMAÇÃO PENDENTE (DOUBLE OPT-IN) */}
      {!confirmed && hasValidParams && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
              Confirmar Inscrição
            </h1>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Clique abaixo para ativar o recebimento semanal do resumo gamer no endereço:
            </p>
            <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-gamer-950 border border-zinc-200 dark:border-gamer-800 text-xs font-semibold text-brand-purple dark:text-brand-cyan break-all">
              {email}
            </div>
            <p className="text-[11px] text-zinc-500 pt-1">
              Esta confirmação garante que apenas o titular do e-mail autorize o cadastro (Double Opt-In).
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs text-left">
              {errorMessage}
            </div>
          )}

          <div className="space-y-2 pt-2">
            <button
              onClick={handleConfirm}
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-brand-purple to-brand-cyan hover:opacity-95 text-white transition-all shadow-neon-purple disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Confirmando inscrição...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Confirmar Minha Inscrição
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* 3. LINK INVÁLIDO OU INCOMPLETO */}
      {!confirmed && !hasValidParams && (
        <div className="space-y-3">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
            Link de Confirmação Inválido
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            O link de confirmação está incompleto ou inválido. Acesse a página inicial do portal e informe seu e-mail novamente para receber um novo link.
          </p>
        </div>
      )}

      {/* Link de Retorno */}
      <div className="pt-2 border-t border-zinc-100 dark:border-gamer-800">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-brand-purple dark:hover:text-brand-purple transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para a Página Inicial do Made By AI Games
        </Link>
      </div>
    </div>
  );
}

export default function ConfirmSubscriptionPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-12">
      <Suspense fallback={<div className="text-center text-sm text-zinc-500">Carregando...</div>}>
        <ConfirmContent />
      </Suspense>
    </div>
  );
}
