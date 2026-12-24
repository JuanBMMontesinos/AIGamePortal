import type { Metadata } from "next";
import Link from "next/link";
import {
  Gamepad2,
  Newspaper,
  Headphones,
  Mail,
  ShieldCheck,
  UserCheck,
  Globe2,
  Scale,
  ArrowRight,
  ChevronRight,
} from "lucide-react";
import { getSiteUrl } from "@/lib/utils";
import {
  EDITORIAL_CONTACT_EMAIL,
  EDITORIAL_RESPONSIBLE_NAME,
  EDITORIAL_RESPONSIBLE_ROLE,
} from "@/lib/constants/contact";
import {
  buildInstitutionalPageGraph,
  serializeJsonLd,
} from "@/lib/seo/structured-data";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  title: "Sobre Nós • Quem Somos e Nossa Missão Editorial",
  description:
    "Conheça o Made By AI Games: cobertura independente de PlayStation, Xbox, Nintendo, PC Gaming e Hardware para jogadores no Brasil, sob supervisão editorial humana.",
  alternates: {
    canonical: `${siteUrl}/sobre`,
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: `${siteUrl}/sobre`,
    siteName: "Made By AI Games",
    title: "Sobre Nós | Made By AI Games",
    description:
      "Cobertura independente de videogames para o público brasileiro: notícias com contexto local, centrais de jogos, podcast diário e transparência editorial.",
    images: [
      {
        url: `${siteUrl}/og-image.png`,
        width: 1200,
        height: 630,
        alt: "Sobre o Made By AI Games",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sobre Nós | Made By AI Games",
    description:
      "Conheça a missão, o editor responsável e a proposta editorial do Made By AI Games no Brasil.",
    images: [`${siteUrl}/og-image.png`],
  },
};

export default function SobrePage() {
  const jsonLd = buildInstitutionalPageGraph({
    type: "AboutPage",
    title: "Sobre Nós",
    description:
      "História, missão editorial, pilares de cobertura e política de transparência do portal Made By AI Games.",
    path: "/sobre",
    siteUrl,
  });

  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-10 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400"
      >
        <Link href="/" className="hover:text-brand-purple transition-colors">
          Início
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-brand-purple font-semibold">Sobre Nós</span>
      </nav>

      {/* Cabeçalho */}
      <header className="space-y-4 border-b border-zinc-200 dark:border-gamer-800 pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-purple/10 text-brand-purple border border-brand-purple/30">
          <Gamepad2 className="w-3.5 h-3.5" />
          Quem Somos • madebyaigames.work
        </div>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-zinc-900 dark:text-white leading-tight">
          Sobre o Made By AI Games
        </h1>
        <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-300 leading-relaxed">
          O <strong>Made By AI Games</strong> é um portal independente de jornalismo e cobertura de videogames criado para o público brasileiro. Nosso objetivo é entregar notícias claras, verificáveis e contextualizadas sobre <strong>PlayStation, Xbox, Nintendo, PC Gaming, Hardware e Indústria</strong> — sem enrolação, sem sensacionalismo e com respeito ao tempo do leitor.
        </p>
      </header>

      {/* Nossa Missão e Foco no Brasil */}
      <section className="space-y-4 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white flex items-center gap-2">
          <Globe2 className="w-5 h-5 text-brand-cyan" />
          Nossa Missão: Jornalismo Gamer Pensado para o Brasil
        </h2>
        <p>
          Grande parte dos comunicados oficiais de estúdios, trailers mundiais e anúncios de hardware acontece em inglês e em fusos horários estrangeiros. Para o jogador brasileiro, acompanhar tudo exige filtrar rumores sem fundamento, traduzir informações técnicas e descobrir o que realmente impacta quem joga no Brasil.
        </p>
        <p>
          Por isso, cada cobertura publicada em <strong>madebyaigames.work</strong> prioriza informações práticas para nossa comunidade: horários convertidos para o fuso de Brasília (BRT), detalhes sobre legendas e dublagem em português do Brasil quando confirmados, contexto sobre lojas disponíveis no país (PS Store Brasil, Xbox Brasil, Steam BR, Nintendo eShop BR e varejistas nacionais) e distinção rigorosa entre anúncios oficiais e rumores.
        </p>
      </section>

      {/* Pilares de Conteúdo */}
      <section className="space-y-5">
        <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white">
          O Que Você Encontra no Portal
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="p-5 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-2.5">
            <div className="p-2 w-fit rounded-xl bg-brand-purple/10 text-brand-purple border border-brand-purple/20">
              <Newspaper className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Notícias com Resumo e Contexto
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Matérias estruturadas com resumo rápido (TL;DR), ficha técnica objetiva, contexto da franquia e repercussão da comunidade, sempre com crédito e link direto para a publicação original.
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-2.5">
            <div className="p-2 w-fit rounded-xl bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/20">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Centrais de Jogos
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Páginas dedicadas aos principais lançamentos e franquias reunindo linha do tempo cronológica de novidades, estúdio, plataformas confirmadas e notas da crítica.
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-2.5">
            <div className="p-2 w-fit rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Headphones className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Boletim Diário em Podcast
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Resumo em áudio das notícias mais relevantes do dia para ouvir diretamente no portal, via feed RSS ou nas principais plataformas de podcast.
            </p>
          </div>

          <div className="p-5 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 space-y-2.5">
            <div className="p-2 w-fit rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <Mail className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Newsletter Semanal & Comunidade
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Curadoria semanal por e-mail com confirmação dupla (Double Opt-In) e descadastro imediato, além de alertas de jogos grátis e promoções reais no Brasil.
            </p>
          </div>
        </div>
      </section>

      {/* Responsável Editorial e Uso Transparente de IA */}
      <section className="rounded-2xl border border-brand-purple/30 bg-gradient-to-br from-brand-purple/5 via-white to-brand-cyan/5 dark:from-brand-purple/10 dark:via-gamer-900 dark:to-brand-cyan/10 p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand-purple text-white shadow-neon-purple">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
              Supervisão Editorial Humana e Uso Transparente de IA
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {EDITORIAL_RESPONSIBLE_ROLE}: {EDITORIAL_RESPONSIBLE_NAME}
            </p>
          </div>
        </div>
        <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          O Made By AI Games utiliza ferramentas de inteligência artificial como apoio à organização de pautas, síntese inicial e revisão de consistência, sempre sob supervisão editorial de <strong>{EDITORIAL_RESPONSIBLE_NAME}</strong>. Nossas diretrizes determinam citação obrigatória da fonte primária, sinalização clara de rumores e correção ágil de qualquer imprecisão apontada por leitores ou assessorias.
        </p>
        <div className="pt-1">
          <Link
            href="/transparencia-editorial"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-purple hover:underline"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Ler nossa página completa de Transparência Editorial</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* Independência Editorial e Modelo de Sustentação */}
      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Scale className="w-5 h-5 text-brand-purple" />
          Independência Editorial e Sustentação do Portal
        </h2>
        <p>
          Todo o conteúdo do Made By AI Games é gratuito e aberto. Para financiar infraestrutura, domínio, ferramentas e operação editorial, exibimos <strong>publicidade programática (Google AdSense)</strong> e utilizamos <strong>links de programas de afiliados</strong> (como Associados Amazon Brasil) claramente identificados.
        </p>
        <p>
          Anunciantes, redes de publicidade e lojas parceiras não possuem influência sobre nossa pauta, cobertura de notícias ou classificação de rumores. Se você deseja falar com a redação, propor pautas ou solicitar retificações, utilize nosso canal oficial em{" "}
          <strong className="text-zinc-900 dark:text-white">{EDITORIAL_CONTACT_EMAIL}</strong>.
        </p>
      </section>

      {/* Links institucionais relacionados */}
      <div className="pt-6 border-t border-zinc-200 dark:border-gamer-800 flex flex-wrap gap-3">
        <Link
          href="/contato"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-purple hover:bg-brand-purple/90 text-white text-xs font-bold shadow-neon-purple transition-all"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Fale Conosco</span>
        </Link>
        <Link
          href="/transparencia-editorial"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold hover:border-brand-purple/50 transition-colors"
        >
          Transparência Editorial
        </Link>
        <Link
          href="/privacidade"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold hover:border-brand-purple/50 transition-colors"
        >
          Política de Privacidade
        </Link>
        <Link
          href="/termos"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold hover:border-brand-purple/50 transition-colors"
        >
          Termos de Uso
        </Link>
      </div>
    </div>
  );
}
