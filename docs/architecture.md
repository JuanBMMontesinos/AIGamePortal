# Arquitetura do Sistema — AIGamePortal

Este documento detalha as decisões arquiteturais, padrões de fluxo de dados, modelo de renderização híbrida (SSG + ISR) e os princípios de engenharia aplicados no **AIGamePortal**.

---

## 1. Visão Geral da Arquitetura

O AIGamePortal opera sob um modelo de **arquitetura orientada a eventos e regeneração estática sob demanda**. O sistema desacopla completamente o pipeline pesado de crawling/IA (executado periodicamente via **GitHub Actions** com script TypeScript autônomo) da entrega de páginas web aos usuários finais (servida via Next.js com cache em CDN).

```mermaid
flowchart TD
    subgraph Pipeline_IA ["Pipeline de Ingestão & IA (GitHub Actions + scripts/sync-news.ts)"]
        F1[Fontes RSS Oficiais] -->|Cron a cada 4h / Manual| SCRIPT[scripts/sync-news.ts]
        SCRIPT -->|Verifica URL| N2{Deduplicação Determinística?}
        N2 -->|Já existe| SKIP[Descarta Item]
        N2 -->|Nova URL| EXT["Extração Limpa (@extractus/article-extractor + cheerio)"]
        EXT --> G1[Gemini API: text-embedding-004]
        G1 -->|Vetor 768d| DB_VEC[Supabase RPC: match_recent_articles]
        DB_VEC -->|Similaridade >= 0.82| SKIP
        DB_VEC -->|Não duplicada| G2["Gemini Flash: Redação & SEO (docs/gemini-redator-prompt.md)"]
        G2 -->|JSONB + Markdown| DB_INS[(Supabase PostgreSQL)]
    end

    subgraph Revalidacao ["Gatilho de Revalidação Instantânea"]
        DB_INS -->|HTTP POST JSON / Supabase Webhook| REVAL["POST /api/revalidate (x-revalidate-secret)"]
    end

    subgraph Distribuicao_Social ["Distribuição Multi-canal (lib/services/social-publisher.ts)"]
        DB_INS -->|Publicação Concluída| SOC[Social Publisher Multi-Canal]
        SOC -->|Bot API: sendPhoto / sendMessage| TEL[Canal/Grupo Telegram]
        SOC -->|twitter-api-v2: OAuth 1.0a <= 280c| TW[X / Twitter Oficial]
        SOC -->|Discord Webhook| DISC[Canal Alertas Discord]
    end

    subgraph Observabilidade_IA ["Observabilidade, Telemetria & Auditoria (Fase 1 a 6)"]
        SCRIPT -.->|Telemetria / Erros| LOGGER["Logger Resiliente (lib/services/logger.ts)"]
        SOC -.->|Status de Disparo / Falha| LOGGER
        LOGGER -->|Sanitização CWE-117/532 + De-duplicação| LOG_DB[(Supabase: ai_system_logs)]
        ADMIN_USER([Administrador]) -->|Sessão HMAC / Cookie| LOG_UI["/admin/logs (Dashboard Forense)"]
        LOG_UI -->|Consultas Paginadas & KPIs| LOG_DB
        LOG_UI -.->|RPC purge_old_system_logs| LOG_DB
    end

    subgraph Modulo_Afiliados ["Módulo de Afiliados Inteligentes & Automação 100%"]
        SCRIPT -.->|Auto-Cadastro de Jogo por IA| AFF_DB[(Supabase: affiliate_products)]
        AFF_DB -->|Cache ISR / SSR| MATCHER["Affiliate Matcher (lib/services/affiliate-matcher.ts)"]
        MD_RENDER["Renderizador Markdown / Post Detail"] -->|rel='sponsored nofollow'| DEAL_CARD["AffiliateDealCard.tsx"]
        USER -->|Clique em Link / Card| OUT_ROUTE["/api/out/[id] ou /api/out/search"]
        OUT_ROUTE -.->|Gravação Assíncrona| CLICK_DB[(Supabase: affiliate_clicks)]
        OUT_ROUTE -->|HTTP 307 Redirect| PARTNER_STORE["Amazon Brasil (aigameportal-20)"]
        ADMIN([Administrador]) -->|Autenticação Cookie Seguro| ADMIN_UI["/admin/afiliados (Dashboard)"]
        ADMIN_UI -->|Toggles / CRUD / Métricas| AFF_DB
    end

    subgraph Frontend_Nextjs ["Frontend Next.js (App Router)"]
        REVAL -->|revalidatePath| CACHE[(Next.js Data & HTML Cache)]
        CACHE -->|HTML Ultra-Rápido| USER([Navegador do Usuário / Core Web Vitals 95+])
        SERVER_COMP[Server Components] -->|Leitura anon| DB_INS
        SERVER_COMP -->|Fallback se DB vazio| MOCK[(Mock Data Gamer)]
    end
```

> 💡 **Nota sobre o Agente de IA**: A especificação detalhada do **Agente Redator & Otimizador SEO** (System Prompt, Few-Shot, JSON Schema estrito e mitigação anti-alucinação) encontra-se em **[docs/gemini-redator-prompt.md](file:///d:/IAProjects/AIGamePortal/docs/gemini-redator-prompt.md)**.



---

## 2. Estratégia Híbrida de Renderização: SSG + ISR

O portal atinge notas **95+ em Core Web Vitals** (LCP < 1.2s, CLS = 0, FID/INP instantâneo) através da eliminação de SSR (Server-Side Rendering) bloqueante em tempo de requisição.

### 2.1 Static Site Generation (SSG)
- **Como funciona**: No momento da compilação (`npm run build`), o Next.js executa a função `generateStaticParams()` declarada em:
  - `app/(editorial)/noticias/[slug]/page.tsx`: Pré-renderiza todas as notícias cadastradas no acervo.
  - `app/(editorial)/categoria/[slug]/page.tsx`: Pré-renderiza os canais de todas as plataformas cadastradas (`playstation`, `xbox`, `nintendo`, etc.).
- **Resultado**: Todas as páginas são exportadas como arquivos estáticos (HTML + JSON de dados), servíveis instantaneamente a partir de CDNs sem tocar no banco de dados para leituras de usuários.

### 2.2 Incremental Static Regeneration (ISR)
O projeto implementa duas camadas complementares de ISR:

1. **Revalidação Periódica de Fundo (Fallback)**:
   - Homepage (`app/(editorial)/page.tsx`): `export const revalidate = 120;` (a cada 2 minutos).
   - Páginas de Notícia (`app/(editorial)/noticias/[slug]/page.tsx`), Categorias e Hubs: `export const revalidate = 1800;` (30 minutos, alinhado ao Edge Caching).
   - Caso nenhum webhook seja disparado, o Next.js regenera a página em background de forma assíncrona após o intervalo estabelecido, garantindo que o cache nunca fique obsoleto.

2. **Revalidação Sob Demanda via Webhook (Instantânea)**:
   - Endpoint: `app/api/revalidate/route.ts` (rate limit: 60 req/min).
   - Assim que `scripts/sync-news.ts` realiza o `INSERT` na tabela `public.posts`, ou quando um **Supabase Database Webhook** (`INSERT`/`UPDATE`/`DELETE`) é disparado, é feita uma chamada `POST /api/revalidate` autenticada via `x-revalidate-secret` com corpo JSON (`{ slug, categorySlug, hubSlug }` ou `{ type, table, record, old_record }`).
   - O endpoint invoca `revalidatePath()` para `/noticias/{slug}`, `/`, `/sitemap.xml`, `/news-sitemap.xml`, `/feed.xml`, além das rotas de categoria e hub correspondentes.

3. **Paralelização de Consultas no Render da Matéria**:
   - Em `app/(editorial)/noticias/[slug]/page.tsx`, `getRelatedPosts()`, `getActiveAffiliateProducts()` e `getPublicDiscordInviteUrl()` são executados em paralelo via `Promise.all()`, reduzindo o TTFB.

---

## 3. Filosofia de Componentes: Server vs Client

Para garantir que o bundle de JavaScript baixado pelo navegador do leitor seja mínimo (cerca de 103 kB compartilhados), aplicamos uma separação estrita de responsabilidades:

| Componente | Tipo | Justificativa Técnica |
| :--- | :---: | :--- |
| `app/layout.tsx` | **Server** | Busca categorias no banco, injeta metadados globais (`google-adsense-account`) e bootstrap síncrono Consent Mode v2 sem código no cliente. |
| `app/(editorial)/layout.tsx` | **Server** | Injeta `<script async src="...adsbygoogle.js">` exclusivamente para rotas editoriais. |
| `app/(editorial)/page.tsx` | **Server** | Monta Hero, Grid e Sidebar estaticamente. |
| `app/(editorial)/noticias/[slug]/page.tsx` | **Server** | Renderiza conteúdo em Markdown e gera JSON-LD estruturado sem overhead de runtime. |
| `components/hero-featured.tsx` | **Server** | Renderiza imagens e metadados estáticos. |
| `components/news-card.tsx` | **Server** | Markup estático com classes de hover via Tailwind puro. |
| `components/tldr-box.tsx` | **Server** | Lista estática de bullets formatados. |
| `components/game-metadata-card.tsx`| **Server** | Renderiza tabela de especificações técnicas do jogo. |
| `components/community-sentiment-box.tsx`| **Server** | Exibe resumo de reações da comunidade. |
| `components/eeat-attribution-box.tsx`| **Server** | Card de conformidade editorial e link canônico. |
| `components/theme-toggle.tsx` | **Client** | Necessita de hooks de browser (`useTheme`, `useState`, `useEffect`) para alternar tema sem hidratação incorreta. |
| `components/share-buttons.tsx` | **Client** | Acessa `navigator.clipboard` e manipula eventos de clique de compartilhamento. |
| `components/header.tsx` | **Client** | Controla o estado de abertura/fechamento do menu mobile (`mobileMenuOpen`). |

---

## 4. Camada de Resiliência de Dados (Supabase + Fallback)

O módulo `lib/data/api.ts` atua como uma fachada resiliente. Ele abstrai o estado de conectividade do banco de dados:

```typescript
// Fluxo lógico em lib/data/api.ts
export async function getLatestPosts(limit = 12): Promise<Post[]> {
  // 1. Verifica se credenciais válidas do Supabase existem
  if (!isSupabaseConfigured) {
    return MOCK_POSTS.slice(0, limit);
  }

  try {
    const supabase = createServerClient();
    // 2. Consulta a tabela de posts com relacionamentos (categories, sources)
    const { data, error } = await supabase.from('posts').select(...);
    
    // 3. Se o banco estiver vazio ou retornar erro, comuta suavemente para os mocks
    if (error || !data || data.length === 0) {
      return MOCK_POSTS.slice(0, limit);
    }

    return data as Post[];
  } catch {
    // 4. Captura falhas de rede sem quebrar a renderização da página
    return MOCK_POSTS.slice(0, limit);
  }
}
```

### Vantagens dessa abordagem:
1. **Zero Downtime em Desenvolvimento**: Qualquer desenvolvedor pode clonar o projeto e rodar `npm run dev` com a interface 100% preenchida sem precisar subir credenciais do Supabase.
2. **Resiliência em Build**: Se a API do Supabase passar por instabilidade temporária durante a compilação do CI/CD, o build estático conclui com sucesso utilizando a base canônica de dados de demonstração.

---

## 5. Arquitetura de Imagens e Pipeline Híbrido de Capas

O AIGamePortal implementa uma arquitetura defensiva em **5 camadas** ([lib/services/cover-resolver.ts](../lib/services/cover-resolver.ts) e [lib/services/ai-cover-generator.ts](../lib/services/ai-cover-generator.ts)) para garantir que nenhuma notícia seja publicada com hotlinks de imprensa terceira, capas quebradas ou fotos genéricas fora de contexto. Consulte o guia completo em [docs/editorial-covers.md](editorial-covers.md).

### 5.1 Pipeline Híbrido de Resolução e Geração (`scripts/sync-news.ts` + `resolveEditorialCover`)

1. **Raspagem de Press Kits Oficiais (`press_kit`)**:
   - Coleta candidatos em ordem (`og:image` / `twitter:image` → `media:content` → `article.image` → `enclosure` anti-áudio → `media:thumbnail` / `<img>`).
   - Descarta URLs de logos/thumbnails pequenas (`isLikelyLowResOrLogoUrl`), CDNs bloqueadas por Cloudflare (`HOTLINK_BLOCKED_IMAGE_HOSTS`) e hotlinks de veículos jornalísticos terceiros (`THIRD_PARTY_PRESS_IMAGE_HOSTS`).
   - Valida dimensão real via leitura parcial (`Range: bytes=0-65535` em `probeRemoteImage`): prioriza `>= 1200px` (Google Discover) e aceita `>= 800px` em uma segunda passagem exclusivamente em canais oficiais antes de descartar a capa.
2. **Artwork Oficial Aprimorado (`rawg` / `steam`)**:
   - `fetchGameArtworkWithSource()` usa `buildGameArtworkSearchQueries()` (expansão de siglas como `KOTOR`, `GTA`, `FF`, `RE`, `MGS`, `TLOU` e remoção de sufixos editoriais como `Remake`, `Remastered`, `DLC`, `Patch`) e `isArtworkNameMatch()` (aceitando subtítulos oficiais e equivalência romano/arábico, mantendo proteção contra ordinais errados).
3. **Game Hub Associado (`hub`)**:
   - Reaproveita `banner_image_url` ou `cover_image_url` do Hub associado (desde que não seja Unsplash nem imprensa terceira e passe em `probeRemoteImage`).
4. **Geração Editorial Sob Demanda com Nano Banana 2.1 + Cloudflare R2 (`ai_generated`)**:
   - Quando não há artwork oficial, `generateAndUploadEditorialCover()` gera arte conceitual editorial `16:9` em `1K` (`1376×768`) usando `gemini-nano-banana-2.1` (fallback `gemini-3.1-flash-lite-image`) via `interactions.create` (`v1beta`), proibindo texto, logotipos, marcas d'água, escritórios corporativos e rostos reais.
   - Usa exclusivamente chaves Paid Tier isoladas (`GeminiPool.fromImageKeysOrEnv`: `GEMINI_IMAGE_API_KEY(S)` ou `gemini_api_keys.supports_image_generation = true`), respeita o teto diário BRT `MAX_AI_COVERS_PER_DAY` (padrão `10`), converte para JPEG sRGB progressivo via `sharp` e sobe em chave imutável `covers/YYYY/MM/<slug>-<6hex>.jpg` no Cloudflare R2 (`resolveR2CoversConfig`).
5. **Fallback Gamer Curado Anti-Repetição (`fallback`)**:
   - Em caso de indisponibilidade de chave paga, R2 ou teto atingido, `getFallbackCoverForCategory()` seleciona entre **48 capas gamer/tech verificadas (`w=1200`, 6–7 por categoria, zero fotos de escritório)** evitando repetir URLs presentes nas últimas matérias da Home.

### 5.2 Validador Centralizado de Imagens & Anti-SSRF (`isValidImageUrl` & `isAllowedImageHost`)

Tanto no script de ingestão quanto no frontend ([lib/utils.ts](../lib/utils.ts)), as funções `isValidImageUrl` e `isAllowedImageHost` atuam como barreira defensiva mandatória:
- **Mitigação Estrita de SSRF**: Bloqueia alvos locais e redes internas (`localhost`, `127.0.0.0/8`, `::1`, `169.254.169.254`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `metadata.google.internal`).
- **Allowlist First-Party & R2**: Inclui estaticamente `"*.madebyaigames.work"` (garantindo validação em Client Components como `NewsCard` e `ArticleCoverImage` para domínios R2 como `podcast.madebyaigames.work` e `media.madebyaigames.work`, com `"*.madebyai.work"` mantido transitoriamente durante a migração) e autoriza apenas o hostname exato configurado em `NEXT_PUBLIC_R2_COVERS_BASE_URL` / `R2_COVERS_PUBLIC_BASE_URL` / `R2_PUBLIC_BASE_URL` (sem wildcard aberto `*.r2.dev`), com injeção automática de `env.NEXT_PUBLIC_R2_COVERS_BASE_URL` no build via `resolvePublicR2CoversOrigin()` em `next.config.ts`.
- **Prevenção de Bypasses**: Validação com verificação de limites de domínio contra `ALLOWED_IMAGE_HOST_PATTERNS`, impedindo ataques de prefixo/sufixo falso (ex: `steamstatic.com.attacker.com`).
- **Validação de Formato e Descarte Ativo**: Rejeita formatos de áudio (`.mp3`, etc.), SVGs com placeholders 1x1 e CDNs conhecidas por bloqueio Cloudflare Bot Challenge (`images.nintendolife.com`).

### 5.3 Configuração Hardened do Next.js Image Optimization ([next.config.ts](../next.config.ts))

O Next.js opera com `images.unoptimized: true` (evitando custos e gargalos de transformação em proxy serverless com múltiplas CDNs externas) e **whitelist estrita de domínios auditados**, eliminando por completo wildcards globais (`**`):
- Array `images.remotePatterns` inclui o domínio próprio `*.madebyaigames.work` (mais compatibilidade transitória `*.madebyai.work` e eventual origin R2 customizada de capas), feeds oficiais (PlayStation, Xbox Wire, Nintendo, PC Gamer, Eurogamer, VGC, Gematsu, etc.), plataformas (Steam, Epic, RAWG, IGDB, GamerPower), e-commerces parceiros (Amazon, KaBuM!, Nuuvem) e CDNs editoriais (Unsplash, Reddit).
- A Content Security Policy (CSP) na diretiva `img-src` reflete os mesmos provedores de mídia autorizados, incluindo `https://*.madebyaigames.work` (e `https://*.madebyai.work` durante a transição) e a origin pública configurada do Cloudflare R2, enquanto `resolvePublicR2CoversOrigin()` expõe exclusivamente a origin HTTPS validada (sem placeholders/localhost) em `env.NEXT_PUBLIC_R2_COVERS_BASE_URL` para a allowlist client-side.

### 5.4 Proteção nos Componentes de Interface & Transparência IA

Os componentes visuais ([NewsCard](../components/news-card.tsx), [HeroFeatured](../components/hero-featured.tsx) e [ArticleCoverImage](../components/article-cover-image.tsx)) nunca invocam `<Image />` com dados crus do banco. Eles validam `isValidImageUrl(post.cover_image_url)`: em cards e hero exibe-se gradiente escuro quando ausente, enquanto `<ArticleCoverImage />` exibe `/og-image.png` (`1200x630`) com `priority` e `fetchPriority="high"` mantendo `aspect-[16/9]` fixo para preservar LCP e CLS = 0. Quando `isAiGenerated` é verdadeiro (`post.cover_source === "ai_generated"` ou URL R2 `/covers/`), `<ArticleCoverImage />` renderiza uma legenda discreta `<figcaption>` *"Ilustração editorial gerada por IA — Made By AI Games"* exclusivamente na página da matéria (mantendo os cards da Home limpos).

### 5.5 Tipografia com `next/font`

- Fontes `Inter` (leitura editorial) e `Outfit` (estética gamer) são carregadas com `display: "swap"` e declaradas como variáveis CSS (`--font-inter`, `--font-outfit`), sem gerar requisições de rede em tempo de execução para servidores do Google.

### 5.6 Blindagem de Automações CI/CD (GitHub Actions)

Para mitigar vulnerabilidades de **Expression / Command Injection** (OWASP Top 10 CI/CD):
- Nenhum workflow interpola expressões não confiáveis (`${{ github.event.inputs... }}`) diretamente em blocos de script `run: |`.
- Todos os inputs de operadores são obrigatoriamente passados através de variáveis de ambiente intermediárias no bloco `env:` do step.
- O script bash aplica validação estrita de formato via regex antes de compilar argumentos para a CLI da aplicação (`send-weekly-newsletter.ts`).

---

## 6. Distribuição Multi-canal Automática (Fase 2)

Para maximizar a tração orgânica e o engajamento imediato com a comunidade gamer, o pipeline integra o módulo [lib/services/social-publisher.ts](file:///d:/IAProjects/AIGamePortal/lib/services/social-publisher.ts), acionado imediatamente após a persistência do post no banco de dados e a revalidação do ISR.

### 6.1 Princípios de Resiliência e Falha Segura (Non-Blocking)
- **Desacoplamento Estrito**: Falhas em redes sociais (rate limit da API do X/Twitter, timeout no Telegram ou tokens ausentes) **nunca** abortam nem invalidam o salvamento da notícia no Supabase.
- **Execução Concorrente**: Utiliza `Promise.allSettled` para disparar Telegram e Twitter simultaneamente, isolando falhas por canal.
- **Degradação Graciosa**: Quando as credenciais de uma rede social não estão presentes no ambiente, o canal é ignorado emitindo apenas um aviso de log estruturado (`skipped: true`).

### 6.2 Social Copywriter Adaptativo
- **Ganchos Gamer**: Emojis temáticos (`🎮`, `🚨`, `💥`) e detecção de credibilidade (se `is_rumor: true`, prefixa obrigatoriamente `🚨 [RUMOR]`).
- **Telegram**:
  - Envio de foto em alta resolução via `sendPhoto` com fallback para `sendMessage`.
  - Legenda rica com formatação HTML sanitizada (`parse_mode: 'HTML'`).
  - Botão inline interativo *"Ler Matéria Completa 🎮"* com link canônico para o portal.
- **X (Twitter)**:
  - Integração oficial com `twitter-api-v2` sob OAuth 1.0a User Context, com validação anti-placeholder em `resolveTwitterCredentials()`.
  - **Governança de Custo & Prioridade (`/admin/redes` + `lib/utils/news-priority.ts`)**: filtro editorial (`high_impact`, `official_only`, `all`), confiabilidade mínima (`1–5`), controle de rumores, filtro por categorias e teto diário no fuso BRT (`America/Sao_Paulo`).
  - **Auto-pausa Inteligente**: erros fatais (`HTTP 402/401/403`) desativam `is_twitter_enabled` automaticamente no banco (`autoPauseTwitterChannel`) e ativam circuit breaker em memória no mesmo run (sem afetar Telegram/Discord).
  - **Escolha Com URL vs. Sem URL**: permite alternar entre envio com link canônico (`t.co` de 23 caracteres, ~US\$ 0,20/post) ou CTA textual sem links/domínios (*"🔗 Leia a matéria completa no link da bio!"*, ~US\$ 0,015/post), sempre com compressão progressiva garantindo `<= 280` caracteres.
  - Hashtags estratégicas geradas dinamicamente com base na categoria e plataformas do jogo.

### 6.3 Viralidade Orgânica & Compartilhamento por Visitantes ([components/share-buttons.tsx](file:///d:/IAProjects/AIGamePortal/components/share-buttons.tsx))
Enquanto o `social-publisher.ts` cuida do broadcast autônomo da redação por bots, o portal conta com uma arquitetura de distribuição orgânica pelos próprios leitores em dois contextos essenciais:
1. **Nas Miniaturas e Feeds (`NewsCard` e `HeroFeatured`)**:
   - Botão flutuante na thumbnail com efeito vidro fosco (`backdrop-blur-md bg-black/60`) que revela um menu popover suspenso sem redirecionar o usuário para a matéria, graças ao isolamento rigoroso de eventos de clique (`stopPropagation` e `preventDefault`).
   - Permite que o leitor compartilhe uma notícia impactante instantaneamente sem a fricção de carregar a página inteira.
2. **Na Leitura da Matéria (`app/(editorial)/noticias/[slug]/page.tsx`)**:
   - Barra compacta no topo editorial e barra expandida no rodapé pós-artigo com foco em conversão e engajamento comunitário.
3. **Mecanismo de Conteúdo Enriquecido (Payload Builder)**:
   - **WhatsApp**: Mensagem pré-formatada em Markdown do WhatsApp com emojis temáticos, título em negrito (`*título*`), resumo/gancho editorial (`post.excerpt` ou `post.tldr[0]`) e chamada de ação clara antes da URL canônica absoluta.
   - **X (Twitter)**: Hook com emojis, título, resumo sintetizado com cálculo matemático estrito que garante respeito absoluto ao limite de **280 caracteres** de contas gratuitas (Free Tier), descontando a conversão t.co da URL (23 caracteres), hashtags e margem de segurança. Garante a renderização da thumbnail em destaque gerando cartões no formato `summary_large_image` via metatags OpenGraph/Twitter Cards (`twitter:card`, `twitter:image` em HTTPS e dimensões 1200x630).
   - **Telegram**: Post estruturado com formatação, bullets de resumo e hashtags.
   - **Facebook**: Parâmetro `quote` otimizado para enriquecer os cartões OpenGraph (`og:image`, `og:title`, `og:description`).
   - **Reddit**: Título com tag `[Notícia Gamer]` e link post nativo.
   - **Web Share API Nativa**: Acionamento da gaveta nativa do sistema operacional em dispositivos móveis (`navigator.share`), permitindo compartilhar em qualquer app instalado (Instagram Stories, Discord, Signal, etc.).

---

## 7. Módulo de Afiliados Inteligentes & Monetização (Fase 3)

O sistema de afiliados foi desenhado para maximizar a conversão orgânica sem comprometer a experiência de leitura e mantendo **estrita conformidade com as diretrizes de links pagos do Google (E-E-A-T)**.

### 7.1 Injetor Inteligente de Links Contextuais ([lib/services/affiliate-matcher.ts](file:///d:/IAProjects/AIGamePortal/lib/services/affiliate-matcher.ts))
- **Casamento de Palavras-chave com Prioridade**: As palavras-chave do catálogo são ordenadas pelo comprimento em ordem decrescente (ex: `"PlayStation 5 Pro"` tem precedência sobre `"PS5"`, evitando substituições fragmentadas).
- **Proteção Estrutural de Conteúdo**: O analisador ignora cabeçalhos Markdown (`#`, `##`, `###`), blocos de código e links pré-existentes.
- **Teto de Densidade**: Limita a inserção a no máximo 2 a 3 links contextuais por artigo, evitando poluição visual e alertas anti-spam.
- **Conformidade Google E-E-A-T**: Todo link contextual gerado inclui obrigatoriamente os atributos:
  ```html
  rel="sponsored nofollow" target="_blank"
  ```
  Isso protege o portal de penalizações manuais ou algorítmicas de PageRank do Google.

### 7.2 Rota de Redirecionamento e Rastreamento ([app/api/out/[id]/route.ts](file:///d:/IAProjects/AIGamePortal/app/api/out/[id]/route.ts))
- **Tratamento de Requisição**: `GET /api/out/[id]?postId=...&ref=...`
- **Persistência Pós-Resposta (`after()` de `next/server`)**: O evento de clique é agendado via `scheduleAfterResponse()` em `lib/utils/after-response.ts` (evitando congelamento serverless após o redirect `307`) com gravação restrita a `service_role`, validação de UUID e filtro anti-prefetch/bot.
- **Redirecionamento Rápido**: Retorna status **HTTP 307 (Temporary Redirect)** diretamente para a `affiliate_url` do parceiro com cabeçalhos `Cache-Control: no-store` para assegurar a contagem exata de cada acesso.
- **Fail-Safe**: Identificadores inválidos ou produtos desativados redirecionam instantaneamente para `getSiteUrl()`, sem expor mensagens de erro cruas ao usuário.
- **Cobertura Uniforme**: Além do markdown editorial e `AffiliateDealCard`, o box *"Onde Comprar"* de `/jogos/[slug]`, os fallbacks de `AdBanner.tsx` (via `<a>` nativo sem prefetch + `postId`) e os cards de ofertas da newsletter semanal (`?ref=newsletter`) trafegam por `/api/out/[id]`.

### 7.3 Card Gamer de Recomendação ([components/AffiliateDealCard.tsx](file:///d:/IAProjects/AIGamePortal/components/AffiliateDealCard.tsx))
- Posicionado estrategicamente ao término da matéria.
- Destaca a melhor oferta identificada para o jogo ou console em questão (`findBestAffiliateDeal`).
- Inclui badge *"Oferta Recomendada"*, preço estimado em BRL, nome da loja parceira e call-to-action de alta conversão.
- Exibe de forma transparente o aviso E-E-A-T: *"Comprando pelos nossos links, o portal pode receber uma comissão sem custo adicional para você."*

### 7.4 As 4 Camadas de Automação Integral
1. **Auto-Cadastro por IA (`scripts/sync-news.ts`)**: No momento em que o pipeline jornalístico publica uma notícia de jogo, o sistema cadastra autonomamente o produto na Amazon Brasil com a tag `aigameportal-20`.
2. **Smart Search Fallback (`app/api/out/search/route.ts`)**: Para matérias sem produtos físicos específicos, o sistema gera links de busca direcionada na Amazon Brasil com tracking completo, alcançando 100% de cobertura de monetização passiva.
3. **Auditoria Autônoma por Cron (`scripts/sync-affiliates.ts`)**: Rotina de background para auditar e reforçar a tag da Amazon Brasil em todos os links e garantir que parceiros inativos (KaBuM! e Nuuvem) permaneçam pausados até liberação.
4. **Portal Administrativo Visual (`/admin/afiliados`)**: Interface visual para controle total pelo administrador.

### 7.5 Subsistema de Administração Segura (`/admin/afiliados`)
- **Autenticação Server-Side**: Proteção via cookie HTTP-only `admin_session` gerado por comparação segura com `ADMIN_SECRET_KEY`.
- **Prevenção de Indexação**: Metadados de página configurados com `robots: { index: false, follow: false }` e bloqueio explícito no `robots.txt` para proteger a área contra indexação nos motores de busca.
- **Operação em Tempo Real**: Gestão visual de catálogo, métricas de cliques por produto e botões liga/desliga integrados diretamente ao banco Supabase.

---

## 8. Mídia Programática & Otimização de Core Web Vitals (Fase 3)

### 8.1 Prevenção Absoluta de Cumulative Layout Shift (CLS = 0)
Anúncios dinâmicos de redes como Google AdSense frequentemente degradam a métrica de **Cumulative Layout Shift (CLS)** ao empurrar abruptamente o conteúdo da página quando o script remoto injeta um `<iframe>` de altura desconhecida. Para resolver esse problema estruturalmente:
1. **Dimensionamento Antecipado Obrigatório**: O componente `<AdBanner />` implementa contêineres com altura mínima estrita reservada via Tailwind CSS (`min-h-[inherit]` no wrapper interno) antes de qualquer execução de JavaScript:
   - `in-article-top`: `min-h-[330px] md:min-h-[170px]` (reservado para 300x250 no mobile e 728x90 no desktop + cabeçalho/rodapé do bloco).
   - `in-article-mid`: `min-h-[340px]` (reservado para 300x250/336x280 + cabeçalho/rodapé).
   - `sidebar-sticky`: `min-h-[680px]` (reservado para 300x600 skyscraper na lateral de leitura + cabeçalho/rodapé).
   - `<AffiliateDealCard />` também reserva `min-h-[300px] sm:min-h-[220px]` e `<ArticleCoverImage />` reserva `aspect-[16/9]` fixo com fallback para `/og-image.png`.
2. **Isolamento Visual Neutro**: O contêiner de anúncio possui background neutro sutil (`bg-zinc-100/80 dark:bg-gamer-900/60`), borda delimitadora tracejada e label regulatória `"PUBLICIDADE"` permanente. Quando o anúncio é carregado, ele substitui a área sem qualquer salto visual ou re-flow no navegador.

### 8.2 Inserção Dinâmica no Corpo da Notícia ([lib/utils/content-parser.tsx](file:///h:/IAProjects/AIGamePortal/lib/utils/content-parser.tsx))
- O helper `splitContentForMidArticleAd` analisa os blocos de texto e conta unicamente parágrafos autênticos, ignorando cabeçalhos `#`, blockquotes `>`, listas `-`, tabelas `|` ou blocos de código ````.
- O bloco `in-article-mid` é inserido de forma não-destrutiva exatamente após o 3º parágrafo da matéria, maximizando o CTR (Click-Through Rate) e respeitando as normas da Coalition for Better Ads.

### 8.3 Fallback Inteligente & Prevenção de Banners Vazios (Zero Blank Space)
O sistema foi arquitetado para **nunca deixar espaços pretos/brancos vazios** no portal:
- **Estratégia Default-Visible**: O banner de Fallback ("Destaques Gamer" com ofertas da Amazon Brasil ou Telegram) permanece montado e visível por padrão desde o primeiro instante de renderização.
- **Detecção Confiável por `MutationObserver`**: O componente monitora o atributo oficial `data-ad-status` no `<ins class="adsbygoogle">`. Apenas quando o Google AdSense reporta explicitamente `data-ad-status="filled"` o fallback dá lugar ao anúncio programático.
- **Tratamento de Ambientes Restritos**: Em `localhost`, redes com bloqueador de anúncios (AdBlock) ou em contas do AdSense com domínios pendentes de aprovação pelo Google, o AdSense não entrega criativos. O sistema detecta esse comportamento em 1.2 segundos (ou instantaneamente em erros/unfilled) e mantém a exibição do Fallback sem qualquer falha visual.
- **Roteamento Comissionado Protegido**: Todos os cliques em produtos no fallback trafegam por `/api/out/[id]` usando tags `<a>` nativas (sem prefetch automático do App Router), propagando `postId` nas páginas de notícia e gravando telemetria via `after()` de `next/server`.

### 8.4 Isolamento de Rotas Editoriais, Consent Mode v2 e Carregamento Assíncrono ([app/layout.tsx](../app/layout.tsx) & [app/(editorial)/layout.tsx](../app/(editorial)/layout.tsx))
- O layout raiz (`app/layout.tsx`) emite a metatag `google-adsense-account` validada por `resolveAdsenseClientId()` (`lib/config/adsense.ts`) e executa no `<head>` o bootstrap síncrono do **Google Consent Mode v2** (`lib/config/consent.ts`), definindo defaults seguros (`denied` + `requestNonPersonalizedAds = 1` antes do consentimento) sem realizar requisições de rede.
- A tag nativa `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5055819087281911" crossOrigin="anonymous" />` é renderizada exclusivamente em `app/(editorial)/layout.tsx`, isolando rotas editoriais das rotas sem conteúdo de publisher (`/admin/*`, `/busca`, `/newsletter/*`, `404` e `error`) sem quebrar o ISR nem adicionar atributos `data-nscript`.

---

## 9. Automação e Bots para o Discord (Fase 4)

O AIGamePortal integra uma arquitetura de bots baseada em **Discord Webhooks Serverless** para construir um canal comunitário proprietário de alto engajamento, sem necessidade de servidores WebSocket contínuos:

### 9.1 Rastreador de Jogos Grátis ([scripts/discord-bot.ts](file:///d:/IAProjects/AIGamePortal/scripts/discord-bot.ts))
- **Execução por Cron**: Agendado no GitHub Actions a cada 2 horas (`.github/workflows/cron-discord-deals.yml`).
- **Fonte Externa**: GamerPower API (`https://www.gamerpower.com/api/giveaways?type=game`) monitorando Epic Games Store, Steam, GOG e Prime.
- **Deduplicação Determinística**: Persistência na tabela Supabase `public.free_games_history` por `deal_id` com fallback local (`scratch/free_games_history.json`).
- **Rich Embeds Interativos**:
  - Cor esmeralda `#10B981` com emoji `🚨 JOGO GRÁTIS: [Título]`.
  - Capa HD, preço original cortado (`De ~~$XX~~ por GRÁTIS!`) e data limite formatada em PT-BR.
  - ActionRow com Link Buttons para resgate direto e links Markdown inline.

### 9.2 Disparo de Breaking News Nível 5/5 ([lib/services/discord-notifier.ts](file:///d:/IAProjects/AIGamePortal/lib/services/discord-notifier.ts))
- Integrado ao Passo G do pipeline jornalístico (`scripts/sync-news.ts`).
- Avalia gatilhos de impacto crítico (consoles de nova geração, revelações mundiais e abalos de mercado).
- Dispara Rich Embed vermelho `#DC2626` imediatamente para o canal `#plantao-noticias` via webhook assíncrono e tolerante a falhas.

### 9.3 Painel Administrativo Exclusivo ([/admin/discord](file:///d:/IAProjects/AIGamePortal/app/admin/discord/page.tsx))
- **Isolamento Modular**: Painel independente dos módulos de afiliados e newsletter com autenticação via `admin_session`.
- **Padrão Desabilitado por Segurança**: Inicializa com envios 100% desabilitados em `public.discord_settings` (`is_deals_enabled: false` e `is_news_enabled: false`), bloqueando execuções de cron e disparos de notícias até habilitação expressa.
- **Controles Granulares**: Chaves mestras independentes para Deals e News, com campo de justificativa de pausa.
- **Link Público de Convite Editável**: Gestão de `discord_settings.invite_url` com precedência **Banco > `.env` > Padrão**, validação ao vivo na API do Discord (`action: "verify_invite"`) e revalidação automática do layout (`revalidatePath("/", "layout")`) sem redeploy.
- **Diagnóstico & Testes**: Monitoramento de URLs com token mascarado e botões de disparo de teste em tempo real.
- **Histórico & Auditoria**: Visualização e busca de todos os alertas disparados no acervo com paginação server-side.

---

## 10. Edge Caching & Telemetria B2B (Fase 4 - MediaTech)

O portal foi arquitetado para suportar **picos massivos de mais de 100.000 visualizações com zero custo adicional de servidor**, viabilizando a conversão do portal em uma **MediaTech B2B de Alta Rentabilidade**:

```mermaid
flowchart LR
    A[Usuário Final] --> B[Cloudflare Edge Global - 330+ Cidades]
    B -->|Cache HIT 98%+| C[HTML Estático & AVIF/WebP < 30ms]
    B -->|s-maxage 1800s Expirado| D[Next.js App Router Origin]
    D -->|ISR Regeneração em Background| E[(Supabase PostgreSQL)]

    F[Anunciantes & Marcas B2B] --> G[Painel /admin/metricas]
    G --> H[KPIs de Patrocínio & Cobertura]
    G --> I[Cálculo de CAC: IA R$ 0,0015 vs Humano R$ 45,00]
    G --> J[Gerador de Pitch Deck Comercial A4/PDF]
```

### 10.1 Políticas de Edge Caching ([next.config.ts](file:///d:/IAProjects/AIGamePortal/next.config.ts))
- **Páginas de Notícias, Categorias e Hubs**:
  * `Cache-Control: public, s-maxage=1800, stale-while-revalidate=86400`
  * `CDN-Cache-Control` e `Cloudflare-CDN-Cache-Control`: Forçam o edge da Cloudflare a reter o HTML por 30 minutos e servir versões cacheadas instantaneamente durante revalidação assíncrona.
- **Otimização de Imagens de Mídia**:
  * Formatos AVIF e WebP ativados com `minimumCacheTTL: 86400` (24h).
  * Lista segura de `remotePatterns` para os principais portais de notícias de games (PlayStation Blog, Xbox Wire, Nintendo Life, PC Gamer, Eurogamer, Steam, Epic Games, Amazon).

### 10.2 Contagem de Visualizações Compatível com ISR & Edge Caching
Para medir audiência real das matérias sem desativar o cache estático/CDN (`Cache-Control: public, s-maxage=1800`) das páginas públicas:
- A página da notícia ([app/(editorial)/noticias/[slug]/page.tsx](../app/(editorial)/noticias/[slug]/page.tsx)) renderiza o componente invisível `<PostViewTracker slug={post.slug} />`.
- No navegador do leitor, `PostViewTracker` deduplica o evento por sessão via `sessionStorage` e dispara `POST /api/posts/[slug]/view` com `keepalive: true`.
- O endpoint [app/api/posts/[slug]/view/route.ts](file:///h:/IAProjects/AIGamePortal/app/api/posts/[slug]/view/route.ts) descarta crawlers conhecidos via `User-Agent`, aplica rate limit de `1` req/`300s` por IP + slug e executa a RPC atômica `increment_post_views(post_slug)` no Supabase.
- Na sidebar, o ranking **Mais Lidas da Semana** exibe a contagem de views apenas quando `post.views_count > 100`.

### 10.3 Rota de Telemetria Interna ([/api/metrics/summary](file:///h:/IAProjects/AIGamePortal/app/api/metrics/summary/route.ts))
- Consolidação server-side dos dados de postagens, intenção comercial de afiliados e audiência da newsletter.
- Mecanismo de **in-memory cache de 5 minutos (300s)** para mitigar qualquer sobrecarga no PostgreSQL em consultas sucessivas.
- Resposta cacheada no Edge com `s-maxage=300, stale-while-revalidate=600`.

### 10.4 Painel Executivo B2B ([/admin/metricas](file:///h:/IAProjects/AIGamePortal/app/admin/metricas/page.tsx))
- **Acesso Seguro Duplo**: Suporta autenticação direta por query param (`?key=...`) para diretores comerciais ou cookie seguro `admin_session`.
- **KPIs Estratégicos (Página 5 do Plano de Negócios)**:
  * Distribuição por plataforma (PlayStation, Xbox, PC Gaming, Nintendo).
  * Eficiência de produção (CAC de Conteúdo IA de R$ 0,0015/artigo vs R$ 45,00 de redação tradicional).
  * Funil de e-commerce com taxa de conversão estimada e GMV gerado.
  * Assinantes ativos de newsletter e métricas de retenção.
- **Exportador de Pitch Deck de Mídia**: Gera relatórios comerciais formatados em Markdown executivo, cópia instantânea, exportação JSON e impressão amigável A4/PDF.

---

## 11. Arquitetura de Fontes Multi-Tier e Enriquecimento Estruturado (Itens 1, 2, 3 e 4)

Para manter o compromisso editorial de autoridade e integridade factual sem alucinações, o pipeline de ingestão opera sob uma classificação em 3 camadas (Multi-Tier) combinada a enriquecimento via APIs abertas de dados:

```mermaid
flowchart LR
    subgraph T1["Tier 1: Fontes Primárias (Oficiais)"]
        direction TB
        T1A["PlayStation Blog"]
        T1B["Xbox Wire"]
        T1C["Nintendo Everything / Life"]
        T1D["Steam News (Valve)"]
        T1E["Games Press (Press Releases)"]
    end

    subgraph T2["Tier 2: Jornalismo Internacional"]
        direction TB
        T2A["VGC (Video Games Chronicle)"]
        T2B["Eurogamer & Digital Foundry"]
        T2C["Gematsu (Oriente / JRPGs)"]
        T2D["PC Gamer & Rock Paper Shotgun"]
        T2E["Destructoid & GamesIndustry.biz"]
    end

    subgraph T3["Tier 3: Comunidades Moderadas"]
        direction TB
        T3A["r/Games (Atom RSS)"]
        T3B["r/GamingLeaksAndRumours"]
    end

    subgraph INGEST["Pipeline Central (scripts/sync-news.ts)"]
        P1["Parser RSS/Atom + Anti-429 UA"]
        P2["Extrator de Link Externo [link]"]
        P3["Deduplicação URL + Vetorial 768d"]
        P4["Gemini 1.5 Flash (Redação & SEO)"]
    end

    subgraph ENRICH["Enriquecimento por API (Item 3)"]
        RAWG["RAWG API / OpenCritic"]
        GENR["lib/services/game-enricher.ts"]
    end

    T1 --> INGEST
    T2 --> INGEST
    T3 --> INGEST
    INGEST --> GENR
    GENR --> RAWG
    GENR --> DB[(Supabase: posts + game_hubs)]
```

### 11.1 Classificação e Governança Editorial
- **Tier 1 (Fatos Consolidados / 100% Oficiais)**: Canais de comunicação direta de fabricantes, lojas e distribuidoras. A IA classifica automaticamente com nota `5/5` e `is_rumor: false`.
- **Tier 2 (Jornalismo Investigativo Internacional)**: Veículos consolidados com histórico de furos, checagem e credibilidade global comprovada. Classificados com nota `4-5/5`. *(Nota: Portais brasileiros foram expressamente desqualificados e removidos da esteira por critérios de confiabilidade editorial).*
- **Tier 3 (Comunidades Auditadas & Vazamentos)**: Subreddits de alta moderação (`r/Games`) e catalogação de rumores (`r/GamingLeaksAndRumours`). Itens de vazamentos recebem salvaguarda mandatória: `is_rumor: true`, nota de confiabilidade de `1 a 3/5` e aviso explícito de cautela para o leitor.

### 11.2 Tratamento Específico de Feeds Atom do Reddit
- **User-Agent Customizado**: Requisições com User-Agent genérico sofrem bloqueio HTTP 429 pelo Reddit. O `rss-parser` opera com `MadeByAIGames/1.0 (Gaming News Aggregator; +https://madebyaigames.com)`.
- **Resolução de Link Original**: Em postagens que referenciam matérias jornalísticas externas (`<a href="...">[link]</a>`), o scraper extrai e redireciona a busca diretamente para a URL primária, garantindo fidelidade de texto e extração de capas em alta resolução.

### 11.3 Camada de Enriquecimento Estruturado (`lib/services/game-enricher.ts`)
- Após a estruturação inicial pelo Gemini, o sistema consulta APIs públicas de metadados de videogames (RAWG Video Games Database e OpenCritic).
- **Dados complementados sem alterar schemas**: Estúdio desenvolvedor, publicadora, data exata de lançamento e notas consolidadas do Metacritic/OpenCritic.
- **Tolerância a Falhas (Graceful Degradation)**: Se a API externa estiver sem chave configurada, demorar mais de 3 segundos ou atingir limite de cota, os dados originais são preservados integralmente sem bloquear a publicação.

---

## 12. Observabilidade, Telemetria & Resiliência de Agentes de IA

Para assegurar estabilidade contínua em uma arquitetura orientada a agentes de inteligência artificial, o sistema adota um subsistema centralizado de observabilidade e resiliência ([lib/services/logger.ts](file:///d:/IAProjects/AIGamePortal/lib/services/logger.ts) e [app/admin/logs](file:///d:/IAProjects/AIGamePortal/app/admin/logs)):

```mermaid
flowchart TD
    subgraph Execucao_Agentes ["Execução de Agentes & Automações"]
        WRITER["ai_writer (Gemini 1.5 Flash)"]
        EMBED["ai_embedding (text-embedding-004)"]
        HUB["ai_hub (Hub Matcher / Auto-create)"]
        SOCIAL["social_* (X, Telegram, Discord, Instagram)"]
    end

    subgraph Camada_Resiliencia ["Camada de Resiliência & Tratamento"]
        TRY{Tentativa de Execução}
        RETRY{Erro Transitório?}
        FALLBACK["Fallback de Modelo / Modelo Secundário"]
        FAIL["Falha Permanente / task_completed = false"]
        OK["Sucesso / task_completed = true"]
    end

    subgraph Subsistema_Logging ["Subsistema de Logging & Telemetria"]
        SANIT["Sanitizador Criptográfico (CWE-117 / CWE-532)"]
        DEDUP{Erro Idêntico no Mesmo Minuto?}
        INC_CNT["Incrementa repeat_count (+1)"]
        INSERT_DB["INSERT em public.ai_system_logs"]
    end

    WRITER --> TRY
    EMBED --> TRY
    HUB --> TRY
    SOCIAL --> TRY

    TRY -->|Erro| RETRY
    RETRY -->|Sim| FALLBACK
    FALLBACK --> TRY
    RETRY -->|Exaurido / Bloqueio| FAIL
    TRY -->|Sucesso| OK

    FAIL --> SANIT
    OK --> SANIT

    SANIT --> DEDUP
    DEDUP -->|Sim| INC_CNT
    DEDUP -->|Não| INSERT_DB
```

### 12.1 Princípios de Resiliência Implementados
1. **Falhas Não-Bloqueantes (Non-Blocking Failures)**:
   - Uma falha em rede social (ex: `TWITTER_CREDITS_DEPLETED`, `TWITTER_UNAUTHORIZED_401`, `TWITTER_FORBIDDEN_403`) ou erro ao gerar imagem de enriquecimento nunca interrompe o ciclo principal nem aborta a gravação da notícia no portal; no caso de falhas fatais do X com `twitter_auto_pause_enabled = true`, o canal do X é auto-pausado imediatamente em `social_settings` e via circuit breaker em memória.
   - O pipeline registra a falha com `task_completed = false`, marca a ocorrência para posterior auditoria humana e prossegue com a entrega da notícia no site.
2. **De-duplicação Consecutiva em Memória**:
   - Falhas repetidas dentro da mesma janela de 60 segundos são agregadas no mesmo registro (`repeat_count`), prevenindo estouro de conexões e inchaço do banco.
3. **Isolamento de Segurança e Zero Permissões Públicas**:
   - Toda a telemetria é selada sob Row Level Security restrita à `service_role`. Visitantes comuns e usuários autenticados comuns não possuem visibilidade nem acesso aos logs do sistema.
4. **Governança Operacional via Painel Administrativo**:
   - O painel `/admin/logs` permite filtrar tarefas incompletas, auditar a causa-raiz com stack traces já higienizados e marcar o incidente como resolvido (`resolved_by`).








