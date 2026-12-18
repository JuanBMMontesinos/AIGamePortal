import { Metadata } from "next";
import { getSiteUrl } from "@/lib/utils";
import {
  EDITORIAL_CONTACT_EMAIL,
  EDITORIAL_RESPONSIBLE_NAME,
  EDITORIAL_RESPONSIBLE_ROLE,
} from "@/lib/constants/contact";
import {
  ShieldCheck,
  CheckCircle2,
  FileCheck2,
  Layers,
  Rss,
  Mail,
  Scale,
  UserCheck,
  Filter,
} from "lucide-react";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  title: "Transparência Editorial & Processo Jornalístico",
  description:
    "Conheça o expediente, o responsável editorial, o processo de revisão humana e o uso transparente de inteligência artificial no Made By AI Games.",
  alternates: {
    canonical: `${siteUrl}/transparencia-editorial`,
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    title: "Transparência Editorial & Processo Jornalístico | Made By AI Games",
    description:
      "Expediente editorial, revisão humana, fontes oficiais e uso transparente de IA no Made By AI Games.",
    url: `${siteUrl}/transparencia-editorial`,
    siteName: "Made By AI Games",
    images: [{ url: `${siteUrl}/og-image.png`, width: 1200, height: 630, alt: "Transparência Editorial Made By AI Games" }],
  },
};

export default function EditorialTransparencyPage() {
  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-10 space-y-12">
      {/* Header */}
      <header className="text-center space-y-4 max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-purple/10 text-brand-purple border border-brand-purple/30">
          <ShieldCheck className="w-4 h-4" />
          Transparência Editorial
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-zinc-900 dark:text-white tracking-tight leading-tight">
          Como Produzimos e Revisamos Nossas Matérias
        </h1>
        <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-300 leading-relaxed">
          No <strong>Made By AI Games</strong>, combinamos monitoramento de comunicados oficiais com apoio de inteligência artificial e supervisão humana para informar o jogador brasileiro com clareza, contexto local e crédito direto às fontes originais.
        </p>
      </header>

      {/* Expediente & Responsável Editorial */}
      <section className="rounded-2xl border border-brand-purple/30 bg-gradient-to-br from-brand-purple/5 via-white to-brand-cyan/5 dark:from-brand-purple/10 dark:via-gamer-900 dark:to-brand-cyan/10 p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand-purple text-white shadow-neon-purple">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
              Expediente & Responsável Editorial
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Supervisão humana, curadoria de pautas e canal direto de correções
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-sm">
          <div className="p-4 rounded-xl bg-white/80 dark:bg-gamer-950/70 border border-zinc-200/80 dark:border-gamer-800 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-purple">
              {EDITORIAL_RESPONSIBLE_ROLE}
            </span>
            <p className="text-base font-bold text-zinc-900 dark:text-white">
              {EDITORIAL_RESPONSIBLE_NAME}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Responsável pela curadoria de fontes, revisão de pautas no painel editorial, verificação de apontamentos da comunidade e política comercial de ofertas.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-white/80 dark:bg-gamer-950/70 border border-zinc-200/80 dark:border-gamer-800 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-cyan">
              Canal Direto de Correções
            </span>
            <p className="text-base font-bold text-zinc-900 dark:text-white break-all">
              {EDITORIAL_CONTACT_EMAIL}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Solicitações de retificação, atualização de dados ou remoção de conteúdo são analisadas e corrigidas diretamente pelo responsável editorial.
            </p>
          </div>
        </div>
      </section>

      {/* 4 Pilares Editoriais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div
          id="compromisso-factual"
          className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-3"
        >
          <div className="p-2.5 w-fit rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-lg text-zinc-900 dark:text-white">
            1. Compromisso Factual e Correções
          </h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Datas, plataformas, preços e declarações são extraídos apenas de comunicados e reportagens de referência, com checagem automática de consistência entre o resumo e o texto completo e revisão humana contínua. Se um erro passar, corrigimos abertamente.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-3">
          <div className="p-2.5 w-fit rounded-xl bg-brand-purple/10 text-brand-purple border border-brand-purple/20">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-lg text-zinc-900 dark:text-white">
            2. Crédito Claro às Fontes Originais
          </h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Respeitamos o trabalho dos jornalistas e veículos originais. Toda matéria publicada inclui o nome da fonte primária, o título original e o link direto para a publicação de origem.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-3">
          <div className="p-2.5 w-fit rounded-xl bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/20">
            <Filter className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-lg text-zinc-900 dark:text-white">
            3. Foco no Jogador Brasileiro
          </h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Publicamos um volume enxuto de matérias relevantes por dia, filtrando ofertas estrangeiras fora de contexto e priorizando lançamentos, suporte a PT-BR, horários em Brasília (BRT) e promoções reais no Brasil.
          </p>
        </div>

        <div className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-3">
          <div className="p-2.5 w-fit rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
            <Scale className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-lg text-zinc-900 dark:text-white">
            4. Distinção Clara de Rumores
          </h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Vazamentos e especulações nunca são tratados como fato confirmado. Matérias baseadas em rumores recebem alerta visual no topo, linguagem condicional e indicador de confiabilidade da fonte.
          </p>
        </div>
      </div>

      {/* Como o Fluxo Editorial Funciona */}
      <section className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-zinc-50 dark:bg-gamer-950 p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-brand-purple/10 text-brand-purple">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
              Fluxo de Apuração, Síntese e Revisão
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Como cada notícia chega até você passo a passo
            </p>
          </div>
        </div>

        <ol className="space-y-4 text-sm text-zinc-700 dark:text-zinc-300">
          <li className="flex items-start gap-3">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand-purple text-white font-bold text-xs shrink-0 mt-0.5">
              1
            </span>
            <div>
              <strong>Monitoramento de Canais Oficiais e Imprensa:</strong> Acompanhamos canais primários de estúdios e plataformas (PlayStation Blog, Xbox Wire, Steam News, Games Press) e veículos especializados selecionados.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand-purple text-white font-bold text-xs shrink-0 mt-0.5">
              2
            </span>
            <div>
              <strong>Filtro Editorial e Deduplicação:</strong> Descartamos notícias repetidas e itens promocionais irrelevantes para o público gamer brasileiro antes da redação.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand-purple text-white font-bold text-xs shrink-0 mt-0.5">
              3
            </span>
            <div>
              <strong>Síntese Assistida por IA e Checagem de Consistência:</strong> Estruturamos o texto em português do Brasil com resumo em 30 segundos e ficha técnica, validando a coerência entre resumo, título e corpo antes de ir ao ar.
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-brand-purple text-white font-bold text-xs shrink-0 mt-0.5">
              4
            </span>
            <div>
              <strong>Supervisão e Retificação Contínua:</strong> O editor responsável acompanha as matérias publicadas pelo painel administrativo para ajustar textos, corrigir dados e arquivar conteúdos fora do padrão editorial.
            </div>
          </li>
        </ol>
      </section>

      {/* Fontes Acompanhadas */}
      <section id="fontes-monitoradas" className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
            <Rss className="w-5 h-5 text-brand-cyan" />
            Fontes Acompanhadas
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Canais primários, imprensa internacional de games e fóruns moderados (marcados como rumor quando não confirmados oficialmente).
          </p>
        </div>

        {/* Tier 1: Fontes Primárias */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Canais Primários & Lojas Oficiais
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
            {[
              { name: "PlayStation Blog", url: "https://blog.playstation.com" },
              { name: "Xbox Wire", url: "https://news.xbox.com" },
              { name: "Nintendo Everything", url: "https://nintendoeverything.com" },
              { name: "Steam News (Valve)", url: "https://store.steampowered.com" },
              { name: "Games Press (Comunicados)", url: "https://www.gamespress.com" },
            ].map((src) => (
              <div
                key={src.name}
                className="p-3 rounded-xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex items-center justify-between"
              >
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {src.name}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-500 font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Oficial
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Tier 2: Jornalismo Especializado */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-brand-purple dark:text-purple-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-brand-purple" />
            Jornalismo Especializado Internacional
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
            {[
              { name: "VGC (Video Games Chronicle)", url: "https://www.videogameschronicle.com" },
              { name: "Eurogamer", url: "https://www.eurogamer.net" },
              { name: "Gematsu (Oriente & JRPGs)", url: "https://www.gematsu.com" },
              { name: "PC Gamer", url: "https://www.pcgamer.com" },
              { name: "Rock Paper Shotgun", url: "https://www.rockpapershotgun.com" },
              { name: "Destructoid", url: "https://www.destructoid.com" },
              { name: "IGN Games", url: "https://www.ign.com" },
              { name: "GamesIndustry.biz", url: "https://www.gamesindustry.biz" },
            ].map((src) => (
              <div
                key={src.name}
                className="p-3 rounded-xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex items-center justify-between"
              >
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {src.name}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-brand-purple font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-purple" />
                  Imprensa
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Tier 3: Comunidades Moderadas */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            Comunidades & Rumores (Sempre sinalizados)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
            {[
              { name: "r/Games", url: "https://www.reddit.com/r/Games" },
              { name: "r/GamingLeaksAndRumours", url: "https://www.reddit.com/r/GamingLeaksAndRumours" },
            ].map((src) => (
              <div
                key={src.name}
                className="p-3 rounded-xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex items-center justify-between"
              >
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {src.name}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-amber-500 font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  Comunidade
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contato & Correção Humana */}
      <section id="contato" className="p-8 rounded-2xl border-2 border-brand-purple/30 bg-brand-purple/5 space-y-4 text-center sm:text-left sm:flex sm:items-center sm:justify-between sm:space-y-0 gap-6">
        <div className="space-y-1">
          <h3 className="font-bold text-lg text-zinc-900 dark:text-white flex items-center gap-2 justify-center sm:justify-start">
            <Mail className="w-5 h-5 text-brand-purple" />
            Encontrou alguma imprecisão?
          </h3>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
            Envie sua mensagem diretamente para{" "}
            <strong className="text-zinc-900 dark:text-zinc-200">{EDITORIAL_CONTACT_EMAIL}</strong>{" "}
            ({EDITORIAL_RESPONSIBLE_NAME}) para correções rápidas ou sugestões de pauta.
          </p>
        </div>

        <a
          href={`mailto:${EDITORIAL_CONTACT_EMAIL}?subject=Reportar%20Inconsistencia%20em%20Materia`}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-purple hover:bg-brand-purple/90 text-white font-bold text-xs shadow-neon-purple transition-all shrink-0"
        >
          <Mail className="w-4 h-4" />
          <span>Enviar E-mail à Redação</span>
        </a>
      </section>
    </div>
  );
}
