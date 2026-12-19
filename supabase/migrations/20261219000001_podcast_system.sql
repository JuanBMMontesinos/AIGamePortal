-- ==============================================================================
-- MIGRATION: Sistema de Podcast Diário IA (Spotify RSS + Cloudflare R2)
-- Data: 2026-12-19
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.podcast_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  disabled_reason TEXT DEFAULT 'Aguardando configuração do Cloudflare R2 e ativação no painel /admin/podcast',
  publish_mode TEXT NOT NULL DEFAULT 'published' CHECK (publish_mode IN ('published', 'draft')),
  auto_post_socials BOOLEAN NOT NULL DEFAULT true,
  show_title TEXT NOT NULL DEFAULT 'Made By AI Games Diário',
  show_description TEXT NOT NULL DEFAULT 'Resumo diário em áudio das principais notícias de PlayStation, Xbox, Nintendo, PC Gaming e Hardware para o público brasileiro. Produzido e narrado com apoio de IA sob supervisão editorial.',
  show_author TEXT NOT NULL DEFAULT 'Made By AI Games',
  owner_name TEXT NOT NULL DEFAULT 'Juan Montesinos',
  owner_email TEXT NOT NULL DEFAULT 'madebyaigames@gmail.com',
  cover_image_url TEXT,
  spotify_show_url TEXT,
  host_a_name TEXT NOT NULL DEFAULT 'Lucas',
  host_a_voice TEXT NOT NULL DEFAULT 'Puck',
  host_b_name TEXT NOT NULL DEFAULT 'Maya',
  host_b_voice TEXT NOT NULL DEFAULT 'Kore',
  max_articles INTEGER NOT NULL DEFAULT 6 CHECK (max_articles BETWEEN 2 AND 10),
  min_articles INTEGER NOT NULL DEFAULT 2 CHECK (min_articles BETWEEN 1 AND 5),
  target_duration_minutes INTEGER NOT NULL DEFAULT 7 CHECK (target_duration_minutes BETWEEN 3 AND 12),
  last_generated_at TIMESTAMPTZ,
  last_generation_status TEXT NOT NULL DEFAULT 'idle' CHECK (last_generation_status IN ('idle', 'success', 'failed', 'skipped')),
  last_generation_log TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.podcast_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.podcast_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_number INTEGER NOT NULL UNIQUE,
  edition_date DATE NOT NULL UNIQUE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  summary TEXT NOT NULL,
  show_notes_markdown TEXT NOT NULL,
  script_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_post_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  audio_url TEXT NOT NULL,
  audio_object_key TEXT NOT NULL,
  audio_size_bytes BIGINT NOT NULL CHECK (audio_size_bytes > 0),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  cover_image_url TEXT,
  spotify_episode_url TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
  published_at TIMESTAMPTZ,
  tts_model TEXT,
  script_model TEXT,
  plays_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_podcast_episodes_published
  ON public.podcast_episodes (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_podcast_episodes_episode_number
  ON public.podcast_episodes (episode_number DESC);

-- RLS estrita: configurações restritas a service_role; leitura pública apenas de episódios publicados
ALTER TABLE public.podcast_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.podcast_episodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published podcast episodes" ON public.podcast_episodes;
CREATE POLICY "Public read published podcast episodes"
  ON public.podcast_episodes
  FOR SELECT
  USING (status = 'published');

REVOKE ALL ON TABLE public.podcast_settings FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.podcast_episodes FROM anon, authenticated;
GRANT SELECT ON TABLE public.podcast_episodes TO anon, authenticated;

COMMENT ON TABLE public.podcast_settings IS 'Configurações globais e telemetria do Boletim Diário em Podcast (restrita a service_role)';
COMMENT ON TABLE public.podcast_episodes IS 'Episódios do podcast diário vinculados ao feed /podcast.xml e MP3 no Cloudflare R2';
COMMENT ON COLUMN public.podcast_episodes.edition_date IS 'Data da edição no fuso BRT (America/Sao_Paulo), evitando episódios duplicados no mesmo dia';
COMMENT ON COLUMN public.podcast_episodes.audio_object_key IS 'Chave imutável no bucket Cloudflare R2 (ex: episodes/2026/12/2026-12-19-slug-v1.mp3)';
