-- ==============================================================================
-- PROJETO: Made By AI Games (Hardening Newsletter - Double Opt-In & Remetente)
-- MIGRATION: 20261213000001_newsletter_double_opt_in.sql
-- DESCRIÇÃO: Adiciona suporte explícito a Double Opt-In (pending/confirmed/unsubscribed)
--            em newsletter_subscribers, índice parcial para confirmados e
--            normalização do remetente padrão em newsletter_settings.
-- DIALETO: PostgreSQL 15+ / Supabase
-- ==============================================================================

-- 1. NOVAS COLUNAS DE CONTROLE DE DOUBLE OPT-IN EM NEWSLETTER_SUBSCRIBERS
ALTER TABLE public.newsletter_subscribers
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed'
        CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS confirmation_sent_at TIMESTAMPTZ;

COMMENT ON COLUMN public.newsletter_subscribers.status IS
    'Estado explícito da assinatura: pending (aguardando Double Opt-In), confirmed (ativo) ou unsubscribed (opt-out).';
COMMENT ON COLUMN public.newsletter_subscribers.confirmed_at IS
    'Timestamp em que o assinante confirmou a posse do e-mail via Double Opt-In.';
COMMENT ON COLUMN public.newsletter_subscribers.confirmation_sent_at IS
    'Timestamp do último envio de e-mail de confirmação Double Opt-In.';

-- 2. BACKFILL SEGURO PARA REGISTROS EXISTENTES
UPDATE public.newsletter_subscribers
SET status = 'unsubscribed'
WHERE is_active = false
  AND unsubscribed_at IS NOT NULL;

UPDATE public.newsletter_subscribers
SET status = 'pending'
WHERE is_active = false
  AND unsubscribed_at IS NULL;

UPDATE public.newsletter_subscribers
SET status = 'confirmed',
    confirmed_at = COALESCE(confirmed_at, subscribed_at)
WHERE is_active = true;

-- 3. ÍNDICE PARCIAL PARA DISPAROS SEMANAIS (APENAS CONFIRMADOS E ATIVOS)
CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_confirmed_active
    ON public.newsletter_subscribers (is_active, status)
    WHERE is_active = true AND status = 'confirmed';

-- 4. NORMALIZAÇÃO DO REMETENTE EM NEWSLETTER_SETTINGS
UPDATE public.newsletter_settings
SET sender_name = 'Made By AI Games'
WHERE id = 'default'
  AND sender_name = 'AIGamePortal';

ALTER TABLE public.newsletter_settings
    ALTER COLUMN sender_name SET DEFAULT 'Made By AI Games',
    ALTER COLUMN sender_email SET DEFAULT 'newsletter@madebyai.work';
