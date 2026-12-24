# Hardening de Segurança — Fase 2 (Rate Limiting, Fluxos Seguros e RLS)

Este documento detalha as implementações técnicas de segurança realizadas durante a **Fase 2** do plano de remediação do portal **Made By AI Games** (Next.js 15, App Router, TypeScript, Supabase).

---

## 1. Arquitetura Modular de Rate Limiting

### 1.1 Visão Geral e Algoritmo
O módulo [`lib/utils/rate-limit.ts`](../../lib/utils/rate-limit.ts) foi construído para blindar as APIs da aplicação contra ataques de negação de serviço (DoS), scraping abusivo e tentativas de força bruta (brute-force).

O algoritmo implementado é o **Sliding Window Log (Janela Deslizante)**:
- Mantém o registro temporal exato de requisições de cada cliente (identificado pelo endereço IP real).
- Ao receber uma nova requisição, descarta os registros que caíram fora da janela de tolerância (`now - windowMs`).
- Se a quantidade de requisições na janela atual for igual ou superior ao limite, a requisição é imediatamente rejeitada com status **HTTP 429 Too Many Requests**.
- Caso contrário, a nova requisição é aceita e registrada.

```mermaid
flowchart TD
    REQ[Requisição do Cliente] --> IP[Resolução do IP Real]
    IP --> STRAT{Redis Upstash Configurado?}
    STRAT -- Sim --> UPSTASH[Pipeline ZREMRANGEBYSCORE + ZCARD + ZADD]
    STRAT -- Não / Timeout --> MEM[Sliding Window em Memória Map]
    UPSTASH --> EVAL{Limite Excedido?}
    MEM --> EVAL
    EVAL -- Sim --> RES_429["HTTP 429 + Cabeçalho Retry-After"]
    EVAL -- Não --> NEXT[Executa Route Handler Normal]
```

### 1.2 Suporte Híbrido: Memória Local + Upstash Redis REST
- **Cliente Compartilhado Zero-Dependências ([`lib/utils/upstash-rest.ts`](../../lib/utils/upstash-rest.ts))**: Centraliza a resolução de credenciais em ordem automática de prioridade (`UPSTASH_REDIS_REST_URL`/`TOKEN` → `UPSTASH_REDIS_REST_KV_REST_API_URL`/`TOKEN` → `KV_REST_API_URL`/`TOKEN`, ignorando `READ_ONLY_TOKEN` e URLs `rediss://`), além de prover `upstashPipeline`, `upstashGetJson`, `upstashSetJson` e `upstashDel` com timeout controlado.
- **Modo In-Memory com Eviction LRU (Fallback Resiliente)**: Utiliza `Map<string, WindowEntry>` com coleta de lixo (GC) oportunista que limpa registros inativos (>1h) a cada 60s e aplica eviction LRU quando o mapa atinge o teto rígido de `MAX_STORE_SIZE = 5000` (reduzindo a 80%, impedindo OOM sob flood de IPs aleatórios). Em `NODE_ENV=production` sem Upstash configurado, emite um aviso único no log do servidor.
- **Modo Distribuído (Edge/Serverless Multi-Instância)**: Com Upstash configurado (`isDistributedRateLimitConfigured()`), as checagens ocorrem via pipeline atômica Redis Sorted Set (`ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, `EXPIRE`) com timeout de 1.2s e fallback transparente para a memória local em falhas HTTP/rede. Quando o limite é excedido (`currentCount >= limit`), o `ZREM` do `memberId` recém-inserido é **aguardado** (`timeout: 600ms`) antes de retornar HTTP `429`, evitando que a Vercel congele a função antes da remoção e impedindo *lockout* prolongado.

### 1.3 Cabeçalhos HTTP Padronizados (RFC 6585)
Quando o limite de taxa é excedido, o helper `createRateLimitResponse` injeta os seguintes cabeçalhos na resposta:
- `Retry-After`: Tempo restante em segundos até que uma nova requisição seja aceita.
- `X-RateLimit-Limit`: Limite máximo de requisições permitido na janela.
- `X-RateLimit-Remaining`: Quantidade restante de requisições permitidas (0 quando bloqueado).
- `X-RateLimit-Reset`: Timestamp UTC (em segundos) em que a janela deslizante será resetada.

### 1.4 Tabela de Endpoints Protegidos e Limites

| Endpoint | Método | Limite | Janela | Rationale / Vetor Mitigado |
| :--- | :--- | :--- | :--- | :--- |
| `/api/admin/auth` | `POST` | 5 requisições | 15 minutos (900s) | Mitigação de ataques de força bruta e credential stuffing contra a chave mestra de administração. |
| `/api/newsletter/subscribe` | `POST` | 3/min por IP + 2/5min por e-mail | 1 min / 5 min | Prevenção de spam de confirmação Double Opt-In, poluição da base e esgotamento de quota na Resend. |
| `/api/newsletter/confirm` | `POST` | 5 confirmações | 1 minuto (60s) | Proteção contra força bruta em tokens HMAC de confirmação Double Opt-In. |
| `/api/revalidate` | `GET`, `POST` | 60 revalidações | 1 minuto (60s) | Suporta lotes do pipeline/Supabase Webhooks prevenindo DoS por recompilação excessiva (ISR Storm). |
| `/api/posts/[slug]/view` | `POST` | 1 visualização | 5 minutos (300s) por IP+slug | Evita inflação artificial de `views_count` (com filtragem adicional de bots por `User-Agent`). |
| `/api/admin/discord` | `PATCH` | 30 requisições | 1 minuto (60s) | Proteção contra abuso nas alterações de chaves mestras, webhooks e link de convite (`admin_discord_write`). |
| `/api/admin/discord` | `POST` (`test_deal` / `test_news`) | 3 testes | 1 minuto (60s) | Proteção contra rate limits da API do Discord e spam involuntário nos canais de ofertas e notícias (`admin_discord_test`). |
| `/api/admin/discord` | `POST` (`verify_invite`) | 10 verificações | 1 minuto (60s) | Limita consultas ao vivo na API pública de convites do Discord a partir do painel (`admin_discord_verify_invite`). |
| `/api/admin/social` | `POST` | 3 testes | 1 minuto (60s) | Proteção contra esgotamento precoce de créditos pagos no X (Twitter) e spam na API de bots do Telegram. |
| `/api/newsletter/unsubscribe` | `POST` | 5 cancelamentos | 1 minuto (60s) | Proteção contra enumeração maliciosa de e-mails e sobrecarga do banco de dados. |

---

## 2. Fluxo Seguro de Descadastro de Newsletter (Unsubscribe)

### 2.1 O Problema Anterior (Vulnerabilidade OWASP)
No fluxo anterior, o endpoint `/api/newsletter/unsubscribe` executava uma mutação destrutiva no banco (`is_active = false`) via requisição simples `GET /api/newsletter/unsubscribe?email=...`.

Essa abordagem causava duas falhas críticas de segurança e usabilidade:
1. **Falsos Positivos de Descadastro**: Scanners corporativos de e-mail (Outlook SafeLinks, Gmail Link Scanner, antivírus de gateways corporativos) pré-carregavam links contidos nos e-mails recebidos para checar vírus/phishing via método `GET`, desativando automaticamente os leitores sem qualquer ação humana.
2. **Insegurança e Descadastros Forjados**: Qualquer terceiro que soubesse o e-mail de um assinante poderia chamar o endpoint `GET` e cancelar sua inscrição de forma maliciosa.

### 2.2 Nova Arquitetura Criptográfica e Conformidade RFC 8058
O novo fluxo resolve definitivamente essas questões combinando assinatura digital, separação de verbos HTTP, proteção CSRF Same-Site estrita e tela de confirmação:

```mermaid
sequenceDiagram
    autonumber
    actor Assinante
    participant Email as Cliente de E-mail (Gmail/Outlook)
    participant GET_Route as GET /api/newsletter/unsubscribe
    participant UI as Página /newsletter/unsubscribe
    participant POST_Route as POST /api/newsletter/unsubscribe
    participant DB as Supabase (service_role)

    Note over Assinante,Email: E-mail recebido com link assinado e cabeçalhos RFC 8058
    Assinante->>UI: Clica no link do rodapé (?email=..&token=..)
    Note over UI: Exibe tela amigável: "Confirmar Cancelamento para {email}?"
    Assinante->>UI: Clica em "Confirmar Descadastro"
    UI->>POST_Route: POST { email, token } (validação CSRF Same-Site: apex + www)
    POST_Route->>POST_Route: Valida HMAC-SHA256(email, secret)
    POST_Route->>DB: UPDATE newsletter_subscribers SET is_active = false
    DB-->>POST_Route: Sucesso
    POST_Route-->>UI: HTTP 200 { success: true }
    UI-->>Assinante: Exibe tela de sucesso com botão "Reativar Inscrição"
```

> [!NOTE]
> A validação CSRF em `isAllowedSameSiteOrigin()` (`lib/utils/security.ts`) aceita o domínio canônico (`madebyaigames.work`) e sua variante `www.madebyaigames.work`, sem bypass por substring `localhost` em produção. Além disso, a rota `/newsletter/unsubscribe` ignora `?status=success` na URL para evitar *spoofing* visual sem mutação real, e o endpoint `/api/newsletter/subscribe` bloqueia domínios reservados de teste (`isBlockedTestEmail`).

### 2.3 Geração e Validação de Tokens HMAC-SHA256 (Unsubscribe & Double Opt-In)
Em [`lib/utils/security.ts`](../../lib/utils/security.ts):
- **Unsubscribe (`generateUnsubscribeToken` / `verifyUnsubscribeToken`)**: calcula `HMAC-SHA256(normalized_email, SECRET)`, onde `SECRET` é resolvido a partir de `NEWSLETTER_UNSUBSCRIBE_SECRET`, `ADMIN_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY`. Em produção e no GitHub Actions, `NEWSLETTER_UNSUBSCRIBE_SECRET` deve ser idêntico em ambos os ambientes.
- **Double Opt-In (`generateSubscribeConfirmToken` / `verifySubscribeConfirmToken`)**: calcula `HMAC-SHA256("confirm:" + normalized_email + ":" + expiresAt, SECRET)` com expiração padrão de **48 horas** e separação de domínio (`confirm:`), garantindo que tokens de unsubscribe nunca sirvam para confirmar inscrição e vice-versa.
- Todas as validações utilizam `safeConstantTimeCompare` (mitigando ataques de temporização).
- **Proteção contra Reativação Forçada**: `POST /api/newsletter/subscribe` não reativa e-mails com opt-out sem passar pelo e-mail de confirmação (exceto quando a própria tela `/newsletter/unsubscribe` envia `unsubscribeToken` válido provando posse).

### 2.4 Conformidade com RFC 8058 (One-Click Unsubscribe)
No disparo semanal executado por [`scripts/send-weekly-newsletter.ts`](../../scripts/send-weekly-newsletter.ts), cada e-mail é gerado com:
1. **Cabeçalhos de 1-Clique para Clientes de E-mail**:
   ```http
   List-Unsubscribe: <https://madebyaigames.work/api/newsletter/unsubscribe?email=gamer%40dominio.com&token=3b8f...>
   List-Unsubscribe-Post: List-Unsubscribe=One-Click
   ```
   Quando o usuário clica no botão nativo "Cancelar inscrição" no cabeçalho do Gmail ou Yahoo, o cliente envia um `POST` direto para a URL assinada, processando o cancelamento sem exigir navegação.
2. **Link Seguro no Rodapé HTML**:
   Aponta diretamente para a página de confirmação:
   `https://madebyaigames.work/newsletter/unsubscribe?email=gamer%40dominio.com&token=3b8f...`

---

## 3. Padronização de Privilégios no Supabase RLS

### 3.1 O Problema de RLS (*Row Level Security*)
O Supabase possui regras estritas de RLS configuradas em migrações SQL:
- Tabelas como `newsletter_subscribers` (para SELECT de lista e exclusão), `newsletter_settings`, `discord_settings`, `social_settings` e leitura de `affiliate_clicks` possuem políticas declaradas como:
  ```sql
  TO service_role USING (true);
  ```
- Anteriormente, os módulos `newsletter-admin.ts`, `affiliates.ts` e `discord-admin.ts` utilizavam `createServerClient()`, o qual utiliza a chave pública anônima (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- Sob essas condições, requisições do painel administrativo recebiam dados vazios ou erros de violação de RLS no banco de dados.

### 3.2 Solução Implementada
1. **Refinamento de `createAdminClient()` e `hasSupabaseUrlConfig()` em [`lib/supabase/server.ts`](../../lib/supabase/server.ts)**:
   - Valida formalmente a variável de ambiente `SUPABASE_SERVICE_ROLE_KEY`.
   - Caso a chave esteja ausente ou contenha o valor padrão de exemplo (`your-service-role-key-here`), retorna `null` explicitamente, em vez de misturar permissões com a chave anônima.
   - Exporta a flag `isServiceRoleConfigured: boolean` e o helper dinâmico `hasSupabaseUrlConfig(): boolean`.
2. **Padronização na Camada de Dados e Revogação de `anon` na Newsletter**:
   - A migration `20261213000003_harden_newsletter_subscribers_rls.sql` revogou `INSERT` público (`anon`/`authenticated`) em `newsletter_subscribers` e ajustou os defaults da tabela para `is_active = false` e `status = 'pending'`, fechando bypass direto do Double Opt-In pela `anon_key`.
   - Os endpoints públicos de newsletter (`/api/newsletter/subscribe`, `/api/newsletter/confirm` e `/api/newsletter/unsubscribe`), o módulo administrativo (`lib/data/newsletter-admin.ts`) e o cron (`scripts/send-weekly-newsletter.ts`) exigem **estritamente** `createAdminClient()` (`service_role`), sem fallback silencioso para `anon_key`, retornando **HTTP 503** caso a chave administrativa falte.
   - Em `NODE_ENV === "production"`, o modo mock offline é estritamente bloqueado (nunca retorna `mock: true` em produção); apenas em desenvolvimento/testes locais sem nenhuma URL Supabase configurada aplica fallback para simulação offline.
