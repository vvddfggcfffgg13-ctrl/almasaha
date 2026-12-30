import { useEffect, useState } from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Feather,
  FileEdit,
  FileText,
  Globe,
  History,
  Plus,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { fetchStaffPoets } from '../../services/poetsService';
import { fetchOwnerWorks, fetchStaffFigures } from '../../services/encyclopediaService';
import { formatArabicDate, isSupabaseConfiguredValue } from './founderOverviewUtils';
import type { Article, AuditLog } from '../../types/database';
import type { ReactNode } from 'react';
import {
  AdminButton,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

function SectionHeading({ title, icon }: { title: string; icon?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-ink">
      {icon && <span className="text-accent shrink-0">{icon}</span>}
      <h3 className="text-sm font-bold tracking-tight">{title}</h3>
    </div>
  );
}

interface FounderOverviewPanelProps {
  articles: Article[];
  auditLogs: AuditLog[];
  pendingSubmissionsCount: number;
  usersCount: number;
  authorsCount: number;
  editorialBoardCount: number;
  aiEnabled: boolean;
  loading: boolean;
  userNameById: Map<string, string>;
  onNavigate: (tab: string) => void;
  onCreateArticle: () => void;
  onCreatePoem: () => void;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  create_article: 'إنشاء مادة',
  update_article: 'تعديل مادة',
  delete_article: 'حذف مادة',
  change_article_status: 'تغيير حالة مادة',
  save_category: 'تحديث قسم',
  delete_category: 'حذف قسم',
  review_submission: 'مراجعة طلب انضمام',
  update_user_restriction: 'تحديث تقييد مستخدم',
  moderate_comment: 'إدارة تعليق',
  delete_comment: 'حذف تعليق',
  update_site_settings: 'تحديث إعدادات المجلة',
  grant_editor_from_submission: 'منح دور محرر',
};

export function FounderOverviewPanel({
  articles,
  auditLogs,
  pendingSubmissionsCount,
  usersCount,
  authorsCount,
  editorialBoardCount,
  aiEnabled,
  loading,
  userNameById,
  onNavigate,
  onCreateArticle,
  onCreatePoem,
}: FounderOverviewPanelProps) {
  const [poetsCount, setPoetsCount] = useState<number | null>(null);
  const [figuresCount, setFiguresCount] = useState<number | null>(null);
  const [worksCount, setWorksCount] = useState<number | null>(null);
  const [encLoaded, setEncLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      fetchStaffPoets(),
      fetchStaffFigures(),
      fetchOwnerWorks('poet'),
      fetchOwnerWorks('figure'),
    ]).then(([pRes, fRes, pwRes, fwRes]) => {
      if (!active) return;
      if (pRes.status === 'fulfilled' && !pRes.value.migrationRequired) {
        setPoetsCount((pRes.value.poets || []).length);
      }
      if (fRes.status === 'fulfilled' && fRes.value.ok) {
        setFiguresCount((fRes.value.figures || []).length);
      }
      const pw = pwRes.status === 'fulfilled' && pwRes.value.ok ? (pwRes.value.works || []).length : null;
      const fw = fwRes.status === 'fulfilled' && fwRes.value.ok ? (fwRes.value.works || []).length : null;
      if (pw !== null || fw !== null) {
        setWorksCount((pw ?? 0) + (fw ?? 0));
      }
      setEncLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const onlyArticles = articles.filter((a) => a.kind !== 'poem');
  const onlyPoems = articles.filter((a) => a.kind === 'poem');
  const publishedCount = articles.filter((a) => a.status === 'published').length;
  const draftCount = articles.filter((a) => a.status === 'draft').length;
  const inReviewCount = articles.filter((a) => a.status === 'in_review').length;
  const archivedCount = articles.filter((a) => a.status === 'archived').length;
  const needsCompletionCount = articles.filter(
    (a) =>
      a.status !== 'archived' &&
      (!a.title?.trim() ||
        (a.kind === 'poem' ? !(a.body_text || '').trim() : !(a.body_text || '').trim() && !(a.excerpt || '').trim()))
  ).length;

  const recentLogs = auditLogs.slice(0, 8);
  const supabaseReady = isSupabaseConfiguredValue();

  return (
    <div className="space-y-6" dir="rtl">
      {/* Quick Command Strip */}
      <AdminSurface padding="md" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-accent">مركز قيادة المؤسس والمدير الأعلى</p>
          <h2 className="text-xl sm:text-2xl font-bold text-ink">
            نظرة عامة على مجلة المساحة
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            جميع الأرقام التالية محسوبة مباشرة من السجلات المحمّلة دون أي قيم افتراضية أو تجريبية.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <AdminButton variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={onCreateArticle}>
            مقال جديد
          </AdminButton>
          <AdminButton variant="poetry" size="sm" icon={<Feather className="w-3.5 h-3.5" />} onClick={onCreatePoem}>
            قصيدة جديدة
          </AdminButton>
          <AdminButton variant="secondary" size="sm" icon={<Sparkles className="w-3.5 h-3.5" />} onClick={() => onNavigate('editorial-studio')}>
            الاستوديو التحريري
          </AdminButton>
        </div>
      </AdminSurface>

      {/* Primary Real KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <AdminStatCard
          label="إجمالي المقالات"
          value={onlyArticles.length}
          loading={loading}
          icon={<FileText className="w-4 h-4" />}
          onClick={() => onNavigate('articles')}
        />
        <AdminStatCard
          label="إجمالي القصائد"
          value={onlyPoems.length}
          loading={loading}
          icon={<Feather className="w-4 h-4" />}
          onClick={() => onNavigate('poems')}
        />
        <AdminStatCard
          label="موسوعة الشعراء"
          value={poetsCount !== null ? poetsCount : encLoaded ? '—' : '…'}
          loading={!encLoaded && poetsCount === null}
          icon={<Feather className="w-4 h-4" />}
          onClick={() => onNavigate('poets')}
        />
        <AdminStatCard
          label="موسوعة الشخصيات"
          value={figuresCount !== null ? figuresCount : encLoaded ? '—' : '…'}
          loading={!encLoaded && figuresCount === null}
          icon={<UserRound className="w-4 h-4" />}
          onClick={() => onNavigate('figures')}
        />
        <AdminStatCard
          label="الدواوين والأعمال"
          value={worksCount !== null ? worksCount : encLoaded ? '—' : '…'}
          loading={!encLoaded && worksCount === null}
          icon={<BookOpen className="w-4 h-4" />}
          onClick={() => onNavigate('works')}
        />
      </div>

      {/* Editorial Workflow Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <AdminStatCard
          label="المنشور"
          value={publishedCount}
          loading={loading}
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={() => onNavigate('articles')}
        />
        <AdminStatCard
          label="المسودات"
          value={draftCount}
          loading={loading}
          tone="warning"
          icon={<FileEdit className="w-4 h-4" />}
          onClick={() => onNavigate('drafts')}
        />
        <AdminStatCard
          label="بانتظار المراجعة"
          value={inReviewCount}
          loading={loading}
          tone={inReviewCount > 0 ? 'warning' : 'default'}
          icon={<ClipboardCheck className="w-4 h-4" />}
          onClick={() => onNavigate('reviews')}
        />
        <AdminStatCard
          label="يحتاج استكمالاً"
          value={needsCompletionCount}
          loading={loading}
          tone={needsCompletionCount > 0 ? 'danger' : 'default'}
          icon={<Activity className="w-4 h-4" />}
          onClick={() => onNavigate('drafts')}
        />
        <AdminStatCard
          label="في سلة المحذوفات"
          value={archivedCount}
          loading={loading}
          icon={<Archive className="w-4 h-4" />}
          onClick={() => onNavigate('recycle-bin')}
        />
      </div>

      {/* Secondary Row: System Health + Team + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live System Snapshot */}
        <AdminSurface padding="md" className="lg:col-span-5 space-y-4">
          <SectionHeading
            title="حالة الأنظمة والتكاملات"
            icon={<ShieldCheck className="w-4 h-4" />}
          />
          <div className="divide-y admin-glass-divider text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">قاعدة البيانات (Supabase)</span>
              <AdminStatusLabel
                label={supabaseReady ? 'مهيّأة' : 'غير مربوطة'}
                tone={supabaseReady ? 'success' : 'warning'}
              />
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">مساعد الذكاء الاصطناعي</span>
              <AdminStatusLabel
                label={aiEnabled ? 'مفعّل' : 'متوقف / بانتظار الإعداد'}
                tone={aiEnabled ? 'success' : 'neutral'}
              />
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">طلبات الانضمام المعلّقة</span>
              <span className="font-bold text-ink tabular-nums">{pendingSubmissionsCount}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">الكتّاب / هيئة التحرير</span>
              <span className="font-bold text-ink tabular-nums">
                {authorsCount} / {editorialBoardCount}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">المستخدمون المسجّلون</span>
              <span className="font-bold text-ink tabular-nums">{usersCount}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <AdminButton variant="secondary" size="xs" icon={<Globe className="w-3.5 h-3.5" />} onClick={() => onNavigate('knowledge-sources')}>
              مصادر المعرفة وAPI
            </AdminButton>
            <AdminButton variant="secondary" size="xs" icon={<ShieldCheck className="w-3.5 h-3.5" />} onClick={() => onNavigate('reviews')}>
              مركز المراجعة والتدقيق
            </AdminButton>
            <AdminButton variant="secondary" size="xs" icon={<Users className="w-3.5 h-3.5" />} onClick={() => onNavigate('users')}>
              المستخدمون والصلاحيات
            </AdminButton>
          </div>
        </AdminSurface>

        {/* Recent Real Activity Logs */}
        <AdminSurface padding="md" className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <SectionHeading
              title="أحدث العمليات المسجّلة"
              icon={<History className="w-4 h-4" />}
            />
            <button
              type="button"
              onClick={() => onNavigate('audit-logs')}
              className="text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              السجل الكامل
            </button>
          </div>

          {recentLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              لا توجد عمليات مسجّلة في سجل التدقيق المحمّل حالياً.
            </div>
          ) : (
            <div className="divide-y admin-glass-divider">
              {recentLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-ink truncate">
                      {AUDIT_ACTION_LABELS[log.action] || log.action}
                      {log.details && typeof log.details === 'object' && 'title' in log.details && log.details.title
                        ? ` · ${String(log.details.title)}`
                        : ''}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {userNameById.get(log.actor_id || '') || 'إدارة المجلة'} · {log.entity_type}
                    </p>
                  </div>
                  <span className="text-[11px] text-ink-muted shrink-0 tabular-nums">
                    {formatArabicDate(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AdminSurface>
      </div>
    </div>
  );
}
