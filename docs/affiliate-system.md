# Módulo de Afiliados Inteligentes & Monetização (Fase 3)

O **Módulo de Afiliados Inteligentes** do **AIGamePortal** é um sistema automatizado e contextual de monetização gamer desenvolvido para gerar receita contínua sem comprometer a experiência editorial e em estrito cumprimento das diretrizes de busca e indexação do **Google (E-E-A-T)**.

---

## 1. Princípios de Engenharia e Conformidade SEO

### 1.1 Diretrizes E-E-A-T e Links Patrocinados do Google
Conforme a documentação oficial do Google Search Central para links comerciais e de afiliados:
- Qualquer link que gere ganho financeiro direto ou indireto deve ser sinalizado aos robôs de busca para não manipular sinais de PageRank.
- Todos os links gerados pelo portal (tanto os contextuais inseridos dinamicamente no Markdown quanto os botões do card de recomendação) contêm rigorosamente:
  ```html
  <a href="/api/out/[id]?postId=..." rel="sponsored nofollow" target="_blank">
  ```
  - `rel="sponsored"`: Qualifica formalmente o link como publicidade ou parceria remunerada.
  - `rel="nofollow"`: Reforço para motores de busca legados que ainda não suportam a tag `sponsored`.
  - `target="_blank"`: Preserva o leitor no portal, abrindo a loja parceira em nova aba.

### 1.2 Limite e Densidade de Inserção Contextual
Para preservar a leiturabilidade do artigo e não incorrer em penalizações por excesso de links comerciais (*keyword stuffing*):
- O injetor `lib/services/affiliate-matcher.ts` aplica um teto padrão de **no máximo 3 links contextuais por notícia**.
- Apenas a **primeira ocorrência** de cada produto é convertida em link.
- Cabeçalhos de seção (`#`, `##`, `###`), blocos de código e links já existentes no texto original são protegidos de substituição.

### 1.3 Transparência Editorial com o Leitor
Todo card de recomendação exibe de forma clara e visível o aviso:
> *"Comprando pelos nossos links, o portal pode receber uma comissão sem custo adicional para você. Preços e disponibilidade sujeitos a alteração pela loja parceira."*

---

## 2. Arquitetura do Subsistema

```mermaid
flowchart TD
    A[Artigo Original em Markdown] --> B[injectAffiliateLinks]
    C[(Supabase: affiliate_products)] -->|Cache ISR| B
    B -->|rel='sponsored nofollow'| D[MarkdownContent Atualizado]
    B -->|Produtos Casados| E{Houve match no texto?}
    E -->|Sim| F[Exibe Produto Casado no Card]
    E -->|Não| G[findBestAffiliateDeal: Afinidade de Categoria/Plataforma]
    F --> H[AffiliateDealCard ao final da matéria]
    G --> H

    I[Usuário Clica no Link / Card] --> J[GET /api/out/[id]?postId=...]
    J --> RL{Rate Limit <= 30/min?}
    RL -->|Não| R429[HTTP 429 Too Many Requests - Sem gravação]
    RL -->|Sim| K{ID Válido & Ativo?}
    K -->|Não| L[Redirect HTTP 307 -> Home /]
    K -->|Sim| U{Protocolo HTTP/HTTPS Seguro?}
    U -->|Não| L
    U -->|Sim| M[Gravação Assíncrona na tabela affiliate_clicks]
    M -.-> N[(Supabase: affiliate_clicks)]
    U -->|Sim| O[Redirect HTTP 307 -> Loja com Tag de Parceiro]
```

---

## 3. Modelo de Dados no Supabase

A migração oficial encontra-se em `supabase/migrations/20260914000002_affiliate_system.sql`.

### 3.1 Tabela `public.affiliate_products`
Catálogo de produtos monitorados:
```sql
CREATE TABLE public.affiliate_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Hardware', 'Console', 'PC', 'Jogo', 'Acessórios')),
    keywords TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    store_name TEXT NOT NULL,
    affiliate_url TEXT NOT NULL,
    image_url TEXT NOT NULL,
    price_estimate NUMERIC(10, 2),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 3.2 Tabela `public.affiliate_clicks`
Auditoria analítica de conversão:
```sql
CREATE TABLE public.affiliate_clicks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.affiliate_products(id) ON DELETE CASCADE,
    post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
    referrer TEXT,
    user_agent TEXT,
    clicked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 4. Como Cadastrar ou Atualizar Produtos de Parceiros

Para incluir novas ofertas de lojas parceiras (Amazon Brasil, KaBuM!, Nuuvem, etc.), basta executar o comando SQL no Supabase SQL Editor:

```sql
INSERT INTO public.affiliate_products (
    title,
    category,
    keywords,
    store_name,
    affiliate_url,
    image_url,
    price_estimate,
    is_active
) VALUES (
    'Placa de Vídeo RTX 4070 Ti Super 16GB',
    'Hardware',
    ARRAY['rtx 4070 ti', 'geforce rtx 4070 ti', '4070 ti super'],
    'KaBuM!',
    'https://www.kabum.com.br/produto/...?partner=aigameportal',
    'https://images.unsplash.com/photo-...',
    5799.00,
    true
);
```

### Dicas para escolha de `keywords`:
1. Use variações populares em minúsculas (ex: `['ps5 pro', 'playstation 5 pro']`).
2. O sistema automaticamente ordena palavras-chave por tamanho decrescente, garantindo que termos longos e específicos sejam testados antes de termos genéricos.

---

## 5. Rota de Redirecionamento e Tracking (`/api/out/[id]`)

- **URL**: `/api/out/[id]?postId=[id_do_post]&ref=[origem]`
- **Características**:
  - **HTTP 307 (Temporary Redirect)**: Garante que os navegadores não façam cache permanente da URL, permitindo alterar o link de afiliado no banco a qualquer instante sem que o usuário acesse links desatualizados.
  - **Headers Anti-Cache**:
    ```http
    Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate
    Pragma: no-cache
    Expires: 0
    ```
  - **Persistência Serverless Pós-Resposta (`after()` de `next/server`)**: O clique é agendado via `scheduleAfterResponse()` em [`lib/utils/after-response.ts`](../lib/utils/after-response.ts) utilizando `after()` do `next/server` para que a função serverless na Vercel não seja congelada após retornar o `307`, sem bloquear a velocidade de redirecionamento do leitor.
  - **Filtro Anti-Prefetch & Anti-Bot**: Requisições de prefetch (`Sec-Purpose: prefetch`, `Next-Router-Prefetch: 1`, `X-Middleware-Prefetch: 1`) e crawlers conhecidos são ignorados na contagem para evitar cliques fantasmas (preservando o redirecionamento).
  - **Gravação Restrita a `service_role` & Validação de UUID**: `recordAffiliateClick()` exige `SUPABASE_SERVICE_ROLE_KEY` (*fail-closed* quando o Supabase está configurado, sem fallback para `anon`), resolve IDs mock `aff-*` pelo ASIN antes do fallback genérico, valida UUID de `product_id`/`post_id` e faz retry com `post_id: null` caso um artigo tenha sido removido (erro `23503`).
  - **Fail-Safe**: Qualquer ID inválido ou inativo conduz o visitante de forma elegante para a página inicial do portal (`getSiteUrl()`).

---

## 6. Componentes de Interface

### 6.1 Injeção no Markdown (`lib/services/affiliate-matcher.ts` & `components/markdown-content.tsx`)
Renderiza links de afiliados em destaque estilizado, inclusive quando o termo comercial aparece em `**negrito**` ou `*itálico*` (processamento inline recursivo em `MarkdownContent`):
- Cor temática neon: `text-brand-purple hover:text-brand-cyan`.
- Decoração sublinhada sutil: `underline decoration-brand-purple/40 hover:decoration-brand-cyan`.
- Garantia de `rel="sponsored nofollow"` e `target="_blank"` com escape HTML no atributo `title`.
- Proteção estrita contra injeção em cabeçalhos, blocos de código fenced (```` ``` ```` e `~~~`), código inline (`` `...` ``), divisores (`---`), separadores de tabela (`| :--- | --- |`), tags HTML/âncoras pré-existentes e URLs ou labels de links Markdown `[texto](url)`.

### 6.2 Card Gamer de Recomendação (`components/AffiliateDealCard.tsx`)
- Localizado ao término da matéria.
- Badge *"Oferta Recomendada"* com visual âmbar gamer.
- Nome, categoria, preço estimado em BRL e loja parceira.
- Botão interativo *"Ver Menor Preço na [Loja]"*.
- Aviso transparente de comissão de afiliado.

---

## 7. Regras de Curadoria Estrita & Automação Segura (v3.1)

Para garantir que **100% das ofertas exibidas ao leitor levem a um produto específico, real e disponível para compra na Amazon Brasil** (eliminando páginas de busca genérica `/s?k=` e ASINs fora de estoque), o sistema adota curadoria estrita centralizada em `lib/services/affiliate-curation.ts`:

### 7.1 Proibição de Links de Busca Genérica (`/s?k=`)
- O auto-cadastro de buscas no pipeline de notícias (`scripts/sync-news.ts`) foi **desativado** para impedir que termos ambíguos (ex: `"Twine"`) gerem links de busca abertos com produtos não relacionados.
- `isCuratedProductEligible()` exige obrigatoriamente:
  1. `is_active === true` e `store_name === "Amazon Brasil"`.
  2. Link direto de produto Amazon Brasil no formato canônico `https://www.amazon.com.br/dp/<ASIN>?tag=aigameportal-20`.
  3. Rejeição de URLs `/s?k=...`, títulos legados `(Edições e Acessórios)` e ASINs da lista `DEAD_AMAZON_ASINS`.
- `findBestAffiliateDeal()` nunca gera produtos virtuais de busca (`/s?k=`). Quando não há match exato de palavra-chave no texto (com correspondência por palavra inteira), seleciona deterministicamente um produto curado de amplo apelo gamer compatível com a plataforma/categoria da matéria.
- O endpoint legado `/api/out/search` permanece apenas como salvaguarda para links externos antigos, aplicando filtro estrito de departamento (`i=videogames` ou `i=computers` para Hardware/PC).

### 7.2 Preservação de Métricas Históricas (`affiliate_clicks`)
- A tabela `affiliate_clicks` possui `ON DELETE CASCADE` em `product_id`. Portanto, registros legados ou produtos fora de estoque **nunca devem ser deletados em massa** — eles são apenas pausados (`is_active = false`) para preservar 100% do histórico de cliques.

### 7.3 Sincronização, Curadoria & Verificação via PA-API 5.0 (`scripts/sync-affiliates.ts`)
- **`npm run curate:affiliates`** (`tsx scripts/sync-affiliates.ts --curate`):
  1. Pausa automaticamente qualquer link `/s?k=`, título legado `(Edições e Acessórios)` ou ASIN morto (`DEAD_AMAZON_ASINS`), preservando cliques históricos.
  2. Aplica/atualiza o catálogo curado verificado (`CURATED_AMAZON_PRODUCTS`) com URLs `/dp/<ASIN>?tag=aigameportal-20` e imagens oficiais `m.media-amazon.com`.
- **`npm run sync:affiliates`** (`tsx scripts/sync-affiliates.ts`, executado diariamente às 06:00 UTC / 03:00 BRT via `.github/workflows/cron-sync-affiliates.yml`, exclusivamente por `schedule` e `workflow_dispatch` — sem `on: push` — em `environment: Production`, com `permissions: contents: read` e fallbacks `secrets.* || vars.*` para `SUPABASE_URL` e `NEXT_PUBLIC_AMAZON_AFFILIATE_TAG`):
  1. Audita e normaliza tags/URLs `/dp/<ASIN>`, garantindo que parceiros pendentes (`KaBuM!` e `Nuuvem`) e itens fora da regra permaneçam pausados.
  2. Quando `AMAZON_PAAPI_ACCESS_KEY` e `AMAZON_PAAPI_SECRET_KEY` estiverem configurados em `secrets.*`, consulta a API oficial **Amazon PA-API 5.0 (`GetItems`)** com assinatura AWS SigV4 para verificar `Availability.Type === "Now"`, pausando automaticamente itens sem estoque e atualizando preço/imagem sem risco de bloqueio por CAPTCHA.

### 7.4 Portal Administrativo Visual (`/admin/afiliados`)
- Filtro padrão **"Curados Ativos (/dp/)"** separando o catálogo ativo dos registros legados pausados.
- Badges indicando `ASIN: B0...` vs `Busca Genérica (Legado)` e bloqueio de reativação de URLs `/s?k=`.
- Modal de **Cadastro** e **Edição Completa (`PUT /api/admin/affiliates`)** aceitando ASIN ou URL `/dp/`, com preview da URL canônica e botão direto *"Ver na Amazon"* para conferência rápida de estoque.

---

## 8. Status Atual das Lojas Parceiras

| Loja | Tag de Afiliado | Status Atual | Comportamento no Sistema |
| :--- | :--- | :---: | :--- |
| **Amazon Brasil** | `aigameportal-20` | 🟢 **ATIVO** | Produtos ativos gerando links contextuais, fallback de busca e tracking. |
| **KaBuM!** | `aigameportal-kabum` (Pendente) | ⚪ **INATIVO** | Produtos mantidos em standby (`is_active = false`). Não aparecem para os leitores até ativação no painel. |
| **Nuuvem** | `aigameportal-nuuvem` (Pendente) | ⚪ **INATIVO** | Produtos digitais de PC mantidos em standby (`is_active = false`). Não aparecem para os leitores até ativação no painel. |

> 📌 **Como ativar KaBuM! ou Nuuvem no futuro**: Assim que sua conta for aprovada nos programas de parceiros, basta acessar `/admin/afiliados`, clicar no botão liga/desliga do produto desejado ou rodar um `UPDATE affiliate_products SET is_active = true WHERE store_name = 'KaBuM!';`.

---

## 9. Segurança e Acesso ao Portal `/admin/afiliados`

### 9.1 Autenticação Segura por Chave Mestra
- Acesso restrito via senha mestre configurada na variável de ambiente `ADMIN_SECRET_KEY` (padrão local: `aigameportal_admin_2026`).
- Sessão persistida em cookie seguro `admin_session` com flags:
  - `HttpOnly`: Inacessível via JavaScript no navegador (proteção contra XSS).
  - `SameSite: Strict`: Proteção contra Cross-Site Request Forgery (CSRF).
  - `Max-Age: 86400`: Expiração automática em 24 horas.

### 9.2 Proteção SEO (Anti-Indexação)
O portal administrativo é estritamente fechado para motores de busca via metatags no Server Component:
```typescript
export const metadata: Metadata = {
  title: "Painel de Afiliados | AIGamePortal Admin",
  robots: {
    index: false,
    follow: false,
  },
};
```
Além disso, o arquivo `public/robots.txt` possui a diretiva:
```
Disallow: /admin/
Disallow: /api/admin/
```

### 9.3 Privilégios de Acesso e Supabase RLS
- **Leitura Pública vs `service_role` Estrito em `affiliate_clicks`**:
  - Usuários anônimos e leitores só têm permissão RLS para consultar produtos (`affiliate_products`) com `is_active = true`.
  - A migration `20261213000002_harden_affiliate_clicks_rls.sql` revogou a política permissiva antiga de `INSERT` anônimo em `affiliate_clicks` (`REVOKE ALL ON TABLE public.affiliate_clicks FROM PUBLIC, anon, authenticated`), restringindo **tanto `INSERT` quanto `SELECT`** exclusivamente à role `service_role` (impedindo fraudes/spam direto pela `anon_key` pública sem passar pelo rate limit de `/api/out/*`).
  - Em [`lib/data/affiliates.ts`](../lib/data/affiliates.ts), `recordAffiliateClick()` opera exclusivamente via `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`), com fallback controlado apenas em modo offline local sem banco configurado.
- **Camada de Dados Administrativa**:
  - As operações de gestão em [`lib/data/affiliates.ts`](../lib/data/affiliates.ts) (`getAllAffiliateProductsAdmin`, `toggleAffiliateProductActive`, `createAffiliateProductAdmin`, `deleteAffiliateProductAdmin`) utilizam `createAdminClient() || createServerClient()` com fallback resiliente para o catálogo mock local.

---

## 10. Rota de Salvaguarda de Busca (`GET /api/out/search`)

- **URL**: `/api/out/search?q=...&category=...&postId=...`
- **Finalidade**: Salvaguarda exclusiva para links externos ou legados antigos (não utilizada na seleção normal de ofertas, que usa apenas produtos curados `/dp/<ASIN>`).
- **Funcionamento**:
  1. Aplica o rate limit de 30 requisições por minuto por IP.
  2. Registra o clique analítico em `affiliate_clicks` via `scheduleAfterResponse()` (`after()` de `next/server`) utilizando `service_role`, ignorando prefetches e bots.
  3. Constrói a URL via `buildSafeAmazonSearchUrl()` forçando filtro de departamento (`i=videogames` ou `i=computers` para Hardware/PC) e ordenação por relevância (`s=exact-aware-popularity-rank`), redirecionando via **HTTP 307** com a tag `aigameportal-20`.

---

## 11. Segurança de Redirecionamento e Proteção Anti-Fraude (Fase 6)

### 11.1 Mitigação de Click Fraud e Ataques DoS
Endpoints de afiliados frequentemente são alvo de bots de raspagem, cliques automatizados fraudulentos, prefetches automáticos ou concorrentes mal-intencionados que tentam inflar contadores e gerar poluição na tabela analítica `affiliate_clicks` ou esgotar limites de conexão do banco de dados.

- **Mecanismo de Proteção**:
  Ambas as rotas ([`/api/out/[id]`](../app/api/out/[id]/route.ts) e [`/api/out/search`](../app/api/out/search/route.ts)) integram a engine de rate limiting ([lib/utils/rate-limit.ts](../lib/utils/rate-limit.ts)) e o filtro anti-prefetch/bot ([lib/utils/after-response.ts](../lib/utils/after-response.ts)):
  - **Teto**: 30 cliques/buscas por minuto por IP do cliente.
  - **Identificação de IP**: Camada de precedência anti-spoofing (`cf-connecting-ip` -> `x-real-ip` -> `x-forwarded-for`).
  - **Resposta a Excesso**: HTTP 429 Too Many Requests com cabeçalhos RFC 6585 (`Retry-After`, `X-RateLimit-*`).
  - **Isolamento de Banco & Prefetch**: Em caso de bloqueio 429 ou requisição de prefetch/bot, nenhuma linha é gravada em `affiliate_clicks`. Nos banners de fallback (`components/AdBanner.tsx`), os CTAs utilizam `<a>` nativo (eliminando prefetch automático do Next.js), e na newsletter semanal (`lib/services/newsletter-email.ts`) os links passam por `/api/out/[id]?ref=newsletter`.

### 11.2 Prevenção contra Open Redirect e Execução Arbitrária (XSS)
O endpoint de redirecionamento dinâmico `/api/out/[id]` valida estritamente a URL de destino cadastrada no acervo antes de efetuar o redirecionamento:
- **Validação de Protocolo**: A URL é submetida a parsing via `new URL()` nativo e deve possuir obrigatoriamente protocolo `http:` ou `https:`.
- **Mitigação de Esquemas Perigosos**: Esquemas como `javascript:`, `data:`, `file:`, `vbscript:` ou caminhos relativos maliciosos são imediatamente rejeitados.
- **Fallback Resiliente**: Em caso de URL inválida ou não conforme, o sistema emite alerta no console e redireciona o usuário de volta para a Home (`/`) com HTTP 307, protegendo a integridade da navegação.


