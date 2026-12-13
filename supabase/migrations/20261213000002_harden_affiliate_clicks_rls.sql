-- ==============================================================================
-- PROJETO: Made By AI Games (Hardening RLS de Cliques de Afiliados)
-- MIGRATION: 20261213000002_harden_affiliate_clicks_rls.sql
-- DESCRIÇÃO: Revoga a política permissiva que permitia INSERT anônimo direto em
--            public.affiliate_clicks (mitigando click fraud via anon_key pública)
--            e restringe INSERT e SELECT exclusivamente à role service_role.
-- DIALETO: PostgreSQL 15+ / Supabase
-- ==============================================================================

ALTER TABLE public.affiliate_clicks ENABLE ROW LEVEL SECURITY;

-- 1. Remove política permissiva legada (INSERT para anon e authenticated)
DROP POLICY IF EXISTS "Permitir registro de clique anônimo e autenticado" ON public.affiliate_clicks;

-- 2. Revoga privilégios de tabela de PUBLIC, anon e authenticated (defesa em profundidade)
REVOKE ALL ON TABLE public.affiliate_clicks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.affiliate_clicks TO service_role;

-- 3. Políticas estritas: apenas service_role (backend /api/out/* e /admin/afiliados) insere e consulta
DROP POLICY IF EXISTS "Permitir registro de clique apenas para service_role" ON public.affiliate_clicks;
CREATE POLICY "Permitir registro de clique apenas para service_role"
    ON public.affiliate_clicks
    FOR INSERT
    TO service_role
    WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir leitura de métricas de cliques apenas para service_role" ON public.affiliate_clicks;
CREATE POLICY "Permitir leitura de métricas de cliques apenas para service_role"
    ON public.affiliate_clicks
    FOR SELECT
    TO service_role
    USING (true);
