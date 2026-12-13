import { NextRequest } from "next/server";
import {
  generateUnsubscribeToken,
  isAllowedSameSiteOrigin,
  isBlockedTestEmail,
  maskEmailForLog,
} from "@/lib/utils/security";

// Garante isolamento total do Supabase de produção antes de importar route handlers
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
process.env.NEXT_PUBLIC_SITE_URL = "https://madebyai.work";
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
  const siteUrl = "https://madebyai.work";

  assert(
    isAllowedSameSiteOrigin("https://madebyai.work", null, siteUrl) === true,
    "1.1: Aceita domínio apex (https://madebyai.work)"
  );
  assert(
    isAllowedSameSiteOrigin("https://www.madebyai.work", null, siteUrl) === true,
    "1.2: Aceita subdomínio www (https://www.madebyai.work)"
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
    isAllowedSameSiteOrigin("https://evil.com", "https://madebyai.work/newsletter/unsubscribe", siteUrl) === false,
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
    new NextRequest("https://madebyai.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyai.work",
        "cf-connecting-ip": "198.51.100.1",
      },
      body: JSON.stringify({ email: "teste@example.com", website_url_hp: "" }),
    })
  );
  assert(blockedRes.status === 400, "3.1: Rejeita e-mail de domínio de teste (@example.com) com HTTP 400");

  const hpRes = await subscribeHandler(
    new NextRequest("https://madebyai.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyai.work",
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
    new NextRequest("https://madebyai.work/api/newsletter/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyai.work",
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
      `https://madebyai.work/api/newsletter/unsubscribe?email=${encodeURIComponent(testEmail)}&token=${validToken}`
    )
  );
  const redirectLocation = getRes.headers.get("location") || "";
  assert(
    getRes.status === 307 &&
      redirectLocation.startsWith("https://madebyai.work/newsletter/unsubscribe") &&
      !redirectLocation.includes("aigameportal.com"),
    `4.2: GET redireciona para https://madebyai.work/newsletter/unsubscribe (location=${redirectLocation})`
  );

  // POST com Origin www.madebyai.work e token válido -> 200 (mock offline)
  const wwwRes = await unsubPostHandler(
    new NextRequest("https://www.madebyai.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://www.madebyai.work",
        "cf-connecting-ip": "198.51.100.4",
      },
      body: JSON.stringify({ email: testEmail, token: validToken }),
    })
  );
  assert(wwwRes.status === 200, `4.3: POST com Origin www.madebyai.work e token válido aceito (status=${wwwRes.status})`);

  // POST com Origin localhost.evil.com -> 403
  const spoofOriginRes = await unsubPostHandler(
    new NextRequest("https://madebyai.work/api/newsletter/unsubscribe", {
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
    new NextRequest("https://madebyai.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyai.work",
        "cf-connecting-ip": "198.51.100.6",
      },
      body: JSON.stringify({ email: testEmail, token: "token_invalido_forjado" }),
    })
  );
  assert(badTokenRes.status === 403, `4.5: POST com token inválido bloqueado com HTTP 403 (status=${badTokenRes.status})`);

  // POST RFC 8058 One-Click (form-urlencoded + query params, sem Origin/Referer) -> 200
  const rfc8058Res = await unsubPostHandler(
    new NextRequest(
      `https://madebyai.work/api/newsletter/unsubscribe?email=${encodeURIComponent(testEmail)}&token=${validToken}`,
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
    new NextRequest("https://madebyai.work/api/newsletter/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://madebyai.work",
        "cf-connecting-ip": "198.51.100.8",
      },
      body: JSON.stringify({ email: testEmail, token: validToken }),
    })
  );
  assert(
    noServiceRoleUnsubRes.status === 503,
    `4.7: Unsubscribe sem SUPABASE_SERVICE_ROLE_KEY retorna HTTP 503 (status=${noServiceRoleUnsubRes.status})`
  );

  console.log(`\n🎉 AUDITORIA DE NEWSLETTER CONCLUÍDA: ${passed}/${total} TESTES PASSARAM!`);
}

runTests().catch((err) => {
  console.error("Erro fatal nos testes de auditoria da newsletter:", err);
  process.exit(1);
});
