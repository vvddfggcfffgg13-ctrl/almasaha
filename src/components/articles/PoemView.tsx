import { useMemo, useState } from 'react';
import { Check, Copy, Languages, ShieldAlert } from 'lucide-react';
import {
  formatPoemForCopy,
  hasArabicDiacritics,
  isIraqiPopularPoem,
  parsePoemLines,
  parsePoemMetaSubtitle,
  stripArabicDiacritics,
  type PoemMetadata,
} from '../../lib/poetryConfig';
import { useToast } from '../../contexts/ToastContext';

interface PoemViewProps {
  title?: string | null;
  body: string;
  poetryType?: string | null;
  poetName?: string | null;
  categorySlug?: string | null;
  subtitle?: string | null;
  meta?: PoemMetadata;
  tags?: { name?: string | null; name_ar?: string | null; slug?: string | null }[] | null;
  showRightsNotice?: boolean;
  className?: string;
}

/**
 * Displays classical and Iraqi popular poems while strictly preserving
 * line breaks, Iraqi vernacular letters (گ چ ژ پ), and optional صدر / عجز pairing.
 * Supports a reversible display-only toggle to hide/show Arabic diacritics.
 */
export function PoemView({
  title,
  body,
  poetryType,
  poetName,
  categorySlug,
  subtitle,
  meta,
  tags,
  showRightsNotice = true,
  className = '',
}: PoemViewProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [showDiacritics, setShowDiacritics] = useState(true);

  const isIraqi = useMemo(
    () =>
      isIraqiPopularPoem({
        kind: 'poem',
        poetry_type: poetryType,
        category: { slug: categorySlug },
        tags,
      }),
    [poetryType, categorySlug, tags]
  );

  const poemMeta = useMemo(
    () => meta ?? parsePoemMetaSubtitle(subtitle),
    [meta, subtitle]
  );

  const containsDiacritics = useMemo(() => hasArabicDiacritics(body), [body]);
  const displayBody = useMemo(
    () => (showDiacritics || !containsDiacritics ? body : stripArabicDiacritics(body)),
    [body, showDiacritics, containsDiacritics]
  );

  const parsedLines = useMemo(() => parsePoemLines(displayBody), [displayBody]);
  const hasHemistichs = useMemo(
    () => parsedLines.some((l) => l.type === 'hemistich'),
    [parsedLines]
  );

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopy = async (useOriginalDiacritics = false) => {
    const formatted = formatPoemForCopy({
      title,
      body: useOriginalDiacritics ? body : displayBody,
      poetName,
      poetryType,
    });
    const ok = await copyToClipboard(formatted);
    if (ok) {
      setCopied(true);
      toast(
        useOriginalDiacritics
          ? 'تم نسخ القصيدة بالتشكيل الأصلي بنجاح.'
          : 'تم نسخ القصيدة بنجاح مع الحفاظ على تنسيقها.',
        'success'
      );
      setTimeout(() => setCopied(false), 2200);
    } else {
      toast('تعذّر نسخ القصيدة تلقائياً، يمكنك تحديد النص ونسخه يدوياً.', 'error');
    }
  };

  return (
    <div className={className}>
      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-6 border-b border-divider">
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
          {poetryType && (
            <span className="px-2.5 py-1 rounded-full bg-surface-subtle text-ink-secondary font-medium">
              {poetryType}
            </span>
          )}
          {isIraqi && (
            <span className="px-2.5 py-1 rounded-full bg-amber-500/12 text-amber-800 dark:text-amber-300 font-medium">
              شعر شعبي عراقي
            </span>
          )}
          {poemMeta.meter && (
            <span className="px-2.5 py-1 rounded-full bg-accent-soft text-accent font-medium">
              بحر {poemMeta.meter}
            </span>
          )}
          {poemMeta.rhyme && (
            <span className="px-2.5 py-1 rounded-full bg-surface-subtle text-ink-secondary">
              القافية: {poemMeta.rhyme}
            </span>
          )}
          {poemMeta.rawi && (
            <span className="px-2.5 py-1 rounded-full bg-surface-subtle text-ink-secondary">
              الروي: {poemMeta.rawi}
            </span>
          )}
          {poemMeta.theme && (
            <span className="px-2.5 py-1 rounded-full bg-surface-subtle text-ink-secondary">
              {poemMeta.theme}
            </span>
          )}
          {poetName && (
            <span className="text-ink-secondary">
              بقلم: <strong className="font-semibold text-ink">{poetName}</strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {containsDiacritics && (
            <button
              type="button"
              onClick={() => setShowDiacritics((prev) => !prev)}
              aria-pressed={!showDiacritics}
              title={
                showDiacritics
                  ? 'إخفاء الحركات والتشكيل أثناء القراءة فقط دون تعديل النص الأصلي'
                  : 'إعادة إظهار الحركات والتشكيل الأصلي للقصيدة'
              }
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border text-[12px] font-medium transition-colors cursor-pointer ${
                !showDiacritics
                  ? 'bg-accent-soft border-accent/40 text-accent'
                  : 'bg-surface-subtle border-divider text-ink hover:border-accent/40 hover:text-accent'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{showDiacritics ? 'إزالة التشكيل' : 'إظهار التشكيل'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCopy(false)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface-subtle border border-divider text-[12px] font-medium text-ink hover:border-accent/40 hover:text-accent transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'تم النسخ بنجاح' : !showDiacritics && containsDiacritics ? 'نسخ النص المعروض' : 'نسخ القصيدة'}</span>
          </button>

          {!showDiacritics && containsDiacritics && (
            <button
              type="button"
              onClick={() => handleCopy(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface-subtle border border-divider text-[12px] font-medium text-ink-secondary hover:border-accent/40 hover:text-accent transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>نسخ بالتشكيل الأصلي</span>
            </button>
          )}
        </div>
      </div>

      {/* Poem lines */}
      <div
        dir="rtl"
        lang={isIraqi ? 'ar-IQ' : 'ar'}
        className={`poem-verse select-text text-ink ${
          hasHemistichs ? 'max-w-[44rem]' : 'max-w-[38rem]'
        } mx-auto py-4 sm:py-6 px-1 sm:px-4 space-y-2.5 sm:space-y-3`}
        style={{ wordBreak: 'normal', overflowWrap: 'break-word' }}
      >
        {parsedLines.map((line, idx) => {
          if (line.type === 'blank') {
            return <div key={idx} className="h-5 sm:h-6" aria-hidden="true" />;
          }

          if (line.type === 'hemistich') {
            return (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-x-10 sm:gap-y-0 items-baseline text-center sm:text-right py-0.5 text-[1.12em] sm:text-[1.22em]"
              >
                <span className="block sm:text-left whitespace-pre-wrap leading-[2.15]">
                  {line.sadr}
                </span>
                <span className="block sm:text-right whitespace-pre-wrap leading-[2.15]">
                  {line.ajuz}
                </span>
              </div>
            );
          }

          return (
            <p
              key={idx}
              className="m-0 whitespace-pre-wrap text-center leading-[2.15] text-[1.22em] sm:text-[1.4em]"
            >
              {line.text}
            </p>
          );
        })}
      </div>

      {/* Attribution & intellectual property notice */}
      {showRightsNotice && (
        <div className="mt-8 pt-4 border-t border-divider flex items-start gap-2.5 text-[12px] leading-relaxed text-ink-muted max-w-[38rem] mx-auto">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-ink-muted" />
          <p className="m-0">
            جميع حقوق هذا النص محفوظة لصاحب القصيدة
            {poetName ? ` «${poetName}»` : ''}؛ لا يجوز إعادة نشره أو نسبته إلى غير كاتبه دون إذن صريح.
          </p>
        </div>
      )}
    </div>
  );
}
