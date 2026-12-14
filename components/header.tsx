"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import {
  Gamepad2,
  Sparkles,
  Menu,
  X,
  ShieldCheck,
  Radio,
  Search,
} from "lucide-react";
import { Category } from "@/types/database";
import { SocialLinks } from "./social-links";

interface HeaderProps {
  categories: Category[];
}

export function Header({ categories }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const pathname = usePathname();

  // Close mobile menu on route change
  React.useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  return (
    <>
      {/* Top micro-bar: AI Status ticker (non-sticky, aligned to max-w-7xl) */}
      <div className="hidden md:block w-full border-b border-zinc-200/60 dark:border-gamer-800/60 bg-zinc-50/70 dark:bg-gamer-900/70 text-xs text-zinc-500 dark:text-zinc-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-emerald-500 dark:text-emerald-400 font-medium whitespace-nowrap shrink-0">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              Pipeline de IA Ativo
            </span>
            <span className="text-zinc-300 dark:text-zinc-700 shrink-0">•</span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap truncate">
              <Radio className="w-3 h-3 text-brand-cyan shrink-0" /> 15 Feeds Oficiais Monitorados em Tempo Real
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/transparencia-editorial"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-brand-purple dark:hover:text-brand-purple transition-colors font-medium"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-brand-purple shrink-0" />
              Transparência & Diretrizes E-E-A-T
            </Link>
            <span className="text-zinc-300 dark:text-zinc-700">•</span>
            <SocialLinks variant="header" />
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-50 w-full border-b border-zinc-200/80 dark:border-gamer-800/80 bg-white/85 dark:bg-gamer-950/90 backdrop-blur-xl transition-colors">
        {/* Row 1: Brand + Inline Desktop Search + Actions */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 h-[60px]">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl bg-gradient-to-br from-brand-purple to-brand-cyan p-0.5 shadow-neon-purple transition-transform group-hover:scale-105">
              <div className="w-full h-full bg-zinc-950 rounded-[10px] flex items-center justify-center">
                <Gamepad2 className="w-5 h-5 text-white group-hover:rotate-12 transition-transform duration-300" />
              </div>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold text-[15px] sm:text-lg lg:text-xl tracking-tight leading-none whitespace-nowrap text-zinc-900 dark:text-white group-hover:text-brand-purple transition-colors">
                MADE BY <span className="text-brand-purple">AI GAMES</span>
              </span>
              <span className="text-[9px] sm:text-[10px] font-medium text-zinc-500 dark:text-zinc-400 tracking-wider leading-none mt-1 whitespace-nowrap">
                CURADORIA GAMER POR IA
              </span>
            </div>
          </Link>

          {/* Desktop Inline Search */}
          <form
            action="/busca"
            method="GET"
            role="search"
            className="hidden lg:flex flex-1 max-w-md mx-4 relative"
          >
            <Search className="w-4 h-4 text-brand-cyan absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              name="q"
              placeholder="Buscar notícias, jogos, plataformas..."
              aria-label="Buscar notícias"
              className="w-full h-9 rounded-xl bg-zinc-100/90 dark:bg-gamer-900/90 border border-zinc-300/70 dark:border-gamer-700/80 pl-10 pr-16 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:border-brand-purple/70 focus:ring-2 focus:ring-brand-purple/20 transition-all"
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-zinc-200/80 dark:bg-gamer-800 text-zinc-700 dark:text-zinc-300 hover:bg-brand-purple hover:text-white transition-colors"
            >
              Buscar
            </button>
          </form>

          {/* Right actions: Mobile/Tablet Search + Como a IA Funciona + Theme Toggle + Menu button */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Link
              href="/busca"
              aria-label="Buscar notícias"
              title="Buscar notícias"
              className={`lg:hidden inline-flex items-center justify-center h-9 w-9 sm:w-auto sm:px-3 sm:gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-all ${
                pathname === "/busca"
                  ? "bg-brand-purple/15 text-brand-purple border-brand-purple/40"
                  : "bg-zinc-100 dark:bg-gamer-850 hover:bg-zinc-200 dark:hover:bg-gamer-700 text-zinc-700 dark:text-zinc-200 border-zinc-300/60 dark:border-gamer-700"
              }`}
            >
              <Search className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
              <span className="hidden md:inline">Buscar</span>
            </Link>

            <Link
              href="/transparencia-editorial"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-zinc-100 dark:bg-gamer-850 hover:bg-zinc-200 dark:hover:bg-gamer-700 text-zinc-700 dark:text-zinc-200 border border-zinc-300/60 dark:border-gamer-700 hover:border-brand-purple/50 transition-all"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand-purple shrink-0" />
              <span>Como a IA Funciona</span>
            </Link>

            <ThemeToggle />

            {/* Mobile hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation-drawer"
              aria-label={mobileMenuOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
              className="lg:hidden inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-gamer-800 transition-colors"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Row 2: Dedicated Desktop Categories Strip */}
        <div className="hidden lg:block border-t border-zinc-200/60 dark:border-gamer-800/70 bg-zinc-50/50 dark:bg-gamer-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <nav
              aria-label="Navegação principal"
              className="flex items-center gap-1 h-10 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <Link
                href="/"
                className={`px-3 py-1 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-all ${
                  pathname === "/"
                    ? "bg-brand-purple/10 text-brand-purple dark:bg-brand-purple/20 dark:text-white shadow-sm"
                    : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-gamer-800"
                }`}
              >
                Início
              </Link>
              <Link
                href="/jogos"
                className={`px-3 py-1 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-all inline-flex items-center gap-1.5 ${
                  pathname.startsWith("/jogos")
                    ? "bg-brand-purple/15 text-brand-purple dark:bg-brand-purple/25 dark:text-white border border-brand-purple/40 shadow-sm"
                    : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-gamer-800"
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5 text-brand-purple shrink-0" />
                <span>Jogos</span>
              </Link>
              <span className="h-4 w-px bg-zinc-300/80 dark:bg-gamer-700 mx-1.5 shrink-0" aria-hidden="true" />
              {categories.map((cat) => {
                const isActive = pathname === `/categoria/${cat.slug}`;
                return (
                  <Link
                    key={cat.id}
                    href={`/categoria/${cat.slug}`}
                    className={`px-3 py-1 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-all ${
                      isActive
                        ? "bg-brand-purple/15 text-brand-purple dark:bg-brand-purple/25 dark:text-white border border-brand-purple/40"
                        : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-gamer-800"
                    }`}
                  >
                    {cat.name}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Mobile Menu Dropdown */}
        {mobileMenuOpen && (
          <div
            id="mobile-navigation-drawer"
            className="lg:hidden border-t border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-950 px-4 pt-3 pb-6 space-y-3 animate-in slide-in-from-top-2 duration-200"
          >
            <form action="/busca" method="GET" className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  name="q"
                  placeholder="Buscar notícias, jogos..."
                  aria-label="Buscar notícias"
                  className="w-full bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 rounded-lg pl-8 pr-3 py-2 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-brand-purple"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-brand-purple text-white text-xs font-bold"
              >
                Ir
              </button>
            </form>

            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 px-3 py-1">
              Categorias & Plataformas
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Link
                href="/"
                className={`px-3 py-2 rounded-lg text-sm font-medium ${
                  pathname === "/"
                    ? "bg-brand-purple/20 text-brand-purple"
                    : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-gamer-850"
                }`}
              >
                Início
              </Link>
              <Link
                href="/jogos"
                className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 ${
                  pathname.startsWith("/jogos")
                    ? "bg-brand-purple/20 text-brand-purple"
                    : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-gamer-850"
                }`}
              >
                <Gamepad2 className="w-4 h-4 text-brand-purple" />
                <span>Jogos</span>
              </Link>
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/categoria/${cat.slug}`}
                  className={`px-3 py-2 rounded-lg text-sm font-medium ${
                    pathname === `/categoria/${cat.slug}`
                      ? "bg-brand-purple/20 text-brand-purple"
                      : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-gamer-850"
                  }`}
                >
                  {cat.name}
                </Link>
              ))}
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-gamer-800 space-y-3">
              <Link
                href="/transparencia-editorial"
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-brand-purple bg-brand-purple/10 border border-brand-purple/20"
              >
                <ShieldCheck className="w-4 h-4" />
                Diretrizes de IA e Transparência
              </Link>

              <SocialLinks variant="mobile" />
            </div>
          </div>
        )}
      </header>
    </>
  );
}
