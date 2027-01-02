-- ============================================================================
-- ALMASAHA Migration 022
-- Safe, additive, reversible upgrade for:
--   1. Rich media posts linked to poets, figures, authors, articles
--      (image, video, audio, document + subtype, creator_credit, media_date)
--   2. Community publishing for ordinary authenticated users (reader, etc.)
--      with strict owner scoping & moderation guard trigger
--   3. Safe public read policy on public profile columns (never email)
--      for comprehensive people search & public member profiles (/member/:id)
-- ============================================================================

-- 1. Extend articles with optional content_subtype for community publishing
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS content_subtype text;

COMMENT ON COLUMN public.articles.content_subtype IS
  'Optional literary subtype: article, literary_text, reflection, poem, study, research';

-- 2. Extend media_posts for audio, documents, subtypes, creator credit & date
ALTER TABLE public.media_posts
  DROP CONSTRAINT IF EXISTS media_posts_media_type_check;

ALTER TABLE public.media_posts
  ADD CONSTRAINT media_posts_media_type_check
  CHECK (media_type IN ('image', 'video', 'audio', 'document'));

ALTER TABLE public.media_posts
  ADD COLUMN IF NOT EXISTS media_subtype text,
  ADD COLUMN IF NOT EXISTS creator_credit text,
  ADD COLUMN IF NOT EXISTS media_date text;

CREATE INDEX IF NOT EXISTS idx_media_posts_poet_status
  ON public.media_posts (poet_id, status, display_order)
  WHERE poet_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_media_posts_figure_status
  ON public.media_posts (figure_id, status, display_order)
  WHERE figure_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_media_posts_author_status
  ON public.media_posts (author_id, status, display_order)
  WHERE author_id IS NOT NULL;

-- 3. Protect user-submitted articles from self-publishing or homepage featuring
CREATE OR REPLACE FUNCTION public.protect_user_submitted_article()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
BEGIN
  -- Allow privileged server/migration execution without active user JWT
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role::text INTO v_role FROM public.user_roles WHERE user_id = auth.uid();

  -- Staff roles (contributor/editor/editor_in_chief/founder) retain normal editorial flow
  IF v_role IN ('contributor', 'editor', 'editor_in_chief', 'founder') THEN
    RETURN NEW;
  END IF;

  -- Ordinary registered users (reader / authenticated non-staff)
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.is_user_submitted := true;
    NEW.is_featured := false;
    NEW.is_editors_pick := false;
    NEW.is_visible := false;
    IF NEW.status NOT IN ('draft', 'in_review') THEN
      NEW.status := 'in_review';
    END IF;
    NEW.published_at := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Prevent ownership hijacking or privilege escalation
    NEW.created_by := OLD.created_by;
    NEW.is_user_submitted := true;
    NEW.is_featured := OLD.is_featured;
    NEW.is_editors_pick := OLD.is_editors_pick;
    IF OLD.status = 'published' THEN
      -- Edits by regular member return the post for editorial review safely
      NEW.status := 'in_review';
      NEW.is_visible := false;
    ELSE
      NEW.is_visible := false;
      IF NEW.status NOT IN ('draft', 'in_review') THEN
        NEW.status := 'in_review';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_submitted_article ON public.articles;
CREATE TRIGGER trg_protect_user_submitted_article
  BEFORE INSERT OR UPDATE ON public.articles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_submitted_article();

-- 4. RLS policies allowing authenticated users to create, read, update, and delete
--    strictly their own community posts (never touching official/editorial content)
DROP POLICY IF EXISTS "users_insert_own_community_articles" ON public.articles;
CREATE POLICY "users_insert_own_community_articles"
  ON public.articles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND is_user_submitted = true
    AND status IN ('draft', 'in_review')
    AND is_featured = false
    AND is_editors_pick = false
    AND is_visible = false
  );

DROP POLICY IF EXISTS "users_select_own_articles" ON public.articles;
CREATE POLICY "users_select_own_articles"
  ON public.articles
  FOR SELECT
  TO authenticated
  USING (created_by = auth.uid());

DROP POLICY IF EXISTS "users_update_own_community_articles" ON public.articles;
CREATE POLICY "users_update_own_community_articles"
  ON public.articles
  FOR UPDATE
  TO authenticated
  USING (created_by = auth.uid() AND is_user_submitted = true)
  WITH CHECK (created_by = auth.uid() AND is_user_submitted = true);

DROP POLICY IF EXISTS "users_delete_own_community_articles" ON public.articles;
CREATE POLICY "users_delete_own_community_articles"
  ON public.articles
  FOR DELETE
  TO authenticated
  USING (created_by = auth.uid() AND is_user_submitted = true);

-- 5. Safe public profile view for search & public member pages (NEVER exposes email or role secrets)
CREATE OR REPLACE VIEW public.public_member_profiles AS
  SELECT
    p.id,
    p.username,
    COALESCE(NULLIF(trim(p.full_name), ''), p.username) AS full_name,
    p.avatar_url,
    p.bio,
    p.created_at
  FROM public.profiles p
  WHERE p.is_banned = false
    AND (char_length(trim(coalesce(p.full_name, ''))) > 0 OR p.username IS NOT NULL);

GRANT SELECT ON public.public_member_profiles TO anon, authenticated;

-- 6. Ensure newly registered accounts immediately store full_name and optional valid username
--    so they are searchable right after signup (even when email confirmation delays first session)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_name text;
  raw_username text;
  clean_username text := NULL;
BEGIN
  base_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'member'), '@', 1)
  );

  raw_username := lower(trim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  IF char_length(raw_username) BETWEEN 3 AND 32 AND raw_username ~ '^[a-z0-9_.-]+$' THEN
    clean_username := raw_username;
  END IF;

  BEGIN
    INSERT INTO public.profiles (id, full_name, username, avatar_url)
    VALUES (
      new.id,
      base_name,
      clean_username,
      new.raw_user_meta_data ->> 'avatar_url'
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN unique_violation THEN
    -- Keep signup succeeding even if requested username was already taken
    INSERT INTO public.profiles (id, full_name, avatar_url)
    VALUES (
      new.id,
      base_name,
      new.raw_user_meta_data ->> 'avatar_url'
    )
    ON CONFLICT (id) DO NOTHING;
  END;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (new.id, 'reader')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.reading_lists (user_id, name, description)
  VALUES (new.id, 'قائمة القراءة', 'القائمة الافتراضية للمواد المحفوظة للقراءة لاحقاً')
  ON CONFLICT DO NOTHING;

  RETURN new;
END;
$$;

-- 7. Rollback notes (manual, non-destructive):
-- DROP VIEW IF EXISTS public.public_member_profiles;
-- DROP POLICY IF EXISTS "users_delete_own_community_articles" ON public.articles;
-- DROP POLICY IF EXISTS "users_update_own_community_articles" ON public.articles;
-- DROP POLICY IF EXISTS "users_select_own_articles" ON public.articles;
-- DROP POLICY IF EXISTS "users_insert_own_community_articles" ON public.articles;
-- DROP TRIGGER IF EXISTS trg_protect_user_submitted_article ON public.articles;
-- DROP FUNCTION IF EXISTS public.protect_user_submitted_article();
-- ALTER TABLE public.media_posts DROP COLUMN IF EXISTS media_date, DROP COLUMN IF EXISTS creator_credit, DROP COLUMN IF EXISTS media_subtype;
-- ALTER TABLE public.articles DROP COLUMN IF EXISTS content_subtype;
