# Módulo de Newsletter Automática Gamer (Fase 3)

O **AIGamePortal** possui um sistema autônomo de e-mail marketing semanal projetado para engajamento contínuo da comunidade gamer e monetização por afiliados.

Todo **domingo às 10:00 BRT**, o pipeline compila os 5 artigos mais lidos e relevantes dos últimos 7 dias, seleciona as melhores ofertas de produtos gamer em destaque e dispara um e-mail responsivo moderno utilizando a infraestrutura oficial da **Resend**.

---

## 1. Arquitetura do Sistema

```mermaid
flowchart TD
    subgraph Coleta no Frontend & Double Opt-In
        A[Home / Notícias / Sidebar] -->|Preenche e-mail| B[NewsletterBox.tsx]
        B -->|POST /api/newsletter/subscribe| C[API Next.js]
        C -->|Grava pendente is_active=false| D[(Supabase: newsletter_subscribers)]
        C -->|Envia link HMAC 48h| J1[Resend API: E-mail Opt-In]
        J1 -->|Clique| K1[GET /newsletter/confirm]
        K1 -->|POST /api/newsletter/confirm| D
    end

    subgraph Pipeline Semanal
        E[GitHub Actions Cron<br/>Domingos 10h BRT] -->|Executa| F[scripts/send-weekly-newsletter.ts]
        F -->|Usa serviço compartilhado| S[lib/services/newsletter-email.ts]
        S -->|Busca Top 5 Artigos| G[(Supabase: posts)]
        S -->|Busca Melhores Ofertas| H[(Supabase: affiliate_products)]
        F -->|Busca Inscritos Confirmados| D
        S -->|Compila HTML & Plain Text| I[Template Gamer Responsivo]
        I -->|Disparo em Lote| J[Resend API SDK]
        J -->|Entrega na Inbox| K[Gamers Inscritos]
    end

    subgraph Conformidade & Unsubscribe
        K -->|Link no Rodapé| L[GET /api/newsletter/unsubscribe]
        L -->|Marca is_active=false| D
        L -->|Redireciona| M[Página /newsletter/unsubscribe]
    end
```

---

## 2. Modelagem no Supabase

As migrations [`supabase/migrations/20260916000001_newsletter_subscribers.sql`](../supabase/migrations/20260916000001_newsletter_subscribers.sql), [`20261213000001_newsletter_double_opt_in.sql`](../supabase/migrations/20261213000001_newsletter_double_opt_in.sql) e [`20261213000003_harden_newsletter_subscribers_rls.sql`](../supabase/migrations/20261213000003_harden_newsletter_subscribers_rls.sql) definem a tabela `public.newsletter_subscribers` com defaults seguros para Double Opt-In e proteção estrita por RLS:

```sql
CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
    subscribed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at TIMESTAMPTZ,
    confirmation_sent_at TIMESTAMPTZ,
    unsubscribed_at TIMESTAMPTZ
);

-- Índices de Alta Performance
CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_subscribers_email_lower
    ON public.newsletter_subscribers (lower(trim(email)));

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_confirmed_active
    ON public.newsletter_subscribers (is_active, status)
    WHERE is_active = true AND status = 'confirmed';

-- Políticas RLS (Row Level Security): 100% restrito a service_role
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.newsletter_subscribers FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.newsletter_subscribers TO service_role;

CREATE POLICY "Permitir leitura apenas para service_role"
    ON public.newsletter_subscribers
    FOR SELECT
    TO service_role
    USING (true);

CREATE POLICY "Permitir gerenciamento total apenas para service_role"
    ON public.newsletter_subscribers
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);
```

### 2.2 Tabela de Parâmetros e Salvaguarda (`newsletter_settings`)

Disponível na migração [`supabase/migrations/20260916000003_newsletter_settings.sql`](../supabase/migrations/20260916000003_newsletter_settings.sql):

- Por padrão de segurança, o envio semanal **inicia desabilitado** (`is_enabled: false`) até ser expressamente ativado no painel administrativo.
- O pipeline semanal (`scripts/send-weekly-newsletter.ts`) consulta este status e aborta de forma segura (`skipped`) caso o envio esteja pausado.

Consulte o guia completo da área administrativa em [docs/admin-newsletter.md](./admin-newsletter.md).

---

## 3. Componente Frontend (`NewsletterBox.tsx`)

O formulário de captura foi desenhado com identidade visual gamer de alto nível:
- Bordas e gradientes neon (`brand-purple` e `brand-cyan`).
- Microinterações e feedback imediato de validação, loading spinner e mensagens de sucesso/erro.
- Tratamento automático para assinantes já cadastrados.
- Duas variantes de layout:
  - `variant="default"`: Largura ampla para a Página Inicial.
  - `variant="sidebar"`: Formato compacto otimizado para barras laterais das matérias e da Home.

### Exemplo de Uso:
```tsx
import { NewsletterBox } from "@/components/NewsletterBox";

// No rodapé ou seção especial da página:
<NewsletterBox variant="default" />

// Em colunas ou barras laterais estreitas:
<NewsletterBox variant="sidebar" />
```

---

## 4. Endpoints de API

### Inscrição: `POST /api/newsletter/subscribe`
- **Rate Limit**: Máximo de 3 inscrições por minuto por IP (mitigação contra bots de spam).
- **Body**: `{ "email": "gamer@dominio.com" }`
- **Validações & Double Opt-In**:
  - Regex RFC 5322, normalização para minúsculas e bloqueio de domínios reservados de teste (`@example.com`, `@madebyai.games`, `.test`, `.invalid`, etc.).
  - Proteção CSRF Same-Site (apex + `www`) e execução obrigatória *fail-closed* com `service_role` via `createAdminClient()` (retornando **HTTP 503** com log `DATABASE_UNAVAILABLE` caso falte `SUPABASE_SERVICE_ROLE_KEY`, sem fallback para `anon` e com mock estritamente proibido em `NODE_ENV=production`).
  - **Double Opt-In**: novos cadastros entram como `pending` (`is_active = false`) e recebem um link assinado (validade 48h) para `/newsletter/confirm`, que chama `POST /api/newsletter/confirm` para ativar (`is_active = true`, `status = 'confirmed'`).
  - **Proteção de Opt-Out**: e-mails que fizeram descadastro nunca são reativados silenciosamente pelo formulário público; a reativação direta só ocorre com `unsubscribeToken` válido a partir da tela `/newsletter/unsubscribe`.
  - Resposta uniforme HTTP 200 anti-enumeração (`requiresConfirmation: true`).

### Descadastro Seguro: `GET` & `POST /api/newsletter/unsubscribe`
- Conforme as leis de proteção de dados (LGPD, CAN-SPAM e RFC 8058):
  - **`GET /api/newsletter/unsubscribe?email=...&token=...`**: Idempotente (sem mutação no banco). Redireciona o usuário para `getSiteUrl()` (`/newsletter/unsubscribe`) com a interface de confirmação. Scanners automáticos de antivírus não desativam mais o usuário indevidamente.
  - **`POST /api/newsletter/unsubscribe`**: Endpoint com mutação segura via `createAdminClient()` (`service_role`), protegido por **Rate Limiting** (5 req/min) e **CSRF Same-Site** (`madebyaigames.work` e `www.madebyaigames.work`). Exige o token criptográfico `HMAC-SHA256(email, SECRET)`. Atualiza `is_active = false` e `unsubscribed_at = now()`, registrando telemetria em `ai_system_logs`.
  - **Suporte RFC 8058 One-Click**: Clientes de e-mail modernos (Gmail, Yahoo) realizam o cancelamento direto via cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post`.

---

## 5. Script de Disparo (`scripts/send-weekly-newsletter.ts`)

Disponível através do comando:
```bash
npm run newsletter:send
```

### Argumentos Suportados:
1. **Modo Dry-Run (Simulação sem envio real)**:
   ```bash
   npm run newsletter:send -- --dry-run
   ```
   *Busca os dados reais no banco, compila o HTML responsivo, valida a compatibilidade e gera um arquivo local em `scratch/newsletter-preview.html` para visualização no navegador.*

2. **Teste Direcionado para um único e-mail**:
   ```bash
   npm run newsletter:send -- --test-email=seu-email@gmail.com
   ```
   *Envia a edição real apenas para o e-mail informado para validação visual no Gmail/Outlook antes do disparo oficial.*

---

## 6. Automação com GitHub Actions

O workflow [`.github/workflows/cron-weekly-newsletter.yml`](../.github/workflows/cron-weekly-newsletter.yml) é responsável pelo agendamento:

- **Cron**: `0 13 * * 0` (Todo domingo às 13:00 UTC = 10:00 BRT).
- **Gatilhos e Permissões**: Executa exclusivamente via `schedule` e `workflow_dispatch` (sem `on: push`, evitando envios acidentais em commits na `main`), com `permissions: contents: read`.
- **Environment**: `environment: Production` (lendo secrets e variables configuradas no Environment `Production` do GitHub).
- **Disparo Manual**: Ativado via `workflow_dispatch` com opções de marcar `dry_run` (`default: false`) e fornecer `test_email` (ambos mapeados via `env:` sem interpolação em `run:`).
- **Salvaguardas no Script (`scripts/send-weekly-newsletter.ts` & `lib/services/newsletter-email.ts`)**:
  - Serviço compartilhado [`lib/services/newsletter-email.ts`](../lib/services/newsletter-email.ts) unificando a busca de conteúdo (`fetchNewsletterEditionContent`), o template semanal (`buildWeeklyNewsletterTemplate`), o e-mail de Double Opt-In (`buildDoubleOptInEmailTemplate`) e a resolução do remetente (`resolveNewsletterFromAddress`), que prioriza `sender_name` e `sender_email` válidos de `newsletter_settings` (ignorando legados `AIGamePortal`/`@aigameportal.com`/`@madebyai.work`) com fallback para `RESEND_FROM_EMAIL`.
  - Ordenação de artigos por `views_count DESC` com desempate determinístico por `published_at DESC`.
  - Filtro defensivo contra domínios reservados de teste (`isBlockedTestEmail`).
  - Guarda *fail-closed* para o segredo HMAC antes do envio real (`UNSUBSCRIBE_SECRET_MISSING`) e atualização de `newsletter_settings.last_dispatch_status` / `last_dispatch_log` também em erros precoces (`RESEND_KEY_MISSING`, zero artigos, etc.).
- **Segurança no Acesso ao Banco**: `scripts/send-weekly-newsletter.ts` e `lib/data/newsletter-admin.ts` exigem estritamente `SUPABASE_SERVICE_ROLE_KEY` (`createAdminClient()`), sem fallback silencioso para `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Segredos e Variáveis no GitHub (`Environment: Production` ou `Repository Secrets/Variables`)**:
  - `RESEND_API_KEY` (`secrets`): Chave de API gerada no painel da Resend.
  - `RESEND_FROM_EMAIL` (`vars` prioritário, com fallback `secrets`): E-mail remetente autenticado (ex: `Made By AI Games <newsletter@madebyaigames.work>`).
  - `SUPABASE_URL` (`secrets` ou `vars`): URL do projeto Supabase.
  - `SUPABASE_SERVICE_ROLE_KEY` (`secrets`): Chave de serviço para bypass de RLS na leitura de inscritos.
  - `NEXT_PUBLIC_SITE_URL` (`vars` prioritário, com fallback `secrets`): Domínio público do portal (ex: `https://madebyaigames.work`).
  - `NEWSLETTER_UNSUBSCRIBE_SECRET` (`secrets`, **Obrigatório**): Deve ser **idêntico** ao configurado na Vercel para que os tokens gerados pelo cron validem no endpoint `/api/newsletter/unsubscribe`.

---

## 7. Compatibilidade do Template de E-mail

O template HTML foi estruturado com as melhores práticas da indústria de e-mail marketing:
- **Tabelas aninhadas e estilos 100% inline**: Garante renderização perfeita no Outlook Desktop (que utiliza o motor Word para renderização), Gmail Web/App e Apple Mail.
- **Paleta de Cores Gamer**: Fundo `#090d16`, cards `#111827`, destaques `#8b5cf6` e `#06b6d4`.
- **Versão Plain Text Automática**: Acompanha cada e-mail para garantir nota máxima nos filtros anti-spam (SpamAssassin / SPF / DKIM / DMARC).
