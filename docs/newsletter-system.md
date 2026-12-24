# Sistema de Newsletter Gamer — Visão Geral & Segurança

Este documento documenta os fluxos, arquitetura de dados e políticas de segurança da Newsletter Gamer do **Made By AI Games**.

---

## 1. Fluxo de Inscrição (`/api/newsletter/subscribe` & Double Opt-In)

- **Método**: `POST`
- **Rate Limit**: Máximo de 3 inscrições por IP por minuto + **2 envios de confirmação por e-mail a cada 5 minutos** (`Sliding Window`).
- **Proteção CSRF Same-Site**: Validação estrita de `Origin`/`Referer` para o domínio canônico (`madebyaigames.work` e `www.madebyaigames.work`) via `isAllowedSameSiteOrigin`.
- **Bloqueio de Domínios de Teste**: E-mails de domínios reservados (`@example.com`, `@example.org`, `@example.net`, `@test.com`, `@madebyai.games`, `.test`, `.invalid`, `.example`, `.localhost`) são rejeitados com **HTTP 400** (`isBlockedTestEmail`), evitando poluição da base e *hard bounces* na Resend.
- **Double Opt-In Obrigatório**:
  - Novos cadastros são gravados inicialmente como **pendentes** (`is_active: false`, `status: 'pending'`, `unsubscribed_at: null`).
  - O sistema gera um token HMAC-SHA256 com expiração de **48 horas** e separação de domínio (`confirm:${email}:${exp}`) e envia um e-mail transacional via Resend com o link para `/newsletter/confirm`.
  - **Proteção contra Reativação Forçada de Opt-Out**: se o endereço informado pertence a alguém que cancelou (`unsubscribed_at IS NOT NULL`), o `POST /api/newsletter/subscribe` **nunca** altera `is_active` nem limpa `unsubscribed_at` diretamente — apenas envia o e-mail de confirmação. A ativação só acontece se o titular clicar no link de confirmação (ou clicar em *"Reativar Minha Inscrição"* na tela de descadastro enviando o `unsubscribeToken` válido).
- **Confirmação Segura (`/api/newsletter/confirm` & `/newsletter/confirm`)**:
  - **`GET /api/newsletter/confirm`**: Idempotente (zero mutação), redireciona para `/newsletter/confirm` protegendo contra scanners antivírus.
  - **`POST /api/newsletter/confirm`**: Valida CSRF, rate limit (5 req/min/IP) e o token HMAC + expiração (`410 Gone` se expirado, `403` se inválido), ativando o assinante (`is_active: true`, `status: 'confirmed'`, `confirmed_at: now()`).
- **Execução Estrita com `service_role`**: Quando o Supabase está configurado, as rotas exigem obrigatoriamente `createAdminClient()` (sem fallback silencioso para `anon` key, retornando HTTP 503 se ausente).
- **Resposta Uniforme Anti-Enumeração**: Retorna **HTTP 200** com `requiresConfirmation: true` e a mesma mensagem de confirmação enviada para novos cadastros, assinantes já ativos ou pendentes, impedindo enumeração de e-mails na base.
- **Migration**: [`supabase/migrations/20261213000001_newsletter_double_opt_in.sql`](../supabase/migrations/20261213000001_newsletter_double_opt_in.sql) (com retrocompatibilidade automática para `status`/`confirmed_at`/`confirmation_sent_at`).
- **Auditoria em `ai_system_logs`**: Eventos e falhas (envio de opt-in, confirmações, descadastros, expirações e domínios bloqueados) são registrados com e-mail mascarado (`maskEmailForLog`) em `ai_system_logs`.

---

## 2. Fluxo Seguro de Descadastro (Unsubscribe)

Para conformidade com as normas internacionais (RFC 8058, CAN-SPAM) e a LGPD, o cancelamento opera em duas camadas:

1. **Camada Idempotente (GET)**:
   - Rota: `GET /api/newsletter/unsubscribe?email=...&token=...` ou acesso direto à página `GET /newsletter/unsubscribe?email=...&token=...`.
   - **Garantia de Não-Mutação**: Requisições `GET` **nunca alteram o estado do banco**. Isso neutraliza bots de antivírus de e-mail (ex: Microsoft Defender, Gmail Link Checker) que pré-carregam links da caixa de entrada.
   - Apresenta uma tela interativa gamer solicitando a confirmação do leitor (e não aceita bypass visual via `?status=success`).

2. **Camada de Mutação Autenticada (POST)**:
   - Rota: `POST /api/newsletter/unsubscribe`
   - **Autenticação Criptográfica**: Exige um token HMAC-SHA256 gerado exclusivamente pelo servidor a partir do e-mail do assinante (`NEWSLETTER_UNSUBSCRIBE_SECRET` ou fallback configurado).
   - **Proteção CSRF Same-Site**: Validação estrita em `isAllowedSameSiteOrigin` permitindo o domínio apex (`madebyaigames.work`) e `www.madebyaigames.work` (sem bypass por substring `localhost`), além de chamadas RFC 8058 One-Click sem `Origin`/`Referer`.
   - **Rate Limiting**: Máximo de 5 requisições por minuto por IP.
   - **Efeito no Banco (`service_role` obrigatório)**: Usa exclusivamente `createAdminClient()` (HTTP 503 se indisponível), atualiza `is_active = false` e `unsubscribed_at = now()` com `.select("id")` e registra sucesso/falha/idempotência em `ai_system_logs`.

---

## 3. Acesso a Dados & Políticas RLS no Supabase

- **Tabela `newsletter_subscribers`** (endurecida pela migration [`20261213000003_harden_newsletter_subscribers_rls.sql`](../supabase/migrations/20261213000003_harden_newsletter_subscribers_rls.sql)):
  - `SELECT`, `INSERT`, `UPDATE`, `DELETE`: **estritamente restritos à role `service_role`**, com privilégios revogados de `PUBLIC`, `anon` e `authenticated` (impedindo bypass de Double Opt-In, rate limit ou honeypot via `anon` key) e defaults seguros (`is_active = false`, `status = 'pending'`).
- **Painel Administrativo (`/admin/newsletter`)**:
  - A camada de dados [`lib/data/newsletter-admin.ts`](../lib/data/newsletter-admin.ts) utiliza estritamente `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY` ou fallback `SUPABASE_SECRET_KEY`), sem fallback para `createServerClient()` / `anon` key.
  - Em modo *fail-closed*, caso a URL do Supabase esteja configurada sem chave administrativa (`service_role`), as operações administrativas retornam **HTTP 503** e o painel exibe um banner explícito de diagnóstico (`serverConfigError`).
  - O modo de demonstração offline só é ativado fora de produção (`NODE_ENV !== "production"`) quando não há URL do Supabase configurada.

---

## 4. Documentação Complementar

- [Automação e Template da Newsletter](NEWSLETTER_AUTOMATION.md)
- [Painel Administrativo da Newsletter](admin-newsletter.md)
- [Hardening de Rate Limiting e Fluxos Criptográficos](security/rate-limiting-and-flows.md)
