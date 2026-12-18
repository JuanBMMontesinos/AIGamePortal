import type { Metadata } from "next";
import Link from "next/link";
import { Scale, Cpu, ExternalLink, AlertTriangle, ArrowLeft } from "lucide-react";
import { getSiteUrl } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Termos de Uso & Diretrizes de Conteúdo",
  description:
    "Termos de Uso do portal Made By AI Games, transparência sobre curadoria por inteligência artificial, propriedade intelectual de terceiros e links afiliados.",
  alternates: {
    canonical: `${getSiteUrl()}/termos`,
  },
};

export default function TermosPage() {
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
          Última atualização: 2026 • Portal Made By AI Games ({getSiteUrl()})
        </p>
      </div>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Cpu className="w-5 h-5 text-brand-purple" />
          1. Curadoria Automatizada por Inteligência Artificial
        </h2>
        <p>
          Ao acessar o <strong>Made By AI Games</strong>, você concorda com estes Termos de Uso. Nossas notícias e resumos TL;DR são compilados e sintetizados com apoio de inteligência artificial sob supervisão editorial, a partir de comunicados oficiais e veículos especializados internacionais, sempre com crédito e link direto para a fonte original.
        </p>
        <p>
          Postagens classificadas como rumores provenientes de comunidades moderadas exibem selo visível de <em>Rumor</em> e índice de confiabilidade correspondente.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <ExternalLink className="w-5 h-5 text-brand-cyan" />
          2. Propriedade Intelectual e Links Externos
        </h2>
        <p>
          Todas as marcas registradas, logotipos de consoles, títulos de jogos e capturas oficiais pertencem exclusivamente às suas respectivas publicadoras, estúdios e veículos de origem. O portal exibirá sempre o crédito e o link canônico da publicação primária.
        </p>
        <p>
          O portal também exibe recomendações comerciais por meio de programas de afiliados (como Associados Amazon). Ao realizar compras em lojas externas após clicar em nossos links, o Made By AI Games pode receber uma comissão sem custo adicional para o leitor. Preços e estoque exibidos são estimativas sujeitas à alteração imediata pela loja parceira.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-500" />
          3. Limitação de Responsabilidade & Retificações
        </h2>
        <p>
          Embora apliquemos camadas automatizadas de validação, datas de lançamento, especificações de hardware e valores promocionais podem ser modificados pelos fabricantes ou varejistas sem aviso prévio. Solicitações de remoção ou retificação podem ser encaminhadas pela página de{" "}
          <Link href="/transparencia-editorial#contato" className="text-brand-purple hover:underline font-medium">
            Transparência Editorial
          </Link>
          . O tratamento de dados e cookies é regido pela nossa{" "}
          <Link href="/privacidade" className="text-brand-purple hover:underline font-medium">
            Política de Privacidade
          </Link>
          .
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
      </div>
    </div>
  );
}
