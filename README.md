# Made By AI Games 🎮🤖

Portal moderno de notícias gamer gerenciado por agentes de IA com curadoria, sumarização em 30 segundos (TL;DR), análise de repercussão pública e conformidade E-E-A-T.

---

## 🌐 Comunidade & Redes Sociais Oficiais

- **X (Twitter)**: [@MadeByAiGames](https://x.com/MadeByAiGames) — Breaking news e cobertura em tempo real.
- **Discord**: [Comunidade VIP & Jogos Grátis](https://discord.gg/9DuYpkecY9) — Alertas de ofertas 100% free e bate-papo.
- **YouTube**: [@madebyaigames](https://www.youtube.com/@madebyaigames) — Vídeos, trailers e análises sintetizadas.
- **Telegram**: [@MadeByAiGames](https://t.me/MadeByAiGames) — Notificações urgentes no smartphone.
- **Instagram**: [@madebyaigames](https://www.instagram.com/madebyaigames/) — Reels e destaques visuais.
- **Facebook**: [@madebyaigames](https://www.facebook.com/madebyaigames/) — Notícias e discussões na página oficial.
- **Spotify Podcast**: [Boletim Diário](/podcast) — Resumo diário em áudio via RSS (`/podcast.xml`) e player próprio no portal.

---

## ⚡ Stack Tecnológica

- **Framework**: [Next.js 15+](https://nextjs.org/) (App Router, React 19, TypeScript estrito)
- **Estilização**: [Tailwind CSS](https://tailwindcss.com/) com paleta gamer escura profunda e acentos em roxo neon (`#8b5cf6`) e ciano (`#06b6d4`)
- **Tema**: [next-themes](https://github.com/pacocoursey/next-themes) (Dark Mode gamer padrão com alternância fluida)
- **Ícones**: [Lucide React](https://lucide.dev/)
- **Datas**: [date-fns](https://date-fns.org/) com formatação amigável em português (`pt-BR`)
- **Banco de Dados**: [Supabase](https://supabase.com/) (PostgreSQL 15+ com extensões `vector` HNSW e RLS)
- **Automação & IA**: TypeScript Autônomo + GitHub Actions (Cron notícias 4h/4h, Podcast diário 19:00 BRT e Backfill manual de capas) + Google Gemini (`gemini-embedding-001` / `gemini-embedding-2`, `gemini-3.8-flash`, `gemini-3.8-flash-tts` e Nano Banana 2.1 `gemini-nano-banana-2.1` / `gemini-3.1-flash-lite-image`)
- **Mídia & Armazenamento (Podcast + Capas IA)**: `ffmpeg` (MP3 CBR 128 kbps `-16 LUFS`), `sharp` (JPEG sRGB `>= 1200px`) + **Cloudflare R2** (`@aws-sdk/client-s3`) + Feed RSS 2.0 `/podcast.xml` compatível com Spotify for Creators

---

## 🚀 Como Executar o Projeto Localmente

### 1. Instalação das Dependências

Certifique-se de ter o Node.js v18+ (recomendado v20+) instalado:

```bash
npm install
```

### 2. Configuração das Variáveis de Ambiente

Copie o arquivo `.env.example` para `.env.local`:

```bash
cp .env.example .env.local
```

Preencha com suas credenciais do Supabase (opcional para testes locais — a aplicação conta com dados demonstrativos de alta fidelidade integrados):

```env
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-chave-anon-publica
REVALIDATION_SECRET=aigameportal_super_secret_token_2026
NEXT_PUBLIC_SITE_URL=https://madebyaigames.work
```

### 3. Executando o Servidor de Desenvolvimento

```bash
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000) no seu navegador para visualizar o portal.

### 4. Build de Produção

Para validar a compilação estática (SSG) e verificar a performance:

```bash
npm run build
npm run start
```

---

## 🏛️ Estrutura de Rotas e Páginas

- `/` (`app/(editorial)/page.tsx`): **Homepage** com seção Hero em destaque (página 1), Grid de Últimas Notícias com paginação canônica (`/pagina/N`), badges de categoria e TL;DR rápido, além de Sidebar com ranking de Mais Lidas e radar de sentimento da comunidade.
- `/jogos` (`app/(editorial)/jogos/page.tsx`): **Diretório de Hubs de Jogos**, vitrine com filtros, notas Metacritic e total de matérias publicadas por franquia.
- `/jogos/[slug]` (`app/(editorial)/jogos/[slug]/page.tsx`): **Central do Jogo Permanente** com Hero widescreen, Ficha Técnica oficial, Linha do Tempo de matérias, box de Afiliados Onde Comprar e Schema.org `VideoGame`.
- `/noticias/[slug]` (`app/(editorial)/noticias/[slug]/page.tsx`): **Página da Matéria** com cabeçalho editorial, Box TL;DR (30s), Ficha Técnica do jogo com nota Metacritic colorida, conteúdo em prosa rica, box de sentimento Reddit/X, Atribuição E-E-A-T com link canônico e metatags JSON-LD `NewsArticle`.
- `/podcast` (`app/(editorial)/podcast/page.tsx`): **Página do Podcast Diário**, hero com último episódio no player HTML5 próprio, links Spotify/RSS, aviso de transparência IA, grade de episódios anteriores e JSON-LD `PodcastSeries` (`noindex` automático se sem episódios).
- `/podcast/[slug]` (`app/(editorial)/podcast/[slug]/page.tsx`): **Página do Episódio**, player HTML5 completo, show notes em Markdown sanitizado, lista das matérias comentadas e JSON-LD `PodcastEpisode`.
- `/podcast.xml` (`app/podcast.xml/route.ts`): **Feed RSS 2.0 de Podcast** com tags `itunes:*` e `<enclosure>` apontando para o Cloudflare R2 para sincronização automática no Spotify for Creators.
- `/categoria/[slug]` (`app/(editorial)/categoria/[slug]/page.tsx`): **Feed por Categoria** (PlayStation, Xbox, Nintendo, PC Gaming, Hardware, Indústria, Geral) com grid responsivo, paginação e `noindex` automático se a categoria estiver vazia.
- `/sobre` (`app/(editorial)/sobre/page.tsx`): **Sobre Nós**, apresentando a missão editorial para o público brasileiro, supervisão humana, independência comercial (AdSense e afiliados) e JSON-LD `AboutPage`.
- `/contato` (`app/(editorial)/contato/page.tsx`): **Contato**, canais diretos para Redação/Correções (SLA 2 dias úteis), Direitos Autorais (DMCA), Privacidade (LGPD) e Imprensa/Parcerias com cópia acessível de e-mail e JSON-LD `ContactPage`.
- `/transparencia-editorial` (`app/(editorial)/transparencia-editorial/page.tsx`): **Transparência Editorial**, detalhando expediente, supervisão humana, processo jornalístico, fontes acompanhadas e contato de retificação.
- `/privacidade` (`app/(editorial)/privacidade/page.tsx`): **Política de Privacidade (LGPD)** com divulgação obrigatória do Google AdSense, links oficiais de opt-out/controle do Google, Google Consent Mode v2 e tabela de cookies.
- `/termos` (`app/(editorial)/termos/page.tsx`): **Termos de Uso**, governança editorial humana/IA, publicidade programática, links afiliados, procedimento DMCA e legislação brasileira.
- `/ads.txt` (`public/ads.txt`): **Declaração IAB Tech Lab / Google AdSense** (`pub-5055819087281911`) servida com `Content-Type: text/plain; charset=utf-8` e cache controlado.
- **Isolamento AdSense & Consent Mode v2** (`app/layout.tsx` + `app/(editorial)/layout.tsx` + `lib/config/adsense.ts` + `lib/config/consent.ts`): metatag `google-adsense-account` (`ca-pub-5055819087281911` validado estritamente) e bootstrap síncrono do Google Consent Mode v2 no layout raiz; `adsbygoogle.js` restrito exclusivamente ao Route Group `app/(editorial)/` (excluindo `/admin/*`, `/busca`, `/newsletter/*` e `404`/`error`).
- `/admin/materias` (`app/admin/materias/page.tsx`): **Revisão Editorial & Capas**, aprovação/arquivamento, edição de título/TL;DR/Markdown, preview e troca de capa editorial (URL validada, busca gratuita de artwork oficial RAWG/Steam e geração sob demanda via Nano Banana 2.1 no R2).
- `/admin/chaves-ia` (`app/admin/chaves-ia/page.tsx`): **Pool de Chaves Gemini**, rotação Priority-Tiered Round-Robin, criptografia AES-256-GCM opt-in, ping de latência, reset de cooldown e isolamento de chaves Paid Tier (`supports_image_generation`) para o Nano Banana.
- `/admin/metricas` (`app/admin/metricas/page.tsx`): **Painel de Métricas B2B & Patrocínio**, visualização de KPIs comerciais (Página 5 do plano), CAC de IA, distribuição por plataforma e gerador de Pitch Deck para marcas.
- `/admin/afiliados` (`app/admin/afiliados/page.tsx`): **Painel de Afiliados**, gestão de produtos parceiros e métricas de cliques.
- `/admin/newsletter` (`app/admin/newsletter/page.tsx`): **Painel da Newsletter**, controle de ativação/pausa de envios, diagnóstico Resend e gestão de inscritos.
- `/admin/discord` (`app/admin/discord/page.tsx`): **Painel do Discord**, gestão do link público de convite (com validação ao vivo), controle de ativação/pausa de envios (jogos grátis e breaking news), diagnóstico de webhooks e histórico de alertas.
- `/admin/podcast` (`app/admin/podcast/page.tsx`): **Painel do Podcast**, chave mestre do boletim diário (19:00 BRT), modo `published`/`draft`, cross-post automático, vozes multi-speaker (`gemini-3.8-flash-tts`), status Cloudflare R2, URL do show no Spotify e gestão de episódios.
- `/admin/redes` (`app/admin/redes/page.tsx`): **Painel de Redes Sociais**, controle de disparo para X/Twitter, Telegram, Instagram Business e Facebook com filtro de prioridade editorial, teto diário (BRT), auto-pausa em falhas fatais (`HTTP 402/401/403`), validação de placeholders (`resolveTwitterCredentials`), seletor Com URL vs. Sem URL (economia de créditos) e testes manuais.
- `/admin/logs` (`app/admin/logs/page.tsx`): **Central de Logs & Auditoria de IA**, telemetria de agentes, triagem de tarefas não concluídas pela IA (`task_completed = false`), análise de causas-raiz e expurgo de retenção.
- `/api/metrics/summary` (`app/api/metrics/summary/route.ts`): **Rota de Telemetria Interna Protegida** (Fase 7), acesso restrito a administradores (HMAC/Cookie/x-admin-key), rate limiting contra DoS e dados confidenciais consolidados.
- `/api/metrics/public` (`app/api/metrics/public/route.ts`): **Endpoint de Métricas Públicas Sanitizadas** (Fase 7), com cache no Edge/CDN para contadores gerais (posts e plataformas).
- `/api/posts/[slug]/view` (`app/api/posts/[slug]/view/route.ts`): **Endpoint de Contagem de Visualizações** compatível com ISR/Edge Caching (com filtro de bots, rate limit 1 req/300s por IP+slug e RPC atômica `increment_post_views`).
- `/api/revalidate` (`app/api/revalidate/route.ts`): **Endpoint de Revalidação Incremental sob Demanda (ISR)** acionado pelo pipeline autônomo ou por **Supabase Database Webhooks** para invalidar imediatamente matérias, `/`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, `/podcast`, `/podcast/[slug]`, `/podcast.xml`, categorias e hubs.
- `/feed.xml` (`app/feed.xml/route.ts`): **Feed RSS 2.0 Oficial** com as 50 matérias mais recentes, capa em alta resolução, TL;DR e link para fonte original.
- `/news-sitemap.xml` (`app/news-sitemap.xml/route.ts`): **Google News Sitemap (48h)** com `<news:language>pt</news:language>` e fuso `-03:00`.

---

## 🎮 Hubs de Jogos Permanentes & SEO de Cauda Longa (Fase 4)

Para capturar tráfego orgânico perene de jogadores buscando pelas suas franquias favoritas (ex: *GTA VI*, *Monster Hunter Wilds*, *Elden Ring*):

- **Auto-Clustering de Tópicos (`lib/services/hub-matcher.ts`)**: Analisa títulos e conteúdo contra listas de aliases de jogos cadastrados com suporte a word boundaries e normalização fonética.
- **Sugestão Inteligente com Gemini**: Se uma notícia abordar um lançamento de grande porte ainda sem Hub, o agente Gemini Flash sugere a ficha técnica estruturada e pode auto-criar a central no Supabase.
- **Schema.org VideoGame & BreadcrumbList**: Emissão de metadados ricos para indexação no Google com nota Metacritic, desenvolvedor, plataformas e janela de lançamento.
- **Monetização Onde Comprar**: Vitrine contextual de produtos afiliados (jogos base, DLCs, consoles) com tags oficiais de parceiros.

---

## 🤖 Automação de Ingestão de Notícias Gamer (Cron)

O portal utiliza um pipeline TypeScript autônomo executado a cada 4 horas (`0 */4 * * *`) via **GitHub Actions** (`.github/workflows/cron-sync-news.yml`):

1. **Leitura Multi-Tier de 15 Feeds RSS/Atom (Mais Recentes Primeiro)**:
   - Ordena os itens por data de publicação (`getFeedItemTimestamp`) antes de fatiar o lote.
   - **Tier 1 (Oficiais & Lojas)**: PlayStation Blog, Xbox Wire, Nintendo Everything, Nintendo Life, Steam News (Valve) e Games Press.
   - **Tier 2 (Jornalismo Internacional)**: VGC, Eurogamer, Gematsu, PC Gamer, Rock Paper Shotgun, Destructoid e GamesIndustry.biz.
   - **Tier 3 (Comunidades Moderadas)**: r/Games e r/GamingLeaksAndRumours (com resolução de links externos e marcação obrigatória de rumor).
   *(Nota: Veículos de mídia brasileira foram expressamente desconsiderados por critérios de confiabilidade).*
2. **Pipeline Híbrido de Capas Editoriais em 5 Camadas (`lib/services/cover-resolver.ts` + `ai-cover-generator.ts`)**: Bloqueia hotlinks de imprensa terceira (`THIRD_PARTY_PRESS_IMAGE_HOSTS`) e resolve capas na ordem: (1) Press Kit oficial (`>= 1200px`, segunda chance `>= 800px`) → (2) Artwork oficial RAWG/Steam com expansão de siglas (`KOTOR`, `GTA`, `RE`, `FF`…) e remoção de sufixos (`Remake`, `DLC`…) → (3) Artwork do Game Hub → (4) Arte conceitual exclusiva via **Nano Banana 2.1** (`gemini-nano-banana-2.1`, 1K `1376×768` sRGB JPEG hospedada no Cloudflare R2, com chave Paid Tier isolada e cota diária BRT `MAX_AI_COVERS_PER_DAY`) → (5) Banco curado de **48 capas gamer** anti-repetição (zero fotos corporativas). Na página da matéria, capas geradas por IA exibem legenda discreta de transparência.
3. **Deduplicação Semântica com pgvector**: Embeddings `gemini-embedding-001` / `text-embedding-004` (768d) e RPC `match_recent_articles` (similaridade >= 0.82 em 48h).
4. **Redação, Profundidade Editorial & SEO Discover (Gemini Flash)**: Temperatura 0.2, meta de **450 a 650 palavras** (5 a 8 parágrafos + seção H2 dedicada ao impacto no Brasil: PT-BR, BRT, lojas locais), títulos entre 55 e 70 caracteres sem prefixos como `RUMOR:` (`sanitizeDiscoverTitle`), TL;DR, tabela limpa (`"—"` quando sem confirmação), sanitização de `game_metadata` (`[]` / `""`) e **gate de profundidade (`MIN_ARTICLE_WORD_COUNT=400`)** com 1 retry automático de expansão; matérias que ainda ficarem curtas são salvas automaticamente como `draft` para revisão humana.
5. **Enriquecimento Estruturado via APIs (`lib/services/game-enricher.ts`)**: Sanitiza placeholders iniciais e valida estúdio desenvolvedor, publicadora, datas de lançamento e notas consolidadas do Metacritic/OpenCritic via RAWG Video Games Database e OpenCritic.
6. **Persistência no Supabase**: Gravação na tabela `posts` com status efetivo (`published` ou `draft` quando retida pelo `PUBLISH_MODE` ou pelo gate de profundidade) e auto-associação com Game Hubs.
7. **Revalidação ISR On-Demand**: Chamada `POST` autenticada via header `x-revalidate-secret` ao endpoint `/api/revalidate`.

### Como rodar a sincronização ou backfill retroativo de capas manualmente:

```bash
# Ingestão de novas notícias
npm run sync:news

# Simulação de backfill retroativo de capas (sem escrita e sem custo de IA)
npm run backfill:covers -- --dry-run --limit=30 --include-hubs

# Fase 1 gratuita do backfill (artworks oficiais RAWG/Steam/Hub + banco gamer curado)
npm run backfill:covers -- --skip-ai --limit=200 --include-hubs
```

---

## 🔄 Revalidação Sob Demanda (ISR Endpoint & Supabase Webhook)

Quando uma nova notícia for inserida ou atualizada no Supabase, o pipeline ou um **Supabase Database Webhook** dispara a revalidação imediata:

```http
POST https://madebyaigames.work/api/revalidate
x-revalidate-secret: SEU_SEGREDO
Content-Type: application/json

{
  "slug": "diablo-5-anuncio-blizzcon-2026",
  "categorySlug": "pc-gaming",
  "hubSlug": "diablo-5"
}
```

Entradas suportadas (via JSON body, Query String ou payload nativo de **Supabase Database Webhook** `INSERT`/`UPDATE`/`DELETE` em `posts` e `game_hubs`):
- Autenticação: header `x-revalidate-secret` (recomendado), `Authorization: Bearer <token>` ou query `?secret=...` (legado) validados com `REVALIDATION_SECRET` / `REVALIDATE_SECRET`.
- `slug` (ou `record.slug`): revalida `/noticias/{slug}`, `/`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, categorias e hubs relacionados.
- `podcastSlug` (ou `table: "podcast_episodes"`): revalida `/podcast`, `/podcast/{podcastSlug}`, `/podcast.xml`, `/sitemap.xml` e `/`.
- `path`: caminho arbitrário a ser revalidado (ex: `/categoria/playstation` ou `/jogos/gta-6`).
- `tag`: tag de cache revalidada via `revalidateTag()`.

---

## 🎙️ Boletim Diário em Podcast (Spotify RSS + Cloudflare R2)

Um pipeline independente (`.github/workflows/cron-daily-podcast.yml`, todo dia às **19:00 BRT**) compila as principais matérias publicadas nas últimas 24h em um bate-papo multi-speaker (`gemini-3.8-flash` + `gemini-3.8-flash-tts`), masteriza em MP3 CBR 128 kbps (`-16 LUFS`) via `ffmpeg`, publica no **Cloudflare R2**, atualiza `/podcast.xml` (sincronizado automaticamente pelo **Spotify for Creators**) e anuncia o episódio nos canais ativos (Telegram, Discord, Facebook e X). Consulte o guia completo em [docs/podcast-automation.md](docs/podcast-automation.md).

```bash
npm run podcast:daily -- --dry-run
```

---

## 📬 Newsletter Semanal Gamer (Fase 3 - Resend)

O portal compila automaticamente todo domingo às 10:00 BRT os **5 artigos mais lidos** da semana e as **melhores ofertas de afiliados**, disparando um e-mail responsivo moderno para os assinantes ativos via **Resend**:

- **Captura Gamer**: Componente `NewsletterBox.tsx` integrado na Home e nas barras laterais de leitura com validação em tempo real.
- **Workflow GitHub Actions**: `.github/workflows/cron-weekly-newsletter.yml` agendado para `cron: '0 13 * * 0'` (domingos às 13h UTC = 10h BRT).
- **Painel Administrativo (`/admin/newsletter`)**: Chave mestre de envio para habilitar ou desabilitar disparos (inicia desabilitado por segurança até liberação do Resend).
- **Conformidade CAN-SPAM & LGPD**: Link de descadastro (unsubscribe) exclusivo no rodapé com reativação fácil em 1 clique em `/newsletter/unsubscribe`.

### Como rodar o disparo manualmente ou em teste:
```bash
# Simulação local com geração de prévia HTML em scratch/newsletter-preview.html (sem gastar créditos)
npm run newsletter:send -- --dry-run

# Teste direcionado para um e-mail específico
npm run newsletter:send -- --test-email=seu-email@dominio.com

# Disparo oficial para toda a base ativa
npm run newsletter:send
```

---

## 🤖 Bot de Alertas de Jogos Grátis & Breaking News no Discord (Fase 4)

Automação comunitária proprietária baseada em **Discord Webhooks Serverless**:

- **Rastreador de Jogos Grátis (`scripts/discord-bot.ts`)**: Consome a GamerPower API a cada 2 horas via GitHub Actions (`.github/workflows/cron-discord-deals.yml`) e posta Rich Embeds com capa HD, plataformas, preço original riscado (`De ~~$XX~~ por GRÁTIS!`), data limite e botões interativos de resgate na Epic Games Store, Steam, GOG e Prime.
- **Deduplicação Inteligente**: Armazena as promoções já postadas em `public.free_games_history` (com fallback local em `scratch/free_games_history.json`).
- **Plantão Breaking News (Impacto 5/5)**: Disparo instantâneo integrado ao pipeline jornalístico para revelações globais, trailers mundiais ou anúncios de novos consoles.

```bash
# Simulação local do bot de ofertas (sem disparar mensagens reais)
npx tsx scripts/discord-bot.ts --dry-run

# Disparo real das novas ofertas via CLI
npm run deals:discord
```

---

## 🗄️ Banco de Dados e Migrações

Consulte a pasta [supabase/](file:///d:/IAProjects/AIGamePortal/supabase):
- [20260912000001_initial_schema.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260912000001_initial_schema.sql): Migração mestre idempotente com pgvector HNSW, RLS e RPC `match_recent_articles`.
- [20260914000002_affiliate_system.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260914000002_affiliate_system.sql): Sistema de produtos afiliados, cliques e monetização.
- [20260916000001_newsletter_subscribers.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260916000001_newsletter_subscribers.sql): Tabela `newsletter_subscribers` com RLS e índices.
- [20260916000002_game_hubs.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260916000002_game_hubs.sql): Tabela `game_hubs`, relacionamento com `posts.game_hub_id`, índices e seeds de GTA VI, Elden Ring e Monster Hunter Wilds.
- [20260916000003_newsletter_settings.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260916000003_newsletter_settings.sql): Tabela de controle e habilitação de envio da newsletter.
- [20260916000004_free_games_history.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260916000004_free_games_history.sql): Tabela `free_games_history` para prevenção de alertas duplicados no Discord.
- [20260916000005_discord_settings.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260916000005_discord_settings.sql): Tabela `discord_settings` com chaves mestras e padrão desabilitado de segurança.
- [20260920000001_social_settings.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260920000001_social_settings.sql): Tabela `social_settings` com controle de disparo para o X (Twitter) e Telegram com padrão desabilitado de segurança.
- [20260920000002_multi_tier_sources.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20260920000002_multi_tier_sources.sql): Inserção e atualização idempotente (`UPSERT`) das 15 fontes homologadas Multi-Tier e categorias padrão.
- [20260922000001_harden_admin_settings_rls.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20260922000001_harden_admin_settings_rls.sql): Endurecimento de RLS nas tabelas administrativas (`newsletter_settings`, `discord_settings`, `social_settings`).
- [20260923000001_ai_system_logs.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20260923000001_ai_system_logs.sql): Tabela centralizada `ai_system_logs`, índices parciais para tarefas incompletas, RLS restrito a `service_role` e RPC `purge_old_system_logs`.
- [20260926000001_gemini_api_keys.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20260926000001_gemini_api_keys.sql): Tabela `gemini_api_keys` para gestão dinâmica do pool de chaves Gemini com RLS restrito a `service_role`.
- [20261211000001_increment_post_views_rpc.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20261211000001_increment_post_views_rpc.sql): Função RPC atômica `increment_post_views(post_slug TEXT)` com `SECURITY DEFINER` e acesso restrito a `service_role`.
- [20261215000001_discord_invite_url.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20261215000001_discord_invite_url.sql): Coluna `invite_url` em `discord_settings` (editável em `/admin/discord`) e RPC pública `SECURITY DEFINER` `get_discord_public_invite()` preservando o RLS dos webhooks.
- [20261215000002_twitter_controls_and_autopause.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20261215000002_twitter_controls_and_autopause.sql): Controles avançados do X em `social_settings` (`twitter_priority_mode`, `twitter_min_reliability`, `twitter_allow_rumors`, `twitter_allowed_categories`, `twitter_daily_limit`, `twitter_daily_count`, `twitter_daily_count_date`, `twitter_auto_pause_enabled`, `twitter_include_url`).
- [20261219000001_podcast_system.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20261219000001_podcast_system.sql): Tabelas `podcast_settings` e `podcast_episodes` com RLS estrito para o Boletim Diário em Podcast (Spotify RSS + Cloudflare R2).
- [20261223000001_editorial_covers_and_image_keys.sql](file:///h:/IAProjects/AIGamePortal/supabase/migrations/20261223000001_editorial_covers_and_image_keys.sql): Isolamento de chaves Paid Tier (`gemini_api_keys.supports_image_generation`) e rastreamento de origem da capa (`posts.cover_source`) para governança de cota diária do Nano Banana e transparência editorial.
- [20261223000002_migrate_domain_to_madebyaigames_work.sql](supabase/migrations/20261223000002_migrate_domain_to_madebyaigames_work.sql): Migração idempotente do domínio canônico `madebyai.work` → `madebyaigames.work` (atualiza `DEFAULT` e remetente em `newsletter_settings`, além de URLs de mídia/podcast/links internos em `posts`, `podcast_episodes`, `podcast_settings` e `game_hubs`).
- [seed.sql](file:///h:/IAProjects/AIGamePortal/supabase/seed.sql): Categorias e feeds RSS iniciais.

## 📊 Métricas B2B, Edge Caching & MediaTech (Fase 4)

Para transformar o portal em uma **MediaTech atrativa para marcas e patrocinadores B2B** (fabricantes de periféricos, estúdios indie e servidores de jogos) e sustentar picos de mais de **100.000 visualizações com zero custo de servidor**:

- **Edge Caching Otimizado (Cloudflare/Vercel)**: Cabeçalhos HTTP `Cache-Control: public, s-maxage=1800, stale-while-revalidate=86400` em matérias e categorias, servindo 98%+ do tráfego diretamente da borda RAM da CDN com latência < 30ms.
- **Formatos Modernos de Imagem**: Ativação nativa de `image/avif` e `image/webp` com 24h de TTL e autorização estrita de domínios oficiais de games.
- **Painel Executivo B2B (`/admin/metricas`)**:
  - Acesso protegido por chave secreta (`?key=...`) ou cookie de sessão seguro (`admin_session`).
  - **KPIs Comerciais**: Volume de notícias (24h e 7d), distribuição por plataforma (PlayStation, Xbox, PC Gaming, Nintendo), cliques de afiliados e GMV estimado.
  - **CAC de Conteúdo**: Prova de margem operacional de 99.9% (IA Gemini Flash a R$ 0,0015/artigo vs R$ 45,00 de redator freelancer).
  - **Gerador de Pitch Deck de Mídia**: Modal executivo com resumo comercial pronto para envio a marcas, cópia em Markdown, download JSON e impressão A4/PDF.
- **Rota de Telemetria Interna (`/api/metrics/summary`)**: Acesso estritamente restrito a administradores (cookie assinado HMAC / `x-admin-key`), proteção com rate limiting duplo contra DoS de cache-buster e endpoint público sanitizado (`/api/metrics/public`).

---

## 🧪 Qualidade, Testes Automatizados & CI

O repositório conta com pipeline formal de qualidade estática, suítes unitárias com isolamento de banco e integração contínua via GitHub Actions:

- **Typecheck**: `npm run typecheck` (`tsc --noEmit`).
- **Lint (ESLint 9 Flat Config)**: `npm run lint` (`eslint .` com `eslint.config.mjs`, compatível com Next.js 15/16).
- **Testes Unitários (Vitest)**: `npm test` (`vitest run`) e `npm run test:watch` cobrindo segurança/HMAC, links/credenciais do Telegram (`tests/telegram-access.test.ts`), controles avançados do X (`tests/twitter-controls.test.ts` — filtro de prioridade, teto diário, auto-pausa `402/401/403`, validação de placeholders e copy com/sem URL), parser Markdown GFM, Pulso da Comunidade qualitativo, Upstash REST / Rate Limit, fail-closed do Supabase e validação dos workflows.
- **Suítes de Regressão Isoladas**: `npm run test:scripts` executa as 14 suítes em `scripts/test-*.ts` com `scripts/lib/test-env-guard.ts` e `tests/setup-isolation.ts` garantindo zero chamadas ou gravações acidentais no Supabase, Upstash, Resend, Telegram ou Discord de produção.
- **Pipeline Completo Local**: `npm run test:ci` executa `typecheck`, `lint`, `test` e `test:scripts` em sequência.
- **Testes que Exigem Banco Dedicado**: Scripts destrutivos/E2E de banco (como `scripts/test-logs-admin.ts`) são ignorados com segurança por padrão e só carregam `.env.local` quando executados explicitamente com `ALLOW_LIVE_DB_TESTS=true`.
- **GitHub Actions CI (`.github/workflows/ci.yml`)**: Executado em `push` e `pull_request` para `main` (`permissions: contents: read`, Node.js 22 e zero segredos de produção), rodando `typecheck`, `lint`, `test`, `test:scripts` e `build`.

---

## 📚 Documentação Técnica Completa
Consulte a pasta [docs/](file:///d:/IAProjects/AIGamePortal/docs):
- [docs/editorial-covers.md](docs/editorial-covers.md): Pipeline Híbrido de Capas Editoriais (5 camadas), Nano Banana 2.1, Cloudflare R2, isolamento Paid Tier, backfill retroativo e controles em `/admin/materias`.
- [docs/gemini-key-pool.md](docs/gemini-key-pool.md): Arquitetura do Pool de Chaves Gemini, Priority-Tiered Round-Robin, criptografia AES-256-GCM e isolamento de chaves Paid Tier para imagens.
- [docs/podcast-automation.md](docs/podcast-automation.md): Boletim Diário em Podcast (Spotify RSS + Cloudflare R2 + Gemini TTS).
- [docs/security/hardening-phase8-logging.md](file:///d:/IAProjects/AIGamePortal/docs/security/hardening-phase8-logging.md): Hardening de Segurança (Fase 8) — Telemetria Segura, Mitigação de Log Injection (CWE-117), Sanitização Universal de Segredos (CWE-532) e RLS.
- [docs/admin-logs.md](file:///d:/IAProjects/AIGamePortal/docs/admin-logs.md): Manual Operacional da Central de Logs & Auditoria de IA (/admin/logs), Triagem de Erros e Dicionário de Códigos de Erro (incl. `AI_COVER_*` e `PODCAST_*`).
- [docs/security/hardening-phase7.md](file:///d:/IAProjects/AIGamePortal/docs/security/hardening-phase7.md): Hardening Final da Telemetria B2B, Autenticação de Métricas e Mitigação de DoS.
- [docs/index.md](file:///d:/IAProjects/AIGamePortal/docs/index.md): Sumário executivo e guia geral do projeto.
- [docs/b2b-metrics-and-sponsorship.md](file:///d:/IAProjects/AIGamePortal/docs/b2b-metrics-and-sponsorship.md): Guia de Métricas B2B, Metodologia de CAC e Pacotes de Patrocínio.
- [docs/cloudflare-edge-caching.md](file:///d:/IAProjects/AIGamePortal/docs/cloudflare-edge-caching.md): Guia passo a passo de Edge Caching na Cloudflare (Cache Rules, Tiered Cache e Zero Trust).
- [docs/admin-redes.md](file:///d:/IAProjects/AIGamePortal/docs/admin-redes.md): Guia operacional do Painel Administrativo de Redes Sociais (/admin/redes) para controle do X e Telegram.
- [docs/social-automation.md](file:///d:/IAProjects/AIGamePortal/docs/social-automation.md): Guia completo da automação multi-canal de redes sociais.
- [docs/admin-discord.md](file:///d:/IAProjects/AIGamePortal/docs/admin-discord.md): Guia operacional do Painel Administrativo do Discord (/admin/discord).
- [docs/discord-bot.md](file:///d:/IAProjects/AIGamePortal/docs/discord-bot.md): Guia completo do Bot de Alertas de Jogos Grátis e Breaking News para o Discord.
- [docs/admin-newsletter.md](file:///d:/IAProjects/AIGamePortal/docs/admin-newsletter.md): Guia operacional do Painel Administrativo da Newsletter.
- [docs/game-hubs.md](file:///d:/IAProjects/AIGamePortal/docs/game-hubs.md): Arquitetura dos Hubs de Jogos Permanentes, SEO de Cauda Longa e Schema.org VideoGame.
- [docs/NEWSLETTER_AUTOMATION.md](file:///d:/IAProjects/AIGamePortal/docs/NEWSLETTER_AUTOMATION.md): Guia completo da Newsletter Semanal Gamer, Resend e GitHub Actions.
- [docs/architecture.md](file:///d:/IAProjects/AIGamePortal/docs/architecture.md): Arquitetura, Edge Caching, pipeline híbrido de capas (5 camadas) e SSG + ISR.
- [docs/api-reference.md](file:///d:/IAProjects/AIGamePortal/docs/api-reference.md): Referência completa de APIs, funções utilitárias e pipeline autônomo.
- [docs/components.md](file:///d:/IAProjects/AIGamePortal/docs/components.md): Catálogo de componentes UI e guardas defensivas.
- [docs/database.md](file:///d:/IAProjects/AIGamePortal/docs/database.md): Modelagem relacional, índices HNSW e RPCs do pgvector.
- [docs/environment-variables.md](file:///d:/IAProjects/AIGamePortal/docs/environment-variables.md): Variáveis de ambiente e GitHub Secrets.
- [docs/security/hardening-phase1.md](file:///d:/IAProjects/AIGamePortal/docs/security/hardening-phase1.md): Hardening de Segurança (Fase 1) — Cabeçalhos HTTP (HSTS, CSP, Permissions-Policy), mitigação de Timing Attacks e sanitização Markdown.
- [docs/ai-context.md](file:///d:/IAProjects/AIGamePortal/docs/ai-context.md): Diretrizes para agentes de IA e conformidade E-E-A-T.
- [docs/gemini-redator-prompt.md](file:///d:/IAProjects/AIGamePortal/docs/gemini-redator-prompt.md): System Prompt oficial do Agente Redator Gemini.


