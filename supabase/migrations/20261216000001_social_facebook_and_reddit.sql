-- ==============================================================================
-- MIGRATION: Controles de Facebook Page e Reddit (pausado por padrão) em social_settings
-- Data: 2026-12-16
-- ==============================================================================

ALTER TABLE public.social_settings
  ADD COLUMN IF NOT EXISTS is_facebook_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS facebook_disabled_reason TEXT DEFAULT 'Aguardando configuração da Meta Graph API (Facebook Page)',
  ADD COLUMN IF NOT EXISTS last_facebook_dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_facebook_dispatch_status TEXT NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS last_facebook_dispatch_log TEXT,
  ADD COLUMN IF NOT EXISTS is_reddit_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reddit_disabled_reason TEXT DEFAULT 'Aguardando aprovação na Responsible Builder Policy do Reddit',
  ADD COLUMN IF NOT EXISTS reddit_target_subreddit TEXT DEFAULT 'MadeByAiGames',
  ADD COLUMN IF NOT EXISTS last_reddit_dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_reddit_dispatch_status TEXT NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS last_reddit_dispatch_log TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_social_settings_facebook_status'
      AND conrelid = 'public.social_settings'::regclass
  ) THEN
    ALTER TABLE public.social_settings
      ADD CONSTRAINT chk_social_settings_facebook_status
      CHECK (last_facebook_dispatch_status IN ('idle', 'success', 'failed', 'skipped'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_social_settings_reddit_status'
      AND conrelid = 'public.social_settings'::regclass
  ) THEN
    ALTER TABLE public.social_settings
      ADD CONSTRAINT chk_social_settings_reddit_status
      CHECK (last_reddit_dispatch_status IN ('idle', 'success', 'failed', 'skipped'));
  END IF;
END $$;

COMMENT ON COLUMN public.social_settings.is_facebook_enabled IS 'Chave mestre de envio para a Página oficial do Facebook via Meta Graph API';
COMMENT ON COLUMN public.social_settings.facebook_disabled_reason IS 'Motivo registrado para a pausa dos envios no Facebook';
COMMENT ON COLUMN public.social_settings.last_facebook_dispatched_at IS 'Timestamp do último disparo para o Facebook';
COMMENT ON COLUMN public.social_settings.last_facebook_dispatch_status IS 'Status do último disparo no Facebook: idle, success, failed ou skipped';
COMMENT ON COLUMN public.social_settings.last_facebook_dispatch_log IS 'Resumo/log do último disparo para o Facebook';

COMMENT ON COLUMN public.social_settings.is_reddit_enabled IS 'Chave mestre de envio para o Reddit via OAuth2 (pausado por padrão até aprovação da API)';
COMMENT ON COLUMN public.social_settings.reddit_disabled_reason IS 'Motivo registrado para a pausa dos envios no Reddit';
COMMENT ON COLUMN public.social_settings.reddit_target_subreddit IS 'Subreddit oficial de destino (ex: MadeByAiGames)';
COMMENT ON COLUMN public.social_settings.last_reddit_dispatched_at IS 'Timestamp do último disparo para o Reddit';
COMMENT ON COLUMN public.social_settings.last_reddit_dispatch_status IS 'Status do último disparo no Reddit: idle, success, failed ou skipped';
COMMENT ON COLUMN public.social_settings.last_reddit_dispatch_log IS 'Resumo/log do último disparo para o Reddit';
