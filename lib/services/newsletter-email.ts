import { SupabaseClient } from "@supabase/supabase-js";
import {
  AffiliateProduct,
  Database,
  NewsletterSettings,
  Post,
} from "@/types/database";
import { MOCK_POSTS } from "@/lib/data/mock-news";
import { MOCK_AFFILIATE_PRODUCTS } from "@/lib/data/affiliates";
import { isCuratedProductEligible } from "@/lib/services/affiliate-curation";
import { generateUnsubscribeToken } from "@/lib/utils/security";
import { deriveSubscriberStatus } from "@/lib/utils";

export { deriveSubscriberStatus };

const DEFAULT_FALLBACK_FROM = "Made By AI Games <newsletter@madebyaigames.work>";

/**
 * Escapa caracteres HTML especiais para prevenir injeção de markup/atributos em templates de e-mail.
 */
export function escapeHtml(value: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Detecta erro de coluna inexistente (PostgreSQL 42703 ou PostgREST PGRST204)
 * para garantir retrocompatibilidade zero-downtime antes de migrations.
 */
export function isMissingColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error?.code || "");
  const message = String(error?.message || error?.details || "");
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /column .* does not exist/i.test(message) ||
    /could not find the .* column/i.test(message)
  );
}

/**
 * Resolve o remetente (From) da newsletter unificando configurações do banco (`newsletter_settings`)
 * e variáveis de ambiente (`RESEND_FROM_EMAIL`), ignorando valores legados (`AIGamePortal` / `aigameportal.com` / `madebyai.work`).
 */
export function resolveNewsletterFromAddress(
  settings?: Pick<NewsletterSettings, "sender_name" | "sender_email"> | null
): string {
  const dbEmail = (settings?.sender_email || "").trim();
  const dbName = (settings?.sender_name || "").trim();
  const envFrom = (process.env.RESEND_FROM_EMAIL || "").trim();

  const lowerDbEmail = dbEmail.toLowerCase();
  const isDbEmailValid = Boolean(
    dbEmail &&
      dbEmail.includes("@") &&
      !lowerDbEmail.includes("@aigameportal.com") &&
      !lowerDbEmail.includes("@madebyai.work")
  );
  const isDbNameCustomAndValid = Boolean(dbName && dbName !== "AIGamePortal");

  if (isDbEmailValid && isDbNameCustomAndValid) {
    if (dbEmail.includes("<") && dbEmail.includes(">")) {
      return dbEmail;
    }
    return `${dbName} <${dbEmail}>`;
  }

  if (envFrom) {
    return envFrom;
  }

  if (isDbEmailValid) {
    if (dbEmail.includes("<") && dbEmail.includes(">")) {
      return dbEmail;
    }
    const safeName = isDbNameCustomAndValid ? dbName : "Made By AI Games";
    return `${safeName} <${dbEmail}>`;
  }

  return DEFAULT_FALLBACK_FROM;
}

/**
 * Busca os Top 5 artigos publicados (últimos 7 dias por visualizações + desempate por publicação)
 * e ofertas afiliadas elegíveis para compor uma edição da newsletter.
 */
export async function fetchNewsletterEditionContent(
  supabase: SupabaseClient<Database> | null
): Promise<{ articles: Post[]; deals: AffiliateProduct[] }> {
  const articles = await fetchTopArticles(supabase);
  const deals = await fetchFeaturedDeals(supabase);
  return { articles, deals };
}

async function fetchTopArticles(
  supabase: SupabaseClient<Database> | null
): Promise<Post[]> {
  if (!supabase) {
    console.log("⚠️ Supabase não configurado. Utilizando artigos do catálogo mock.");
    return [...MOCK_POSTS].sort((a, b) => b.views_count - a.views_count).slice(0, 5);
  }

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: recentPosts, error: recentError } = await supabase
    .from("posts")
    .select(`
      *,
      categories (*),
      sources (*)
    `)
    .eq("status", "published")
    .gte("published_at", sevenDaysAgo)
    .order("views_count", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(5);

  if (!recentError && recentPosts && recentPosts.length >= 3) {
    console.log(`📰 Encontrados ${recentPosts.length} artigos populares dos últimos 7 dias.`);
    return recentPosts as Post[];
  }

  console.log("ℹ️ Menos de 3 artigos nos últimos 7 dias. Buscando os 5 artigos publicados mais recentes...");
  const { data: fallbackPosts, error: fallbackError } = await supabase
    .from("posts")
    .select(`
      *,
      categories (*),
      sources (*)
    `)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(5);

  if (fallbackError || !fallbackPosts || fallbackPosts.length === 0) {
    console.warn("⚠️ Nenhum artigo retornado do Supabase. Utilizando mock.");
    return [...MOCK_POSTS].slice(0, 5);
  }

  return fallbackPosts as Post[];
}

async function fetchFeaturedDeals(
  supabase: SupabaseClient<Database> | null
): Promise<AffiliateProduct[]> {
  const curatedFallback = MOCK_AFFILIATE_PRODUCTS.filter(isCuratedProductEligible).slice(0, 4);

  if (!supabase) {
    return curatedFallback;
  }

  const { data: products, error } = await supabase
    .from("affiliate_products")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error || !products || products.length === 0) {
    return curatedFallback;
  }

  const eligible = (products as AffiliateProduct[]).filter(isCuratedProductEligible);
  return eligible.length > 0 ? eligible.slice(0, 4) : curatedFallback;
}

/**
 * Compila o template HTML responsivo e a versão em texto puro da edição semanal da Newsletter.
 */
export function buildWeeklyNewsletterTemplate(params: {
  featuredPost: Post;
  secondaryPosts: Post[];
  deals: AffiliateProduct[];
  subscriberEmail: string;
  siteUrl: string;
  unsubscribeToken?: string;
}): { html: string; text: string } {
  const { featuredPost, secondaryPosts, deals, subscriberEmail, siteUrl, unsubscribeToken } = params;
  const cleanSiteUrl = siteUrl.replace(/\/+$/, "");
  const token =
    unsubscribeToken !== undefined
      ? unsubscribeToken
      : generateUnsubscribeToken(subscriberEmail);
  const unsubscribeUrl = token
    ? `${cleanSiteUrl}/newsletter/unsubscribe?email=${encodeURIComponent(
        subscriberEmail
      )}&token=${encodeURIComponent(token)}`
    : `${cleanSiteUrl}/newsletter/unsubscribe`;
  const featuredUrl = `${cleanSiteUrl}/noticias/${featuredPost.slug}`;
  const currentDate = new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const featuredCategory = featuredPost.categories?.name || "Destaque da Semana";
  const featuredImage =
    featuredPost.cover_image_url && featuredPost.cover_image_url.startsWith("http")
      ? featuredPost.cover_image_url
      : `${cleanSiteUrl}/og-image.png`;

  const safeCleanSiteUrl = escapeHtml(cleanSiteUrl);
  const safeUnsubscribeUrl = escapeHtml(unsubscribeUrl);
  const safeSubscriberEmail = escapeHtml(subscriberEmail);
  const safeFeaturedUrl = escapeHtml(featuredUrl);
  const safeFeaturedImage = escapeHtml(featuredImage);
  const safeFeaturedTitle = escapeHtml(featuredPost.title);
  const safeFeaturedCategory = escapeHtml(featuredCategory);
  const safeCurrentDate = escapeHtml(currentDate);

  const tldrBullets =
    featuredPost.tldr && featuredPost.tldr.length > 0
      ? featuredPost.tldr
          .map(
            (b) =>
              `<tr><td style="padding: 4px 0; color: #cbd5e1; font-size: 13px; line-height: 1.5;">⚡ ${escapeHtml(b)}</td></tr>`
          )
          .join("")
      : `<tr><td style="color: #cbd5e1; font-size: 13px;">${escapeHtml(featuredPost.excerpt || "")}</td></tr>`;

  const secondaryHtml = secondaryPosts
    .map((post, idx) => {
      const postUrl = `${cleanSiteUrl}/noticias/${post.slug}`;
      const catName = post.categories?.name || "Games";
      const summary =
        post.excerpt || (post.tldr && post.tldr[0]) || "Confira todos os detalhes desta matéria no portal.";

      return `
        <!-- Artigo Secundário ${idx + 1} -->
        <tr>
          <td style="padding: 16px 0; border-bottom: 1px solid #1f293d;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td>
                  <span style="display: inline-block; font-size: 11px; font-weight: 700; color: #06b6d4; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">
                    ${escapeHtml(catName)}
                  </span>
                  <h3 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; line-height: 1.4;">
                    <a href="${escapeHtml(postUrl)}" style="color: #ffffff; text-decoration: none;" target="_blank">
                      ${escapeHtml(post.title)}
                    </a>
                  </h3>
                  <p style="margin: 0 0 8px 0; font-size: 13px; color: #94a3b8; line-height: 1.5;">
                    ${escapeHtml(summary)}
                  </p>
                  <a href="${escapeHtml(postUrl)}" style="font-size: 12px; font-weight: 600; color: #a78bfa; text-decoration: none;" target="_blank">
                    Ler matéria completa →
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `;
    })
    .join("");

  const dealsHtml = deals
    .map((deal) => {
      const dealUrl = deal.id
        ? `${cleanSiteUrl}/api/out/${encodeURIComponent(deal.id)}?ref=newsletter`
        : deal.affiliate_url;
      const priceText =
        deal.price_estimate && deal.price_estimate > 0
          ? `R$ ${deal.price_estimate.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
          : "Ver Melhor Preço";

      return `
        <!-- Deal Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 12px; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 12px; overflow: hidden;">
          <tr>
            <td style="padding: 16px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="70" valign="top" style="padding-right: 14px;">
                    <img src="${escapeHtml(deal.image_url)}" alt="${escapeHtml(deal.title)}" width="70" height="70" style="display: block; border-radius: 8px; object-fit: cover; border: 0;" />
                  </td>
                  <td valign="middle">
                    <span style="font-size: 10px; font-weight: 700; color: #06b6d4; text-transform: uppercase;">
                      ${escapeHtml(deal.store_name)}
                    </span>
                    <h4 style="margin: 2px 0 6px 0; font-size: 14px; font-weight: 600; color: #ffffff; line-height: 1.3;">
                      ${escapeHtml(deal.title)}
                    </h4>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="font-size: 13px; font-weight: 700; color: #10b981; padding-right: 12px;">
                          ${escapeHtml(priceText)}
                        </td>
                        <td>
                          <a href="${escapeHtml(dealUrl)}" target="_blank" style="display: inline-block; padding: 6px 14px; background-color: #8b5cf6; color: #ffffff; font-size: 11px; font-weight: 700; text-decoration: none; border-radius: 6px;">
                            Aproveitar
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      `;
    })
    .join("");

  const html = `
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>Resumo Gamer da Semana • Made By AI Games</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    table { border-collapse: collapse !important; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #090d16; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
    @media screen and (max-width: 600px) {
      .container-table { width: 100% !important; }
      .mobile-padding { padding-left: 16px !important; padding-right: 16px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #090d16; color: #f8fafc;">
  <div style="display: none; font-size: 1px; color: #090d16; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden;">
    🎮 O resumo definitivo com as 5 principais notícias e as melhores ofertas gamer da semana selecionadas por IA.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #090d16;">
    <tr>
      <td align="center" style="padding: 24px 8px;">
        <table role="presentation" class="container-table" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; width: 100%; background-color: #111827; border: 1px solid #1f293d; border-radius: 16px; overflow: hidden;">
          <tr>
            <td style="padding: 28px 24px 20px 24px; background: linear-gradient(135deg, #1e1b4b 0%, #111827 100%); border-bottom: 1px solid #1f293d; text-align: center;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <span style="display: inline-block; padding: 4px 12px; background-color: rgba(139, 92, 246, 0.2); border: 1px solid rgba(139, 92, 246, 0.4); border-radius: 20px; font-size: 11px; font-weight: 700; color: #a78bfa; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 10px;">
                      ⚡ Resumo Semanal da Comunidade
                    </span>
                    <h1 style="margin: 0; font-size: 26px; font-weight: 900; letter-spacing: -0.5px; color: #ffffff;">
                      MADE BY <span style="color: #8b5cf6;">AI GAMES</span>
                    </h1>
                    <p style="margin: 6px 0 0 0; font-size: 12px; color: #94a3b8;">
                      Edição de ${safeCurrentDate} • Curadoria Autônoma com IA
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #0f172a; border: 1px solid #1e293b; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td>
                    <a href="${safeFeaturedUrl}" target="_blank" style="text-decoration: none; display: block;">
                      <img src="${safeFeaturedImage}" alt="${safeFeaturedTitle}" width="550" style="display: block; width: 100%; max-width: 550px; height: auto; border: 0;" />
                    </a>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 20px;">
                    <span style="display: inline-block; font-size: 11px; font-weight: 700; color: #8b5cf6; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
                      🔥 Notícia Mais Quente da Semana • ${safeFeaturedCategory}
                    </span>
                    <h2 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 800; line-height: 1.3;">
                      <a href="${safeFeaturedUrl}" style="color: #ffffff; text-decoration: none;" target="_blank">
                        ${safeFeaturedTitle}
                      </a>
                    </h2>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 18px;">
                      ${tldrBullets}
                    </table>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" style="border-radius: 8px; background-color: #8b5cf6;">
                          <a href="${safeFeaturedUrl}" target="_blank" style="display: inline-block; padding: 12px 24px; font-size: 13px; font-weight: 700; color: #ffffff; text-decoration: none; border-radius: 8px;">
                            Ler Matéria Completa →
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 24px 20px 24px;">
              <h3 style="margin: 0 0 14px 0; font-size: 16px; font-weight: 800; color: #f8fafc; border-left: 3px solid #8b5cf6; padding-left: 10px; text-transform: uppercase; letter-spacing: 0.5px;">
                Mais Lidas da Semana
              </h3>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${secondaryHtml}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 24px 24px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background: linear-gradient(180deg, rgba(6, 182, 212, 0.08) 0%, rgba(139, 92, 246, 0.05) 100%); border: 1px solid rgba(6, 182, 212, 0.3); border-radius: 12px; padding: 20px;">
                <tr>
                  <td>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 14px;">
                      <tr>
                        <td>
                          <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #ffffff; letter-spacing: -0.3px;">
                            🛒 Ofertas Gamer da Semana
                          </h3>
                          <p style="margin: 4px 0 0 0; font-size: 12px; color: #94a3b8;">
                            Preços promocionais verificados em nossos parceiros oficiais.
                          </p>
                        </td>
                      </tr>
                    </table>
                    ${dealsHtml}
                    <p style="margin: 10px 0 0 0; font-size: 11px; color: #64748b; text-align: center;">
                      *Comprando pelos nossos links, o Made By AI Games pode receber uma comissão sem custo adicional para você.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 24px; background-color: #0b0f19; border-top: 1px solid #1f293d; text-align: center;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="font-size: 12px; color: #64748b; line-height: 1.6;">
                    <p style="margin: 0 0 8px 0;">
                      Você está recebendo este e-mail porque se cadastrou na newsletter de <strong style="color: #94a3b8;">${safeSubscriberEmail}</strong> no Made By AI Games.
                    </p>
                    <p style="margin: 0 0 14px 0;">
                      Jornalismo Gamer com Curadoria por IA • Feito com Next.js, Supabase e Resend.
                    </p>
                    <p style="margin: 0;">
                      <a href="${safeCleanSiteUrl}" style="color: #8b5cf6; text-decoration: underline;" target="_blank">Acessar Portal</a>
                      &nbsp;•&nbsp;
                      <a href="${safeCleanSiteUrl}/transparencia-editorial" style="color: #8b5cf6; text-decoration: underline;" target="_blank">Transparência Editorial</a>
                      &nbsp;•&nbsp;
                      <a href="${safeUnsubscribeUrl}" style="color: #ef4444; font-weight: 700; text-decoration: underline;" target="_blank">
                        Cancelar Inscrição (Unsubscribe)
                      </a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  const text = `
MADE BY AI GAMES • RESUMO GAMER DA SEMANA
Edição de: ${currentDate}

==================================================
🔥 NOTÍCIA MAIS QUENTE DA SEMANA
==================================================
${featuredPost.title}
Categoria: ${featuredCategory}
Link: ${featuredUrl}

${featuredPost.tldr?.map((b) => `- ${b}`).join("\n") || featuredPost.excerpt || ""}

==================================================
📰 MAIS LIDAS DA SEMANA
==================================================
${secondaryPosts
  .map((p, idx) => `${idx + 1}. ${p.title}\nLink: ${cleanSiteUrl}/noticias/${p.slug}\n`)
  .join("\n")}

==================================================
🛒 OFERTAS GAMER EM DESTAQUE
==================================================
${deals
  .map((d) => {
    const dealTextUrl = d.id
      ? `${cleanSiteUrl}/api/out/${encodeURIComponent(d.id)}?ref=newsletter`
      : d.affiliate_url;
    return `• ${d.title} (${d.store_name})\n  Preço: ${
      d.price_estimate ? `R$ ${d.price_estimate.toFixed(2)}` : "Consulte"
    }\n  Link: ${dealTextUrl}`;
  })
  .join("\n\n")}

==================================================
Você recebeu este e-mail porque está cadastrado em ${subscriberEmail}.
Para cancelar sua inscrição, acesse: ${unsubscribeUrl}
Made By AI Games © 2026.
  `.trim();

  return { html, text };
}

/**
 * Compila o e-mail transacional de confirmação Double Opt-In.
 */
export function buildDoubleOptInEmailTemplate(params: {
  subscriberEmail: string;
  confirmUrl: string;
  siteUrl: string;
  expiresHours?: number;
}): { html: string; text: string } {
  const { subscriberEmail, confirmUrl, siteUrl, expiresHours = 48 } = params;
  const cleanSiteUrl = siteUrl.replace(/\/+$/, "");
  const safeSubscriberEmail = escapeHtml(subscriberEmail);
  const safeConfirmUrl = escapeHtml(confirmUrl);
  const safeCleanSiteUrl = escapeHtml(cleanSiteUrl);

  const html = `
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Confirme sua Inscrição • Made By AI Games</title>
</head>
<body style="margin: 0; padding: 0; background-color: #090d16; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #090d16;">
    <tr>
      <td align="center" style="padding: 32px 12px;">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px; width: 100%; background-color: #111827; border: 1px solid #1f293d; border-radius: 16px; overflow: hidden;">
          <tr>
            <td style="padding: 28px 24px 20px 24px; background: linear-gradient(135deg, #1e1b4b 0%, #111827 100%); border-bottom: 1px solid #1f293d; text-align: center;">
              <span style="display: inline-block; padding: 4px 12px; background-color: rgba(6, 182, 212, 0.15); border: 1px solid rgba(6, 182, 212, 0.35); border-radius: 20px; font-size: 11px; font-weight: 700; color: #06b6d4; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 10px;">
                Confirmação de E-mail (Double Opt-In)
              </span>
              <h1 style="margin: 0; font-size: 24px; font-weight: 900; color: #ffffff;">
                MADE BY <span style="color: #8b5cf6;">AI GAMES</span>
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px 24px; text-align: center;">
              <h2 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 800; color: #ffffff;">
                Confirme sua inscrição na Newsletter Gamer 🎮
              </h2>
              <p style="margin: 0 0 20px 0; font-size: 14px; color: #cbd5e1; line-height: 1.6;">
                Recebemos uma solicitação para inscrever o endereço <strong style="color: #06b6d4;">${safeSubscriberEmail}</strong> no nosso resumo semanal com as notícias e ofertas mais relevantes do universo gamer.
              </p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 0 auto 20px auto;">
                <tr>
                  <td align="center" style="border-radius: 10px; background-color: #8b5cf6;">
                    <a href="${safeConfirmUrl}" target="_blank" style="display: inline-block; padding: 14px 28px; font-size: 14px; font-weight: 700; color: #ffffff; text-decoration: none; border-radius: 10px;">
                      Confirmar Minha Inscrição →
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin: 0 0 12px 0; font-size: 12px; color: #94a3b8; line-height: 1.5;">
                Este link é válido por <strong>${expiresHours} horas</strong>.
              </p>
              <p style="margin: 0; font-size: 11px; color: #64748b; line-height: 1.5;">
                Se você não solicitou esta inscrição (ou cancelou anteriormente e não deseja retornar), basta ignorar este e-mail — nenhuma alteração será feita na sua conta.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 18px 24px; background-color: #0b0f19; border-top: 1px solid #1f293d; text-align: center; font-size: 11px; color: #64748b;">
              <a href="${safeCleanSiteUrl}" style="color: #8b5cf6; text-decoration: underline;" target="_blank">Made By AI Games</a>
              &nbsp;•&nbsp; Disparo único semanal aos domingos.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  const text = `
MADE BY AI GAMES • CONFIRMAÇÃO DE INSCRIÇÃO (DOUBLE OPT-IN)

Recebemos uma solicitação para inscrever ${subscriberEmail} na Newsletter Semanal do Made By AI Games.

Para confirmar e ativar sua inscrição, acesse o link abaixo (válido por ${expiresHours} horas):
${confirmUrl}

Se você não solicitou esta inscrição, basta ignorar este e-mail — nenhuma alteração será feita.

Made By AI Games • ${cleanSiteUrl}
  `.trim();

  return { html, text };
}
