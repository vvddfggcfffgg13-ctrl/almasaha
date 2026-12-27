import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { auditActionLabel, formatArabicDate } from '../../lib/utils';
import { EmptyState } from '../ui/EmptyState';
import type { AuditLog, Profile } from '../../types/database';

interface AuditLogsTabProps {
  logs: AuditLog[];
  users: Profile[];
}

export function AuditLogsTab({ logs, users }: AuditLogsTabProps) {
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

  if (logs.length === 0) {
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
            مخصص للمؤسس ورئيس التحرير فقط لتتبع الإجراءات الحساسة داخل المجلة.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="تصفية حسب الإجراء أو المستخدم..."
            className="w-full min-h-[40px] pr-9 pl-3 rounded-full bg-surface hairline text-xs text-ink outline-none focus:border-accent"
          />
        </div>
      </div>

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
    </div>
  );
}
