-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 021: التحديث الشامل لأنظمة التوثيق، المتابعة، طلبات الشعراء،
--                عزل منشورات المستخدمين العاديين، وتنظيم الإشعارات
-- طبيعة الملف: تراكمية وآمنة وغير مدمّرة بالكامل (Additive Only — لا تحذف أي جدول أو صف)
-- ============================================================================

-- ============================================================================
-- 1) توسيع نظام المتابعة profile_follows ليدعم متابعة الحسابات العادية ('profile')
--    بالإضافة إلى الشعراء ('poet') والشخصيات ('figure') والكتّاب ('author')
-- ============================================================================
DO $$ BEGIN
  ALTER TABLE public.profile_follows
    DROP CONSTRAINT IF EXISTS profile_follows_target_type_check;
  ALTER TABLE public.profile_follows
    ADD CONSTRAINT profile_follows_target_type_check
    CHECK (target_type IN ('poet', 'figure', 'author', 'profile'));
EXCEPTION WHEN undefined_table THEN
  RAISE NOTICE 'profile_follows table not found; run migration 019 first.';
END $$;

-- منع متابعة المستخدم لنفسه عندما يكون الهدف 'profile'
DO $$ BEGIN
  ALTER TABLE public.profile_follows
    DROP CONSTRAINT IF EXISTS chk_profile_follows_no_self;
  ALTER TABLE public.profile_follows
    ADD CONSTRAINT chk_profile_follows_no_self
    CHECK (target_type <> 'profile' OR user_id <> target_id);
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

-- تحديث دالة عدّ المتابعين لتقبل 'profile' أيضاً
CREATE OR REPLACE FUNCTION public.get_profile_follower_counts(
  p_target_type text,
  p_target_ids uuid[]
)
RETURNS TABLE(target_id uuid, follower_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pf.target_id, count(*)::bigint AS follower_count
  FROM public.profile_follows pf
  WHERE pf.target_type = p_target_type
    AND pf.target_id = ANY(p_target_ids)
  GROUP BY pf.target_id;
$$;

REVOKE ALL ON FUNCTION public.get_profile_follower_counts(text, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_profile_follower_counts(text, uuid[]) TO anon, authenticated;

-- دالة تزامن آمنة عند نقل متابعات author_follows القديمة إلى profile_follows (بدون حذف القديمة)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'author_follows')
     AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profile_follows') THEN
    INSERT INTO public.profile_follows (user_id, target_type, target_id, created_at)
    SELECT af.user_id, 'author', af.author_id, COALESCE(af.created_at, now())
    FROM public.author_follows af
    ON CONFLICT (user_id, target_type, target_id) DO NOTHING;
  END IF;
END $$;

-- ============================================================================
-- 2) ربط ملف الشاعر المعتمد بحساب صاحبه (اختياري — الشعراء القدامى بدون حساب)
-- ============================================================================
ALTER TABLE public.poets
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_poets_owner_user_id
  ON public.poets (owner_user_id)
  WHERE owner_user_id IS NOT NULL;

-- السماح للشاعر المعتمد بتعديل بيانات ملفه الشخصي فقط (دون التلاعب بالتوثيق أو الربط)
DROP POLICY IF EXISTS "Approved poet updates own profile" ON public.poets;
CREATE POLICY "Approved poet updates own profile"
  ON public.poets FOR UPDATE
  USING (auth.uid() IS NOT NULL AND owner_user_id = auth.uid())
  WITH CHECK (auth.uid() IS NOT NULL AND owner_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.protect_poet_owner_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('anon', 'authenticated')
     AND NOT public.is_staff() THEN
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
      RAISE EXCEPTION 'تعديل ربط الحساب بملف الشاعر يتم عبر الإدارة فقط.';
    END IF;
    IF NEW.verified IS DISTINCT FROM OLD.verified THEN
      RAISE EXCEPTION 'تعديل حالة التوثيق يتم عبر الإدارة فقط.';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'تعديل حالة نشر ملف الشاعر يتم عبر الإدارة فقط.';
    END IF;
    IF NEW.slug IS DISTINCT FROM OLD.slug THEN
      RAISE EXCEPTION 'تعديل المعرّف (slug) يتم عبر الإدارة فقط.';
    END IF;
    IF NEW.rights_status IS DISTINCT FROM OLD.rights_status THEN
      RAISE EXCEPTION 'تعديل حالة الحقوق يتم عبر الإدارة فقط.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_poet_owner_fields ON public.poets;
CREATE TRIGGER trg_protect_poet_owner_fields
  BEFORE UPDATE ON public.poets
  FOR EACH ROW EXECUTE FUNCTION public.protect_poet_owner_sensitive_fields();

-- ============================================================================
-- 3) توسيع جدول submissions ليدعم طلبات الانضمام كشاعر ('poet') بشكل منفصل
--    عن الكتّاب والمحررين والمتطوعين
-- ============================================================================
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS application_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_poet_id uuid REFERENCES public.poets(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.submissions
    DROP CONSTRAINT IF EXISTS chk_submissions_app_type;
  ALTER TABLE public.submissions
    ADD CONSTRAINT chk_submissions_app_type
    CHECK (application_type IN ('writer', 'editor', 'volunteer', 'poet')) NOT VALID;
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

-- تحديث سياسة الإدراج العام لضمان عدم تمرير linked_poet_id من العميل
DROP POLICY IF EXISTS "Anyone can submit writer application" ON public.submissions;
CREATE POLICY "Anyone can submit writer application"
  ON public.submissions FOR INSERT
  WITH CHECK (
    status = 'pending'
    AND volunteer_ack = true
    AND volunteer_role_status = 'none'
    AND linked_author_id IS NULL
    AND linked_poet_id IS NULL
    AND internal_note = ''
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND (applicant_user_id IS NULL OR applicant_user_id = auth.uid())
  );

-- تحديث حارس الإدراج لمنع انتحال linked_poet_id
CREATE OR REPLACE FUNCTION public.enforce_submission_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_same_email integer;
  recent_same_user integer;
BEGIN
  NEW.full_name := trim(NEW.full_name);
  NEW.email := lower(trim(NEW.email));
  NEW.phone := trim(coalesce(NEW.phone, ''));
  NEW.specialty := trim(coalesce(NEW.specialty, ''));
  NEW.bio := trim(coalesce(NEW.bio, ''));
  NEW.experience := trim(coalesce(NEW.experience, ''));
  NEW.skills := trim(coalesce(NEW.skills, ''));
  NEW.availability := trim(coalesce(NEW.availability, ''));
  NEW.writing_samples := trim(coalesce(NEW.writing_samples, ''));
  NEW.portfolio_links := trim(coalesce(NEW.portfolio_links, ''));
  NEW.message_to_editors := trim(coalesce(NEW.message_to_editors, ''));
  NEW.application_meta := coalesce(NEW.application_meta, '{}'::jsonb);

  IF NEW.volunteer_ack IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'يجب الإقرار بطبيعة المشاركة التطوعية قبل إرسال الطلب.';
  END IF;

  IF NEW.application_type = 'poet' AND NEW.applicant_user_id IS NULL
     AND current_setting('request.jwt.claim.role', true) IN ('anon', 'authenticated')
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول لتقديم طلب الانضمام كشاعر.';
  END IF;

  IF current_setting('request.jwt.claim.role', true) IN ('anon', 'authenticated')
     AND NOT public.is_admin() THEN
    NEW.status := 'pending';
    NEW.internal_note := '';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.volunteer_role_status := 'none';
    NEW.linked_author_id := NULL;
    NEW.linked_poet_id := NULL;
  END IF;

  SELECT count(*) INTO recent_same_email
  FROM public.submissions
  WHERE lower(email) = NEW.email
    AND application_type = NEW.application_type
    AND created_at > now() - interval '10 minutes';
  IF recent_same_email > 0 THEN
    RAISE EXCEPTION 'تم استلام طلب مرتبط بهذا البريد مؤخراً. يرجى الانتظار قبل إعادة الإرسال.';
  END IF;

  IF NEW.applicant_user_id IS NOT NULL THEN
    SELECT count(*) INTO recent_same_user
    FROM public.submissions
    WHERE applicant_user_id = NEW.applicant_user_id
      AND created_at > now() - interval '24 hours';
    IF recent_same_user >= 3 THEN
      RAISE EXCEPTION 'تجاوزت الحد المسموح للطلبات اليومية. يرجى المحاولة غداً.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 4) تمييز منشورات المستخدمين العاديين (is_user_submitted) لإظهارها في ملف
--    صاحبها وفي البحث العام فقط دون خلطها بالرئيسية أو الأرشيف الرسمي
-- ============================================================================
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS is_user_submitted boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_articles_public_official
  ON public.articles (status, is_visible, is_user_submitted, published_at DESC);

-- ============================================================================
-- 5) التوثيق التلقائي للملفات الموسوعية القديمة والجديدة (دون ربط بحسابات عادية)
--    - الشعراء: توثيق شاعر موحّد ('poet_classical' / 'poet_iraqi')
--    - الشخصيات: 'figure_verified'
--    - الكتّاب وهيئة التحرير: 'writer_editor' / 'editorial_board'
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auto_verify_new_poet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_badge text := 'poet_classical';
BEGIN
  IF coalesce(NEW.poetic_school, '') ~* '(شعبي|عراقي|أبوذية|دارمي|زهيري|موال|عتابة|نصاوي)'
     OR coalesce(NEW.extra_info->>'poetry_track', '') = 'iraqi' THEN
    v_badge := 'poet_iraqi';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'verification_badges') THEN
    INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
    VALUES ('poet', NEW.id, v_badge, 'توثيق تلقائي لملف شاعر في موسوعة المساحة')
    ON CONFLICT (target_type, target_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_verify_new_poet ON public.poets;
CREATE TRIGGER trg_auto_verify_new_poet
  AFTER INSERT ON public.poets
  FOR EACH ROW EXECUTE FUNCTION public.auto_verify_new_poet();

CREATE OR REPLACE FUNCTION public.auto_verify_new_figure()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'verification_badges') THEN
    INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
    VALUES ('figure', NEW.id, 'figure_verified', 'توثيق تلقائي لملف شخصية في موسوعة المساحة')
    ON CONFLICT (target_type, target_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'figures') THEN
    DROP TRIGGER IF EXISTS trg_auto_verify_new_figure ON public.figures;
    CREATE TRIGGER trg_auto_verify_new_figure
      AFTER INSERT ON public.figures
      FOR EACH ROW EXECUTE FUNCTION public.auto_verify_new_figure();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.auto_verify_new_author()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_badge text := CASE WHEN coalesce(NEW.is_editorial_board, false) THEN 'editorial_board' ELSE 'writer_editor' END;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'verification_badges') THEN
    INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
    VALUES ('author', NEW.id, v_badge, 'توثيق تلقائي لملف كاتب/محرر معتمد في المساحة')
    ON CONFLICT (target_type, target_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'authors') THEN
    DROP TRIGGER IF EXISTS trg_auto_verify_new_author ON public.authors;
    CREATE TRIGGER trg_auto_verify_new_author
      AFTER INSERT ON public.authors
      FOR EACH ROW EXECUTE FUNCTION public.auto_verify_new_author();
  END IF;
END $$;

-- تعبئة تلقائية آمنة للملفات القديمة الموجودة بدون شارة (لا تمس الشارات المعدّلة يدوياً)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'verification_badges') THEN
    INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
    SELECT 'poet', p.id,
      CASE
        WHEN coalesce(p.poetic_school, '') ~* '(شعبي|عراقي|أبوذية|دارمي|زهيري|موال|عتابة|نصاوي)' THEN 'poet_iraqi'
        ELSE 'poet_classical'
      END,
      'توثيق تلقائي للملفات القديمة في موسوعة الشعراء'
    FROM public.poets p
    ON CONFLICT (target_type, target_id) DO NOTHING;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'figures') THEN
      INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
      SELECT 'figure', f.id, 'figure_verified', 'توثيق تلقائي للملفات القديمة في موسوعة الشخصيات'
      FROM public.figures f
      ON CONFLICT (target_type, target_id) DO NOTHING;
    END IF;

    INSERT INTO public.verification_badges (target_type, target_id, badge_type, note)
    SELECT 'author', a.id,
      CASE WHEN coalesce(a.is_editorial_board, false) THEN 'editorial_board' ELSE 'writer_editor' END,
      'توثيق تلقائي للملفات القديمة للكتّاب وهيئة التحرير'
    FROM public.authors a
    ON CONFLICT (target_type, target_id) DO NOTHING;
  END IF;
END $$;

-- ============================================================================
-- 6) تحديث أنواع الإشعارات ومشغّل المتابعة لدعم 'profile' والشاعر المعتمد
-- ============================================================================
DO $$ BEGIN
  ALTER TABLE public.notifications
    DROP CONSTRAINT IF EXISTS notifications_type_check;
  ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN (
      'comment_reply',
      'new_comment',
      'article_reaction',
      'editorial_notice',
      'article_status',
      'new_follower',
      'follow_confirmation',
      'followed_entity_update',
      'account_verified',
      'verification_changed',
      'submission_status',
      'poet_application_approved',
      'poet_application_rejected',
      'profile_update',
      'new_article_published',
      'system'
    )) NOT VALID;
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

CREATE OR REPLACE FUNCTION public.trg_notify_profile_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_name text := '';
  v_target_slug text := '';
  v_owner_id uuid := NULL;
  v_link text := '/';
  v_follower_name text := 'قارئ في المساحة';
  v_target_label text := 'الملف';
BEGIN
  SELECT coalesce(nullif(full_name, ''), 'قارئ في المساحة')
    INTO v_follower_name
  FROM public.profiles
  WHERE id = NEW.user_id;

  IF NEW.target_type = 'poet' THEN
    SELECT full_name, slug, owner_user_id
      INTO v_target_name, v_target_slug, v_owner_id
    FROM public.poets WHERE id = NEW.target_id;
    v_link := CASE WHEN v_target_slug <> '' THEN '/poet/' || v_target_slug ELSE '/poets' END;
    v_target_label := 'الشاعر';
  ELSIF NEW.target_type = 'figure' THEN
    SELECT full_name, slug
      INTO v_target_name, v_target_slug
    FROM public.figures WHERE id = NEW.target_id;
    v_link := CASE WHEN v_target_slug <> '' THEN '/figure/' || v_target_slug ELSE '/figures' END;
    v_target_label := 'الشخصية';
  ELSIF NEW.target_type = 'author' THEN
    SELECT display_name, slug, user_id
      INTO v_target_name, v_target_slug, v_owner_id
    FROM public.authors WHERE id = NEW.target_id;
    v_link := CASE WHEN v_target_slug <> '' THEN '/author/' || v_target_slug ELSE '/authors' END;
    v_target_label := 'الكاتب';
  ELSIF NEW.target_type = 'profile' THEN
    SELECT coalesce(nullif(full_name, ''), 'مستخدم المساحة')
      INTO v_target_name
    FROM public.profiles WHERE id = NEW.target_id;
    v_owner_id := NEW.target_id;
    v_link := '/profile';
    v_target_label := 'الحساب';
  END IF;

  -- تأكيد للمتابِع (بدون تكرار خلال 5 دقائق)
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'safe_create_notification') THEN
    PERFORM public.safe_create_notification(
      NEW.user_id,
      'follow_confirmation',
      'تمت المتابعة بنجاح',
      format('أصبحت تتابع %s: %s.', v_target_label, coalesce(nullif(v_target_name, ''), v_target_label)),
      v_link,
      'follow_confirm:' || NEW.target_type || ':' || NEW.target_id::text,
      NEW.user_id,
      NEW.target_type,
      NEW.target_id,
      '{}'::jsonb
    );

    -- إشعار لصاحب الملف/الحساب عند وجود حساب مرتبط
    IF v_owner_id IS NOT NULL AND v_owner_id <> NEW.user_id THEN
      PERFORM public.safe_create_notification(
        v_owner_id,
        'new_follower',
        'متابع جديد لملفك',
        format('بدأ %s بمتابعة ملفك في مجلة المساحة.', v_follower_name),
        v_link,
        'new_follower:' || NEW.user_id::text || ':' || NEW.target_type || ':' || NEW.target_id::text,
        NEW.user_id,
        NEW.target_type,
        NEW.target_id,
        jsonb_build_object('follower_id', NEW.user_id)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profile_follows') THEN
    DROP TRIGGER IF EXISTS trg_notify_profile_follow ON public.profile_follows;
    CREATE TRIGGER trg_notify_profile_follow
      AFTER INSERT ON public.profile_follows
      FOR EACH ROW EXECUTE FUNCTION public.trg_notify_profile_follow();
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
