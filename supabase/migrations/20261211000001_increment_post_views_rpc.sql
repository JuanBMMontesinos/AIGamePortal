-- ==============================================================================
-- MIGRATION: RPC atômica para incremento de visualizações de notícias
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.increment_post_views(post_slug TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.posts
  SET views_count = COALESCE(views_count, 0) + 1
  WHERE slug = post_slug
    AND status = 'published';
END;
$$;

REVOKE ALL ON FUNCTION public.increment_post_views(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_post_views(TEXT) TO service_role;
