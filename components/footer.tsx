import Link from "next/link";
import { ShieldCheck, Rss, Headphones } from "lucide-react";
import { SocialLinks } from "@/components/social-links";
import { CookieSettingsButton } from "@/components/cookie-settings-button";
import { BrandLogo } from "@/components/brand-logo";
import { EDITORIAL_RESPONSIBLE_NAME } from "@/lib/constants/contact";

interface FooterProps {
  discordInviteUrl?: string;
}

export function Footer({ discordInviteUrl }: FooterProps = {}) {
  return (
    <footer className="w-full border-t border-zinc-200 dark:border-gamer-800 bg-zinc-50 dark:bg-gamer-950 transition-colors">
      {/* Top Banner: AI Journalism Guarantee */}
      <div className="border-b border-zinc-200/80 dark:border-gamer-800/80 bg-zinc-100/60 dark:bg-gamer-900/40 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-brand-purple/10 border border-brand-purple/30 text-brand-purple shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  Transparência Editorial & Fontes Oficiais
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-2xl">
                  As matérias do Made By AI Games são produzidas com apoio de inteligência artificial sob supervisão editorial de {EDITORIAL_RESPONSIBLE_NAME}, sempre com crédito e link direto para a fonte original.
                </p>
              </div>
            </div>
            <Link
              href="/transparencia-editorial"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-purple hover:bg-brand-purple/90 text-white font-semibold text-sm shadow-neon-purple transition-all shrink-0"
            >
              <span>Ver Diretrizes Editoriais</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Footer Links */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Col 1: Brand */}
          <div className="space-y-4 md:col-span-1">
            <div className="space-y-2">
              <Link
                href="/"
                className="inline-flex items-center group rounded-lg text-brand-purple dark:text-brand-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-50 dark:focus-visible:ring-offset-gamer-950"
              >
                <BrandLogo variant="footer" />
              </Link>
              <p className="font-brand text-[10px] font-bold uppercase tracking-[0.13em] text-cyan-700 dark:text-brand-cyan/90">
                O Pulso Gamer em Tempo Real
              </p>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Notícias de games, lançamentos, fichas técnicas e alertas de promoções e jogos grátis para o público brasileiro.
            </p>
            <div className="pt-2">
              <SocialLinks variant="footer" discordUrl={discordInviteUrl} />
            </div>
          </div>

          {/* Col 2: Plataformas */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white mb-3">
              Plataformas & Cobertura
            </h4>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <Link href="/categoria/playstation" className="hover:text-brand-purple transition-colors">
                  PlayStation (PS5 / PS5 Pro)
                </Link>
              </li>
              <li>
                <Link href="/categoria/xbox" className="hover:text-brand-purple transition-colors">
                  Xbox Series X|S & Cloud
                </Link>
              </li>
              <li>
                <Link href="/categoria/nintendo" className="hover:text-brand-purple transition-colors">
                  Nintendo Switch & Switch 2
                </Link>
              </li>
              <li>
                <Link href="/categoria/pc-gaming" className="hover:text-brand-purple transition-colors">
                  PC Gaming & Steam
                </Link>
              </li>
              <li>
                <Link href="/categoria/hardware" className="hover:text-brand-purple transition-colors">
                  Hardware & GPUs
                </Link>
              </li>
              <li>
                <Link href="/categoria/industria" className="hover:text-brand-purple transition-colors">
                  Indústria & Mercado
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Institucional */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white mb-3">
              Transparência & Governança
            </h4>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <Link href="/sobre" className="hover:text-brand-purple transition-colors">
                  Sobre Nós
                </Link>
              </li>
              <li>
                <Link href="/contato" className="hover:text-brand-purple transition-colors">
                  Contato & Redação
                </Link>
              </li>
              <li>
                <Link href="/transparencia-editorial" className="hover:text-brand-purple transition-colors flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-brand-purple" />
                  Transparência Editorial
                </Link>
              </li>
              <li>
                <Link href="/busca" className="hover:text-brand-purple transition-colors">
                  Buscar Notícias
                </Link>
              </li>
              <li>
                <Link href="/transparencia-editorial#compromisso-factual" className="hover:text-brand-purple transition-colors">
                  Compromisso Factual & Correções
                </Link>
              </li>
              <li>
                <Link href="/privacidade" className="hover:text-brand-purple transition-colors">
                  Política de Privacidade (LGPD)
                </Link>
              </li>
              <li>
                <Link href="/termos" className="hover:text-brand-purple transition-colors">
                  Termos de Uso
                </Link>
              </li>
              <li>
                <Link href="/transparencia-editorial#fontes-monitoradas" className="hover:text-brand-purple transition-colors flex items-center gap-1.5">
                  <Rss className="w-3.5 h-3.5 text-brand-cyan" />
                  Fontes Acompanhadas
                </Link>
              </li>
              <li>
                <a href="/feed.xml" className="hover:text-brand-purple transition-colors flex items-center gap-1.5">
                  <Rss className="w-3.5 h-3.5 text-brand-purple" />
                  Feed RSS (/feed.xml)
                </a>
              </li>
              <li>
                <Link href="/podcast" className="hover:text-[#1DB954] transition-colors flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#1DB954]" />
                  Podcast (Spotify & RSS)
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Feeds & Automação */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white mb-3">
              Fontes Monitoradas
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {[
                "PlayStation",
                "Xbox",
                "Nintendo",
                "Steam",
                "PC Gamer",
                "VGC",
                "Eurogamer",
                "Games Press",
              ].map((source) => (
                <span
                  key={source}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md bg-zinc-200/70 dark:bg-gamer-850 text-zinc-700 dark:text-zinc-300 border border-zinc-300/50 dark:border-gamer-700"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {source}
                </span>
              ))}
              <Link
                href="/transparencia-editorial#fontes-monitoradas"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md bg-brand-purple/10 hover:bg-brand-purple/20 text-brand-purple dark:text-purple-300 border border-brand-purple/30 transition-colors font-medium"
                title="Ver todas as 15 fontes oficiais homologadas"
              >
                +7 fontes oficiais →
              </Link>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-4 leading-relaxed">
              Todos os direitos de imagem e marcas registradas pertencem aos seus respectivos detentores de direitos autorais.
            </p>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-10 pt-6 border-t border-zinc-200 dark:border-gamer-850 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <p>© 2026 Made By AI Games — Cobertura independente de games no Brasil.</p>
          <div className="flex items-center flex-wrap gap-4">
            <SocialLinks variant="footer-bottom" discordUrl={discordInviteUrl} />
            <span className="hidden sm:inline">•</span>
            <Link href="/sobre" className="hover:underline">
              Sobre
            </Link>
            <span>•</span>
            <Link href="/contato" className="hover:underline">
              Contato
            </Link>
            <span>•</span>
            <Link href="/termos" className="hover:underline">
              Termos de Uso
            </Link>
            <span>•</span>
            <Link href="/privacidade" className="hover:underline">
              Privacidade
            </Link>
            <span>•</span>
            <CookieSettingsButton className="hover:underline cursor-pointer" />
            <span>•</span>
            <Link href="/transparencia-editorial#contato" className="hover:underline">
              Reportar Inconsistência
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
