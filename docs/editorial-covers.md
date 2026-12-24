# Pipeline Híbrido de Capas Editoriais, Nano Banana 2.1 & Cloudflare R2

Este documento descreve a arquitetura de resolução e geração de capas das notícias no **Made By AI Games**, o isolamento de chaves Paid Tier para o **Nano Banana 2.1**, a hospedagem no **Cloudflare R2**, os controles no painel `/admin/materias` e a rotina de atualização retroativa (backfill).

---

## 1. Visão Geral e Cascata Híbrida em 5 Camadas

Para respeitar políticas editoriais e de direitos autorais/AdSense, o portal bloqueia hotlinks de veículos jornalísticos terceiros (`THIRD_PARTY_PRESS_IMAGE_HOSTS`: IGN, Eurogamer, GamesIndustry.biz, PC Gamer, VGC, Gematsu, Nintendo Everything, etc.). Para evitar capas repetitivas ou fora de contexto quando o feed não fornece press kit oficial, o orquestrador `resolveEditorialCover()` ([lib/services/cover-resolver.ts](../lib/services/cover-resolver.ts)) executa uma cascata determinística em **5 camadas**:

```mermaid
flowchart TD
    A["Matéria (sync-news / backfill / admin)"] --> B{"1. Press Kit Oficial\n(sem imprensa terceira)"}
    B -->|"Válida (>=1200px, secundário >=800px)"| S1["cover_source = 'press_kit'"]
    B -->|"Ausente/Bloqueada"| C{"2. Artwork Oficial Aprimorado\n(RAWG + Steam: siglas, sufixos, subtítulos)"}
    C -->|"Encontrada"| S2["cover_source = 'rawg' | 'steam'"]
    C -->|"Não encontrada"| D{"3. Artwork do Game Hub\n(não-Unsplash, verificada)"}
    D -->|"Encontrada"| S3["cover_source = 'hub'"]
    D -->|"Não encontrada"| E{"4. Nano Banana IA\n(Chave Paid + R2 + Cota BRT OK?)"}
    E -->|"Sim"| NB["gemini-nano-banana-2.1 (1K 16:9 1376x768)\nfallback: gemini-3.1-flash-lite-image"]
    NB --> SHARP["sharp: sRGB JPEG q86 mozjpeg\nUpload R2 (covers/YYYY/MM/<slug>-<hex>.jpg)"]
    SHARP --> S4["cover_source = 'ai_generated'"]
    E -->|"Indisponível / Cota / Erro"| F["5. Fallback Gamer Curado\n(48 fotos gamer reais, 6-7/cat\n+ anti-repetição das últimas capas)"]
    F --> S5["cover_source = 'fallback'"]
```

### Detalhamento das Camadas
1. **Press Kit Oficial (`press_kit`)**: Em `scripts/sync-news.ts` (`scrapeArticle`), imagens de canais oficiais (`PlayStation Blog`, `Xbox Wire`, `Steam News`, `Games Press`, etc.) passam por validação de largura real (`probeRemoteImage`) priorizando `>= 1200px` (Google Discover) e aceitando `>= 800px` em uma segunda passagem antes de descartar uma capa oficial real.
2. **Artwork Oficial Aprimorado (`rawg` / `steam`)**:
   - `buildGameArtworkSearchQueries()` gera variantes normalizadas expandindo siglas conhecidas (`KOTOR` → `Knights of the Old Republic`, `GTA` → `Grand Theft Auto`, `FF` → `Final Fantasy`, `RE` → `Resident Evil`, `MGS`, `TLOU`, `GOW`, `AC`, `COD`, `RDR`, `BG3`) e removendo sufixos editoriais (`Remake`, `Remastered`, `DLC`, `Expansion`, `Patch`, `Update`, `Sequel`, `Reboot`, `Port`, `Definitive Edition`, `GOTY`, `Switch 2 Edition`).
   - `isArtworkNameMatch()` aceita subtítulos oficiais e equivalência romano/arábico (ex.: *"Star Wars KOTOR 2 Remake"* → *"STAR WARS™ Knights of the Old Republic™ II - The Sith Lords"*) preservando estritamente a proteção contra ordinais trocados (`Halo 5` ≠ `Halo 3`, `GTA 6` ≠ `GTA 5`) e queries genéricas de 1 palavra (`Halo` ≠ `Halo: Reach`).
   - A função estrita `isGameNameMatch()` permanece intacta para enriquecimento de metadados em `lib/services/game-enricher.ts`.
3. **Game Hub (`hub`)**: Aproveita `banner_image_url` ou `cover_image_url` do Hub associado, desde que não seja Unsplash nem imprensa terceira e passe em `probeRemoteImage`.
4. **Nano Banana 2.1 + Cloudflare R2 (`ai_generated`)**: Acionado sob demanda quando não há artwork oficial (ex.: matérias de *Indústria*, assinaturas, aquisições, hardware ou jogos não catalogados).
5. **Fallback Gamer Curado Anti-Repetição (`fallback`)**: Banco de **48 URLs gamer/tech verificadas (`w=1200`)** distribuídas nas 7 categorias (`6–7` únicas por categoria, zero duplicatas entre categorias e zero fotos corporativas de escritório). `getFallbackCoverForCategory(categorySlug, seedText, recentCoverUrls)` evita escolher qualquer URL já exibida nas últimas 25–30 matérias da Home.

---

## 2. Geração Editorial com Nano Banana 2.1 & Isolamento Paid Tier

Módulo: [lib/services/ai-cover-generator.ts](../lib/services/ai-cover-generator.ts) | Catálogo: [lib/config/gemini-models.ts](../lib/config/gemini-models.ts)

- **Modelos oficiais**:
  - Primário: `gemini-nano-banana-2.1` (Nano Banana 2.1, `16:9` em `1K` = `1376×768`, acima do mínimo de `1200px` do Google Discover; ~US\$ 0,034/imagem no Paid Tier).
  - Fallback: `gemini-3.1-flash-lite-image` (Nano Banana 2 Lite).
- **Chamada SDK**: usa `@google/genai` `interactions.create` (`apiVersion: "v1beta"`, `response_format: { type: "image", aspect_ratio: "16:9", image_size: "1K" }`).
- **Direção de Arte (`buildEditorialCoverPrompt`)**:
  - Arte conceitual editorial cinemática/3D em iluminação escura de alto contraste adaptada ao gênero/tema da matéria (sci-fi, terror, fantasia RPG, hardware futurista, consoles/hologramas para indústria/assinaturas).
  - Enquadramento centralizado nos dois terços centrais para recortes limpos tanto em `16:9` (portal/Discover) quanto em `4:5` (card editorial do Instagram).
  - Restrições explícitas: **ZERO texto, letras, números, logotipos/marcas registradas, marcas d'água, escritórios corporativos ou rostos humanos reais identificáveis**.
- **Pós-processamento (`normalizeGeneratedCoverBuffer`)**: `sharp` achata transparência sobre `#0a0a0f`, assegura largura `>= 1200px` e converte para **JPEG sRGB progressivo** (`quality: 86, mozjpeg: true`), compatível com navegadores, Google Discover, OpenGraph, Telegram, X, Facebook e Instagram.
- **Isolamento Estrito de Chaves Paid Tier (`GeminiPool.fromImageKeysOrEnv`)**:
  - Os modelos Nano Banana exigem **Paid Tier** (`Free Tier: Not available`).
  - O pool de imagens consulta exclusivamente `GEMINI_IMAGE_API_KEY` / `GEMINI_IMAGE_API_KEYS` e chaves da tabela `gemini_api_keys` com `is_active = true AND supports_image_generation = true`.
  - **Nunca** utiliza chaves Free Tier (`GEMINI_API_KEYS` / `supports_image_generation = false`). Erros de permissão/billing em chamadas de imagem usam `isolateAuthErrorsFromDb: true` para nunca marcar uma chave compartilhada como `invalid` para texto.
  - Se nenhuma chave Paid Tier estiver configurada, o gerador retorna `no_paid_image_key` e o pipeline degrada graciosamente para a camada 5 sem falhar.
- **Governança de Custo Diário (`MAX_AI_COVERS_PER_DAY`)**:
  - Padrão: `10` imagens/dia no fuso de Brasília (`America/Sao_Paulo`, UTC-3), contabilizadas via `countAiCoversGeneratedToday()` no Supabase entre todas as rodadas do cron (`0` = ilimitado).

---

## 3. Hospedagem no Cloudflare R2, Allowlist & CSP

Módulo: [lib/services/r2-storage.ts](../lib/services/r2-storage.ts)

- **`resolveR2CoversConfig()`**: reutiliza as credenciais S3 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`). Prioriza `R2_COVERS_BUCKET_NAME` e `R2_COVERS_PUBLIC_BASE_URL` quando definidos; caso omitidos, faz fallback automático para o bucket já configurado do podcast (`R2_BUCKET_NAME` / `R2_PUBLIC_BASE_URL`).
- **Chaves Imutáveis (`buildCoverObjectKey`)**: objetos gravados em `covers/YYYY/MM/<slug>-<6hex>.jpg` com `Cache-Control: public, max-age=31536000, immutable`, evitando cache obsoleto em CDNs e crawlers sociais ao regenerar capas.
- **Segurança & Allowlist**:
  - `ALLOWED_IMAGE_HOST_PATTERNS` ([lib/utils.ts](../lib/utils.ts)) inclui estaticamente `"*.madebyaigames.work"` (mantendo `"*.madebyai.work"` transitoriamente durante a migração, funcionando em Client Components como `NewsCard` e `ArticleCoverImage`, onde env vars privadas não existem) e valida o hostname exato configurado em `NEXT_PUBLIC_R2_COVERS_BASE_URL` / `R2_COVERS_PUBLIC_BASE_URL` / `R2_PUBLIC_BASE_URL` — sem abrir wildcard inseguro para `*.r2.dev`.
  - [next.config.ts](../next.config.ts) libera `*.madebyaigames.work` (com compatibilidade transitória para `*.madebyai.work`) e a origin pública R2 configurada em `images.remotePatterns` e na diretiva `img-src` da CSP, além de expor automaticamente no build a origin HTTPS validada em `env.NEXT_PUBLIC_R2_COVERS_BASE_URL` via `resolvePublicR2CoversOrigin()` (dispensando duplicar manualmente a variável para buckets fora de `*.madebyaigames.work`, como `pub-xxx.r2.dev`).

---

## 4. Atualização Retroativa (Backfill CLI & GitHub Actions)

### CLI Local ([scripts/backfill-editorial-covers.ts](../scripts/backfill-editorial-covers.ts))

```bash
# 1. Simulação segura (zero escrita, zero gasto de Nano Banana)
npm run backfill:covers -- --dry-run --limit=50 --include-hubs

# 2. Fase 1 gratuita: recupera artworks oficiais (RAWG/Steam/Hub) e remove fotos de escritório
npm run backfill:covers -- --skip-ai --limit=200 --include-hubs

# 3. Fase 2 com Nano Banana em lote controlado (ex.: últimos 30 dias em Indústria)
npm run backfill:covers -- --limit=15 --days=30 --category=industria
```

Flags suportadas: `--dry-run`, `--limit=N` (padrão `20`), `--days=N` (`0` = todo histórico), `--category=<slug>`, `--skip-ai`, `--include-hubs`, `--ignore-daily-cap`. Ao concluir fora de `--dry-run`, o script dispara `/api/revalidate` para `/`, `/jogos`, categorias afetadas e slugs atualizados.

### Workflow Manual ([.github/workflows/backfill-editorial-covers.yml](../.github/workflows/backfill-editorial-covers.yml))
- Disparo exclusivo via `workflow_dispatch` no environment `Production` com `concurrency: backfill-editorial-covers`.
- Todos os inputs são passados via `env:` e validados com regex estrita em bash antes de montar os argumentos da CLI (proteção OWASP contra Command/Expression Injection).

---

## 5. Painel `/admin/materias` & Transparência Editorial

- **Listagem (`/admin/materias`)**: exibe miniatura `16:9` e badge de origem da capa (`Oficial`, `Nano Banana IA`, `Manual` ou `Fallback Unsplash` destacado em âmbar).
- **Modal de Edição**: preview `16:9` em tempo real, edição manual de `cover_image_url` (`PATCH /api/admin/posts`, validada contra allowlist e política anti-imprensa terceira, salvando `cover_source = 'manual'`) e dois botões de ação imediata via `POST /api/admin/posts` (`action: "resolve_cover"`, rate limit `10 req/min`):
  - **Buscar Artwork Oficial**: tenta RAWG/Steam ou Hub vinculado (custo zero).
  - **Gerar Capa com Nano Banana (IA)**: gera e sobe uma nova arte editorial no R2, atualiza o post e revalida o cache ISR imediatamente.
- **Transparência na Página da Matéria**: em [components/article-cover-image.tsx](../components/article-cover-image.tsx), quando `post.cover_source === "ai_generated"` ou `isAiGeneratedCoverUrl(post.cover_image_url)` for verdadeiro, exibe-se uma legenda discreta `<figcaption>` abaixo da imagem (**apenas dentro da página da matéria**, sem alterar os cards da Home):
  > *Ilustração editorial gerada por IA — Made By AI Games*

---

## 6. Checklist de Ativação em Produção

1. Aplicar [supabase/migrations/20261223000001_editorial_covers_and_image_keys.sql](../supabase/migrations/20261223000001_editorial_covers_and_image_keys.sql) no Supabase SQL Editor (retrocompatível: `supports_image_generation` em `gemini_api_keys` e `cover_source` em `posts`).
2. Configurar `GEMINI_IMAGE_API_KEY` (Paid Tier) nos Secrets do GitHub Actions (`Production`) e na Vercel — ou marcar uma chave paga como **Imagens IA (Paid)** em `/admin/chaves-ia`.
3. Garantir as credenciais Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` e opcionalmente `R2_COVERS_BUCKET_NAME` / `R2_COVERS_PUBLIC_BASE_URL`) no ambiente `Production`.
4. Executar o workflow manual `Backfill de Capas Editoriais (Manual)`: primeiro com `dry_run: true`, depois Fase 1 gratuita (`dry_run: false`, `skip_ai: true`) e por fim lotes controlados com Nano Banana (`dry_run: false`, `skip_ai: false`).
