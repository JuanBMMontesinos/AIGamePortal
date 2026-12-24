# Referência de APIs e Funções — AIGamePortal

Este documento é a referência completa de todas as funções, módulos utilitários, clientes de banco e contratos TypeScript do **AIGamePortal**.

---

## 1. Módulo `lib/data/api.ts`

Camada central de consulta de dados. Possui tratamento integrado de erros e fallback transparente para `lib/data/mock-news.ts` quando o Supabase não está configurado ou não contém registros.

---

### `getCategories()`
Retorna a lista de todas as categorias ativas no portal.

- **Assinatura**:
  ```typescript
  export async function getCategories(): Promise<Category[]>
  ```
- **Parâmetros**: Nenhum.
- **Retorno**:
  - `Promise<Category[]>`: Array de objetos `Category` ordenados alfabeticamente por `name`.
- **Comportamento**:
  - Se `isSupabaseConfigured === true`, executa `supabase.from('categories').select('*').order('name', { ascending: true })`.
  - Se a consulta falhar ou retornar vazia, retorna `MOCK_CATEGORIES`.

---

### `getCategoryBySlug(slug)`
Busca uma categoria específica pelo seu identificador amigável (slug).

- **Assinatura**:
  ```typescript
  export async function getCategoryBySlug(slug: string): Promise<Category | null>
  ```
- **Parâmetros**:
  - `slug` (`string`): Slug da categoria (ex: `'playstation'`, `'pc-gaming'`).
- **Retorno**:
  - `Category`: Objeto da categoria encontrada.
  - `null`: Caso o slug não exista.

---

### `getPaginatedLatestPosts(page, limit)`
Obtém as notícias mais recentes de forma paginada, retornando a lista de matérias, contagem total de registros e número de páginas disponíveis.

- **Assinatura**:
  ```typescript
  export async function getPaginatedLatestPosts(
    page: number = 1,
    limit: number = 10
  ): Promise<PaginatedPosts>
  ```
- **Parâmetros**:
  - `page` (`number`, opcional, padrão: `1`): Número da página solicitada (índice 1-based com sanitização).
  - `limit` (`number`, opcional, padrão: `10`): Quantidade máxima de registros retornados por página.
- **Retorno (`PaginatedPosts`)**:
  - `posts` (`Post[]`): Array de matérias ordenadas por `published_at DESC`.
  - `total` (`number`): Quantidade total de matérias publicadas no portal.
  - `totalPages` (`number`): Total de páginas calculadas (`Math.ceil(total / limit)`).
  - `currentPage` (`number`): Página atual resolvida de forma segura.
  - `limit` (`number`): Limite de itens por página.
- **Query Supabase**:
  ```sql
  SELECT *, categories (*), sources (*), game_hubs (*)
  FROM posts
  WHERE status = 'published'
  ORDER BY published_at DESC
  OFFSET :offset LIMIT :limit;
  ```

---

### `getLatestPosts(limit)`
Obtém as notícias mais recentes publicadas no portal (página 1), mantendo retrocompatibilidade transparente com o código existente ao chamar internamente `getPaginatedLatestPosts(1, limit)`.

- **Assinatura**:
  ```typescript
  export async function getLatestPosts(limit: number = 12): Promise<Post[]>
  ```
- **Parâmetros**:
  - `limit` (`number`, opcional, padrão: `12`): Quantidade máxima de registros retornados.
- **Retorno**:
  - `Promise<Post[]>`: Array de posts ordenados por `published_at DESC`.

---

### `getTrendingPosts(limit)`
Obtém as notícias mais populares do portal com base no volume de visualizações (`views_count`) e desempate cronológico por data de publicação (`published_at`).

- **Assinatura**:
  ```typescript
  export async function getTrendingPosts(limit: number = 5): Promise<Post[]>
  ```
- **Parâmetros**:
  - `limit` (`number`, opcional, padrão: `5`): Quantidade máxima de itens no ranking.
- **Retorno**:
  - `Promise<Post[]>`: Array de posts ordenados por `views_count DESC, published_at DESC`.

---

### `getPostBySlug(slug)`
Busca uma notícia completa pelo slug, incluindo o conteúdo em Markdown rico, TL;DR, metadados de jogo e sentimentos.

- **Assinatura**:
  ```typescript
  export async function getPostBySlug(slug: string): Promise<Post | null>
  ```
- **Parâmetros**:
  - `slug` (`string`): Slug único da matéria (ex: `'ghost-of-yotei-gameplay-ps5-pro-combate'`).
- **Retorno**:
  - `Post`: Objeto completo com dados estruturados e relacionamentos.
  - `null`: Caso a matéria não exista ou seu status não seja `'published'`.

---

### `getPostsByCategory(categorySlug, limit, page)`
Filtra as matérias publicadas de uma determinada categoria/plataforma com paginação clássica e contagem total exata.

- **Assinatura**:
  ```typescript
  export async function getPostsByCategory(
    categorySlug: string,
    limit: number = 12,
    page: number = 1
  ): Promise<PaginatedCategoryPosts>
  ```
- **Parâmetros**:
  - `categorySlug` (`string`): Slug da categoria a filtrar.
  - `limit` (`number`, opcional, padrão: `12`): Limite de matérias retornadas por página.
  - `page` (`number`, opcional, padrão: `1`): Número da página solicitada.
- **Retorno (`PaginatedCategoryPosts`)**:
  - `category` (`Category | null`): Metadados da categoria correspondente.
  - `posts` (`Post[]`): Array de posts pertencentes a essa categoria na página.
  - `total` (`number`): Total absoluto de matérias na categoria.
  - `totalPages` (`number`): Total de páginas disponíveis.
  - `currentPage` (`number`): Página atual resolvida.
  - `limit` (`number`): Limite por página.

---

### `getAllPostSlugs()`
Gera a lista de slugs de todas as notícias publicadas para alimentação do `generateStaticParams()` do Next.js.

- **Assinatura**:
  ```typescript
  export async function getAllPostSlugs(): Promise<{ slug: string }[]>
  ```
- **Retorno**:
  - `Promise<{ slug: string }[]>`: Array de objetos `{ slug: string }`.

---

### `getAllCategorySlugs()`
Gera a lista de slugs de todas as categorias cadastradas para o `generateStaticParams()` de categorias.

- **Assinatura**:
  ```typescript
  export async function getAllCategorySlugs(): Promise<{ slug: string }[]>
  ```
- **Retorno**:
  - `Promise<{ slug: string }[]>`: Array de objetos `{ slug: string }`.

---

### `getAllPostsForSitemap()`
Retorna até `5.000` matérias publicadas (`slug`, `updated_at`, `published_at`) ordenadas por `published_at DESC` para geração de `/sitemap.xml`. Quando o Supabase está configurado e retorna `0` registros sem erro, devolve `[]` (sem injetar `MOCK_POSTS` no sitemap de produção).

- **Assinatura**:
  ```typescript
  export async function getAllPostsForSitemap(): Promise<SitemapPostItem[]>
  ```

---

### `getRecentPostsForNewsSitemap(hours)`
Retorna as matérias publicadas nas últimas `hours` horas (padrão `48`) para `/news-sitemap.xml`.

- **Assinatura**:
  ```typescript
  export async function getRecentPostsForNewsSitemap(hours: number = 48): Promise<NewsSitemapPostItem[]>
  ```

---

## 2. Módulo `lib/utils.ts`

Funções puras e utilitários auxiliares de formatação e cálculo.

---

### `cn(...inputs)`
Combina condicionalmente classes CSS utilizando `clsx` e mescla regras conflitantes do Tailwind com `tailwind-merge`.

- **Assinatura**:
  ```typescript
  export function cn(...inputs: ClassValue[]): string
  ```

---

### `formatDate(dateString)`
Converte uma string ISO-8601 em data formatada legível em português brasileiro.

- **Assinatura**:
  ```typescript
  export function formatDate(dateString: string): string
  ```
- **Exemplo**:
  - Entrada: `'2026-09-12T11:30:00Z'`
  - Saída: `'12 de setembro de 2026'`

---

### `formatRelativeTime(dateString)`
Calcula o tempo decorrido desde a publicação com sufixo relativo amigável.

- **Assinatura**:
  ```typescript
  export function formatRelativeTime(dateString: string): string
  ```
- **Exemplo**:
  - Saída: `'há 2 horas'`, `'há 3 dias'`.

---

### `calculateReadingTime(text)`
Calcula a estimativa de tempo de leitura em minutos considerando uma velocidade média de 200 palavras por minuto.

- **Assinatura**:
  ```typescript
  export function calculateReadingTime(text: string): number
  ```
- **Retorno**: Inteiro mínimo de `1`.

---

### `getMetacriticColor(score)`
Determina o conjunto de cores semânticas (fundo, texto, borda) para o badge de nota do Metacritic.

- **Assinatura**:
  ```typescript
  export function getMetacriticColor(score: number | null | undefined): {
    bg: string;
    text: string;
    border: string;
  }
  ```
- **Tabela de Escala**:
  | Faixa de Nota | Classificação | Cor | Classes Tailwind |
  | :--- | :--- | :--- | :--- |
  | $\ge 75$ | Aclamação Geral | Verde | `bg-emerald-500/10 text-emerald-400 border-emerald-500/40` |
  | $50 \text{ a } 74$ | Misto / Médio | Amarelo | `bg-amber-500/10 text-amber-400 border-amber-500/40` |
  | $< 50$ | Desfavorável | Vermelho | `bg-rose-500/10 text-rose-400 border-rose-500/40` |
  | `null`/`undefined` | Sem Nota Oficial | Cinza | `bg-zinc-800 text-zinc-400 border-zinc-700` |

---

### `getSiteUrl()`
Retorna a URL canônica base do portal sem barra final, a partir de `NEXT_PUBLIC_SITE_URL`, com fallback para `"https://madebyaigames.work"`.

```typescript
export function getSiteUrl(): string
```

### `getSiteDomain(urlOverride?)`
Deriva o hostname canônico público do portal (sem `www.`) a partir de `urlOverride` ou `getSiteUrl()`, aplicando fallback seguro para `"madebyaigames.work"` quando o ambiente estiver em `localhost`/IP local ou URL inválida. Utilizado em legendas/cards do Instagram, cabeçalhos `Referer` e `User-Agent`.

```typescript
export function getSiteDomain(urlOverride?: string): string
```

---

### `formatIsoWithTimezoneOffset(dateInput, offsetMinutes)`
Formata uma data em ISO 8601 com deslocamento de fuso horário explícito (padrão `-180`, Horário de Brasília `-03:00`).

```typescript
export function formatIsoWithTimezoneOffset(
  dateInput?: string | Date | null,
  offsetMinutes: number = -180
): string
```

---

### `isUnconfirmedPlaceholder(value)`
Detecta strings vazias ou frases/valores genéricos de placeholder gerados por IA (como `"Informação ainda não confirmada oficialmente pelo estúdio/distribuidora."`, `"Não divulgada oficialmente"`, `"N/A"`, `"TBA"`, `"TBD"`, `"Indefinido"`), evitando vazamento para cards e tabelas.

```typescript
export function isUnconfirmedPlaceholder(value?: string | null): boolean
```

---

### `sanitizeMetadataText(value, fallback)`
Retorna `fallback` (padrão `""`) quando `isUnconfirmedPlaceholder(value)` é `true`; caso contrário retorna `value.trim()`.

```typescript
export function sanitizeMetadataText(value?: string | null, fallback: string = ""): string
```

---

### `sanitizePlatformTags(platforms, maxLength)`
Remove itens vazios, placeholders não confirmados e frases longas (`> maxLength`, padrão `28` chars) de arrays de plataformas, deduplicando de forma case-insensitive.

```typescript
export function sanitizePlatformTags(platforms?: string[] | null, maxLength: number = 28): string[]
```

---

### `isValidImageUrl(url)`
Valida se uma string é uma URL de imagem válida (HTTP/HTTPS) e segura para renderização no front-end, descartando arquivos de áudio/podcast (`.mp3`, `.wav`, `.m4a`), SVGs de placeholder e CDNs com bloqueio anti-hotlink via Cloudflare (`images.nintendolife.com`), além de validar contra `ALLOWED_IMAGE_HOST_PATTERNS` (incluindo `gamerpower.com` / `*.gamerpower.com` para capas de jogos grátis no Discord — mitigação SSRF).

- **Assinatura**:
  ```typescript
  export function isValidImageUrl(url?: string | null): boolean
  ```
- **Retorno**: `boolean`.

---

## 2.1 Módulo `lib/seo/structured-data.ts`

Centraliza a emissão e sanitização de dados estruturados Schema.org para Google Discover e Rich Results.

### `buildNewsArticleGraph(post, siteUrl)`
Monta o objeto `@graph` contendo os nós `NewsArticle` (com `headline` limitado a 110 chars, `image`, `datePublished`/`dateModified` em `-03:00`, `inLanguage: "pt-BR"`, `articleSection`, `isAccessibleForFree: true`, `author` apontando para `/transparencia-editorial` e `publisher` com logo `600x60`) e `BreadcrumbList`.

### `serializeJsonLd(data)`
Serializa JSON-LD escapando `<` para `\u003c` a fim de prevenir quebra da tag `<script type="application/ld+json">`.

---

## 3. Clientes Supabase

### `lib/supabase/client.ts` (Client-side)
Instância segura do Supabase Client para execução no navegador.
- `isSupabaseConfigured` (`boolean`): Avalia se `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` estão preenchidas e válidas.
- `supabase`: Instância tipada do cliente `@supabase/supabase-js`.

### `lib/supabase/server.ts` (Server-side)
Fábrica de clientes para Server Components e Route Handlers.
- `createServerClient()`: Cria uma instância com `auth.persistSession: false` para evitar poluição de sessão entre requisições concorrentes.

---

## 4. Tipagem TypeScript (`types/database.ts`)

```typescript
export interface GameMetadata {
  game_name?: string;
  platforms?: string[];
  metacritic_score?: number | null;
  release_date?: string | null;
  developer?: string | null;
  publisher?: string | null;
  genre?: string | null;
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  tldr: string[];
  content: string;
  excerpt: string | null;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  category_id: string | null;
  source_id: string | null;
  source_original_url: string;
  source_original_title: string | null;
  game_metadata: GameMetadata;
  community_sentiment: string | null;
  embedding?: number[] | null;
  status: "draft" | "published" | "archived";
  views_count: number;
  published_at: string;
  created_at: string;
  updated_at: string;
  categories?: Category | null;
  sources?: Source | null;
}
```

---

## 5. Pipeline Autônomo de Ingestão (`scripts/sync-news.ts`)

Módulo autônomo executado via CLI (`npm run sync:news`) ou via GitHub Actions (`cron-sync-news.yml`).

### `runNewsSync()`
Função orquestradora principal. Executa o ciclo completo de leitura de 15 fontes RSS/Atom homologadas (ordenadas das mais recentes para as mais antigas via `getFeedItemTimestamp`), deduplicação em duas etapas (URL e similaridade semântica vetorial 768d), extração de capa ≥ 1200px para Google Discover, geração jornalística por IA com sanitização de título (`sanitizeDiscoverTitle`) e de `game_metadata`, enriquecimento por APIs abertas, auto-associação a Game Hubs e persistência relacional com disparo de revalidação ISR.

### `sanitizeDiscoverTitle(title)`
Remove prefixos editoriais como `"RUMOR:"`, `"VAZAMENTO:"`, `"LEAK:"`, `"OFICIAL:"`, `"URGENTE:"` e `"[RUMOR] -"` do início do título e garante inicial maiúscula para conformidade com o Google Discover.
- **Assinatura**:
  ```typescript
  export function sanitizeDiscoverTitle(title: string): string
  ```

### `scrapeArticle(item, feedConfig)`
Extrai o texto higienizado e a imagem de capa priorizando **Google Discover (≥ 1200px)**:
1. `fetchOgImage(url)` (capa editorial em alta resolução);
2. `media:content` (descartando larguras declaradas `< 1200px`);
3. `article.image` via `@extractus/article-extractor`;
4. `enclosure` (rejeitando áudios/vídeos);
5. `media:thumbnail` e `<img>` inline do feed como último recurso antes do fallback temático `w=1200`.
Cada candidato é validado por `isValidImageUrl()`, `isLikelyLowResOrLogoUrl()`, `isAllowedImageHost()`, `!isThirdPartyPressImageHost()` e `probeRemoteImage()` (inspeção de cabeçalho PNG/JPEG/WebP via `Range: bytes=0-65535`, priorizando `>= 1200px` e aceitando `>= 800px` em segunda passagem em canais oficiais).
- **Retorno**: Objeto `{ title, cleanText, imageUrl, canonicalUrl }`.

### `generateEmbedding(ai, text)`
Gera o vetor denso de 768 dimensões com chaveamento resiliente de modelos (`gemini-embedding-001`, `text-embedding-004`, `gemini-embedding-2`).
- **Assinatura**:
  ```typescript
  async function generateEmbedding(ai: GoogleGenAI | GeminiPool, text: string): Promise<number[] | null>
  ```

### `rewriteArticleWithGemini(ai, scraped, feedName)`
Submete o texto original raspado ao **Gemini Flash** (temperatura 0.2) sob o System Prompt jornalístico otimizado para Discover (títulos de 55–70 chars, contexto Brasil, células `"—"` em tabelas e `game_metadata` sem frases de fallback) e schema estruturado JSON com classificação de confiabilidade/rumor.

### `triggerISRRevalidation(siteUrl, secret, payload)`
Dispara chamada HTTP `POST /api/revalidate` com header `x-revalidate-secret` e corpo JSON `{ slug, categorySlug, hubSlug }` para invalidar o cache da matéria, homepage, sitemaps (`/sitemap.xml`, `/news-sitemap.xml`), feed (`/feed.xml`), categoria e hub de jogo.

---

## 5.1 Serviço de Enriquecimento de Metadados (`lib/services/game-enricher.ts`)

Serviço modular que consulta APIs estruturadas de videogames (RAWG Video Games Database e OpenCritic) para validar e enriquecer os dados técnicos de artigos e Game Hubs.

### `enrichGameMetadata(gameName, existingMetadata)`
- **Assinatura**:
  ```typescript
  export async function enrichGameMetadata(
    gameName?: string | null,
    existingMetadata?: GameMetadata
  ): Promise<GameMetadata>
  ```
- **Parâmetros**:
  * `gameName`: Nome identificado do jogo.
  * `existingMetadata`: Objeto `GameMetadata` gerado previamente pelo Gemini.
- **Comportamento**:
  * Sanitiza `game_name`, `platforms`, `release_date`, `developer`, `publisher` e `genre` com `sanitizeMetadataText` e `sanitizePlatformTags` antes de consultar as APIs externas, permitindo que a RAWG preencha campos antes ocupados por placeholders.
  * Se `RAWG_API_KEY` estiver configurada, consulta `/api/games?search=...` para capturar plataformas oficiais, data exata de lançamento, estúdio desenvolvedor e distribuidora.
  * Consulta a API do OpenCritic para resgatar a média de notas consolidada da crítica (`topCriticScore`).
  * Em caso de falha de conexão, timeout (3s) ou ausência de chave de API, retorna os metadados sanitizados sem interromper o fluxo de ingestão (degradação graciosa).


---

## 6. Módulo de Distribuição Social (`lib/services/social-publisher.ts`)

Módulo responsável pelo envio automatizado de notícias para redes sociais (Telegram, X/Twitter e Instagram Business) com formatação e regras adaptadas por canal.

### `publishToSocialNetworks(payload)`
Orquestrador central de publicação multi-canal. Carrega `SocialSettings` via `getSocialSettingsAdmin()`, gera as copies respeitando `twitter_include_url` e executa disparos em paralelo via `Promise.allSettled`, garantindo execução 100% não-bloqueante e tolerante a falhas.
- **Assinatura**:
  ```typescript
  export async function publishToSocialNetworks(
    payload: SocialArticlePayload
  ): Promise<SocialPublishResult>
  ```
- **Parâmetros**: `SocialArticlePayload` contendo `title`, `slug`, `url`, `tldr`, `content?`, `category`, `coverImageUrl?`, `isRumor?`, `reliabilityScore?`, `platforms?`.
- **Retorno**: `Promise<SocialPublishResult>` (`telegram`, `twitter`, `instagram` com `ChannelPublishResult`: `{ success, messageId?, tweetId?, postId?, error?, skipped?, autoPaused?, skipReasonCode? }`).

### `generateSocialCopy(payload, options?)` & `buildTwitterCopy(input)`
Gera as copies otimizadas para Telegram (HTML rica com botão inline, até 1.024 chars visíveis), Instagram e X/Twitter (`<= 280` caracteres).
- **Assinatura**:
  ```typescript
  export function generateSocialCopy(
    payload: SocialArticlePayload,
    options?: { twitterIncludeUrl?: boolean }
  ): SocialCopy
  ```
- **Regras do X (`buildTwitterCopy`)**:
  - Ganchos gamer com emojis (`🎮`, `🚨 [RUMOR]`), até 2 bullet points do `tldr` e 3–4 hashtags contextuais.
  - `includeUrl = true` (padrão em chamadas diretas): inclui URL canônica com cálculo `t.co` (23 chars).
  - `includeUrl = false`: omite URLs e domínios para operar na tarifa econômica sem link, usando CTA `"🔗 Leia a matéria completa no link da bio!"`.
  - Compressão progressiva em 5 níveis garantindo rigorosamente `<= 280` caracteres.

### `sendToTelegram(payload, copy, preloadedSettings?)`
Envia publicação com capa (`sendPhoto`) ou texto (`sendMessage`) via Telegram Bot API com botão inline *"Ler Matéria Completa 🎮"*.

### `sendToTwitter(payload, copy?, preloadedSettings?, options?)` & `resetTwitterRuntimeGuards()`
Envia tweet via `twitter-api-v2` (OAuth 1.0a User Context) aplicando em ordem:
1. Circuit breaker em memória (bloqueia novas tentativas no mesmo run após auto-pausa).
2. Chave mestre `is_twitter_enabled`.
3. `resolveTwitterCredentials()` (rejeita ausentes e placeholders).
4. `evaluateTwitterPriorityFilter(payload, settings)` (modo, confiabilidade mínima, rumores e categorias).
5. Teto diário (`twitter_daily_limit` no fuso BRT via `getTwitterQuotaDateKey()`).
6. Envio + atualização de contador diário (`incrementTwitterDailyCount()`) ou auto-pausa (`autoPauseTwitterChannel()`) se ocorrer erro fatal (`HTTP 402`, `401` ou `403`) com `twitter_auto_pause_enabled = true`.
- `resetTwitterRuntimeGuards()` limpa o circuit breaker e o contador em memória (chamado quando `is_twitter_enabled: true` é salvo via `/api/admin/social` e em testes).

---

## 6.1 Links Públicos & Credenciais do Telegram (`lib/constants/socials.ts` & `lib/data/social-admin.ts`)

### `DEFAULT_TELEGRAM_URL` & `DEFAULT_TELEGRAM_HANDLE`
Constantes de fallback oficial do portal (`"https://t.me/MadeByAiGames"` e `"@MadeByAiGames"`).

### `resolveTelegramPublicUrl(rawUrl?)`
Normaliza e valida uma URL pública ou `@username` do Telegram para exibição no portal. Aceita domínios `t.me`/`telegram.me` (bot, canal público ou convites `t.me/+...` / `t.me/joinchat/...`) e `@username` válido; rejeita domínios externos, endpoints utilitários (`share`, `iv`, `proxy`, `socks`, `addstickers`) e handles legados/placeholders (`aigameportal_noticias`, `aigameportalbot`, `_example`, `meucanal`, `seu_canal`, `canal_exemplo`), retornando `DEFAULT_TELEGRAM_URL`.
- **Assinatura**: `export function resolveTelegramPublicUrl(rawUrl?: string | null): string`

### `resolveTelegramPublicLink(rawUrl?)`
Deriva `{ url, handle, name, badge, isBot }` de forma coerente a partir de `resolveTelegramPublicUrl(rawUrl)`. Alterna automaticamente entre `"Telegram"` / `"Canal Oficial"` (para canais e convites) e `"Telegram Bot"` / `"Bot Oficial"` (quando o username termina com `bot`).
- **Assinatura**: `export function resolveTelegramPublicLink(rawUrl?: string | null): ResolvedTelegramPublicLink`

### `resolveTelegramCredentials()` (`lib/data/social-admin.ts`)
Resolve `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` (com fallback para `TELEGRAM_CHANNEL_ID`), rejeitando automaticamente tokens `_example`/`your-telegram` e chat/channel IDs placeholder ou legados (`@aigameportal_noticias`, `@aigameportalbot`, `_example`, `seu_canal`, `meucanal`, `placeholder`).
- **Assinatura**: `export function resolveTelegramCredentials(): ResolvedTelegramCredentials`

---

## 6.2 Controles do X, Prioridade Editorial & Endpoint `/api/admin/social`

### `lib/utils/news-priority.ts`
Módulo puro compartilhado entre o pipeline de ingestão, o publicador do X e o painel `/admin/redes`:
- **`TWITTER_CATEGORY_OPTIONS` & `VALID_TWITTER_CATEGORY_SLUGS`**: Lista canônica das 7 categorias (`playstation`, `xbox`, `nintendo`, `pc-gaming`, `hardware`, `industria`, `geral`).
- **`normalizeCategorySlug(category?)`**: Normaliza acentos e espaços para o slug canônico (ex.: `"Indústria"` -> `"industria"`).
- **`isHighImpactBreakingNews(title, content, reliabilityScore, category?)`**: Identifica breaking news de alto impacto (novos consoles, revelações mundiais, fechamentos/aquisições e anúncios oficiais 5/5 de Hardware/Indústria).
- **`getTwitterQuotaDateKey(now?)`**: Retorna `YYYY-MM-DD` no fuso `America/Sao_Paulo` (BRT) para reset diário do limite do X.
- **`evaluateTwitterPriorityFilter(payload, settings)`**: Avalia categorias permitidas, modo (`high_impact`, `official_only`, `all`), nota mínima de confiabilidade (`1..5`) e permissão de rumores.

### `lib/data/social-admin.ts` (X / Twitter)
- **`resolveTwitterCredentials()`**: Valida `TWITTER_API_KEY`, `TWITTER_API_SECRET`, `TWITTER_ACCESS_TOKEN` e `TWITTER_ACCESS_SECRET`, retornando `isConfigured`, `missingFields` e `placeholderFields` (rejeita `your-twitter*`, `_example`, `placeholder`, `sua_api_*`, etc.).
- **`autoPauseTwitterChannel(reason)`**: Persiste `is_twitter_enabled: false`, `twitter_disabled_reason` e telemetria `last_twitter_dispatch_status: "failed"` em `social_settings` usando apenas colunas base (compatível mesmo antes de novas migrations).
- **`incrementTwitterDailyCount(todayKey?)`**: Incrementa `twitter_daily_count` na data BRT em `social_settings`, zerando automaticamente quando a data muda.

### Endpoint `/api/admin/social` (`app/api/admin/social/route.ts`)
Protegido por `isServerAdminAuthenticated` / `enforceAdminApiGuard`:
- **`GET /api/admin/social`**: Retorna `{ settings, kpis }` (incluindo `twitterMissingFields`, `twitterPlaceholderFields`, `twitterDailyCountToday`, `twitterDailyLimit`, `twitterIncludeUrl`, `twitterAutoPauseEnabled`, `twitterPriorityMode`).
- **`PATCH /api/admin/social`**: Valida e atualiza chaves mestras, motivos de pausa e políticas do X (`twitter_priority_mode`, `twitter_min_reliability`, `twitter_allow_rumors`, `twitter_allowed_categories`, `twitter_daily_limit`, `twitter_auto_pause_enabled`, `twitter_include_url`). Ao salvar `is_twitter_enabled: true`, invoca `resetTwitterRuntimeGuards()`.
- **`POST /api/admin/social`**:
  - `{ "action": "test_twitter", "include_url"?: boolean }`: Valida credenciais com `resolveTwitterCredentials()` (HTTP 400 se ausentes ou placeholder), envia tweet de teste respeitando o formato com ou sem URL e aciona `autoPauseTwitterChannel()` se ocorrer `HTTP 402/401/403` com auto-pausa ativa (retornando `autoPaused: true`).
  - `{ "action": "test_telegram" }`: Dispara mensagem de validação no canal do Telegram.

---

## 7. Módulo de Afiliados e Monetização (`lib/data/affiliates.ts`)

Gerenciamento de produtos ativos, consulta com fallback mock offline e registro analítico de conversão.

### `getActiveAffiliateProducts()`
Obtém a lista de produtos afiliados ativos no banco de dados Supabase com fallback transparente para o catálogo mock.
- **Assinatura**:
  ```typescript
  export async function getActiveAffiliateProducts(): Promise<AffiliateProduct[]>
  ```
- **Retorno**: `Promise<AffiliateProduct[]>` contendo produtos habilitados ordenados por data de criação.

### `getAffiliateProductById(id)`
Busca um produto afiliado pelo seu identificador primário.
- **Assinatura**:
  ```typescript
  export async function getAffiliateProductById(id: string): Promise<AffiliateProduct | null>
  ```
- **Parâmetros**: `id` (`string`): UUID do produto ou identificador mock.
- **Retorno**: Objeto `AffiliateProduct` ou `null`.

### `recordAffiliateClick(payload, supabaseOverride?)`
Registra cliques em `affiliate_clicks` exclusivamente via `service_role` (*fail-closed* quando o Supabase está configurado sem `SUPABASE_SERVICE_ROLE_KEY`), valida UUIDs de `product_id`/`post_id`, resolve IDs mock `aff-*` pelo ASIN antes do fallback e executa retry com `post_id: null` em caso de FK `23503`.
- **Assinatura**:
  ```typescript
  export async function recordAffiliateClick(
    payload: {
      productId: string;
      postId?: string | null;
      referrer?: string | null;
      userAgent?: string | null;
    },
    supabaseOverride?: any
  ): Promise<{ success: boolean; id?: string }>
  ```

### `findBestAffiliateDeal(post, products)`
Algoritmo de pontuação e relevância que cruza título, conteúdo, plataformas (`game_metadata`) e categorias para identificar o produto gamer mais aderente à matéria. Se nenhum produto estático der match, aciona o gerador de Smart Search na Amazon Brasil.
- **Assinatura**:
  ```typescript
  export function findBestAffiliateDeal(
    post: Partial<Post>,
    products: AffiliateProduct[]
  ): AffiliateProduct | null
  ```

### `createSmartSearchProduct(query, category)`
Cria ou recupera um produto de busca genérica para a Amazon Brasil com a tag oficial, permitindo monetizar matérias sem produtos cadastrados previamente.
- **Assinatura**:
  ```typescript
  export async function createSmartSearchProduct(
    query: string,
    category: AffiliateCategory = 'Jogo'
  ): Promise<AffiliateProduct>
  ```

### `getAllAffiliateProductsAdmin()`
Consulta administrativa que retorna todos os produtos (ativos e inativos) com contagem agregada de cliques para o dashboard `/admin/afiliados`.
- **Assinatura**:
  ```typescript
  export async function getAllAffiliateProductsAdmin(): Promise<AffiliateProductWithStats[]>
  ```

### `toggleAffiliateProductActive(id, currentStatus)`
Alterna o status de ativação (`is_active: !currentStatus`) de um produto no banco de dados.
- **Assinatura**:
  ```typescript
  export async function toggleAffiliateProductActive(
    id: string,
    currentStatus: boolean
  ): Promise<boolean>
  ```

### `createAffiliateProductAdmin(productData)`
Cadastra manualmente um novo produto no catálogo de afiliados.
- **Assinatura**:
  ```typescript
  export async function createAffiliateProductAdmin(
    productData: AffiliateProductInsert
  ): Promise<AffiliateProduct | null>
  ```

### `deleteAffiliateProductAdmin(id)`
Remove um produto do catálogo e seus registros de cliques associados (on delete cascade).
- **Assinatura**:
  ```typescript
  export async function deleteAffiliateProductAdmin(id: string): Promise<boolean>
  ```

### `getAffiliateKPIs()`
Computa métricas globais para o dashboard administrativo: total de produtos, produtos ativos, cliques totais e taxa de ativação.
- **Assinatura**:
  ```typescript
  export async function getAffiliateKPIs(): Promise<AffiliateKPIs>
  ```

---

## 8. Injetor Inteligente de Links Contextuais (`lib/services/affiliate-matcher.ts`)

Analisa o texto Markdown original de uma notícia e insere hiperlinks contextuais seguros com conformidade Google E-E-A-T.

### `injectAffiliateLinks(content, products, options)`
- **Assinatura**:
  ```typescript
  export function injectAffiliateLinks(
    content: string,
    products: AffiliateProduct[],
    options?: AffiliateMatchOptions
  ): AffiliateMatchResult
  ```
- **Parâmetros**:
  - `content` (`string`): Texto Markdown da matéria.
  - `products` (`AffiliateProduct[]`): Lista de produtos cadastrados.
  - `options` (`AffiliateMatchOptions`): `{ maxLinks?: number; postId?: string | null }`. Padrão de `maxLinks` é `3`.
- **Regras Operacionais**:
  - Não injeta em títulos (`#`, `##`, `###`), blocos de código ou links pré-existentes.
  - Transforma apenas a 1ª ocorrência de cada produto.
  - Adiciona estritamente `rel="sponsored nofollow"` e `target="_blank"`.
  - Retorna `{ processedContent, matchedProducts, linksCount }`.

---

## 9. Rota de Redirecionamento & Tracking Direto (`GET /api/out/[id]`)

Endpoint dinâmico Next.js para rastreamento de links patrocinados e encaminhamento transparente de leitores.

- **Método**: `GET`
- **URL**: `/api/out/[id]?postId=...&ref=...`
- **Fluxo de Processamento**:
  1. Aplica rate limiting (30 req/min por IP) e extrai `id`, `postId`, `Referer` e `User-Agent`.
  2. Valida se o produto existe e está com `is_active: true`.
  3. Caso inválido ou URL malformada/insegura: Redireciona com HTTP 307 para `getSiteUrl()` (`/`).
  4. Caso válido:
     - Agenda gravação em `affiliate_clicks` via `scheduleAfterResponse()` (`after()` de `next/server`) utilizando `service_role`, ignorando requisições prefetch/bot para evitar cliques fantasmas e impedindo congelamento serverless após o redirect.
     - Retorna **HTTP 307 (Temporary Redirect)** para a `affiliate_url` com cabeçalhos anti-cache (`Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`).

---

## 10. Rota de Busca Inteligente Fallback (`GET /api/out/search`)

Endpoint dinâmico para monetização de matérias sem produtos físicos específicos mapeados no acervo.

- **Método**: `GET`
- **URL**: `/api/out/search?q=...&category=...&postId=...`
- **Fluxo de Processamento**:
  1. Aplica rate limiting (30 req/min por IP) e sanitiza a query de busca (`q`).
  2. Constrói a URL filtrada por departamento na Amazon Brasil (`buildSafeAmazonSearchUrl`).
  3. Agenda gravação em `affiliate_clicks` via `scheduleAfterResponse()` (`after()` de `next/server`) utilizando `service_role`, ignorando prefetches e bots.
  4. Redireciona via **HTTP 307** para a URL de busca na Amazon Brasil com a tag `aigameportal-20`.

---

## 11. Endpoints Administrativos (`/api/admin/*`)

Conjunto de rotas protegidas por autenticação segura via cookie `admin_session`.

### `POST /api/admin/auth`
- **Finalidade**: Validação de credencial mestra e emissão de cookie de sessão.
- **Corpo da Requisição**: `{ "password": "..." }`
- **Ações**:
  - Se a senha corresponder a `process.env.ADMIN_SECRET_KEY`: Define cookie `admin_session` com `HttpOnly, SameSite=Strict, Max-Age=86400` e retorna `{ "authenticated": true }`.
  - Se a senha for inválida: Retorna HTTP 401 `{ "error": "Senha incorreta" }`.
- **Logout**: Chamada `DELETE /api/admin/auth` remove o cookie da sessão.

### `GET /api/admin/affiliates`
- **Finalidade**: Retorna a lista completa de produtos e o sumário de KPIs analíticos.
- **Retorno**: `{ "products": [...], "kpis": { "totalProducts": ..., "activeProducts": ..., "totalClicks": ..., "activeRatio": ... } }`.

### `PATCH /api/admin/affiliates`
- **Finalidade**: Alterna o status liga/desliga (`is_active`) de um produto.
- **Corpo da Requisição**: `{ "id": "uuid", "is_active": boolean }`.

### `POST /api/admin/affiliates`
- **Finalidade**: Cadastra manualmente um novo produto de afiliado.
- **Corpo da Requisição**: `{ "title": "...", "category": "...", "keywords": [...], "store_name": "...", "affiliate_url": "...", "image_url": "...", "price_estimate": 199.90, "is_active": true }`.

### `DELETE /api/admin/affiliates`
- **Finalidade**: Exclui um produto do banco de dados.
- **Corpo da Requisição**: `{ "id": "uuid" }`.

---

## 12. Módulo `lib/services/discord-notifier.ts` (Fase 4)

Serviço universal de notificações e alertas gamer para Discord via Webhook API com resiliência a rate-limits (HTTP 429), embeds ricos e botões de link interativos.

### `executeDiscordWebhook(webhookUrl, payload, options?)`
Executa o envio de um payload formatado para a URL de webhook do Discord.
- **Assinatura**:
  ```typescript
  export async function executeDiscordWebhook(
    webhookUrl: string | undefined,
    payload: DiscordWebhookPayload,
    options?: { maxRetries?: number; timeoutMs?: number; allowComponents?: boolean }
  ): Promise<DiscordSendResult>
  ```
- **Parâmetros**:
  - `webhookUrl` (`string`): URL oficial do webhook (`https://discord.com/api/webhooks/...`).
  - `payload` (`DiscordWebhookPayload`): Objeto contendo `embeds`, `components`, `username` e `avatar_url`.
  - `options` (`object`, opcional): Configurações de timeout (padrão: 10s) e retries (padrão: 2).
- **Tratamento de Falhas**:
  - HTTP 429: Lê `retry_after` e aguarda com backoff automático.
  - HTTP 400 em componentes: Remove `components` e reenvia apenas embeds como fallback.
- **Retorno**: `Promise<DiscordSendResult>` com `{ success, messageId, skipped, error, rateLimited }`.

### `sendDiscordFreeGameAlert(deal, customWebhookUrl?)`
Monta o Rich Embed esmeralda (`#10B981`) para anúncio de jogos gratuitos com capa HD, plataformas, preço original riscado, data limite e botões interativos de resgate.
- **Assinatura**:
  ```typescript
  export async function sendDiscordFreeGameAlert(
    deal: FreeGameDeal,
    customWebhookUrl?: string
  ): Promise<DiscordSendResult>
  ```

### `sendDiscordNewsAlert(post, customWebhookUrl?)`
Monta o Rich Embed vermelho (`#DC2626`) para notícias urgentes nível 5/5 (anúncios de consoles, trailers mundiais, aquisições) com TL;DR em bullets e link direto de leitura.
- **Assinatura**:
  ```typescript
  export async function sendDiscordNewsAlert(
    post: DiscordNewsPayload,
    customWebhookUrl?: string
  ): Promise<DiscordSendResult>
  ```

---

## 13. Módulo `lib/data/discord-admin.ts` (Fase 4)

Camada de dados e telemetria exclusiva para o painel `/admin/discord`.

### `getDiscordSettingsAdmin()`
Carrega as configurações do Discord garantindo fallback seguro com `is_deals_enabled: false` e `is_news_enabled: false`.
- **Assinatura**: `export async function getDiscordSettingsAdmin(): Promise<DiscordSettings>`

### `updateDiscordSettingsAdmin(payload)`
Atualiza chaves mestras e parâmetros em `public.discord_settings`.
- **Assinatura**: `export async function updateDiscordSettingsAdmin(payload: Partial<DiscordSettings>): Promise<{ success: boolean; settings?: DiscordSettings; error?: string }>`

### `isValidDiscordWebhookUrl(url?)`
Valida formato oficial de webhook do Discord (`discord.com`, `discordapp.com`, `ptb.discord.com`, `canary.discord.com`, com suporte opcional a `?thread_id=...`), rejeitando placeholders e URLs mascaradas (`...`, `***`).
- **Assinatura**: `export function isValidDiscordWebhookUrl(url?: string | null): boolean`

### `resolveDiscordWebhookWithSource(dbUrl?, envUrl?)`
Resolve a URL ativa de webhook e sua origem (`"database"` | `"env"` | `"none"`) pela precedência **Opção A (Banco > Variável de Ambiente)**, validando cada candidato com `isValidDiscordWebhookUrl()` para que overrides inválidos não bloqueiem o fallback de ambiente.
- **Assinatura**: `export function resolveDiscordWebhookWithSource(dbUrl?: string | null, envUrl?: string | null): { url: string | null; source: DiscordWebhookSource }`

### `resolveDiscordWebhookUrl(dbUrl?, envUrl?)`
Atalho que retorna apenas a URL resolvida por `resolveDiscordWebhookWithSource(dbUrl, envUrl)`.
- **Assinatura**: `export function resolveDiscordWebhookUrl(dbUrl?: string | null, envUrl?: string | null): string | null`

### `extractDiscordInviteCode(url?)`
Extrai o código de convite de uma URL oficial do Discord (`discord.gg/<código>`, `www.discord.gg/<código>`, `discord.com/invite/<código>`, `discordapp.com/invite/<código>`, `ptb.discord.com/invite/<código>`, `canary.discord.com/invite/<código>`), rejeitando HTTP sem TLS, credenciais embutidas, portas customizadas, webhooks ou domínios externos.
- **Assinatura**: `export function extractDiscordInviteCode(url?: string | null): string | null`

### `isValidDiscordInviteUrl(url?)`
Valida se a string informada representa um link oficial de convite de servidor Discord (`extractDiscordInviteCode(url) !== null`).
- **Assinatura**: `export function isValidDiscordInviteUrl(url?: string | null): boolean`

### `normalizeDiscordInviteUrl(url?)`
Normaliza qualquer variante oficial de convite do Discord para o formato canônico `https://discord.gg/<código>`.
- **Assinatura**: `export function normalizeDiscordInviteUrl(url?: string | null): string | null`

### `resolveDiscordInviteUrlWithSource(dbUrl?, envUrl?)`
Resolve o link público de convite do servidor e sua origem (`"database"` | `"env"` | `"default"`) com precedência **Banco (`discord_settings.invite_url`) > Variável de Ambiente (`NEXT_PUBLIC_DISCORD_URL`) > Padrão do Código (`DEFAULT_DISCORD_INVITE_URL`)**.
- **Assinatura**: `export function resolveDiscordInviteUrlWithSource(dbUrl?: string | null, envUrl?: string | null): { url: string; source: DiscordInviteSource }`

### `resolveDiscordInviteUrl(dbUrl?, envUrl?)`
Atalho que retorna apenas a URL resolvida por `resolveDiscordInviteUrlWithSource(dbUrl, envUrl)`.
- **Assinatura**: `export function resolveDiscordInviteUrl(dbUrl?: string | null, envUrl?: string | null): string`

### `getPublicDiscordInviteUrl()`
Consulta segura server-side do link público de convite do Discord para Header, Footer, Sidebar e artigos. Lê apenas `invite_url` via `createAdminClient()` ou via RPC `SECURITY DEFINER` `public.get_discord_public_invite()` quando apenas `anonKey` está disponível, degradando silenciosamente para `.env` / `DEFAULT_DISCORD_INVITE_URL` se a coluna ainda não existir ou sem Supabase.
- **Assinatura**: `export async function getPublicDiscordInviteUrl(): Promise<string>`

### `recordDiscordDealsDispatchTelemetry(status, log, clientOverride?)`
Persiste `last_deals_dispatched_at`, `last_deals_dispatch_status` (`idle` | `success` | `failed` | `skipped`) e `last_deals_dispatch_log` em `public.discord_settings`.
- **Assinatura**: `export async function recordDiscordDealsDispatchTelemetry(status: "idle" | "success" | "failed" | "skipped", log: string, clientOverride?: SupabaseClient<any> | null): Promise<void>`

### `recordDiscordNewsDispatchTelemetry(status, log, clientOverride?)`
Persiste `last_news_dispatched_at`, `last_news_dispatch_status` (`idle` | `success` | `failed` | `skipped`) e `last_news_dispatch_log` em `public.discord_settings`.
- **Assinatura**: `export async function recordDiscordNewsDispatchTelemetry(status: "idle" | "success" | "failed" | "skipped", log: string, clientOverride?: SupabaseClient<any> | null): Promise<void>`

### `getDiscordKPIsAdmin()`
Consolida métricas de ofertas enviadas, origem e URL ativa do convite público (`inviteUrl`, `inviteUrlSource`, `hasInviteDbOverride` com precedência **Banco > .env > Padrão**), status e origem de webhooks (`dealsWebhookSource`, `newsWebhookSource`, `hasDealsDbOverride`, `hasNewsDbOverride`) com precedência **Banco > ENV** e mascaramento de segurança, além das datas/status dos últimos disparos de Deals e Breaking News.
- **Assinatura**: `export async function getDiscordKPIsAdmin(): Promise<DiscordAdminKPIs>`

### `getDiscordDealsHistoryAdmin(options?)`
Consulta paginada do histórico de promoções já notificadas no Discord a partir da tabela `free_games_history`.
- **Assinatura**: `export async function getDiscordDealsHistoryAdmin(options?: { search?: string; limit?: number; page?: number }): Promise<{ items: FreeGameHistory[]; total: number; page: number; totalPages: number }>`

---

## 14. Endpoint Administrativo do Discord (`/api/admin/discord`)

Rotas protegidas por autenticação via cookie `admin_session` ou header `x-admin-key`.

- **`GET /api/admin/discord`**: Retorna `{ settings, kpis, history }` com suporte a paginação e busca textual.
- **`PATCH /api/admin/discord`**: Atualiza switches de habilitação (`is_deals_enabled`, `is_news_enabled`), justificativas de pausa, o link público de convite do servidor (`invite_url` — validado via `isValidDiscordInviteUrl()`, normalizado para `https://discord.gg/<código>`, aceitando `null` ou string vazia para remover o override e executando `revalidatePath("/", "layout")` para atualizar imediatamente o portal) e overrides de webhook (`deals_webhook_url`, `news_webhook_url` — aceita `null` ou string vazia para remover o override e voltar ao `.env`) validados via `isValidDiscordWebhookUrl()`.
- **`POST /api/admin/discord`**: Executa validação ao vivo do link de convite ou dispara alertas de teste controlados resolvendo o webhook na ordem **corpo da requisição > `discord_settings` (banco) > `.env`**:
  - `{ "action": "verify_invite", "invite_url"?: string }`: Rate limit dedicado (10 req/min). Consulta `GET https://discord.com/api/v10/invites/<código>?with_counts=true&with_expiration=true` retornando validade, se o convite é permanente (`expires_at === null`) ou temporário, servidor (`guildName`) e canal (`channelName`).
  - `{ "action": "test_deal" }`: Homologa o canal de jogos grátis com um Rich Embed de demonstração e atualiza a telemetria `last_deals_*` em `discord_settings`.
  - `{ "action": "test_news" }`: Homologa o canal de breaking news com um Rich Embed urgente de demonstração e atualiza a telemetria `last_news_*` em `discord_settings`.

---

## 15. Endpoint de Contagem de Visualizações (`POST /api/posts/[slug]/view`)

Route Handler dinâmico ([app/api/posts/[slug]/view/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/posts/[slug]/view/route.ts)) com `dynamic = "force-dynamic"` e cabeçalhos `Cache-Control: no-store` projetado para incrementar `views_count` no cliente sem quebrar o cache ISR/CDN das páginas de notícias.

- **Validação**: Slug verificado com regex `/^[a-z0-9-]+$/i` (máx. 200 caracteres; retorna `400` se inválido).
- **Filtro de Crawlers**: Ignora bots/crawlers conhecidos via `User-Agent` (`bot`, `crawler`, `spider`, `lighthouse`, `curl`, `wget`, etc.), retornando `{ counted: false }`.
- **Rate Limit**: `1` requisição a cada `300` segundos por IP + slug (`prefix: post_view:${cleanSlug}`).
- **Persistência**: Invoca a RPC atômica `increment_post_views(post_slug)` via `createAdminClient()` (com fallback para `SELECT` + `UPDATE` caso a migration da RPC não tenha sido aplicada).

---

## 16. Parser Estrutural Markdown (`lib/utils/markdown-blocks.ts` & `lib/utils/content-parser.tsx`)

Camada pura (zero dependências externas) compartilhada entre `MarkdownContent` e `ParsedArticleContent`.

### `parseMarkdownBlocks(content)`
Analisa Markdown GFM linha a linha e retorna `MarkdownBlock[]` (`heading`, `code` fenced ```` ``` ````/`~~~`, `hr`, `table`, `blockquote`, `ul`, `ol`, `paragraph`), preservando `raw` para fatiamento fiel em `splitContentForMidArticleAd()`.
- **Assinatura**: `export function parseMarkdownBlocks(content: string): MarkdownBlock[]`

### `splitTableCells(rowLine)` & `isTableSeparatorLine(line)`
- `splitTableCells(rowLine: string): string[]`: Divide linhas de tabela GFM preservando pipes escapados (`\|`), código inline (`` `...` ``) e tags HTML `<a ...>...</a>`.
- `isTableSeparatorLine(line: string): boolean`: Valida linhas separadoras (`:?-+:?`, com 1 ou mais hífens) e alimenta `parseTableAlignments()`.

### `splitContentForMidArticleAd(content, paragraphThreshold)`
Consome `parseMarkdownBlocks(content)` para contar exclusivamente blocos `paragraph`, evitando fatiar blocos de código com linhas em branco internas ou contabilizar tabelas/listas antes da inserção do `<AdBanner format="in-article-mid" />`.

---

## 17. Pipeline Híbrido de Capas Editoriais (`cover-resolver.ts`, `ai-cover-generator.ts`, `r2-storage.ts` & `/api/admin/posts`)

### `lib/services/cover-resolver.ts`
- `buildGameArtworkSearchQueries(gameName: string): string[]`: Gera variantes normalizadas de busca expandindo siglas gamer (`KOTOR`, `GTA`, `FF`, `RE`, `MGS`, `TLOU`, `GOW`, `AC`, `COD`, `RDR`, `BG3`) e removendo sufixos editoriais (`Remake`, `Remastered`, `DLC`, `Patch`, `Update`, `Sequel`, `Definitive Edition`, etc.).
- `isArtworkNameMatch(query: string, candidateName: string): boolean`: Matcher dedicado para capas oficiais RAWG/Steam; preserva proteção contra ordinais errados (`Halo 5` ≠ `Halo 3`) e queries de 1 palavra (`Halo` ≠ `Halo: Reach`), aceitando subtítulos oficiais e equivalência romano/arábico.
- `fetchGameArtworkWithSource(gameName, options?)`: Busca artwork oficial verificada (`probeRemoteImage`) na RAWG (`page_size=6`) e Steam Store (`slice(0, 6)`), retornando `{ url, source: "rawg" | "steam" } | null`.
- `getFallbackCoverForCategory(categorySlug?, seedText?, recentUrls?)`: Seleciona deterministicamente uma das 48 capas gamer curadas (`FALLBACK_COVERS_BY_CATEGORY`, 6–7 por categoria, zero fotos de escritório) evitando URLs presentes em `recentUrls`.
- `isUnsplashFallbackUrl(url?)` / `isAiGeneratedCoverUrl(url?)`: Identificam fallbacks do Unsplash e capas IA hospedadas no R2 próprio (`/covers/`).
- `resolveEditorialCover(params)`: Orquestrador único das 5 camadas (`press_kit` → `rawg`/`steam` → `hub` → `ai_generated` → `fallback`).

### `lib/services/ai-cover-generator.ts`
- `getMaxAiCoversPerDay(env?)` / `countAiCoversGeneratedToday(supabase?)`: Controlam o teto diário BRT (`MAX_AI_COVERS_PER_DAY`, padrão `10`, `0` = ilimitado).
- `buildEditorialCoverPrompt(input)`: Constrói prompt editorial em inglês de arte conceitual cinemática/3D escura sem texto, logotipos, marcas d'água, escritórios corporativos ou rostos humanos reais.
- `normalizeGeneratedCoverBuffer(rawBuffer)`: Achata canal alfa sobre `#0a0a0f`, garante `>= 1200px` (`1376×768`) e converte para JPEG sRGB progressivo (`sharp`, `mozjpeg`).
- `generateAndUploadEditorialCover(params)`: Executa geração via `gemini-nano-banana-2.1` (fallback `gemini-3.1-flash-lite-image`) usando pool isolado Paid Tier (`GeminiPool.fromImageKeysOrEnv`), envia para o R2 e registra telemetria em `ai_system_logs` (`service: "ai_cover"`).

### `lib/services/r2-storage.ts` (Helpers de Capas)
- `resolveR2CoversConfig(env?)`: Resolve bucket e URL pública de capas (`R2_COVERS_BUCKET_NAME` / `R2_COVERS_PUBLIC_BASE_URL` com fallback para `R2_BUCKET_NAME` / `R2_PUBLIC_BASE_URL`).
- `buildCoverObjectKey(slug, extension?, uniqueSuffix?, date?)`: Gera chave imutável `covers/YYYY/MM/<slug>-<6hex>.jpg`.
- `uploadCoverImageToR2(params)`: Envia capa otimizada com `Cache-Control: public, max-age=31536000, immutable`.
- `resolveConfiguredR2CoverOrigins(env?)`: Lista origins HTTPS configuradas para a diretiva `img-src` da CSP.

### Endpoint Administrativo de Matérias (`/api/admin/posts`)
- **`PATCH /api/admin/posts`**: Além de `title`, `excerpt`, `tldr`, `content` e `status`, aceita `cover_image_url` (validado via `isValidImageUrl` + `!isThirdPartyPressImageHost`, gravando `cover_source = 'manual'`) e `cover_image_alt`, revalidando cache ISR automaticamente.
- **`POST /api/admin/posts`**: Protegido por `enforceAdminApiGuard` + rate limit dedicado (`10 req/min`, prefixo `admin_posts_cover_resolve`). Aceita `{ action: "resolve_cover", id, mode: "official" | "ai" }` para buscar artwork oficial gratuita ou gerar/subir nova capa via Nano Banana 2.1 no R2 com revalidação ISR imediata.

---

## 18. Google AdSense, Consent Mode v2, Dados Estruturados Institucionais & Gate de Profundidade

### `lib/config/adsense.ts`
- `DEFAULT_ADSENSE_CLIENT_ID` (`"ca-pub-5055819087281911"`), `DEFAULT_ADSENSE_PUBLISHER_ID` (`"pub-5055819087281911"`), `ADSENSE_CERTIFICATION_AUTHORITY_ID` (`"f08c47fec0942fa0"`), `ADSENSE_ADS_TXT_LINE` e `ADSENSE_SCRIPT_BASE_URL`.
- `normalizeAdsenseClientId(raw?: string | null): string | null`: Normaliza e valida estritamente IDs no formato `ca-pub-<16 dígitos>`, rejeitando placeholders (`ca-pub-XXXXXXXXXXXXXXXX`, `1234567890123456`, `0000000000000000`, dígitos repetidos) e Customer IDs de 10 dígitos (`3781269196`).
- `resolveAdsenseClientId(raw?: string | null): string`: Resolve o client ID a partir do override ou `NEXT_PUBLIC_ADSENSE_CLIENT_ID` com fallback canônico para `DEFAULT_ADSENSE_CLIENT_ID`.
- `getAdsenseScriptSrc(raw?: string | null): string`: Retorna a URL completa de `adsbygoogle.js?client=...` consumida em `app/(editorial)/layout.tsx`.

### `lib/config/consent.ts`
- `CONSENT_STORAGE_KEY` (`"madebyai_cookie_consent_v1"`).
- `buildConsentBootstrapScript(): string`: Gera o micro-script síncrono inline injetado no `<head>` de `app/layout.tsx` para inicializar `window.dataLayer`/`gtag("consent", "default", ...)` (Google Consent Mode v2) e `window.adsbygoogle.requestNonPersonalizedAds` antes de o AdSense executar.
- `applyConsentModeUpdate(adsAndAnalytics: boolean): void`: Emite `gtag("consent", "update", ...)` e sincroniza `requestNonPersonalizedAds` no cliente.

### `lib/seo/structured-data.ts` (Páginas Institucionais)
- `buildInstitutionalPageGraph({ type, title, description, path, siteUrl })`: Gera grafo JSON-LD `@graph` contendo `AboutPage` ou `ContactPage`, `Organization` (com `founder` e `contactPoint` usando `EDITORIAL_CONTACT_EMAIL`) e `BreadcrumbList`, utilizado em `/sobre` e `/contato`.

### `lib/utils/markdown-sanitizer.ts` (Gate de Profundidade Editorial)
- `DEFAULT_MIN_EDITORIAL_WORDS` (`400`).
- `countEditorialWords(content?: string | null): number`: Remove code fences, URLs brutas, linhas separadoras de tabela e pontuação Markdown, contabilizando apenas palavras editoriais reais (com suporte a acentuação pt-BR).
- `evaluateArticleDepth(content?: string | null, minWords?: number): ArticleDepthEvaluation`: Retorna `{ wordCount, minWords, meetsDepth }`.
- `resolvePostPublishStatus(configuredMode: "draft" | "published", meetsDepth: boolean): PostPublishResolution`: Retorna `{ status, heldForDepth }`, retendo automaticamente em `"draft"` matérias abaixo do limiar de palavras mesmo quando `PUBLISH_MODE="published"`.





