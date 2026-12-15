-- ==============================================================================
-- PROJETO: AIGamePortal (Fase 4 - Painel Administrativo do Discord)
-- MIGRATION: 20261215000001_discord_invite_url.sql
-- DESCRIÇÃO: Adiciona coluna invite_url em discord_settings para permitir edição
--            do link público de convite do Discord diretamente em /admin/discord
--            e expõe RPC SECURITY DEFINER segura para leitura pública sem
--            relaxar o RLS que protege os webhooks administrativos.
-- DIALETO: PostgreSQL 15+ / Supabase
-- EXECUÇÃO: Cole e execute este script no Supabase SQL Editor.
-- ==============================================================================

-- 1. COLUNA DE CONVITE PÚBLICO DO DISCORD
ALTER TABLE public.discord_settings
    ADD COLUMN IF NOT EXISTS invite_url TEXT;

COMMENT ON COLUMN public.discord_settings.invite_url IS
    'Link público de convite do servidor Discord exibido no portal (override sobre NEXT_PUBLIC_DISCORD_URL e fallback padrão)';

-- 2. CONSTRAINT DE VALIDAÇÃO (IDEMPOTENTE)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'discord_settings_invite_url_check'
          AND conrelid = 'public.discord_settings'::regclass
    ) THEN
        ALTER TABLE public.discord_settings
            ADD CONSTRAINT discord_settings_invite_url_check
            CHECK (
                invite_url IS NULL
                OR invite_url ~* '^https://(?:(?:www\.)?discord\.gg|(?:(?:www|ptb|canary)\.)?discord(?:app)?\.com/invite)/[A-Za-z0-9-]{2,64}/?$'
            );
    END IF;
END $$;

-- 3. RPC PÚBLICA SEGURA (SECURITY DEFINER)
-- Preserva a blindagem RLS de discord_settings (leitura direta restrita a service_role)
-- expondo apenas o link público de convite para o servidor Next.js quando apenas anonKey estiver disponível.
CREATE OR REPLACE FUNCTION public.get_discord_public_invite()
RETURNS TABLE (
    invite_url TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT invite_url
    FROM public.discord_settings
    WHERE id = 'default'
    LIMIT 1;
$$;

COMMENT ON FUNCTION public.get_discord_public_invite() IS
    'Função RPC segura para ler apenas o link público de convite do Discord sem expor webhooks ou telemetria administrativa.';

GRANT EXECUTE ON FUNCTION public.get_discord_public_invite() TO anon, authenticated, service_role;
