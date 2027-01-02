import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Flag, Loader2, XCircle } from 'lucide-react';
import {
  fetchCorrectionSuggestions,
  reviewCorrectionSuggestion,
  type CorrectionSuggestionItem,
} from '../../services/platformService';

export const CorrectionsManager: React.FC = () => {
  const [items, setItems] = useState<CorrectionSuggestionItem[]>([]);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | ''>('pending');
  const [loading, setLoading] = useState(true);
  const [schemaNotice, setSchemaNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCorrectionSuggestions(filter || undefined);
      if (!res.schemaReady) {
        setSchemaNotice(
          res.message ||
            'يرجى تشغيل supabase/migrations/019_editorial_platform_upgrade.sql لتفعيل مراجعة التصحيحات.'
        );
      } else {
        setSchemaNotice(null);
      }
      setItems(res.items || []);
    } catch {
      setToastMsg('تعذّر تحميل طلبات التصحيح.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReview = async (id: string, decision: 'approved' | 'rejected') => {
    setBusyId(id);
    setToastMsg(null);
    try {
      const res = await reviewCorrectionSuggestion(id, {
        decision,
        reviewerNote: noteById[id] || undefined,
        applyToTarget: decision === 'approved',
      });
      if (!res.ok) {
        setToastMsg(res.error || 'تعذّر حفظ القرار.');
        return;
      }
      setToastMsg(
        res.notice ||
          (decision === 'approved'
            ? res.applied
              ? 'تم اعتماد التصحيح وتطبيقه على السجل بنجاح.'
              : 'تم اعتماد الطلب.'
            : 'تم رفض الطلب وتسجيل الملاحظة.')
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink flex items-center gap-2">
            <Flag className="w-5 h-5 text-accent" />
            <span>طلبات التصحيح من القرّاء</span>
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            لا يتغير أي محتوى منشور تلقائياً؛ قارن النص الحالي بالمقترح ثم اعتمد أو ارفض الطلب.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {[
            { id: 'pending', label: 'قيد المراجعة' },
            { id: 'approved', label: 'معتمدة' },
            { id: 'rejected', label: 'مرفوضة' },
            { id: '', label: 'الكل' },
          ].map((tab) => (
            <button
              key={tab.id || 'all'}
              type="button"
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                filter === tab.id
                  ? 'bg-accent text-white border-accent'
                  : 'bg-surface border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {schemaNotice && (
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
          {schemaNotice}
        </div>
      )}

      {toastMsg && (
        <div className="p-3 rounded-xl border border-accent/30 bg-accent/10 text-xs text-ink">
          {toastMsg}
        </div>
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="p-8 text-center text-sm text-ink-muted bg-surface rounded-2xl border border-hairline">
            <Loader2 className="w-5 h-5 animate-spin inline-block ml-2" /> جارٍ التحميل...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted bg-surface rounded-2xl border border-hairline">
            لا توجد طلبات تصحيح ضمن هذا التصنيف حالياً.
          </div>
        ) : (
          items.map((item) => (
            <article key={item.id} className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-accent">{item.field_name}</span>
                    <span className="text-ink-muted">· {item.target_type}</span>
                    {item.target_title && <span className="font-semibold text-ink">{item.target_title}</span>}
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    المرسل: {item.submitter_name || 'زائر'}
                    {item.submitter_email ? ` (${item.submitter_email})` : ''}
                    {item.source_url && (
                      <>
                        {' · '}
                        <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline inline-flex items-center gap-0.5">
                          المصدر <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  item.status === 'approved'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : item.status === 'rejected'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}>
                  {item.status === 'approved' ? 'معتمد' : item.status === 'rejected' ? 'مرفوض' : 'بانتظار المراجعة'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 space-y-1">
                  <p className="font-bold text-rose-700 dark:text-rose-300">النص الحالي</p>
                  <p className="text-ink whitespace-pre-line">{item.current_text || '—'}</p>
                </div>
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 space-y-1">
                  <p className="font-bold text-emerald-700 dark:text-emerald-300">النص المقترح</p>
                  <p className="text-ink whitespace-pre-line">{item.suggested_text}</p>
                </div>
              </div>

              {item.reason && (
                <p className="text-xs text-ink-secondary">
                  <strong className="text-ink">السبب:</strong> {item.reason}
                </p>
              )}

              {item.status === 'pending' && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-hairline">
                  <input
                    type="text"
                    value={noteById[item.id] || ''}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="ملاحظة المحرر (اختياري)"
                    className="flex-1 rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleReview(item.id, 'approved')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> اعتماد وتطبيق
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleReview(item.id, 'rejected')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-500/10 disabled:opacity-60 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> رفض
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
};
