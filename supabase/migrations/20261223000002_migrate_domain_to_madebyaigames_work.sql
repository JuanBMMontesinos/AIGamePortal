-- ==============================================================================
-- PROJETO: Made By AI Games (Migração de Domínio madebyai.work -> madebyaigames.work)
-- MIGRATION: 20261223000002_migrate_domain_to_madebyaigames_work.sql
-- DESCRIÇÃO: Atualiza o DEFAULT e registros existentes de newsletter_settings,
--            posts, podcast_episodes, podcast_settings e game_hubs para o novo
--            domínio canônico madebyaigames.work (e subdomínios podcast./media.)
--            de forma 100% idempotente.
-- DIALETO: PostgreSQL 15+ / Supabase
-- ==============================================================================

-- 1. NEWSLETTER SETTINGS: DEFAULT E REMETENTE EXISTENTE
DO $$
BEGIN
    IF to_regclass('public.newsletter_settings') IS NOT NULL THEN
        ALTER TABLE public.newsletter_settings
            ALTER COLUMN sender_email SET DEFAULT 'newsletter@madebyaigames.work';

        UPDATE public.newsletter_settings
        SET sender_email = regexp_replace(
                sender_email,
                '@madebyai\.work',
                '@madebyaigames.work',
                'gi'
            )
        WHERE sender_email ILIKE '%@madebyai.work%';
    END IF;
END $$;

-- 2. POSTS: CAPAS EDITORIAIS E LINKS INTERNOS EM MARKDOWN
DO $$
BEGIN
    IF to_regclass('public.posts') IS NOT NULL THEN
        UPDATE public.posts
        SET cover_image_url = replace(
                replace(cover_image_url, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE cover_image_url LIKE '%madebyai.work%';

        UPDATE public.posts
        SET content = replace(
                replace(content, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE content LIKE '%madebyai.work%';
    END IF;
END $$;

-- 3. PODCAST EPISODES: ÁUDIO R2, CAPAS E SHOW NOTES
DO $$
BEGIN
    IF to_regclass('public.podcast_episodes') IS NOT NULL THEN
        UPDATE public.podcast_episodes
        SET audio_url = replace(
                replace(audio_url, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE audio_url LIKE '%madebyai.work%';

        UPDATE public.podcast_episodes
        SET cover_image_url = replace(
                replace(cover_image_url, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE cover_image_url LIKE '%madebyai.work%';

        UPDATE public.podcast_episodes
        SET show_notes_markdown = replace(
                replace(show_notes_markdown, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE show_notes_markdown LIKE '%madebyai.work%';
    END IF;
END $$;

-- 4. PODCAST SETTINGS: CAPA DO PROGRAMA
DO $$
BEGIN
    IF to_regclass('public.podcast_settings') IS NOT NULL THEN
        UPDATE public.podcast_settings
        SET cover_image_url = replace(
                replace(cover_image_url, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE cover_image_url LIKE '%madebyai.work%';
    END IF;
END $$;

-- 5. GAME HUBS: CAPAS DE HUBS DE JOGOS
DO $$
BEGIN
    IF to_regclass('public.game_hubs') IS NOT NULL THEN
        UPDATE public.game_hubs
        SET cover_image_url = replace(
                replace(cover_image_url, '://madebyai.work', '://madebyaigames.work'),
                '.madebyai.work',
                '.madebyaigames.work'
            )
        WHERE cover_image_url LIKE '%madebyai.work%';
    END IF;
END $$;
