-- اقتراح اختياري لتحسين أداء استعلام سجل التدقيق ومنع انتهاء المهلة (57014)
-- لا يُطبَّق تلقائياً — يُنفّذ يدوياً من طرف مدير قاعدة البيانات عبر Supabase SQL Editor عند الحاجة.
-- ملاحظة: لا يُغيّر هذا الملف أي سياسات RLS أو بيانات حالية.

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at_desc
  ON public.audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type_created_at_desc
  ON public.audit_logs (entity_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_articles_create_created_at_desc
  ON public.audit_logs (created_at DESC)
  WHERE entity_type = 'articles' AND action = 'create_article';

-- فهرس جزئي يستثني لقطات النظام الداخلية الثقيلة لتسريع لوحة الإدارة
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
