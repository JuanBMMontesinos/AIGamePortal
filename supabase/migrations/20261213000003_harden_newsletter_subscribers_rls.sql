-- ==============================================================================
-- PROJETO: Made By AI Games (Hardening Newsletter - RLS de newsletter_subscribers)
-- MIGRATION: 20261213000003_harden_newsletter_subscribers_rls.sql
-- DESCRIÇÃO: Revoga a política permissiva de INSERT público (anon/authenticated)
--            em public.newsletter_subscribers (que permitia bypass de Double Opt-In,
--            Rate Limit e Honeypot via anon_key pública), restringe toda escrita e
--            leitura à role service_role e ajusta os defaults da tabela para
--            is_active = false e status = 'pending'.
-- DIALETO: PostgreSQL 15+ / Supabase
-- ==============================================================================

ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- 1. Remove política permissiva antiga que liberava INSERT direto via anon_key
DROP POLICY IF EXISTS "Permitir inscricao publica na newsletter" ON public.newsletter_subscribers;

-- 2. Revoga privilégios de tabela de PUBLIC, anon e authenticated (defesa em profundidade)
REVOKE ALL ON TABLE public.newsletter_subscribers FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.newsletter_subscribers TO service_role;

-- 3. Defaults seguros em conformidade com Double Opt-In (nunca nasce confirmado por acidente)
ALTER TABLE public.newsletter_subscribers
    ALTER COLUMN is_active SET DEFAULT false,
    ALTER COLUMN status SET DEFAULT 'pending';

-- 4. Reafirma políticas estritas exclusivas para service_role
DROP POLICY IF EXISTS "Permitir leitura apenas para service_role" ON public.newsletter_subscribers;
CREATE POLICY "Permitir leitura apenas para service_role"
    ON public.newsletter_subscribers
    FOR SELECT
    TO service_role
    USING (true);

DROP POLICY IF EXISTS "Permitir gerenciamento total apenas para service_role" ON public.newsletter_subscribers;
CREATE POLICY "Permitir gerenciamento total apenas para service_role"
    ON public.newsletter_subscribers
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);
