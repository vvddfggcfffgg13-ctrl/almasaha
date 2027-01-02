import React, { useState } from 'react';
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import {
  submitCorrectionSuggestion,
  type CorrectionTargetType,
} from '../../services/platformService';

interface CorrectionSuggestionModalProps {
  targetType: CorrectionTargetType;
  targetId: string;
  targetTitle?: string;
  targetSlug?: string;
  defaultField?: string;
  currentText?: string;
  buttonLabel?: string;
  compact?: boolean;
}

const CORRECTION_FIELDS = [
  'عنوان القصيدة',
  'أبيات القصيدة',
  'اسم الشاعر',
  'تاريخ الميلاد أو الوفاة',
  'السيرة الشخصية',
  'معلومات المقال',
  'المصادر والمراجع',
  'معلومات الشخصيات',
];

export const CorrectionSuggestionModal: React.FC<CorrectionSuggestionModalProps> = ({
  targetType,
  targetId,
  targetTitle,
  targetSlug,
  defaultField,
  currentText = '',
  buttonLabel = 'اقتراح تعديل أو تصحيح',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [fieldName, setFieldName] = useState(
    defaultField ||
      (targetType === 'poem'
        ? 'أبيات القصيدة'
        : targetType === 'poet'
        ? 'السيرة الشخصية'
        : targetType === 'figure'
        ? 'معلومات الشخصيات'
        : 'معلومات المقال')
  );
  const [curText, setCurText] = useState(currentText);
  const [suggestedText, setSuggestedText] = useState('');
  const [reason, setReason] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [submitterName, setSubmitterName] = useState('');
  const [submitterEmail, setSubmitterEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suggestedText.trim()) {
      setError('يرجى كتابة النص المقترح الصحيح.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitCorrectionSuggestion({
        target_type: targetType,
        target_id: targetId,
        target_title: targetTitle,
        target_slug: targetSlug,
        field_name: fieldName,
        current_text: curText.trim() || undefined,
        suggested_text: suggestedText.trim(),
        reason: reason.trim() || undefined,
        source_url: sourceUrl.trim() || undefined,
        submitter_name: submitterName.trim() || undefined,
        submitter_email: submitterEmail.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error || 'تعذّر إرسال الاقتراح حالياً.');
        return;
      }
      setDoneMsg(
        res.message ||
          'تم إرسال اقتراح التصحيح للمراجعة بنجاح. لن يتغير المحتوى المنشور إلا بعد اعتماد هيئة التحرير.'
      );
      setSuggestedText('');
      setReason('');
      setSourceUrl('');
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDoneMsg(null);
          setError(null);
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface-subtle hover:bg-surface hover:border-accent text-ink-secondary hover:text-accent transition-colors cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm font-medium'
        }`}
      >
        <Flag className="w-3.5 h-3.5" />
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="اقتراح تعديل أو تصحيح"
          dir="rtl"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-hairline bg-surface shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
              <div>
                <h2 className="font-heading text-base font-bold text-ink">اقتراح تعديل أو تصحيح</h2>
                {targetTitle && (
                  <p className="text-xs text-ink-muted mt-0.5 line-clamp-1">{targetTitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-surface-subtle text-ink-secondary cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {doneMsg ? (
              <div className="p-6 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-sm text-ink leading-relaxed">{doneMsg}</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-5 py-2 rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer hover:opacity-90"
                >
                  حسناً
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-5 space-y-4">
                <p className="text-xs text-ink-muted bg-surface-subtle rounded-xl p-3 border border-hairline leading-relaxed">
                  يُرسل اقتراحك إلى قائمة المراجعة لدى هيئة التحرير، ولا يتم تغيير المحتوى المنشور تلقائياً قبل التحقق والاعتماد.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    الحقل المراد تصحيحه
                  </label>
                  <select
                    value={fieldName}
                    onChange={(e) => setFieldName(e.target.value)}
                    className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                  >
                    {CORRECTION_FIELDS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    النص الحالي (اختياري)
                  </label>
                  <textarea
                    value={curText}
                    onChange={(e) => setCurText(e.target.value)}
                    rows={2}
                    placeholder="اكتب النص الموجود حالياً إن أردت توضيحه..."
                    className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent resize-y"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    النص المقترح الصحيح <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    value={suggestedText}
                    onChange={(e) => setSuggestedText(e.target.value)}
                    required
                    rows={3}
                    placeholder="اكتب الصياغة أو المعلومة الصحيحة..."
                    className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent resize-y"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      سبب التصحيح (اختياري)
                    </label>
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="خطأ إملائي، تاريخ غير دقيق..."
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      رابط المصدر الموثق (اختياري)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      اسمك (اختياري)
                    </label>
                    <input
                      type="text"
                      value={submitterName}
                      onChange={(e) => setSubmitterName(e.target.value)}
                      placeholder="الاسم أو الكنية"
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      بريدك الإلكتروني (اختياري)
                    </label>
                    <input
                      type="email"
                      dir="ltr"
                      value={submitterEmail}
                      onChange={(e) => setSubmitterEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="px-4 py-2 rounded-xl border border-hairline text-sm text-ink-secondary hover:bg-surface-subtle cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>إرسال للمراجعة</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
