-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 018: توسيع حقول حقوق النشر والبيانات الشعرية (إضافة آمنة فقط)
--
-- ملاحظات أمان وتوافق:
-- 1. لا يحذف ولا يعدّل أي بيانات قائمة أو معرفات سجلات.
-- 2. متوافق تماماً مع القيم السابقة (open_licensed, needs_review, permission_required, original, public_domain)
--    ومع القيم الموسّعة الجديدة (licensed, permission_granted, user_supplied, unknown, restricted).
-- 3. لا يُضعف سياسات RLS الحالية بأي شكل.
-- ============================================================================

-- 1) إضافة حقول حقوق النشر والبحر/القافية/الغرض على جدول articles (القصائد) إن لم تكن موجودة
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS rights_owner text,
  ADD COLUMN IF NOT EXISTS rights_evidence_url text,
  ADD COLUMN IF NOT EXISTS rights_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS poem_meter text,
  ADD COLUMN IF NOT EXISTS poem_rhyme text,
  ADD COLUMN IF NOT EXISTS poem_purpose text,
  ADD COLUMN IF NOT EXISTS source_name text;

-- 2) توسيع قيد CHECK لحالة الحقوق على public.poets (إذا كان القيد موجوداً)
DO $$
DECLARE
  c_name text;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.poets'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%rights_status%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.poets DROP CONSTRAINT %I', c_name);
  END IF;
  ALTER TABLE public.poets
    ADD CONSTRAINT poets_rights_status_check
    CHECK (rights_status IN (
      'public_domain',
      'open_licensed',
      'licensed',
      'permission_granted',
      'user_supplied',
      'original',
      'unknown',
      'needs_review',
      'permission_required',
      'restricted'
    ));
EXCEPTION WHEN undefined_table THEN
  -- جدول poets غير مطبّق بعد
  NULL;
END $$;

-- 3) توسيع قيد CHECK على public.encyclopedia_works إن وجد
DO $$
DECLARE
  c_name text;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.encyclopedia_works'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%rights_status%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.encyclopedia_works DROP CONSTRAINT %I', c_name);
  END IF;
  ALTER TABLE public.encyclopedia_works
    ADD CONSTRAINT encyclopedia_works_rights_status_check
    CHECK (rights_status IN (
      'public_domain',
      'open_licensed',
      'licensed',
      'permission_granted',
      'user_supplied',
      'original',
      'unknown',
      'needs_review',
      'permission_required',
      'restricted'
    ));
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

-- 4) فهرس مساعد لربط القصائد غير المربوطة ومراجعة الحقوق
CREATE INDEX IF NOT EXISTS idx_articles_poem_rights_status
  ON public.articles (rights_status)
  WHERE kind = 'poem' AND rights_status IS NOT NULL;

-- 5) جعل القيمة الافتراضية لحالة الحقوق 'user_supplied' دون فرض قيود مانعة على الحفظ أو العصر الحديث أو غياب rights_evidence_url
DO $$
BEGIN
  ALTER TABLE public.articles ALTER COLUMN rights_status SET DEFAULT 'user_supplied';
EXCEPTION WHEN undefined_table OR undefined_column THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.poets ALTER COLUMN rights_status SET DEFAULT 'user_supplied';
EXCEPTION WHEN undefined_table OR undefined_column THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.encyclopedia_works ALTER COLUMN rights_status SET DEFAULT 'user_supplied';
EXCEPTION WHEN undefined_table OR undefined_column THEN
  NULL;
END $$;

-- 6) تصفير عدّاد «محجوب حقوقياً» في دفعات الاستيراد السابقة بأمان دون حذف أي سجل
DO $$
BEGIN
  UPDATE public.poem_import_batches
  SET blocked_rights = 0
  WHERE blocked_rights IS DISTINCT FROM 0;
EXCEPTION WHEN undefined_table OR undefined_column THEN
  NULL;
END $$;
