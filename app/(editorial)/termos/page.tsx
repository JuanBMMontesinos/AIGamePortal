import type { Metadata } from "next";
import Link from "next/link";
import {
  Scale,
  Cpu,
  ExternalLink,
  AlertTriangle,
  ShieldAlert,
  ArrowLeft,
} from "lucide-react";
import { getSiteUrl } from "@/lib/utils";
import {
  EDITORIAL_CONTACT_EMAIL,
  EDITORIAL_RESPONSIBLE_NAME,
} from "@/lib/constants/contact";

export const metadata: Metadata = {
  title: "Termos de Uso & Diretrizes de Conteúdo",
  description:
    "Termos de Uso do portal Made By AI Games, supervisão editorial humana, uso transparente de IA, publicidade Google AdSense, direitos autorais e links afiliados.",
  alternates: {
    canonical: `${getSiteUrl()}/termos`,
  },
};

export default function TermosPage() {
  const siteUrl = getSiteUrl();

  return (
    <div className="max-w-4xl mx-auto py-8 sm:py-12 space-y-10">
      <div className="space-y-4 border-b border-zinc-200 dark:border-gamer-800 pb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/30">
          <Scale className="w-3.5 h-3.5" />
          Termos & Condições Gerais
        </div>
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
          Termos de Uso
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Última atualização: 23 de dezembro de 2026 • Portal Made By AI Games ({siteUrl})
        </p>
      </div>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Cpu className="w-5 h-5 text-brand-purple" />
          1. Linha Editorial, Supervisão Humana e Uso Transparente de IA
        </h2>
        <p>
          Ao acessar o <strong>Made By AI Games</strong>, você concorda com estes Termos de Uso. Nossas matérias, fichas técnicas e resumos TL;DR são elaborados com apoio de ferramentas de inteligência artificial sob supervisão editorial de <strong>{EDITORIAL_RESPONSIBLE_NAME}</strong>, a partir de comunicados oficiais e veículos especializados internacionais, sempre com crédito explícito e link direto para a fonte original.
        </p>
        <p>
          Conteúdos baseados em vazamentos ou especulações provenientes de comunidades moderadas exibem selo visível de <em>Rumor</em>, linguagem condicional e indicador de confiabilidade correspondente.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <ExternalLink className="w-5 h-5 text-brand-cyan" />
          2. Publicidade (Google AdSense), Links Afiliados e Propriedade Intelectual
        </h2>
        <p>
          Todas as marcas registradas, logotipos de consoles, títulos de jogos e materiais oficiais de imprensa pertencem exclusivamente às suas respectivas publicadoras, estúdios e veículos de origem. O portal mantém sempre o crédito e o link canônico da fonte primária.
        </p>
        <p>
          Para manter o acesso gratuito ao portal, exibimos <strong>publicidade programática veiculada pelo Google AdSense</strong> e recomendações comerciais por meio de <strong>programas de afiliados</strong> (como Associados Amazon Brasil). Ao comprar em lojas externas através de nossos links afiliados, o Made By AI Games pode receber uma comissão sem custo adicional para o leitor. Preços e disponibilidade exibidos são estimativas sujeitas a alteração imediata pela loja parceira.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-brand-purple" />
          3. Direitos Autorais, Créditos e Remoção de Conteúdo (DMCA)
        </h2>
        <p>
          Caso você seja detentor de direitos autorais ou representante oficial e identifique qualquer imagem, trecho ou referência que necessite de ajuste de crédito ou remoção imediata, envie uma notificação para{" "}
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}`}
            className="text-brand-purple hover:underline font-medium"
          >
            {EDITORIAL_CONTACT_EMAIL}
          </a>{" "}
          ou utilize nossa página de{" "}
          <Link href="/contato#direitos-autorais" className="text-brand-purple hover:underline font-medium">
            Contato
          </Link>{" "}
          informando a URL exata no portal e a comprovação de titularidade. Atendemos solicitações legítimas com prioridade.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-500" />
          4. Limitação de Responsabilidade, Privacidade e Legislação Aplicável
        </h2>
        <p>
          Embora apliquemos camadas contínuas de checagem editorial, datas de lançamento, especificações de hardware e preços promocionais podem ser alterados por fabricantes ou varejistas sem aviso prévio.
        </p>
        <p>
          O tratamento de dados pessoais e cookies é regido pela nossa{" "}
          <Link href="/privacidade" className="text-brand-purple hover:underline font-medium">
            Política de Privacidade
          </Link>
          . Estes Termos de Uso são regidos pelas leis da República Federativa do Brasil, incluindo o Marco Civil da Internet (Lei nº 12.965/2014) e a LGPD (Lei nº 13.709/2018).
        </p>
      </section>

      <div className="pt-4 border-t border-zinc-200 dark:border-gamer-800 flex flex-wrap gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-purple text-white text-xs font-bold shadow-neon-purple"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para o Portal
        </Link>
        <Link
          href="/privacidade"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold"
        >
          Ver Política de Privacidade
        </Link>
        <Link
          href="/contato"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold"
        >
          Fale Conosco
        </Link>
      </div>
    </div>
  );
}
