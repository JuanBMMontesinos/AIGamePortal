-- ==============================================================================
-- PROJETO: Made By AI Games (Fase 2 - Gemini Key Pool & Supabase Integration)
-- MIGRATION: 20260926000001_gemini_api_keys.sql
-- DESCRIÇÃO: Tabela de gerenciamento dinâmico de chaves da Google Gemini API
--            com suporte a múltiplas contas, prioridades, controle de status
--            em tempo real, histórico de quota/cooldown e isolamento RLS estrito.
-- DIALETO: PostgreSQL 15+ / Supabase
-- EXECUÇÃO: Cole e execute este script no Supabase SQL Editor.
-- ==============================================================================

-- 1. CRIAÇÃO DA TABELA GEMINI_API_KEYS
CREATE TABLE IF NOT EXISTS public.gemini_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label TEXT NOT NULL,                                     -- Nome amigável (ex: "Conta Google 01 - AI Studio")
    api_key TEXT NOT NULL,                                   -- Chave de API completa (AIzaSy...)
    is_active BOOLEAN NOT NULL DEFAULT true,                 -- Liga/desliga manual
    priority INTEGER NOT NULL DEFAULT 1,                     -- 1 = Prioridade Alta, 2 = Média, etc.
    status TEXT NOT NULL DEFAULT 'healthy' CHECK (
        status IN ('healthy', 'cooling_down', 'exhausted_daily', 'disabled', 'invalid')
    ),
    cooldown_until TIMESTAMPTZ,                              -- Timestamp até quando a chave está pausada
    daily_requests_count INTEGER NOT NULL DEFAULT 0,         -- Requisições do dia
    total_requests INTEGER NOT NULL DEFAULT 0,               -- Requisições totais acumuladas
    total_successes INTEGER NOT NULL DEFAULT 0,              -- Sucessos totais
    total_errors INTEGER NOT NULL DEFAULT 0,                 -- Erros totais (429 ou outros)
    last_used_at TIMESTAMPTZ,                                -- Última requisição realizada
    last_error_message TEXT,                                 -- Último erro registrado
    last_error_at TIMESTAMPTZ,                               -- Timestamp do último erro
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. COMENTÁRIOS EXPLICATIVOS
COMMENT ON TABLE public.gemini_api_keys IS 'Pool de chaves de API do Google Gemini com balanceamento, rotação e failover de cotas';
COMMENT ON COLUMN public.gemini_api_keys.label IS 'Identificador textual amigável da conta ou projeto do Google AI Studio';
COMMENT ON COLUMN public.gemini_api_keys.api_key IS 'Chave secreta de API. Protegida por RLS e nunca acessível via anon';
COMMENT ON COLUMN public.gemini_api_keys.priority IS 'Prioridade na fila de seleção (1 tem maior preferência)';
COMMENT ON COLUMN public.gemini_api_keys.status IS 'Status operacional: healthy (saudável), cooling_down (pausada por RPM), exhausted_daily (cota diária esgotada), disabled (desativada) ou invalid (revogada)';

-- 3. ÍNDICES DE ALTA PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_gemini_api_keys_active_prio
    ON public.gemini_api_keys (is_active, priority ASC);

CREATE INDEX IF NOT EXISTS idx_gemini_api_keys_status
    ON public.gemini_api_keys (status);

-- 4. TRIGGER PARA ATUALIZAÇÃO AUTOMÁTICA DE updated_at
DROP TRIGGER IF EXISTS trigger_gemini_api_keys_updated_at ON public.gemini_api_keys;
CREATE TRIGGER trigger_gemini_api_keys_updated_at
    BEFORE UPDATE ON public.gemini_api_keys
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- 5. BLINDAGEM DE SEGURANÇA (DEVSECOPS / ROW LEVEL SECURITY)
ALTER TABLE public.gemini_api_keys ENABLE ROW LEVEL SECURITY;

-- 5.1 Revoga todas as permissões para anon e authenticated por segurança
REVOKE ALL ON public.gemini_api_keys FROM anon;
REVOKE ALL ON public.gemini_api_keys FROM authenticated;

-- 5.2 Limpa políticas anteriores para idempotência
DROP POLICY IF EXISTS "Permitir gerenciamento total de gemini_api_keys apenas para service_role" ON public.gemini_api_keys;

-- 5.3 Política exclusiva: Apenas a service_role (GitHub Actions, Scripts e APIs Admin) tem acesso total
CREATE POLICY "Permitir gerenciamento total de gemini_api_keys apenas para service_role"
    ON public.gemini_api_keys
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);
