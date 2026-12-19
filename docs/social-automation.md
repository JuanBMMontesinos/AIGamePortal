# Automação e Distribuição em Redes Sociais — AIGamePortal

Este documento detalha o ecossistema de redes sociais, comunidades oficiais e o funcionamento do módulo de **Distribuição Multi-canal Automática** ([lib/services/social-publisher.ts](file:///d:/IAProjects/AIGamePortal/lib/services/social-publisher.ts)).

---

## 0. Canais e Comunidades Oficiais do Portal

O **Made By AI Games** mantém presença ativa nas seguintes plataformas oficiais, integradas de forma nativa e discreta em toda a interface do usuário:

| Canal | Handle / Nome | Link de Acesso | Finalidade no Ecossistema |
| :--- | :--- | :--- | :--- |
| **X (Twitter)** | `@MadeByAiGames` | [x.com/MadeByAiGames](https://x.com/MadeByAiGames) | Breaking news, enquetes e atualizações velozes. |
| **Discord** | Comunidade VIP | [discord.gg/9DuYpkecY9](https://discord.gg/9DuYpkecY9) | Alertas de jogos 100% grátis e fórum da comunidade. |
| **YouTube** | `@madebyaigames` | [youtube.com/@madebyaigames](https://www.youtube.com/@madebyaigames) | Trailers oficiais, resumos e análises em vídeo. |
| **Telegram** | `@MadeByAiGames` | [t.me/MadeByAiGames](https://t.me/MadeByAiGames) | Alertas instantâneos de notícias urgentes no celular. |
| **Instagram** | `@madebyaigames` | [instagram.com/madebyaigames](https://www.instagram.com/madebyaigames/) | Cards editoriais 4:5 gerados automaticamente, destaques e bastidores. |
| **Facebook** | `@madebyaigames` | [facebook.com/madebyaigames](https://www.facebook.com/madebyaigames/) | Publicações automáticas com Link Card Open Graph na Página oficial. |
| **Spotify Podcast** | Boletim Diário | [/podcast](/podcast) / `NEXT_PUBLIC_SPOTIFY_PODCAST_URL` | Resumo diário em áudio via RSS (`/podcast.xml`) e Cloudflare R2 ([docs/podcast-automation.md](podcast-automation.md)). |

Todas as constantes estão centralizadas no módulo tipado [lib/constants/socials.ts](file:///d:/IAProjects/AIGamePortal/lib/constants/socials.ts) (com normalização e proteção contra placeholders legados via `resolveTelegramPublicUrl()` / `resolveTelegramPublicLink()`) e renderizadas pelos componentes [components/social-links.tsx](file:///d:/IAProjects/AIGamePortal/components/social-links.tsx) e [components/AdBanner.tsx](file:///d:/IAProjects/AIGamePortal/components/AdBanner.tsx).

---

## 1. Visão Geral

Assim que uma notícia inédita e verificada é gravada no banco de dados e seu cache ISR é invalidado, o sistema dispara publicações otimizadas para as redes sociais conectadas:

1. **Telegram**: Envio via Bot API (`sendPhoto` ou `sendMessage`) para canal público ou grupo gamer, com formatação HTML rica, capa e botão inline interativo.
2. **X (Twitter)**: Publicação de tweet via `twitter-api-v2` utilizando OAuth 1.0a User Context, respeitando rigorosamente o limite de 280 caracteres.
3. **Facebook (Página Oficial)**: Publicação automática via Meta Graph API (`v25.0`, `POST /{page-id}/feed`) com Link Card Open Graph (`og:image`, `og:title`, `og:description`) apontando para o artigo canônico.
4. **Instagram Business**: Publicação automática via Meta Graph API (`v25.0`, container + polling até `FINISHED` + `media_publish`) usando **Card Editorial 4:5 (`1080x1350` JPEG sRGB)** gerado dinamicamente em `/api/social/instagram-card/[slug]` (`lib/services/instagram-card.tsx`) com legenda adaptada e CTA para link na bio.
5. **Reddit (Preparado / Pausado por padrão)**: Conector OAuth2 (`POST /api/submit` + comentário opcional com TL;DR) mantido desabilitado (`is_reddit_enabled: false`) até aprovação na *Responsible Builder Policy* do Reddit, restrito a subreddit próprio oficial (`r/MadeByAiGames`).
6. **YouTube (Fora de escopo automático)**: A YouTube Data API v3 não oferece endpoint público para *Community Posts* (texto + imagem); a automação eventual de Shorts em vídeo exigiria pipeline próprio de renderização e *Compliance Audit* no Google Cloud.

```mermaid
flowchart LR
    A[Artigo Salvo no Supabase] --> B[sync-news.ts]
    B --> C[triggerISRRevalidation]
    B --> D[publishToSocialNetworks]
    
    subgraph Publisher ["lib/services/social-publisher.ts"]
        D --> E[generateSocialCopy]
        E --> F1[Telegram Bot API]
        E --> F2[Twitter API v2]
        E --> F3[Meta Graph API v25.0 Facebook]
        E --> F4[Card 4:5 JPEG + Instagram v25.0]
        E -.-> F5[Reddit OAuth2 - Pausado por padrão]
    end
    
    F1 -->|Foto + HTML + Botão| G1[Canal Telegram]
    F2 -->|Tweet <= 280 chars| G2[Feed X/Twitter]
    F3 -->|Link Card Open Graph| G3[Página Facebook]
    F4 -->|Card 1080x1350 JPEG| G4[Feed Instagram]
    F5 -.->|Somente após aprovação API| G5[r/MadeByAiGames]
```

---

## 2. Social Copywriter (Regras de Copy Gamer)

A função `generateSocialCopy(payload)` transforma os metadados brutos do artigo em textos magnéticos:

### 2.1 Gancho Forte (Hook)
- **Notícias Verificadas**: Iniciadas com emojis temáticos da comunidade gamer (`🎮`, `💥`, `🔥`).
- **Rumores / Vazamentos (`is_rumor: true`)**: Prefixa obrigatoriamente `🚨 [RUMOR]` para total transparência editorial com a audiência.

### 2.2 Resumo em Bullet Points
- Extrai exatamente **2 bullet points ultra-resumidos** a partir do array `tldr` gerado pelo Gemini.
- Utiliza marcadores padronizados `▪️`.

### 2.3 Link Canônico
- Aponta diretamente para o artigo completo no portal (`https://aigameportal.com.br/noticias/[slug]`).

### 2.4 Hashtags Estratégicas Contextuais
- Mapeadas automaticamente pela categoria principal e metadados de plataformas:
  - **PlayStation**: `#PlayStation #PS5 #Games #Gaming`
  - **Xbox**: `#Xbox #XboxSeriesX #GamePass #Games`
  - **Nintendo**: `#Nintendo #NintendoSwitch #Games #Gaming`
  - **PC Gaming**: `#PCGaming #Steam #PCGamer #Games`
  - **Geral**: `#Games #Gaming #NoticiasGames #Gamer`
  - **Se Rumor**: Adiciona `#Rumor` estrategicamente no conjunto de hashtags.

---

## 3. Especificações por Canal

### 3.1 Telegram (Bot API)

- **Endpoints**:
  - `POST https://api.telegram.org/bot<TOKEN>/sendPhoto` (prioridade quando há capa válida, com legenda protegida em até **1.024 caracteres visíveis** via `buildTelegramCopy` / `truncateTelegramCaption` sem quebrar tags HTML)
  - `POST https://api.telegram.org/bot<TOKEN>/sendMessage` (fallback automático)
- **Modo de Parse**: `HTML` (com sanitização via `escapeTelegramHtml` em título, bullets, URL e hashtags para prevenir erros de parsing em caracteres como `<`, `>`, `&`).
- **Botão Inline**:
  ```json
  {
    "inline_keyboard": [
      [
        {
          "text": "Ler Matéria Completa 🎮",
          "url": "https://aigameportal.com.br/noticias/[slug]"
        }
      ]
    ]
  }
  ```
- **Exemplo de Renderização no Telegram**:
  ```
  🎮 PlayStation anuncia novo State of Play com 40 minutos de novidades

  ▪️ Transmissão ao vivo acontecerá na próxima quinta-feira às 18h com foco em títulos first-party.
  ▪️ Mais de 15 jogos para PlayStation 5 e PS VR2 receberão datas de lançamento e trailers.

  🔗 aigameportal.com.br/noticias/playstation-anuncia-novo-state-of-play

  #PlayStation #PS5 #Games #Gaming
  [ Botão: Ler Matéria Completa 🎮 ]
  ```

### 3.2 X / Twitter (API v2)

- **Biblioteca**: `twitter-api-v2` (`^1.29.1`).
- **Autenticação & Validação de Placeholders**: OAuth 1.0a User Context com 4 chaves (Consumer Key/Secret + Access Token/Secret), validadas por `resolveTwitterCredentials()` para rejeitar strings vazias ou placeholders de exemplo (`your-twitter-*`, `_example`, etc.).
- **Filtro de Prioridade & Teto Diário (`evaluateTwitterPriorityFilter`)**: Antes de enviar à API do X, `sendToTwitter()` valida o modo configurado em `/admin/redes` (`high_impact`, `official_only` ou `all`), confiabilidade mínima (`1–5`), permissão de rumores, categorias permitidas e limite diário de envios no fuso BRT (`America/Sao_Paulo`).
- **Auto-pausa Inteligente**: Se `twitter_auto_pause_enabled` estiver ativo e a API retornar erro fatal (`HTTP 402 credits depleted`, `HTTP 401 Unauthorized` ou `HTTP 403 Forbidden`), o sistema desativa `is_twitter_enabled` automaticamente no Supabase (`autoPauseTwitterChannel`) e ativa um circuit breaker em memória para interromper novas tentativas no mesmo run.
- **Formato Com URL vs. Sem URL**:
  - **Com URL (`twitter_include_url: true`)**: inclui o link canônico da notícia (`t.co` conta como 23 caracteres).
  - **Sem URL (`twitter_include_url: false`)**: omite links e domínios para evitar a cobrança extra de URL no modelo pay-per-use do X, exibindo o CTA textual *"🔗 Leia a matéria completa no link da bio!"*.
- **Controle de 280 Caracteres**:
  - O algoritmo `buildTwitterCopy` aplica compressão progressiva em 5 níveis caso o texto exceda a margem:
    1. Hook completo + 2 bullets + CTA/URL + Hashtags.
    2. Bullets comprimidos para até 58 caracteres.
    3. Redução para 1 bullet ultra-curto.
    4. Remoção de bullets (Hook + CTA/URL + Hashtags).
    5. Truncamento com reticências no Hook para assegurar `<= 280` caracteres.

### 3.3 Facebook (Página Oficial via Meta Graph API v25.0)

- **Endpoint**: `POST https://graph.facebook.com/{META_GRAPH_API_VERSION}/{FACEBOOK_PAGE_ID}/feed`
- **Payload**: `{ message, link, access_token }`, aproveitando automaticamente as metatags Open Graph (`og:title`, `og:description`, `og:image`) já emitidas em `app/noticias/[slug]/page.tsx`.
- **Requisito de visibilidade pública**: O Meta App deve estar em **Live Mode** (em *Development Mode*, posts publicados via API na Página ficam visíveis apenas a administradores/desenvolvedores/testadores do App).

### 3.4 Instagram Business (Card Editorial 4:5 JPEG via Meta Graph API v25.0)

- **Geração de Mídia (`lib/services/instagram-card.tsx` + `/api/social/instagram-card/[slug]`)**:
  - A Meta rejeita imagens WebP/PNG e banners ultrawide fora do intervalo `4:5` a `1.91:1`.
  - O endpoint `/api/social/instagram-card/[slug]` baixa a capa com proteção anti-SSRF (`safeFetchExternal`), aplica corte inteligente via `sharp`, compõe o overlay editorial (`next/og` + `@fontsource/inter`) com selo de categoria/rumor, manchete, resumo TL;DR e assinatura `MADE BY AI GAMES`, retornando um arquivo **JPEG sRGB `1080x1350` (`4:5`)**.
  - Pode ser desativado com `INSTAGRAM_USE_EDITORIAL_CARD=false` para enviar a capa original diretamente.
- **Legenda (`buildInstagramCopy`)**: Respeita o limite de 2.200 caracteres e substitui links crus não-clicáveis por CTA orientado à bio (`madebyai.work`).
- **Fluxo de publicação**: `POST /{ig-user-id}/media` → polling `waitForInstagramContainerReady()` até `FINISHED` → `POST /{ig-user-id}/media_publish`.

### 3.5 Reddit (OAuth2 — Preparado e Pausado por Padrão)

- **Endpoints**: `POST https://www.reddit.com/api/v1/access_token` (`refresh_token`) → `POST https://oauth.reddit.com/api/submit` (`kind=link`) → comentário best-effort com TL;DR em `POST https://oauth.reddit.com/api/comment`.
- **Parser de erros em HTTP 200 OK**: O Reddit retorna erros como `RATELIMIT` e `ALREADY_SUB` dentro do JSON `json.errors` mesmo com status HTTP 200; o conector trata `ALREADY_SUB` como `skipped: true` e `RATELIMIT` como retentável.
- **Política anti-spam**: Configure exclusivamente um subreddit oficial próprio (ex.: `r/MadeByAiGames`), nunca subreddits comunitários de terceiros.

---

## 4. Como Configurar as Credenciais

### 4.1 Telegram

1. Abra o Telegram e procure por [@BotFather](https://t.me/BotFather).
2. Envie `/newbot` e siga as instruções para criar seu bot (ex.: `@MadeByAiGamesBot`) e obter o `TELEGRAM_BOT_TOKEN`.
3. Crie um canal público no Telegram (ex.: `t.me/madebyaigames` / `@madebyaigames`) para broadcasts abertos ao público.
   > **Nota (Bot vs. Canal Público)**: Se `TELEGRAM_CHAT_ID` apontar para um chat privado de administrador (ID numérico positivo) e `NEXT_PUBLIC_TELEGRAM_URL` apontar diretamente para um bot (`@MadeByAiGamesBot`), visitantes que clicarem no link abrirão o bot, mas **não** receberão postagens automáticas em massa sem um canal público ou fluxo de webhook/assinantes. Para que todo visitante possa se inscrever e ler as notícias publicadas, utilize um **Canal Público** (`https://t.me/MadeByAiGames`) com o `@MadeByAiGamesBot` como Administrador e configure `NEXT_PUBLIC_TELEGRAM_URL` com o link do canal.
4. Adicione o `@MadeByAiGamesBot` como **Administrador** do canal com a permissão **"Postar Mensagens"** habilitada.
5. Para descobrir o ID numérico (`-100...`), publique uma mensagem no canal e rode `npx tsx scripts/test-social-publisher.ts --find-id` (ou use `@madebyaigames` diretamente). Para testar o envio real, rode `npx tsx scripts/test-social-publisher.ts --telegram`.
6. Defina no seu `.env.local` (e nos **Secrets** / **Variables** do GitHub Actions no Environment `Production` para `.github/workflows/cron-sync-news.yml`, que aceita `TELEGRAM_CHAT_ID` com fallback automático para `TELEGRAM_CHANNEL_ID` em `secrets.*` ou `vars.*`, e rejeita tokens/canais placeholder `_example` ou legados como `@aigameportal_noticias`):
   ```env
   TELEGRAM_BOT_TOKEN=123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ_example
   TELEGRAM_CHAT_ID=@madebyaigames
   # Opcional (fallback compatível aceito em social-publisher.ts e cron-sync-news.yml):
   TELEGRAM_CHANNEL_ID=@madebyaigames
   ```

### 4.2 X (Twitter)

1. Acesse o [Developer Portal do X](https://developer.x.com/en/portal/dashboard).
2. Crie um novo **Project & App** (ou acesse o seu App existente).
3. Na seção **User Authentication Settings**, clique em **Set up** (ou **Edit**):
   - **App permissions**: Selecione obrigatoriamente **Read and Write** (o padrão inicial do X é "Read-only").
   - **Type of App**: **Web App, Automated App or Bot**.
   - **App info**: Preencha Callback URI / Redirect URL (ex: `https://aigameportal.vercel.app`) e Website URL (`https://aigameportal.vercel.app`).
   - Clique em **Save**.
4. ⚠️ **PASSO CRÍTICO — REGENERAÇÃO DE TOKENS**:
   - Alterar a permissão para "Read and Write" **NÃO atualiza tokens já gerados**.
   - Vá para a aba **Keys and Tokens** e clique em **Regenerate** na seção **Access Token and Secret**.
   - *Se você não regenerar os tokens, o X rejeitará os posts com erro `HTTP 403 Forbidden (oauth1-permissions)`.*
5. Copie os novos valores e atualize no seu `.env.local`, no GitHub Actions Secrets e na Vercel:
   ```env
   TWITTER_API_KEY=sua_api_key
   TWITTER_API_SECRET=seu_api_secret
   TWITTER_ACCESS_TOKEN=seu_novo_access_token_gerado_com_read_and_write
   TWITTER_ACCESS_SECRET=seu_novo_access_secret_gerado_com_read_and_write
   ```
6. 💳 **Saldo de Créditos Pré-pagos (Billing / Credits)**:
   - A API do X opera no modelo pré-pago por uso (*pay-as-you-go*).
   - Contas de desenvolvedor novas começam com saldo zerado ($0.00). Ao tentar criar tweets sem saldo, o X retorna `HTTP 402 Payment Required: credits depleted`.
   - Para publicar no X, acesse a aba **Billing** / **Credits** no [X Developer Portal](https://developer.x.com/) e faça uma recarga de créditos (normalmente a partir de $5 USD).

### 4.3 Meta Business Portfolio, Facebook Page e Instagram Business

> **O que é o Meta Business Portfolio?**
> É o painel empresarial gratuito da Meta ([business.facebook.com](https://business.facebook.com/)) onde você centraliza sua **Página do Facebook**, sua **Conta Profissional do Instagram** e seu **App do Meta for Developers**. Usar um **System User (Usuário do Sistema)** dentro do Business Portfolio permite gerar um **Token permanente (sem expiração de 60 dias)** para o GitHub Actions e para a Vercel.

1. Acesse [business.facebook.com](https://business.facebook.com/) e crie (ou abra) o seu **Portfólio Empresarial** (Business Portfolio).
2. Em **Configurações do negócio > Contas**:
   - **Páginas**: adicione/reivindique a Página `https://www.facebook.com/madebyaigames/`.
   - **Contas do Instagram**: adicione `@madebyaigames` (garantindo que esteja como conta **Profissional/Business** e vinculada à Página do Facebook).
3. Acesse [developers.facebook.com](https://developers.facebook.com/), crie um App do tipo **Business** e associe-o ao seu Portfólio Empresarial.
4. No painel do App, adicione a URL de Política de Privacidade (`https://madebyai.work/privacidade`) em **Configurações básicas** e alterne o App de **Development** para **Live Mode** (obrigatório para que os posts do Facebook fiquem visíveis ao público).
5. Volte a **Configurações do negócio > Usuários > Usuários do sistema**:
   - Crie um usuário do sistema (ex.: `madebyai-publisher-bot`, função Administrador ou Funcionário).
   - Clique em **Atribuir ativos** e dê acesso com controle total / criação de conteúdo à **Página do Facebook**, à **Conta do Instagram** e ao **App**.
   - Clique em **Gerar token** selecionando seu App e marcando os escopos:
     - `pages_show_list`
     - `pages_read_engagement`
     - `pages_manage_posts`
     - `instagram_basic`
     - `instagram_content_publish`
     - `business_management`
6. Para o **Facebook Page Access Token**, consulte `GET https://graph.facebook.com/v25.0/me/accounts?access_token=<SYSTEM_USER_TOKEN>` e copie o `id` da Página (`FACEBOOK_PAGE_ID`) e o `access_token` da Página (`FACEBOOK_PAGE_ACCESS_TOKEN`). Para o Instagram, obtenha o `instagram_business_account.id` via `GET /{FACEBOOK_PAGE_ID}?fields=instagram_business_account` (`INSTAGRAM_BUSINESS_ACCOUNT_ID`) e use o token permanente (`INSTAGRAM_ACCESS_TOKEN`).
7. Configure no `.env.local`, na Vercel e nos Secrets do GitHub Actions (`Environment: Production`):
   ```env
   META_GRAPH_API_VERSION=v25.0
   FACEBOOK_PAGE_ID=seu_page_id
   FACEBOOK_PAGE_ACCESS_TOKEN=seu_page_access_token_permanente
   INSTAGRAM_BUSINESS_ACCOUNT_ID=seu_ig_business_account_id
   INSTAGRAM_ACCESS_TOKEN=seu_token_meta_permanente
   ```

### 4.4 Reddit (OAuth2 — Após Aprovação na Responsible Builder Policy)

1. Crie um subreddit oficial próprio (ex.: `r/MadeByAiGames`) e uma conta dedicada ao bot (ex.: `u/MadeByAiGamesBot`), adicionando-a como moderadora do subreddit.
2. Envie a solicitação de acesso à API sob a **Responsible Builder Policy** descrevendo publicação automatizada de baixo volume exclusivamente no próprio subreddit.
3. Após aprovação, gere o `refresh_token` OAuth2 com escopo `submit` (e `identity`) e preencha `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_REFRESH_TOKEN`, `REDDIT_SUBREDDIT` e `REDDIT_USER_AGENT` antes de ligar o switch em `/admin/redes`.

---

## 5. Testes e Validação Manual e Automatizada

O repositório inclui testes unitários dedicados em Vitest e scripts CLI para inspecionar a geração das copies, regras de prioridade/auto-pausa e validar disparos reais:

```bash
# 1. Suíte unitária Vitest (filtro de prioridade, limite diário, auto-pausa 402/401/403, placeholders e com/sem URL)
npx vitest run tests/twitter-controls.test.ts

# 2. Modo DRY-RUN (inspeciona a formatação, contagem de caracteres e logs sem gastar requisições)
npx tsx scripts/test-social-publisher.ts

# 3. Modo LIVE (executa envio real nas redes configuradas no .env.local)
npx tsx scripts/test-social-publisher.ts --live
```

---

## 6. Tolerância a Falhas e Segurança

- **100% Não-Bloqueante**: Toda a lógica social é executada com `Promise.allSettled`. Qualquer falha de rede, timeout ou rate limit da API é capturada e documentada no log do pipeline sem lançar exceção não tratada.
- **Zero Vazamento de Chaves**: As credenciais nunca são expostas com o prefixo `NEXT_PUBLIC_` e residem exclusivamente no servidor e nos Secrets do GitHub Actions.
- **Degradação Elegante**: Se os tokens não forem configurados no ambiente ou a chave mestre estiver pausada, o serviço emite um log amigável com status `skipped: true`, permitindo executar o pipeline normalmente sem erros.

---

## 7. Painel de Controle Administrativo (`/admin/redes`)

O portal disponibiliza uma área administrativa dedicada em [/admin/redes](file:///d:/IAProjects/AIGamePortal/app/admin/redes/page.tsx) ([docs/admin-redes.md](file:///d:/IAProjects/AIGamePortal/docs/admin-redes.md)) para gerenciar a publicação nas redes sociais com proteção de credenciais e chave mestre:

- **Chave Mestre do X (Twitter)**: Permite ativar ou pausar a publicação de tweets com padrão inicial desabilitado (segurança de créditos).
- **Chave Mestre do Telegram**: Controle de publicações no canal oficial.
- **Disparos de Teste Controlados**: Botões na interface para testar conexões com a API do X e Telegram.
- **Telemetria de Disparos**: Histórico em tempo real persistido na tabela `public.social_settings` no Supabase.

