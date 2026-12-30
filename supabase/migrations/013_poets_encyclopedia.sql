-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 013: موسوعة الشعراء المستقلة + تحسين فهارس سجل التدقيق
--
-- ملاحظات أمان وعدم إضرار بالبنية الحالية:
-- 1. إضافة آمنة (Additive only) دون حذف أو تعديل أي بيانات أو محتوى منشور.
-- 2. لا يمس هذا الملف جدول `authors` ولا `categories` ولا قسم الشخصيات
--    (`iraqi-arab-figures`) بأي شكل من الأشكال.
-- 3. يستخدم دوال الصلاحيات الموجودة فعلاً في Migration 003:
--    `public.is_staff()` و `public.is_admin()` ولا يُضعف RLS أبداً.
-- ============================================================================

-- 1) فهارس تسريع سجل التدقيق لمنع انتهاء المهلة (57014) — مطابقة للاقتراح 025
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at_desc
  ON public.audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type_created_at_desc
  ON public.audit_logs (entity_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_articles_create_created_at_desc
  ON public.audit_logs (created_at DESC)
  WHERE entity_type = 'articles' AND action = 'create_article';

CREATE INDEX IF NOT EXISTS idx_audit_logs_admin_visible_created_at_desc
  ON public.audit_logs (created_at DESC)
  WHERE entity_type NOT IN (
    'ai_vault_snapshot',
    'ai_editor_job',
    'news_draft_queue',
    'news_ai_vault_snapshot',
    'news_archive_restore_state',
    'news_schedulers_state'
  );

-- 2) جدول موسوعة الشعراء المستقلة (منفصل تماماً عن الكتّاب والشخصيات)
CREATE TABLE IF NOT EXISTS public.poets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  full_name text NOT NULL,
  english_name text NOT NULL DEFAULT '',
  normalized_name text NOT NULL,
  short_bio text NOT NULL DEFAULT '',
  literary_biography text NOT NULL DEFAULT '',
  era text NOT NULL DEFAULT 'غير محدد',
  country text NOT NULL DEFAULT 'غير محدد',
  birth_info text NOT NULL DEFAULT '',
  death_info text NOT NULL DEFAULT '',
  poetic_school text NOT NULL DEFAULT '',
  notable_works jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  avatar_url text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_review', 'published', 'archived')),
  -- بيانات المصدر والحقوق داخلية فقط (لا تُحقن في الواجهة العامة دون مراجعة)
  source_name text,
  source_url text,
  source_ref text,
  rights_status text NOT NULL DEFAULT 'needs_review'
    CHECK (rights_status IN ('public_domain', 'open_licensed', 'needs_review', 'permission_required', 'original')),
  rights_note text,
  verified boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_poets_status_era ON public.poets (status, era);
CREATE INDEX IF NOT EXISTS idx_poets_status_country ON public.poets (status, country);
CREATE INDEX IF NOT EXISTS idx_poets_normalized_name ON public.poets (normalized_name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_poets_source_ref_unique
  ON public.poets (source_name, source_ref)
  WHERE source_name IS NOT NULL AND source_ref IS NOT NULL;

-- 3) جدول دفعات الاستيراد الجماعي القابلة للاستئناف
CREATE TABLE IF NOT EXISTS public.poet_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'manual',
  total integer NOT NULL DEFAULT 0,
  processed integer NOT NULL DEFAULT 0,
  succeeded integer NOT NULL DEFAULT 0,
  skipped_duplicates integer NOT NULL DEFAULT 0,
  needs_review integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  cursor integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'paused', 'completed', 'failed')),
  items_queue jsonb NOT NULL DEFAULT '[]'::jsonb,
  items_log jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2b) ترقية آمنة عند إعادة التشغيل على جدول موجود مسبقاً
ALTER TABLE public.poets
  ADD COLUMN IF NOT EXISTS english_name text NOT NULL DEFAULT '';

-- 3b) جدول دفعات استيراد القصائد القابلة للاستئناف (القصائد نفسها تُحفظ كمسودات داخل public.articles)
CREATE TABLE IF NOT EXISTS public.poem_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'manual_paste',
  batch_size integer NOT NULL DEFAULT 5,
  total integer NOT NULL DEFAULT 0,
  processed integer NOT NULL DEFAULT 0,
  succeeded integer NOT NULL DEFAULT 0,
  skipped_duplicates integer NOT NULL DEFAULT 0,
  attribution_warnings integer NOT NULL DEFAULT 0,
  blocked_rights integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  cursor integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'paused', 'completed', 'failed')),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  items_queue jsonb NOT NULL DEFAULT '[]'::jsonb,
  items_log jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4) أعمدة اختيارية على جدول articles الحالي لربط القصائد بموسوعة الشعراء
--    (بدون إنشاء نظام قصائد موازٍ وبدون المساس بقسم الشخصيات أو الكتّاب)
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS poet_id uuid REFERENCES public.poets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_ref text,
  ADD COLUMN IF NOT EXISTS rights_status text,
  ADD COLUMN IF NOT EXISTS rights_note text,
  ADD COLUMN IF NOT EXISTS internal_source_url text;

CREATE INDEX IF NOT EXISTS idx_articles_poet_id_published
  ON public.articles (poet_id, published_at DESC)
  WHERE poet_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_articles_poet_source_ref_unique
  ON public.articles (poet_id, source_ref)
  WHERE poet_id IS NOT NULL AND source_ref IS NOT NULL;

-- 5) تحديث updated_at تلقائياً
CREATE OR REPLACE FUNCTION public.touch_updated_at_generic()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_poets_touch_updated_at ON public.poets;
CREATE TRIGGER trg_poets_touch_updated_at
  BEFORE UPDATE ON public.poets
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_generic();

DROP TRIGGER IF EXISTS trg_poet_batches_touch_updated_at ON public.poet_import_batches;
CREATE TRIGGER trg_poet_batches_touch_updated_at
  BEFORE UPDATE ON public.poet_import_batches
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_generic();

DROP TRIGGER IF EXISTS trg_poem_batches_touch_updated_at ON public.poem_import_batches;
CREATE TRIGGER trg_poem_batches_touch_updated_at
  BEFORE UPDATE ON public.poem_import_batches
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_generic();

-- 6) تفعيل RLS الصارم
ALTER TABLE public.poets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poet_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poem_import_batches ENABLE ROW LEVEL SECURITY;

-- القراءة العامة: الشعراء المنشورون فقط
DROP POLICY IF EXISTS "Public read published poets" ON public.poets;
CREATE POLICY "Public read published poets"
  ON public.poets FOR SELECT
  USING (status = 'published');

-- طاقم التحرير والمحررون والمدراء والمؤسس يقرأون ويديرون المسودات والمراجعة
DROP POLICY IF EXISTS "Staff manage poets" ON public.poets;
CREATE POLICY "Staff manage poets"
  ON public.poets FOR ALL
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- دفعات الاستيراد للطاقم فقط
DROP POLICY IF EXISTS "Staff manage poet import batches" ON public.poet_import_batches;
CREATE POLICY "Staff manage poet import batches"
  ON public.poet_import_batches FOR ALL
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Staff manage poem import batches" ON public.poem_import_batches;
CREATE POLICY "Staff manage poem import batches"
  ON public.poem_import_batches FOR ALL
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- 7) منح الصلاحيات المناسبة (باحترام RLS)
GRANT SELECT ON public.poets TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.poets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.poet_import_batches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.poem_import_batches TO authenticated;
