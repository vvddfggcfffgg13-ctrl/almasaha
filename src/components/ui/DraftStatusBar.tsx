import { useState } from 'react';
import { CheckCircle2, CloudOff, History, Loader2, Trash2 } from 'lucide-react';
import { formatDraftDateTime, formatDraftTime } from '../../lib/draftStorage';

export type DraftSaveState = 'idle' | 'saving' | 'saved' | 'unavailable';

interface DraftStatusBarProps {
  saveState: DraftSaveState;
  lastSavedAt: number | null;
  restoredFromAt: number | null;
  hasLocalDraft: boolean;
  onDiscardDraft: () => void;
  className?: string;
}

/**
 * Quiet, RTL-friendly autosave indicator with explicit inline confirmation
 * before discarding a local draft (never uses window.confirm).
 */
export function DraftStatusBar({
  saveState,
  lastSavedAt,
  restoredFromAt,
  hasLocalDraft,
  onDiscardDraft,
  className = '',
}: DraftStatusBarProps) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (saveState === 'idle' && !lastSavedAt && !restoredFromAt && !hasLocalDraft) {
    return null;
  }

  return (
    <div
      className={`rounded-xl bg-surface-subtle/80 border border-divider px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        {saveState === 'saving' && (
          <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-accent shrink-0" />
            <span>جارٍ حفظ المسودة محلياً...</span>
          </span>
        )}

        {saveState === 'saved' && lastSavedAt && (
          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>تم حفظ المسودة تلقائياً ({formatDraftTime(lastSavedAt)})</span>
          </span>
        )}

        {saveState === 'unavailable' && (
          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium">
            <CloudOff className="w-3.5 h-3.5 shrink-0" />
            <span>التخزين المحلي غير متاح في هذا الوضع من المتصفح</span>
          </span>
        )}

        {restoredFromAt && (
          <span className="inline-flex items-center gap-1.5 text-accent font-medium">
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>
              تمت استعادة آخر مسودة ({formatDraftDateTime(restoredFromAt)})
            </span>
          </span>
        )}
      </div>

      {hasLocalDraft && (
        <div className="flex items-center gap-2 shrink-0">
          {confirmDiscard ? (
            <>
              <span className="text-red-700 dark:text-red-400 font-medium">
                تأكيد حذف المسودة؟
              </span>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onDiscardDraft();
                }}
                className="px-2.5 py-1 rounded-full bg-red-600 text-white font-semibold cursor-pointer hover:bg-red-700 transition-colors"
              >
                نعم، احذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-2 py-1 rounded-full bg-surface text-ink-secondary cursor-pointer hover:text-ink"
              >
                إلغاء
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDiscard(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-ink-muted hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>حذف المسودة</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
