import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { AdminButton, AdminModal, AdminNotice } from './ui/AdminUI';

export interface BulkDeleteItem {
  id: string;
  label: string;
  meta?: string;
}

export interface BulkDeleteSummary {
  succeeded: number;
  failed: number;
  errors: string[];
}

interface BulkDeleteConfirmModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  mode?: 'archive' | 'permanent';
  /** Optional typed phrase required before executing permanent bulk deletion */
  requirePhrase?: string;
  items: BulkDeleteItem[];
  onConfirmDelete: (
    ids: string[],
    onProgress: (done: number, total: number) => void
  ) => Promise<BulkDeleteSummary>;
}

/**
 * Reusable confirmation modal for bulk delete / soft-archive actions across
 * Articles, Poems, Drafts, Media Library, Poets, Figures, and Works.
 * Shows the exact list of affected items, live execution progress, and per-item errors.
 */
export function BulkDeleteConfirmModal({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  mode = 'permanent',
  requirePhrase,
  items,
  onConfirmDelete,
}: BulkDeleteConfirmModalProps) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<BulkDeleteSummary | null>(null);
  const [phraseInput, setPhraseInput] = useState('');

  useEffect(() => {
    if (open) {
      setRunning(false);
      setProgress(null);
      setSummary(null);
      setPhraseInput('');
    }
  }, [open]);

  const phraseSatisfied = !requirePhrase || phraseInput.trim() === requirePhrase;
  const resolvedConfirmLabel =
    confirmLabel ||
    (mode === 'archive' ? `نقل ${items.length} إلى سلة المحذوفات` : `حذف ${items.length} نهائياً`);

  const handleConfirm = async () => {
    if (running || items.length === 0 || !phraseSatisfied) return;
    setRunning(true);
    setSummary(null);
    setProgress({ done: 0, total: items.length });
    try {
      const result = await onConfirmDelete(
        items.map((i) => i.id),
        (done, total) => setProgress({ done, total })
      );
      setSummary(result);
    } catch (err) {
      setSummary({
        succeeded: 0,
        failed: items.length,
        errors: [err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء التنفيذ.'],
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <AdminModal
      open={open}
      onClose={() => {
        if (!running) onClose();
      }}
      title={title}
      description={description}
      size="lg"
      footer={
        summary ? (
          <AdminButton variant="primary" onClick={onClose}>
            إغلاق
          </AdminButton>
        ) : (
          <>
            <AdminButton variant="secondary" disabled={running} onClick={onClose}>
              إلغاء
            </AdminButton>
            <AdminButton
              variant={mode === 'archive' ? 'warning' : 'danger'}
              loading={running}
              disabled={items.length === 0 || !phraseSatisfied}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => void handleConfirm()}
            >
              {resolvedConfirmLabel}
            </AdminButton>
          </>
        )
      }
    >
      <div className="space-y-4">
        {summary ? (
          <div className="space-y-3">
            <AdminNotice
              tone={summary.failed > 0 ? (summary.succeeded > 0 ? 'warning' : 'error') : 'success'}
              title={
                mode === 'archive'
                  ? `تم نقل ${summary.succeeded} عنصر إلى سلة المحذوفات`
                  : `تم حذف ${summary.succeeded} عنصر بنجاح`
              }
              description={
                summary.failed > 0
                  ? `تعذّر تنفيذ الإجراء على ${summary.failed} عنصر (تم الاحتفاظ بها لحماية البيانات).`
                  : 'اكتملت العملية وسُجّلت في سجل التدقيق الإداري.'
              }
            />
            {summary.errors.length > 0 && (
              <div className="rounded-xl border border-danger/30 bg-danger/5 p-3 space-y-1.5 max-h-48 overflow-y-auto">
                <p className="text-[11px] font-bold text-danger flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  تفاصيل العناصر التي تعذّر حذفها:
                </p>
                {summary.errors.map((e, idx) => (
                  <p key={idx} className="text-[11px] text-ink leading-relaxed">
                    • {e}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <AdminNotice
              tone={mode === 'archive' ? 'warning' : 'error'}
              description={
                mode === 'archive'
                  ? 'سيتم نقل العناصر المحددة إلى سلة المحذوفات (الأرشيف) بأمان، ويمكن استعادتها في أي وقت.'
                  : 'تحذير: هذا الإجراء نهائي ولا يمكن التراجع عنه بعد التنفيذ. لن تُحذف الملفات المرتبطة بمحتوى منشور.'
              }
            />

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-ink">
                العناصر المحددة ({items.length}):
              </p>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-[var(--admin-glass-border)] bg-[var(--admin-subtle-bg)] divide-y divide-[var(--border-hairline)]">
                {items.map((item) => (
                  <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink truncate">{item.label}</span>
                    {item.meta && (
                      <span className="text-[11px] text-ink-muted shrink-0">{item.meta}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {requirePhrase && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-ink">
                  للتأكيد، اكتب العبارة التالية: <span className="text-danger">{requirePhrase}</span>
                </label>
                <input
                  type="text"
                  value={phraseInput}
                  onChange={(e) => setPhraseInput(e.target.value)}
                  disabled={running}
                  placeholder={requirePhrase}
                  className="admin-input w-full px-3 py-2 text-xs"
                />
              </div>
            )}

            {running && progress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    جارٍ التنفيذ...
                  </span>
                  <span className="tabular-nums font-bold">
                    {progress.done} / {progress.total}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className="h-full bg-accent transition-all duration-200"
                    style={{
                      width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AdminModal>
  );
}
