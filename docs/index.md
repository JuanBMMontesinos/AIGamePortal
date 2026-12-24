# Documentação Técnica — AIGamePortal

Bem-vindo à documentação técnica oficial e canônica do **AIGamePortal**, um portal moderno de jornalismo de videogame de alta performance construído com **Next.js 15 (App Router)**, **React 19**, **Tailwind CSS**, **TypeScript** e **Supabase (PostgreSQL 15+ com pgvector)**, gerenciado por pipelines autônomos de IA.

---

## 🧭 Guia de Navegação da Documentação

Esta documentação foi estruturada para servir tanto a engenheiros humanos de software quanto a agentes autônomos de IA que precisem auditar, estender ou refatorar qualquer módulo da aplicação.

| Documento | Descrição | Público Principal |
| :--- | :--- | :--- |
| **[index.md](file:///d:/IAProjects/AIGamePortal/docs/index.md)** | Sumário executivo, visão geral do sistema e índice de leitura. | Todos |
| **[architecture.md](file:///d:/IAProjects/AIGamePortal/docs/architecture.md)** | Arquitetura geral, estratégia SSG + ISR, ciclo de vida de requisição e diagramas de fluxo. | Engenheiros & Arquitetos |
| **[api-reference.md](file:///d:/IAProjects/AIGamePortal/docs/api-reference.md)** | Referência exaustiva de todas as funções, módulos (`lib/data/api.ts`, `lib/utils.ts`, `lib/supabase/*`), parâmetros e retornos. | Desenvolvedores & LLMs |
| **[components.md](file:///d:/IAProjects/AIGamePortal/docs/components.md)** | Catálogo e documentação de todos os componentes de UI, tipagem de props e design tokens. | Frontend Engineers |
| **[routes-and-isr.md](file:///d:/IAProjects/AIGamePortal/docs/routes-and-isr.md)** | Mapeamento de rotas do App Router, pré-renderização estática (`generateStaticParams`) e contrato do webhook `/api/revalidate`. | Fullstack & Automações n8n |
| **[seo-and-indexing.md](file:///d:/IAProjects/AIGamePortal/docs/seo-and-indexing.md)** | Infraestrutura técnica de SEO, Schema.org (JSON-LD NewsArticle & Breadcrumbs), Google Discover e Google News Sitemap (48h). | Especialistas de SEO, Engenheiros & IA |
| **[environment-variables.md](file:///d:/IAProjects/AIGamePortal/docs/environment-variables.md)** | Dicionário de variáveis de ambiente, escopos (público vs servidor), segredos e boas práticas de segurança. | DevOps & Engenheiros |
| **[database.md](file:///d:/IAProjects/AIGamePortal/docs/database.md)** | Modelagem relacional, dicionário de dados, extensões (`vector`), índices HNSW, RLS e RPCs. | DBAs & Backend |
| **[ai-context.md](file:///d:/IAProjects/AIGamePortal/docs/ai-context.md)** | Guia canônico para agentes de IA: regras de negócio, pipeline n8n + Gemini, diretrizes E-E-A-T e política anti-alucinação. | Agentes de IA & Engenheiros |
| **[gemini-redator-prompt.md](file:///d:/IAProjects/AIGamePortal/docs/gemini-redator-prompt.md)** | Especificação do Agente Redator & Otimizador SEO: System Prompt definitivo, Few-Shot, JSON Schema e parâmetros Gemini 1.5. | Engenheiros de IA & Redação |
| **[social-automation.md](file:///d:/IAProjects/AIGamePortal/docs/social-automation.md)** | Módulo de Distribuição Multi-canal: Telegram Bot API, X/Twitter API v2 (prioridade, teto diário, auto-pausa e com/sem URL), Instagram, Facebook e resiliência non-blocking. | Social Media & Engenheiros |
| **[podcast-automation.md](file:///h:/IAProjects/AIGamePortal/docs/podcast-automation.md)** | Boletim Diário em Podcast (Spotify RSS + Cloudflare R2): pipeline diário às 19:00 BRT, roteiro + síntese multi-speaker `gemini-3.8-flash-tts`, `ffmpeg` MP3 128 kbps, `/podcast.xml`, player HTML5 e painel `/admin/podcast`. | Engenharia, DevOps & Conteúdo |
| **[editorial-covers.md](editorial-covers.md)** | Pipeline Híbrido de Capas Editoriais em 5 camadas: Press Kit, matcher oficial RAWG/Steam (siglas/sufixos/subtítulos), Game Hub, Nano Banana 2.1 no Cloudflare R2, banco gamer anti-repetição, backfill retroativo e `/admin/materias`. | Engenharia, Conteúdo & DevOps |
| **[gemini-key-pool.md](gemini-key-pool.md)** | Pool de chaves Gemini (`/admin/chaves-ia`), Priority-Tiered Round-Robin, criptografia AES-256-GCM e isolamento de chaves Paid Tier (`supports_image_generation`) para geração de imagens. | DevOps, Engenharia & IA |
| **[admin-redes.md](file:///d:/IAProjects/AIGamePortal/docs/admin-redes.md)** | Guia operacional do Painel de Redes Sociais (/admin/redes): chaves mestras, filtro de prioridade do X, auto-pausa, escolha com/sem URL e testes. | Administradores, Social Media & IA |
| **[discord-bot.md](file:///d:/IAProjects/AIGamePortal/docs/discord-bot.md)** | Bot de Alertas de Jogos Grátis & Breaking News no Discord (Fase 4): Webhook serverless, GamerPower API, Rich Embeds e cron. | Comunidade, DevOps & IA |
| **[admin-discord.md](file:///d:/IAProjects/AIGamePortal/docs/admin-discord.md)** | Guia operacional do Painel Administrativo do Discord (/admin/discord): Chaves mestras de envio, link de convite editável, testes e histórico. | Administradores, DevOps & IA |
| **[admin-logs.md](file:///d:/IAProjects/AIGamePortal/docs/admin-logs.md)** | Manual operacional da Central de Logs & Auditoria de IA (/admin/logs): Guia de interface, triagem de tarefas não concluídas e dicionário de códigos de erro. | Administradores, Suporte & IA |
| **[security/hardening-phase8-logging.md](file:///d:/IAProjects/AIGamePortal/docs/security/hardening-phase8-logging.md)** | Hardening de Segurança (Fase 8): Mitigação de Log Injection (CWE-117), sanitização universal de credenciais (CWE-532), RLS estrito e defesas anti-DoS. | Segurança, DevSecOps & Backend |

---

## 🎯 Visão Executiva do Projeto

O **AIGamePortal** resolve o gargalo de tempo na produção de notícias sobre jogos eletrônicos através de uma abordagem híbrida:
1. **Curadoria Multi-Tier em Tempo Real**: Monitora 15 fontes homologadas divididas em **Tier 1** (PlayStation Blog, Xbox Wire, Nintendo, Steam News, Games Press), **Tier 2** (VGC, Eurogamer, Gematsu, PC Gamer, Rock Paper Shotgun, Destructoid, GamesIndustry.biz) e **Tier 3** (r/Games e r/GamingLeaksAndRumours com Atom parser e anti-429). *(Veículos brasileiros foram desqualificados por critérios de integridade editorial).*
2. **Pipeline Híbrido de Capas Editoriais (5 Camadas) & Google Discover (≥ 1200px)**: Bloqueia hotlinks de imprensa terceira (`THIRD_PARTY_PRESS_IMAGE_HOSTS`) e resolve capas via `resolveEditorialCover()`: (1) Press Kit oficial (`>= 1200px` primário, `>= 800px` secundário) → (2) Artwork oficial RAWG/Steam com expansão de siglas/sufixos/subtítulos (`buildGameArtworkSearchQueries`, `isArtworkNameMatch`) → (3) Game Hub não-Unsplash → (4) **Nano Banana 2.1** (`gemini-nano-banana-2.1` / `gemini-3.1-flash-lite-image`, 1K `1376×768` sRGB JPEG via `sharp`, hospedado no Cloudflare R2 em `covers/YYYY/MM/`, chave Paid Tier isolada e teto diário BRT `MAX_AI_COVERS_PER_DAY`) → (5) Banco curado de 48 capas gamer com anti-repetição. No frontend, `<ArticleCoverImage isAiGenerated />` preserva LCP/CLS = 0 e exibe legenda discreta de transparência IA apenas na página da matéria.
3. **Deduplicação Semântica Vetorial**: Evita publicar notícias repetidas sobre o mesmo fato utilizando embeddings densos (Google Gemini `gemini-embedding-001` / `text-embedding-004`, 768 dimensões) com distância de cosseno no PostgreSQL (`pgvector` com índice HNSW).
4. **Resumos em 30 Segundos (TL;DR) & Contexto PT-BR**: Extrai 3 a 4 bullet points essenciais para leitura rápida, com títulos Discover (55–70 chars sem prefixo `RUMOR:`, reforçado por `sanitizeDiscoverTitle`) e contexto para jogadores no Brasil.
5. **Metadados Estruturados de Jogos & Sanitização de Placeholders**: Integração com as APIs abertas do RAWG e OpenCritic (`lib/services/game-enricher.ts`) combinada aos helpers de sanitização (`isUnconfirmedPlaceholder`, `sanitizeMetadataText`, `sanitizePlatformTags` em `lib/utils.ts`), exibindo `"—"` em células não confirmadas e ocultando tags vazias nos cards.
6. **Transparência E-E-A-T & JSON-LD**: Atribui autoria institucional (`Made By AI Games` -> `/transparencia-editorial`), exibe link canônico para a fonte original e emite `NewsArticle` + `BreadcrumbList` com fuso `-03:00` via `lib/seo/structured-data.ts`.
7. **Entrega Ultra-Rápida, RSS & Tracking Compatível com ISR**:
   - Pré-renderização estática (SSG) + ISR sob demanda via `/api/revalidate` (com suporte nativo a **Supabase Database Webhooks**, invalidando `/noticias/[slug]`, `/`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, categorias e hubs).
   - **Feed RSS 2.0 (`/feed.xml`)** e **Google News Sitemap (`/news-sitemap.xml`)** com `<news:language>pt</news:language>` e fuso `-03:00`.
   - **Contagem de Visualizações Compatível com CDN/ISR**: `<PostViewTracker />` dispara `POST /api/posts/[slug]/view` no cliente (deduplicado por sessão, com filtro de bots e RPC atômica `increment_post_views`), enquanto a sidebar oculta contadores `<= 100` views.
8. **Monetização Híbrida de Alto Desempenho (Fase 3)**:
   - **Blocos de Anúncios Responsivos (`AdBanner`)**: Suporte a Google AdSense e mídia programática nos formatos `in-article-top` (728x90/300x250), `in-article-mid` (300x250 após o 3º parágrafo via `content-parser.tsx`) e `sidebar-sticky` (300x600 skyscraper) com altura reservada e isolamento contra **Cumulative Layout Shift (CLS = 0)**.
   - **Fallback Inteligente**: Ativação automática de banners promocionais internos ("Destaques Gamer" da Amazon e convite ao canal VIP do Telegram) em caso de AdBlock ou ausência do AdSense.
   - **Afiliados Inteligentes & E-E-A-T**: Injeção contextual com `rel="sponsored nofollow"`, card de recomendação (`AffiliateDealCard`) e redirecionador com telemetria (`/api/out/[id]`).
9. **Engajamento Proprietário & Discord Automation (Fase 4)**:
   - **Rastreador de Jogos Grátis**: Bot serverless agendado a cada 2 horas via GitHub Actions que consome a GamerPower API e notifica promoções 100% gratuitas da Epic Games Store, Steam, GOG e Prime com Rich Embeds e botões de resgate direto.
   - **Plantão Breaking News (Impacto 5/5)**: Alertas imediatos no Discord para acontecimentos de repercussão global (novos consoles, trailers mundiais e terremotos da indústria) sem sobrecarga de sockets 24/7.
10. **Presença Multi-canal & Comunidade Gamer Oficial**:
    - **Canais Conectados**: X (`@MadeByAiGames`), Discord (`Comunidade VIP`), YouTube (`@madebyaigames`), Telegram (`@MadeByAiGames`), Instagram (`@madebyaigames`), Facebook (`@madebyaigames`) e Spotify Podcast (`Boletim Diário`).
    - **Integração Discreta e Profissional (`<SocialLinks />`)**: Posicionada estrategicamente na micro-barra superior do Header, na gaveta mobile, na barra lateral (Sidebar), no pós-artigo de notícias e no Rodapé.
    - **Conformidade e Segurança**: Links externos com `target="_blank"` e `rel="noopener noreferrer"`, suporte a tema Dark/Light e ícones vetoriais SVG de alta fidelidade.
11. **Compartilhamento Social Enriquecido para Visitantes (`<ShareButtons />`)**:
    - **Compartilhamento Direto nas Miniaturas (Thumbs)**: Botão flutuante em overlay sobre as imagens do `NewsCard` e `HeroFeatured` com menu popover vidro fosco (`backdrop-blur-xl`) e isolamento rigoroso de eventos de clique (`stopPropagation` e `preventDefault`), permitindo compartilhar direto dos feeds sem navegar indesejadamente para a matéria.
    - **Compartilhamento na Leitura**: Barra compacta no cabeçalho editorial e bloco de alto destaque no rodapé pós-leitura com chamada de engajamento comunitário.
    - **Conteúdo Enriquecido por Plataforma**: Montagem dinâmica de mensagens personalizadas com emojis temáticos, título em destaque, resumo/gancho editorial (`excerpt` ou `tldr`), hashtags da categoria e URL canônica para **WhatsApp**, **X (Twitter)**, **Telegram**, **Facebook** e **Reddit**, além de botão de cópia com feedback instantâneo e suporte nativo à **Web Share API** no mobile.
12. **Observabilidade Centralizada & Auditoria de IA (`/admin/logs`)**:
    - **Monitoramento em Tempo Real**: Telemetria unificada de agentes (`ai_writer`, `ai_embedding`, `ai_hub`), scrapers de feeds e publicadores de redes sociais com RLS estrito.
    - **Rastreamento de Tarefas Não Concluídas**: Identificação instantânea e triagem operacional de matérias não publicadas (`task_completed = false`).
    - **Governança e Retenção**: Expurgo controlado com RPC `purge_old_system_logs`, de-duplicação de erros no mesmo minuto e conformidade com CWE-117 e CWE-532.
14. **Conformidade Google AdSense, Privacidade & Profundidade Editorial (`madebyaigames.work`)**:
    - **Validação Estrita & `ads.txt`**: `lib/config/adsense.ts` centraliza e valida `ca-pub-5055819087281911` (16 dígitos), rejeitando placeholders e Customer IDs de 10 dígitos, enquanto `public/ads.txt` é servido com `Content-Type: text/plain; charset=utf-8` e cache controlado.
    - **Isolamento via Route Group `app/(editorial)/`**: `adsbygoogle.js` carrega exclusivamente nas rotas editoriais (excluindo `/admin/*`, `/busca`, `/newsletter/*`, `404` e `error`), enquanto `app/layout.tsx` mantém a metatag `google-adsense-account` e o bootstrap síncrono do **Google Consent Mode v2** (`lib/config/consent.ts`), aliado à CSP expandida para SafeFrame, Sodar e Funding Choices CMP.
    - **Páginas Institucionais, Crawlers & Gate Editorial**: páginas dedicadas `/sobre` e `/contato` (com `CopyEmailButton` e JSON-LD), `/privacidade` com todos os links obrigatórios do AdSense, `/termos` com procedimento DMCA, liberação explícita de `Mediapartners-Google` e `Google-Display-Ads-Bot` em `robots.ts`, sitemap livre de hubs `noindex` e gate `MIN_ARTICLE_WORD_COUNT=400` em `scripts/sync-news.ts` (1 retry automático + fallback `draft`).

---

## 🛠️ Stack Tecnológica Consolidada

```plaintext
┌───────────────────────────────────────────────────────────────┐
│                      AIGamePortal Stack                       │
├───────────────────────────────┬───────────────────────────────┤
│ Frontend Web Framework        │ Next.js 15.2+ (App Router)    │
│ Interface Library             │ React 19                      │
│ Linguagem                     │ TypeScript 5.7+ (Strict Mode) │
│ Estilização e Design System   │ Tailwind CSS 3.4+             │
│ Gerenciador de Tema           │ next-themes (Dark Mode gamer) │
│ Biblioteca de Ícones          │ Lucide React                  │
│ Manipulação de Datas          │ date-fns 4.1+ (pt-BR)         │
│ Camada de Banco de Dados      │ Supabase Client 2.49+         │
│ Banco Relacional & Vetorial   │ PostgreSQL 15+ com pgvector   │
│ Embeddings de IA              │ Gemini gemini-embedding-001   │
│ Redação & SEO                 │ Gemini 3.8 Flash / Fallback   │
│ Podcast TTS Multi-Speaker     │ Gemini 3.8 Flash TTS + ffmpeg │
│ Capas Editoriais IA           │ Nano Banana 2.1 + sharp       │
│ Storage de Mídia (R2)         │ Cloudflare R2 (@aws-sdk/s3)   │
│ Ingestão Autônoma & Cron      │ TypeScript + GitHub Actions   │
└───────────────────────────────┴───────────────────────────────┘
```

---

## 📂 Árvore Estrutural do Repositório

```plaintext
d:/IAProjects/AIGamePortal/
├── app/                                # Next.js App Router (Páginas, layouts e APIs)
│   ├── api/
│   │   ├── admin/
│   │   │   ├── affiliates/route.ts     # CRUD de produtos e KPIs de afiliados
│   │   │   ├── auth/route.ts           # Autenticação administrativa com cookie HttpOnly
│   │   │   ├── gemini-keys/route.ts    # Pool Gemini, ping, reset cooldown e flag Paid Tier imagens
│   │   │   ├── podcast/route.ts        # Configurações, KPIs e gestão de episódios do podcast
│   │   │   ├── posts/route.ts          # Revisão editorial (PATCH) e resolução/geração de capa (POST)
│   │   │   └── social/route.ts         # API de configurações, política do X e testes sociais
│   │   ├── out/
│   │   │   ├── [id]/route.ts           # Tracking e redirecionamento de afiliados (HTTP 307)
│   │   │   └── search/route.ts         # Fallback de busca inteligente na Amazon Brasil
│   │   ├── posts/
│   │   │   └── [slug]/
│   │   │       └── view/route.ts       # Contagem de views compatível com ISR (RPC increment_post_views)
│   │   └── revalidate/
│   │       └── route.ts                # Endpoint ISR sob demanda (GET/POST + Supabase Webhooks)
│   ├── admin/
│   │   ├── afiliados/                  # Painel de controle restrito de afiliados
│   │   │   ├── admin-view.tsx          # Dashboard interativo com métricas e toggles
│   │   │   ├── login-form.tsx          # Formulário de login com chave mestra
│   │   │   └── page.tsx                # Server Component protegido contra crawlers
│   │   ├── chaves-ia/                  # Painel do Pool de Chaves Gemini (inclui flag Paid Tier imagens)
│   │   ├── materias/                   # Revisão editorial + preview/troca/geração de capas (Nano Banana)
│   │   ├── redes/                      # Painel de controle de redes sociais (X, Telegram, Instagram)
│   │   │   ├── admin-view.tsx          # Filtro de prioridade, teto diário, auto-pausa e com/sem URL
│   │   │   └── page.tsx                # Server Component protegido contra crawlers
│   │   ├── podcast/                    # Painel de controle do Boletim Diário em Podcast
│   │   │   ├── admin-view.tsx          # Chave mestre, modo draft, vozes IA, R2 e episódios
│   │   │   └── page.tsx                # Server Component protegido contra crawlers
│   │   └── logs/                       # Central de Logs & Auditoria de IA
│   │       ├── admin-view.tsx          # Dashboard forense com KPIs, filtros e modais
│   │       ├── login-form.tsx          # Autenticação segura por cookie/chave
│   │       └── page.tsx                # Rota administrativa protegida com noindex
│   ├── (editorial)/                    # Route Group editorial (injeta adsbygoogle.js sem afetar admin/busca/newsletter/404)
│   │   ├── layout.tsx                  # Script nativo <script async src="...adsbygoogle.js?client=ca-pub-5055819087281911" />
│   │   ├── categoria/[slug]/page.tsx   # Feed dinâmico por categoria/plataforma (noindex se vazia)
│   │   ├── contato/page.tsx            # Página institucional Contato (Redação, DMCA, LGPD, Imprensa + ContactPage JSON-LD)
│   │   ├── jogos/                      # Diretório e Centrais de Jogos (/jogos e /jogos/[slug])
│   │   ├── noticias/[slug]/page.tsx    # Página completa do artigo + JSON-LD NewsArticle
│   │   ├── pagina/[page]/page.tsx      # Paginação canônica da homepage (/pagina/2, /pagina/3...)
│   │   ├── podcast/                    # Diretório e episódios do podcast (/podcast e /podcast/[slug])
│   │   ├── privacidade/page.tsx        # Política de Privacidade (LGPD + requisitos AdSense + Consent Mode v2)
│   │   ├── sobre/page.tsx              # Página institucional Sobre Nós (missão, supervisão e AboutPage JSON-LD)
│   │   ├── termos/page.tsx             # Termos de Uso, governança editorial, AdSense e procedimento DMCA
│   │   ├── transparencia-editorial/    # Expediente, revisão humana e fontes acompanhadas
│   │   └── page.tsx                    # Homepage (Hero, Grid e Sidebar)
│   ├── busca/page.tsx                  # Busca pública (noindex, fora de (editorial))
│   ├── newsletter/                     # Confirmação Double Opt-In e descadastro (fora de (editorial))
│   ├── feed.xml/
│   │   └── route.ts                    # Feed RSS 2.0 oficial (últimas 50 matérias)
│   ├── news-sitemap.xml/
│   │   └── route.ts                    # Google News Sitemap exclusivo (janela 48h, pt, -03:00)
│   ├── podcast.xml/
│   │   └── route.ts                    # Feed RSS 2.0 de Podcast (Spotify for Creators / itunes:*)
│   ├── apple-icon.png                  # Apple Touch Icon iOS/Safari (180x180, fundo #0a0a0e)
│   ├── favicon.ico                     # Favicon multi-resolução RGBA (16x16, 32x32, 48x48)
│   ├── globals.css                     # Variáveis de tema e tipografia rica
│   ├── icon.png                        # Ícone PNG transparente para navegadores/Google Search (192x192)
│   ├── layout.tsx                      # RootLayout (meta google-adsense-account, Consent Mode v2, Header, Footer, Banner)
│   ├── loading.tsx                     # Skeleton screens de transição
│   ├── not-found.tsx                   # Página 404 personalizada gamer (fora de (editorial))
│   ├── robots.ts                       # Diretivas crawler (*, Mediapartners-Google, Google-Display-Ads-Bot)
│   └── sitemap.ts                      # Sitemap padrão (inclui /sobre e /contato; exclui hubs noindex)
├── components/                         # Componentes de interface modulares
│   ├── AdBanner.tsx                    # Bloco de anúncios AdSense + Fallback com CLS = 0
│   ├── AffiliateDealCard.tsx           # Card gamer de oferta recomendada
│   ├── article-cover-image.tsx         # Capa da matéria com priority, fetchPriority=high e fallback
│   ├── community-sentiment-box.tsx     # Card de repercussão Reddit/X
│   ├── cookie-consent-banner.tsx       # Banner LGPD + Google Consent Mode v2 (oculto em /admin/*)
│   ├── copy-email-button.tsx           # Botão acessível para copiar e-mail com aria-live
│   ├── eeat-attribution-box.tsx        # Box de transparência e link da fonte
│   ├── footer.tsx                      # Rodapé institucional (links /sobre, /contato, /privacidade, /termos, /feed.xml)
│   ├── game-metadata-card.tsx          # Ficha técnica sanitizada do jogo (Metacritic, specs)
│   ├── header.tsx                      # Header fixo com navegação, links institucionais e tema
│   ├── hero-featured.tsx               # Banner principal de destaque
│   ├── markdown-content.tsx            # Renderizador Markdown com tabelas limpas e afiliados
│   ├── news-card.tsx                   # Card de matéria no feed com TL;DR e tags sanitizadas
│   ├── podcast-player.tsx              # Player HTML5 próprio do podcast (full e compact)
│   ├── post-view-tracker.tsx           # Tracker client-side de visualizações (keepalive)
│   ├── share-buttons.tsx               # Botões de compartilhamento social
│   ├── sidebar.tsx                     # Mais lidas (views > 100), pulso de sentimento e fontes
│   ├── theme-provider.tsx              # Wrapper next-themes
│   ├── theme-toggle.tsx                # Botão alternador Claro/Escuro
│   └── tldr-box.tsx                    # Resumo em 30 segundos (3-4 bullets)
├── docs/                               # Suíte de Documentação Técnica
│   ├── admin-discord.md                # Guia operacional do Painel do Discord (/admin/discord)
│   ├── admin-logs.md                   # Manual operacional da Central de Logs (/admin/logs)
│   ├── admin-newsletter.md             # Guia operacional do Painel da Newsletter
│   ├── admin-redes.md                  # Guia operacional do Painel de Redes Sociais (/admin/redes)
│   ├── affiliate-system.md             # Módulo de Afiliados, automações 100% e /admin/afiliados
│   ├── ai-context.md                   # Diretrizes canônicas para agentes de IA
│   ├── api-reference.md                # Referência de funções e utilitários
│   ├── architecture.md                 # Arquitetura e ciclo de vida
│   ├── components.md                   # Documentação detalhada dos componentes
│   ├── database.md                     # Modelagem relacional e índices
│   ├── editorial-covers.md             # Pipeline híbrido de capas, Nano Banana 2.1, R2 e backfill
│   ├── environment-variables.md        # Dicionário de variáveis de ambiente
│   ├── gemini-key-pool.md              # Pool de chaves Gemini e isolamento Paid Tier
│   ├── gemini-redator-prompt.md        # Especificação do Agente Redator & Otimizador SEO
│   ├── index.md                        # Este documento
│   ├── podcast-automation.md           # Guia completo do Boletim Diário em Podcast (Spotify RSS + R2)
│   ├── routes-and-isr.md               # Rotas, SSG e webhook de revalidação
│   ├── security/                       # Suíte de Hardening e Auditorias de Segurança
│   │   └── hardening-phase8-logging.md # Hardening da telemetria, mitigação CWE-117/532 e RLS
│   ├── seo-and-indexing.md             # SEO Técnico, Schema.org e Google News/Discover
│   └── social-automation.md            # Módulo de Distribuição Multi-canal
├── public/                             # Ativos estáticos públicos
│   ├── ads.txt                         # Declaração Google AdSense (pub-5055819087281911)
│   ├── logo.png                        # Logotipo retangular oficial (600x60)
│   └── og-image.png                    # Fallback OpenGraph em alta resolução (1200x630)
├── lib/                                # Utilitários e camada de dados
│   ├── config/
│   │   ├── adsense.ts                  # Validação estrita e resolução canônica ca-pub-5055819087281911
│   │   ├── consent.ts                  # Bootstrap síncrono e update do Google Consent Mode v2
│   │   └── gemini-models.ts            # Modelos Gemini centralizados
│   ├── data/
│   │   ├── affiliates.ts               # Camada de dados e consultas de afiliados
│   │   ├── api.ts                      # Funções de busca com fallback gracioso
│   │   ├── mock-news.ts                # Dados mockados enriquecidos para preview
│   │   ├── podcast.ts                  # Leitura pública de episódios, metadados do show e duração
│   │   ├── podcast-admin.ts            # Configurações, KPIs e gestão administrativa do podcast
│   │   └── social-admin.ts             # Configurações sociais, resolveTwitterCredentials e auto-pausa
│   ├── seo/
│   │   └── structured-data.ts          # Builders JSON-LD (NewsArticle, PodcastSeries/Episode, BreadcrumbList)
│   ├── services/
│   │   ├── affiliate-matcher.ts        # Injetor contextual E-E-A-T de links
│   │   ├── ai-cover-generator.ts       # Geração editorial Nano Banana 2.1 + sharp + cota BRT
│   │   ├── cover-resolver.ts           # Orquestrador híbrido 5 camadas + matcher RAWG/Steam + 48 fallbacks
│   │   ├── game-enricher.ts            # Enriquecimento RAWG/OpenCritic com sanitização
│   │   ├── podcast-generator.ts        # Seleção 24h, roteiro multi-speaker, Gemini TTS e ffmpeg
│   │   ├── podcast-rss.ts              # Gerador XML RSS 2.0 / itunes:* para /podcast.xml
│   │   ├── r2-storage.ts               # Upload/HEAD/delete S3-compatible para Cloudflare R2 (podcast + capas)
│   │   └── social-publisher.ts         # Publicador multi-canal (Telegram, X, Instagram, Facebook e Podcast)
│   ├── supabase/
│   │   ├── client.ts                   # Cliente browser Supabase
│   │   └── server.ts                   # Cliente Server Components Supabase
│   ├── utils/
│   │   └── news-priority.ts            # Filtro de prioridade do X, breaking news e cota diária BRT
│   └── utils.ts                        # Utilitários de URL canônica, datas (-03:00), sanitização e imagens
├── scripts/                            # Automações autônomas
│   ├── backfill-editorial-covers.ts    # Backfill retroativo de capas (CLI + workflow_dispatch)
│   ├── generate-daily-podcast.ts       # Pipeline diário de podcast (roteiro, TTS, ffmpeg, R2 e cross-post)
│   ├── sync-affiliates.ts              # Auditoria de links e integridade de afiliados
│   └── sync-news.ts                    # Pipeline de ingestão, IA e auto-cadastro
├── supabase/                           # Infraestrutura como código Supabase
│   ├── migrations/
│   │   ├── 20260912000001_initial_schema.sql      # Schema mestre com pgvector e RLS
│   │   ├── 20260914000002_affiliate_system.sql    # Tabelas affiliate_products e clicks
│   │   ├── 20261211000001_increment_post_views_rpc.sql # RPC atômica increment_post_views
│   │   ├── 20261215000002_twitter_controls_and_autopause.sql # Política editorial, cota e URL do X
│   │   ├── 20261219000001_podcast_system.sql      # Tabelas podcast_settings e podcast_episodes com RLS
│   │   ├── 20261223000001_editorial_covers_and_image_keys.sql # supports_image_generation + posts.cover_source
│   │   └── 20261223000002_migrate_domain_to_madebyaigames_work.sql # Migração idempotente madebyai.work -> madebyaigames.work
│   └── seed.sql                        # Categorias e fontes iniciais

├── types/
│   └── database.ts                     # Interfaces TypeScript estritas do banco
├── .env.example                        # Template de variáveis públicas
├── .env.local                          # Variáveis locais (ignorado no Git)
├── .gitignore                          # Regras de exclusão do repositório
├── next.config.ts                      # Configurações do Next.js
├── package.json                        # Dependências e scripts npm
├── postcss.config.mjs                  # Configuração do PostCSS
├── README.md                           # Guia rápido de início e instalação
├── tailwind.config.ts                  # Design system e paleta gamer Tailwind
└── tsconfig.json                       # Configurações do compilador TypeScript
```
