"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  AlertCircle,
  Lock,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  MessageSquare,
  Terminal,
  BarChart3,
  Mail,
  Share2,
  FileText,
  Headphones,
} from "lucide-react";

export type AdminLoginAccent = "purple" | "emerald" | "sky";
export type AdminPanelKey =
  | "afiliados"
  | "chaves-ia"
  | "discord"
  | "logs"
  | "materias"
  | "metricas"
  | "newsletter"
  | "podcast"
  | "redes";

export interface AdminLoginCardProps {
  icon: React.ReactNode;
  badge: string;
  badgeIcon?: React.ReactNode;
  title: string;
  description: string;
  label?: string;
  placeholder?: string;
  buttonLabel: string;
  loadingLabel?: string;
  footerText?: string;
  showBackLink?: boolean;
  accent?: AdminLoginAccent;
}

const ACCENT_STYLES: Record<
  AdminLoginAccent,
  {
    topGlow: string;
    bottomGlow: string;
    cardDarkBorder: string;
    iconBg: string;
    badgeBg: string;
    inputFocus: string;
    buttonBg: string;
    backHover: string;
  }
> = {
  purple: {
    topGlow: "bg-brand-purple/15",
    bottomGlow: "bg-brand-cyan/15",
    cardDarkBorder: "dark:border-brand-purple/30",
    iconBg: "from-brand-purple to-brand-cyan shadow-neon-purple",
    badgeBg:
      "bg-brand-purple/10 dark:bg-brand-purple/20 text-brand-purple border-brand-purple/30",
    inputFocus: "focus:border-brand-purple focus:ring-1 focus:ring-brand-purple",
    buttonBg:
      "from-brand-purple via-purple-600 to-brand-cyan shadow-brand-purple/25",
    backHover: "hover:text-brand-purple",
  },
  emerald: {
    topGlow: "bg-emerald-500/15",
    bottomGlow: "bg-indigo-500/15",
    cardDarkBorder: "dark:border-emerald-500/30",
    iconBg:
      "from-emerald-500 via-teal-600 to-indigo-600 shadow-lg shadow-emerald-500/25",
    badgeBg:
      "bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    inputFocus: "focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500",
    buttonBg:
      "from-emerald-500 via-teal-600 to-indigo-600 shadow-emerald-500/25",
    backHover: "hover:text-emerald-600 dark:hover:text-emerald-400",
  },
  sky: {
    topGlow: "bg-sky-500/15",
    bottomGlow: "bg-blue-600/15",
    cardDarkBorder: "dark:border-sky-500/30",
    iconBg: "from-sky-500 via-blue-600 to-indigo-600 shadow-lg shadow-sky-500/25",
    badgeBg:
      "bg-sky-500/10 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 border-sky-500/30",
    inputFocus: "focus:border-sky-500 focus:ring-1 focus:ring-sky-500",
    buttonBg: "from-sky-500 via-blue-600 to-indigo-600 shadow-sky-500/25",
    backHover: "hover:text-sky-600 dark:hover:text-sky-400",
  },
};

export function AdminLoginCard({
  icon,
  badge,
  badgeIcon,
  title,
  description,
  label = "Chave Mestra de Administrador",
  placeholder = "Digite sua ADMIN_SECRET_KEY...",
  buttonLabel,
  loadingLabel = "Validando Acesso...",
  footerText,
  showBackLink = false,
  accent = "purple",
}: AdminLoginCardProps) {
  const router = useRouter();
  const [secretKey, setSecretKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const styles = ACCENT_STYLES[accent];

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secretKey }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        router.refresh();
      } else {
        setErrorMessage(data.message || "Chave de acesso incorreta.");
      }
    } catch {
      setErrorMessage("Erro de rede ao validar autenticação.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center py-8 px-4 relative overflow-hidden font-sans">
      {/* Luzes difusas de fundo */}
      <div
        className={`pointer-events-none absolute -top-40 -left-40 w-96 h-96 rounded-full ${styles.topGlow} blur-3xl`}
      />
      <div
        className={`pointer-events-none absolute -bottom-40 -right-40 w-96 h-96 rounded-full ${styles.bottomGlow} blur-3xl`}
      />

      <div
        className={`w-full max-w-md bg-white dark:bg-zinc-900/90 border border-zinc-200 ${styles.cardDarkBorder} rounded-3xl p-6 sm:p-8 shadow-xl dark:shadow-2xl backdrop-blur-xl relative z-10 space-y-6`}
      >
        {/* Cabeçalho */}
        <div className="text-center space-y-2">
          <div
            className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br ${styles.iconBg} text-white mx-auto`}
          >
            {icon}
          </div>

          <div className="pt-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${styles.badgeBg}`}
            >
              {badgeIcon}
              {badge}
            </span>
          </div>

          <h1 className="text-2xl font-black text-zinc-900 dark:text-white tracking-tight">
            {title}
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {description}
          </p>
        </div>

        {/* Mensagem de Erro */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Formulário */}
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center justify-between">
              <span>{label}</span>
              <Lock className="w-3 h-3 text-zinc-400 dark:text-zinc-500" />
            </label>
            <input
              type="password"
              required
              autoFocus
              disabled={loading}
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder={placeholder}
              className={`w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800 ${styles.inputFocus} rounded-xl text-sm text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 outline-none transition-colors disabled:opacity-50`}
            />
          </div>

          <button
            type="submit"
            disabled={loading || !secretKey.trim()}
            className={`w-full py-3 px-4 rounded-xl font-black text-sm bg-gradient-to-r ${styles.buttonBg} text-white shadow-lg hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer`}
          >
            <span>{loading ? loadingLabel : buttonLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {(footerText || showBackLink) && (
          <div className="text-center pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2">
            {footerText && (
              <p className="text-[11px] text-zinc-500">{footerText}</p>
            )}
            {showBackLink && (
              <div>
                <Link
                  href="/"
                  className={`text-xs text-zinc-500 ${styles.backHover} transition-colors`}
                >
                  ← Voltar para a Página Inicial do Portal
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const ADMIN_PANEL_PRESETS: Record<AdminPanelKey, AdminLoginCardProps> = {
  afiliados: {
    icon: <Lock className="w-7 h-7" />,
    badge: "Acesso Exclusivo",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Portal Administrativo",
    description: "Digite a Chave Mestra configurada no ambiente para gerenciar afiliados.",
    label: "Chave Mestra de Administrador",
    placeholder: "Digite sua ADMIN_SECRET_KEY...",
    buttonLabel: "Entrar no Painel",
    loadingLabel: "Validando Acesso...",
    footerText: "Made By AI Games © 2026 • Painel de Controle Seguro",
  },
  "chaves-ia": {
    icon: <Cpu className="w-7 h-7" />,
    badge: "Área Restrita DevSecOps",
    badgeIcon: <ShieldAlert className="w-3.5 h-3.5 text-brand-purple" />,
    title: "Pool de Chaves Gemini API",
    description:
      "Informe a senha mestra para gerenciar contas, failover de cotas e telemetria de IA.",
    label: "Senha Mestra Administrativa",
    placeholder: "Digite a ADMIN_SECRET_KEY...",
    buttonLabel: "Acessar Painel de Chaves",
    loadingLabel: "Validando Acesso...",
  },
  discord: {
    accent: "emerald",
    icon: <MessageSquare className="w-7 h-7" />,
    badge: "Gestão Discord & Webhooks",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Painel do Discord",
    description:
      "Digite a Chave Mestra para controlar a habilitação dos envios de Jogos Grátis e Breaking News para o Discord.",
    label: "Chave Mestra de Administrador",
    placeholder: "Digite sua ADMIN_SECRET_KEY...",
    buttonLabel: "Entrar no Painel do Discord",
    loadingLabel: "Validando Acesso...",
    showBackLink: true,
  },
  logs: {
    icon: <Terminal className="w-7 h-7" />,
    badge: "Área Restrita DevSecOps",
    badgeIcon: <ShieldAlert className="w-3.5 h-3.5 text-brand-purple" />,
    title: "Central de Logs & IA",
    description:
      "Digite a Chave Mestra configurada no ambiente para acessar o painel de auditoria e telemetria de IA.",
    label: "Chave Secreta de Acesso",
    placeholder: "Digite ADMIN_SECRET_KEY...",
    buttonLabel: "Acessar Central de Logs",
    loadingLabel: "Autenticando...",
    footerText: "Made By AI Games • Módulo de Observabilidade & Auditoria de IA",
  },
  materias: {
    icon: <FileText className="w-7 h-7" />,
    badge: "Redação & Revisão Editorial",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Revisão Editorial de Matérias",
    description:
      "Digite a Chave Mestra para revisar, editar, aprovar rascunhos ou arquivar matérias do portal.",
    label: "Chave Mestra de Administrador",
    placeholder: "Digite sua ADMIN_SECRET_KEY...",
    buttonLabel: "Entrar na Redação",
    loadingLabel: "Validando Acesso...",
    showBackLink: true,
  },
  metricas: {
    icon: <BarChart3 className="w-7 h-7" />,
    badge: "Área Restrita B2B",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Métricas & Patrocínio",
    description:
      "Digite a Chave Mestra configurada no ambiente para acessar o painel de métricas e patrocínio.",
    label: "Chave Secreta de Acesso",
    placeholder: "Digite ADMIN_SECRET_KEY...",
    buttonLabel: "Acessar Métricas",
    loadingLabel: "Autenticando...",
    footerText: "Made By AI Games • Módulo de Telemetria e Patrocínio B2B",
  },
  newsletter: {
    icon: <Mail className="w-7 h-7" />,
    badge: "Gestão de Newsletter",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Painel da Newsletter",
    description:
      "Digite a Chave Mestra para controlar a habilitação do envio semanal e gerenciar assinantes.",
    label: "Chave Mestra de Administrador",
    placeholder: "Digite sua ADMIN_SECRET_KEY...",
    buttonLabel: "Entrar no Painel da Newsletter",
    loadingLabel: "Validando Acesso...",
    showBackLink: true,
  },
  podcast: {
    accent: "emerald",
    icon: <Headphones className="w-7 h-7" />,
    badge: "Gestão Podcast & Spotify RSS",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Painel do Podcast",
    description:
      "Digite a Chave Mestra para controlar o boletim diário em áudio, vozes IA, Cloudflare R2 e o feed RSS do Spotify.",
    label: "Chave Mestra de Administrador",
    placeholder: "Digite sua ADMIN_SECRET_KEY...",
    buttonLabel: "Entrar no Painel do Podcast",
    loadingLabel: "Validando Acesso...",
    showBackLink: true,
  },
  redes: {
    accent: "sky",
    icon: <Share2 className="w-7 h-7" />,
    badge: "Gestão X (Twitter), Telegram & Instagram",
    badgeIcon: <ShieldCheck className="w-3.5 h-3.5" />,
    title: "Painel de Redes Sociais",
    description:
      "Digite a Chave Mestra para controlar a habilitação e os envios automatizados para o X, Telegram e Instagram.",
    label: "Chave Mestra de Administrador",
    placeholder: "Digite sua ADMIN_SECRET_KEY...",
    buttonLabel: "Entrar no Painel de Redes",
    loadingLabel: "Validando Acesso...",
    showBackLink: true,
  },
};

export function AdminLoginGate({ panel }: { panel: AdminPanelKey }) {
  return <AdminLoginCard {...ADMIN_PANEL_PRESETS[panel]} />;
}
