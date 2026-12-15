-- ============================================================================
-- MIGRATION: Controles avançados do X/Twitter (Filtro de prioridade,
--            limite diário, auto-pausa e escolha com/sem URL)
-- Data: 2026-12-15
-- ============================================================================

ALTER TABLE public.social_settings
  ADD COLUMN IF NOT EXISTS twitter_priority_mode TEXT NOT NULL DEFAULT 'official_only'
    CHECK (twitter_priority_mode IN ('all', 'official_only', 'high_impact')),
  ADD COLUMN IF NOT EXISTS twitter_min_reliability INTEGER NOT NULL DEFAULT 4
    CHECK (twitter_min_reliability >= 1 AND twitter_min_reliability <= 5),
  ADD COLUMN IF NOT EXISTS twitter_allow_rumors BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS twitter_allowed_categories TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS twitter_daily_limit INTEGER NOT NULL DEFAULT 5
    CHECK (twitter_daily_limit >= 0 AND twitter_daily_limit <= 200),
  ADD COLUMN IF NOT EXISTS twitter_daily_count INTEGER NOT NULL DEFAULT 0
    CHECK (twitter_daily_count >= 0),
  ADD COLUMN IF NOT EXISTS twitter_daily_count_date TEXT,
  ADD COLUMN IF NOT EXISTS twitter_auto_pause_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS twitter_include_url BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.social_settings.twitter_priority_mode IS 'Modo de filtro editorial para o X: all (todas), official_only (sem rumores) ou high_impact (apenas breaking news/alto impacto)';
COMMENT ON COLUMN public.social_settings.twitter_min_reliability IS 'Nota mínima de confiabilidade (1 a 5) exigida para publicar uma notícia no X';
COMMENT ON COLUMN public.social_settings.twitter_allow_rumors IS 'Permite publicar notícias marcadas como rumor quando o modo de prioridade for all';
COMMENT ON COLUMN public.social_settings.twitter_allowed_categories IS 'Lista de slugs de categorias permitidas no X (vazio = todas as categorias)';
COMMENT ON COLUMN public.social_settings.twitter_daily_limit IS 'Teto máximo diário de tweets automáticos (0 = ilimitado, 1 a 200)';
COMMENT ON COLUMN public.social_settings.twitter_daily_count IS 'Quantidade de tweets automáticos enviados na data registrada em twitter_daily_count_date';
COMMENT ON COLUMN public.social_settings.twitter_daily_count_date IS 'Data (YYYY-MM-DD no fuso America/Sao_Paulo) referente à contagem de twitter_daily_count';
COMMENT ON COLUMN public.social_settings.twitter_auto_pause_enabled IS 'Desativa is_twitter_enabled automaticamente em erros fatais da API do X (HTTP 402/401/403)';
COMMENT ON COLUMN public.social_settings.twitter_include_url IS 'Define se o tweet inclui a URL da matéria (true = ~US$ 0,20/post) ou CTA sem link (false = ~US$ 0,015/post)';
