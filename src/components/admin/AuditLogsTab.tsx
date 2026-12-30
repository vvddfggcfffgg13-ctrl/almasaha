import { useMemo, useState } from 'react';
import { AlertTriangle, Clock, History, Loader2, RefreshCw, Search, ShieldAlert, WifiOff } from 'lucide-react';
import { auditActionLabel, formatArabicDate } from '../../lib/utils';
import { EmptyState } from '../ui/EmptyState';
import type { AuditLog, Profile } from '../../types/database';

interface AuditLogsTabProps {
  logs: AuditLog[];
  users: Profile[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

function classifyAuditError(errorMessage: string): {
  kind: 'timeout' | 'permission' | 'connection' | 'unknown';
  title: string;
  hint: string;
} {
  const lower = errorMessage.toLowerCase();
  if (lower.includes('57014') || lower.includes('statement timeout') || lower.includes('مهلة')) {
    return {
      kind: 'timeout',
      title: 'انتهت مهلة استعلام سجل التدقيق [57014]',
      hint: 'تجاوز الاستعلام الحد الزمني المسموح في قاعدة البيانات. تم استثناء لقطات النظام الثقيلة، ويمكنك إعادة المحاولة أو إضافة فهارس الأداء الاختيارية.',
    };
  }
  if (
    lower.includes('permission') ||
    lower.includes('rls') ||
    lower.includes('42501') ||
    lower.includes('صلاحية') ||
    lower.includes('غير مصرح')
  ) {
    return {
      kind: 'permission',
      title: 'تعذّر عرض سجل التدقيق لعدم توفر الصلاحية',
      hint: 'سجل التدقيق متاح للمؤسس ورئيس التحرير فقط وفق سياسات الحماية (RLS).',
    };
  }
  if (
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('connection') ||
    lower.includes('اتصال')
  ) {
    return {
      kind: 'connection',
      title: 'تعذّر الاتصال بقاعدة البيانات',
      hint: 'تحقق من اتصال الشبكة أو حالة خدمة Supabase ثم أعد المحاولة.',
    };
  }
  return {
    kind: 'unknown',
    title: 'تعذّر تحميل سجل التدقيق',
    hint: 'حدث خطأ أثناء جلب السجل من قاعدة البيانات. لا يعني ذلك عدم وجود عمليات مسجّلة.',
  };
}

export function AuditLogsTab({
  logs,
  users,
  loading = false,
  error = null,
  onRetry,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: AuditLogsTabProps) {
  const [query, setQuery] = useState('');

  const userNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      map.set(u.id, u.full_name || u.username || u.id.slice(0, 8));
    }
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) => {
      const actor = l.actor_id ? userNameMap.get(l.actor_id) ?? l.actor_id : 'النظام';
      return (
        auditActionLabel(l.action).toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.entity_type.toLowerCase().includes(q) ||
        actor.toLowerCase().includes(q)
      );
    });
  }, [logs, query, userNameMap]);

  if (loading && logs.length === 0) {
    return (
      <div className="ios-card p-10 flex flex-col items-center justify-center gap-2 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-accent" />
        <p className="text-sm font-semibold text-ink">جاري تحميل سجل التدقيق...</p>
      </div>
    );
  }

  if (error && logs.length === 0) {
    const classified = classifyAuditError(error);
    const ErrorIcon =
      classified.kind === 'timeout'
        ? Clock
        : classified.kind === 'permission'
        ? ShieldAlert
        : classified.kind === 'connection'
        ? WifiOff
        : AlertTriangle;
    return (
      <div className="ios-card p-8 border border-rose-300/70 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 text-center space-y-3">
        <ErrorIcon className="w-7 h-7 text-rose-600 dark:text-rose-400 mx-auto" />
        <div className="space-y-1 max-w-lg mx-auto">
          <h3 className="text-base font-bold text-ink">{classified.title}</h3>
          <p className="text-xs text-ink-secondary leading-relaxed">{classified.hint}</p>
          <p className="text-[11px] text-rose-700 dark:text-rose-300 font-mono break-words pt-1">
            {error}
          </p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold border border-[var(--border-hairline)] bg-surface text-ink hover:border-accent cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        )}
      </div>
    );
  }

  if (!loading && !error && logs.length === 0) {
    return (
      <EmptyState
        icon={<History className="w-7 h-7" />}
        title="لا توجد عمليات مسجّلة في سجل التدقيق بعد"
        description="تُسجّل هنا العمليات الإدارية الحساسة وتغييرات الأدوار وطلبات الانضمام والمقالات تلقائياً."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">سجل التدقيق ({logs.length})</h2>
          <p className="text-xs text-ink-muted">
            مخصص للمؤسس ورئيس التحرير فقط لتتبع الإجراءات الحساسة داخل المجلة (مع استثناء لقطات النظام الداخلية الثقيلة).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="تصفية حسب الإجراء أو المستخدم..."
              className="w-full min-h-[40px] pr-9 pl-3 rounded-full bg-surface hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={loading}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full bg-surface hairline text-xs font-semibold text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          )}
        </div>
      </div>

      {error && logs.length > 0 && (
        <div className="p-3 border border-rose-300 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
          <span>تعذّر تحديث السجل (تُعرض آخر نتائج محمّلة): {error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="underline font-bold cursor-pointer"
            >
              إعادة المحاولة
            </button>
          )}
        </div>
      )}

      <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-muted">لا توجد نتائج مطابقة.</p>
        ) : (
          filtered.map((log) => {
            const actor = log.actor_id ? userNameMap.get(log.actor_id) ?? 'مشرف' : 'النظام';
            const detailsText =
              log.details && Object.keys(log.details).length > 0
                ? Object.entries(log.details)
                    .filter(([, v]) => v !== null && v !== undefined && v !== '')
                    .slice(0, 5)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(' · ')
                : '';
            return (
              <div key={log.id} className="p-4 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">{auditActionLabel(log.action)}</p>
                  <span className="text-[11px] text-ink-muted">
                    {formatArabicDate(log.created_at)}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary">
                  بواسطة: <span className="font-medium text-ink">{actor}</span> · الكيان:{' '}
                  <span className="font-mono text-[11px]">{log.entity_type}</span>
                  {log.entity_id ? ` (${log.entity_id.slice(0, 8)}...)` : ''}
                </p>
                {detailsText && (
                  <p className="text-[11px] text-ink-muted truncate" title={detailsText}>
                    {detailsText}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {hasMore && onLoadMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold border border-[var(--border-hairline)] bg-surface text-ink hover:border-accent cursor-pointer disabled:opacity-50"
          >
            {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>تحميل المزيد من السجلات</span>
          </button>
        </div>
      )}
    </div>
  );
}
