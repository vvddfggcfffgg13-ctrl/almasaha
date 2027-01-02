-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 020: شارات التوثيق الكاملة (للملفات القديمة والجديدة) + تفعيل نظام الإشعارات
--
-- ملاحظات أمان وتوافق:
-- 1. إضافي بالكامل وغير هدّام (لا يحذف أي بيانات ولا يعيد إنشاء أي جدول).
-- 2. يحافظ على جميع سياسات RLS والصلاحيات الحالية.
-- 3. لا يمنح شارات التوثيق تلقائياً للمستخدمين العاديين (profiles) أبداً.
-- 4. يمنع تكرار الإشعارات المتطابقة خلال نافذة زمنية قصيرة ويحترم تفضيلات المستخدم.
-- ============================================================================

-- 1) توسيع قيد badge_type في جدول verification_badges ليشمل هيئة التحرير (editorial_board)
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
          'founder_dev'
        )
      );
  END IF;
END $$;

-- 2) تعبئة آمنة (Backfill) لشارات التوثيق للملفات القديمة المستحقة فقط
--    دون استبدال أي قرار يدوي مسبق (ON CONFLICT DO NOTHING)
--    ودون منح التوثيق تلقائياً لأي مستخدم عادي في public.profiles
DO $$
BEGIN
  IF to_regclass('public.verification_badges') IS NOT NULL THEN
    -- الشعراء القدامى والجدد في موسوعة الشعراء
    IF to_regclass('public.poets') IS NOT NULL THEN
      INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
      SELECT
        'poet',
        p.id,
        CASE
          WHEN lower(coalesce(p.poetry_school, '')) LIKE '%شعبي%'
            OR lower(coalesce(p.poetry_school, '')) LIKE '%أبوذية%'
            OR lower(coalesce(p.poetry_school, '')) LIKE '%ابوذية%'
            OR lower(coalesce(p.poetry_school, '')) LIKE '%دارمي%'
            OR lower(coalesce(p.poetry_school, '')) LIKE '%زهيري%'
          THEN 'poet_iraqi'
          ELSE 'poet_classical'
        END,
        'توثيق تلقائي لملف شاعر معتمد في موسوعة الشعراء'
      FROM public.poets p
      ON CONFLICT (target_type, target_id) DO NOTHING;
    END IF;

    -- الشخصيات القديمة والجديدة في موسوعة الشخصيات
    IF to_regclass('public.figures') IS NOT NULL THEN
      INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
      SELECT
        'figure',
        f.id,
        'figure_verified',
        'توثيق تلقائي لملف شخصية معتمدة في موسوعة الشخصيات'
      FROM public.figures f
      ON CONFLICT (target_type, target_id) DO NOTHING;
    END IF;

    -- أعضاء هيئة التحرير وكتّاب المجلة المعتمدون
    IF to_regclass('public.authors') IS NOT NULL THEN
      INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
      SELECT
        'author',
        a.id,
        CASE
          WHEN coalesce(a.is_editorial_board, false) THEN 'editorial_board'
          ELSE 'writer_editor'
        END,
        CASE
          WHEN coalesce(a.is_editorial_board, false)
            THEN 'توثيق تلقائي لعضو هيئة التحرير'
          ELSE 'توثيق تلقائي لكاتب معتمد في مجلة المساحة'
        END
      FROM public.authors a
      ON CONFLICT (target_type, target_id) DO NOTHING;
    END IF;

    -- حساب المؤسس / المطور الرئيسي فقط (إن كان يحمل دور founder في user_roles)
    IF to_regclass('public.user_roles') IS NOT NULL THEN
      INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
      SELECT
        'profile',
        ur.user_id,
        'founder_dev',
        'المطور الرئيسي ومؤسس مجلة المساحة'
      FROM public.user_roles ur
      WHERE ur.role = 'founder'
      ON CONFLICT (target_type, target_id) DO NOTHING;
    END IF;
  END IF;
END $$;

-- 3) توسيع قيد type في جدول notifications ليشمل كافة أنواع الإشعارات المطلوبة
DO $$
DECLARE
  c_name text;
BEGIN
  IF to_regclass('public.notifications') IS NOT NULL THEN
    FOR c_name IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.notifications'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%type%'
    LOOP
      EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', c_name);
    END LOOP;

    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_type_check CHECK (
        type IN (
          'comment_reply',
          'new_comment',
          'article_approved',
          'article_rejected',
          'followed_author_post',
          'new_follower',
          'follow_confirmation',
          'content_reaction',
          'mention',
          'admin_update',
          'new_published_content',
          'correction_suggestion',
          'editorial_notice',
          'system'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON public.notifications (user_id, is_read, created_at DESC);

-- 4) جدول تفضيلات الإشعارات والخصوصية لكل مستخدم
CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  notify_follows boolean NOT NULL DEFAULT true,
  notify_comments boolean NOT NULL DEFAULT true,
  notify_reactions boolean NOT NULL DEFAULT true,
  notify_mentions boolean NOT NULL DEFAULT true,
  notify_new_content boolean NOT NULL DEFAULT true,
  notify_admin_updates boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notification preferences" ON public.user_notification_preferences;
CREATE POLICY "Users read own notification preferences"
  ON public.user_notification_preferences FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users upsert own notification preferences" ON public.user_notification_preferences;
CREATE POLICY "Users upsert own notification preferences"
  ON public.user_notification_preferences FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notification preferences" ON public.user_notification_preferences;
CREATE POLICY "Users update own notification preferences"
  ON public.user_notification_preferences FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON public.user_notification_preferences TO authenticated;

-- 5) دالة مساعدة آمنة لإرسال إشعار مع احترام تفضيلات المستخدم ومنع التكرار
CREATE OR REPLACE FUNCTION public.safe_create_notification(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text DEFAULT '',
  p_link_url text DEFAULT '/'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := true;
  v_prefs public.user_notification_preferences%ROWTYPE;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  -- تحقق أن المستخدم موجود في profiles
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  -- قراءة تفضيلات المستخدم إن وجدت
  SELECT * INTO v_prefs
  FROM public.user_notification_preferences
  WHERE user_id = p_user_id;

  IF FOUND THEN
    CASE p_type
      WHEN 'new_follower', 'follow_confirmation' THEN v_allowed := v_prefs.notify_follows;
      WHEN 'new_comment', 'comment_reply' THEN v_allowed := v_prefs.notify_comments;
      WHEN 'content_reaction' THEN v_allowed := v_prefs.notify_reactions;
      WHEN 'mention' THEN v_allowed := v_prefs.notify_mentions;
      WHEN 'followed_author_post', 'new_published_content' THEN v_allowed := v_prefs.notify_new_content;
      WHEN 'admin_update', 'editorial_notice', 'article_approved', 'article_rejected' THEN v_allowed := v_prefs.notify_admin_updates;
      ELSE v_allowed := true;
    END CASE;
  END IF;

  IF NOT v_allowed THEN
    RETURN;
  END IF;

  -- منع التكرار المتطابق خلال آخر 10 دقائق
  IF EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.user_id = p_user_id
      AND n.type = p_type
      AND n.title = p_title
      AND coalesce(n.link_url, '/') = coalesce(p_link_url, '/')
      AND n.created_at > now() - interval '10 minutes'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, body, link_url)
  VALUES (p_user_id, p_type, p_title, coalesce(p_body, ''), coalesce(p_link_url, '/'));
END;
$$;

REVOKE ALL ON FUNCTION public.safe_create_notification(uuid, text, text, text, text) FROM public, anon, authenticated;

-- 6) تريغر المتابعات (profile_follows): تأكيد المتابعة للمتابِع + إشعار لصاحب الحساب إن كان مرتبطاً
CREATE OR REPLACE FUNCTION public.notify_on_profile_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_slug text;
  v_owner_uid uuid;
  v_follower_name text;
  v_link text := '/';
BEGIN
  SELECT coalesce(full_name, 'مستخدم') INTO v_follower_name
  FROM public.profiles
  WHERE id = NEW.user_id;

  IF NEW.target_type = 'poet' AND to_regclass('public.poets') IS NOT NULL THEN
    SELECT full_name, slug INTO v_name, v_slug FROM public.poets WHERE id = NEW.target_id;
    v_link := coalesce('/poet/' || v_slug, '/poets');
  ELSIF NEW.target_type = 'figure' AND to_regclass('public.figures') IS NOT NULL THEN
    SELECT full_name, slug INTO v_name, v_slug FROM public.figures WHERE id = NEW.target_id;
    v_link := coalesce('/figure/' || v_slug, '/figures');
  ELSIF NEW.target_type = 'author' AND to_regclass('public.authors') IS NOT NULL THEN
    SELECT display_name, slug, user_id INTO v_name, v_slug, v_owner_uid
    FROM public.authors WHERE id = NEW.target_id;
    v_link := coalesce('/author/' || v_slug, '/authors');
  END IF;

  IF v_name IS NOT NULL THEN
    PERFORM public.safe_create_notification(
      NEW.user_id,
      'follow_confirmation',
      'تمت متابعة ' || v_name,
      'ستصلك أحدث المواد والأعمال المرتبطة بملف ' || v_name || '.',
      v_link
    );
  END IF;

  IF v_owner_uid IS NOT NULL AND v_owner_uid <> NEW.user_id THEN
    PERFORM public.safe_create_notification(
      v_owner_uid,
      'new_follower',
      'متابع جديد لملفك',
      'بدأ ' || coalesce(v_follower_name, 'أحد القرّاء') || ' بمتابعتك في مجلة المساحة.',
      v_link
    );
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.profile_follows') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_notify_profile_follow ON public.profile_follows;
    CREATE TRIGGER trg_notify_profile_follow
      AFTER INSERT ON public.profile_follows
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_profile_follow();
  END IF;
END $$;

-- 7) تريغر متابعة الكتّاب (author_follows)
CREATE OR REPLACE FUNCTION public.notify_on_author_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_slug text;
  v_owner_uid uuid;
  v_follower_name text;
  v_link text := '/authors';
BEGIN
  SELECT coalesce(full_name, 'مستخدم') INTO v_follower_name
  FROM public.profiles WHERE id = NEW.user_id;

  SELECT display_name, slug, user_id INTO v_name, v_slug, v_owner_uid
  FROM public.authors WHERE id = NEW.author_id;

  IF v_slug IS NOT NULL THEN
    v_link := '/author/' || v_slug;
  END IF;

  IF v_name IS NOT NULL THEN
    PERFORM public.safe_create_notification(
      NEW.user_id,
      'follow_confirmation',
      'تمت متابعة ' || v_name,
      'ستصلك إشعارات عند نشر مواد جديدة باسم ' || v_name || '.',
      v_link
    );
  END IF;

  IF v_owner_uid IS NOT NULL AND v_owner_uid <> NEW.user_id THEN
    PERFORM public.safe_create_notification(
      v_owner_uid,
      'new_follower',
      'متابع جديد لملفك',
      'بدأ ' || coalesce(v_follower_name, 'أحد القرّاء') || ' بمتابعتك في مجلة المساحة.',
      v_link
    );
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.author_follows') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_notify_author_follow ON public.author_follows;
    CREATE TRIGGER trg_notify_author_follow
      AFTER INSERT ON public.author_follows
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_author_follow();
  END IF;
END $$;

-- 8) تريغر التفاعلات (article_reactions): إشعار لكاتب/ناشر المادة
CREATE OR REPLACE FUNCTION public.notify_on_article_reaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
  v_slug text;
  v_owner_uid uuid;
  v_actor_name text;
BEGIN
  SELECT a.title, a.slug, coalesce(au.user_id, a.created_by)
  INTO v_title, v_slug, v_owner_uid
  FROM public.articles a
  LEFT JOIN public.authors au ON au.id = a.author_id
  WHERE a.id = NEW.article_id;

  IF v_owner_uid IS NULL OR v_owner_uid = NEW.user_id THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(full_name, 'أحد القرّاء') INTO v_actor_name
  FROM public.profiles WHERE id = NEW.user_id;

  PERFORM public.safe_create_notification(
    v_owner_uid,
    'content_reaction',
    'تفاعل جديد مع "' || coalesce(v_title, 'مادتك') || '"',
    'تفاعل ' || coalesce(v_actor_name, 'أحد القرّاء') || ' مع مادتك المنشورة.',
    coalesce('/article/' || v_slug, '/')
  );

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.article_reactions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_notify_article_reaction ON public.article_reactions;
    CREATE TRIGGER trg_notify_article_reaction
      AFTER INSERT ON public.article_reactions
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_article_reaction();
  END IF;
END $$;

-- 9) تريغر التعليقات الجديدة والإشارات (@username)
CREATE OR REPLACE FUNCTION public.notify_on_comment_and_mentions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
  v_slug text;
  v_owner_uid uuid;
  v_actor_name text;
  v_mention text;
  v_mentioned_uid uuid;
BEGIN
  SELECT a.title, a.slug, coalesce(au.user_id, a.created_by)
  INTO v_title, v_slug, v_owner_uid
  FROM public.articles a
  LEFT JOIN public.authors au ON au.id = a.author_id
  WHERE a.id = NEW.article_id;

  SELECT coalesce(full_name, 'أحد القرّاء') INTO v_actor_name
  FROM public.profiles WHERE id = NEW.user_id;

  -- إشعار لصاحب المادة عند إضافة تعليق جديد (الردود لها تريغر مستقل مسبقاً)
  IF NEW.parent_id IS NULL AND v_owner_uid IS NOT NULL AND v_owner_uid <> NEW.user_id THEN
    PERFORM public.safe_create_notification(
      v_owner_uid,
      'new_comment',
      'تعليق جديد على "' || coalesce(v_title, 'مادتك') || '"',
      left(coalesce(v_actor_name, 'أحد القرّاء') || ': ' || coalesce(NEW.body, ''), 140),
      coalesce('/article/' || v_slug, '/')
    );
  END IF;

  -- البحث عن الإشارات بصيغة @username داخل نص التعليق
  FOR v_mention IN
    SELECT DISTINCT lower((m)[1])
    FROM regexp_matches(coalesce(NEW.body, ''), '@([A-Za-z0-9_.-]{3,32})', 'g') AS m
  LOOP
    SELECT id INTO v_mentioned_uid
    FROM public.profiles
    WHERE lower(coalesce(username, '')) = v_mention
    LIMIT 1;

    IF v_mentioned_uid IS NOT NULL AND v_mentioned_uid <> NEW.user_id THEN
      PERFORM public.safe_create_notification(
        v_mentioned_uid,
        'mention',
        'تم ذكرك في تعليق',
        left(coalesce(v_actor_name, 'أحد القرّاء') || ' أشار إليك في "' || coalesce(v_title, 'مادة') || '"', 140),
        coalesce('/article/' || v_slug, '/')
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.comments') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_notify_comment_and_mentions ON public.comments;
    CREATE TRIGGER trg_notify_comment_and_mentions
      AFTER INSERT ON public.comments
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_comment_and_mentions();
  END IF;
END $$;

-- 10) تفعيل Supabase Realtime لجدول الإشعارات بأمان
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;
