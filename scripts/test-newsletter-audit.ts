import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import {
  generateSubscribeConfirmToken,
  generateUnsubscribeToken,
  isAllowedSameSiteOrigin,
  isBlockedTestEmail,
  maskEmailForLog,
  verifySubscribeConfirmToken,
} from "@/lib/utils/security";
import {
  buildDoubleOptInEmailTemplate,
  buildWeeklyNewsletterTemplate,
  resolveNewsletterFromAddress,
} from "@/lib/services/newsletter-email";
import { MOCK_POSTS } from "@/lib/data/mock-news";
import { MOCK_AFFILIATE_PRODUCTS } from "@/lib/data/affiliates";
import { isDistributedRateLimitConfigured, rateLimit } from "@/lib/utils/rate-limit";

// Garante isolamento total do Supabase de produção e Redis real antes de importar route handlers
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.SUPABASE_SECRET_KEY;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
delete process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.NEXT_PUBLIC_SITE_URL = "https://madebyaigames.work";
process.env.NEWSLETTER_UNSUBSCRIBE_SECRET = "audit_test_secret_key_for_newsletter_2026_1234";

async function runTests() {
  console.log("=== INICIANDO SUÍTE DE TESTES DE AUDITORIA DA NEWSLETTER (ISOLADA) ===\n");

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, label: string, detail?: unknown) {
    total++;
    if (condition) {
      console.log(`  ✅ [PASS] ${label}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${label}`, detail ?? "");
      process.exit(1);
    }
  }

  // ---------------------------------------------------------------------------
  // 1. Proteção CSRF Same-Site (isAllowedSameSiteOrigin)
  // ---------------------------------------------------------------------------
  console.log("[TESTE 1] Validação CSRF Same-Site (isAllowedSameSiteOrigin):");
  const siteUrl = "https://madebyaigames.work";

  assert(
    isAllowedSameSiteOrigin("https://madebyaigames.work", null, siteUrl) === true,
    "1.1: Aceita domínio apex (https://madebyaigames.work)"
  );
  assert(
    isAllowedSameSiteOrigin("https://www.madebyaigames.work", null, siteUrl) === true,
    "1.2: Aceita subdomínio www (https://www.madebyaigames.work)"
  );
  assert(
    isAllowedSameSiteOrigin(null, null, siteUrl) === true,
    "1.3: Aceita requisições sem Origin/Referer (RFC 8058 One-Click)"
  );
  assert(
    isAllowedSameSiteOrigin("https://evil.com", null, siteUrl) === false,
    "1.4: Bloqueia domínio externo malicioso (https://evil.com)"
  );
  assert(
    isAllowedSameSiteOrigin("https://localhost.attacker.com", null, siteUrl) === false,
    "1.5: Bloqueia spoof de substring localhost (https://localhost.attacker.com)"
  );
  assert(
    isAllowedSameSiteOrigin("https://evil-localhost.com", null, siteUrl) === false,
    "1.6: Bloqueia spoof de substring evil-localhost.com"
  );
  assert(
    isAllowedSameSiteOrigin("https://evil.com", "https://madebyaigames.work/newsletter/unsubscribe", siteUrl) === false,
    "1.7: Rejeita Origin inválido mesmo quando Referer aponta para o portal"
  );

  // ---------------------------------------------------------------------------
  // 2. Bloqueio de Domínios Reservados de Teste & Mascaramento (isBlockedTestEmail)
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 2] Filtro de Domínios de Teste e Mascaramento LGPD:");
  assert(isBlockedTestEmail("burst_test_1@example.com") === true, "2.1: Bloqueia @example.com");
  assert(isBlockedTestEmail("qa@example.org") === true, "2.2: Bloqueia @example.org");
  assert(isBlockedTestEmail("humano_valido_teste@madebyai.games") === true, "2.3: Bloqueia @madebyai.games");
  assert(isBlockedTestEmail("bot@foo.invalid") === true, "2.4: Bloqueia TLD .invalid");
  assert(isBlockedTestEmail("bot@foo.test") === true, "2.5: Bloqueia TLD .test");
  assert(isBlockedTestEmail("leitor@gmail.com") === false, "2.6: Permite @gmail.com");
  assert(isBlockedTestEmail("leitor@yahoo.com") === false, "2.7: Permite @yahoo.com");
  assert(maskEmailForLog("gamer@dominio.com") === "ga***@dominio.com", "2.8: Mascara e-mail preservando privacidade");

  // ---------------------------------------------------------------------------
  // 3. POST /api/newsletter/subscribe
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 3] Rota POST /api/newsletter/subscribe:");
  const { POST: subscribeHandler } = await import("@/app/api/newsletter/subscribe/route");

  const blockedRes = await subscribeHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.1",
      },
      body: JSON.stringify({ email: "teste@example.com", website_url_hp: "" }),
    })
  );
  assert(blockedRes.status === 400, "3.1: Rejeita e-mail de domínio de teste (@example.com) com HTTP 400");

  const hpRes = await subscribeHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.2",
      },
      body: JSON.stringify({ email: "bot@gmail.com", website_url_hp: "http://spam.site" }),
    })
  );
  const hpData = await hpRes.json();
  assert(hpRes.status === 200 && hpData.success === true && !hpData.mock, "3.2: Honeypot retorna HTTP 200 silent discard sem gravar");

  // Testa falha explícita 503 quando apenas anon key está presente (sem service_role)
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_key_for_test_only";
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  const noServiceRoleSubRes = await subscribeHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.3",
      },
      body: JSON.stringify({ email: "gamer@gmail.com", website_url_hp: "" }),
    })
  );
  assert(
    noServiceRoleSubRes.status === 503,
    `3.3: Sem SUPABASE_SERVICE_ROLE_KEY retorna HTTP 503 em vez de cair na anon key (obtido: ${noServiceRoleSubRes.status})`
  );

  // Restaura ambiente offline para os testes seguintes
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // ---------------------------------------------------------------------------
  // 4. GET e POST /api/newsletter/unsubscribe
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 4] Rotas GET e POST /api/newsletter/unsubscribe:");
  const { GET: unsubGetHandler, POST: unsubPostHandler } = await import(
    "@/app/api/newsletter/unsubscribe/route"
  );

  const testEmail = "leitor.real@gmail.com";
  const validToken = generateUnsubscribeToken(testEmail);
  assert(validToken.length === 64, "4.1: Token HMAC-SHA256 gerado com 64 caracteres");

  const getRes = await unsubGetHandler(
    new NextRequest(
      `https://madebyaigames.work/api/newsletter/unsubscribe?email=${encodeURIComponent(testEmail)}&token=${validToken}`
    )
  );
  const redirectLocation = getRes.headers.get("location") || "";
  assert(
    getRes.status === 307 &&
      redirectLocation.startsWith("https://madebyaigames.work/newsletter/unsubscribe") &&
      !redirectLocation.includes("aigameportal.com"),
    `4.2: GET redireciona para https://madebyaigames.work/newsletter/unsubscribe (location=${redirectLocation})`
  );

  // POST com Origin www.madebyaigames.work e token válido -> 200 (mock offline)
  const wwwRes = await unsubPostHandler(
    new NextRequest("https://www.madebyaigames.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://www.madebyaigames.work",
        "cf-connecting-ip": "198.51.100.4",
      },
      body: JSON.stringify({ email: testEmail, token: validToken }),
    })
  );
  assert(wwwRes.status === 200, `4.3: POST com Origin www.madebyaigames.work e token válido aceito (status=${wwwRes.status})`);

  // POST com Origin localhost.evil.com -> 403
  const spoofOriginRes = await unsubPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://localhost.evil.com",
        "cf-connecting-ip": "198.51.100.5",
      },
      body: JSON.stringify({ email: testEmail, token: validToken }),
    })
  );
  assert(spoofOriginRes.status === 403, `4.4: POST com Origin localhost.evil.com bloqueado com HTTP 403 (status=${spoofOriginRes.status})`);

  // POST com token inválido -> 403
  const badTokenRes = await unsubPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.6",
      },
      body: JSON.stringify({ email: testEmail, token: "token_invalido_forjado" }),
    })
  );
  assert(badTokenRes.status === 403, `4.5: POST com token inválido bloqueado com HTTP 403 (status=${badTokenRes.status})`);

  // POST RFC 8058 One-Click (form-urlencoded + query params, sem Origin/Referer) -> 200
  const rfc8058Res = await unsubPostHandler(
    new NextRequest(
      `https://madebyaigames.work/api/newsletter/unsubscribe?email=${encodeURIComponent(testEmail)}&token=${validToken}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "198.51.100.7",
        },
        body: "List-Unsubscribe=One-Click",
      }
    )
  );
  assert(
    rfc8058Res.status === 200,
    `4.6: POST RFC 8058 One-Click sem Origin/Referer processado com sucesso (status=${rfc8058Res.status})`
  );

  // POST sem SUPABASE_SERVICE_ROLE_KEY (apenas anon) -> 503
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_key_for_test_only";
  const noServiceRoleUnsubRes = await unsubPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.8",
      },
      body: JSON.stringify({ email: testEmail, token: validToken }),
    })
  );
  assert(
    noServiceRoleUnsubRes.status === 503,
    `4.7: Unsubscribe sem SUPABASE_SERVICE_ROLE_KEY retorna HTTP 503 (status=${noServiceRoleUnsubRes.status})`
  );
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // ---------------------------------------------------------------------------
  // 5. Tokens Double Opt-In e Isolamento Cruzado (confirm: vs unsubscribe)
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 5] Tokens Double Opt-In (generateSubscribeConfirmToken / verifySubscribeConfirmToken):");
  const confirmData = generateSubscribeConfirmToken(testEmail);
  assert(
    confirmData !== null && confirmData.token.length === 64 && confirmData.expiresAt > Date.now(),
    "5.1: Token Double Opt-In gerado com 64 chars e expiração futura"
  );
  const validConfirmCheck = verifySubscribeConfirmToken(
    testEmail,
    confirmData!.token,
    confirmData!.expiresAt
  );
  assert(
    validConfirmCheck.valid === true && validConfirmCheck.expired === false,
    "5.2: Token Double Opt-In válido verificado com sucesso"
  );
  const tamperedConfirmCheck = verifySubscribeConfirmToken(
    testEmail,
    confirmData!.token.slice(0, -1) + (confirmData!.token.endsWith("a") ? "b" : "a"),
    confirmData!.expiresAt
  );
  assert(
    tamperedConfirmCheck.valid === false && tamperedConfirmCheck.expired === false,
    "5.3: Token Double Opt-In adulterado rejeitado"
  );
  const expiredConfirm = generateSubscribeConfirmToken(testEmail, -10_000);
  const expiredConfirmCheck = verifySubscribeConfirmToken(
    testEmail,
    expiredConfirm!.token,
    expiredConfirm!.expiresAt
  );
  assert(
    expiredConfirmCheck.valid === false && expiredConfirmCheck.expired === true,
    "5.4: Token Double Opt-In expirado detectado corretamente"
  );
  // Isolamento cruzado: token de unsubscribe NÃO pode validar como token de confirmação
  const crossCheck = verifySubscribeConfirmToken(testEmail, validToken, confirmData!.expiresAt);
  assert(
    crossCheck.valid === false,
    "5.5: Isolamento cruzado entre token de unsubscribe e token de confirm"
  );

  // ---------------------------------------------------------------------------
  // 6. Rotas GET e POST /api/newsletter/confirm
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 6] Rotas GET e POST /api/newsletter/confirm:");
  const { GET: confirmGetHandler, POST: confirmPostHandler } = await import(
    "@/app/api/newsletter/confirm/route"
  );

  const confirmGetRes = await confirmGetHandler(
    new NextRequest(
      `https://madebyaigames.work/api/newsletter/confirm?email=${encodeURIComponent(testEmail)}&token=${confirmData!.token}&exp=${confirmData!.expiresAt}`
    )
  );
  const confirmLoc = confirmGetRes.headers.get("location") || "";
  assert(
    confirmGetRes.status === 307 && confirmLoc.startsWith("https://madebyaigames.work/newsletter/confirm"),
    `6.1: GET /api/newsletter/confirm redireciona de forma idempotente (location=${confirmLoc})`
  );

  const confirmPostOk = await confirmPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://www.madebyaigames.work",
        "cf-connecting-ip": "198.51.100.31",
      },
      body: JSON.stringify({
        email: testEmail,
        token: confirmData!.token,
        exp: confirmData!.expiresAt,
      }),
    })
  );
  assert(confirmPostOk.status === 200, `6.2: POST /api/newsletter/confirm válido aceito (status=${confirmPostOk.status})`);

  const confirmPostExpired = await confirmPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.32",
      },
      body: JSON.stringify({
        email: testEmail,
        token: expiredConfirm!.token,
        exp: expiredConfirm!.expiresAt,
      }),
    })
  );
  assert(confirmPostExpired.status === 410, `6.3: Token expirado retorna HTTP 410 (status=${confirmPostExpired.status})`);

  const confirmPostInvalid = await confirmPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.33",
      },
      body: JSON.stringify({
        email: testEmail,
        token: "token_falso",
        exp: confirmData!.expiresAt,
      }),
    })
  );
  assert(confirmPostInvalid.status === 403, `6.4: Token inválido retorna HTTP 403 (status=${confirmPostInvalid.status})`);

  const confirmPostCsrf = await confirmPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://evil.com",
        "cf-connecting-ip": "198.51.100.34",
      },
      body: JSON.stringify({
        email: testEmail,
        token: confirmData!.token,
        exp: confirmData!.expiresAt,
      }),
    })
  );
  assert(confirmPostCsrf.status === 403, `6.5: CSRF bloqueado com HTTP 403 (status=${confirmPostCsrf.status})`);

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_key_for_test_only";
  const confirmNoServiceRole = await confirmPostHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/confirm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.35",
      },
      body: JSON.stringify({
        email: testEmail,
        token: confirmData!.token,
        exp: confirmData!.expiresAt,
      }),
    })
  );
  assert(
    confirmNoServiceRole.status === 503,
    `6.6: Confirm sem SUPABASE_SERVICE_ROLE_KEY retorna HTTP 503 (status=${confirmNoServiceRole.status})`
  );
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // ---------------------------------------------------------------------------
  // 7. Subscribe: Reativação Autenticada vs Double Opt-In + Rate Limit por E-mail
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 7] Subscribe: Reativação autenticada, Double Opt-In e Rate Limit por E-mail:");
  const reactivateRes = await subscribeHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.41",
      },
      body: JSON.stringify({ email: testEmail, unsubscribeToken: validToken }),
    })
  );
  const reactivateData = await reactivateRes.json();
  assert(
    reactivateRes.status === 200 &&
      reactivateData.success === true &&
      reactivateData.requiresConfirmation === false,
    "7.1: Reativação com unsubscribeToken válido retorna requiresConfirmation=false"
  );

  const badReactivateRes = await subscribeHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.42",
      },
      body: JSON.stringify({ email: testEmail, unsubscribeToken: "token_falso" }),
    })
  );
  assert(badReactivateRes.status === 403, "7.2: Reativação com unsubscribeToken inválido rejeitada com 403");

  const rlEmail = "ratelimit.check@gmail.com";
  const rl1 = await subscribeHandler(
    new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyaigames.work",
        "cf-connecting-ip": "198.51.100.43",
      },
      body: JSON.stringify({ email: rlEmail }),
    })
  );
  const rl1Data = await rl1.json();
  assert(
    rl1.status === 200 && rl1Data.requiresConfirmation === true,
    "7.3: Inscrição pública retorna requiresConfirmation=true"
  );

  // ---------------------------------------------------------------------------
  // 8. Remetente Unificado & Templates Compartilhados
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 8] Remetente Unificado (resolveNewsletterFromAddress) & Templates:");
  const origEnvFrom = process.env.RESEND_FROM_EMAIL;
  try {
    process.env.RESEND_FROM_EMAIL = "Env Sender <env@madebyaigames.work>";
    assert(
      resolveNewsletterFromAddress({
        sender_name: "Made By AI Games",
        sender_email: "newsletter@madebyaigames.work",
      }) === "Made By AI Games <newsletter@madebyaigames.work>",
      "8.1: Prioriza sender_name + sender_email válidos do banco sobre ENV"
    );
    assert(
      resolveNewsletterFromAddress({
        sender_name: "AIGamePortal",
        sender_email: "newsletter@aigameportal.com",
      }) === "Env Sender <env@madebyaigames.work>",
      "8.2: Ignora remetente legado AIGamePortal/@aigameportal.com usando RESEND_FROM_EMAIL"
    );
    assert(
      resolveNewsletterFromAddress({
        sender_name: "Made By AI Games",
        sender_email: "newsletter@madebyai.work",
      }) === "Env Sender <env@madebyaigames.work>",
      "8.2b: Ignora remetente legado @madebyai.work usando RESEND_FROM_EMAIL"
    );
    delete process.env.RESEND_FROM_EMAIL;
    assert(
      resolveNewsletterFromAddress({
        sender_name: "Made By AI Games",
        sender_email: "newsletter@madebyai.work",
      }) === "Made By AI Games <newsletter@madebyaigames.work>",
      "8.2c: Remetente legado @madebyai.work sem RESEND_FROM_EMAIL cai no fallback @madebyaigames.work"
    );
    assert(
      resolveNewsletterFromAddress(null) === "Made By AI Games <newsletter@madebyaigames.work>",
      "8.3: Fallback final padronizado para Made By AI Games"
    );
  } finally {
    if (origEnvFrom !== undefined) process.env.RESEND_FROM_EMAIL = origEnvFrom;
    else delete process.env.RESEND_FROM_EMAIL;
  }

  const weeklyTpl = buildWeeklyNewsletterTemplate({
    featuredPost: MOCK_POSTS[0],
    secondaryPosts: MOCK_POSTS.slice(1, 5),
    deals: MOCK_AFFILIATE_PRODUCTS.slice(0, 2),
    subscriberEmail: testEmail,
    siteUrl: "https://madebyaigames.work",
    unsubscribeToken: validToken,
  });
  assert(
    weeklyTpl.html.includes(MOCK_POSTS[0].title) &&
      weeklyTpl.html.includes("/newsletter/unsubscribe") &&
      weeklyTpl.text.includes(validToken),
    "8.4: buildWeeklyNewsletterTemplate compila HTML e texto com matérias e link assinado"
  );

  const optInTpl = buildDoubleOptInEmailTemplate({
    subscriberEmail: testEmail,
    confirmUrl: `https://madebyaigames.work/newsletter/confirm?email=${encodeURIComponent(testEmail)}`,
    siteUrl: "https://madebyaigames.work",
  });
  assert(
    optInTpl.html.includes("Confirmar Minha Inscrição") &&
      optInTpl.text.toLowerCase().includes("double opt-in"),
    "8.5: buildDoubleOptInEmailTemplate compila HTML e texto de confirmação"
  );

  // ---------------------------------------------------------------------------
  // 9. Correção ZREM e Resolução de Variáveis no Upstash Redis Rate Limiter
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 9] Hardening Upstash Redis Rate Limiter (ZREM e fallback Vercel Storage/KV):");
  const origFetch = global.fetch;
  const redisEnvKeys = [
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "UPSTASH_REDIS_REST_KV_REST_API_URL",
    "UPSTASH_REDIS_REST_KV_REST_API_TOKEN",
    "KV_REST_API_URL",
    "KV_REST_API_TOKEN",
  ] as const;
  const origRedisEnv: Record<string, string | undefined> = {};
  for (const k of redisEnvKeys) {
    origRedisEnv[k] = process.env[k];
  }

  const clearRedisEnv = () => {
    for (const k of redisEnvKeys) {
      delete process.env[k];
    }
  };

  const pipelineCalls: Array<{ url: string; auth: string | undefined; body: any }> = [];

  try {
    clearRedisEnv();
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock_upstash_token";

    global.fetch = (async (input: any, init?: any) => {
      const parsedBody = init?.body ? JSON.parse(init.body) : [];
      const authHeader =
        typeof init?.headers?.Authorization === "string"
          ? init.headers.Authorization
          : undefined;
      pipelineCalls.push({ url: String(input), auth: authHeader, body: parsedBody });
      return new Response(
        JSON.stringify([{ result: 0 }, { result: 3 }, { result: 1 }, { result: 1 }]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const rlUpstash = await rateLimit(
      new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
        headers: { "cf-connecting-ip": "198.51.100.99" },
      }),
      { limit: 3, windowSeconds: 60, prefix: "upstash_zrem_test" }
    );
    await new Promise((r) => setTimeout(r, 15));

    const hasZremCall = pipelineCalls.some(
      (call) => Array.isArray(call.body) && call.body[0]?.[0] === "ZREM"
    );
    assert(
      isDistributedRateLimitConfigured() === true &&
        rlUpstash.success === false &&
        rlUpstash.isRedis === true &&
        hasZremCall,
      "9.1: Quando currentCount >= limit no Upstash canônico, rejeita com 429 e dispara ZREM para evitar lockout infinito"
    );

    // 9.2: Prefixo Vercel Storage (UPSTASH_REDIS_REST_KV_REST_API_URL / TOKEN) com barra final
    pipelineCalls.length = 0;
    clearRedisEnv();
    process.env.UPSTASH_REDIS_REST_KV_REST_API_URL = "https://mock-vercel-upstash.upstash.io/";
    process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN = "mock_vercel_token";

    const rlVercelPrefixed = await rateLimit(
      new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
        headers: { "cf-connecting-ip": "198.51.100.100" },
      }),
      { limit: 5, windowSeconds: 60, prefix: "vercel_prefixed_test" }
    );
    assert(
      isDistributedRateLimitConfigured() === true &&
        rlVercelPrefixed.isRedis === true &&
        pipelineCalls[0]?.url === "https://mock-vercel-upstash.upstash.io/pipeline" &&
        pipelineCalls[0]?.auth === "Bearer mock_vercel_token",
      "9.2: Resolve UPSTASH_REDIS_REST_KV_REST_API_URL/TOKEN sem barra dupla na URL"
    );

    // 9.3: Fallback Vercel KV padrão (KV_REST_API_URL / TOKEN)
    pipelineCalls.length = 0;
    clearRedisEnv();
    process.env.KV_REST_API_URL = "https://mock-kv.upstash.io";
    process.env.KV_REST_API_TOKEN = "mock_kv_token";

    const rlKv = await rateLimit(
      new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
        headers: { "cf-connecting-ip": "198.51.100.101" },
      }),
      { limit: 5, windowSeconds: 60, prefix: "kv_default_test" }
    );
    assert(
      isDistributedRateLimitConfigured() === true &&
        rlKv.isRedis === true &&
        pipelineCalls[0]?.url === "https://mock-kv.upstash.io/pipeline" &&
        pipelineCalls[0]?.auth === "Bearer mock_kv_token",
      "9.3: Resolve fallback padrão Vercel KV (KV_REST_API_URL/TOKEN)"
    );

    // 9.4: Ignora URLs não-HTTP (ex: rediss://) e tokens inválidos/incompletos
    clearRedisEnv();
    process.env.UPSTASH_REDIS_REST_KV_REST_API_URL = "rediss://invalid-protocol";
    process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN = "some_token";
    assert(
      isDistributedRateLimitConfigured() === false,
      "9.4: Ignora protocolo não-HTTP (rediss://) e desabilita Redis REST com segurança"
    );
  } finally {
    global.fetch = origFetch;
    for (const k of redisEnvKeys) {
      if (origRedisEnv[k] !== undefined) process.env[k] = origRedisEnv[k];
      else delete process.env[k];
    }
  }

  // ---------------------------------------------------------------------------
  // 10. Hardening Fail-Closed de service_role (Rotas, Admin, Cron & Migration RLS)
  // ---------------------------------------------------------------------------
  console.log("\n[TESTE 10] Fail-Closed Estrito de service_role (Rotas, Admin, Cron & RLS):");
  const {
    getNewsletterKPIsAdmin,
    updateNewsletterSettingsAdmin,
    toggleSubscriberActiveAdmin,
    deleteSubscriberAdmin,
  } = await import("@/lib/data/newsletter-admin");

  const envRef = process.env as Record<string, string | undefined>;
  const origNodeEnv = envRef.NODE_ENV;
  const origUrlPublic = envRef.NEXT_PUBLIC_SUPABASE_URL;
  const origUrlServer = envRef.SUPABASE_URL;
  const origAnon = envRef.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const origService = envRef.SUPABASE_SERVICE_ROLE_KEY;
  const origSecret = envRef.SUPABASE_SECRET_KEY;

  try {
    // 10.1: SUPABASE_URL presente sem ANON_KEY e sem SERVICE_ROLE_KEY -> 503 (sem mock: true)
    envRef.NODE_ENV = "test";
    envRef.NEXT_PUBLIC_SUPABASE_URL = "https://mock-test.supabase.co";
    delete envRef.SUPABASE_URL;
    delete envRef.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete envRef.SUPABASE_SERVICE_ROLE_KEY;
    delete envRef.SUPABASE_SECRET_KEY;

    const urlOnlySubRes = await subscribeHandler(
      new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://madebyaigames.work",
          "cf-connecting-ip": "198.51.100.151",
        },
        body: JSON.stringify({ email: "urlonly1@gmail.com", website_url_hp: "" }),
      })
    );
    const urlOnlyUnsubRes = await unsubPostHandler(
      new NextRequest("https://madebyaigames.work/api/newsletter/unsubscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://madebyaigames.work",
          "cf-connecting-ip": "198.51.100.152",
        },
        body: JSON.stringify({ email: testEmail, token: validToken }),
      })
    );
    const urlOnlyConfirmRes = await confirmPostHandler(
      new NextRequest("https://madebyaigames.work/api/newsletter/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://madebyaigames.work",
          "cf-connecting-ip": "198.51.100.153",
        },
        body: JSON.stringify({
          email: testEmail,
          token: confirmData!.token,
          exp: confirmData!.expiresAt,
        }),
      })
    );
    assert(
      urlOnlySubRes.status === 503 &&
        urlOnlyUnsubRes.status === 503 &&
        urlOnlyConfirmRes.status === 503,
      `10.1: URL configurada sem ANON_KEY e sem SERVICE_ROLE_KEY retorna 503 em /subscribe, /unsubscribe e /confirm (obtidos: ${urlOnlySubRes.status}, ${urlOnlyUnsubRes.status}, ${urlOnlyConfirmRes.status})`
    );

    // 10.2: NODE_ENV=production sem variáveis Supabase -> HTTP 503 (nunca mock: true em produção)
    envRef.NODE_ENV = "production";
    delete envRef.NEXT_PUBLIC_SUPABASE_URL;
    delete envRef.SUPABASE_URL;
    delete envRef.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete envRef.SUPABASE_SERVICE_ROLE_KEY;
    delete envRef.SUPABASE_SECRET_KEY;

    const prodNoEnvSubRes = await subscribeHandler(
      new NextRequest("https://madebyaigames.work/api/newsletter/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://madebyaigames.work",
          "cf-connecting-ip": "198.51.100.154",
        },
        body: JSON.stringify({ email: "prodcheck@gmail.com", website_url_hp: "" }),
      })
    );
    assert(
      prodNoEnvSubRes.status === 503,
      `10.2: NODE_ENV=production sem variáveis Supabase bloqueia mock fallback e retorna HTTP 503 (obtido: ${prodNoEnvSubRes.status})`
    );

    // 10.3: newsletter-admin.ts sem SERVICE_ROLE_KEY (com URL presente) aplica fail-closed
    envRef.NODE_ENV = "test";
    envRef.NEXT_PUBLIC_SUPABASE_URL = "https://mock-test.supabase.co";
    envRef.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_key_for_test_only";
    delete envRef.SUPABASE_SERVICE_ROLE_KEY;
    delete envRef.SUPABASE_SECRET_KEY;

    const adminUpdateFail = await updateNewsletterSettingsAdmin({ is_enabled: true });
    const adminToggleFail = await toggleSubscriberActiveAdmin("sub-id-1", true);
    const adminDeleteFail = await deleteSubscriberAdmin("sub-id-1");
    const adminKpisFail = await getNewsletterKPIsAdmin();
    assert(
      adminUpdateFail.success === false &&
        adminUpdateFail.statusCode === 503 &&
        adminToggleFail.success === false &&
        adminToggleFail.statusCode === 503 &&
        adminDeleteFail.success === false &&
        adminDeleteFail.statusCode === 503 &&
        adminKpisFail.totalSubscribers === 0 &&
        adminKpisFail.activeSubscribers === 0,
      "10.3: newsletter-admin.ts falha explicitamente (503 e contadores zerados) sem SUPABASE_SERVICE_ROLE_KEY"
    );

    // 10.4: Auditoria estática do cron send-weekly-newsletter.ts (zero fallback para ANON_KEY)
    const cronNewsletterSrc = fs.readFileSync(
      path.resolve("scripts/send-weekly-newsletter.ts"),
      "utf8"
    );
    assert(
      !cronNewsletterSrc.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY") &&
        cronNewsletterSrc.includes("createAdminClient") &&
        cronNewsletterSrc.includes("hasSupabaseAdminConfig"),
      "10.4: scripts/send-weekly-newsletter.ts não faz fallback para NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );

    // 10.5: Auditoria estática da migration 20261213000003_harden_newsletter_subscribers_rls.sql
    const rlsMigrationSrc = fs.readFileSync(
      path.resolve("supabase/migrations/20261213000003_harden_newsletter_subscribers_rls.sql"),
      "utf8"
    );
    assert(
      rlsMigrationSrc.includes('DROP POLICY IF EXISTS "Permitir inscricao publica na newsletter" ON public.newsletter_subscribers;') &&
        rlsMigrationSrc.includes("REVOKE ALL ON TABLE public.newsletter_subscribers FROM PUBLIC, anon, authenticated;") &&
        rlsMigrationSrc.includes("ALTER COLUMN is_active SET DEFAULT false") &&
        rlsMigrationSrc.includes("ALTER COLUMN status SET DEFAULT 'pending'") &&
        rlsMigrationSrc.includes("TO service_role"),
      "10.5: Migration 20261213000003 revoga INSERT anon/authenticated e define defaults seguros (is_active=false, status=pending)"
    );

    // 10.6: getNewsletterKPIsAdmin() expõe serverConfigError e não mostra motivo enganoso do Resend
    assert(
      adminKpisFail.isServiceRoleConfigured === false &&
        typeof adminKpisFail.serverConfigError === "string" &&
        adminKpisFail.serverConfigError.includes("SUPABASE_SERVICE_ROLE_KEY") &&
        adminKpisFail.disabledReason !== "Aguardando configuração e homologação do serviço Resend",
      "10.6: getNewsletterKPIsAdmin() expõe serverConfigError explícito de service_role em vez de motivo falso do Resend"
    );

    // 10.7: createAdminClient() / hasSupabaseAdminConfig() aceita SUPABASE_SECRET_KEY como fallback, nunca ANON_KEY
    const { hasSupabaseAdminConfig, createAdminClient } = await import("@/lib/supabase/server");
    const anonOnlyOk = hasSupabaseAdminConfig();
    const anonOnlyClient = createAdminClient();
    envRef.SUPABASE_SECRET_KEY = "sb_secret_test_key_valid_length_2026_123456";
    const secretFallbackOk = hasSupabaseAdminConfig();
    const secretFallbackClient = createAdminClient();
    delete envRef.SUPABASE_SECRET_KEY;
    assert(
      anonOnlyOk === false &&
        anonOnlyClient === null &&
        secretFallbackOk === true &&
        secretFallbackClient !== null,
      "10.7: hasSupabaseAdminConfig/createAdminClient aceita SUPABASE_SECRET_KEY como fallback e recusa apenas ANON_KEY"
    );

    // 10.8: Auditoria estática dos modais administrativos (erros inline sem loop oculto)
    const newsletterViewSrc = fs.readFileSync(
      path.resolve("app/admin/newsletter/admin-view.tsx"),
      "utf8"
    );
    const affiliatesViewSrc = fs.readFileSync(
      path.resolve("app/admin/afiliados/admin-view.tsx"),
      "utf8"
    );
    const keysViewSrc = fs.readFileSync(
      path.resolve("app/admin/chaves-ia/admin-view.tsx"),
      "utf8"
    );
    const logsViewSrc = fs.readFileSync(
      path.resolve("app/admin/logs/admin-view.tsx"),
      "utf8"
    );
    assert(
      newsletterViewSrc.includes("toggleError") &&
        newsletterViewSrc.includes('role="alert"') &&
        affiliatesViewSrc.includes("modalError") &&
        affiliatesViewSrc.includes('role="alert"') &&
        keysViewSrc.includes("addModalError") &&
        keysViewSrc.includes('role="alert"') &&
        logsViewSrc.includes("purgeErrorMessage") &&
        logsViewSrc.includes('role="alert"'),
      "10.8: Modais admin de Newsletter, Afiliados, Chaves IA e Logs exibem erros inline visíveis (role=alert)"
    );
  } finally {
    envRef.NODE_ENV = origNodeEnv;
    if (origUrlPublic !== undefined) envRef.NEXT_PUBLIC_SUPABASE_URL = origUrlPublic;
    else delete envRef.NEXT_PUBLIC_SUPABASE_URL;
    if (origUrlServer !== undefined) envRef.SUPABASE_URL = origUrlServer;
    else delete envRef.SUPABASE_URL;
    if (origAnon !== undefined) envRef.NEXT_PUBLIC_SUPABASE_ANON_KEY = origAnon;
    else delete envRef.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (origService !== undefined) envRef.SUPABASE_SERVICE_ROLE_KEY = origService;
    else delete envRef.SUPABASE_SERVICE_ROLE_KEY;
    if (origSecret !== undefined) envRef.SUPABASE_SECRET_KEY = origSecret;
    else delete envRef.SUPABASE_SECRET_KEY;
  }

  console.log(`\n🎉 AUDITORIA DE NEWSLETTER CONCLUÍDA: ${passed}/${total} TESTES PASSARAM!`);
}

runTests().catch((err) => {
  console.error("Erro fatal nos testes de auditoria da newsletter:", err);
  process.exit(1);
});
