import React, { useEffect, useState } from 'react';
import { Link2, Trash2, X } from 'lucide-react';
import { getArticleLinkValidationError } from '../../lib/articleLinks';

interface ArticleLinkModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  initialLabel: string;
  initialUrl: string;
  initialOpenInNewTab: boolean;
  onClose: () => void;
  onConfirm: (payload: { label: string; url: string; openInNewTab: boolean }) => void;
  onRemoveKeepText?: () => void;
}

export function ArticleLinkModal({
  open,
  mode,
  initialLabel,
  initialUrl,
  initialOpenInNewTab,
  onClose,
  onConfirm,
  onRemoveKeepText,
}: ArticleLinkModalProps) {
  const [label, setLabel] = useState(initialLabel);
  const [url, setUrl] = useState(initialUrl);
  const [openInNewTab, setOpenInNewTab] = useState(initialOpenInNewTab);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLabel(initialLabel);
    setUrl(initialUrl);
    setOpenInNewTab(initialOpenInNewTab);
    setTouched(false);
  }, [open, initialLabel, initialUrl, initialOpenInNewTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const urlError = getArticleLinkValidationError(url);
  const labelError = !label.trim() ? 'يرجى إدخال النص الظاهر للرابط.' : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (urlError || labelError) return;
    onConfirm({
      label: label.trim(),
      url: url.trim(),
      openInNewTab,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="article-link-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md ios-card-lg p-5 sm:p-6 space-y-4 animate-soft-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-accent" />
            <h3 id="article-link-modal-title" className="text-base font-bold text-ink">
              {mode === 'edit' ? 'تعديل الرابط' : 'إضافة رابط'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-full text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="article-link-label" className="block text-xs font-medium text-ink-secondary">
              النص الظاهر
            </label>
            <input
              id="article-link-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: المصدر الرسمي"
              className="w-full px-3.5 py-2.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            />
            {touched && labelError && (
              <p className="text-xs text-red-600 dark:text-red-400">{labelError}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="article-link-url" className="block text-xs font-medium text-ink-secondary">
              الرابط (URL)
            </label>
            <input
              id="article-link-url"
              type="text"
              dir="ltr"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (!touched) setTouched(true);
              }}
              placeholder="https://example.com/... أو /article/..."
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-canvas hairline text-xs sm:text-sm text-ink text-left outline-none focus:border-accent break-all"
            />
            {touched && urlError ? (
              <p className="text-xs text-red-600 dark:text-red-400">{urlError}</p>
            ) : (
              <p className="text-[11px] text-ink-muted leading-relaxed">
                يدعم الروابط الطويلة والروابط التي تحتوي أحرفاً عربية، أو المسارات الداخلية التي تبدأ بـ /.
              </p>
            )}
          </div>

          <label className="flex items-center gap-2.5 text-xs text-ink-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={openInNewTab}
              onChange={(e) => setOpenInNewTab(e.target.checked)}
              className="accent-[var(--brand-accent)]"
            />
            <span>فتح الرابط في تبويب جديد</span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 hairline-t">
            {mode === 'edit' && onRemoveKeepText ? (
              <button
                type="button"
                onClick={onRemoveKeepText}
                className="ios-tap px-3 py-2 rounded-full bg-red-500/10 text-red-700 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف الرابط مع الاحتفاظ بالنص</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 mr-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-full text-xs text-ink-muted hover:text-ink cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="ios-tap px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer"
              >
                {mode === 'edit' ? 'حفظ التعديل' : 'إضافة الرابط'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
