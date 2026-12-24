import type { Metadata } from "next";
import Link from "next/link";
import {
  ShieldCheck,
  Cookie,
  Mail,
  Lock,
  FileText,
  ArrowLeft,
  Server,
  UserCheck,
} from "lucide-react";
import { getSiteUrl } from "@/lib/utils";
import {
  EDITORIAL_CONTACT_EMAIL,
  EDITORIAL_RESPONSIBLE_NAME,
  EDITORIAL_RESPONSIBLE_ROLE,
} from "@/lib/constants/contact";
import { CookieSettingsButton } from "@/components/cookie-settings-button";

export const metadata: Metadata = {
  title: "Política de Privacidade & Proteção de Dados (LGPD)",
  description:
    "Saiba como o Made By AI Games trata dados pessoais, cookies, Google AdSense, Google Consent Mode v2, links de afiliados e newsletter em conformidade com a LGPD.",
  alternates: {
    canonical: `${getSiteUrl()}/privacidade`,
  },
};

export default function PrivacidadePage() {
  const siteUrl = getSiteUrl();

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
          Última atualização: 23 de dezembro de 2026 • Portal Made By AI Games ({siteUrl})
        </p>
      </div>

      {/* Controlador e Canal Direto */}
      <section className="rounded-2xl border border-zinc-200 dark:border-gamer-800 bg-zinc-50 dark:bg-gamer-900/60 p-5 space-y-2 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300">
        <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-brand-purple" />
          Controlador e Encarregado pelo Tratamento de Dados
        </h2>
        <p>
          Responsável: <strong>{EDITORIAL_RESPONSIBLE_NAME}</strong> ({EDITORIAL_RESPONSIBLE_ROLE} — Made By AI Games) • Canal direto de privacidade e LGPD:{" "}
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}`}
            className="text-brand-purple hover:underline font-semibold break-all"
          >
            {EDITORIAL_CONTACT_EMAIL}
          </a>{" "}
          ou pela página de{" "}
          <Link href="/contato#lgpd" className="text-brand-purple hover:underline font-semibold">
            Contato
          </Link>
          .
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Lock className="w-5 h-5 text-brand-purple" />
          1. Coleta Mínima de Dados e Finalidade
        </h2>
        <p>
          O <strong>Made By AI Games</strong> adota o princípio da minimização de dados: toda a navegação jornalística em <strong>madebyaigames.work</strong> é pública e não exige criação de conta ou fornecimento de dados cadastrais para leitura de notícias.
        </p>
        <p>
          Coletamos informações pessoais apenas quando você opta voluntariamente por assinar nossa <strong>Newsletter Semanal</strong> (endereço de e-mail validado via <em>Double Opt-In</em>), além de dados técnicos estritamente agregados para segurança contra abuso (<em>rate limiting</em> por endereço IP) e contagem anônima de visualizações e cliques em ofertas.
        </p>
      </section>

      <section className="space-y-4 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Cookie className="w-5 h-5 text-brand-cyan" />
          2. Cookies, Publicidade (Google AdSense) e Consentimento
        </h2>
        <p>
          Utilizamos armazenamento local e cookies funcionais para lembrar sua preferência de tema (Claro/Escuro) e suas escolhas de privacidade.
        </p>
        <p>
          <strong>Fornecedores terceiros, incluindo o Google</strong>, utilizam cookies para veicular anúncios com base nas visitas anteriores do usuário a este site (<strong>madebyaigames.work</strong>) e a outros sites na Internet. O uso de cookies de publicidade pelo Google permite que ele e seus parceiros exibam anúncios com base nas visitas dos usuários aos nossos sites e/ou a outros sites.
        </p>
        <p>
          Aplicamos o <strong>Google Consent Mode v2</strong> antes da inicialização dos scripts de publicidade: enquanto você não autorizar cookies de publicidade personalizada, o portal sinaliza o modo restrito (anúncios não personalizados). Você pode alterar sua preferência a qualquer momento diretamente aqui ou gerenciar seus controles de privacidade nos canais oficiais abaixo:
        </p>
        <ul className="list-disc pl-6 space-y-1.5 text-sm">
          <li>
            Desativar a publicidade personalizada diretamente nas{" "}
            <a
              href="https://adssettings.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-purple hover:underline font-medium"
            >
              Configurações de Anúncios do Google
            </a>
            .
          </li>
          <li>
            Entender detalhadamente{" "}
            <a
              href="https://policies.google.com/technologies/partner-sites"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-purple hover:underline font-medium"
            >
              como o Google usa dados quando você utiliza sites ou aplicativos dos nossos parceiros
            </a>
            .
          </li>
          <li>
            Desativar o uso de cookies de fornecedores terceiros para publicidade personalizada acessando{" "}
            <a
              href="https://www.aboutads.info/choices/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-purple hover:underline font-medium"
            >
              www.aboutads.info/choices
            </a>
            .
          </li>
        </ul>

        <div className="pt-1">
          <CookieSettingsButton className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-100 dark:bg-gamer-850 hover:bg-zinc-200 dark:hover:bg-gamer-800 border border-zinc-300 dark:border-gamer-700 text-xs font-bold text-zinc-900 dark:text-white cursor-pointer transition-colors" />
        </div>

        {/* Tabela resumida de cookies e armazenamento */}
        <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-gamer-800">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="bg-zinc-100 dark:bg-gamer-900 border-b border-zinc-200 dark:border-gamer-800 text-zinc-900 dark:text-white">
                <th className="py-2.5 px-3 font-bold">Categoria / Chave</th>
                <th className="py-2.5 px-3 font-bold">Finalidade</th>
                <th className="py-2.5 px-3 font-bold">Tipo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 dark:divide-gamer-800/70">
              <tr>
                <td className="py-2.5 px-3 font-mono text-xs">theme</td>
                <td className="py-2.5 px-3">Memoriza a preferência visual entre modo claro e escuro.</td>
                <td className="py-2.5 px-3 font-semibold text-emerald-600 dark:text-emerald-400">Essencial</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono text-xs">madebyai_cookie_consent_v1</td>
                <td className="py-2.5 px-3">Armazena sua escolha de consentimento LGPD / Consent Mode v2.</td>
                <td className="py-2.5 px-3 font-semibold text-emerald-600 dark:text-emerald-400">Essencial</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium">Google AdSense</td>
                <td className="py-2.5 px-3">Exibição de anúncios, prevenção contra fraude de cliques e mensuração de impressões.</td>
                <td className="py-2.5 px-3 font-semibold text-brand-purple">Publicidade (Opcional)</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono text-xs">/api/out/*</td>
                <td className="py-2.5 px-3">Contagem agregada e anônima de cliques em ofertas de parceiros afiliados, sem perfilamento individual.</td>
                <td className="py-2.5 px-3 font-semibold text-zinc-600 dark:text-zinc-300">Agregado / Anônimo</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Mail className="w-5 h-5 text-emerald-500" />
          3. Newsletter (Double Opt-In e Descadastro Imediato)
        </h2>
        <p>
          O envio da newsletter só é ativado após sua confirmação explícita pelo link enviado ao seu e-mail. Você pode revogar seu consentimento a qualquer momento utilizando o link exclusivo de cancelamento (<em>One-Click Unsubscribe</em>) presente no rodapé de todos os envios ou solicitando exclusão pelo nosso canal de contato.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <Server className="w-5 h-5 text-brand-purple" />
          4. Infraestrutura, Operadores Terceiros e Retenção
        </h2>
        <p>
          Para entregar o portal com segurança e baixa latência, contamos com operadores de infraestrutura reconhecidos internacionalmente, incluindo <strong>Vercel</strong> (hospedagem), <strong>Cloudflare</strong> (CDN/R2 de mídia e segurança), <strong>Supabase</strong> (banco de dados), <strong>Resend</strong> (envio transacional da newsletter) e <strong>Google</strong> (AdSense). Esses provedores podem processar dados técnicos em servidores fora do Brasil sob cláusulas contratuais adequadas de proteção de dados.
        </p>
        <p>
          E-mails da newsletter são mantidos somente enquanto a assinatura permanecer ativa; registros técnicos de segurança e métricas agregadas são retidos apenas pelo período estritamente necessário à operação e auditoria do serviço.
        </p>
      </section>

      <section className="space-y-3 text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-amber-500" />
          5. Links de Afiliados & Direitos do Titular (Art. 18 LGPD)
        </h2>
        <p>
          Links de oferta para lojas parceiras (como Amazon Brasil, KaBuM! e Nuuvem) redirecionam via rotas internas de rastreamento anônimo (<code className="text-xs px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-gamer-850">/api/out/*</code>) para contabilização agregada de cliques sem criação de perfis individuais.
        </p>
        <p>
          Em conformidade com o Art. 18 da LGPD, você tem direito à confirmação de tratamento, acesso, correção, portabilidade, revogação do consentimento e eliminação de seus dados cadastrais. Para exercer qualquer direito, envie um e-mail para{" "}
          <a
            href={`mailto:${EDITORIAL_CONTACT_EMAIL}`}
            className="text-brand-purple hover:underline font-medium"
          >
            {EDITORIAL_CONTACT_EMAIL}
          </a>{" "}
          ou acesse nossa página de{" "}
          <Link href="/contato" className="text-brand-purple hover:underline font-medium">
            Contato
          </Link>
          . Consulte também nossos{" "}
          <Link href="/termos" className="text-brand-purple hover:underline font-medium">
            Termos de Uso
          </Link>{" "}
          e a página de{" "}
          <Link href="/transparencia-editorial" className="text-brand-purple hover:underline font-medium">
            Transparência Editorial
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
        <Link
          href="/contato"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-gamer-900 border border-zinc-200 dark:border-gamer-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold"
        >
          Falar sobre Privacidade
        </Link>
      </div>
    </div>
  );
}
