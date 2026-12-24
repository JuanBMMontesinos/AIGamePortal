# Automação de Podcast Diário (Spotify RSS + Cloudflare R2)

Este documento descreve a arquitetura, configuração, operação do painel `/admin/podcast` e publicação automática no **Spotify for Creators** do boletim diário **Made By AI Games Diário**.

---

## 1. Visão Geral da Arquitetura

O pipeline de podcast roda de forma **100% desacoplada** de `scripts/sync-news.ts` (evitando contenção no orçamento de tempo `MAX_RUN_DURATION_MS` e no `GeminiPool` durante breaking news):

```mermaid
flowchart TD
    POSTS[("Supabase: public.posts (últimas 24h)")] --> SCRIPT["scripts/generate-daily-podcast.ts (19:00 BRT)"]
    SETTINGS[("Supabase: podcast_settings")] --> SCRIPT
    SCRIPT -->|"1. Roteiro JSON (GeminiPool)"| LLM["gemini-3.8-flash"]
    SCRIPT -->|"2. Síntese Multi-Speaker por bloco"| TTS["gemini-3.8-flash-tts (v1beta)"]
    TTS -->|"WAV 24 kHz mono"| FFMPEG["ffmpeg: concat + vinheta opcional + loudnorm -16 LUFS -> MP3 CBR 128k"]
    FFMPEG -->|"PutObject + HeadObject"| R2["Cloudflare R2 (HTTPS + Accept-Ranges: bytes)"]
    SCRIPT -->|"INSERT + rollback R2 se erro"| EPISODES[("Supabase: podcast_episodes")]
    EPISODES --> RSS["GET /podcast.xml (tags itunes:*)"]
    RSS -->|"Sync automático (vínculo único)"| SPOTIFY["Spotify for Creators"]
    SCRIPT -->|"POST /api/revalidate (podcastSlug)"| ISR["Cache ISR (/podcast, /podcast.xml, /sitemap.xml)"]
    SCRIPT -->|"publishPodcastEpisodeToSocials + Discord"| SOC["Telegram + Discord + Facebook + X"]
```

### Especificações Técnicas
- **Cadência**: diário às **19:00 BRT** (`0 22 * * *` UTC) via `.github/workflows/cron-daily-podcast.yml`, com `concurrency` dedicada e `ffmpeg` instalado no runner `ubuntu-latest`.
- **Seleção de Pauta (`selectDailyPodcastArticles`)**: lê matérias `status = 'published'` das últimas 24h (configurável via `--hours=N`), exige mínimo configurável (`min_articles`, padrão `2`) e seleciona até `max_articles` (padrão `6`), ranqueando por `reliability_score`, `views_count` e **diversidade de categoria**.
- **Roteiro Multi-Speaker (`generatePodcastScript`)**: usa `GEMINI_GENERATION_MODELS` (`gemini-3.8-flash` com fallback) via `GeminiPool` e JSON Schema estrito, com política anti-alucinação, sinalização obrigatória de rumores (`is_rumor: true`) e transparência de produção assistida por IA.
- **Síntese de Voz (`synthesizePodcastBlocks`)**: usa `gemini-3.8-flash-tts` (`PRIMARY_TTS_MODEL`) via endpoint `v1beta` (`client.interactions.create`) com cliente pontual reaproveitando a rotação de chaves e cooldown do `GeminiPool`. Apresentadores padrão: **Lucas** (`Puck`) e **Maya** (`Kore`).
- **Masterização (`masterPodcastAudioWithFfmpeg`)**: concatena blocos WAV com 400 ms de silêncio, vinheta/encerramento opcionais (`PODCAST_INTRO_PATH` / `PODCAST_OUTRO_PATH`), normalização `loudnorm=I=-16:TP=-1.5:LRA=11`, codificação **MP3 CBR 128 kbps 44.1 kHz** com tags ID3v2 e leitura exata de duração via `ffprobe`.
- **Armazenamento (`lib/services/r2-storage.ts`)**: **Cloudflare R2** via `@aws-sdk/client-s3` com chaves imutáveis (`episodes/YYYY/MM/YYYY-MM-DD-slug-hex.mp3`, necessário porque o crawler do Spotify não rebaixa arquivos sobrescritos na mesma URL) e confirmação de `ContentLength` via `HeadObjectCommand`.
- **Feed RSS (`app/podcast.xml/route.ts` + `lib/services/podcast-rss.ts`)**: RSS 2.0 com namespaces `itunes`, `atom`, `content` e `podcast`, `<enclosure type="audio/mpeg" length="...">`, `<guid isPermaLink="false">`, `<itunes:duration>`, `<itunes:explicit>false</itunes:explicit>` e `<itunes:image>`. Aplica normalização defensiva de domínio legado (`madebyai.work` → `madebyaigames.work`) via `normalizeLegacyPodcastUrl` e `rewriteLegacyPortalLinks` (`lib/data/podcast.ts`), protegendo `getPublicPodcastShowMeta`, `/podcast.xml` e `/podcast/[slug]` (`og:image`, `og:site_name` e show notes renderizadas).
- **Player no Portal (`components/podcast-player.tsx`)**: player HTML5 próprio (`full` em `/podcast` e `/podcast/[slug]`, `compact` na `Sidebar`) com play/pause, seek ±15s, velocidade (`1x`, `1.25x`, `1.5x`, `2x`), botão **"Ouvir no Spotify"** e link `/podcast.xml`.
- **Divulgação Cruzada & Retry DLQ**: anuncia automaticamente cada novo episódio publicado no **Telegram, Discord, Facebook e X** (respeitando chaves mestras, limite diário e auto-pausa de `/admin/redes` e `discord_settings`). Falhas reprocessáveis registradas com `metadata.slug` no formato `podcast/<slug>` também são suportadas pelo reprocessador DLQ (`lib/services/dlq-reprocessor.ts`, via `buildPodcastSocialCopy` para Facebook, Telegram e X).

---

## 2. Painel Administrativo (`/admin/podcast`)

Protegido por sessão HMAC (`ADMIN_SECRET_KEY`) e rate limiting em `app/api/admin/podcast/route.ts`:
- **Chave Mestre (`is_enabled`)**: ativa ou pausa a execução diária do cron (fail-closed se `SUPABASE_SERVICE_ROLE_KEY` estiver ausente).
- **Modo de Publicação (`publish_mode`)**: `published` (automático direto para `/podcast.xml` e Spotify) ou `draft` (revisão manual antes de liberar no RSS).
- **Cross-Post Automático (`auto_post_socials`)**: habilita ou pausa o anúncio nas redes sociais sem afetar a geração do episódio.
- **Metadados & Vozes**: edição de nome/descrição do programa, e-mail `<itunes:owner>`, capa `3000×3000`, `URL Oficial no Spotify (Show)`, nomes e vozes dos apresentadores e limites de matérias/duração.
- **Gestão de Episódios**: prévia `<audio>`, publicar/arquivar, cadastrar `spotify_episode_url` individual e excluir (removendo também o objeto MP3 no Cloudflare R2).

---

## 3. Configuração Única para Produção (Checklist)

1. **Banco de Dados**: aplicar `supabase/migrations/20261219000001_podcast_system.sql`.
2. **Cloudflare R2**:
   - Criar o bucket `madebyaigames-podcast`.
   - Conectar domínio customizado HTTPS (ex.: `https://podcast.madebyaigames.work` em uma zona DNS ativa na Cloudflare) ou habilitar `Public Development URL` (`https://pub-xxx.r2.dev`) para validação inicial.
   - Gerar API Token com permissão **Object Read & Write** restrito ao bucket e configurar `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (Secrets) e `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` (Variables) no GitHub Actions (`Production`) e na Vercel.
3. **Capa Oficial (`public/podcast-cover.jpg`)**: imagem quadrada **3000×3000 px**, JPEG ou PNG sRGB, **totalmente opaca (sem canal alfa/transparência)**.
4. **Primeiro Episódio**: ativar a chave mestre em `/admin/podcast` e disparar `.github/workflows/cron-daily-podcast.yml` manualmente.
5. **Spotify for Creators (vínculo único via RSS)**:
   - **Atenção:** o Spotify for Creators não oferece API pública de upload direto. Não crie o programa no modo *"Hospedado pelo Spotify"* (upload manual).
   - Com o 1º episódio já publicado em `https://madebyaigames.work/podcast.xml`, clique em **`+ Começar um novo...`** → **"Já tenho um podcast / Importar feed RSS"** → informe `https://madebyaigames.work/podcast.xml` e confirme o código enviado ao e-mail `<itunes:owner>`.
   - Após a publicação no Spotify, copie o link público `https://open.spotify.com/show/...` para `/admin/podcast` e `NEXT_PUBLIC_SPOTIFY_PODCAST_URL`.

---

## 4. Comandos CLI e Testes

```bash
# Dry-run local (gera roteiro e MP3 em .tmp/ sem upload R2, INSERT ou cross-post)
npm run podcast:daily -- --dry-run

# Forçar geração manual salvando como rascunho sem postar nas redes
npm run podcast:daily -- --force --draft --skip-socials

# Validar HTTP HEAD e Byte-Range (exigido pelo Spotify) no MP3 hospedado no R2
curl -I https://podcast.madebyaigames.work/episodes/...mp3
curl -r 0-1023 -s -o /dev/null -w "%{http_code}\n" https://podcast.madebyaigames.work/episodes/...mp3

# Suíte de testes unitários do módulo de podcast
npx vitest run tests/podcast.test.ts
```
