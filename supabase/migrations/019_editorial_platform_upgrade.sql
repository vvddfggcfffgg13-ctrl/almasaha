-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 019: التطوير الاحترافي لمنصة التحرير والموسوعات والتوثيق
--
-- ملاحظات أمان وتوافق:
-- 1. إضافي بالكامل وغير هدّام (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- 2. لا يحذف أي بيانات ولا يعدّل سجلات قائمة عشوائياً.
-- 3. RLS مفعّل على كل جدول جديد مع أقل صلاحية ممكنة.
-- 4. لا يسمح بانتحال شارات التوثيق أو الموافقة الذاتية على التصحيحات.
-- ============================================================================

-- 1) الاقتباسات والأبيات المختارة (مستقلة عن القصائد الكاملة)
CREATE TABLE IF NOT EXISTS public.quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_type text NOT NULL DEFAULT 'literary_quote' CHECK (
    quote_type IN (
      'single_verse',
      'short_verses',
      'poem_excerpt',
      'literary_quote',
      'figure_saying',
      'selected_text'
    )
  ),
  body text NOT NULL,
  owner_type text NOT NULL DEFAULT 'poet' CHECK (owner_type IN ('poet', 'figure', 'author')),
  poet_id uuid REFERENCES public.poets(id) ON DELETE SET NULL,
  figure_id uuid REFERENCES public.figures(id) ON DELETE SET NULL,
  author_id uuid REFERENCES public.authors(id) ON DELETE SET NULL,
  owner_name_cache text,
  source_title text,
  source_url text,
  context_note text,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'in_review', 'published', 'archived')),
  is_featured boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quotes_status_published
  ON public.quotes (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_poet_id
  ON public.quotes (poet_id) WHERE poet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_quotes_figure_id
  ON public.quotes (figure_id) WHERE figure_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_quotes_author_id
  ON public.quotes (author_id) WHERE author_id IS NOT NULL;

ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published quotes" ON public.quotes;
CREATE POLICY "Public can read published quotes"
  ON public.quotes FOR SELECT
  USING (status = 'published' OR public.is_staff() OR created_by = auth.uid());

DROP POLICY IF EXISTS "Staff manage quotes" ON public.quotes;
CREATE POLICY "Staff manage quotes"
  ON public.quotes FOR INSERT
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff update quotes" ON public.quotes;
CREATE POLICY "Staff update quotes"
  ON public.quotes FOR UPDATE
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Admins delete quotes" ON public.quotes;
CREATE POLICY "Admins delete quotes"
  ON public.quotes FOR DELETE
  USING (public.is_admin());

-- 2) نظام متابعة الشعراء والشخصيات والكتّاب (مستقل عن متابعة التصنيفات)
CREATE TABLE IF NOT EXISTS public.profile_follows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('poet', 'figure', 'author')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_profile_follows_target
  ON public.profile_follows (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_profile_follows_user
  ON public.profile_follows (user_id, created_at DESC);

ALTER TABLE public.profile_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own profile follows" ON public.profile_follows;
CREATE POLICY "Users read own profile follows"
  ON public.profile_follows FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users manage own profile follows" ON public.profile_follows;
CREATE POLICY "Users manage own profile follows"
  ON public.profile_follows FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own profile follows" ON public.profile_follows;
CREATE POLICY "Users delete own profile follows"
  ON public.profile_follows FOR DELETE
  USING (auth.uid() = user_id);

-- دالة آمنة لإرجاع عدد المتابعين فقط دون كشف معرفات المستخدمين
CREATE OR REPLACE FUNCTION public.get_profile_follower_counts(
  p_target_type text,
  p_target_ids uuid[]
)
RETURNS TABLE (target_id uuid, follower_count bigint)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pf.target_id, count(*)::bigint AS follower_count
  FROM public.profile_follows pf
  WHERE pf.target_type = p_target_type
    AND pf.target_id = ANY (p_target_ids)
  GROUP BY pf.target_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_profile_follower_counts(text, uuid[]) TO anon, authenticated;

-- 3) نظام شارات التوثيق المسننة وسجل تغييراتها (منح يدوي للمدير/المؤسس فقط)
CREATE TABLE IF NOT EXISTS public.verification_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('poet', 'figure', 'author', 'profile')),
  target_id uuid NOT NULL,
  badge_type text NOT NULL CHECK (
    badge_type IN (
      'none',
      'poet_classical',
      'poet_iraqi',
      'writer_editor',
      'figure_verified',
      'founder_dev'
    )
  ),
  note text,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id)
);

CREATE TABLE IF NOT EXISTS public.verification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('poet', 'figure', 'author', 'profile')),
  target_id uuid NOT NULL,
  previous_badge text,
  new_badge text NOT NULL,
  reason text,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verification_badges_target
  ON public.verification_badges (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_verification_logs_target
  ON public.verification_logs (target_type, target_id, created_at DESC);

ALTER TABLE public.verification_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read verification badges" ON public.verification_badges;
CREATE POLICY "Public can read verification badges"
  ON public.verification_badges FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins manage verification badges" ON public.verification_badges;
CREATE POLICY "Admins manage verification badges"
  ON public.verification_badges FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins read verification logs" ON public.verification_logs;
CREATE POLICY "Admins read verification logs"
  ON public.verification_logs FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins insert verification logs" ON public.verification_logs;
CREATE POLICY "Admins insert verification logs"
  ON public.verification_logs FOR INSERT
  WITH CHECK (public.is_admin());

-- 4) نظام اقتراح التعديلات والتصحيحات من القرّاء (يدخل في قائمة المراجعة ولا يعدّل المنشور تلقائياً)
CREATE TABLE IF NOT EXISTS public.correction_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('article', 'poem', 'poet', 'figure', 'author', 'quote')),
  target_id uuid NOT NULL,
  target_title text,
  target_slug text,
  field_name text NOT NULL,
  current_text text,
  suggested_text text NOT NULL,
  reason text,
  source_url text,
  submitter_name text,
  submitter_email text,
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  reviewer_note text,
  applied_at timestamptz,
  email_sent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corrections_status_created
  ON public.correction_suggestions (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_corrections_target
  ON public.correction_suggestions (target_type, target_id);

ALTER TABLE public.correction_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can submit pending correction" ON public.correction_suggestions;
CREATE POLICY "Anyone can submit pending correction"
  ON public.correction_suggestions FOR INSERT
  WITH CHECK (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND applied_at IS NULL);

DROP POLICY IF EXISTS "Staff read corrections" ON public.correction_suggestions;
CREATE POLICY "Staff read corrections"
  ON public.correction_suggestions FOR SELECT
  USING (public.is_staff() OR (submitted_by IS NOT NULL AND submitted_by = auth.uid()));

DROP POLICY IF EXISTS "Staff review corrections" ON public.correction_suggestions;
CREATE POLICY "Staff review corrections"
  ON public.correction_suggestions FOR UPDATE
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Admins delete corrections" ON public.correction_suggestions;
CREATE POLICY "Admins delete corrections"
  ON public.correction_suggestions FOR DELETE
  USING (public.is_admin());

-- 5) منشورات الوسائط والمرئيات والصور المنتقاة (قابلة للترتيب والربط بالمحتوى)
CREATE TABLE IF NOT EXISTS public.media_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  caption text,
  media_type text NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  media_url text NOT NULL,
  thumbnail_url text,
  alt_text text,
  source_credit text,
  display_order integer NOT NULL DEFAULT 0,
  article_id uuid REFERENCES public.articles(id) ON DELETE SET NULL,
  poet_id uuid REFERENCES public.poets(id) ON DELETE SET NULL,
  figure_id uuid REFERENCES public.figures(id) ON DELETE SET NULL,
  author_id uuid REFERENCES public.authors(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
  is_featured boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_posts_order
  ON public.media_posts (status, display_order ASC, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_posts_article
  ON public.media_posts (article_id) WHERE article_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_media_posts_poet
  ON public.media_posts (poet_id) WHERE poet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_media_posts_figure
  ON public.media_posts (figure_id) WHERE figure_id IS NOT NULL;

ALTER TABLE public.media_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published media posts" ON public.media_posts;
CREATE POLICY "Public read published media posts"
  ON public.media_posts FOR SELECT
  USING (status = 'published' OR public.is_staff());

DROP POLICY IF EXISTS "Staff manage media posts" ON public.media_posts;
CREATE POLICY "Staff manage media posts"
  ON public.media_posts FOR INSERT
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff update media posts" ON public.media_posts;
CREATE POLICY "Staff update media posts"
  ON public.media_posts FOR UPDATE
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Admins delete media posts" ON public.media_posts;
CREATE POLICY "Admins delete media posts"
  ON public.media_posts FOR DELETE
  USING (public.is_admin());

-- 6) جدول علاقات مرن (اختياري) لربط المقالات والدراسات بأكثر من شاعر/شخصية/كاتب دون نسخ السجلات
CREATE TABLE IF NOT EXISTS public.content_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('article', 'poem', 'work', 'quote', 'media_post')),
  source_id uuid NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('poet', 'figure', 'author', 'article')),
  target_id uuid NOT NULL,
  relation_label text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_content_links_source
  ON public.content_links (source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_content_links_target
  ON public.content_links (target_type, target_id);

ALTER TABLE public.content_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read content links" ON public.content_links;
CREATE POLICY "Public read content links"
  ON public.content_links FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Staff manage content links" ON public.content_links;
CREATE POLICY "Staff manage content links"
  ON public.content_links FOR ALL
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- 7) إضافة حقول مساعدة غير هدّامة على جدول articles (نمط الشعر الفصيح اختياري دون تغيير السجلات القديمة)
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS classical_style text;

-- 8) منح صلاحيات SELECT للزوار وفق RLS (مع احترام السياسات أعلاه)
GRANT SELECT ON public.quotes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.quotes TO authenticated;

GRANT SELECT, INSERT, DELETE ON public.profile_follows TO authenticated;

GRANT SELECT ON public.verification_badges TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.verification_badges TO authenticated;

GRANT SELECT, INSERT ON public.verification_logs TO authenticated;

GRANT INSERT ON public.correction_suggestions TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.correction_suggestions TO authenticated;

GRANT SELECT ON public.media_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.media_posts TO authenticated;

GRANT SELECT ON public.content_links TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.content_links TO authenticated;
