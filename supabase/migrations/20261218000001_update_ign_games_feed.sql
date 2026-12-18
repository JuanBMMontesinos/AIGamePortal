-- Atualiza o feed da IGN de "all" (que incluía ofertas não-gamer e Amazon UK)
-- para o feed específico de jogos ("games-all"), de forma idempotente.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sources WHERE feed_url = 'https://feeds.feedburner.com/ign/all'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.sources WHERE feed_url = 'https://feeds.feedburner.com/ign/games-all'
  ) THEN
    UPDATE public.sources
    SET feed_url = 'https://feeds.feedburner.com/ign/games-all'
    WHERE feed_url = 'https://feeds.feedburner.com/ign/all';
  ELSIF EXISTS (
    SELECT 1 FROM public.sources WHERE feed_url = 'https://feeds.feedburner.com/ign/all'
  ) THEN
    UPDATE public.sources
    SET is_active = false
    WHERE feed_url = 'https://feeds.feedburner.com/ign/all';
  END IF;
END $$;
