import React from 'react';
import { CheckSquare, RefreshCw, Send, Square, Trash2, X } from 'lucide-react';
import { AdminButton } from './ui/AdminUI';

interface BulkActionBarProps {
  selectedCount: number;
  visibleCount: number;
  draftsCount?: number;
  canPublish?: boolean;
  canDelete?: boolean;
  onSelectAll: () => void;
  onSelectDrafts?: () => void;
  onClearSelection: () => void;
  onBulkPublish?: () => void;
  onBulkUpdate?: () => void;
  onBulkDelete?: () => void;
  updateLabel?: string;
  deleteLabel?: string;
  extraActions?: React.ReactNode;
}

/**
 * Unified iOS-styled bulk selection and action bar shared across:
 * Articles, Poems, Drafts, Media, Poets, Figures, and Works.
 */
export function BulkActionBar({
  selectedCount,
  visibleCount,
  draftsCount = 0,
  canPublish = true,
  canDelete = true,
  onSelectAll,
  onSelectDrafts,
  onClearSelection,
  onBulkPublish,
  onBulkUpdate,
  onBulkDelete,
  updateLabel = 'تحديث المحدد',
  deleteLabel = 'حذف المحدد',
  extraActions,
}: BulkActionBarProps) {
  const allSelected = visibleCount > 0 && selectedCount >= visibleCount;

  return (
    <div className="admin-glass-panel px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <AdminButton
          size="xs"
          variant="secondary"
          disabled={visibleCount === 0}
          icon={allSelected ? <CheckSquare className="w-3.5 h-3.5 text-accent" /> : <Square className="w-3.5 h-3.5" />}
          onClick={allSelected ? onClearSelection : onSelectAll}
        >
          {allSelected ? 'إلغاء تحديد الكل' : `تحديد الكل (${visibleCount})`}
        </AdminButton>

        {onSelectDrafts && draftsCount > 0 && (
          <AdminButton
            size="xs"
            variant="soft"
            onClick={onSelectDrafts}
          >
            تحديد المسودات ({draftsCount})
          </AdminButton>
        )}

        {selectedCount > 0 && (
          <span className="text-xs font-bold text-accent tabular-nums px-1.5">
            محدّد: {selectedCount}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {extraActions}

        {selectedCount > 0 && onBulkUpdate && (
          <AdminButton
            size="xs"
            variant="secondary"
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={onBulkUpdate}
          >
            {updateLabel} ({selectedCount})
          </AdminButton>
        )}

        {selectedCount > 0 && canPublish && onBulkPublish && (
          <AdminButton
            size="xs"
            variant="success"
            icon={<Send className="w-3.5 h-3.5" />}
            onClick={onBulkPublish}
          >
            نشر المحدد ({selectedCount})
          </AdminButton>
        )}

        {selectedCount > 0 && canDelete && onBulkDelete && (
          <AdminButton
            size="xs"
            variant="danger"
            icon={<Trash2 className="w-3.5 h-3.5" />}
            onClick={onBulkDelete}
          >
            {deleteLabel} ({selectedCount})
          </AdminButton>
        )}

        {selectedCount > 0 && (
          <AdminButton
            size="xs"
            variant="ghost"
            icon={<X className="w-3.5 h-3.5" />}
            onClick={onClearSelection}
          >
            إلغاء التحديد
          </AdminButton>
        )}
      </div>
    </div>
  );
}
