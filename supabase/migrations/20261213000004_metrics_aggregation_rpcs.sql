-- ==============================================================================
-- PROJETO: Made By AI Games (Métricas B2B & Afiliados sem Truncamento)
-- MIGRATION: 20261213000004_metrics_aggregation_rpcs.sql
-- DESCRIÇÃO: Cria funções RPC SQL de agregação direta para posts e cliques de
--            afiliados (COUNT, FILTER 24h/7d, SUM e GROUP BY), eliminando
--            limites de paginação em memória (.limit(500)/1000) e estimativas
--            artificiais no painel executivo B2B e em /admin/afiliados.
-- DIALETO: PostgreSQL 15+ / Supabase
-- ==============================================================================

-- 1. RPC DE MÉTRICAS DE POSTS PUBLICADOS (SEM TRUNCAMENTO)
CREATE OR REPLACE FUNCTION public.get_posts_metrics_summary()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'total_published',
            (SELECT COUNT(*)::INT FROM public.posts WHERE status = 'published'),
        'last_24h',
            (SELECT COUNT(*)::INT FROM public.posts WHERE status = 'published' AND published_at >= now() - interval '24 hours'),
        'last_7d',
            (SELECT COUNT(*)::INT FROM public.posts WHERE status = 'published' AND published_at >= now() - interval '7 days'),
        'total_views',
            (SELECT COALESCE(SUM(COALESCE(views_count, 0)), 0)::BIGINT FROM public.posts WHERE status = 'published'),
        'categories',
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'category_name', COALESCE(c.name, 'Geral'),
                            'category_slug', COALESCE(c.slug, 'geral'),
                            'post_count', g.post_count,
                            'total_views', g.total_views
                        )
                    )
                    FROM (
                        SELECT
                            category_id,
                            COUNT(*)::INT AS post_count,
                            COALESCE(SUM(COALESCE(views_count, 0)), 0)::BIGINT AS total_views
                        FROM public.posts
                        WHERE status = 'published'
                        GROUP BY category_id
                    ) g
                    LEFT JOIN public.categories c ON c.id = g.category_id
                ),
                '[]'::jsonb
            )
    );
$$;

COMMENT ON FUNCTION public.get_posts_metrics_summary() IS
    'Agrega totais de posts publicados, janelas 24h/7d, soma de visualizações e contagem por categoria diretamente no PostgreSQL (sem truncamento em memória).';

-- 2. RPC DE MÉTRICAS DE CLIQUES DE AFILIADOS (FILTRO REAL POR clicked_at)
CREATE OR REPLACE FUNCTION public.get_affiliate_clicks_summary()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'total_clicks',
            (SELECT COUNT(*)::INT FROM public.affiliate_clicks),
        'clicks_last_24h',
            (SELECT COUNT(*)::INT FROM public.affiliate_clicks WHERE clicked_at >= now() - interval '24 hours'),
        'clicks_last_7d',
            (SELECT COUNT(*)::INT FROM public.affiliate_clicks WHERE clicked_at >= now() - interval '7 days'),
        'by_product',
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'product_id', p.product_id,
                            'clicks_count', p.clicks_count
                        )
                    )
                    FROM (
                        SELECT
                            product_id,
                            COUNT(*)::INT AS clicks_count
                        FROM public.affiliate_clicks
                        GROUP BY product_id
                    ) p
                ),
                '[]'::jsonb
            )
    );
$$;

COMMENT ON FUNCTION public.get_affiliate_clicks_summary() IS
    'Agrega totais de cliques de afiliados, janelas reais de 24h/7d por clicked_at e agrupamento por product_id diretamente no PostgreSQL.';

-- 3. RESTRIÇÃO ESTRITA PARA service_role
REVOKE ALL ON FUNCTION public.get_posts_metrics_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_posts_metrics_summary() TO service_role;

REVOKE ALL ON FUNCTION public.get_affiliate_clicks_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_affiliate_clicks_summary() TO service_role;
