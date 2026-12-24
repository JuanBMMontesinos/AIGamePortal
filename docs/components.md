# Catálogo de Componentes de UI — AIGamePortal

Este documento detalha todos os componentes visuais desenvolvidos para o **AIGamePortal**, incluindo suas interfaces de props, comportamentos interativos, dependências e padrões de acessibilidade.

---

## 1. Componentes Estruturais Globais

### `<Header categories={categories} discordInviteUrl={discordInviteUrl} />`
- **Arquivo**: [components/header.tsx](file:///d:/IAProjects/AIGamePortal/components/header.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  interface HeaderProps {
    categories: Category[];
    discordInviteUrl?: string;
  }
  ```
- **Funcionalidades**:
  - Logo gamer minimalista com gradiente dinâmico (`from-brand-purple to-brand-cyan`).
  - Barra de status de micro-ticker no topo indicando se o pipeline de IA está ativo, quantidade de fontes monitoradas e atalhos discretos para as redes sociais oficiais (`<SocialLinks variant="header" discordUrl={discordInviteUrl} />`).
  - Navegação responsiva de categorias com destaque para a rota ativa via `usePathname()`.
  - Botão alternador de tema claro/escuro (`<ThemeToggle />`).
  - Gaveta móvel (drawer) com navegação completa e grade de canais sociais (`<SocialLinks variant="mobile" discordUrl={discordInviteUrl} />`) para telas menores que `1024px`.
- **Acessibilidade**: Atributos `aria-label` em botões e navegação semântica com `<header>` e `<nav>`.

---

### `<Footer discordInviteUrl={discordInviteUrl} />`
- **Arquivo**: [components/footer.tsx](file:///d:/IAProjects/AIGamePortal/components/footer.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface FooterProps {
    discordInviteUrl?: string;
  }
  ```
- **Funcionalidades**:
  - Banner superior de garantia editorial E-E-A-T e política anti-alucinação.
  - Quatro colunas estruturadas: Identidade da Marca (com botões de comunidades oficiais via `<SocialLinks variant="footer" discordUrl={discordInviteUrl} />`), Plataformas, Governança/Transparência (incluindo link direto para `/feed.xml`) e Feeds Homologados.
  - Barra inferior (Bottom Bar) com copyright, termos de uso, link de reporte e ícones minimalistas de redes sociais (`<SocialLinks variant="footer-bottom" discordUrl={discordInviteUrl} />`).

---

## 2. Componentes de Feed e Homepage

### `<HeroFeatured post={post} />`
- **Arquivo**: [components/hero-featured.tsx](file:///d:/IAProjects/AIGamePortal/components/hero-featured.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface HeroFeaturedProps {
    post: Post;
  }
  ```
- **Funcionalidades**:
  - Destaque visual principal da Homepage com aspecto cinematográfico.
  - Imagem de capa otimizada via `next/image` com flag `priority={true}` para otimizar a métrica **LCP (Largest Contentful Paint)**.
  - **Guarda de Imagem Segura**: Validação defensiva via `isValidImageUrl` que impede renderização de formatos inválidos ou áudios `.mp3`.
  - Camadas de gradiente escuro (`from-zinc-950 via-zinc-950/70 to-transparent`) que preservam o contraste do texto mesmo em imagens claras.
  - Badges informativas: Categoria, Plataformas suportadas (filtradas via `sanitizePlatformTags` para ocultar placeholders/frases longas), tempo de leitura e data relativa.
  - **Compartilhamento Rápido Duplo**: Integração do `<ShareButtons variant="thumb" />` no overlay superior da imagem e `<ShareButtons variant="compact" />` na barra de ações inferior ao lado do CTA de leitura completa.

---

### `<NewsCard post={post} priority={priority} />`
- **Arquivo**: [components/news-card.tsx](file:///d:/IAProjects/AIGamePortal/components/news-card.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  interface NewsCardProps {
    post: Post;
    priority?: boolean;
  }
  ```
- **Funcionalidades**:
  - Card responsivo para exibição no grid de notícias.
  - **Guarda Defensiva de Capa**: Renderiza a imagem via `next/image` apenas se validada por `isValidImageUrl()`. Em caso de URL inválida, exibe o placeholder gradiente gamer com ícone de raio neon sem quebrar o layout.
  - Efeito suave de zoom na capa no estado `:hover` (`group-hover:scale-105 duration-500`).
  - **Quick Share na Thumbnail (`variant="thumb"`)**: Botão flutuante no canto superior direito da miniatura com efeito vidro fosco (`backdrop-blur-md bg-black/60`). Ao clicar, abre um popover elegante com acesso rápido às redes (WhatsApp, X, Telegram, Facebook, Reddit e Copiar Link) com isolamento rigoroso de eventos (`stopPropagation` e `preventDefault`) para não disparar navegação para o artigo.
  - **Bullet point rápido de TL;DR**: Exibe o primeiro fato resumido da matéria diretamente no card, economizando tempo de navegação do leitor.
  - Badges de plataforma flutuantes com efeito de vidro fosco (`backdrop-blur-md`), filtradas por `sanitizePlatformTags()` para não exibir fallbacks de texto longo sobre a capa.

---

### `<Sidebar trendingPosts={trendingPosts} categories={categories} discordInviteUrl={discordInviteUrl} />`
- **Arquivo**: [components/sidebar.tsx](file:///d:/IAProjects/AIGamePortal/components/sidebar.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface SidebarProps {
    trendingPosts: Post[];
    categories: Category[];
    pulsePosts?: Post[];
    showAdBanner?: boolean;
    featuredProduct?: AffiliateProduct | null;
    discordInviteUrl?: string;
  }
  ```
- **Funcionalidades**:
  - **Ranking Mais Lidas**: Lista ordenada numericamente (#1 a #5) exibindo o contador formatado de visualizações apenas quando `post.views_count > 100` (evitando exibição de `"0 views"` em matérias novas).
  - **Pulso de Sentimento da Comunidade Dinâmico**: Extrai dados reais do Supabase a partir dos campos `post.game_metadata.game_name` e `post.community_sentiment`, calculando barras de progresso proporcionais com score de hype/aprovação e **links clicáveis diretos** para a matéria correspondente (`/noticias/[slug]`). Conta com fallback para tópicos em alta caso o banco esteja vazio.
  - **Atalhos Rápidos**: Botões de navegação direta por plataforma.
  - **Card de Governança Algorítmica**: Explicação condensada do filtro vetorial do Gemini.

---

### `<Pagination currentPage={currentPage} totalPages={totalPages} baseUrl={baseUrl} />`
- **Arquivo**: [components/pagination.tsx](file:///d:/IAProjects/AIGamePortal/components/pagination.tsx)
- **Tipo**: Server / Client Component compatível
- **Props**:
  ```typescript
  interface PaginationProps {
    currentPage: number;
    totalPages: number;
    baseUrl: string;
    searchParamKey?: string; // Padrão: "page"
    className?: string;
  }
  ```
- **Funcionalidades**:
  - **Design Minimalista e Discreto**: Concebido para não competir visualmente com o conteúdo editorial. Bordas finas neutras (`border-zinc-200 dark:border-gamer-800`), tipografia compacta (`text-xs`), transições sutis e highlight leve na página ativa (`bg-brand-purple/15 text-brand-purple border-brand-purple/35`).
  - **Auto-Ocultamento Inteligente**: Retorna `null` imediatamente caso `totalPages <= 1`, garantindo poluição visual zero quando todo o acervo couber em uma única página.
  - **Algoritmo de Janela Compacta**: Gera janelas dinâmicas para catálogos extensos (ex: `1 … 4 5 6 … 20`), limitando o número de botões visíveis tanto no mobile quanto no desktop.
  - **Preservação de Querystrings & Canonical**: A primeira página gera links sem o parâmetro `?page=1` para unificação canônica. Quando a `baseUrl` contém outros filtros, novos parâmetros de página são anexados ou atualizados sem perda de contexto.
  - **Acessibilidade Completa**: Marcado com `<nav aria-label="Navegação entre páginas de matérias">`, botões com `aria-label`, página ativa com `aria-current="page"` e botões inativos com `aria-disabled="true"`.

---

## 3. Componentes da Página do Artigo

### `<RumorBanner warning={warning} reliabilityScore={reliabilityScore} />`
- **Arquivo**: [components/RumorBanner.tsx](file:///d:/IAProjects/AIGamePortal/components/RumorBanner.tsx) (com re-export em [components/rumor-banner.tsx](file:///d:/IAProjects/AIGamePortal/components/rumor-banner.tsx))
- **Tipo**: Server / Client Component compatível
- **Props**:
  ```typescript
  interface RumorBannerProps {
    warning?: string | null;
    reliabilityScore?: number;
    className?: string;
  }
  ```
- **Design & Funcionalidades**:
  - Banner de alerta visual gamer exibido no topo da matéria quando `post.is_rumor === true`.
  - Estilização moderna com borda e fundo em acento âmbar néon (`border-amber-500/30 bg-amber-500/10`).
  - Glow âmbar ambiente de fundo (`bg-amber-500/15 blur-2xl`) sem bloquear interações.
  - Ícone pulsante de perigo da Lucide (`AlertTriangle`) em caixa destacada com efeito de vidro fosco.
  - Badge de status com ponto animado (`animate-ping`) indicando *"Rumor / Vazamento Não Confirmado"*.
  - **Medidor de Confiabilidade da Fonte (1 a 5)**: Barras visuais e legenda contextual (ex: 5 = Oficial, 4 = Investigação, 3 = Patente, 2 = Datamine, 1 = Fórum anônimo).
  - Texto regulatório padronizado: *"Atenção: Esta notícia é baseada em rumores ou vazamentos não confirmados oficialmente pelas empresas envolvidas. Trate as informações com cautela."*
  - Bloco expansivo para o aviso contextual (`rumor_warning`) formulado pelo modelo de IA.

---

### `<TldrBox bullets={bullets} />`
- **Arquivo**: [components/tldr-box.tsx](file:///d:/IAProjects/AIGamePortal/components/tldr-box.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface TldrBoxProps {
    bullets: string[];
  }
  ```
- **Design**:
  - Borda dupla em roxo neon (`border-brand-purple/40`), fundo em gradiente translúcido e ambient glow no canto superior direito.
  - Ícone de raio (`Zap`) e marcadores numéricos circulares em roxo.

---

### `<GameMetadataCard metadata={metadata} />`
- **Arquivo**: [components/game-metadata-card.tsx](file:///d:/IAProjects/AIGamePortal/components/game-metadata-card.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface GameMetadataCardProps {
    metadata?: GameMetadata | null;
  }
  ```
- **Funcionalidades**:
  - Ficha técnica estruturada do jogo com sanitização automática via `sanitizeMetadataText` e `sanitizePlatformTags`.
  - Oculta o componente (`return null`) quando todos os campos (incluindo `metacritic_score`) forem vazios ou placeholders não confirmados.
  - Badge de pontuação do Metacritic com coloração condicional (verde para $\ge 75$, amarelo para $50-74$, vermelho para $< 50$).
  - Lista de plataformas suportadas, desenvolvedora, publicadora, gênero e previsão/lançamento (exibindo `"—"` caso a string original seja um placeholder não confirmado).

---

### `<CommunitySentimentBox sentimentText={sentimentText} />`
- **Arquivo**: [components/community-sentiment-box.tsx](file:///d:/IAProjects/AIGamePortal/components/community-sentiment-box.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface CommunitySentimentBoxProps {
    sentimentText?: string | null;
  }
  ```
- **Funcionalidades**:
  - Resumo de repercussão do Reddit e X/Twitter capturado pelos crawlers.
  - Avatares estilizados de fóruns comunitários (`r/` e `𝕏`).
  - Citação estilizada em itálico.

---

### `<EeatAttributionBox sourceOriginalUrl={url} sourceOriginalTitle={title} source={source} />`
- **Arquivo**: [components/eeat-attribution-box.tsx](file:///d:/IAProjects/AIGamePortal/components/eeat-attribution-box.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface EeatAttributionBoxProps {
    sourceOriginalUrl: string;
    sourceOriginalTitle?: string | null;
    source?: Source | null;
  }
  ```
- **Conformidade E-E-A-T**:
  - Cita o nome da redação ou blog oficial de primeira mão.
  - Informa o título original do artigo capturado no RSS.
  - Botão com link direto para a fonte com `rel="noopener noreferrer nofollow"`.

---

### `<ShareButtons ... />`
- **Arquivo**: [components/share-buttons.tsx](file:///d:/IAProjects/AIGamePortal/components/share-buttons.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  interface ShareButtonsProps {
    title: string;
    url?: string;
    excerpt?: string | null;
    tldr?: string[] | null;
    categoryName?: string | null;
    isRumor?: boolean;
    variant?: "article-top" | "article-bottom" | "thumb" | "compact";
    align?: "left" | "right" | "center";
    className?: string;
  }
  ```
- **Variantes de Exibição**:
  - `variant="article-top"`: Barra horizontal compacta e refinada posicionada no cabeçalho editorial de leitura, ideal para o topo da matéria.
  - `variant="article-bottom"`: Barra expandida no rodapé do artigo com botões pílula estilizados por cor de marca de cada rede, perfeita para conversão pós-leitura.
  - `variant="thumb"`: Gatilho flutuante (`Share2`) para miniaturas/cards com popover suspenso de vidro fosco (`backdrop-blur-xl`), isolamento de propagação (`stopPropagation`) e suporte a fechar com clique fora ou tecla `ESC`.
  - `variant="compact"`: Linha enxuta de ícones para barras de ação (utilizada no `HeroFeatured` e centrais de jogos).
- **Redes Sociais e Conteúdo Enriquecido**:
  - **WhatsApp**: Gera mensagem formatada em Markdown com emojis (`🎮` ou `👀 [RUMOR]`), título em negrito (`*título*`), resumo/gancho editorial extraído do `excerpt` ou `tldr` e chamada de ação antes do link canônico.
  - **X (Twitter)**: Monta post com cálculo matemático estrito que garante respeito absoluto ao limite de **280 caracteres** de contas gratuitas (Free Tier), descontando a conversão t.co da URL (23 caracteres), hashtags e margem de segurança. Garante a renderização da imagem de destaque (thumbnail) gerando cartões no formato `summary_large_image` via metatags OpenGraph/Twitter Cards (`twitter:card`, `twitter:image` em HTTPS e dimensões 1200x630).
  - **Telegram**: Mensagem rica com formatação, bullet de resumo, hashtags da comunidade e link canônico.
  - **Facebook**: Utiliza o parâmetro `quote` enriquecido com resumo editorial para potencializar os metadados OpenGraph.
  - **Reddit**: Título pré-formatado com tag de identificação gamer (`[Notícia Gamer]`) e URL canônica.
  - **Copiar Link**: Cópia para a área de transferência com retorno visual imediato (*"Link Copiado!"* com ícone de check por 2.5 segundos).
  - **Web Share API Nativa**: Dispara a folha nativa do sistema operacional (Android / iOS) quando suportado (`navigator.share`), permitindo compartilhar em qualquer aplicativo instalado (Instagram Stories, Discord, WhatsApp etc.).

---

### `<MarkdownContent content={content} />`
- **Arquivo**: [components/markdown-content.tsx](file:///d:/IAProjects/AIGamePortal/components/markdown-content.tsx)
- **Tipo**: Server Component
- **Props**:
  ```typescript
  interface MarkdownContentProps {
    content: string;
  }
  ```
- **Funcionalidades**:
  - Utiliza o parser estrutural compartilhado [lib/utils/markdown-blocks.ts](file:///h:/IAProjects/AIGamePortal/lib/utils/markdown-blocks.ts) para converter Markdown GFM completo em elementos HTML puros (`<h2>`, `<h3>`, `<h4>`, `<blockquote>` multilinha, `<ul>`, `<ol>` com suporte a `start` e sub-listas, `<pre><code>` fenced com ```` ``` ```` / `~~~` e badge de linguagem, `<hr>`, `<table>`, `<p>`, `<code>` inline, `<strong>`, `<em>`, `<del>`).
  - **Tabelas Markdown Limpas**: Detecta blocos de tabela (inclusive colados logo abaixo de cabeçalhos ou com separador de 1+ hífen), respeita alinhamentos (`:---`, `:---:`, `---:`) e pipes escapados `\|`, e substitui automaticamente qualquer célula detectada por `isUnconfirmedPlaceholder()` por `"—"`.
  - **Recursão Inline Segura**: Renderiza links Markdown `[texto](url)` e tags HTML `<a ...>` inclusive dentro de `**negrito**`, `*itálico*`, `***negrito+itálico***` e `~~tachado~~`, com suporte a URLs contendo parênteses, neutralização XSS (`sanitizeHref`) e validação SSRF de imagens Markdown `![alt](url)` (`isValidImageUrl`).
  - Zero dependências pesadas de parsing no cliente, gerando saída HTML ultraleve com estilização `.article-content`.

---

### `<ArticleCoverImage src={src} alt={alt} isAiGenerated={isAiGenerated} />`
- **Arquivo**: [components/article-cover-image.tsx](../components/article-cover-image.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  interface ArticleCoverImageProps {
    src: string | null;
    alt: string;
    isAiGenerated?: boolean;
  }
  ```
- **Funcionalidades (LCP, CLS = 0 & Transparência Editorial)**:
  - Renderiza um `<figure>` envolvendo a capa da matéria em `next/image` com `fill`, `priority` e `fetchPriority="high"` dentro de um contêiner fixo `aspect-[16/9]`.
  - Caso `src` seja inválido segundo `isValidImageUrl()` ou dispare `onError`, realiza fallback imediato para `/og-image.png` (`1200x630`) sem retornar `null` e sem colapsar a altura do layout.
  - Quando `isAiGenerated === true` (determinado em `app/(editorial)/noticias/[slug]/page.tsx` por `post.cover_source === "ai_generated" || isAiGeneratedCoverUrl(post.cover_image_url)`), exibe uma legenda discreta `<figcaption>` abaixo da capa — *"Ilustração editorial gerada por IA — Made By AI Games"* — exclusivamente na página da matéria, sem poluir `NewsCard` ou `HeroFeatured` na Home.

---

### `<PostViewTracker slug={slug} />`
- **Arquivo**: [components/post-view-tracker.tsx](file:///h:/IAProjects/AIGamePortal/components/post-view-tracker.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  interface PostViewTrackerProps {
    slug: string;
  }
  ```
- **Funcionalidades**:
  - Deduplica a contagem por sessão no navegador via `window.sessionStorage` (`viewed_post:${slug}`).
  - Dispara `fetch('/api/posts/' + encodeURIComponent(slug) + '/view', { method: 'POST', keepalive: true })` para contabilizar leituras preservando o cache estático/ISR da página.

---

### `<AffiliateDealCard product={product} postId={postId} />` (Fase 3)
- **Arquivo**: [components/AffiliateDealCard.tsx](file:///d:/IAProjects/AIGamePortal/components/AffiliateDealCard.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  interface AffiliateDealCardProps {
    product: AffiliateProduct | null;
    postId?: string | null;
    className?: string;
  }
  ```
- **Funcionalidades**:
  - Card gamer moderno com visual dark/glassmorphism, luzes difusas neon e altura mínima reservada (`min-h-[300px] sm:min-h-[220px]`) para prevenção de CLS.
  - Badge *"Oferta Recomendada"* com ícone `Sparkles` e tag da categoria gamer.
  - Imagem do produto otimizada com `next/image` e fallback elegante para erros de carregamento.
  - Exibição de preço formatado em Real brasileiro (`R$`) com alta legibilidade.
  - Botão de ação (CTA) com gradiente gamer apontando para a rota de saída `/api/out/[id]?postId=...` com `rel="sponsored nofollow"` e `target="_blank"`.
  - Aviso de transparência e conformidade Google E-E-A-T: *"Comprando pelos nossos links, o portal pode receber uma comissão sem custo adicional para você."*

---

## 4. Componentes de Tema e Acessibilidade

### `<ThemeToggle />`
- **Arquivo**: [components/theme-toggle.tsx](file:///d:/IAProjects/AIGamePortal/components/theme-toggle.tsx)
- **Tipo**: Client Component
- **Prevenção de Hydration Mismatch**: Utiliza flag `mounted` com `useEffect` para aguardar a montagem no cliente antes de renderizar o ícone correspondente ao tema resolvido.
- **Micro-animação**: Rotação suave do ícone do sol (`rotate-45`) e da lua (`-rotate-12`).

---

## 5. Componentes de Monetização Programática & Core Web Vitals (Fase 3)

### `<AdBanner format={format} slotId={slotId} fallbackProduct={fallbackProduct} />`
- **Arquivo**: [components/AdBanner.tsx](file:///d:/IAProjects/AIGamePortal/components/AdBanner.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Props**:
  ```typescript
  export type AdFormat = "in-article-top" | "in-article-mid" | "sidebar-sticky";

  export interface AdBannerProps {
    format: AdFormat;
    slotId?: string;
    fallbackProduct?: AffiliateProduct | null;
    className?: string;
    showTelegramFallback?: boolean;
  }
  ```
- **Formatos e Dimensões Otimizadas**:
  * `in-article-top`: Banner horizontal após o título/TL;DR (728x90 no desktop / 300x250 no mobile).
  * `in-article-mid`: Bloco retangular responsivo posicionado no corpo do artigo (300x250 ou fluido até 336x280).
  * `sidebar-sticky`: Banner vertical skyscraper fixo na barra lateral da página de leitura (300x600 Half-Page ou 300x250 com ancoragem limpa).
- **Garantia Absoluta de CLS = 0 (Cumulative Layout Shift)**:
  * Contêiner com altura mínima reservada via CSS antes da hidratação (`min-h-[330px] md:min-h-[170px]` no topo, `min-h-[340px]` no meio e `min-h-[680px]` na barra lateral) e `min-h-[inherit]` no wrapper interno para absorver cabeçalho, slot/fallback e rodapé sem pulos de layout.
  * Fundo sutil e borda delimitadora em tons neutros com efeito glassmorphism que isola o layout contra saltos de conteúdo quando o iframe do anúncio carrega.
  * Label regulatória `"PUBLICIDADE"` com ícone de verificação de segurança no topo do bloco, atendendo às diretrizes do Google AdSense e Better Ads Coalition.
- **Prevenção de Banners Vazios & Fallback Resiliente (Zero Blank Space)**:
  * **Fallback Ativo por Padrão**: O card promocional interno (**"Destaques Gamer"** da Amazon ou Telegram) permanece **sempre ativo e visível**, eliminando qualquer risco de exibição de caixas pretas ou brancas vazias ao usuário.
  * **Detecção Confiável via `MutationObserver`**: O componente escuta o atributo oficial `data-ad-status` injetado pelo Google AdSense. Ele só oculta o fallback e exibe o anúncio se o Google explicitamente retornar `data-ad-status="filled"`.
  * **Tolerância a `localhost`, AdBlock e Contas em Análise**: Em ambientes de desenvolvimento (`localhost:3000`), redes com AdBlocker ou durante o período de aprovação de domínio da conta do Google, o AdSense não entrega anúncios reais. O portal trata isso de forma transparente, mantendo a monetização ativa através de produtos de afiliados.
  * **Normalização Defensiva de ID**: Converte automaticamente identificadores informados como `pub-XXXXXXXXXXXXXXXX` para o padrão obrigatório `ca-pub-XXXXXXXXXXXXXXXX`.
  * **Fonte Única de Link do Telegram**: Os CTAs de fallback do Telegram consomem exclusivamente `SOCIAL_LINKS.telegram.url` (sem leitura direta de `process.env.NEXT_PUBLIC_TELEGRAM_URL`) e adaptam dinamicamente o rótulo entre `"Entrar no Canal Grátis"` e `"Abrir Bot no Telegram"` / `"Acessar Bot no Telegram →"` conforme `SOCIAL_LINKS.telegram.badge`.
- **Arquitetura da Barra Lateral de Leitura**:
  * Desacoplamento de classes `sticky` dentro do componente para prevenir conflitos de *nested sticky context*.
  * O bloco de "Destaques do Portal" permanece no fluxo normal no topo da sidebar e o banner `sidebar-sticky` fica ancorado em `<div className="sticky top-24 pt-2">` logo abaixo, garantindo rolagem sem sobreposições.

---

### `<ParsedArticleContent content={content} adSlot={adSlot} paragraphThreshold={3} />`
- **Arquivo**: [lib/utils/content-parser.tsx](file:///d:/IAProjects/AIGamePortal/lib/utils/content-parser.tsx)
- **Tipo**: Server / Client Component compatível
- **Props**:
  ```typescript
  export interface ParsedArticleContentProps {
    content: string;
    adSlot?: React.ReactNode;
    paragraphThreshold?: number;
    className?: string;
  }
  ```
- **Funcionalidades**:
  * `splitContentForMidArticleAd`: Utiliza `parseMarkdownBlocks()` de [lib/utils/markdown-blocks.ts](file:///h:/IAProjects/AIGamePortal/lib/utils/markdown-blocks.ts) para contabilizar exclusivamente parágrafos de texto reais (`block.type === "paragraph"`), garantindo que blocos de código com linhas em branco internas, tabelas, listas, citações e divisores nunca sejam contabilizados nem fatiados ao meio, e divide o artigo exatamente após o 3º parágrafo.
  * Injeção Não-Destrutiva: Renderiza a primeira metade via `<MarkdownContent />`, insere o slot `<AdBanner format="in-article-mid" />`, e renderiza a segunda metade preservando todos os links de afiliados contextuais e estilos tipográficos.
  * Tratamento Defensivo: Em notícias curtas com menos de 3 parágrafos, insere o bloco após o último parágrafo disponível sem truncar o texto.

---

## 6. Componentes de Comunidade & Redes Sociais

### `<SocialLinks variant={variant} className={className} />`
- **Arquivo**: [components/social-links.tsx](file:///d:/IAProjects/AIGamePortal/components/social-links.tsx)
- **Constantes & URLs**: [lib/constants/socials.ts](file:///d:/IAProjects/AIGamePortal/lib/constants/socials.ts)
- **Tipo**: Server / Client Component compatível
- **Props**:
  ```typescript
  export interface SocialLinksProps {
    variant?: "header" | "footer" | "footer-bottom" | "sidebar" | "mobile" | "article";
    className?: string;
    discordUrl?: string;
  }
  ```
- **Redes Suportadas**:
  * **X (Twitter)** (`@MadeByAiGames` / `https://x.com/MadeByAiGames`): Breaking news e posts de impacto.
  * **Discord** (Comunidade VIP / `https://discord.gg/9DuYpkecY9`, editável via `/admin/discord`): Alertas de jogos grátis e chat gamer.
  * **YouTube** (`@madebyaigames` / `https://www.youtube.com/@madebyaigames`): Trailers, resumos e gameplays em vídeo.
  * **Telegram** (`@MadeByAiGames` / `https://t.me/MadeByAiGames`): Alertas instantâneos no smartphone.
  * **Instagram** (`@madebyaigames` / `https://www.instagram.com/madebyaigames/`): Reels, bastidores e infográficos.
  * **Facebook** (`@madebyaigames` / `https://www.facebook.com/madebyaigames/`): Notícias e discussões na Página oficial.
  * **Spotify Podcast** (`Boletim Diário` / `NEXT_PUBLIC_SPOTIFY_PODCAST_URL` com fallback seguro para `/podcast` via `resolveSpotifyPodcastUrl()`): Resumo diário em áudio; quando em fallback interno (`/podcast`), renderiza `<Link>` sem `target="_blank"`.
- **Variantes de UI**:
  * `header`: Ícones ultra-compactos (`14x14px` / `w-3.5 h-3.5`) sem bordas, alinhados perfeitamente no micro-ticker superior ao lado do link de transparência E-E-A-T.
  * `footer`: Botões com cantos arredondados (`p-2 rounded-xl bg-zinc-200/60 dark:bg-gamer-900 border`) na Coluna 1 da Marca.
  * `footer-bottom`: Ícones monocromáticos discretos alinhados na barra inferior ao lado dos termos de uso e links institucionais.
  * `sidebar`: Card gamer de alto engajamento com ícones, nomes dos canais, badges dinâmicos (*"Jogos Grátis"*, *"Canal Oficial"* / *"Bot Oficial"*) e micro-interações.
  * `mobile`: Grade de 2 colunas com alvos de toque generosos para dispositivos móveis dentro do menu hambúrguer.
  * `article`: Barra horizontal sutil de incentivo pós-leitura posicionada antes dos botões de compartilhamento.
- **Segurança & Boas Práticas**:
  * 100% dos links externos utilizam `target="_blank"` e `rel="noopener noreferrer"`.
  * O destino do Telegram (`url`, `handle`, `name`, `badge`) é normalizado e protegido contra placeholders legados via `resolveTelegramPublicLink()` em [lib/constants/socials.ts](file:///d:/IAProjects/AIGamePortal/lib/constants/socials.ts).
  * Atributos de acessibilidade completos: `aria-label` e `title` descritivos em todos os elementos clicáveis.
  * SVGs vetoriais puros para fidelidade máxima às marcas oficiais (novo logotipo do X, Discord Clyde, Telegram, YouTube, Instagram, Facebook e Spotify).

---

### `<PodcastAudioPlayer />`
- **Arquivo**: [components/podcast-player.tsx](file:///h:/IAProjects/AIGamePortal/components/podcast-player.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Variantes**:
  * `full`: Player completo utilizado em `/podcast` e `/podcast/[slug]` com `preload="metadata"`, botão Play/Pause, barra de progresso interativa (`input[type="range"]`), avanço/retrocesso de ±15s, seletor de velocidade (`1x`, `1.25x`, `1.5x`, `2x`), botão **"Ouvir no Spotify"** (quando houver URL válida `open.spotify.com`) e link para `/podcast.xml`.
  * `compact`: Card compacto exibido automaticamente na `Sidebar` ([components/sidebar.tsx](file:///h:/IAProjects/AIGamePortal/components/sidebar.tsx)) com `preload="none"` sempre que houver ao menos um episódio publicado.
- **Segurança & Performance**: Reproduz MP3 direto do Cloudflare R2 (sem `iframe` externo nem scripts de terceiros), respeitando `media-src` na CSP de [next.config.ts](../next.config.ts) e preservando Core Web Vitals.

---

## 7. Componentes de Privacidade, Consentimento e Contato Institucional

### `<CookieConsentBanner />`
- **Arquivo**: [components/cookie-consent-banner.tsx](../components/cookie-consent-banner.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Funcionalidades**:
  - Integrado ao módulo [lib/config/consent.ts](../lib/config/consent.ts) (`CONSENT_STORAGE_KEY` e `applyConsentModeUpdate()`), disparando `gtag("consent", "update", ...)` do **Google Consent Mode v2** e sincronizando `window.adsbygoogle.requestNonPersonalizedAds` ao aceitar, recusar ou salvar preferências.
  - Oculta-se automaticamente em rotas `/admin/*` via `usePathname()`.
  - Acessibilidade: `role="dialog"`, `aria-modal="false"`, `aria-labelledby="cookie-consent-title"` e suporte à tecla `Escape` (fecha o painel de personalização ou dispensa mantendo apenas cookies essenciais).
  - Reaberto sob demanda pelo evento customizado `open-cookie-preferences` (emitido por `<CookieSettingsButton />` no rodapé e em `/privacidade`).

### `<CopyEmailButton email={email} className={className} />`
- **Arquivo**: [components/copy-email-button.tsx](../components/copy-email-button.tsx)
- **Tipo**: Client Component (`"use client"`)
- **Funcionalidades**:
  - Utilizado em `/contato` (`app/(editorial)/contato/page.tsx`) para cópia rápida do e-mail editorial oficial com `navigator.clipboard.writeText()` (e fallback resiliente via `textarea` + `execCommand`).
  - Exibe feedback visual temporário (`"Copiado!"` por 2,5s) acompanhado de região acessível `<span className="sr-only" aria-live="polite">`.



