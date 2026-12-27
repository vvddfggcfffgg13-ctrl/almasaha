import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Mail,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { triggerSubmissionEmail } from '../../services/adminService';
import { useToast } from '../../contexts/ToastContext';
import {
  formatArabicDate,
  submissionEmailStatusLabel,
  submissionStatusLabel,
} from '../../lib/utils';
import { EmptyState } from '../ui/EmptyState';
import type {
  AppRole,
  Submission,
  SubmissionEmailLog,
  SubmissionEmailStatus,
} from '../../types/database';

interface EmailLogsTabProps {
  logs: SubmissionEmailLog[];
  submissions: Submission[];
  migrationMissing?: boolean;
  sendEmailOnArchive: boolean;
  currentRole: AppRole;
  onRefresh: () => Promise<void>;
  onToggleArchiveEmail: (enabled: boolean) => Promise<void>;
  onOpenSubmission: (submissionId: string) => void;
  onConfirm: (config: {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  }) => void;
}

const EMAIL_STATUS_BADGE: Record<SubmissionEmailStatus, string> = {
  sent: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  failed: 'bg-red-500/12 text-red-700 dark:text-red-300',
  pending: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
};

export function EmailLogsTab({
  logs,
  submissions,
  migrationMissing,
  sendEmailOnArchive,
  currentRole,
  onRefresh,
  onToggleArchiveEmail,
  onOpenSubmission,
  onConfirm,
}: EmailLogsTabProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubmissionEmailStatus>('all');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [togglingArchive, setTogglingArchive] = useState(false);

  const canSendEmail = currentRole === 'founder' || currentRole === 'editor_in_chief';

  const submissionMap = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const s of submissions) map.set(s.id, s);
    return map;
  }, [submissions]);

  const counts = useMemo(() => {
    let sent = 0;
    let failed = 0;
    let pending = 0;
    for (const row of logs) {
      if (row.status === 'sent') sent += 1;
      else if (row.status === 'failed') failed += 1;
      else pending += 1;
    }
    return { all: logs.length, sent, failed, pending };
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!q) return true;
      const sub = submissionMap.get(row.submission_id);
      return (
        row.recipient_email.toLowerCase().includes(q) ||
        row.subject.toLowerCase().includes(q) ||
        (sub?.full_name ?? '').toLowerCase().includes(q) ||
        submissionStatusLabel(row.new_status).toLowerCase().includes(q) ||
        (row.error_message ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, statusFilter, search, submissionMap]);

  const handleRetry = (row: SubmissionEmailLog) => {
    if (!canSendEmail || row.status !== 'failed') return;
    const sub = submissionMap.get(row.submission_id);
    const applicantName = sub?.full_name || row.recipient_email;

    onConfirm({
      title: 'إعادة إرسال الرسالة الفاشلة؟',
      description: `سيتم تحديث نفس سجل الإرسال وإعادة محاولة إرسال رسالة «${submissionStatusLabel(
        row.new_status
      )}» إلى ${applicantName} (${row.recipient_email}). لن يتم إنشاء سجل مكرر.`,
      confirmLabel: 'إعادة الإرسال',
      onConfirm: async () => {
        setRetryingId(row.id);
        try {
          const result = await triggerSubmissionEmail({
            submissionId: row.submission_id,
            newStatus: row.new_status,
            previousStatus: (row.previous_status as Submission['status']) ?? undefined,
            applicantMessage: row.editor_note ?? undefined,
            isRetry: true,
          });
          if (result.ok) {
            toast('تمت إعادة إرسال الرسالة بنجاح وتحديث السجل.', 'success');
          } else {
            toast(result.error || 'تعذّرت إعادة إرسال الرسالة.', 'error');
          }
          await onRefresh();
        } finally {
          setRetryingId(null);
        }
      },
    });
  };

  const handleToggleArchive = async () => {
    if (!canSendEmail || togglingArchive) return;
    setTogglingArchive(true);
    try {
      await onToggleArchiveEmail(!sendEmailOnArchive);
    } finally {
      setTogglingArchive(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Archive setting */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-bold text-ink flex items-center gap-2">
            <Mail className="w-5 h-5 text-accent" />
            <span>سجل المراسلات البريدية</span>
          </h2>
          <p className="text-[13px] text-ink-muted mt-1">
            متابعة الرسائل التلقائية الصادرة عن قرارات طلبات الانضمام عبر Supabase Edge Function وResend.
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleArchive}
          disabled={!canSendEmail || togglingArchive || migrationMissing}
          className={`inline-flex items-center gap-2.5 h-10 px-4 rounded-xl border text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            sendEmailOnArchive
              ? 'bg-accent-soft border-accent/30 text-accent'
              : 'bg-surface-card border-divider text-ink-secondary hover:text-ink'
          }`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              sendEmailOnArchive ? 'bg-accent' : 'bg-ink-muted/40'
            }`}
          />
          <span>
            بريد الأرشفة: {sendEmailOnArchive ? 'مفعّل' : 'متوقف (افتراضي)'}
          </span>
        </button>
      </div>

      {migrationMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
          <div className="text-[13px] leading-relaxed text-amber-900 dark:text-amber-200">
            جدول <code className="font-mono text-[12px]">submission_email_logs</code> غير متاح حالياً في قاعدة البيانات أو لم تُفعّل الهجرة الخاصة به.
          </div>
        </div>
      )}

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { key: 'all' as const, label: 'إجمالي السجلات', value: counts.all, icon: Mail, tone: 'text-ink' },
          { key: 'sent' as const, label: 'تم الإرسال', value: counts.sent, icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400' },
          { key: 'failed' as const, label: 'فشل الإرسال', value: counts.failed, icon: XCircle, tone: 'text-red-600 dark:text-red-400' },
          { key: 'pending' as const, label: 'قيد المعالجة', value: counts.pending, icon: Clock, tone: 'text-amber-600 dark:text-amber-400' },
        ].map((card) => {
          const Icon = card.icon;
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(card.key)}
              className={`text-right rounded-2xl p-4 border transition-all cursor-pointer ${
                active
                  ? 'bg-surface-card border-accent/40 shadow-[0_6px_18px_rgba(0,122,255,0.08)]'
                  : 'bg-surface-card border-divider hover:border-divider-strong'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] text-ink-muted">{card.label}</span>
                <Icon className={`w-4 h-4 ${card.tone}`} />
              </div>
              <div className={`text-[24px] font-bold tabular-nums ${card.tone}`}>
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Search & refresh */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو البريد أو نوع الرسالة أو سبب الفشل..."
            className="w-full h-10 pr-10 pl-4 rounded-xl bg-surface-card border border-divider text-[13px] text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
          />
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-surface-card border border-divider text-[13px] font-medium text-ink hover:border-accent/40 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>تحديث السجل</span>
        </button>
      </div>

      {/* Empty state */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Send className="w-7 h-7" />}
          title={logs.length === 0 ? 'لا توجد رسائل مسجّلة بعد' : 'لا توجد نتائج مطابقة'}
          description={
            logs.length === 0
              ? 'ستظهر هنا كل رسالة بريدية تلقائية عند اتخاذ إجراء على أحد طلبات الانضمام.'
              : 'جرّب تغيير حالة التصفية أو كلمات البحث.'
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden lg:block rounded-2xl bg-surface-card border border-divider overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-[13px]">
                <thead className="bg-surface-subtle/70 text-ink-muted border-b border-divider">
                  <tr>
                    <th className="py-3 px-4 font-semibold">المتقدّم</th>
                    <th className="py-3 px-4 font-semibold">البريد الإلكتروني</th>
                    <th className="py-3 px-4 font-semibold">نوع الرسالة</th>
                    <th className="py-3 px-4 font-semibold">الحالة</th>
                    <th className="py-3 px-4 font-semibold">المحاولات</th>
                    <th className="py-3 px-4 font-semibold">التاريخ</th>
                    <th className="py-3 px-4 font-semibold">تفاصيل / إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {filtered.map((row) => {
                    const sub = submissionMap.get(row.submission_id);
                    const isRetrying = retryingId === row.id;
                    return (
                      <tr key={row.id} className="hover:bg-surface-subtle/40 transition-colors align-top">
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenSubmission(row.submission_id)}
                            className="font-semibold text-ink hover:text-accent text-right cursor-pointer"
                          >
                            {sub?.full_name || 'طلب مرتبط'}
                          </button>
                          <div className="text-[11px] text-ink-muted mt-0.5 truncate max-w-[200px]">
                            {row.subject}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary" dir="ltr">
                          {row.recipient_email}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-ink-secondary">
                          {submissionStatusLabel(row.new_status)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold ${EMAIL_STATUS_BADGE[row.status]}`}
                          >
                            {submissionEmailStatusLabel(row.status)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-ink-secondary">
                          {row.attempt_count}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[12px] text-ink-muted">
                          {formatArabicDate(row.sent_at || row.updated_at || row.created_at)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col items-start gap-2">
                            {row.status === 'failed' && row.error_message && (
                              <p className="text-[11px] text-red-700 dark:text-red-300 leading-relaxed max-w-[240px]">
                                {row.error_message}
                              </p>
                            )}
                            {row.status === 'failed' && canSendEmail ? (
                              <button
                                type="button"
                                disabled={isRetrying}
                                onClick={() => handleRetry(row)}
                                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-red-600 text-white text-[12px] font-medium hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                                <span>{isRetrying ? 'جاري الإرسال...' : 'إعادة الإرسال'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenSubmission(row.submission_id)}
                                className="text-[12px] text-accent hover:underline cursor-pointer"
                              >
                                عرض الطلب
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="lg:hidden space-y-3">
            {filtered.map((row) => {
              const sub = submissionMap.get(row.submission_id);
              const isRetrying = retryingId === row.id;
              return (
                <div
                  key={row.id}
                  className="rounded-2xl bg-surface-card border border-divider p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenSubmission(row.submission_id)}
                        className="font-semibold text-[14px] text-ink hover:text-accent cursor-pointer"
                      >
                        {sub?.full_name || 'طلب مرتبط'}
                      </button>
                      <div className="text-[12px] text-ink-muted mt-0.5" dir="ltr">
                        {row.recipient_email}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold ${EMAIL_STATUS_BADGE[row.status]}`}
                    >
                      {submissionEmailStatusLabel(row.status)}
                    </span>
                  </div>

                  <div className="text-[12px] text-ink-secondary space-y-1">
                    <div>
                      نوع الرسالة: <strong>{submissionStatusLabel(row.new_status)}</strong> · المحاولات:{' '}
                      <strong className="tabular-nums">{row.attempt_count}</strong>
                    </div>
                    <div className="text-ink-muted">
                      {formatArabicDate(row.sent_at || row.updated_at || row.created_at)}
                    </div>
                  </div>

                  {row.status === 'failed' && row.error_message && (
                    <div className="rounded-xl bg-red-500/8 border border-red-500/20 p-2.5 text-[12px] text-red-700 dark:text-red-300 leading-relaxed">
                      سبب الفشل: {row.error_message}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-divider">
                    <button
                      type="button"
                      onClick={() => onOpenSubmission(row.submission_id)}
                      className="text-[12px] font-medium text-accent cursor-pointer"
                    >
                      فتح الطلب
                    </button>
                    {row.status === 'failed' && canSendEmail && (
                      <button
                        type="button"
                        disabled={isRetrying}
                        onClick={() => handleRetry(row)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-red-600 text-white text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                        <span>{isRetrying ? 'جاري...' : 'إعادة الإرسال'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {!canSendEmail && (
        <p className="text-[12px] text-ink-muted">
          يمكنك الاطّلاع على سجل المراسلات فقط؛ إعادة الإرسال وتعديل إعداد بريد الأرشفة محصوران بالمؤسس ورئيس التحرير.
        </p>
      )}
    </div>
  );
}
