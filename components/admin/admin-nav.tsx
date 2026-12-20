"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  DollarSign,
  FileText,
  Headphones,
  Mail,
  MessageSquare,
  Share2,
  Terminal,
  Cpu,
  LogOut,
  type LucideIcon,
} from "lucide-react";

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { href: "/admin/metricas", label: "Métricas B2B", icon: BarChart3 },
  { href: "/admin/materias", label: "Matérias", icon: FileText },
  { href: "/admin/afiliados", label: "Afiliados & Lojas", icon: DollarSign },
  { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
  { href: "/admin/discord", label: "Discord & Alertas", icon: MessageSquare },
  { href: "/admin/podcast", label: "Podcast", icon: Headphones },
  { href: "/admin/redes", label: "Redes Sociais", icon: Share2 },
  { href: "/admin/logs", label: "Logs & IA", icon: Terminal },
  { href: "/admin/chaves-ia", label: "Chaves de IA", icon: Cpu },
];

export interface AdminNavProps {
  onLogout?: () => Promise<void> | void;
}

export function AdminNav({ onLogout }: AdminNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogoutClick = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (onLogout) {
        await onLogout();
      } else {
        await fetch("/api/admin/auth", { method: "DELETE" });
        router.refresh();
      }
    } catch {
      window.location.reload();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <nav
      aria-label="Navegação administrativa"
      className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-3 bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm dark:shadow-none backdrop-blur-md print:hidden"
    >
      <div className="flex flex-wrap items-center gap-1">
        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={
                isActive
                  ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap bg-brand-purple text-white shadow-md shadow-brand-purple/25"
                  : "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleLogoutClick}
          disabled={loggingOut}
          title="Encerrar sessão de administrador"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>{loggingOut ? "Saindo..." : "Sair"}</span>
        </button>
      </div>
    </nav>
  );
}
