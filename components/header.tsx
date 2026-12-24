"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import {
  Gamepad2,
  Headphones,
  Menu,
  X,
  ShieldCheck,
  Radio,
  Search,
  Send,
} from "lucide-react";
import { Category } from "@/types/database";
import { SOCIAL_LINKS } from "@/lib/constants/socials";
import { SocialLinks } from "./social-links";
import { BrandLogo } from "./brand-logo";

interface HeaderProps {
  categories: Category[];
  discordInviteUrl?: string;
}

export function Header({ categories, discordInviteUrl }: HeaderProps) {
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
              Cobertura Gamer Atualizada
            </span>
            <span className="text-zinc-300 dark:text-zinc-700 shrink-0">•</span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap truncate">
              <Radio className="w-3 h-3 text-brand-cyan shrink-0" /> Notícias, Lançamentos & Ofertas no Brasil
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/sobre"
              className="whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-brand-purple dark:hover:text-brand-purple transition-colors font-medium"
            >
              Sobre
            </Link>
            <span className="text-zinc-300 dark:text-zinc-700">•</span>
            <Link
              href="/contato"
              className="whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-brand-purple dark:hover:text-brand-purple transition-colors font-medium"
            >
              Contato
            </Link>
            <span className="text-zinc-300 dark:text-zinc-700">•</span>
            <Link
              href="/transparencia-editorial"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-brand-purple dark:hover:text-brand-purple transition-colors font-medium"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-brand-purple shrink-0" />
              Transparência Editorial
            </Link>
            <span className="text-zinc-300 dark:text-zinc-700">•</span>
            <SocialLinks variant="header" discordUrl={discordInviteUrl} />
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-50 w-full border-b border-zinc-200/80 dark:border-gamer-800/80 bg-white/85 dark:bg-gamer-950/90 backdrop-blur-xl transition-colors">
        {/* Row 1: Brand + Inline Desktop Search + Actions */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 h-[60px]">
          {/* Logo */}
          <Link
            href="/"
            className="inline-flex items-center group shrink-0 rounded-lg text-brand-purple dark:text-brand-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-gamer-950"
          >
            <BrandLogo variant="header" />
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

            <a
              href={SOCIAL_LINKS.telegram.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-300 hover:text-white border border-sky-500/35 transition-all"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>Alertas de Ofertas</span>
            </a>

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
              <Link
                href="/podcast"
                className={`px-3 py-1 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-all inline-flex items-center gap-1.5 ${
                  pathname.startsWith("/podcast")
                    ? "bg-[#1DB954]/15 text-emerald-700 dark:text-[#1DB954] border border-[#1DB954]/40 shadow-sm"
                    : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-gamer-800"
                }`}
              >
                <Headphones className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                <span>Podcast</span>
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
              <Link
                href="/podcast"
                className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 ${
                  pathname.startsWith("/podcast")
                    ? "bg-[#1DB954]/20 text-emerald-700 dark:text-[#1DB954]"
                    : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-gamer-850"
                }`}
              >
                <Headphones className="w-4 h-4 text-[#1DB954]" />
                <span>Podcast</span>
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
              <a
                href={SOCIAL_LINKS.telegram.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-bold text-white bg-sky-500 hover:bg-sky-400 transition-colors"
              >
                <Send className="w-4 h-4" />
                Alertas de Preço & Jogos Grátis (Telegram)
              </a>
              <Link
                href="/transparencia-editorial"
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-brand-purple bg-brand-purple/10 border border-brand-purple/20"
              >
                <ShieldCheck className="w-4 h-4" />
                Transparência Editorial
              </Link>
              <div className="grid grid-cols-2 gap-1.5">
                <Link
                  href="/sobre"
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-center text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-gamer-900 hover:bg-zinc-200 dark:hover:bg-gamer-800 border border-zinc-200 dark:border-gamer-800 transition-colors"
                >
                  Sobre Nós
                </Link>
                <Link
                  href="/contato"
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-center text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-gamer-900 hover:bg-zinc-200 dark:hover:bg-gamer-800 border border-zinc-200 dark:border-gamer-800 transition-colors"
                >
                  Contato
                </Link>
              </div>

              <SocialLinks variant="mobile" discordUrl={discordInviteUrl} />
            </div>
          </div>
        )}
      </header>
    </>
  );
}
