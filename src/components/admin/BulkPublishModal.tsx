import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Send, ShieldAlert, XCircle } from 'lucide-react';
import { summarizeEligibility, type EligibilityCheckResult } from '../../lib/publishEligibility';
import { AdminButton, AdminModal, AdminNotice, AdminStatCard } from './ui/AdminUI';

interface BulkPublishModalProps {
  open: boolean;
  onClose: () => void;
  sectionTitle: string;
  results: EligibilityCheckResult[];
  /** Called ONLY for explicitly eligible items after user clicks Confirm */
  onConfirmPublish: (eligibleIds: string[], onProgress: (done: number, total: number) => void) => Promise<{
    published: number;
    failed: number;
    errors: string[];
  }>;
}

/**
 * Manual Bulk Publish Preview & Eligibility Audit Modal.
 *
 * Guarantees:
 * - ZERO automatic publishing.
 * - Clearly separates eligible items vs blocked items (with Arabic reasons).
 * - Never bypasses content, duplicate, attribution/identity, or copyright checks.
 */
export function BulkPublishModal({
  open,
  onClose,
  sectionTitle,
  results,
  onConfirmPublish,
}: BulkPublishModalProps) {
  const [publishing, setPublishing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [outcome, setOutcome] = useState<{ published: number; failed: number; errors: string[] } | null>(null);

  const summary = useMemo(() => summarizeEligibility(results), [results]);

  const handleClose = () => {
    if (publishing) return;
    setOutcome(null);
    setProgress({ done: 0, total: 0 });
    onClose();
  };

  const handleConfirm = async () => {
    if (summary.eligible.length === 0 || publishing) return;
    setPublishing(true);
    setProgress({ done: 0, total: summary.eligible.length });
    setOutcome(null);
    try {
      const res = await onConfirmPublish(
        summary.eligible.map((e) => e.id),
        (done, total) => setProgress({ done, total })
      );
      setOutcome(res);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <AdminModal
      open={open}
      onClose={handleClose}
      title={`معاينة النشر الجماعي — ${sectionTitle}`}
      description="يتم فحص جميع العناصر المحددة قبل النشر. لا تُنشر العناصر غير المؤهلة تلقائياً، ويبقى قرار النشر النهائي بيدك."
      size="lg"
      footer={
        outcome ? (
          <AdminButton variant="primary" size="md" onClick={handleClose}>
            إغلاق
          </AdminButton>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <AdminButton variant="secondary" size="md" disabled={publishing} onClick={handleClose}>
              إلغاء
            </AdminButton>
            <AdminButton
              variant="success"
              size="md"
              loading={publishing}
              disabled={summary.eligible.length === 0}
              icon={<Send className="w-4 h-4" />}
              onClick={() => void handleConfirm()}
            >
              {publishing
                ? `جارٍ النشر (${progress.done}/${progress.total})...`
                : `اعتماد ونشر المؤهّل فقط (${summary.eligible.length})`}
            </AdminButton>
          </div>
        )
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <AdminStatCard label="إجمالي المحدد" value={summary.total} tone="accent" />
          <AdminStatCard label="جاهز للنشر" value={summary.eligible.length} tone="success" />
          <AdminStatCard label="مستبعد (فحص)" value={summary.blocked.length} tone={summary.blocked.length > 0 ? 'danger' : 'default'} />
          <AdminStatCard label="منشور مسبقاً" value={summary.alreadyPublished.length} tone="default" />
        </div>

        {outcome && (
          <AdminNotice
            tone={outcome.failed > 0 ? 'warning' : 'success'}
            title={`اكتملت عملية النشر: ${outcome.published} منشور${outcome.failed > 0 ? ` · ${outcome.failed} فشل` : ''}`}
            description={outcome.errors.length > 0 ? outcome.errors.slice(0, 3).join(' · ') : 'تم نشر جميع العناصر المؤهلة بنجاح.'}
          />
        )}

        {publishing && progress.total > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
              <span>جارٍ نشر العناصر المؤهلة...</span>
              <span>{Math.round((progress.done / progress.total) * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-[width] duration-300"
                style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Blocked Items */}
        {summary.blocked.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              عناصر مستبعدة من النشر ({summary.blocked.length})
            </h4>
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 divide-y divide-rose-500/15 max-h-52 overflow-y-auto">
              {summary.blocked.map((item) => (
                <div key={item.id} className="p-3 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </div>
                  <ul className="pr-5 space-y-0.5 text-[11px] text-rose-800 dark:text-rose-200 list-disc">
                    {item.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Eligible Items */}
        {summary.eligible.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              عناصر مؤهلة وجاهزة للنشر ({summary.eligible.length})
            </h4>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 divide-y divide-emerald-500/15 max-h-56 overflow-y-auto">
              {summary.eligible.map((item) => (
                <div key={item.id} className="p-3 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </div>
                  {item.warnings.length > 0 && (
                    <div className="pr-5 flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{item.warnings.join(' · ')}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {summary.alreadyPublished.length > 0 && (
          <div className="flex items-center gap-2 text-[11px] text-ink-muted pt-1">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>تم تجاهل {summary.alreadyPublished.length} عنصر لأنه منشور مسبقاً.</span>
          </div>
        )}
      </div>
    </AdminModal>
  );
}
