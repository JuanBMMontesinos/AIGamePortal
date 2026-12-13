# Sistema de Newsletter Gamer — Visão Geral & Segurança

Este documento documenta os fluxos, arquitetura de dados e políticas de segurança da Newsletter Gamer do **Made By AI Games**.

---

## 1. Fluxo de Inscrição (`/api/newsletter/subscribe`)

- **Método**: `POST`
- **Rate Limit**: Máximo de 3 inscrições por IP por minuto (`Sliding Window`).
- **Proteção CSRF Same-Site**: Validação estrita de `Origin`/`Referer` para o domínio canônico (`madebyai.work` e `www.madebyai.work`) via `isAllowedSameSiteOrigin`.
- **Bloqueio de Domínios de Teste**: E-mails de domínios reservados (`@example.com`, `@example.org`, `@example.net`, `@test.com`, `@madebyai.games`, `.test`, `.invalid`, `.example`, `.localhost`) são rejeitados com **HTTP 400** (`isBlockedTestEmail`), evitando poluição da base e *hard bounces* na Resend.
- **Validação de Entrada**: Normalização para caixa baixa, verificação de formato via regex RFC 5322, campo *honeypot* (`website_url_hp`) com descarte silencioso e limite máximo de 255 caracteres.
- **Execução Estrita com `service_role`**: Quando o Supabase está configurado, a rota exige obrigatoriamente `createAdminClient()` (sem fallback silencioso para `anon` key, retornando HTTP 503 se ausente).
- **Resposta Uniforme Anti-Enumeração**: Retorna **HTTP 200** com a mesma mensagem de confirmação para novos cadastros, assinantes já ativos ou reativações, impedindo enumeração de e-mails na base.
- **Auditoria em `ai_system_logs`**: Eventos e falhas (inscrições, reativações e domínios bloqueados) são registrados com e-mail mascarado (`maskEmailForLog`) em `ai_system_logs`.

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
   - **Proteção CSRF Same-Site**: Validação estrita em `isAllowedSameSiteOrigin` permitindo o domínio apex (`madebyai.work`) e `www.madebyai.work` (sem bypass por substring `localhost`), além de chamadas RFC 8058 One-Click sem `Origin`/`Referer`.
   - **Rate Limiting**: Máximo de 5 requisições por minuto por IP.
   - **Efeito no Banco (`service_role` obrigatório)**: Usa exclusivamente `createAdminClient()` (HTTP 503 se indisponível), atualiza `is_active = false` e `unsubscribed_at = now()` com `.select("id")` e registra sucesso/falha/idempotência em `ai_system_logs`.

---

## 3. Acesso a Dados & Políticas RLS no Supabase

- **Tabela `newsletter_subscribers`**:
  - `INSERT`: Liberado para usuários anônimos e autenticados (inscrição pública).
  - `SELECT`, `UPDATE`, `DELETE`: **Restritos exclusivamente à role `service_role`**.
- **Painel Administrativo (`/admin/newsletter`)**:
  - A camada de dados [`lib/data/newsletter-admin.ts`](../lib/data/newsletter-admin.ts) utiliza `createAdminClient() || createServerClient()`.
  - Operações administrativas utilizam a chave `SUPABASE_SERVICE_ROLE_KEY` do ambiente, contornando com segurança o bloqueio de RLS.
  - Caso a chave administrativa não esteja configurada no ambiente local, um fallback resiliente apresenta a contagem de demonstração sem quebrar a interface.

---

## 4. Documentação Complementar

- [Automação e Template da Newsletter](NEWSLETTER_AUTOMATION.md)
- [Painel Administrativo da Newsletter](admin-newsletter.md)
- [Hardening de Rate Limiting e Fluxos Criptográficos](security/rate-limiting-and-flows.md)
