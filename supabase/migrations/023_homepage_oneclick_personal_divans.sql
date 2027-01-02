-- ============================================================================
-- ALMASAHA Migration 023
-- Safe, additive, non-destructive upgrade for:
--   1. One-click verification & role upgrade approval RPC + 'member_verified' badge
--   2. Dedicated personal publishing table (`public.member_posts`) strictly
--      isolated from official editorial `public.articles`
--   3. Divans system (`encyclopedia_works.cover_image_url` + `public.diwan_poems`
--      junction table preventing duplicate poem links)
-- ============================================================================

-- 1. Extend verification_badges check constraint to include 'member_verified'
DO $$
DECLARE
  c_name text;
BEGIN
  IF to_regclass('public.verification_badges') IS NOT NULL THEN
    FOR c_name IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.verification_badges'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%badge_type%'
    LOOP
      EXECUTE format('ALTER TABLE public.verification_badges DROP CONSTRAINT %I', c_name);
    END LOOP;

    ALTER TABLE public.verification_badges
      ADD CONSTRAINT verification_badges_badge_type_check CHECK (
        badge_type IN (
          'none',
          'poet_classical',
          'poet_iraqi',
          'writer_editor',
          'editorial_board',
          'figure_verified',
          'member_verified',
          'founder_dev'
        )
      );
  END IF;
END $$;

-- 2. Extend submissions.application_type to support standalone verification / role_upgrade / figure requests
DO $$
BEGIN
  IF to_regclass('public.submissions') IS NOT NULL THEN
    ALTER TABLE public.submissions
      DROP CONSTRAINT IF EXISTS chk_submissions_app_type;
    ALTER TABLE public.submissions
      ADD CONSTRAINT chk_submissions_app_type
      CHECK (application_type IN ('writer', 'editor', 'volunteer', 'poet', 'verification', 'figure', 'role_upgrade')) NOT VALID;
  END IF;
END $$;

-- 3. Dedicated table for direct personal publishing by ordinary registered users
--    Architecture-level separation: NEVER appears inside editorial `public.articles`
CREATE TABLE IF NOT EXISTS public.member_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_type text NOT NULL DEFAULT 'post'
    CHECK (post_type IN ('post', 'reflection', 'literary_text', 'poem', 'personal')),
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 20000),
  image_url text CHECK (image_url IS NULL OR (char_length(image_url) <= 1000 AND image_url ~* '^https?://')),
  privacy text NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_posts_user_created
  ON public.member_posts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_member_posts_privacy_created
  ON public.member_posts (privacy, created_at DESC);

ALTER TABLE public.member_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public or follower read member posts" ON public.member_posts;
CREATE POLICY "Public or follower read member posts"
  ON public.member_posts FOR SELECT
  USING (
    (
      privacy = 'public'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = member_posts.user_id AND p.is_banned = false
      )
    )
    OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
    OR public.is_staff()
    OR (
      privacy = 'followers'
      AND auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.profile_follows pf
        WHERE pf.user_id = auth.uid()
          AND pf.target_type = 'profile'
          AND pf.target_id = member_posts.user_id
      )
    )
  );

DROP POLICY IF EXISTS "Authenticated users publish own personal posts" ON public.member_posts;
CREATE POLICY "Authenticated users publish own personal posts"
  ON public.member_posts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own personal posts" ON public.member_posts;
CREATE POLICY "Users update own personal posts"
  ON public.member_posts FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users delete own personal posts" ON public.member_posts;
CREATE POLICY "Users delete own personal posts"
  ON public.member_posts FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

GRANT SELECT ON public.member_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.member_posts TO authenticated;

DO $$ BEGIN
  IF to_regprocedure('public.set_updated_at()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_member_posts_updated_at ON public.member_posts;
    CREATE TRIGGER trg_member_posts_updated_at
      BEFORE UPDATE ON public.member_posts
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- 4. Divans system: cover image column on encyclopedia_works + diwan_poems junction table
DO $$ BEGIN
  IF to_regclass('public.encyclopedia_works') IS NOT NULL THEN
    ALTER TABLE public.encyclopedia_works
      ADD COLUMN IF NOT EXISTS cover_image_url text;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.diwan_poems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diwan_id uuid NOT NULL REFERENCES public.encyclopedia_works(id) ON DELETE CASCADE,
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_diwan_poems_unique UNIQUE (diwan_id, article_id)
);

CREATE INDEX IF NOT EXISTS idx_diwan_poems_diwan_order
  ON public.diwan_poems (diwan_id, display_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_diwan_poems_article
  ON public.diwan_poems (article_id);

ALTER TABLE public.diwan_poems ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public reads poems of published divans" ON public.diwan_poems;
CREATE POLICY "Public reads poems of published divans"
  ON public.diwan_poems FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.encyclopedia_works w
      WHERE w.id = diwan_poems.diwan_id
        AND (w.status = 'published' OR public.is_staff())
    )
    AND EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = diwan_poems.article_id
        AND ((a.status = 'published' AND a.is_visible = true) OR public.is_staff())
    )
  );

DROP POLICY IF EXISTS "Staff manage diwan poem links" ON public.diwan_poems;
CREATE POLICY "Staff manage diwan poem links"
  ON public.diwan_poems FOR ALL
  TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

GRANT SELECT ON public.diwan_poems TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.diwan_poems TO authenticated;

-- 5. Safe server-side RPC for one-click submission approval
--    Enforces strict admin checks, prevents privilege escalation, logs audit trail, and notifies user
CREATE OR REPLACE FUNCTION public.approve_submission_one_click(
  p_submission_id uuid,
  p_target_role text DEFAULT NULL,
  p_badge_type text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_sub record;
  v_app_type text;
  v_user_id uuid;
  v_new_role text := NULL;
  v_badge text := NULL;
  v_badge_target_type text := 'profile';
  v_badge_target_id uuid := NULL;
  v_current_role text := 'reader';
  v_author_id uuid := NULL;
  v_poet_id uuid := NULL;
  v_slug text;
  v_display_name text;
  v_note text := trim(coalesce(p_note, ''));
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً.';
  END IF;

  SELECT role::text INTO v_actor_role FROM public.user_roles WHERE user_id = v_actor;
  IF v_actor_role NOT IN ('founder', 'editor_in_chief') THEN
    RAISE EXCEPTION 'الموافقة الفورية متاحة للمؤسس أو رئيس التحرير فقط.';
  END IF;

  SELECT * INTO v_sub FROM public.submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'لم يُعثر على الطلب المحدد.';
  END IF;

  -- Prevent duplicate approvals, duplicate notifications, and audit log spam
  IF v_sub.status = 'approved' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_approved', true,
      'status', 'approved',
      'linked_author_id', v_sub.linked_author_id,
      'linked_poet_id', v_sub.linked_poet_id
    );
  END IF;

  v_app_type := coalesce(v_sub.application_type, 'writer');
  v_user_id := v_sub.applicant_user_id;
  v_display_name := trim(coalesce(v_sub.full_name, 'عضو المساحة'));

  IF v_user_id IS NOT NULL THEN
    SELECT coalesce(role::text, 'reader') INTO v_current_role
    FROM public.user_roles WHERE user_id = v_user_id;
  END IF;

  -- Map strictly by application type — never grant admin/founder unless founder explicitly requested
  IF v_app_type = 'writer' THEN
    v_new_role := 'contributor';
    v_badge := coalesce(nullif(p_badge_type, ''), 'writer_editor');
  ELSIF v_app_type = 'editor' THEN
    IF v_actor_role <> 'founder' THEN
      RAISE EXCEPTION 'منح دور المحرر يقتصر على حساب المؤسس فقط.';
    END IF;
    v_new_role := 'editor';
    v_badge := coalesce(nullif(p_badge_type, ''), 'editorial_board');
  ELSIF v_app_type = 'poet' THEN
    v_badge := coalesce(
      nullif(p_badge_type, ''),
      CASE WHEN coalesce(v_sub.application_meta->>'poetry_track', '') = 'iraqi' THEN 'poet_iraqi' ELSE 'poet_classical' END
    );
  ELSIF v_app_type = 'figure' THEN
    v_badge := coalesce(nullif(p_badge_type, ''), 'figure_verified');
  ELSIF v_app_type IN ('verification', 'role_upgrade') THEN
    v_badge := coalesce(nullif(p_badge_type, ''), 'member_verified');
    IF p_target_role IS NOT NULL AND p_target_role <> '' THEN
      IF p_target_role NOT IN ('reader', 'contributor', 'editor', 'editor_in_chief', 'founder') THEN
        RAISE EXCEPTION 'الدور المطلوب غير صالح.';
      END IF;
      IF p_target_role IN ('founder', 'editor_in_chief', 'editor') AND v_actor_role <> 'founder' THEN
        RAISE EXCEPTION 'منح الأدوار الإدارية يقتصر على المؤسس فقط.';
      END IF;
      v_new_role := p_target_role;
    END IF;
  END IF;

  -- Validate badge type against allowed verification badge set
  IF v_badge IS NOT NULL AND v_badge NOT IN (
    'none', 'poet_classical', 'poet_iraqi', 'writer_editor',
    'editorial_board', 'figure_verified', 'founder_dev', 'member_verified'
  ) THEN
    RAISE EXCEPTION 'نوع شارة التوثيق غير صالح.';
  END IF;

  -- Guard: ordinary verification badge cannot escalate role automatically
  IF v_badge IN ('founder_dev') AND v_actor_role <> 'founder' THEN
    RAISE EXCEPTION 'شارة المطور الرئيسي مخصصة للمؤسس فقط.';
  END IF;

  -- Apply role upgrade safely (never downgrade founder or editor_in_chief)
  IF v_user_id IS NOT NULL AND v_new_role IS NOT NULL THEN
    IF v_current_role NOT IN ('founder', 'editor_in_chief')
       OR (v_actor_role = 'founder' AND v_new_role = 'founder') THEN
      INSERT INTO public.user_roles (user_id, role, assigned_by)
      VALUES (v_user_id, v_new_role::public.app_role, v_actor)
      ON CONFLICT (user_id) DO UPDATE
        SET role = EXCLUDED.role,
            assigned_by = EXCLUDED.assigned_by,
            updated_at = now();
    END IF;
  END IF;

  -- Create or reuse author profile for writers/editors
  IF v_app_type IN ('writer', 'editor') THEN
    v_author_id := v_sub.linked_author_id;
    IF v_author_id IS NULL AND v_user_id IS NOT NULL THEN
      SELECT id INTO v_author_id FROM public.authors WHERE user_id = v_user_id LIMIT 1;
    END IF;
    IF v_author_id IS NULL THEN
      v_slug := 'writer-' || substring(v_sub.id::text FROM 1 FOR 8);
      INSERT INTO public.authors (user_id, slug, display_name, title, bio, is_editorial_board)
      VALUES (
        v_user_id,
        v_slug,
        v_display_name,
        CASE WHEN v_app_type = 'editor' THEN 'محرر' ELSE coalesce(nullif(v_sub.specialty, ''), 'كاتب مساهم') END,
        coalesce(v_sub.bio, ''),
        (v_app_type = 'editor')
      )
      ON CONFLICT (slug) DO UPDATE SET display_name = EXCLUDED.display_name
      RETURNING id INTO v_author_id;
    END IF;
    v_badge_target_type := 'author';
    v_badge_target_id := v_author_id;
  ELSIF v_app_type = 'poet' THEN
    v_poet_id := v_sub.linked_poet_id;
    IF v_poet_id IS NULL AND v_user_id IS NOT NULL THEN
      SELECT id INTO v_poet_id FROM public.poets WHERE owner_user_id = v_user_id LIMIT 1;
    END IF;
    IF v_poet_id IS NULL AND to_regclass('public.poets') IS NOT NULL THEN
      v_slug := 'poet-' || substring(v_sub.id::text FROM 1 FOR 8);
      INSERT INTO public.poets (
        slug, full_name, normalized_name, short_bio, literary_biography, era, country,
        poetic_school, status, verified, owner_user_id, created_by
      )
      VALUES (
        v_slug,
        coalesce(nullif(v_sub.application_meta->>'literary_name', ''), v_display_name),
        lower(coalesce(nullif(v_sub.application_meta->>'literary_name', ''), v_display_name)),
        coalesce(v_sub.bio, ''),
        coalesce(v_sub.application_meta->>'literary_bio', v_sub.experience, v_sub.bio, ''),
        'معاصر',
        coalesce(nullif(v_sub.application_meta->>'country', ''), 'غير محدد'),
        CASE WHEN coalesce(v_sub.application_meta->>'poetry_track', '') = 'iraqi' THEN 'الشعر الشعبي العراقي' ELSE 'الشعر الفصيح' END,
        'published',
        true,
        v_user_id,
        v_actor
      )
      RETURNING id INTO v_poet_id;
    END IF;
    v_badge_target_type := 'poet';
    v_badge_target_id := v_poet_id;
  ELSE
    v_badge_target_type := 'profile';
    v_badge_target_id := v_user_id;
  END IF;

  -- Activate verification badge safely
  IF v_badge IS NOT NULL AND v_badge_target_id IS NOT NULL AND to_regclass('public.verification_badges') IS NOT NULL THEN
    INSERT INTO public.verification_badges (target_type, target_id, badge_type, note, granted_by, granted_at, updated_at)
    VALUES (v_badge_target_type, v_badge_target_id, v_badge, coalesce(nullif(v_note, ''), 'موافقة وقبول فوري من الإدارة'), v_actor, now(), now())
    ON CONFLICT (target_type, target_id) DO UPDATE
      SET badge_type = EXCLUDED.badge_type,
          note = EXCLUDED.note,
          granted_by = EXCLUDED.granted_by,
          updated_at = now();

    -- Mirror badge onto user profile for writer/editor/poet so profile always shows verification
    IF v_user_id IS NOT NULL AND v_badge_target_type <> 'profile' THEN
      INSERT INTO public.verification_badges (target_type, target_id, badge_type, note, granted_by, granted_at, updated_at)
      VALUES ('profile', v_user_id, v_badge, 'توثيق مرتبط باعتماد الطلب', v_actor, now(), now())
      ON CONFLICT (target_type, target_id) DO UPDATE
        SET badge_type = EXCLUDED.badge_type,
            updated_at = now();
    END IF;
  END IF;

  -- Update submission status to approved
  UPDATE public.submissions
  SET status = 'approved',
      linked_author_id = coalesce(v_author_id, linked_author_id),
      linked_poet_id = coalesce(v_poet_id, linked_poet_id),
      internal_note = CASE WHEN v_note <> '' THEN v_note ELSE internal_note END,
      reviewed_by = v_actor,
      reviewed_at = now()
  WHERE id = p_submission_id;

  -- Record audit log
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
    VALUES (
      v_actor,
      'approve_submission_one_click',
      'submissions',
      p_submission_id::text,
      jsonb_build_object(
        'application_type', v_app_type,
        'applicant_user_id', v_user_id,
        'assigned_role', v_new_role,
        'badge_type', v_badge,
        'linked_author_id', v_author_id,
        'linked_poet_id', v_poet_id
      )
    );
  END IF;

  -- Notify user
  IF v_user_id IS NOT NULL AND to_regclass('public.notifications') IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, link_url, is_read)
    VALUES (
      v_user_id,
      CASE WHEN v_app_type = 'poet' THEN 'poet_application_approved' ELSE 'account_verified' END,
      'تمت الموافقة على طلبك وقبوله',
      CASE
        WHEN v_note <> '' THEN 'مبارك! تمت الموافقة على طلبك وتفعيل التوثيق والصلاحيات المطلوبة. ملاحظة الإدارة: ' || v_note
        ELSE 'مبارك! تمت الموافقة على طلبك وتفعيل شارة التوثيق وتحديث حسابك تلقائياً.'
      END,
      CASE
        WHEN v_app_type = 'poet' THEN '/poets'
        ELSE '/profile'
      END,
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'approved',
    'assigned_role', v_new_role,
    'badge_type', v_badge,
    'linked_author_id', v_author_id,
    'linked_poet_id', v_poet_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_submission_one_click(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_submission_one_click(uuid, text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
