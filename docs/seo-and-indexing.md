# SEO Técnico, Dados Estruturados, RSS & Sitemaps — Made By AI Games

Este documento detalha a arquitetura técnica de SEO, dados estruturados Schema.org, metatags globais para o **Google Discover**, **Feed RSS 2.0** (`/feed.xml`) e feeds de sitemap para o **Google News** implementados no **Made By AI Games** (`https://madebyaigames.work`, Next.js 15 App Router).

---

## 1. Visão Geral da Estratégia de Indexação Sub-1h

Para portais de notícias de alta frequência, o tempo entre a publicação do conteúdo e sua indexação pelo Google Notícias e Google Discover precisa ser inferior a 1 hora (idealmente sub-15 minutos).

O ecossistema do Made By AI Games utiliza 5 pilares técnicos para garantir esse objetivo:

1. **Revalidação Instantânea ISR (On-demand)**: A rota pública, a home, as categorias, os sitemaps e o RSS são invalidados no instante em que a matéria é gravada no banco via `/api/revalidate` (chamado pelo pipeline e por Webhooks do Supabase).
2. **Sitemap Padrão (`/sitemap.xml`)**: Índice abrangente de até 5.000 matérias, categorias, hubs de jogos e páginas estáticas com `lastModified` atualizado.
3. **Google News Sitemap Exclusivo (`/news-sitemap.xml`)**: Feed XML com janela temporal estrita de **48 horas**, `<news:language>pt</news:language>` e fuso horário `-03:00`.
4. **Feed RSS 2.0 Oficial (`/feed.xml`)**: Feed completo com namespaces `atom`, `media`, `content` e `dc`, descoberta automática via `<link rel="alternate" type="application/rss+xml">` e link no rodapé.
5. **Metadados Discover & Schema.org Rich Results**: Metatag `max-image-preview: large` global (`app/layout.tsx`) e por matéria (`app/(editorial)/noticias/[slug]/page.tsx`), imagens de capa ≥ 1200px verificadas via `probeImageWidth` e JSON-LD (`NewsArticle`, `AboutPage`/`ContactPage` e `BreadcrumbList`) em `lib/seo/structured-data.ts`.

```mermaid
graph TD
    A[Agente n8n / Ingestão RSS] -->|Gera Matéria no Supabase| B[(PostgreSQL 15)]
    A -->|Dispara Webhook| C[POST /api/revalidate]
    C -->|Revalida ISR| D[Página /noticias/slug]
    
    E[Googlebot-News] -->|Lê a cada 5-15 min| F[/news-sitemap.xml - Janela 48h]
    F -->|Descobre URLs Recentes| D
    
    G[Google Discover Crawler] -->|Inspeciona HTML| D
    D -->|Valida max-image-preview: large| H[Cards Grandes no Discover]
    D -->|Valida Schema.org NewsArticle & Breadcrumbs| I[Rich Results & Google News Carousel]
```

---

## 2. Dados Estruturados Schema.org (JSON-LD)

Em [app/(editorial)/noticias/[slug]/page.tsx](../app/(editorial)/noticias/[slug]/page.tsx), o grafo JSON-LD é construído por `buildNewsArticleGraph(post, siteUrl)` e serializado com segurança XSS (`<` escapado para `\u003c`) por `serializeJsonLd()` em [lib/seo/structured-data.ts](../lib/seo/structured-data.ts).

### 2.1 Schema `NewsArticle`

Atende às exigências de Rich Results do Google para matérias jornalísticas e carrosséis de manchetes:

| Propriedade Schema | Tipo | Origem no Portal | Regra de Validação / SEO |
| :--- | :---: | :--- | :--- |
| `@type` | `string` | `"NewsArticle"` | Identifica conteúdo noticioso de primeira mão. |
| `headline` | `string` | `post.title` | **Limitado defensivamente a 110 caracteres** (requisito estrito do Google Rich Results). |
| `description` | `string` | `post.excerpt` ou junção do `tldr` | Resumo conciso da matéria para snippets. |
| `image` | `string[]` | `post.cover_image_url` (ou `/og-image.png`) | **URL absoluta HTTPS em alta resolução (>= 1200px)** para elegibilidade no Google Discover. |
| `datePublished` | `string` | `formatIsoWithTimezoneOffset(post.published_at, -180)` | Data de publicação original em **ISO 8601 com fuso `-03:00`** (`YYYY-MM-DDTHH:mm:ss-03:00`). |
| `dateModified` | `string` | `formatIsoWithTimezoneOffset(post.updated_at \|\| post.published_at, -180)` | Data da última atualização em **ISO 8601 com fuso `-03:00`**. |
| `inLanguage` | `string` | `"pt-BR"` | Idioma explícito da matéria. |
| `articleSection` | `string` | `post.categories?.name \|\| "Geral"` | Editoria/plataforma da notícia. |
| `isAccessibleForFree` | `boolean` | `true` | Sinaliza conteúdo gratuito sem paywall. |
| `mainEntityOfPage` | `WebPage` | `{ "@type": "WebPage", "@id": canonicalUrl }` | URL canônica absoluta da página do artigo. |
| `author` | `Organization` | `Made By AI Games` | Aponta para `https://madebyaigames.work/transparencia-editorial` atestando autoria institucional auditada. |
| `publisher` | `Organization` | `Made By AI Games` | Logotipo oficial retangular de alta resolução (`/logo.png`, `600x60px`). |

#### Exemplo de JSON-LD `NewsArticle`:
```json
{
  "@type": "NewsArticle",
  "headline": "Ghost of Yōtei: Novo gameplay revela sistema de combate com duas espadas e mundo aberto no PS5 Pro",
  "description": "Sucker Punch exibe 18 minutos de combate visceral de Ghost of Yōtei no PS5 Pro.",
  "image": [
    "https://madebyaigames.work/og-image.png"
  ],
  "datePublished": "2026-12-11T11:30:00-03:00",
  "dateModified": "2026-12-11T11:30:00-03:00",
  "inLanguage": "pt-BR",
  "articleSection": "PlayStation",
  "isAccessibleForFree": true,
  "mainEntityOfPage": {
    "@type": "WebPage",
    "@id": "https://madebyaigames.work/noticias/ghost-of-yotei-gameplay-ps5-pro-combate"
  },
  "author": {
    "@type": "Organization",
    "name": "Made By AI Games",
    "url": "https://madebyaigames.work/transparencia-editorial"
  },
  "publisher": {
    "@type": "Organization",
    "name": "Made By AI Games",
    "url": "https://madebyaigames.work",
    "logo": {
      "@type": "ImageObject",
      "url": "https://madebyaigames.work/logo.png",
      "width": 600,
      "height": 60
    }
  }
}
```

---

### 2.2 Schema `BreadcrumbList`

Gera a trilha de navegação estruturada reconhecida pela SERP do Google:

```json
{
  "@type": "BreadcrumbList",
  "itemListElement": [
    {
      "@type": "ListItem",
      "position": 1,
      "name": "Início",
      "item": "https://madebyaigames.work"
    },
    {
      "@type": "ListItem",
      "position": 2,
      "name": "PlayStation",
      "item": "https://madebyaigames.work/categoria/playstation"
    },
    {
      "@type": "ListItem",
      "position": 3,
      "name": "Ghost of Yōtei: Novo gameplay revela...",
      "item": "https://madebyaigames.work/noticias/ghost-of-yotei-gameplay-ps5-pro-combate"
    }
  ]
}
```

---

## 3. Diretivas OpenGraph, Twitter Cards & Google Discover

Tanto o `metadata` raiz em [app/layout.tsx](../app/layout.tsx) quanto o `generateMetadata` de [app/(editorial)/noticias/[slug]/page.tsx](../app/(editorial)/noticias/[slug]/page.tsx) (além de categorias, `/sobre`, `/contato`, transparência e hubs de jogos) definem as instruções essenciais para o rastreador de cards do Discover e auto-descoberta do RSS:

```typescript
alternates: {
  types: {
    "application/rss+xml": `${siteUrl}/feed.xml`,
  },
},
robots: {
  index: true,
  follow: true,
  "max-image-preview": "large", // OBRIGATÓRIO para Google Discover cards em tela cheia
  "max-snippet": -1,
  "max-video-preview": -1,
  googleBot: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
}
```

Nas matérias (`app/(editorial)/noticias/[slug]/page.tsx`), `generateMetadata` emite dinamicamente `og:title`, `og:description`, `og:image` (HTTPS absoluto `1200x630`), `article:published_time` / `article:modified_time` com `-03:00` e `article:author` apontando para `${siteUrl}/transparencia-editorial`.

### Por que `max-image-preview: large` é indispensável?
Sem esta instrução no cabeçalho `<meta name="robots">`, o Google Discover renderiza apenas thumbnails pequenas ou descarta o artigo de feeds dinâmicos do aplicativo Google no Android/iOS. Com `large`, o card ocupa a largura total da tela do smartphone, aumentando o CTR em mais de 300%.

---

## 4. Sitemaps & Feed RSS 2.0

O portal expõe dois sitemaps complementares configurados no [app/robots.ts](file:///h:/IAProjects/AIGamePortal/app/robots.ts) e um Feed RSS 2.0 dedicado para agregadores e Google Publisher Center:

### 4.1 Sitemap Padrão ([app/sitemap.ts](file:///h:/IAProjects/AIGamePortal/app/sitemap.ts))
- **URL pública**: `https://madebyaigames.work/sitemap.xml`
- **Revalidação**: Cache a cada 1 hora (`revalidate = 3600`) ou sob demanda via `/api/revalidate`.
- **Conteúdo indexado**:
  - `https://madebyaigames.work` (`priority: 1.0`, `changeFrequency: 'always'`)
  - `https://madebyaigames.work/jogos` (`priority: 0.9`, `changeFrequency: 'daily'`) e `/jogos/{slug}` apenas para hubs com `>= MIN_INDEXABLE_HUB_POSTS` (nunca inclui hubs `noindex`)
  - `https://madebyaigames.work/podcast` (incluído somente quando há episódios publicados) e `/podcast/{slug}` (`priority: 0.8`, `changeFrequency: 'weekly'`)
  - `https://madebyaigames.work/categoria/{slug}` (`priority: 0.8`, `changeFrequency: 'hourly'`)
  - `https://madebyaigames.work/sobre` (`priority: 0.6`), `/contato` (`priority: 0.5`), `/transparencia-editorial` (`priority: 0.5`), `/privacidade` (`priority: 0.4`) e `/termos` (`priority: 0.4`)
  - Até 5.000 matérias publicadas no Supabase com `lastModified` atualizado (`priority: 0.9`, `changeFrequency: 'daily'`).

---

### 4.2 Google News Sitemap Exclusivo ([app/news-sitemap.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/news-sitemap.xml/route.ts))
- **URL pública**: `https://madebyaigames.work/news-sitemap.xml`
- **Tipo de Resposta**: `application/xml; charset=utf-8` com `dynamic = "force-dynamic"` e `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`.
- **Janela Temporal**: Apenas matérias com `published_at >= now - 48 horas` (artigos com mais de 2 dias são automaticamente omitidos, em conformidade com as regras estritas do Google Notícias).
- **Namespaces XML**:
  - `xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`
  - `xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"`
- **Tags Obrigatórias**:
  - `<news:news>`
  - `<news:publication>` com `<news:name>Made By AI Games</news:name>` e `<news:language>pt</news:language>` (código ISO 639-1 exigido pelo Google News)
  - `<news:publication_date>` no formato ISO 8601 com fuso `-03:00`
  - `<news:title>` com sanitização estrita de caracteres especiais (`&`, `<`, `>`, `"`, `'`)

#### Exemplo de Saída XML do Google News Sitemap:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
  <url>
    <loc>https://madebyaigames.work/noticias/ghost-of-yotei-gameplay-ps5-pro-combate</loc>
    <news:news>
      <news:publication>
        <news:name>Made By AI Games</news:name>
        <news:language>pt</news:language>
      </news:publication>
      <news:publication_date>2026-12-11T11:30:00-03:00</news:publication_date>
      <news:title>Ghost of Yōtei: Novo gameplay revela sistema de combate com duas espadas e mundo aberto dinâmico no PS5 Pro</news:title>
    </news:news>
  </url>
</urlset>
```

---

### 4.3 Feed RSS 2.0 Oficial ([app/feed.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/feed.xml/route.ts))
- **URL pública**: `https://madebyaigames.work/feed.xml`
- **Tipo de Resposta**: `application/rss+xml; charset=utf-8` com `dynamic = "force-dynamic"` e `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`.
- **Descoberta Automática**: Declarada em `app/layout.tsx` (`alternates.types['application/rss+xml']`) e vinculada no rodapé em [components/footer.tsx](file:///h:/IAProjects/AIGamePortal/components/footer.tsx).
- **Estrutura & Namespaces**:
  - Namespaces `atom`, `media`, `content` e `dc` (`<atom:link rel="self" ... />`, `<language>pt-br</language>`, `<image>` apontando para `/logo.png`).
  - Lista as últimas 50 matérias publicadas com `<guid isPermaLink="true">`, `<pubDate>` (RFC 822), `<dc:creator>Made By AI Games</dc:creator>`, `<category>`, `<description>`, `<content:encoded>` (incluindo imagem `width="1200"`, TL;DR, conteúdo em HTML seguro e link para a fonte original), `<media:content width="1200" />` e `<enclosure />`.

---

### 4.4 Feed RSS 2.0 de Podcast & Schema.org ([app/podcast.xml/route.ts](file:///h:/IAProjects/AIGamePortal/app/podcast.xml/route.ts))
- **URL pública**: `https://madebyaigames.work/podcast.xml` (`application/rss+xml; charset=utf-8`, `dynamic = "force-dynamic"`, `s-maxage=300`).
- **Compatibilidade Spotify / Apple Podcasts**: Implementado via [lib/services/podcast-rss.ts](file:///h:/IAProjects/AIGamePortal/lib/services/podcast-rss.ts) com namespaces `itunes`, `atom`, `content` e `podcast`, emitindo apenas episódios `status = 'published'`, `<enclosure url="..." length="..." type="audio/mpeg" />`, `<guid isPermaLink="false">`, `<itunes:duration>` (`HH:MM:SS`), `<itunes:explicit>false</itunes:explicit>`, `<itunes:owner>` e `<itunes:image>` (`3000×3000` opaca).
- **Dados Estruturados (JSON-LD)**: [lib/seo/structured-data.ts](file:///h:/IAProjects/AIGamePortal/lib/seo/structured-data.ts) exporta `buildPodcastSeriesGraph` (em `/podcast`) e `buildPodcastEpisodeGraph` (em `/podcast/[slug]`, com `AudioObject` e `BreadcrumbList`).

---

## 5. Rastreamento e Robots.txt ([app/robots.ts](file:///h:/IAProjects/AIGamePortal/app/robots.ts))

O arquivo `robots.ts` organiza os agentes de rastreamento utilizando `getSiteUrl()` (fallback `https://madebyaigames.work`):

```typescript
import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/utils";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin/", "/newsletter/"],
      },
      {
        userAgent: "Mediapartners-Google",
        allow: "/",
        disallow: ["/api/", "/admin/", "/newsletter/"],
      },
      {
        userAgent: "Google-Display-Ads-Bot",
        allow: "/",
        disallow: ["/api/", "/admin/", "/newsletter/"],
      },
    ],
    sitemap: [
      `${siteUrl}/sitemap.xml`,
      `${siteUrl}/news-sitemap.xml`,
    ],
  };
}
```

---

## 6. Favicons e Ícones de Identidade Visual (App Router)

O **Next.js 15 App Router** descobre automaticamente os arquivos de ícone colocados na raiz de `app/`, injetando as tags `<link>` correspondentes com hash de cache-busting no `<head>` de todas as páginas (sem necessidade de configuração manual em `app/layout.tsx`):

| Arquivo | Rota Pública | Formato / Dimensões | Finalidade |
| :--- | :--- | :--- | :--- |
| `app/favicon.ico` | `/favicon.ico` | ICO multi-frame RGBA (`16x16`, `32x32`, `48x48` com payload PNG) | Compatibilidade universal com navegadores desktop e abas. |
| `app/icon.png` | `/icon.png` | PNG RGBA transparente (`192x192`) | Múltiplo exato de `48px` recomendado pelo Google Search e abas modernas. |
| `app/apple-icon.png` | `/apple-icon.png` | PNG (`180x180`, emblema centralizado sobre `#0a0a0e`) | Ícone dedicado para favoritos e tela inicial no iOS/iPadOS (`apple-touch-icon`). |

### Diretrizes de Arte e Manutenção
- **Identidade Visual**: Emblema circular metálico escuro (`gunmetal`) com aro duplo em neon ciano e magenta-roxo e cérebro cibernético com núcleo de microchip ao centro, sem textos para preservar legibilidade em `16x16` e `32x32`.
- **Evitar Conflito de Rotas**: **Não** duplicar `public/favicon.ico`, pois isso gera conflito de roteamento com `app/favicon.ico` no Next.js App Router.

---

## 7. Checklist de Homologação e Script Automatizado (`scripts/verify-seo.ts`)

Antes de publicar ou alterar a rotina de notícias, valide os seguintes pontos (automatizados em grande parte via `npx tsx scripts/verify-seo.ts`, com 9 verificações):
1. **Dimensões da Imagem**: A imagem de capa possui pelo menos **1200px de largura** (`probeImageWidth` + `isLikelyLowResOrLogoUrl`) e proporção aproximada de 16:9?
2. **Headline e Título Discover**: O título da matéria possui entre 55 e 70 caracteres sem prefixos como `RUMOR:` (`sanitizeDiscoverTitle`), e não ultrapassa 110 caracteres no Schema.org?
3. **Data e Fuso Horário**: Os campos `datePublished`, `dateModified`, `og:article:published_time` e `<news:publication_date>` estão em ISO 8601 com fuso `-03:00`?
4. **Sitemaps & RSS**: `/sitemap.xml`, `/news-sitemap.xml` (`<news:language>pt</news:language>`) e `/feed.xml` respondem sem erros?
5. **Google Rich Results Test & Search Console**: Validar a URL do artigo no [Teste de Resultados Prontos do Google](https://search.google.com/test/rich-results) e verificar a propriedade `madebyaigames.work` via DNS no Google Search Console.
