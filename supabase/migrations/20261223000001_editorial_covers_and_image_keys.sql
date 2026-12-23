-- ==============================================================================
-- PROJETO: Made By AI Games (Pipeline Híbrido de Capas Editoriais & Nano Banana)
-- MIGRATION: 20261223000001_editorial_covers_and_image_keys.sql
-- DESCRIÇÃO:
--   1. Adiciona coluna `supports_image_generation` em `public.gemini_api_keys`
--      para isolar chaves Paid Tier habilitadas para Nano Banana sem afetar
--      chaves Free Tier usadas em texto, embeddings e TTS.
--   2. Adiciona coluna `cover_source` em `public.posts` para rastrear a origem
--      de cada capa editorial, contabilizar cota diária BRT de geração IA e
--      exibir legenda discreta de transparência editorial nas matérias.
-- DIALETO: PostgreSQL 15+ / Supabase
-- ==============================================================================

-- 1. ISOLAMENTO DE CHAVES PAID TIER PARA GERAÇÃO DE IMAGENS (NANO BANANA)
ALTER TABLE public.gemini_api_keys
    ADD COLUMN IF NOT EXISTS supports_image_generation BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.gemini_api_keys.supports_image_generation IS
    'Indica se a chave pertence a projeto com faturamento (Paid Tier) autorizado para geração de imagens Nano Banana.';

CREATE INDEX IF NOT EXISTS idx_gemini_api_keys_image_enabled
    ON public.gemini_api_keys (is_active, priority ASC)
    WHERE supports_image_generation = true;

-- 2. RASTREAMENTO DE ORIGEM DA CAPA EDITORIAL EM POSTS
ALTER TABLE public.posts
    ADD COLUMN IF NOT EXISTS cover_source TEXT DEFAULT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'posts_cover_source_check'
          AND conrelid = 'public.posts'::regclass
    ) THEN
        ALTER TABLE public.posts
            ADD CONSTRAINT posts_cover_source_check CHECK (
                cover_source IS NULL OR cover_source IN (
                    'press_kit',
                    'rawg',
                    'steam',
                    'hub',
                    'ai_generated',
                    'fallback',
                    'manual'
                )
            );
    END IF;
END
$$;

COMMENT ON COLUMN public.posts.cover_source IS
    'Origem verificada da capa editorial: press_kit, rawg, steam, hub, ai_generated, fallback ou manual.';

CREATE INDEX IF NOT EXISTS idx_posts_cover_source_published_at
    ON public.posts (cover_source, published_at DESC);
