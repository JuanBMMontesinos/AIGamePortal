# Variáveis de Ambiente — AIGamePortal

Este documento detalha todas as variáveis de ambiente necessárias para o funcionamento do **AIGamePortal**, seus escopos de segurança, valores de exemplo e recomendações operacionais para o portal Next.js e o pipeline de ingestão autônomo (TypeScript + GitHub Actions).

---

## 1. Dicionário de Variáveis

| Variável | Escopo | Obrigatória em Produção? | Descrição | Exemplo |
| :--- | :---: | :---: | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público (Browser & Server) | Sim | URL raiz da API REST/GraphQL do seu projeto no Supabase. | `https://sfqleufmlacmuilanpni.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`| Público (Browser & Server) | Sim | Chave de API pública com permissões restritas controladas por Row Level Security (RLS). | `eyJhbGciOiJIUzI1NiIsIn...` |
| `SUPABASE_URL` | Privado (GitHub Actions / Script) | Sim | URL do Supabase para execução do script `sync:news`. | `https://sfqleufmlacmuilanpni.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Privado** (Vercel / Servidor & GitHub Actions) | Sim | Chave de serviço com permissão administrativa para rotas server-side (`/admin/*`, `/api/newsletter/*`, `/api/out/*`, `/api/posts/*/view`) e crons (ignora RLS; aceita `SUPABASE_SECRET_KEY` como fallback secundário). | `eyJhbGciOiJIUzI1NiIsIn...` |
| `GEMINI_API_KEYS` | **Privado** (GitHub Actions / Vercel / Script) | Sim (Recomendado) | Lista de chaves de API do Google AI Studio separadas por vírgula para balanceamento Priority-Tiered Round-Robin e failover automático de cota (HTTP 429). | `AIzaSyA...,AIzaSyB...,AIzaSyC...` |
| `GEMINI_API_KEY` | **Privado** (GitHub Actions / Script) | Sim (Fallback) | Chave de API única legada do Google AI Studio para geração de embeddings e redação. | `AIzaSyD...` |
| `GEMINI_KEYS_ENCRYPTION_SECRET` | **Privado** (Vercel & GitHub Actions) | Opcional | Segredo simétrico (AES-256-GCM) para criptografar em repouso as chaves cadastradas na tabela `gemini_api_keys` mantendo compatibilidade com registros em texto plano. | `openssl rand -hex 32` |
| `GEMINI_IMAGE_API_KEY` | **Privado** (Vercel & GitHub Actions) | Opcional (Capas IA) | Chave Paid Tier dedicada para geração de capas editoriais com Nano Banana 2.1 (`gemini-nano-banana-2.1` / `gemini-3.1-flash-lite-image`), 100% isolada das chaves Free Tier de texto. | `AIzaSyPaid...` |
| `GEMINI_IMAGE_API_KEYS` | **Privado** (Vercel & GitHub Actions) | Opcional (Capas IA) | Lista opcional de múltiplas chaves Paid Tier separadas por vírgula para balanceamento/failover exclusivo na geração de capas IA. | `AIzaSyPaid1...,AIzaSyPaid2...` |
| `MAX_AI_COVERS_PER_DAY` | **Privado / Var** (Cron / Backfill) | Opcional | Teto diário (fuso BRT) de capas geradas via Nano Banana 2.1 entre todas as rodadas do cron (`10` padrão; `0` = ilimitado). | `10` |
| `REVALIDATE_SECRET` | **Privado** (Servidor & GitHub Actions) | Sim | Token secreto utilizado pelo pipeline e Supabase Webhooks para autenticar requisições de revalidação ao `/api/revalidate` (aceita também `REVALIDATION_SECRET`). | `aigameportal_super_secret_token_2026` |
| `NEXT_PUBLIC_SITE_URL` | Público (Browser & Server) | Sim | Domínio canônico do site (`getSiteUrl()`), utilizado para SEO, sitemaps, `/feed.xml`, OpenGraph e chamadas ISR. | `https://madebyaigames.work` |
| `RAWG_API_KEY` | **Privado** (Pipeline / Script) | Opcional | Chave da RAWG Video Games Database API para enriquecimento de metadados de jogos (`game-enricher.ts`). | `your-rawg-api-key-here` |
| `TELEGRAM_BOT_TOKEN` | **Privado** (Pipeline / Script) | Opcional (Fase 2) | Token de autenticação HTTP da Telegram Bot API gerado pelo @BotFather (placeholders `_example` são rejeitados). | `123456789:ABCdefGhIJKlm...` |
| `TELEGRAM_CHAT_ID` | **Privado** (Pipeline / Script) | Opcional (Fase 2) | Identificador numérico ou username do canal/grupo do Telegram de destino (prioridade sobre `TELEGRAM_CHANNEL_ID`; placeholders `_example` e legados são rejeitados). | `@seu_canal_telegram_example` ou `-1001234567890` |
| `TELEGRAM_CHANNEL_ID` | **Privado / Var** (Pipeline / Script) | Opcional (Fase 2) | Fallback compatível para o identificador do canal/grupo do Telegram quando `TELEGRAM_CHAT_ID` não estiver definido (placeholders `_example` e legados são rejeitados). | `@seu_canal_telegram_example` ou `-1001234567890` |
| `TWITTER_API_KEY` | **Privado** (Pipeline / Script / Vercel) | Opcional (Fase 2) | Consumer API Key gerada no Developer Portal do X (placeholders como `your-twitter*`, `_example`, `sua_api_*` são rejeitados por `resolveTwitterCredentials()`). | `eXamPleApiKey123...` |
| `TWITTER_API_SECRET` | **Privado** (Pipeline / Script / Vercel) | Opcional (Fase 2) | Consumer API Secret Key correspondente no Developer Portal do X (placeholders rejeitados por `resolveTwitterCredentials()`). | `eXamPleApiSecret456...` |
| `TWITTER_ACCESS_TOKEN` | **Privado** (Pipeline / Script / Vercel) | Opcional (Fase 2) | User Access Token gerado/regenerado com permissões **Read and Write** na API v2 (placeholders rejeitados). | `12345678-eXamPleToken...` |
| `TWITTER_ACCESS_SECRET`| **Privado** (Pipeline / Script / Vercel) | Opcional (Fase 2) | User Access Token Secret associado para assinatura OAuth 1.0a (placeholders rejeitados). | `eXamPleAccessSecret789...` |
| `INSTAGRAM_ACCESS_TOKEN` | **Privado** (Pipeline / Script) | Opcional (Fase 2) | Token de acesso da Meta Graph API v19.0 para publicação no perfil Instagram Business (respeita chave-mestra `is_instagram_enabled` em `/admin/redes`). | `IGQVJ...` |
| `INSTAGRAM_BUSINESS_ACCOUNT_ID` | **Privado** (Pipeline / Script) | Opcional (Fase 2) | ID numérico da conta Instagram Business vinculada à Página do Facebook na Meta Graph API. | `178414...` |
| `REQUIRE_EMBEDDING_DEDUP` | **Privado** (Pipeline / Cron) | Opcional | Se `"true"`, aborta a publicação quando `generateEmbedding()` falhar (com log `is_retryable: true`); se `"false"`/omitida, usa fallback léxico de título nas últimas 48h. | `false` |
| `NEXT_PUBLIC_AMAZON_AFFILIATE_TAG` | Público (Browser & Server) | Sim (Fase 3) | Tag oficial de parceiro associado da Amazon Brasil aplicada nos links curados `/dp/<ASIN>`. | `aigameportal-20` |
| `AMAZON_PAAPI_ACCESS_KEY` | **Privado** (Pipeline / Script) | Opcional (Fase 3) | Access Key da Amazon PA-API 5.0 para verificação diária automática de estoque e preço via `sync:affiliates`. | `AKIA...` |
| `AMAZON_PAAPI_SECRET_KEY` | **Privado** (Pipeline / Script) | Opcional (Fase 3) | Secret Key da Amazon PA-API 5.0 usada na assinatura AWS SigV4 das requisições `GetItems`. | `wJalrXUtnFEMI...` |
| `ADMIN_SECRET_KEY` | **Privado** (Servidor / Admin) | Sim (Fase 3) | Senha/chave mestra exigida para login no painel `/admin/afiliados` e endpoints administrativos. | `aigameportal_admin_2026` |
| `NEXT_PUBLIC_ADSENSE_CLIENT_ID` | Público (Browser & Server) | Opcional (Fase 3) | ID da conta do Google AdSense (`ca-pub-<16 dígitos>`). Validado em `lib/config/adsense.ts` com fallback canônico para `ca-pub-5055819087281911`. | `ca-pub-5055819087281911` |
| `MIN_ARTICLE_WORD_COUNT` | **Privado / Var** (Pipeline / Cron) | Opcional | Gate mínimo de profundidade editorial em `scripts/sync-news.ts` (padrão `400`; `0` desativa). Matérias curtas recebem 1 retry de expansão e, se permanecerem abaixo do limiar, são salvas em `draft`. | `400` |
| `NEXT_PUBLIC_ADSENSE_SLOT_TOP` | Público (Browser & Server) | Opcional (Fase 3) | ID do slot de anúncio AdSense para o banner superior horizontal (`in-article-top`). | `1234567890` |
| `NEXT_PUBLIC_ADSENSE_SLOT_MID` | Público (Browser & Server) | Opcional (Fase 3) | ID do slot de anúncio AdSense para o bloco no meio do texto (`in-article-mid`). | `1234567891` |
| `NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR` | Público (Browser & Server) | Opcional (Fase 3) | ID do slot de anúncio AdSense para o banner lateral sticky (`sidebar-sticky`). | `1234567892` |
| `NEXT_PUBLIC_TELEGRAM_URL` | Público (Browser & Server) | Opcional | Link público do Bot/Canal do Telegram oficial (placeholders e handles legados como `aigameportal_noticias` são rejeitados automaticamente com fallback para `https://t.me/MadeByAiGames`). | `https://t.me/MadeByAiGames` |
| `NEXT_PUBLIC_DISCORD_URL` | Público (Browser & Server) | Opcional | Fallback de convite para o servidor Discord do portal quando `discord_settings.invite_url` (editável em `/admin/discord`) não estiver definido no banco. | `https://discord.gg/9DuYpkecY9` |
| `NEXT_PUBLIC_X_URL` | Público (Browser & Server) | Opcional | Link do perfil oficial no X (Twitter). | `https://x.com/MadeByAiGames` |
| `NEXT_PUBLIC_YOUTUBE_URL` | Público (Browser & Server) | Opcional | Link do canal oficial do YouTube. | `https://www.youtube.com/@madebyaigames` |
| `NEXT_PUBLIC_INSTAGRAM_URL` | Público (Browser & Server) | Opcional | Link do perfil oficial no Instagram. | `https://www.instagram.com/madebyaigames/` |
| `NEXT_PUBLIC_FACEBOOK_URL` | Público (Browser & Server) | Opcional | Link da Página oficial no Facebook. | `https://www.facebook.com/madebyaigames/` |
| `NEXT_PUBLIC_SPOTIFY_PODCAST_URL` | Público (Browser & Server) | Opcional | Link público do programa no Spotify (`open.spotify.com/show/...`); se vazio ou inválido, faz fallback seguro para `/podcast`. | `https://open.spotify.com/show/xxxx` |
| `PODCAST_OWNER_EMAIL` | **Privado** (Servidor / Cron) | Opcional | E-mail de verificação do proprietário emitido na tag `<itunes:owner>` em `/podcast.xml`. | `madebyaigames@gmail.com` |
| `R2_ACCOUNT_ID` | **Privado** (Vercel & GitHub Actions) | Sim (Podcast) | Account ID hexadecimal da conta Cloudflare proprietária do bucket R2. | `b9d4ed8b...` |
| `R2_ACCESS_KEY_ID` | **Privado** (Vercel & GitHub Actions) | Sim (Podcast) | Access Key ID do API Token S3-compatible restrito ao bucket de podcast no Cloudflare R2. | `abc123...` |
| `R2_SECRET_ACCESS_KEY` | **Privado** (Vercel & GitHub Actions) | Sim (Podcast) | Secret Access Key do API Token R2 (nunca usar `NEXT_PUBLIC_`). | `xyz789...` |
| `R2_BUCKET_NAME` | **Privado / Var** (Vercel & GitHub Actions) | Sim (Podcast) | Nome do bucket Cloudflare R2 onde os arquivos MP3 são hospedados. | `madebyaigames-podcast` |
| `R2_PUBLIC_BASE_URL` | **Privado / Var** (Vercel & GitHub Actions) | Sim (Podcast / Capas IA) | URL pública HTTPS do bucket R2 (domínio customizado ou `r2.dev`, sem barra final) com suporte a `Accept-Ranges: bytes`; libera `media-src` e `img-src` na CSP e serve como fallback para capas IA sob `covers/YYYY/MM/`. | `https://podcast.madebyaigames.work` |
| `R2_COVERS_BUCKET_NAME` | **Privado / Var** (Vercel & GitHub Actions) | Opcional (Capas IA) | Nome de bucket R2 dedicado para capas editoriais geradas por IA. Se omitido, reutiliza `R2_BUCKET_NAME` sob o prefixo `covers/YYYY/MM/`. | `madebyaigames-media` |
| `R2_COVERS_PUBLIC_BASE_URL` | **Privado / Var** (Vercel & GitHub Actions) | Opcional (Capas IA) | Domínio público HTTPS dedicado para capas editoriais no R2 (ex.: `https://media.madebyaigames.work`). Se omitido, reutiliza `R2_PUBLIC_BASE_URL`. | `https://media.madebyaigames.work` |
| `NEXT_PUBLIC_R2_COVERS_BASE_URL` | Público (Browser & Server) | Opcional (Capas IA) | Exposição explícita opcional no client caso o domínio público R2 de capas esteja fora de `*.madebyaigames.work`; se omitida, `next.config.ts` (`resolvePublicR2CoversOrigin`) já injeta automaticamente no build a origin HTTPS validada de `R2_COVERS_PUBLIC_BASE_URL` / `R2_PUBLIC_BASE_URL`. | `https://media.madebyaigames.work` |
| `PODCAST_INTRO_PATH` / `PODCAST_OUTRO_PATH` | **Privado** (Cron / Local) | Opcional | Caminhos locais opcionais de vinheta de abertura e encerramento (MP3/WAV) mixados pelo `ffmpeg`. | `public/audio/intro.mp3` |
| `PODCAST_PUBLISH_MODE` | **Privado / Var** (Cron) | Opcional | Modo padrão de publicação do boletim diário (`published` ou `draft`). | `published` |
| `RESEND_API_KEY` | **Privado** (Servidor / Cron) | Opcional (Fase 3) | Chave da API Resend para disparo da newsletter semanal e testes no `/admin/newsletter`. | `re_your_resend_api_key_here` |
| `RESEND_FROM_EMAIL` | **Privado** (Servidor / Cron) | Opcional (Fase 3) | Endereço remetente autenticado para e-mails da newsletter. | `Made By AI Games <newsletter@madebyaigames.work>` |
| `NEWSLETTER_UNSUBSCRIBE_SECRET` | **Privado** (Servidor / Cron) | **Sim** (Fase 3) | Segredo HMAC-SHA256 para tokens de descadastro e confirmação Double Opt-In (deve ser idêntico na Vercel e no GitHub Environment `Production`). | `generate_a_strong_random_secret_here` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Público / **Privado** (Servidor) | Opcional (Futuro) | Chaves reservadas em `.env.example` / `.env.local` para futura ativação opcional de desafio anti-bot Cloudflare Turnstile na newsletter. | `0x4AAA...` |
| `UPSTASH_REDIS_REST_URL` | **Privado** (Servidor / Vercel) | Opcional | URL REST HTTP do banco Upstash Redis para **Rate Limiting distribuído, Cache L2 das Métricas B2B e De-duplicação distribuída do Logger** (`lib/utils/upstash-rest.ts`). Aceita automaticamente fallback para `UPSTASH_REDIS_REST_KV_REST_API_URL` e `KV_REST_API_URL` (Vercel Storage). URLs `rediss://` são ignoradas. | `https://example-redis.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | **Privado** (Servidor / Vercel) | Opcional | Token Bearer REST (leitura/escrita) do Upstash Redis. Aceita automaticamente fallback para `UPSTASH_REDIS_REST_KV_REST_API_TOKEN` e `KV_REST_API_TOKEN` (Vercel Storage). `READ_ONLY_TOKEN` não é utilizado. | `AXxx...` |
| `DISCORD_WEBHOOK_FREE_GAMES` | **Privado** (Pipeline / Servidor) | Opcional (Fase 4) | URL do Webhook do Discord para alertas de jogos grátis (fallback quando `discord_settings.deals_webhook_url` não estiver definido). | `https://discord.com/api/webhooks/123.../abc...` |
| `DISCORD_WEBHOOK_NEWS` | **Privado** (Pipeline / Servidor) | Opcional (Fase 4) | URL do Webhook do Discord para Breaking News nível 5/5 (fallback quando `discord_settings.news_webhook_url` não estiver definido). | `https://discord.com/api/webhooks/123.../xyz...` |
| `B2B_NEWSLETTER_OPEN_RATE` / `B2B_NEWSLETTER_CLICK_RATE` | **Privado** (Servidor / Admin) | Opcional (Fase 4) | Taxas externas (%) auditadas na Resend exibidas em `/admin/metricas` (retornam `null` / "Não integrado" se vazias). | `41.5` / `11.2` |
| `B2B_DISCORD_MEMBERS` / `B2B_TWITTER_FOLLOWERS` / `B2B_AVG_TIME_ON_PAGE_SECONDS` | **Privado** (Servidor / Admin) | Opcional (Fase 4) | Contagens externas auditadas de comunidade e Analytics (segundos por sessão) para o Pitch Deck B2B (retornam `null` se vazias). | `420` / `910` / `165` |

---

## 2. Detalhamento Técnico das Variáveis

### 2.1 `NEXT_PUBLIC_SUPABASE_URL` & `SUPABASE_URL`
- **Utilizada em**: [lib/supabase/client.ts](file:///d:/IAProjects/AIGamePortal/lib/supabase/client.ts), [lib/supabase/server.ts](file:///d:/IAProjects/AIGamePortal/lib/supabase/server.ts) e [scripts/sync-news.ts](file:///d:/IAProjects/AIGamePortal/scripts/sync-news.ts).
- **Validação no Código**: Se estiver vazia ou mantiver o valor de placeholder `https://your-project.supabase.co`, o frontend ativa automaticamente o modo de contingência, servindo dados mockados de alta fidelidade sem quebrar a aplicação.

---

### 2.2 `NEXT_PUBLIC_SUPABASE_ANON_KEY` & `SUPABASE_SERVICE_ROLE_KEY`
- **Regra Crítica de Segurança**:
  - No frontend, deve ser utilizada **estritamente a chave `anon`** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`). **Nunca** coloque o JWT `service_role` dentro de `NEXT_PUBLIC_SUPABASE_ANON_KEY` (mesmo que o painel da Vercel exiba o alerta padrão para qualquer variável `NEXT_PUBLIC_*_KEY` — após conferir que contém a chave `anon`, basta clicar em *Mark as Safe*).
  - A chave `service_role` (`SUPABASE_SERVICE_ROLE_KEY`, com fallback opcional `SUPABASE_SECRET_KEY`) **NUNCA** deve ser exposta com o prefixo `NEXT_PUBLIC_`, pois ela ignora completamente as políticas de RLS e concederia privilégios administrativos a qualquer usuário do navegador.
  - A chave `service_role` deve estar configurada simultaneamente nas **Environment Variables da Vercel (escopo Production e Preview)** — para o funcionamento dos painéis `/admin/*`, APIs de newsletter, tracking de afiliados e views —, nos **Secrets do GitHub Actions** e no `.env.local`.

---

### 2.3 `GEMINI_API_KEYS` & `GEMINI_API_KEY` (Gemini Key Pool)
- **Utilizadas em**: [lib/services/gemini-pool.ts](file:///d:/IAProjects/AIGamePortal/lib/services/gemini-pool.ts), [scripts/sync-news.ts](file:///d:/IAProjects/AIGamePortal/scripts/sync-news.ts) e [lib/services/hub-matcher.ts](file:///d:/IAProjects/AIGamePortal/lib/services/hub-matcher.ts).
- **Provedor**: Google AI Studio / Gemini API.
- **Funcionamento do Pool**:
  - `GEMINI_API_KEYS`: Permite informar múltiplas chaves de contas do Google diferentes delimitadas por vírgula (`key1,key2,key3`).
  - `GEMINI_API_KEY`: Mantido para retrocompatibilidade como fallback caso apenas uma chave esteja definida.
  - **Distribuição Round-Robin**: Alterna uniformemente as chamadas entre as chaves saudáveis do pool, minimizando o risco de estourar o limite de 15 RPM.
  - **Failover Instantâneo em 429**: Caso uma chave retorne erro de cota (`GEMINI_QUOTA_EXCEEDED` / `RESOURCE_EXHAUSTED`), o pool isola a chave em cooldown (65 segundos para picos de RPM ou até 00:00 UTC para cota diária RPD) e repete a chamada automaticamente na próxima chave sadia disponível sem descartar o artigo.
  - **Segurança de Mascaramento**: Todas as chaves são mascaradas (ex: `AIzaSyDa...7x9k`) antes de serem exibidas no terminal ou nos logs de auditoria.
  - **Funções**:
  - Deduplicação Semântica: Geração de vetores de 768 dimensões com o modelo `gemini-embedding-001` / `text-embedding-004` / `gemini-embedding-2`.
  - Redação e SEO: Inferência com `gemini-3.8-flash`, `gemini-3.6-flash` e `gemini-flash-latest` sob temperatura 0.2 (`maxOutputTokens: 8192`) e retorno JSON estruturado.
  - Game Hubs: Classificação e sugestão de centrais temáticas permanentes de jogos.

### 2.3.1 `GEMINI_IMAGE_API_KEY`, `GEMINI_IMAGE_API_KEYS` & `MAX_AI_COVERS_PER_DAY` (Nano Banana Paid Tier)
- **Utilizadas em**: [lib/services/gemini-pool.ts](../lib/services/gemini-pool.ts) (`fromImageKeysOrEnv`), [lib/services/ai-cover-generator.ts](../lib/services/ai-cover-generator.ts), [scripts/sync-news.ts](../scripts/sync-news.ts), [scripts/backfill-editorial-covers.ts](../scripts/backfill-editorial-covers.ts) e `/api/admin/posts`.
- **Isolamento Estrito**: Modelos Nano Banana (`gemini-nano-banana-2.1`, `gemini-3.1-flash-lite-image`) exigem **Paid Tier** (`Free Tier: Not available`). Para proteger o pool gratuito de texto/embeddings/TTS, o gerador de imagens **nunca** lê `GEMINI_API_KEY(S)` — apenas `GEMINI_IMAGE_API_KEY(S)` e/ou chaves cadastradas no `/admin/chaves-ia` marcadas explicitamente com `supports_image_generation = true`.
- **Degradação Graciosa & Cota Diária**: Sem chave Paid Tier ou R2 configurado, ou após atingir `MAX_AI_COVERS_PER_DAY` (padrão `10`/dia em BRT, ~US\$ 0,034/imagem 1K `1376×768`), o pipeline cai automaticamente no banco curado de 48 capas gamer anti-repetição sem falhar.

---

### 2.4 `REVALIDATE_SECRET` (ou `REVALIDATION_SECRET`)
- **Utilizada em**: [app/api/revalidate/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/revalidate/route.ts) e [scripts/sync-news.ts](file:///h:/IAProjects/AIGamePortal/scripts/sync-news.ts).
- **Segurança**: Nunca possui o prefixo `NEXT_PUBLIC_`, garantindo que não seja incluída no bundle JavaScript baixado pelo cliente. **No GitHub Actions, deve ser armazenada estritamente em `Secrets` (nunca em `Environment variables` em texto plano).**
- **Boas Práticas de Rotação**:
  - Recomenda-se gerar uma string aleatória com no mínimo 32 caracteres (`openssl rand -hex 32`) em ambientes produtivos e configurá-la simultaneamente nos **Repository Secrets** do GitHub Actions e nas Environment Variables da Vercel.

---

### 2.5 `NEXT_PUBLIC_SITE_URL`
- **Utilizada em**: [lib/utils.ts](file:///h:/IAProjects/AIGamePortal/lib/utils.ts) (`getSiteUrl()`), [app/layout.tsx](file:///h:/IAProjects/AIGamePortal/app/layout.tsx), [app/noticias/[slug]/page.tsx](file:///h:/IAProjects/AIGamePortal/app/noticias/[slug]/page.tsx), [app/sitemap.ts](file:///h:/IAProjects/AIGamePortal/app/sitemap.ts), [app/news-sitemap.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/news-sitemap.xml/route.ts), [app/feed.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/feed.xml/route.ts) e [scripts/sync-news.ts](file:///h:/IAProjects/AIGamePortal/scripts/sync-news.ts).
- **Impacto em SEO e ISR**: Quando omitida, `getSiteUrl()` assume `https://madebyaigames.work`. Alimenta o `metadataBase`, as URLs canônicas, os sitemaps, o feed RSS, o JSON-LD `NewsArticle` e o destino da revalidação ISR.

---

### 2.6 `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` & `TELEGRAM_CHANNEL_ID` (Fase 2)
- **Utilizadas em**: [lib/services/social-publisher.ts](file:///h:/IAProjects/AIGamePortal/lib/services/social-publisher.ts), [lib/data/social-admin.ts](file:///h:/IAProjects/AIGamePortal/lib/data/social-admin.ts), [app/api/admin/social/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/admin/social/route.ts) e [.github/workflows/cron-sync-news.yml](file:///h:/IAProjects/AIGamePortal/.github/workflows/cron-sync-news.yml).
- **Finalidade**: Envio automatizado de posts com imagem de capa (`sendPhoto`), legenda em HTML formatada e botão inline interativo *"Ler Matéria Completa 🎮"* para canais ou grupos de games. O sistema lê `TELEGRAM_CHAT_ID` com fallback automático para `TELEGRAM_CHANNEL_ID` (e o workflow `cron-sync-news.yml` propaga ambos).
- **Como Obter**:
  1. No Telegram, converse com o [@BotFather](https://t.me/BotFather) e envie `/newbot` para criar/gerenciar o bot (ex.: `@MadeByAiGamesBot`) e obter o `TELEGRAM_BOT_TOKEN`.
  2. Adicione o `@MadeByAiGamesBot` como Administrador do canal público (ex.: `@madebyaigames` / `https://t.me/MadeByAiGames`) com permissão **Postar Mensagens**.
  3. O `TELEGRAM_CHAT_ID` (ou `TELEGRAM_CHANNEL_ID`) pode ser o username público de um canal real (ex.: `@madebyaigames`) ou o ID numérico obtido via `npx tsx scripts/test-social-publisher.ts --find-id` / `@userinfobot` (ex.: `-1001234567890`). Placeholders `_example` e handles obsoletos (como `@aigameportal_noticias` ou `@aigameportalbot`) são rejeitados automaticamente.

---

### 2.6.1 `NEXT_PUBLIC_TELEGRAM_URL` (Opcional)
- **Utilizada em**: [lib/constants/socials.ts](file:///h:/IAProjects/AIGamePortal/lib/constants/socials.ts), [components/social-links.tsx](file:///h:/IAProjects/AIGamePortal/components/social-links.tsx) e [components/AdBanner.tsx](file:///h:/IAProjects/AIGamePortal/components/AdBanner.tsx).
- **Finalidade**: Sobrescreve o link público oficial do Telegram exibido no Header, Menu Mobile, Sidebar, Pós-Artigo, Rodapé e banners de fallback.
- **Validação & Precedência**: Validada por `resolveTelegramPublicUrl()` / `resolveTelegramPublicLink()`, aceitando `@username`, links `t.me`/`telegram.me` ou convites (`t.me/+...` / `t.me/joinchat/...`), rejeitando placeholders e handles legados (`aigameportal_noticias`, `aigameportalbot`, `_example`) e adaptando `name`/`handle`/`badge` automaticamente (**`NEXT_PUBLIC_TELEGRAM_URL` válida > Padrão do Código `https://t.me/MadeByAiGames`**).

---

### 2.7 `TWITTER_API_KEY`, `TWITTER_API_SECRET`, `TWITTER_ACCESS_TOKEN`, `TWITTER_ACCESS_SECRET` (Fase 2)
- **Utilizadas em**: [lib/data/social-admin.ts](file:///d:/IAProjects/AIGamePortal/lib/data/social-admin.ts) (`resolveTwitterCredentials()`), [lib/services/social-publisher.ts](file:///d:/IAProjects/AIGamePortal/lib/services/social-publisher.ts) e [app/api/admin/social/route.ts](file:///d:/IAProjects/AIGamePortal/app/api/admin/social/route.ts).
- **Finalidade & Modelo de Cobrança**: Postagem de tweets automatizados de até 280 caracteres na conta `@MadeByAiGames` via `twitter-api-v2` (OAuth 1.0a User Context). A API do X opera exclusivamente no modelo pré-pago **Pay-Per-Use** (sem saldo retorna `HTTP 402 credits depleted`, com tarifa diferenciada para posts **sem URL** ~US\$ 0,015 vs. **com URL** ~US\$ 0,20).
- **Validação & Segurança**:
  - `resolveTwitterCredentials()` rejeita automaticamente strings vazias ou placeholders (`your-twitter*`, `_example`, `placeholder`, `sua_api_*`, etc.) antes de tentar enviar ou testar tweets.
  - Em `/admin/redes` é possível configurar filtro de prioridade editorial, teto diário (BRT), auto-pausa em falhas fatais (`HTTP 402/401/403`) e escolha personalizada entre tweets **com URL** ou **sem URL**.
- **Como Obter**:
  1. Acesse o [Developer Portal do X](https://developer.x.com/en/portal/dashboard), crie um App dentro de um Project e adicione créditos em **Billing / Credits**.
  2. Em *User authentication settings*, habilite OAuth 1.0a com permissões **Read and Write**.
  3. **Regenere** `Access Token` e `Access Secret` após alterar a permissão para *Read and Write* (senão a API retorna `HTTP 403`).
  4. Em *Keys and tokens*, copie os pares para `.env.local`, GitHub Actions Secrets (`Environment: Production`) e Vercel:
     - **Consumer Keys**: `TWITTER_API_KEY` e `TWITTER_API_SECRET`.
     - **Authentication Tokens**: `TWITTER_ACCESS_TOKEN` e `TWITTER_ACCESS_SECRET`.

---

### 2.8 `NEXT_PUBLIC_AMAZON_AFFILIATE_TAG` (Fase 3)
- **Utilizada em**: [lib/services/affiliate-curation.ts](file:///H:/IAProjects/AIGamePortal/lib/services/affiliate-curation.ts), [lib/data/affiliates.ts](file:///H:/IAProjects/AIGamePortal/lib/data/affiliates.ts) e [scripts/sync-affiliates.ts](file:///H:/IAProjects/AIGamePortal/scripts/sync-affiliates.ts).
- **Finalidade**: Define a tag oficial de parceiro associado da Amazon Brasil normalizada em todos os links diretos `/dp/<ASIN>?tag=...` do catálogo curado e na salvaguarda de busca filtrada por departamento (`/api/out/search`).
- **Valor padrão**: `aigameportal-20`.

### 2.8.1 `AMAZON_PAAPI_ACCESS_KEY` & `AMAZON_PAAPI_SECRET_KEY` (Fase 3 - Opcional)
- **Utilizadas em**: [scripts/sync-affiliates.ts](file:///H:/IAProjects/AIGamePortal/scripts/sync-affiliates.ts) e [.github/workflows/cron-sync-affiliates.yml](file:///H:/IAProjects/AIGamePortal/.github/workflows/cron-sync-affiliates.yml).
- **Finalidade**: Habilitam a consulta diária oficial via **Amazon Product Advertising API (PA-API 5.0)** (`GetItems` com assinatura AWS SigV4) para checar disponibilidade de estoque (`Availability.Type === "Now"`), pausar produtos esgotados automaticamente e atualizar preço/imagem sem bloqueios por CAPTCHA.
- **Como Obter**:
  1. Acesse a Central de Associados ([associados.amazon.com.br](https://associados.amazon.com.br/)) como titular principal da conta aprovada (exige o volume mínimo de vendas qualificadas recentes definido pela Amazon).
  2. No menu **Ferramentas**, abra **API de Divulgação de Produtos** (*Product Advertising API*) e clique em **Adicionar Credenciais**.
  3. Copie e armazene a `Access Key` e a `Secret Key` (exibida apenas uma vez) no `.env.local` e nos **Secrets** do GitHub Actions.

---

### 2.9 `ADMIN_SECRET_KEY` (Fase 3)
- **Utilizada em**: [app/api/admin/auth/route.ts](file:///d:/IAProjects/AIGamePortal/app/api/admin/auth/route.ts) e [app/api/admin/affiliates/route.ts](file:///d:/IAProjects/AIGamePortal/app/api/admin/affiliates/route.ts).
- **Segurança**: Senha administrativa que **nunca** deve conter o prefixo `NEXT_PUBLIC_`. Protege o acesso exclusivo do administrador ao painel `/admin/afiliados`.
- **Valor padrão local**: `aigameportal_admin_2026`.
- **Recomendação para Produção**: Definir uma senha forte de pelo menos 24 caracteres e mantê-la apenas no `.env.local` e nas variáveis de ambiente da plataforma de hospedagem (Vercel, Railway, etc.).

---

### 2.10 `NEXT_PUBLIC_ADSENSE_CLIENT_ID` (Fase 3)
- **Utilizada em**: [lib/config/adsense.ts](../lib/config/adsense.ts), [app/layout.tsx](../app/layout.tsx), [app/(editorial)/layout.tsx](../app/(editorial)/layout.tsx) e [components/AdBanner.tsx](../components/AdBanner.tsx).
- **Provedor**: Google AdSense / Google Publisher Tag.
- **Formato Canônico**: `ca-pub-XXXXXXXXXXXXXXXX` (16 dígitos numéricos do **ID do Publisher**).
- **Atenção — Diferença Crítica de IDs no Painel do Google**:
  - **ID do Publisher (`pub-5055819087281911`)**: É o identificador correto a ser usado nas tags web.
  - **ID do Cliente (`3781269196`)**: É apenas o Customer ID administrativo de 10 dígitos para faturamento e suporte do Google, **não deve ser usado no AdSense web**.
- **Normalização e Validação Estrita (`lib/config/adsense.ts`)**: `normalizeAdsenseClientId()` aceita `ca-pub-`, `pub-` ou 16 dígitos numéricos, rejeitando placeholders (`ca-pub-XXXXXXXXXXXXXXXX`, `1234567890123456`, `0000000000000000`) e Customer IDs de 10 dígitos, fazendo fallback seguro para `ca-pub-5055819087281911`.
- **Isolamento de Rotas e Consent Mode v2**:
  - `app/layout.tsx` emite a metatag `<meta name="google-adsense-account">` e o micro-script síncrono de bootstrap do **Google Consent Mode v2** (`lib/config/consent.ts`) no `<head>`.
  - `app/(editorial)/layout.tsx` injeta o `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5055819087281911" crossOrigin="anonymous" />` nativo **exclusivamente** nas rotas editoriais públicas (excluindo `/admin/*`, `/busca`, `/newsletter/*`, `404` e `error`).
  - Em `localhost`, redes com bloqueador ou domínios em revisão, o portal mantém o funcionamento estável sem quebrar o layout.

---

### 2.11 `NEXT_PUBLIC_ADSENSE_SLOT_*` (`TOP`, `MID`, `SIDEBAR`) (Fase 3)
- **Utilizada em**: [components/AdBanner.tsx](file:///d:/IAProjects/AIGamePortal/components/AdBanner.tsx).
- **Finalidade**: Identificadores numéricos dos blocos de anúncios criados no painel do Google AdSense para segmentação de formatos específicos:
  - `NEXT_PUBLIC_ADSENSE_SLOT_TOP`: Banner horizontal 728x90 / 300x250 após o resumo.
  - `NEXT_PUBLIC_ADSENSE_SLOT_MID`: Bloco 300x250 injetado automaticamente após o 3º parágrafo da notícia.
  - `NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR`: Skyscraper 300x600 fixo na barra lateral da leitura.
- **Opcionalidade**: Caso não preenchidos, o AdSense utiliza o formato automático responsivo (`data-ad-format="auto"`).

---

### 2.12 `NEXT_PUBLIC_DISCORD_URL` (Opcional)
- **Utilizada em**: [lib/constants/socials.ts](file:///h:/IAProjects/AIGamePortal/lib/constants/socials.ts), [lib/data/discord-admin.ts](file:///h:/IAProjects/AIGamePortal/lib/data/discord-admin.ts) e [app/api/admin/discord/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/admin/discord/route.ts).
- **Finalidade**: Fallback opcional para o link público de convite do servidor Discord quando `discord_settings.invite_url` (editável diretamente em `/admin/discord`) não estiver preenchido no banco.
- **Precedência**: **Banco (`discord_settings.invite_url`) > `NEXT_PUBLIC_DISCORD_URL` > Padrão do Código (`https://discord.gg/9DuYpkecY9`)**. Alterações feitas pelo painel `/admin/discord` disparam `revalidatePath("/", "layout")` automaticamente, dispensando alterar variáveis ou refazer deploy na Vercel.

---

### 2.13 `DISCORD_WEBHOOK_FREE_GAMES` (Fase 4)
- **Utilizada em**: [scripts/discord-bot.ts](file:///h:/IAProjects/AIGamePortal/scripts/discord-bot.ts), [lib/services/discord-notifier.ts](file:///h:/IAProjects/AIGamePortal/lib/services/discord-notifier.ts), [lib/data/discord-admin.ts](file:///h:/IAProjects/AIGamePortal/lib/data/discord-admin.ts) e [app/api/admin/discord/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/admin/discord/route.ts).
- **Finalidade**: Webhook URL de fallback do Discord para canal público de gratuidades (Steam, Epic Games, Prime, GOG), utilizado quando `discord_settings.deals_webhook_url` não estiver preenchida no banco (precedência Opção A: Banco > ENV).
- **Exemplo**: `https://discord.com/api/webhooks/123456789/abcdefgh...`.
- **Sensibilidade**: Alta (permite envio de mensagens no canal vinculado).

---

### 2.14 `DISCORD_WEBHOOK_NEWS` (Fase 4)
- **Utilizada em**: [scripts/sync-news.ts](file:///h:/IAProjects/AIGamePortal/scripts/sync-news.ts), [.github/workflows/cron-sync-news.yml](file:///h:/IAProjects/AIGamePortal/.github/workflows/cron-sync-news.yml), [lib/services/discord-notifier.ts](file:///h:/IAProjects/AIGamePortal/lib/services/discord-notifier.ts), [lib/data/discord-admin.ts](file:///h:/IAProjects/AIGamePortal/lib/data/discord-admin.ts) e [app/api/admin/discord/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/admin/discord/route.ts).
- **Finalidade**: Webhook URL de fallback do Discord para notícias urgentes nível 5/5 (anúncios de hardware, trailers mundiais, aquisições) e anúncios de novos episódios do podcast, utilizado quando `discord_settings.news_webhook_url` não estiver preenchida no banco (precedência Opção A: Banco > ENV).
- **Exemplo**: `https://discord.com/api/webhooks/123456789/abcdefgh...`.
- **Sensibilidade**: Alta.

---

### 2.15 Variáveis de Podcast & Cloudflare R2 (`R2_*`, `NEXT_PUBLIC_SPOTIFY_PODCAST_URL`, `PODCAST_*`)
- **Utilizadas em**: [lib/services/r2-storage.ts](file:///h:/IAProjects/AIGamePortal/lib/services/r2-storage.ts), [scripts/generate-daily-podcast.ts](file:///h:/IAProjects/AIGamePortal/scripts/generate-daily-podcast.ts), [.github/workflows/cron-daily-podcast.yml](file:///h:/IAProjects/AIGamePortal/.github/workflows/cron-daily-podcast.yml), [lib/data/podcast.ts](file:///h:/IAProjects/AIGamePortal/lib/data/podcast.ts), [lib/data/podcast-admin.ts](file:///h:/IAProjects/AIGamePortal/lib/data/podcast-admin.ts) e [next.config.ts](file:///h:/IAProjects/AIGamePortal/next.config.ts).
- **Segurança**: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY` nunca devem receber prefixo `NEXT_PUBLIC_` e devem permanecer exclusivamente em **Secrets** no GitHub Actions (`Production`) e variáveis privadas na Vercel.
- **`R2_PUBLIC_BASE_URL` & `R2_COVERS_*`**: exigem protocolo `https://` público (placeholders e `localhost` são rejeitados por `resolveR2Config()` / `resolveR2CoversConfig()`). Se `R2_COVERS_BUCKET_NAME` / `R2_COVERS_PUBLIC_BASE_URL` forem omitidos, as capas IA são gravadas no bucket atual do R2 sob `covers/YYYY/MM/<slug>-<6hex>.jpg`. Os origins derivados são adicionados automaticamente a `media-src` e `img-src` na CSP em `next.config.ts` (junto com `https://*.madebyaigames.work` e compatibilidade transitória para `https://*.madebyai.work`), e `resolvePublicR2CoversOrigin()` injeta automaticamente `env.NEXT_PUBLIC_R2_COVERS_BASE_URL` no bundle do cliente em tempo de build (ignorando placeholders e `localhost`) para que `isAllowedImageHost()` no browser aceite hosts R2 customizados ou `pub-xxx.r2.dev` sem duplicar a variável manualmente.
- **`NEXT_PUBLIC_SPOTIFY_PODCAST_URL`**: validada por `resolveSpotifyPodcastUrl()` / `isValidSpotifyPodcastUrl()`, aceitando exclusivamente `https://open.spotify.com/(intl-xx/)?(show|episode)/...` e degradando com segurança para `/podcast` enquanto não configurada.

---

## 3. Arquivos de Ambiente no Repositório

1. **[.env.example](file:///d:/IAProjects/AIGamePortal/.env.example)**: Modelo público versionado no Git contendo apenas os nomes das variáveis e valores fictícios seguros.
2. **[.env.local](file:///d:/IAProjects/AIGamePortal/.env.local)**: Arquivo local privado contendo suas chaves ativas de desenvolvimento. **Nunca é enviado ao repositório** graças à regra de exclusão configurada no [.gitignore](file:///d:/IAProjects/AIGamePortal/.gitignore).
3. **Variáveis e Secrets de Produção**:
   - `GEMINI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `REVALIDATE_SECRET`
   - `NEXT_PUBLIC_SITE_URL`
   - `NEXT_PUBLIC_AMAZON_AFFILIATE_TAG`
   - *(Opcional - Fase 3)* `AMAZON_PAAPI_ACCESS_KEY`
   - *(Opcional - Fase 3)* `AMAZON_PAAPI_SECRET_KEY`
   - `ADMIN_SECRET_KEY`
   - `DISCORD_WEBHOOK_FREE_GAMES` (Fase 4)
   - `DISCORD_WEBHOOK_NEWS` (Fase 4)
   - `NEXT_PUBLIC_ADSENSE_CLIENT_ID`
   - `NEXT_PUBLIC_ADSENSE_SLOT_TOP` (Opcional)
   - `NEXT_PUBLIC_ADSENSE_SLOT_MID` (Opcional)
   - `NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR` (Opcional)
   - `NEXT_PUBLIC_DISCORD_URL` (Opcional — fallback para `/admin/discord`)
   - `NEXT_PUBLIC_TELEGRAM_URL` (Opcional)
   - *(Opcional - Fase 2)* `TELEGRAM_BOT_TOKEN`
   - *(Opcional - Fase 2)* `TELEGRAM_CHAT_ID` (ou `TELEGRAM_CHANNEL_ID` como fallback compatível)
   - *(Opcional - Fase 2)* `TWITTER_API_KEY`
   - *(Opcional - Fase 2)* `TWITTER_API_SECRET`
   - *(Opcional - Fase 2)* `TWITTER_ACCESS_TOKEN`
   - *(Opcional - Fase 2)* `TWITTER_ACCESS_SECRET`
   - *(Opcional - Fase 3)* `RESEND_API_KEY`
   - *(Opcional - Fase 3)* `RESEND_FROM_EMAIL`
   - *(Opcional - Fase 3)* `NEWSLETTER_UNSUBSCRIBE_SECRET` (Obrigatório para sincronia HMAC entre Vercel e GitHub Environment `Production`)
   - *(Opcional - Produção Serverless)* `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` — ou os pares equivalentes gerados automaticamente pela integração **Vercel Storage / Upstash** (`UPSTASH_REDIS_REST_KV_REST_API_URL` + `UPSTASH_REDIS_REST_KV_REST_API_TOKEN` ou `KV_REST_API_URL` + `KV_REST_API_TOKEN`, sempre com token leitura/escrita; `READ_ONLY_TOKEN` e URLs `rediss://` são ignorados) — recomendado configurar na Vercel para compartilhar Rate Limiting (`/api/newsletter/*`, `/api/admin/auth`, `/api/out/*`), Cache L2 B2B (`metrics-summary.ts`) e De-duplicação de Erros (`logger.ts`) entre todas as instâncias serverless
   - *(Opcional - Telemetria Externa B2B)* `B2B_NEWSLETTER_OPEN_RATE`, `B2B_NEWSLETTER_CLICK_RATE`, `B2B_DISCORD_MEMBERS`, `B2B_TWITTER_FOLLOWERS`, `B2B_AVG_TIME_ON_PAGE_SECONDS` (exibidas como "Não integrado" quando ausentes, sem números hardcoded)
   - *(Podcast Diário & Capas Editoriais IA — Cloudflare R2 + Nano Banana)* `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`, `R2_COVERS_BUCKET_NAME`, `R2_COVERS_PUBLIC_BASE_URL`, `NEXT_PUBLIC_R2_COVERS_BASE_URL`, `GEMINI_IMAGE_API_KEY`, `GEMINI_IMAGE_API_KEYS`, `MAX_AI_COVERS_PER_DAY`, `NEXT_PUBLIC_SPOTIFY_PODCAST_URL`, `PODCAST_OWNER_EMAIL`, `PODCAST_PUBLISH_MODE`, `PODCAST_INTRO_PATH`, `PODCAST_OUTRO_PATH`

> [!IMPORTANT]
> **GitHub Actions — Secrets vs Variables (`vars.*`) e Environments:**
> - Os workflows de produção (`.github/workflows/cron-sync-news.yml`, `.github/workflows/cron-daily-podcast.yml`, `.github/workflows/cron-discord-deals.yml`, `.github/workflows/cron-weekly-newsletter.yml`, `.github/workflows/cron-sync-affiliates.yml` e o manual `.github/workflows/backfill-editorial-covers.yml`) executam com `environment: Production` e `permissions: contents: read`, lendo credenciais sensíveis de `secrets.*`, priorizando `vars.X || secrets.X` para variáveis de domínio (`NEXT_PUBLIC_SITE_URL`, `RESEND_FROM_EMAIL`) e aceitando fallback `secrets.X || vars.X` para outros parâmetros não-sensíveis (`NEXT_PUBLIC_AMAZON_AFFILIATE_TAG`, `NEXT_PUBLIC_SPOTIFY_PODCAST_URL`, `SUPABASE_URL`, `TELEGRAM_CHAT_ID`, `TELEGRAM_CHANNEL_ID`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`, `R2_COVERS_BUCKET_NAME`, `R2_COVERS_PUBLIC_BASE_URL`, `MAX_AI_COVERS_PER_DAY`).
> - Valores sensíveis (`RESEND_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEWSLETTER_UNSUBSCRIBE_SECRET`, `REVALIDATE_SECRET`, `GEMINI_API_KEYS`, `GEMINI_IMAGE_API_KEY`, `GEMINI_IMAGE_API_KEYS`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `TELEGRAM_BOT_TOKEN`, `DISCORD_WEBHOOK_NEWS`, `DISCORD_WEBHOOK_FREE_GAMES`, `AMAZON_PAAPI_ACCESS_KEY`, `AMAZON_PAAPI_SECRET_KEY`) devem permanecer exclusivamente em **Secrets**, nunca em **Variables** em texto plano.

