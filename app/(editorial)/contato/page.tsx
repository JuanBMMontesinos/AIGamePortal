import type { Metadata } from "next";
import Link from "next/link";
import {
  Mail,
  ShieldAlert,
  FileText,
  Lock,
  Briefcase,
  Clock,
  ChevronRight,
  UserCheck,
  ExternalLink,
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
import { CopyEmailButton } from "@/components/copy-email-button";
import { SocialLinks } from "@/components/social-links";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  title: "Contato • Redação, Correções, Direitos Autorais e Parcerias",
  description:
    "Entre em contato com a redação do Made By AI Games para sugestões de pauta, correções factuais, solicitações LGPD, notificações de direitos autorais (DMCA) e parcerias.",
  alternates: {
    canonical: `${siteUrl}/contato`,
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: `${siteUrl}/contato`,
    siteName: "Made By AI Games",
    title: "Contato | Made By AI Games",
    description:
      "Canais oficiais do Made By AI Games para redação, correções, privacidade (LGPD), direitos autorais e assessoria de imprensa.",
    images: [
      {
        url: `${siteUrl}/og-image.png`,
        width: 1200,
        height: 630,
        alt: "Contato Made By AI Games",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Contato | Made By AI Games",
    description:
      "Canais diretos de contato com a redação e o editor responsável do Made By AI Games.",
    images: [`${siteUrl}/og-image.png`],
  },
};

export default function ContatoPage() {
  const jsonLd = buildInstitutionalPageGraph({
    type: "ContactPage",
    title: "Contato",
    description:
      "Canais oficiais de atendimento editorial, jurídico, LGPD e comercial do portal Made By AI Games.",
    path: "/contato",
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
        <span className="text-brand-purple font-semibold">Contato</span>
      </nav>

      {/* Cabeçalho */}
      <header className="space-y-4 border-b border-zinc-200 dark:border-gamer-800 pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/30">
          <Mail className="w-3.5 h-3.5" />
          Atendimento Direto • Brasil
        </div>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-zinc-900 dark:text-white leading-tight">
          Fale com o Made By AI Games
        </h1>
        <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-300 leading-relaxed">
          Valorizamos o contato direto com leitores, estúdios, assessorias de imprensa e detentores de direitos autorais. Todas as mensagens são acompanhadas diretamente pelo editor responsável.
        </p>
      </header>

      {/* Card Principal de E-mail Oficial */}
      <section className="rounded-2xl border-2 border-brand-purple/30 bg-gradient-to-br from-brand-purple/5 via-white to-brand-cyan/5 dark:from-brand-purple/10 dark:via-gamer-900 dark:to-brand-cyan/10 p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-purple">
              <UserCheck className="w-4 h-4" />
              <span>
                {EDITORIAL_RESPONSIBLE_ROLE}: {EDITORIAL_RESPONSIBLE_NAME}
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white break-all">
              {EDITORIAL_CONTACT_EMAIL}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Prazo médio de resposta: até 2 dias úteis (segunda a sexta, horário de Brasília).</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <CopyEmailButton email={EDITORIAL_CONTACT_EMAIL} />
            <a
              href={`mailto:${EDITORIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(
                "[Made By AI Games] Contato"
              )}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-purple hover:bg-brand-purple/90 text-white text-xs font-bold shadow-neon-purple transition-all"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Abrir no E-mail</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          </div>
        </div>
      </section>

      {/* Áreas de Atendimento */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="p-2.5 w-fit rounded-xl bg-brand-purple/10 text-brand-purple border border-brand-purple/20">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              1. Redação, Pautas e Correções
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Encontrou alguma data, preço ou detalhe técnico desatualizado em uma matéria? Envie o link da publicação e a fonte oficial de referência para atualização rápida.
            </p>
          </div>
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(
              "[Redação] Sugestão de Pauta ou Correção Factual"
            )}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-purple hover:underline"
          >
            <span>Enviar correção ou pauta →</span>
          </a>
        </div>

        <div
          id="direitos-autorais"
          className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex flex-col justify-between gap-4"
        >
          <div className="space-y-2.5">
            <div className="p-2.5 w-fit rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              2. Direitos Autorais e Remoção (DMCA)
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Respeitamos rigorosamente direitos autorais e créditos jornalísticos. Para solicitar ajuste de crédito ou remoção de texto/imagem, informe: <strong>URL exata no portal</strong>, <strong>identificação do titular</strong> e <strong>ação solicitada</strong>.
            </p>
          </div>
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(
              "[DMCA / Direitos Autorais] Solicitação de Ajuste ou Remoção"
            )}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
          >
            <span>Enviar notificação de direitos autorais →</span>
          </a>
        </div>

        <div
          id="lgpd"
          className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex flex-col justify-between gap-4"
        >
          <div className="space-y-2.5">
            <div className="p-2.5 w-fit rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              3. Privacidade & LGPD (Art. 18)
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Solicitações de confirmação de tratamento, acesso, correção ou exclusão de dados cadastrais (como endereço inscrito na newsletter) são atendidas diretamente pelo responsável.
            </p>
          </div>
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(
              "[LGPD] Solicitação de Titular de Dados"
            )}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            <span>Exercer direitos sob a LGPD →</span>
          </a>
        </div>

        <div className="p-6 rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-white dark:bg-gamer-900 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="p-2.5 w-fit rounded-xl bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/20">
              <Briefcase className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
              4. Imprensa, Press Kits e Parcerias
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Estúdios indies, publicadoras, assessorias de imprensa e marcas de hardware/periféricos podem enviar press releases, kits de mídia oficiais e propostas comerciais transparentes.
            </p>
          </div>
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}?subject=${encodeURIComponent(
              "[Imprensa / Parcerias] Press Kit ou Proposta Comercial"
            )}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-cyan hover:underline"
          >
            <span>Enviar release ou proposta →</span>
          </a>
        </div>
      </section>

      {/* Canais Oficiais nas Redes */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
          Canais Oficiais da Comunidade
        </h2>
        <SocialLinks variant="article" />
      </section>

      {/* Links institucionais relacionados */}
      <div className="pt-6 border-t border-zinc-200 dark:border-gamer-800 flex flex-wrap gap-3">
        <Link
          href="/sobre"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold hover:border-brand-purple/50 transition-colors"
        >
          Sobre Nós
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
