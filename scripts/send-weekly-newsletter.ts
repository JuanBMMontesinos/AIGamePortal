import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { Resend } from "resend";
import fs from "fs";
import path from "path";
import { NewsletterSettings } from "../types/database";
import { getSiteUrl } from "../lib/utils";
import {
  createAdminClient,
  hasSupabaseAdminConfig,
  hasSupabaseUrlConfig,
} from "../lib/supabase/server";
import {
  generateUnsubscribeToken,
  isBlockedTestEmail,
  maskEmailForLog,
} from "../lib/utils/security";
import { logAITask, logAISuccess, logAIFailure } from "../lib/services/logger";
import {
  buildWeeklyNewsletterTemplate,
  fetchNewsletterEditionContent,
  resolveNewsletterFromAddress,
} from "../lib/services/newsletter-email";

// ==============================================================================
// CONFIGURAÇÕES & PARÂMETROS
// ==============================================================================

const resendApiKey = process.env.RESEND_API_KEY || "";
const siteUrl = getSiteUrl();

// Parse de argumentos CLI
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run") || process.env.DRY_RUN === "true";
const isForce = args.includes("--force");
const testEmailArg = args.find((arg) => arg.startsWith("--test-email="))?.split("=")[1]?.trim();

console.log("====================================================================");
console.log("🎮 [Made By AI Games] Disparo Semanal de Newsletter Gamer Automática");
console.log("====================================================================");
console.log(`🌐 Site URL: ${siteUrl}`);
console.log(`🧪 Modo Dry-Run: ${isDryRun ? "ATIVADO (Não enviará e-mails reais)" : "DESATIVADO"}`);
if (testEmailArg) {
  console.log(`🎯 Teste Direcionado para: ${maskEmailForLog(testEmailArg)}`);
}
console.log("--------------------------------------------------------------------\n");

// Exige service_role explicitamente (sem fallback para ANON_KEY, bloqueado por RLS)
if (hasSupabaseUrlConfig() && !hasSupabaseAdminConfig()) {
  if (!isDryRun) {
    console.error(
      "❌ [ERRO CRÍTICO] SUPABASE_SERVICE_ROLE_KEY ausente. As tabelas newsletter_settings e newsletter_subscribers exigem service_role (RLS)."
    );
    process.exit(1);
  }
  console.warn(
    "⚠️ [AVISO] SUPABASE_SERVICE_ROLE_KEY ausente — operando em modo prévia offline (--dry-run) sem acesso às tabelas protegidas por RLS."
  );
}

const supabase = hasSupabaseAdminConfig() ? createAdminClient() : null;

// ==============================================================================
// 1. CONSULTA DE ASSINANTES ATIVOS & CONFIGURAÇÕES DO PAINEL
// ==============================================================================

async function fetchActiveSubscribers(): Promise<string[]> {
  if (testEmailArg) {
    if (isBlockedTestEmail(testEmailArg)) {
      console.warn(
        `⚠️ [AVISO] --test-email="${maskEmailForLog(testEmailArg)}" pertence a um domínio reservado de testes.`
      );
    }
    return [testEmailArg.trim().toLowerCase()];
  }

  if (!supabase) {
    console.log("⚠️ Supabase não configurado. Modo de demonstração com e-mail simulado.");
    return ["demo-gamer@madebyaigames.work"];
  }

  const { data, error } = await supabase
    .from("newsletter_subscribers")
    .select("email")
    .eq("is_active", true);

  if (error) {
    console.warn(
      "⚠️ Tabela newsletter_subscribers ainda não encontrada no Supabase (lembre-se de rodar a migration):",
      error.message
    );
    if (isDryRun) {
      console.log("ℹ️ Utilizando assinante de teste simulado para compilar a prévia no modo Dry-Run.");
      return ["preview-subscriber@madebyaigames.work"];
    }
    return [];
  }

  const subscribers = (data || []) as unknown as { email: string }[];
  const validEmails: string[] = [];
  for (const row of subscribers) {
    const clean = (row.email || "").trim().toLowerCase();
    if (!clean) continue;
    if (isBlockedTestEmail(clean)) {
      console.warn(
        `⚠️ [Filtro Defensivo] Assinante com domínio de teste reservado ignorado: ${maskEmailForLog(clean)}`
      );
      continue;
    }
    validEmails.push(clean);
  }
  return validEmails;
}

async function fetchNewsletterRuntimeConfig(): Promise<{
  isEnabled: boolean;
  reason: string | null;
  settings: Pick<NewsletterSettings, "sender_name" | "sender_email"> | null;
}> {
  if (!supabase) {
    return {
      isEnabled: false,
      reason: "Supabase não configurado ou offline.",
      settings: null,
    };
  }

  try {
    const { data, error } = await supabase
      .from("newsletter_settings")
      .select("is_enabled, disabled_reason, sender_name, sender_email")
      .eq("id", "default")
      .maybeSingle();

    if (error || !data) {
      return {
        isEnabled: false,
        reason: "Registro newsletter_settings não encontrado (padrão de segurança: desabilitado).",
        settings: null,
      };
    }

    const row = data as any;
    return {
      isEnabled: row.is_enabled === true,
      reason: row.disabled_reason || null,
      settings: {
        sender_name: row.sender_name,
        sender_email: row.sender_email,
      },
    };
  } catch (err: any) {
    return {
      isEnabled: false,
      reason: err?.message || "Erro ao consultar configurações da newsletter.",
      settings: null,
    };
  }
}

async function updateNewsletterDispatchStatus(
  status: "success" | "failed" | "skipped",
  logMessage: string
): Promise<void> {
  if (!supabase) return;
  try {
    await (supabase.from("newsletter_settings") as any)
      .update({
        last_dispatched_at: new Date().toISOString(),
        last_dispatch_status: status,
        last_dispatch_log: logMessage,
      })
      .eq("id", "default");
  } catch {
    // Ignora silenciosamente se a tabela ainda não existir
  }
}

// ==============================================================================
// 2. EXECUÇÃO PRINCIPAL
// ==============================================================================

async function runWeeklyNewsletter() {
  const startTime = Date.now();

  try {
    // 0. Verifica se o envio está autorizado no painel administrativo e carrega remetente unificado
    console.log("🔒 [0/4] Verificando autorização de envio no painel administrativo...");
    const { isEnabled, reason, settings } = await fetchNewsletterRuntimeConfig();
    const effectiveFromEmail = resolveNewsletterFromAddress(settings);
    console.log(`✉️ Remetente efetivo (From): ${effectiveFromEmail}`);

    if (!isEnabled) {
      if (isDryRun || testEmailArg || isForce) {
        console.log("⚠️ [AVISO] O envio de newsletters está DESABILITADO no painel administrativo.");
        console.log(`📌 Motivo registrado: "${reason}"`);
        console.log(
          `⚡ Prosseguindo exclusivamente devido à flag (${
            isDryRun ? "--dry-run" : testEmailArg ? "--test-email" : "--force"
          }).\n`
        );
      } else {
        console.log("🛑 [BLOQUEIO DE SEGURANÇA] O envio semanal está DESABILITADO no painel.");
        console.log(`📌 Motivo registrado: "${reason}"`);
        console.log("ℹ️ Acesse /admin/newsletter para habilitar os disparos quando o serviço estiver pronto.");
        console.log("✅ Execução encerrada com status seguro (SKIPPED). Nenhum e-mail foi disparado.\n");

        const skipLog = `Disparo ignorado (desabilitado no painel): ${reason}`;
        await updateNewsletterDispatchStatus("skipped", skipLog);
        await logAITask({
          service: "newsletter",
          action: "send_weekly_newsletter",
          level: "warn",
          status: "skipped",
          task_completed: true,
          message: skipLog,
          metadata: { disabled_by_admin: true, reason },
        });
        return;
      }
    } else {
      console.log("✅ Envio semanal HABILITADO no painel administrativo. Prosseguindo...\n");
    }

    // 1. Busca conteúdo da edição (Top 5 artigos + ofertas afiliadas curadas)
    console.log("🔍 [1/4] Buscando matérias e ofertas em destaque...");
    const { articles, deals } = await fetchNewsletterEditionContent(supabase);
    if (articles.length === 0) {
      const noArticlesMsg = "Nenhum artigo encontrado para compor a newsletter semanal.";
      console.error(`❌ ${noArticlesMsg} Abortando.`);
      await updateNewsletterDispatchStatus("failed", noArticlesMsg);
      await logAITask({
        service: "newsletter",
        action: "send_weekly_newsletter",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "CONTENT_TOO_SHORT",
        message: noArticlesMsg,
      });
      process.exit(1);
    }

    const featuredPost = articles[0];
    const secondaryPosts = articles.slice(1, 5);
    console.log(`✅ Artigo Principal: "${featuredPost.title}"`);
    console.log(`✅ Artigos Secundários: ${secondaryPosts.length}`);
    console.log(`✅ Produtos em oferta selecionados: ${deals.length}`);

    console.log("\n👥 [2/4] Consultando base de assinantes ativos confirmados...");
    const subscribers = await fetchActiveSubscribers();
    console.log(`✅ Total de assinantes para disparo: ${subscribers.length}`);

    if (subscribers.length === 0) {
      console.log("ℹ️ Nenhum assinante ativo encontrado. Finalizando sem disparos.");
      await updateNewsletterDispatchStatus("skipped", "Nenhum assinante ativo elegível para envio.");
      return;
    }

    // 2. Modo Dry-Run: salva prévia do HTML em arquivo e sai sem gastar quotas
    if (isDryRun) {
      console.log("\n🧪 [DRY-RUN] Gerando arquivo de prévia HTML para inspeção...");
      const previewEmail = subscribers[0] || "preview@madebyaigames.work";
      const previewToken = generateUnsubscribeToken(previewEmail);
      if (!previewToken) {
        console.warn(
          "⚠️ [DRY-RUN AVISO] Segredo HMAC de unsubscribe ausente (NEWSLETTER_UNSUBSCRIBE_SECRET / ADMIN_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY). Links de cancelamento ficarão sem assinatura."
        );
      }
      const { html, text } = buildWeeklyNewsletterTemplate({
        featuredPost,
        secondaryPosts,
        deals,
        subscriberEmail: previewEmail,
        siteUrl,
        unsubscribeToken: previewToken,
      });

      const previewDir = path.join(process.cwd(), "scratch");
      if (!fs.existsSync(previewDir)) {
        fs.mkdirSync(previewDir, { recursive: true });
      }

      const previewPath = path.join(previewDir, "newsletter-preview.html");
      fs.writeFileSync(previewPath, html, "utf-8");
      console.log(`📄 Prévia HTML salva em: ${previewPath}`);
      console.log(`📝 Amostra de texto puro:\n\n${text.slice(0, 400)}...\n`);
      console.log("✅ Validação de montagem concluída com sucesso em modo Dry-Run!");
      return;
    }

    // 3. Validação Fail-Closed do Segredo HMAC de Descadastro (antes de qualquer envio real)
    const sampleToken = generateUnsubscribeToken(subscribers[0]);
    if (!sampleToken) {
      const secretMissingMsg =
        "Segredo de assinatura de descadastro ausente (NEWSLETTER_UNSUBSCRIBE_SECRET / ADMIN_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY). Envio abortado por segurança (fail-closed).";
      console.error(`❌ ${secretMissingMsg}`);
      await updateNewsletterDispatchStatus("failed", secretMissingMsg);
      await logAITask({
        service: "newsletter",
        action: "send_weekly_newsletter",
        level: "critical",
        status: "failed",
        task_completed: false,
        failure_reason_code: "UNSUBSCRIBE_SECRET_MISSING",
        message: secretMissingMsg,
      });
      process.exit(1);
    }

    // 4. Validação da Chave Resend
    if (!resendApiKey || resendApiKey.includes("your-api-key")) {
      const resendMissingMsg =
        "Chave RESEND_API_KEY não configurada no ambiente. Configure no .env.local ou secrets.";
      console.error(`❌ ${resendMissingMsg}`);
      await updateNewsletterDispatchStatus("failed", resendMissingMsg);
      await logAITask({
        service: "newsletter",
        action: "send_weekly_newsletter",
        level: "error",
        status: "failed",
        task_completed: false,
        failure_reason_code: "RESEND_KEY_MISSING",
        message: resendMissingMsg,
      });
      process.exit(1);
    }

    const resend = new Resend(resendApiKey);

    console.log(`\n🚀 [3/4] Iniciando disparos com Resend para ${subscribers.length} destinatário(s)...`);

    let sentCount = 0;
    let failedCount = 0;

    // Disparo iterativo com personalização do link de unsubscribe por inscrito
    for (let i = 0; i < subscribers.length; i++) {
      const email = subscribers[i];
      const maskedEmail = maskEmailForLog(email);
      const token = generateUnsubscribeToken(email);
      if (!token) {
        console.error(
          `  ❌ [${i + 1}/${subscribers.length}] Token de descadastro vazio para ${maskedEmail}. Abortando item.`
        );
        failedCount++;
        continue;
      }

      const subject = `🎮 Resumo Gamer: ${featuredPost.title}`;
      const { html, text } = buildWeeklyNewsletterTemplate({
        featuredPost,
        secondaryPosts,
        deals,
        subscriberEmail: email,
        siteUrl,
        unsubscribeToken: token,
      });

      const oneClickUrl = `${siteUrl}/api/newsletter/unsubscribe?email=${encodeURIComponent(
        email
      )}&token=${encodeURIComponent(token)}`;

      try {
        const { data, error } = await resend.emails.send({
          from: effectiveFromEmail,
          to: email,
          subject: subject,
          html: html,
          text: text,
          headers: {
            "List-Unsubscribe": `<${oneClickUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        });

        if (error) {
          console.error(`  ❌ [${i + 1}/${subscribers.length}] Falha para ${maskedEmail}:`, error.message);
          failedCount++;
          await logAITask({
            service: "newsletter",
            action: "send_newsletter_email",
            level: "error",
            status: "failed",
            task_completed: false,
            failure_reason_code: "RESEND_BATCH_ERROR",
            message: `Falha ao enviar e-mail para ${maskedEmail}: ${error.message}`,
            error: error.message,
            metadata: { email: maskedEmail, subject, index: i + 1, total: subscribers.length },
            is_retryable: true,
          });
        } else {
          console.log(`  ✅ [${i + 1}/${subscribers.length}] Enviado com sucesso para ${maskedEmail} (ID: ${data?.id})`);
          sentCount++;
        }

        // Intervalo de segurança para respeitar limites de taxa da Resend (ex: 200ms)
        if (i < subscribers.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      } catch (err: any) {
        console.error(`  ❌ [${i + 1}/${subscribers.length}] Exceção para ${maskedEmail}:`, err.message);
        failedCount++;
        await logAITask({
          service: "newsletter",
          action: "send_newsletter_email",
          level: "error",
          status: "failed",
          task_completed: false,
          failure_reason_code: "RESEND_BATCH_ERROR",
          message: `Exceção ao disparar e-mail para ${maskedEmail}: ${err?.message || err}`,
          error: err,
          metadata: { email: maskedEmail, subject, index: i + 1, total: subscribers.length },
          is_retryable: true,
        });
      }
    }

    const finalStatus = failedCount > 0 && sentCount === 0 ? "failed" : "success";
    const finalSummary = `Concluído: ${sentCount} enviados com sucesso, ${failedCount} falhas.`;
    await updateNewsletterDispatchStatus(finalStatus, finalSummary);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log("\n====================================================================");
    console.log("📊 [4/4] RELATÓRIO DO DISPARO DA NEWSLETTER");
    console.log("====================================================================");
    console.log(`⏱️ Tempo decorrido: ${elapsed}s`);
    console.log(`📫 Total processados: ${subscribers.length}`);
    console.log(`✅ Sucessos: ${sentCount}`);
    console.log(`❌ Falhas: ${failedCount}`);
    console.log("====================================================================\n");

    if (failedCount > 0 && sentCount === 0) {
      await logAIFailure(
        "newsletter",
        "send_weekly_newsletter_cycle",
        `Disparo semanal falhou integralmente: 0 enviados, ${failedCount} falhas`,
        {
          failureReasonCode: "RESEND_BATCH_ERROR",
          metadata: { sentCount, failedCount, total: subscribers.length, elapsed },
        }
      );
    } else {
      await logAISuccess(
        "newsletter",
        "send_weekly_newsletter_cycle",
        `Disparo semanal concluído: ${sentCount} enviados com sucesso, ${failedCount} falhas.`,
        {
          sentCount,
          failedCount,
          total: subscribers.length,
          elapsed,
        }
      );
    }
  } catch (error: any) {
    const criticalMsg = `Falha crítica no pipeline da newsletter: ${error?.message || error}`;
    console.error("❌", criticalMsg);
    await updateNewsletterDispatchStatus("failed", criticalMsg);
    await logAITask({
      service: "newsletter",
      action: "send_weekly_newsletter_cycle",
      level: "critical",
      status: "failed",
      task_completed: false,
      failure_reason_code: "RESEND_BATCH_ERROR",
      message: criticalMsg,
      error: error,
    });
    process.exit(1);
  }
}

runWeeklyNewsletter();
