import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, GitCompare } from 'lucide-react';
import type { FieldDiffItem } from '../../lib/encyclopediaConfig';
import { AdminButton, AdminModal, AdminNotice, AdminStatusLabel } from './ui/AdminUI';

interface FieldDiffModalProps {
  open: boolean;
  onClose: () => void;
  entityName: string;
  entityTypeLabel: string;
  diffs: FieldDiffItem[];
  /** Optional callback to explicitly apply an approved conflict patch (user-triggered only) */
  onApproveConflict?: (field: string, newValue: string) => Promise<void>;
}

/**
 * Side-by-side comparison modal showing old curated values vs newly discovered source values.
 * Conflicts are NEVER auto-overwritten; the editor explicitly chooses whether to adopt them.
 */
export function FieldDiffModal({
  open,
  onClose,
  entityName,
  entityTypeLabel,
  diffs,
  onApproveConflict,
}: FieldDiffModalProps) {
  const [applyingField, setApplyingField] = useState<string | null>(null);
  const [resolvedFields, setResolvedFields] = useState<Record<string, 'approved' | 'kept'>>({});

  const conflicts = diffs.filter((d) => d.status === 'conflict');
  const added = diffs.filter((d) => d.status === 'added');

  const handleApprove = async (d: FieldDiffItem) => {
    if (!onApproveConflict) return;
    setApplyingField(d.field);
    try {
      await onApproveConflict(d.field, d.newValue);
      setResolvedFields((prev) => ({ ...prev, [d.field]: 'approved' }));
    } finally {
      setApplyingField(null);
    }
  };

  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title={`مقارنة التحديثات المقترحة — ${entityName}`}
      description={`مراجعة ${entityTypeLabel}: لم يتم استبدال أي معلومة قديمة متعارضة تلقائياً. يمكنك اعتماد التحديث المقترح أو الإبقاء على القيمة الحالية.`}
      size="lg"
      footer={
        <AdminButton variant="primary" size="md" onClick={onClose}>
          تم
        </AdminButton>
      }
    >
      <div className="space-y-4">
        {diffs.length === 0 ? (
          <AdminNotice
            tone="info"
            description="لا توجد تغييرات أو تعارضات جديدة لهذا الملف."
          />
        ) : (
          <>
            {conflicts.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  تعارضات تحتاج قراراً يدوياً ({conflicts.length})
                </h4>
                <div className="space-y-3">
                  {conflicts.map((d) => {
                    const resolution = resolvedFields[d.field];
                    return (
                      <div
                        key={d.field}
                        className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
                            <GitCompare className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                            {d.label}
                          </span>
                          <AdminStatusLabel
                            label={
                              resolution === 'approved'
                                ? 'تم اعتماد الجديد'
                                : resolution === 'kept'
                                ? 'تم الإبقاء على القديم'
                                : 'تعارض للمراجعة'
                            }
                            tone={
                              resolution === 'approved'
                                ? 'success'
                                : resolution === 'kept'
                                ? 'neutral'
                                : 'warning'
                            }
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <div className="rounded-lg border border-divider bg-surface/70 p-2.5 space-y-1">
                            <span className="text-[10.5px] font-bold text-ink-muted block">القيمة الحالية (المحفوظة)</span>
                            <p className="text-ink leading-relaxed whitespace-pre-line">{d.oldValue || '—'}</p>
                          </div>
                          <div className="rounded-lg border border-amber-500/30 bg-surface/70 p-2.5 space-y-1">
                            <span className="text-[10.5px] font-bold text-amber-800 dark:text-amber-300 block">التحديث المقترح (من المصدر)</span>
                            <p className="text-ink leading-relaxed whitespace-pre-line">{d.newValue}</p>
                          </div>
                        </div>

                        {!resolution && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {onApproveConflict && (
                              <AdminButton
                                size="xs"
                                variant="warning"
                                loading={applyingField === d.field}
                                onClick={() => void handleApprove(d)}
                              >
                                اعتماد القيمة المقترحة
                              </AdminButton>
                            )}
                            <AdminButton
                              size="xs"
                              variant="secondary"
                              onClick={() => setResolvedFields((prev) => ({ ...prev, [d.field]: 'kept' }))}
                            >
                              الإبقاء على القيمة الحالية
                            </AdminButton>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {added.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  معلومات جديدة أُضيفت دون حذف البيانات القديمة ({added.length})
                </h4>
                <div className="space-y-2">
                  {added.map((d) => (
                    <div
                      key={d.field}
                      className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1"
                    >
                      <span className="text-xs font-bold text-ink">{d.label}</span>
                      <p className="text-xs text-ink-secondary leading-relaxed line-clamp-4 whitespace-pre-line">
                        {d.newValue}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AdminModal>
  );
}
