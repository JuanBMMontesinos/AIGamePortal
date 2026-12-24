# Documentação de Banco de Dados — AIGamePortal (Fase 1 - MVP)

Esta documentação detalha a arquitetura de dados, modelagem, estratégias de indexação vetorial e relacional, políticas de segurança (RLS) e funções RPC do **AIGamePortal**, projetadas para execução no PostgreSQL com **Supabase** e integração com automações de IA (n8n + Google Gemini).

---

## 1. Diagrama Entidade-Relacionamento (ERD)

```mermaid
erDiagram
    CATEGORIES ||--o{ POSTS : categorizes
    SOURCES ||--o{ POSTS : originates
    GAME_HUBS ||--o{ POSTS : clusters
    AFFILIATE_PRODUCTS ||--o{ AFFILIATE_CLICKS : tracks
    POSTS ||--o{ AFFILIATE_CLICKS : generates

    CATEGORIES {
        uuid id PK
        text name UK
        text slug UK
        timestamptz created_at
    }

    SOURCES {
        uuid id PK
        text name
        text feed_url UK
        text website_url
        boolean is_active
        timestamptz created_at
    }

    POSTS {
        uuid id PK
        text title
        text slug UK
        text[] tldr
        text content
        text excerpt
        text cover_image_url
        text cover_image_alt
        text cover_source
        uuid category_id FK
        uuid source_id FK
        uuid game_hub_id FK
        text source_original_url
        text source_original_title
        jsonb game_metadata
        text community_sentiment
        vector(768) embedding
        boolean is_rumor
        integer reliability_score
        text rumor_warning
        text status
        integer views_count
        timestamptz published_at
        timestamptz created_at
        timestamptz updated_at
    }

    AFFILIATE_PRODUCTS {
        uuid id PK
        text title
        text category
        text[] keywords
        text store_name
        text affiliate_url
        text image_url
        numeric price_estimate
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    AFFILIATE_CLICKS {
        uuid id PK
        uuid product_id FK
        uuid post_id FK
        text referrer
        text user_agent
        timestamptz clicked_at
    }

    GAME_HUBS {
        uuid id PK
        text name
        text slug UK
        text[] aliases
        text developer
        text publisher
        text release_date
        text[] platforms
        integer metacritic_score
        text cover_image_url
        text banner_image_url
        text synopsis
        timestamptz created_at
        timestamptz updated_at
    }

    FREE_GAMES_HISTORY {
        uuid id PK
        text deal_id UK
        text title
        text platform
        text worth
        text giveaway_url
        text image_url
        timestamptz expires_at
        timestamptz posted_at
        timestamptz created_at
    }

    DISCORD_SETTINGS {
        text id PK
        boolean is_deals_enabled
        boolean is_news_enabled
        text deals_disabled_reason
        text news_disabled_reason
        text invite_url
        text deals_webhook_url
        text news_webhook_url
        timestamptz last_deals_dispatched_at
        text last_deals_dispatch_status
        text last_deals_dispatch_log
        timestamptz last_news_dispatched_at
        text last_news_dispatch_status
        text last_news_dispatch_log
        timestamptz created_at
        timestamptz updated_at
    }

    SOCIAL_SETTINGS {
        text id PK
        boolean is_twitter_enabled
        boolean is_telegram_enabled
        boolean is_instagram_enabled
        text twitter_disabled_reason
        text telegram_disabled_reason
        text instagram_disabled_reason
        text twitter_priority_mode
        integer twitter_min_reliability
        boolean twitter_allow_rumors
        text[] twitter_allowed_categories
        integer twitter_daily_limit
        integer twitter_daily_count
        text twitter_daily_count_date
        boolean twitter_auto_pause_enabled
        boolean twitter_include_url
        timestamptz last_twitter_dispatched_at
        text last_twitter_dispatch_status
        text last_twitter_dispatch_log
        timestamptz last_telegram_dispatched_at
        text last_telegram_dispatch_status
        text last_telegram_dispatch_log
        timestamptz last_instagram_dispatched_at
        text last_instagram_dispatch_status
        text last_instagram_dispatch_log
        timestamptz created_at
        timestamptz updated_at
    }

    AI_SYSTEM_LOGS {
        uuid id PK
        timestamptz created_at
        text service
        text action
        text level
        text status
        boolean task_completed
        text failure_reason_code
        text message
        text error_details
        jsonb metadata
        boolean is_retryable
        integer repeat_count
        timestamptz resolved_at
        text resolved_by
    }
```

---

## 2. Dicionário de Dados

### 2.1 Tabela `public.categories`

Armazena as plataformas e editorias do portal.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `name` | `TEXT` | `NOT NULL UNIQUE` | Nome legível (ex: *PlayStation*, *PC Gaming*) |
| `slug` | `TEXT` | `NOT NULL UNIQUE` | Slug amigável para rotas (ex: `playstation`, `pc-gaming`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Registro de criação |

---

### 2.2 Tabela `public.sources`

Armazena os canais e feeds RSS/Atom monitorados pelo pipeline automatizado, categorizados pelo sistema de autoridade Multi-Tier:
- **Tier 1 (Fontes Primárias & Lojas Oficiais)**: *PlayStation Blog*, *Xbox Wire*, *Nintendo Everything*, *Nintendo Life*, *Steam News*, *Games Press*.
- **Tier 2 (Jornalismo Internacional Especializado)**: *VGC (Video Games Chronicle)*, *Eurogamer*, *Gematsu*, *PC Gamer*, *Rock Paper Shotgun*, *Destructoid*, *GamesIndustry.biz*.
- **Tier 3 (Comunidades Auditadas com Moderação)**: *r/Games*, *r/GamingLeaksAndRumours*.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `name` | `TEXT` | `NOT NULL` | Nome do veículo (ex: *VGC*, *Steam News*, *r/Games*) |
| `feed_url` | `TEXT` | `NOT NULL UNIQUE` | URL do endpoint RSS/Atom |
| `website_url` | `TEXT` | `NULL` | Domínio raiz da fonte |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | Flag para pausar/ativar scraping no pipeline |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Data de cadastro da fonte |


---

### 2.3 Tabela `public.posts`

Entidade central contendo o conteúdo das matérias geradas e estruturadas por IA.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `title` | `TEXT` | `NOT NULL` | Título otimizado para CTR e SEO |
| `slug` | `TEXT` | `NOT NULL UNIQUE` | URL amigável única |
| `tldr` | `TEXT[]` | `NOT NULL DEFAULT '{}'::TEXT[]` | 3 a 4 bullet points resumindo a notícia |
| `content` | `TEXT` | `NOT NULL` | Conteúdo integral em Markdown rico |
| `excerpt` | `TEXT` | `NULL` | Meta description (150-160 caracteres) |
| `cover_image_url` | `TEXT` | `NULL` | Imagem destacada de capa |
| `cover_image_alt` | `TEXT` | `NULL` | Texto alternativo para acessibilidade e SEO |
| `cover_source` | `TEXT` | `NULL` (`CHECK`) | Origem verificada da capa: `'press_kit'`, `'rawg'`, `'steam'`, `'hub'`, `'ai_generated'`, `'fallback'` ou `'manual'` (migration `20261223000001`, indexada em `idx_posts_cover_source_published_at`) |
| `category_id` | `UUID` | `FK -> categories.id ON DELETE SET NULL` | Categoria primária |
| `source_id` | `UUID` | `FK -> sources.id ON DELETE SET NULL` | Fonte originária |
| `source_original_url` | `TEXT` | `NOT NULL` | URL original para conformidade E-E-A-T |
| `source_original_title` | `TEXT` | `NULL` | Título original capturado do feed |
| `game_metadata` | `JSONB` | `NOT NULL DEFAULT '{}'::JSONB` | Dados estruturados do jogo (ver esquema abaixo) |
| `community_sentiment` | `TEXT` | `NULL` | Reação pública resumida (Reddit/X/fóruns) |
| `embedding` | `vector(768)`| `NULL` | Vetor denso (Gemini `text-embedding-004`) |
| `is_rumor` | `BOOLEAN` | `NOT NULL DEFAULT false` | Flag indicando se a matéria é rumor, vazamento ou patente |
| `reliability_score` | `INTEGER` | `NOT NULL DEFAULT 5 CHECK (1 a 5)` | Escala de confiabilidade: 5 (anúncio oficial) a 1 (fórum anônimo) |
| `rumor_warning` | `TEXT` | `NULL` | Aviso explicativo e contextual gerado pelo agente de IA |
| `status` | `TEXT` | `NOT NULL DEFAULT 'published'` | `CHECK (status IN ('draft', 'published', 'archived'))` |
| `views_count` | `INTEGER` | `NOT NULL DEFAULT 0` | Contador de visualizações |
| `published_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Data de publicação visível |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Criação no banco |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Atualização (gerido via trigger automático) |

#### Estrutura do `game_metadata` (JSONB)
```json
{
  "game_name": "Ghost of Yōtei",
  "platforms": ["PlayStation 5"],
  "metacritic_score": null,
  "release_date": "2025-10-15",
  "developer": "Sucker Punch Productions",
  "publisher": "Sony Interactive Entertainment"
}
```

---

### 2.4 Tabela `public.affiliate_products` (Fase 3 - Afiliados)

Catálogo de produtos gamer monitorados para injeção contextual em notícias e exibição no card de recomendação final.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único do produto |
| `title` | `TEXT` | `NOT NULL` | Nome completo comercial do produto |
| `category` | `TEXT` | `NOT NULL CHECK ('Hardware', 'Console', 'PC', 'Jogo', 'Acessórios')` | Segmento gamer |
| `keywords` | `TEXT[]` | `NOT NULL DEFAULT '{}'::TEXT[]` | Palavras-chave para casamento contextual no Markdown |
| `store_name` | `TEXT` | `NOT NULL` | Loja parceira (ex: *Amazon Brasil*, *KaBuM!*, *Nuuvem*) |
| `affiliate_url` | `TEXT` | `NOT NULL` | URL de destino com tags de associado do portal |
| `image_url` | `TEXT` | `NOT NULL` | Imagem oficial do produto |
| `price_estimate` | `NUMERIC(10, 2)` | `NULL` | Preço de referência aproximado em BRL |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` | Flag para ativação/desativação imediata da oferta |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Data de cadastro |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Atualização cadastral (via trigger automático) |

---

### 2.5 Tabela `public.affiliate_clicks` (Fase 3 - Afiliados)

Registro analítico de redirecionamentos para mensuração de CTR, conversão por artigo e auditoria de tráfego.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único do evento de clique |
| `product_id` | `UUID` | `FK -> affiliate_products.id ON DELETE CASCADE` | Produto clicado |
| `post_id` | `UUID` | `FK -> posts.id ON DELETE SET NULL` | Notícia de onde partiu o clique (se aplicável) |
| `referrer` | `TEXT` | `NULL` | HTTP Referer de origem do usuário |
| `user_agent` | `TEXT` | `NULL` | Navegador e dispositivo do leitor |
| `clicked_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Carimbo de data/hora do redirecionamento |

---

### 2.6 Tabela `public.game_hubs` (Fase 4 - SEO de Cauda Longa)

Centrais e hubs permanentes de jogos para atração de tráfego orgânico perene e auto-clustering editorial de notícias.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único do hub |
| `name` | `TEXT` | `NOT NULL` | Nome oficial do título (ex: *Grand Theft Auto VI*) |
| `slug` | `TEXT` | `NOT NULL UNIQUE` | Slug da rota pública `/jogos/[slug]` |
| `aliases` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Sinônimos e termos de busca para matching |
| `developer` | `TEXT` | `NOT NULL` | Estúdio desenvolvedor |
| `publisher` | `TEXT` | `NOT NULL` | Editora/publicadora |
| `release_date` | `TEXT` | `NOT NULL` | Data ou janela de lançamento |
| `platforms` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Plataformas confirmadas |
| `metacritic_score`| `INTEGER` | `NULL` | Nota Metacritic oficial (0 a 100) |
| `cover_image_url` | `TEXT` | `NOT NULL` | URL da arte vertical da capa |
| `banner_image_url`| `TEXT` | `NOT NULL` | URL do banner horizontal panorâmico |
| `synopsis` | `TEXT` | `NOT NULL` | Sinopse rica do jogo |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Criação cadastral |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Atualização automática via trigger |

---

### 2.7 Tabela `public.free_games_history` (Fase 4 - Bot de Alertas Discord)

Histórico de ofertas de jogos 100% gratuitos disparadas no Discord para prevenção estrita de alertas duplicados.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único interno |
| `deal_id` | `TEXT` | `NOT NULL UNIQUE` | ID da promoção fornecido pela API externa (GamerPower) |
| `title` | `TEXT` | `NOT NULL` | Título higienizado do jogo gratuito |
| `platform` | `TEXT` | `NULL` | Plataformas elegíveis (ex: *PC, Steam*, *Epic Games Store*) |
| `worth` | `TEXT` | `NULL` | Valor comercial original antes da gratuidade (ex: *$24.99*) |
| `giveaway_url` | `TEXT` | `NULL` | Link direto para resgate da oferta na loja |
| `image_url` | `TEXT` | `NULL` | Imagem ou banner promocional do jogo em alta definição |
| `expires_at` | `TIMESTAMPTZ` | `NULL` | Data/hora estimada de encerramento da gratuidade |
| `posted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Data/hora de disparo bem-sucedido no Discord |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Registro de auditoria |

---

### 2.8 Tabela `public.discord_settings` (Fase 4 - Painel Administrativo do Discord)

Parâmetros globais de controle, chaves mestras e telemetria dos envios automatizados para o Discord.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY DEFAULT 'default'` | Registro único singleton de configuração |
| `is_deals_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false` | Chave mestre de envio de jogos grátis (inicia desabilitado) |
| `is_news_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false` | Chave mestre de envio de breaking news (inicia desabilitado) |
| `deals_disabled_reason` | `TEXT` | `NULL` | Justificativa administrativa para a pausa de jogos grátis |
| `news_disabled_reason` | `TEXT` | `NULL` | Justificativa administrativa para a pausa de breaking news |
| `invite_url` | `TEXT` | `NULL CHECK (discord_settings_invite_url_check)` | Override opcional do link público de convite do Discord editável em `/admin/discord` |
| `deals_webhook_url` | `TEXT` | `NULL` | Override opcional de webhook de promoções |
| `news_webhook_url` | `TEXT` | `NULL` | Override opcional de webhook de notícias |
| `last_deals_dispatched_at` | `TIMESTAMPTZ` | `NULL` | Data/hora do último ciclo de checagem/envio de deals |
| `last_deals_dispatch_status` | `TEXT` | `NOT NULL DEFAULT 'idle'` | Status da última execução: `idle`, `success`, `failed` ou `skipped` |
| `last_deals_dispatch_log` | `TEXT` | `NULL` | Resumo textual da última execução do bot de deals |
| `last_news_dispatched_at` | `TIMESTAMPTZ` | `NULL` | Data/hora do último alerta urgente de notícia disparado |
| `last_news_dispatch_status` | `TEXT` | `NOT NULL DEFAULT 'idle'` | Status do último disparo de breaking news |
| `last_news_dispatch_log` | `TEXT` | `NULL` | Resumo textual da última notícia urgente disparada |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Criação cadastral |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Atualização automática via trigger |

---

### 2.8.1 Tabela `public.social_settings` (Fases 2 e 4 - Painel Administrativo `/admin/redes`)

Parâmetros globais de controle, política editorial, teto diário, auto-pausa e telemetria de envios automatizados para X/Twitter, Telegram e Instagram Business.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY DEFAULT 'default'` | Registro único singleton de configuração |
| `is_twitter_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false` | Chave mestre de envio para o X (`false` = pausado/sem créditos) |
| `is_telegram_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | Chave mestre de envio para o Telegram |
| `is_instagram_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false` | Chave mestre de envio para o Instagram Business (Meta Graph API) |
| `twitter_disabled_reason` | `TEXT` | `DEFAULT 'Aguardando recarga de créditos no X Developer Portal'` | Justificativa de pausa ou motivo de auto-pausa do X |
| `telegram_disabled_reason` | `TEXT` | `NULL` | Justificativa administrativa da pausa no Telegram |
| `instagram_disabled_reason` | `TEXT` | `DEFAULT 'Aguardando configuração da Meta Graph API'` | Justificativa administrativa da pausa no Instagram |
| `twitter_priority_mode` | `TEXT` | `NOT NULL DEFAULT 'official_only' CHECK ('all', 'official_only', 'high_impact')` | Filtro editorial de prioridade de notícias enviadas ao X |
| `twitter_min_reliability` | `INTEGER` | `NOT NULL DEFAULT 4 CHECK (1 a 5)` | Nota mínima de confiabilidade exigida para postar no X |
| `twitter_allow_rumors` | `BOOLEAN` | `NOT NULL DEFAULT false` | Permite publicar rumores no X quando `twitter_priority_mode = 'all'` |
| `twitter_allowed_categories` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Lista de slugs de categorias permitidas no X (vazio = todas) |
| `twitter_daily_limit` | `INTEGER` | `NOT NULL DEFAULT 5 CHECK (0 a 200)` | Teto diário de tweets automáticos (`0` = ilimitado) |
| `twitter_daily_count` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (>= 0)` | Contagem de tweets automáticos enviados na data de referência |
| `twitter_daily_count_date` | `TEXT` | `NULL` | Data (`YYYY-MM-DD` em `America/Sao_Paulo`) da contagem diária |
| `twitter_auto_pause_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` | Desliga `is_twitter_enabled` automaticamente em HTTP 402/401/403 |
| `twitter_include_url` | `BOOLEAN` | `NOT NULL DEFAULT false` | Define envio com URL (`~US$ 0,20/post`) ou CTA sem link (`~US$ 0,015/post`) |
| `last_twitter_dispatched_at` | `TIMESTAMPTZ` | `NULL` | Data/hora do último disparo/tentativa no X |
| `last_twitter_dispatch_status` | `TEXT` | `NOT NULL DEFAULT 'idle'` | Status: `idle`, `success`, `failed` ou `skipped` |
| `last_twitter_dispatch_log` | `TEXT` | `NULL` | Resumo textual do último disparo no X |
| `last_telegram_dispatched_at` | `TIMESTAMPTZ` | `NULL` | Data/hora do último disparo no Telegram |
| `last_telegram_dispatch_status` | `TEXT` | `NOT NULL DEFAULT 'idle'` | Status: `idle`, `success`, `failed` ou `skipped` |
| `last_telegram_dispatch_log` | `TEXT` | `NULL` | Resumo textual do último disparo no Telegram |
| `last_instagram_dispatched_at` | `TIMESTAMPTZ` | `NULL` | Data/hora do último disparo no Instagram |
| `last_instagram_dispatch_status` | `TEXT` | `NOT NULL DEFAULT 'idle'` | Status: `idle`, `success`, `failed` ou `skipped` |
| `last_instagram_dispatch_log` | `TEXT` | `NULL` | Resumo textual do último disparo no Instagram |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Criação cadastral |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Atualização automática via trigger |

---

### 2.9 Tabela `public.ai_system_logs` (Fase 1 - Sistema Centralizado de Logs & Auditoria IA)

Tabela centralizada de telemetria, erros e auditoria dos motores de inteligência artificial, raspadores RSS e robôs de redes sociais.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador universal único do log |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Carimbo de data/hora do evento |
| `service` | `TEXT` | `NOT NULL` | Serviço/agente emissor (`ai_writer`, `ai_embedding`, `social_x`, etc.) |
| `action` | `TEXT` | `NOT NULL` | Ação executada (`article_rewrite`, `publish_post`, `vector_search`) |
| `level` | `TEXT` | `NOT NULL CHECK (level IN ('info', 'warn', 'error', 'critical'))` | Severidade do registro |
| `status` | `TEXT` | `NOT NULL CHECK (status IN ('success', 'failed', 'skipped', 'aborted', 'retry_exhausted'))` | Status de conclusão |
| `task_completed` | `BOOLEAN` | `NOT NULL DEFAULT false` | Flag essencial para rastrear se a tarefa esperada foi ou não concluída pela IA |
| `failure_reason_code` | `TEXT` | `NULL` | Código padronizado da causa-raiz (ex: `GEMINI_QUOTA_EXCEEDED`, `TWITTER_CREDITS_DEPLETED`) |
| `message` | `TEXT` | `NOT NULL` | Mensagem descritiva higienizada contra Log Injection (CWE-117) |
| `error_details` | `TEXT` | `NULL CHECK (char_length(error_details) <= 4000)` | Stack trace ou detalhes técnicos truncados e sem segredos (CWE-532) |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Metadados estruturados (URLs, tempos de resposta, parâmetros de modelo) |
| `is_retryable` | `BOOLEAN` | `NOT NULL DEFAULT false` | Indica se o erro é transitório e apto a repetição |
| `repeat_count` | `INTEGER` | `NOT NULL DEFAULT 1` | Contador para de-duplicação de erros repetidos no mesmo minuto |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | Data/hora em que um operador técnico marcou o incidente como solucionado |
| `resolved_by` | `TEXT` | `NULL` | Identificador do usuário/operador que solucionou a ocorrência |

---

### 2.10 Tabela `public.podcast_settings` (Boletim Diário em Podcast)

Parâmetros globais, chave mestre, vozes multi-speaker (`gemini-3.8-flash-tts`), metadados do feed `/podcast.xml` e telemetria do pipeline diário às 19:00 BRT.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY DEFAULT 'default'` | Registro único singleton de configuração |
| `is_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false` | Chave mestre que habilita ou pausa o cron diário do podcast |
| `disabled_reason` | `TEXT` | `NULL` | Motivo exibido nos logs quando `is_enabled = false` |
| `publish_mode` | `TEXT` | `NOT NULL DEFAULT 'published' CHECK ('published', 'draft')` | Publicação direta no RSS/Spotify ou retenção em rascunho |
| `auto_post_socials` | `BOOLEAN` | `NOT NULL DEFAULT true` | Ativa divulgação cruzada em Telegram, Discord, Facebook e X |
| `show_title` / `show_description` / `show_author` | `TEXT` | `NOT NULL` | Metadados editoriais emitidos no `<channel>` de `/podcast.xml` e `/podcast` |
| `owner_name` / `owner_email` | `TEXT` | `NOT NULL` | Proprietário emitido em `<itunes:owner>` para validação no Spotify for Creators |
| `cover_image_url` / `spotify_show_url` | `TEXT` | `NULL` | Capa quadrada `3000×3000` (fallback `/podcast-cover.jpg`) e URL pública do show no Spotify |
| `host_a_name` / `host_a_voice` / `host_b_name` / `host_b_voice` | `TEXT` | `NOT NULL` | Nomes e vozes Gemini TTS dos dois apresentadores (padrão: `Lucas`/`Puck`, `Maya`/`Kore`) |
| `min_articles` / `max_articles` / `target_duration_minutes` | `INTEGER` | `NOT NULL` | Limites da curadoria de 24h (padrão: 2 a 6 matérias, 7 min) |
| `last_generated_at` / `last_generation_status` / `last_generation_log` | `TIMESTAMPTZ` / `TEXT` | `NULL` / `'idle'` | Telemetria da última execução do pipeline (`idle`, `success`, `failed`, `skipped`) |

---

### 2.11 Tabela `public.podcast_episodes` (Boletim Diário em Podcast)

Acervo de episódios gerados e vinculados ao Cloudflare R2 e ao feed `/podcast.xml`.

| Coluna | Tipo | Modificadores | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único usado em `<guid isPermaLink="false">` |
| `episode_number` | `INTEGER` | `NOT NULL UNIQUE` | Número sequencial do episódio (`<itunes:episode>`) |
| `edition_date` | `DATE` | `NOT NULL UNIQUE` | Data da edição no fuso BRT (garante idempotência diária) |
| `title` / `slug` | `TEXT` | `NOT NULL` (`slug UNIQUE`) | Título editorial e rota canônica `/podcast/[slug]` |
| `summary` / `show_notes_markdown` | `TEXT` | `NOT NULL` | Resumo curto (SEO/RSS) e notas formatadas com links às matérias |
| `script_json` | `JSONB` | `NOT NULL DEFAULT '[]'` | Blocos e turnos multi-speaker gerados para auditoria |
| `source_post_ids` | `UUID[]` | `NOT NULL DEFAULT '{}'` | IDs das matérias de `public.posts` comentadas no episódio |
| `audio_url` / `audio_object_key` | `TEXT` | `NOT NULL` | URL pública HTTPS no Cloudflare R2 e chave imutável do objeto MP3 |
| `audio_size_bytes` / `duration_seconds` | `BIGINT` / `INTEGER` | `NOT NULL CHECK (> 0)` | Tamanho exato (via `HEAD` no R2) e duração exata (via `ffprobe`) |
| `cover_image_url` / `spotify_episode_url` | `TEXT` | `NULL` | Capa do episódio e link direto opcional no Spotify (`open.spotify.com/episode/...`) |
| `status` | `TEXT` | `NOT NULL DEFAULT 'published' CHECK ('draft', 'published', 'archived')` | Controle de visibilidade pública no site e no `/podcast.xml` |
| `published_at` / `tts_model` / `script_model` / `plays_count` | diversos | — | Carimbo de publicação, modelos Gemini utilizados e contador |

---

## 3. Estratégia de Indexação e Performance

| Nome do Índice | Tipo | Tabela / Colunas | Justificativa |
| :--- | :--- | :--- | :--- |
| `idx_posts_slug` | B-Tree | `posts(slug)` | Resolução de rotas dinâmicas `/noticias/[slug]` em $O(\log N)$ |
| `idx_posts_published_at_desc` | B-Tree | `posts(published_at DESC)` | Paginação e ordenação cronológica do feed inicial |
| `idx_posts_category_id` | B-Tree | `posts(category_id)` | Filtragem de notícias por categoria |
| `idx_posts_source_id` | B-Tree | `posts(source_id)` | Agrupamento e auditoria por veículo de origem |
| `idx_posts_is_rumor` | B-Tree | `posts(is_rumor)` | Filtragem rápida para listagens/exclusões de boatos |
| `idx_posts_reliability_score` | B-Tree | `posts(reliability_score)` | Auditoria editorial e ordenação por reputação de fonte |
| `idx_posts_status_published_at` | B-Tree Composto | `posts(status, published_at DESC)` | Garante index-only scans para queries públicas |
| `idx_posts_source_original_url` | B-Tree | `posts(source_original_url)` | Deduplicação determinística no n8n antes do embedding |
| `idx_posts_embedding_hnsw` | HNSW (`vector_cosine_ops`) | `posts(embedding)` | Busca por vizinhos mais próximos (ANN) com distância de cosseno |
| `idx_affiliate_products_is_active` | B-Tree | `affiliate_products(is_active)` | Busca instantânea de produtos disponíveis para injeção |
| `idx_affiliate_products_keywords` | GIN | `affiliate_products(keywords)` | Busca eficiente de correspondência em arrays de palavras-chave |
| `idx_affiliate_clicks_product_id` | B-Tree | `affiliate_clicks(product_id)` | Agrupamento de cliques por produto para dashboards |
| `idx_affiliate_clicks_post_id` | B-Tree | `affiliate_clicks(post_id)` | Métricas de conversão por artigo |
| `idx_affiliate_clicks_clicked_at` | B-Tree | `affiliate_clicks(clicked_at DESC)` | Análise temporal de conversão e relatórios |
| `idx_posts_game_hub_id` | B-Tree | `posts(game_hub_id)` | Associação rápida de matérias ao hub de jogo |
| `idx_posts_game_hub_published` | B-Tree Composto | `posts(game_hub_id, published_at DESC)` | Consulta instantânea da linha do tempo do hub |
| `idx_game_hubs_slug` | B-Tree | `game_hubs(slug)` | Resolução de rotas dinâmicas `/jogos/[slug]` |
| `idx_game_hubs_aliases` | GIN | `game_hubs(aliases)` | Matching ultrarrápido por array de termos |
| `idx_free_games_history_deal_id` | B-Tree Único | `free_games_history(deal_id)` | Checagem de duplicação de ofertas em tempo constante $O(1)$ |
| `idx_free_games_history_posted_at` | B-Tree | `free_games_history(posted_at DESC)` | Ordenação e relatórios temporais de ofertas |
| `idx_ai_logs_created_at` | B-Tree | `ai_system_logs(created_at DESC)` | Ordenação cronológica para o dashboard e consultas de auditoria |
| `idx_ai_logs_service_status` | B-Tree Composto | `ai_system_logs(service, level, status)` | Filtro rápido por módulo emissor, severidade e status |
| `idx_ai_logs_incomplete_tasks` | B-Tree Parcial | `ai_system_logs(created_at DESC) WHERE task_completed = false` | Índice crucial para localização instantânea de tarefas pendentes |
| `idx_ai_logs_failure_reason` | B-Tree Parcial | `ai_system_logs(failure_reason_code) WHERE failure_reason_code IS NOT NULL` | Agrupamento analítico e computação dos Top Erros nos KPIs |
| `idx_podcast_episodes_published` | B-Tree Composto | `podcast_episodes(status, published_at DESC)` | Listagem rápida de episódios publicados em `/podcast` e `/podcast.xml` |
| `idx_podcast_episodes_episode_number` | B-Tree | `podcast_episodes(episode_number DESC)` | Cálculo eficiente do próximo número sequencial de episódio |

### Por que HNSW em vez de IVFFlat?
1. **Sem necessidade de retreino:** O IVFFlat necessita que a tabela já contenha centenas de registros para construir listas de Voronoi eficazes e perde precisão conforme novos dados entram sem `REINDEX`.
2. **Alta Precisão (Recall):** HNSW (`m = 16, ef_construction = 64`) oferece recall superior a 95% para buscas de deduplicação semântica mesmo em tabelas em crescimento contínuo.

---

## 4. Deduplicação Semântica com IA (`match_recent_articles`)

A função RPC `public.match_recent_articles` compara o embedding da notícia recém-capturada com o acervo publicado nas últimas `hours_limit` horas (ex: 48h):

```sql
CREATE OR REPLACE FUNCTION public.match_recent_articles(
    query_embedding vector(768),
    match_threshold float DEFAULT 0.82,
    hours_limit int DEFAULT 48
)
RETURNS TABLE (
    id UUID,
    title TEXT,
    slug TEXT,
    similarity FLOAT,
    published_at TIMESTAMPTZ,
    source_original_url TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT
        p.id,
        p.title,
        p.slug,
        (1 - (p.embedding <=> query_embedding))::FLOAT AS similarity,
        p.published_at,
        p.source_original_url
    FROM public.posts p
    WHERE p.published_at >= (now() - (hours_limit || ' hours')::INTERVAL)
      AND p.embedding IS NOT NULL
      AND (1 - (p.embedding <=> query_embedding)) >= match_threshold
    ORDER BY similarity DESC;
END;
$$;
```

### Como chamar via Supabase Client (Javascript/TypeScript)
```typescript
const { data: matches, error } = await supabase.rpc('match_recent_articles', {
  query_embedding: geminiEmbeddingVector, // Array de 768 floats
  match_threshold: 0.82,
  hours_limit: 48
});

if (matches && matches.length > 0) {
  console.log(`Notícia duplicada encontrada! Similaridade: ${matches[0].similarity}`);
  // Aborta inserção ou enriquece o post existente
}
```

---

### 4.2 Função RPC de Faxina / Retenção de Logs (`purge_old_system_logs`)

Para prevenir inchaço de tabela (*bloat*) e controlar custos de armazenamento, a função RPC `public.purge_old_system_logs` remove de forma segura registros de telemetria mais antigos que a janela estipulada (padrão 30 dias):

```sql
CREATE OR REPLACE FUNCTION public.purge_old_system_logs(days_to_keep INT DEFAULT 30)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    deleted_count INT;
BEGIN
    IF days_to_keep < 1 THEN
        RAISE EXCEPTION 'days_to_keep deve ser maior ou igual a 1';
    END IF;

    DELETE FROM public.ai_system_logs
    WHERE created_at < (now() - (days_to_keep || ' days')::INTERVAL);

    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$;
```

#### Como chamar via Supabase Client (TypeScript)
```typescript
const { data: deletedCount, error } = await supabase.rpc('purge_old_system_logs', {
  days_to_keep: 30
});

if (!error) {
  console.log(`Logs antigos expurgados com sucesso. Linhas deletadas: ${deletedCount}`);
}
```

---

### 4.3 Função RPC de Incremento Atômico de Visualizações (`increment_post_views`)

Criada pela migration `20261211000001_increment_post_views_rpc.sql`, permite contabilizar leituras de matérias publicadas em `public.posts` sem condições de corrida e sem invalidar o cache ISR/CDN das páginas públicas:

```sql
CREATE OR REPLACE FUNCTION public.increment_post_views(post_slug TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.posts
  SET views_count = COALESCE(views_count, 0) + 1
  WHERE slug = post_slug
    AND status = 'published';
END;
$$;

REVOKE ALL ON FUNCTION public.increment_post_views(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_post_views(TEXT) TO service_role;
```

- **Chamada exclusiva no servidor**: Invocada via `createAdminClient()` no Route Handler `POST /api/posts/[slug]/view`.

---

### 4.4 Função RPC Pública de Convite do Discord (`get_discord_public_invite`)

Criada pela migration `20261215000001_discord_invite_url.sql`, permite que clientes públicos (`anon` / `authenticated`) ou o servidor Next.js leiam exclusivamente o link público de convite (`invite_url`) sem relaxar a blindagem RLS de `public.discord_settings` (que protege os webhooks administrativos):

```sql
CREATE OR REPLACE FUNCTION public.get_discord_public_invite()
RETURNS TABLE (
    invite_url TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT invite_url
    FROM public.discord_settings
    WHERE id = 'default'
    LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_discord_public_invite() TO anon, authenticated, service_role;
```

---

## 5. Políticas de Segurança (Row Level Security - RLS)

Todas as tabelas possuem `ENABLE ROW LEVEL SECURITY`.

1. **`public.categories`**:
   - `SELECT`: Liberado para perfis `anon` e `authenticated` (leitura pública para renderização do site).
   - `ALL`: Restrito a `service_role` (inserção e alteração via scripts e pipeline).
2. **`public.sources`**:
   - `SELECT`: Liberado para `anon` e `authenticated` apenas quando `is_active = true`.
   - `ALL`: Restrito a `service_role`.
3. **`public.posts`**:
   - `SELECT`: Liberado para `anon` e `authenticated` **estritamente onde `status = 'published'`**. Rascunhos (`draft`) e arquivados (`archived`) são invisíveis publicamente.
   - `ALL`: Restrito a `service_role` (usado com chave secreta no n8n para CRUD completo).
4. **`public.affiliate_products`** (Fase 3):
   - `SELECT`: Liberado para `anon` e `authenticated` onde `is_active = true`.
   - `ALL`: Restrito a `service_role` (para gerenciamento seguro de links e comissões).
5. **`public.affiliate_clicks`** (Fase 3 + Hardening `20261213000002`):
   - `REVOKE ALL ON TABLE public.affiliate_clicks FROM PUBLIC, anon, authenticated`.
   - `INSERT` e `SELECT`: Restritos exclusivamente a `service_role` (os cliques são registrados apenas pelo backend em `/api/out/*` após rate limiting e filtro anti-prefetch/bot, impedindo click fraud direto pela `anon_key`).
6. **`public.free_games_history`** (Fase 4):
   - `SELECT`: Liberado para `anon` e `authenticated` (permite leitura pública para feeds ou widgets comunitários).
   - `ALL`: Restrito a `service_role` (apenas bots autorizados inserem ou alteram o histórico).
7. **`public.discord_settings`** (Fase 4 + Hardening `20260922000001` + `20261215000001`):
   - `SELECT` e `ALL`: Restritos exclusivamente a `service_role` (protege webhooks administrativos `deals_webhook_url` / `news_webhook_url` e chaves mestras contra leitura ou alteração indevida pela API REST pública).
   - Leitura pública do link de convite (`invite_url`): Exposta de forma isolada pela RPC `SECURITY DEFINER` `public.get_discord_public_invite()` sem expor nenhuma outra coluna da tabela.
8. **`public.ai_system_logs`** (Fase 1 - Sistema Centralizado de Logs & Auditoria IA):
   - `REVOKE ALL`: Permissões públicas (`anon`) e de usuários logados (`authenticated`) são expressamente revogadas para evitar vazamento de telemetria de produção (CWE-284).
   - `ALL`: Restrito com política RLS exclusiva para `service_role`.
   - RPC `purge_old_system_logs`: Execução restrita a `service_role` com `SECURITY DEFINER`.
9. **`public.newsletter_subscribers`** (Fase 3 + Double Opt-In + Hardening `20261213000003`):
   - `REVOKE ALL ON TABLE public.newsletter_subscribers FROM PUBLIC, anon, authenticated`.
   - `SELECT` e `ALL`: Restritos exclusivamente a `service_role` (impedindo bypass de Double Opt-In, Honeypot e Rate Limit via `anon_key` pública).
   - Defaults da tabela: `is_active = false` e `status = 'pending'`.
10. **`public.social_settings`** (Fase 2 + Hardening `20260922000001` + `20261215000002`):
   - `SELECT` e `ALL`: Restritos exclusivamente a `service_role` (protege telemetria de envios, motivos de pausa e política editorial contra leitura ou alteração pela `anon_key` pública; aplica *fail-closed* em `getSocialSettingsAdmin()` caso `SUPABASE_SERVICE_ROLE_KEY` esteja ausente).
11. **`public.podcast_settings`** (`20261219000001`):
   - `REVOKE ALL` de `anon` e `authenticated`; acesso exclusivo via `service_role` com fallback *fail-closed* em `getPodcastSettingsAdmin()`.
12. **`public.podcast_episodes`** (`20261219000001`):
   - `SELECT`: Liberado para `anon` e `authenticated` **estritamente onde `status = 'published'`**. Escrita (`INSERT`, `UPDATE`, `DELETE`) revogada de clientes públicos e restrita a `service_role`.

---

## 6. Histórico de Migrações do Supabase (`supabase/migrations/`)

| Arquivo | Propósito |
| :--- | :--- |
| `20260912000001_initial_schema.sql` | Schema inicial (tabelas `categories`, `sources`, `posts`, extensão `vector` e RPC `match_recent_articles`). |
| `20260912000002_fact_checking_reliability.sql` | Fact-checking & confiabilidade (`is_rumor`, `reliability_score`, `rumor_warning`). |
| `20260914000001_add_gamesindustry_feed.sql` | Cadastro inicial da fonte oficial GamesIndustry.biz. |
| `20260914000002_affiliate_system.sql` | Módulo de afiliados (`affiliate_products` e `affiliate_clicks`). |
| `20260916000001_newsletter_subscribers.sql` | Tabela de assinantes da newsletter com verificação e opt-out. |
| `20260916000002_game_hubs.sql` | Hubs permanentes de jogos (`game_hubs` e foreign key em `posts`). |
| `20260916000003_newsletter_settings.sql` | Configurações operacionais e controle de despacho da newsletter. |
| `20260916000004_free_games_history.sql` | Histórico e deduplicação de promoções da GamerPower API. |
| `20260916000005_discord_settings.sql` | Configurações do bot de Discord para breaking news e alertas de jogos grátis. |
| `20260920000001_social_settings.sql` | Chaves e credenciais para distribuição social automatizada. |
| `20260920000002_multi_tier_sources.sql` | Inserção e atualização idempotente (`UPSERT`) das 15 fontes homologadas Multi-Tier e categorias padrão. |
| `20260922000001_harden_admin_settings_rls.sql` | Endurecimento de RLS nas tabelas administrativas (`newsletter_settings`, `discord_settings`, `social_settings`). |
| `20260923000001_ai_system_logs.sql` | Tabela centralizada `ai_system_logs`, índices parciais para tarefas incompletas, RLS restrito a `service_role` e RPC `purge_old_system_logs`. |
| `20260926000001_gemini_api_keys.sql` | Tabela `gemini_api_keys` para gerenciamento e failover do pool de chaves da API Gemini com RLS restrito a `service_role`. |
| `20260928000001_eurogamer_dedup_and_instagram_settings.sql` | Consolida a URL canônica do feed Eurogamer e adiciona colunas de controle e telemetria do Instagram (`is_instagram_enabled`, `instagram_disabled_reason`, `last_instagram_*`) em `social_settings`. |
| `20261211000001_increment_post_views_rpc.sql` | Função RPC atômica `increment_post_views(post_slug TEXT)` com `SECURITY DEFINER` e acesso restrito a `service_role`. |
| `20261213000001_newsletter_double_opt_in.sql` | Suporte a Double Opt-In em `newsletter_subscribers` (`status`, `confirmed_at`, `confirmation_sent_at`) e remetente padrão. |
| `20261213000002_harden_affiliate_clicks_rls.sql` | Revoga `PUBLIC`/`anon`/`authenticated` e restringe `INSERT`/`SELECT` em `affiliate_clicks` exclusivamente para `service_role`. |
| `20261213000003_harden_newsletter_subscribers_rls.sql` | Revoga `INSERT` público (`anon`/`authenticated`) em `newsletter_subscribers`, restringe todo acesso a `service_role` e ajusta defaults para `is_active = false` e `status = 'pending'`. |
| `20261213000004_metrics_aggregation_rpcs.sql` | Cria RPCs SQL `get_posts_metrics_summary()` e `get_affiliate_clicks_summary()` (`SECURITY DEFINER`, restritas a `service_role`) para agregação B2B sem truncamento em memória. |
| `20261215000001_discord_invite_url.sql` | Adiciona a coluna `invite_url` (com constraint `CHECK` para URLs oficiais do Discord) em `discord_settings` e cria a RPC pública `SECURITY DEFINER` `get_discord_public_invite()`. |
| `20261215000002_twitter_controls_and_autopause.sql` | Adiciona colunas de filtro de prioridade (`twitter_priority_mode`, `twitter_min_reliability`, `twitter_allow_rumors`, `twitter_allowed_categories`), teto diário (`twitter_daily_limit`, `twitter_daily_count`, `twitter_daily_count_date`), auto-pausa (`twitter_auto_pause_enabled`) e opção de URL (`twitter_include_url`) em `social_settings`. |
| `20261216000001_social_facebook_and_reddit.sql` | Adiciona colunas de controle e telemetria para Facebook Page e Reddit em `social_settings`. *(Nota: o canal Reddit foi posteriormente removido de `/admin/redes` e da aplicação; as colunas `*_reddit_*` permanecem inativas/legadas no banco sem DDL destrutivo.)* |
| `20261218000001_update_ign_games_feed.sql` | Atualiza a URL oficial do feed IGN Games na tabela `sources`. |
| `20261219000001_podcast_system.sql` | Cria as tabelas `podcast_settings` (restrita a `service_role`) e `podcast_episodes` (leitura pública apenas de `published`, `UNIQUE (edition_date)`), índices e políticas RLS para o Boletim Diário em Podcast. |
| `20261223000001_editorial_covers_and_image_keys.sql` | Adiciona `supports_image_generation BOOLEAN NOT NULL DEFAULT false` (com índice parcial `idx_gemini_api_keys_image_enabled`) em `gemini_api_keys` para isolamento Paid Tier do Nano Banana e `cover_source TEXT` (com constraint `posts_cover_source_check` e índice `idx_posts_cover_source_published_at`) em `posts`. |
| `20261223000002_migrate_domain_to_madebyaigames_work.sql` | Migração idempotente de domínio (`madebyai.work` → `madebyaigames.work`): atualiza o `DEFAULT` e registros de `newsletter_settings.sender_email` para `@madebyaigames.work` e reescreve URLs legadas (`://madebyai.work`, `.madebyai.work`) em `posts`, `podcast_episodes`, `podcast_settings` e `game_hubs`. |
