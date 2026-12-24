# Mapeamento de Rotas & Revalidação ISR — Made By AI Games

Este documento detalha o sistema de roteamento baseado no **Next.js App Router**, a pré-renderização estática via `generateStaticParams()` e o contrato do endpoint de revalidação incremental sob demanda (`/api/revalidate`).

---

## 1. Mapeamento de Rotas da Aplicação

| Rota HTTP | Arquivo no Projeto | Tipo de Renderização | Cache / Revalidação | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `GET /` | [app/(editorial)/page.tsx](../app/(editorial)/page.tsx) | Estático (SSG + ISR) | `120s` ou via webhook | Homepage com Hero em destaque (Pág. 1), Grid de Notícias e Paginação canônica (`/pagina/N`). |
| `GET /noticias/[slug]` | [app/(editorial)/noticias/[slug]/page.tsx](../app/(editorial)/noticias/[slug]/page.tsx) | Estático (SSG + ISR) | `1800s` (30m Edge Cache) | Matéria completa com TL;DR, Ficha Técnica, Sentimento, E-E-A-T e JSON-LD. |
| `GET /categoria/[slug]` | [app/(editorial)/categoria/[slug]/page.tsx](../app/(editorial)/categoria/[slug]/page.tsx) | Estático (SSG + ISR) | `1800s` (30m Edge Cache) | Feed filtrado por plataforma com grid de 12 matérias (`noindex` se vazia). |
| `GET /jogos` | [app/(editorial)/jogos/page.tsx](../app/(editorial)/jogos/page.tsx) | Estático (SSG + ISR) | `3600s` (1h) ou webhook | Diretório geral de Centrais de Jogos Permanentes. |
| `GET /jogos/[slug]` | [app/(editorial)/jogos/[slug]/page.tsx](../app/(editorial)/jogos/[slug]/page.tsx) | Estático (SSG + ISR) | `1800s` (30m Edge Cache) | Central do jogo com Hero, Ficha Técnica, Linha do Tempo, Onde Comprar e Schema VideoGame. |
| `GET /podcast` | [app/(editorial)/podcast/page.tsx](../app/(editorial)/podcast/page.tsx) | Estático (SSG + ISR) | `1800s` (30m Edge Cache) | Página oficial do Boletim Diário em Áudio com player HTML5 próprio, botões Spotify/RSS e JSON-LD `PodcastSeries` (`noindex` se vazia). |
| `GET /podcast/[slug]` | [app/(editorial)/podcast/[slug]/page.tsx](../app/(editorial)/podcast/[slug]/page.tsx) | Estático (SSG + ISR) | `1800s` (30m Edge Cache) | Episódio completo com player HTML5, show notes em Markdown sanitizado, matérias citadas e JSON-LD `PodcastEpisode`. |
| `GET /podcast.xml` | [app/podcast.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/podcast.xml/route.ts) | Route Handler RSS | `force-dynamic` (`s-maxage=300`) | Feed RSS 2.0 de podcast (`itunes:*` + `<enclosure type="audio/mpeg">`) para sincronização automática no Spotify for Creators. |
| `GET /admin/podcast` | [app/admin/podcast/page.tsx](file:///h:/IAProjects/AIGamePortal/app/admin/podcast/page.tsx) | Privado (`noindex`) | `force-dynamic` | Painel administrativo do podcast (chave mestre, modo `published`/`draft`, vozes IA, Cloudflare R2 e episódios). |
| `GET / PATCH / DELETE /api/admin/podcast` | [app/api/admin/podcast/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/admin/podcast/route.ts) | Route Handler Privado | `no-store` | API autenticada (HMAC + rate limit) para configurações globais e CRUD de episódios (com remoção no R2 e revalidação ISR). |
| `GET /api/metrics/summary` | [app/api/metrics/summary/route.ts](file:///d:/IAProjects/AIGamePortal/app/api/metrics/summary/route.ts) | Route Handler Privado | Privado (`no-store`) | Endpoint restrito a administradores (HMAC / x-admin-key) com telemetria completa. |
| `GET /api/metrics/public` | [app/api/metrics/public/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/metrics/public/route.ts) | Route Handler Público | `300s` (5m Edge Cache) | Endpoint público sanitizado expondo apenas contadores de posts e plataformas. |
| `POST /api/posts/[slug]/view` | [app/api/posts/[slug]/view/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/posts/[slug]/view/route.ts) | Route Handler Dinâmico | `no-store` | Contabiliza visualizações via RPC `increment_post_views` sem quebrar o cache ISR/CDN da página. |
| `GET /sobre` | [app/(editorial)/sobre/page.tsx](../app/(editorial)/sobre/page.tsx) | Estático Puro | Permanente | Página institucional Sobre Nós (missão, supervisão editorial, independência e JSON-LD `AboutPage`). |
| `GET /contato` | [app/(editorial)/contato/page.tsx](../app/(editorial)/contato/page.tsx) | Estático Puro | Permanente | Canais diretos de Redação, Correções, DMCA, LGPD e Imprensa com cópia rápida de e-mail e JSON-LD `ContactPage`. |
| `GET /transparencia-editorial`| [app/(editorial)/transparencia-editorial/page.tsx](../app/(editorial)/transparencia-editorial/page.tsx) | Estático Puro | Permanente | Expediente, supervisão humana, processo editorial e fontes acompanhadas. |
| `GET /busca` | [app/busca/page.tsx](../app/busca/page.tsx) | Dynamic (`noindex, follow`) | Sob demanda | Busca pública de matérias com filtro de categoria e paginação (fora do Route Group `(editorial)`, sem `adsbygoogle.js`). |
| `GET /privacidade` | [app/(editorial)/privacidade/page.tsx](../app/(editorial)/privacidade/page.tsx) | Estático Puro | Permanente | Política de Privacidade (LGPD), Google AdSense, Google Consent Mode v2, links obrigatórios do Google e direitos dos titulares. |
| `GET /termos` | [app/(editorial)/termos/page.tsx](../app/(editorial)/termos/page.tsx) | Estático Puro | Permanente | Termos de Uso, governança editorial, Google AdSense, DMCA/direitos autorais e links afiliados. |
| `GET /ads.txt` | [public/ads.txt](../public/ads.txt) | Estático Puro | `3600s` (`text/plain; charset=utf-8`) | Declaração autorizada de publicador do Google AdSense (`pub-5055819087281911`). |
| `POST /api/revalidate` | [app/api/revalidate/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/revalidate/route.ts) | Dynamic Route Handler | Não aplicável | Endpoint de revalidação ISR para o pipeline `sync-news.ts` e **Supabase Database Webhooks**. |
| `GET /sitemap.xml` | [app/sitemap.ts](file:///h:/IAProjects/AIGamePortal/app/sitemap.ts) | Dynamic / ISR | `3600s` (1h) ou webhook | Sitemap padrão com até 5.000 URLs de matérias, categorias, hubs e páginas estáticas. |
| `GET /news-sitemap.xml` | [app/news-sitemap.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/news-sitemap.xml/route.ts) | Route Handler XML | `force-dynamic` (`s-maxage=300`) | Google News Sitemap exclusivo (janela 48h, `<news:language>pt</news:language>`, fuso `-03:00`). |
| `GET /feed.xml` | [app/feed.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/feed.xml/route.ts) | Route Handler RSS | `force-dynamic` (`s-maxage=300`) | Feed RSS 2.0 oficial com as 50 matérias mais recentes, capa, TL;DR e link de fonte original. |
| `GET /robots.txt` | [app/robots.ts](file:///h:/IAProjects/AIGamePortal/app/robots.ts) | Estático / Dynamic | Permanente | Instruções aos crawlers (`disallow: ["/api/", "/admin/", "/newsletter/"]`) e apontamento de sitemaps. |
| `GET /admin` | [app/admin/page.tsx](file:///h:/IAProjects/AIGamePortal/app/admin/page.tsx) | Redirect Privado (`noindex`) | Dinâmico | Ponto de entrada único do painel administrativo, redirecionando para `/admin/metricas`. |
| Rota Inexistente (404) | [app/not-found.tsx](file:///d:/IAProjects/AIGamePortal/app/not-found.tsx) | Estático Puro | Permanente | Página de erro 404 personalizada gamer. |
| Error Boundary / Falha Global | [app/error.tsx](file:///h:/IAProjects/AIGamePortal/app/error.tsx) / [app/global-error.tsx](file:///h:/IAProjects/AIGamePortal/app/global-error.tsx) | Client Boundary | Sob demanda | Recuperação amigável com botão *"Tentar novamente"* e código `digest` sem expor stack traces. |

---

## 2. Pré-Renderização Estática com `generateStaticParams()`

As rotas dinâmicas utilizam a função nativa `generateStaticParams()` para gerar os arquivos HTML durante a execução do `npm run build`:

### 2.1 Em `app/(editorial)/noticias/[slug]/page.tsx`:
```typescript
export async function generateStaticParams() {
  const slugs = await getAllPostSlugs();
  return slugs.map((item) => ({
    slug: item.slug,
  }));
}
```
- **Comportamento em Build**: Todas as matérias presentes no banco (ou na base mock) são convertidas em arquivos `.html` estáticos e colocados na pasta `.next/server/app/noticias/`.
- **Novas Matérias após o Build**: Quando um usuário acessa um slug que ainda não existia durante o build, o Next.js renderiza a página sob demanda na primeira requisição e, em seguida, armazena em cache o HTML gerado para todas as requisições subsequentes.

### 2.2 Em `app/(editorial)/categoria/[slug]/page.tsx`:
```typescript
export async function generateStaticParams() {
  const slugs = await getAllCategorySlugs();
  return slugs.map((item) => ({
    slug: item.slug,
  }));
}
```
- Gera estaticamente as páginas para: `playstation`, `xbox`, `nintendo`, `pc-gaming`, `hardware`, `industria` e `geral`.

---

## 3. Contrato da API de Revalidação (`/api/revalidate`)

O Route Handler [app/api/revalidate/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/revalidate/route.ts) aceita requisições `POST` ou `GET` autenticadas por segredo, com **rate limit de 60 requisições por minuto por IP** para suportar lotes do pipeline.

### 3.1 Métodos de Autenticação Suportados

Para evitar o vazamento de segredos em logs de acesso HTTP, proxies intermediários e histórico de navegadores, a autenticação é aceita **exclusivamente via cabeçalhos HTTP** (o query param legado `?secret=` foi desativado e retorna HTTP `401`):

| Método | Cabeçalho | Formato | Recomendação |
| :--- | :--- | :--- | :--- |
| **Cabeçalho Dedicado** | `x-revalidate-secret` | `<token>` | **Padrão** (seguro, não expõe em URLs) |
| **Bearer Token** | `Authorization` | `Bearer <token>` | **Alternativo** (padrão RFC 6750) |

> [!TIP]
> A comparação do segredo no servidor é executada via `safeConstantTimeCompare()`, mitigando ataques de temporização (*timing attacks*).

### 3.2 Parâmetros e Payloads Suportados (Query String, JSON Direto e Supabase Webhook)

O endpoint aceita parâmetros via query string, corpo JSON direto (`{ slug, categorySlug, hubSlug, path, tag }`) ou payload nativo de **Supabase Database Webhooks** (`{ type: "INSERT" | "UPDATE" | "DELETE", table: "posts" | "game_hubs", record, old_record }`):

| Campo / Parâmetro | Tipo | Obrigatório | Descrição | Exemplo |
| :--- | :---: | :---: | :--- | :--- |
| `slug` (ou `record.slug`) | `string` | Opcional | Revalida `/noticias/{slug}` (e `old_record.slug` se alterado), `/`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, categorias e hubs. | `ghost-of-yotei-gameplay-ps5-pro-combate` |
| `categorySlug` | `string` | Opcional | Revalida `/categoria/{categorySlug}` (se omitido junto a `slug`, revalida `/categoria/[slug]`). | `playstation` |
| `hubSlug` | `string` | Opcional | Revalida `/jogos/{hubSlug}` e `/jogos` (ou `/jogos/[slug]` quando `record.game_hub_id` estiver presente). | `ghost-of-yotei` |
| `podcastSlug` (ou `table: "podcast_episodes"`) | `string` | Opcional | Revalida `/podcast/{podcastSlug}`, `/podcast`, `/podcast.xml`, `/sitemap.xml` e `/`. | `edicao-2026-12-19-boletim-gamer` |
| `path` | `string` | Opcional | Caminho arbitrário que deve ter seu cache expurgado. | `/categoria/playstation` |
| `tag` | `string` | Opcional | Tag de cache para revalidação atômica via `revalidateTag()`. | `news-feed` |

---

### 3.3 Exemplos de Chamada

#### Exemplo A: Revalidação JSON via Cabeçalho `x-revalidate-secret` (Padrão do `sync-news.ts`)
```bash
curl -X POST "https://madebyaigames.work/api/revalidate" \
  -H "x-revalidate-secret: SEU_SEGREDO" \
  -H "Content-Type: application/json" \
  -d '{"slug":"ghost-of-yotei-gameplay-ps5-pro-combate","categorySlug":"playstation","hubSlug":"ghost-of-yotei"}'
```

#### Exemplo B: Revalidação via Cabeçalho `Authorization: Bearer`
```bash
curl -X POST "https://madebyaigames.work/api/revalidate?path=/" \
  -H "Authorization: Bearer SEU_SEGREDO"
```

#### Exemplo C: Payload de Supabase Database Webhook (`POST`)
```json
{
  "type": "INSERT",
  "table": "posts",
  "schema": "public",
  "record": {
    "slug": "ghost-of-yotei-gameplay-ps5-pro-combate",
    "status": "published",
    "category_id": "...",
    "game_hub_id": "..."
  }
}
```

---

### 3.4 Respostas da API

#### Sucesso (200 OK)
```json
{
  "revalidated": true,
  "paths": [
    "/noticias/ghost-of-yotei-gameplay-ps5-pro-combate",
    "/",
    "/sitemap.xml",
    "/news-sitemap.xml",
    "/feed.xml",
    "/categoria/playstation"
  ],
  "tag": null,
  "webhookType": null,
  "timestamp": "2026-12-11T17:16:05.080Z",
  "message": "Cache ISR atualizado com sucesso."
}
```

#### Erro de Autenticação (401 Unauthorized)
```json
{
  "revalidated": false,
  "message": "Token secreto de revalidação inválido ou ausente."
}
```

#### Erro Interno (500 Internal Server Error)
```json
{
  "revalidated": false,
  "message": "Erro interno durante a revalidação de cache.",
  "error": "Descrição detalhada da falha"
}
```

---

## 4. Integração no Pipeline (`scripts/sync-news.ts`) e Supabase Database Webhooks

1. **Via Pipeline (`scripts/sync-news.ts`)**: Logo após o `INSERT` na tabela `public.posts`, `triggerISRRevalidation()` envia uma chamada `POST` para `/api/revalidate` com o header `x-revalidate-secret` e corpo JSON `{ slug, categorySlug, hubSlug }`, invalidando em uma única requisição a matéria, a homepage, os sitemaps, o feed RSS, a categoria e o hub do jogo.
2. **Via Supabase Database Webhook (Dashboard do Supabase)**:
   - **Tabela**: `public.posts` (eventos `INSERT`, `UPDATE`, `DELETE`) — opcionalmente também `public.game_hubs`.
   - **URL**: `https://madebyaigames.work/api/revalidate` (método `POST`).
   - **HTTP Headers**: `Content-Type: application/json` e `x-revalidate-secret: <REVALIDATION_SECRET>`.

Isso garante que, no mesmo segundo em que uma matéria é criada ou editada no PostgreSQL, as páginas públicas e os feeds de indexação são regenerados automaticamente.
 
---

## 5. Paginação Clássica de Matérias via URL (`?page=X`)

Para permitir a exploração completa do acervo histórico de notícias sem onerar a velocidade de carregamento inicial, tanto a **Homepage** quanto as **Páginas de Categoria** contam com paginação clássica orientada por URL query string:

### 5.1 Especificação Técnica por Rota

| Rota | Query Param | Itens por Página | Comportamento na Página 1 | Comportamento na Página > 1 |
| :--- | :---: | :---: | :--- | :--- |
| `GET /` | `?page=X` | 10 | Exibe `HeroFeatured` (post 1) + 9 notícias no grid. | Oculta `HeroFeatured` para leitura direta do feed; exibe 10 notícias no grid. |
| `GET /categoria/[slug]` | `?page=X` | 12 | Grid de 12 notícias (múltiplo exato das 3 colunas desktop). | Grid de 12 notícias com subtítulo de status e paginação inferior. |

### 5.2 Diretrizes de SEO & Acessibilidade

1. **URLs Canônicas Limpas**:
   - A primeira página é sempre acessível na raiz (`/` ou `/categoria/slug`), sem a query string `?page=1`.
   - Páginas secundárias apontam a URL canônica para si mesmas (`canonical: ...?page=X`), preservando a integridade de indexação pelo Googlebot.
2. **Títulos Dinâmicos**:
   - Páginas `page > 1` recebem dinamicamente o sufixo `• Página X` na tag `<title>`, prevenindo alertas de metadados duplicados em ferramentas de auditoria técnica (Search Console / Ahrefs).
3. **Design Discreto (`<Pagination />`)**:
   - Se `totalPages <= 1`, o componente é auto-ocultado para máxima discrição.
   - Utiliza controles com contraste e estados desabilitados com `aria-disabled="true"`.

