-- ============================================================================
-- MIGRATION: Deduplicação da fonte Eurogamer + Controles de Instagram em social_settings
-- Data: 2026-09-28
-- ============================================================================

-- 1. Consolidar URL duplicada do Eurogamer (20260912000001 '/feed/news' vs 20260920000002 '/feed')
DO $$
DECLARE
  canonical_id UUID;
  legacy_id UUID;
BEGIN
  SELECT id INTO canonical_id
  FROM public.sources
  WHERE feed_url = 'https://www.eurogamer.net/feed'
  LIMIT 1;

  SELECT id INTO legacy_id
  FROM public.sources
  WHERE feed_url = 'https://www.eurogamer.net/feed/news'
  LIMIT 1;

  IF legacy_id IS NOT NULL THEN
    IF canonical_id IS NOT NULL AND canonical_id <> legacy_id THEN
      UPDATE public.posts
      SET source_id = canonical_id
      WHERE source_id = legacy_id;

      DELETE FROM public.sources
      WHERE id = legacy_id;
    ELSIF canonical_id IS NULL THEN
      UPDATE public.sources
      SET feed_url = 'https://www.eurogamer.net/feed',
          name = 'Eurogamer',
          website_url = 'https://www.eurogamer.net'
      WHERE id = legacy_id;
    END IF;
  END IF;
END $$;

-- 2. Adicionar chave-mestra e telemetria do Instagram em public.social_settings
ALTER TABLE public.social_settings
  ADD COLUMN IF NOT EXISTS is_instagram_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS instagram_disabled_reason TEXT DEFAULT 'Aguardando configuração da Meta Graph API',
  ADD COLUMN IF NOT EXISTS last_instagram_dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_instagram_dispatch_status TEXT NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS last_instagram_dispatch_log TEXT;

COMMENT ON COLUMN public.social_settings.is_instagram_enabled IS 'Chave mestre de envio para o Instagram Business via Meta Graph API';
COMMENT ON COLUMN public.social_settings.instagram_disabled_reason IS 'Motivo registrado para a pausa dos envios no Instagram';
COMMENT ON COLUMN public.social_settings.last_instagram_dispatch_status IS 'Status do último disparo no Instagram: idle, success, failed ou skipped';
