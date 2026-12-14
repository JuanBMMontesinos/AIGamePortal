import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Cookie, Mail, Lock, FileText, ArrowLeft } from "lucide-react";
import { getSiteUrl } from "@/lib/utils";
import { CookieSettingsButton } from "@/components/cookie-settings-button";

export const metadata: Metadata = {
  title: "Política de Privacidade & Proteção de Dados (LGPD)",
  description:
    "Saiba como o Made By AI Games trata dados pessoais, cookies, Google AdSense, links de afiliados e assinaturas de newsletter em conformidade com a LGPD.",
  alternates: {
    canonical: `${getSiteUrl()}/privacidade`,
  },
};

export default function PrivacidadePage() {
  return (
    <div className="max-w-4xl mx-auto py-8 sm:py-12 space-y-10">
      <div className="space-y-4 border-b border-zinc-200 dark:border-gamer-800 pb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-purple/10 text-brand-purple border border-brand-purple/30">
          <ShieldCheck className="w-3.5 h-3.5" />
          Conformidade LGPD • Lei nº 13.709/2018
        </div>
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
          Política de Privacidade
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Última atualização: 2026 • Portal Made By AI Games ({getSiteUrl()})
        </p>
      </div>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Lock className="w-5 h-5 text-brand-purple" />
          1. Coleta Mínima de Dados e Finalidade
        </h2>
        <p>
          O <strong>Made By AI Games</strong> adota o princípio da minimização de dados: toda a navegação jornalística é pública e não exige criação de conta ou fornecimento de dados cadastrais para leitura de notícias.
        </p>
        <p>
          Coletamos informações pessoais apenas quando você opta voluntariamente por assinar nossa <strong>Newsletter Semanal</strong> (endereço de e-mail validado via <em>Double Opt-In</em>), além de dados técnicos estritamente agregados para segurança contra abuso (<em>rate limiting</em> por endereço IP) e contagem anônima de visualizações e cliques em ofertas.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Cookie className="w-5 h-5 text-brand-cyan" />
          2. Cookies, Publicidade (Google AdSense) e Consentimento
        </h2>
        <p>
          Utilizamos armazenamento local e cookies funcionais para lembrar sua preferência de tema (Claro/Escuro) e suas escolhas de privacidade.
        </p>
        <p>
          Parceiros de publicidade terceirizados, incluindo o <strong>Google AdSense</strong>, utilizam cookies para exibir anúncios com base em visitas anteriores a este e a outros sites. Você pode gerenciar seu consentimento diretamente no portal ou desativar a publicidade personalizada acessando as{" "}
          <a
            href="https://adssettings.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-purple hover:underline font-medium"
          >
            Configurações de Anúncios do Google
          </a>
          .
        </p>
        <div className="pt-1">
          <CookieSettingsButton className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-100 dark:bg-gamer-850 hover:bg-zinc-200 dark:hover:bg-gamer-800 border border-zinc-300 dark:border-gamer-700 text-xs font-bold text-zinc-900 dark:text-white cursor-pointer transition-colors" />
        </div>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Mail className="w-5 h-5 text-emerald-500" />
          3. Newsletter (Double Opt-In e Descadastro Imediato)
        </h2>
        <p>
          O envio da newsletter só é ativado após sua confirmação explícita pelo link enviado ao seu e-mail. Você pode revogar seu consentimento a qualquer momento utilizando o link exclusivo de cancelamento (<em>One-Click Unsubscribe</em>) presente no rodapé de todos os envios.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-amber-500" />
          4. Links de Afiliados & Direitos do Titular (Art. 18 LGPD)
        </h2>
        <p>
          Links de oferta para lojas parceiras (como Amazon Brasil, KaBuM! e Nuuvem) redirecionam via rotas internas de rastreamento anônimo (<code className="text-xs px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-gamer-850">/api/out/*</code>) para contabilização agregada de cliques sem criação de perfis individuais.
        </p>
        <p>
          Em conformidade com a LGPD, você tem direito à confirmação de tratamento, acesso, correção e eliminação de seus dados cadastrais (como e-mail na newsletter). Consulte também nossos{" "}
          <Link href="/termos" className="text-brand-purple hover:underline font-medium">
            Termos de Uso
          </Link>{" "}
          e a página de{" "}
          <Link href="/transparencia-editorial#contato" className="text-brand-purple hover:underline font-medium">
            Transparência Editorial & Contato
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
          href="/termos"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold"
        >
          Ler Termos de Uso
        </Link>
      </div>
    </div>
  );
}
