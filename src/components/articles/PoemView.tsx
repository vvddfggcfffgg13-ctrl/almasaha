import { useMemo, useState } from 'react';
import { Check, Copy, Languages, ShieldAlert } from 'lucide-react';
import {
  formatPoemForCopy,
  getPoemLayoutMode,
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
 * Displays classical, modern, prose, and Iraqi/Arabic popular poems while strictly preserving
 * line breaks, original dialect letters (گ چ ژ پ), and optional صدر / عجز pairing.
 * Supports form-aware rendering and a reversible display-only diacritics toggle.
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

  const layoutMode = useMemo(() => getPoemLayoutMode(poetryType), [poetryType]);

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

  // Group prose poem paragraphs without rewriting or merging intentional breaks
  const proseParagraphs = useMemo(() => {
    if (layoutMode !== 'prose_poem') return [];
    const groups: string[] = [];
    let current: string[] = [];
    for (const line of parsedLines) {
      if (line.type === 'blank') {
        if (current.length > 0) {
          groups.push(current.join('\n'));
          current = [];
        }
      } else if (line.type === 'hemistich') {
        current.push(`${line.sadr}   ${line.ajuz}`);
      } else {
        current.push(line.text);
      }
    }
    if (current.length > 0) groups.push(current.join('\n'));
    return groups;
  }, [layoutMode, parsedLines]);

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

  const metadataParts = useMemo(() => {
    const parts: string[] = [];
    const primaryTrack = isIraqi ? 'الشعر الشعبي' : 'الشعر الفصيح';
    parts.push(primaryTrack);
    const cleanType = (poetryType ?? '').trim();
    if (
      cleanType &&
      cleanType !== 'غير محدد' &&
      !cleanType.includes('الشعر الشعبي') &&
      !cleanType.includes('شعبي عراقي') &&
      cleanType !== primaryTrack
    ) {
      parts.push(cleanType);
    }
    if (poemMeta.theme) parts.push(poemMeta.theme);
    return parts;
  }, [poetryType, isIraqi, poemMeta.theme]);

  return (
    <div className={className}>
      {/* Literary Metadata & Interactive Reader Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 hairline-b">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] sm:text-[13px] text-ink-muted leading-relaxed min-w-0">
          {metadataParts.map((part, idx) => (
            <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
              {idx > 0 && <span aria-hidden="true" className="text-ink-muted/50">·</span>}
              <span className={idx === 0 ? 'font-semibold text-accent' : 'text-ink-secondary'}>
                {part}
              </span>
            </span>
          ))}
          {poetName && (
            <span className="inline-flex items-center gap-2">
              {metadataParts.length > 0 && (
                <span aria-hidden="true" className="text-ink-muted/50">·</span>
              )}
              <span className="text-ink-secondary">
                بقلم <strong className="font-semibold text-ink">{poetName}</strong>
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              className={`ios-tap inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full hairline text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !showDiacritics
                  ? 'bg-accent-soft border-accent/40 text-accent'
                  : 'bg-surface-subtle text-ink hover:text-accent'
              }`}
            >
              <Languages className="w-3.5 h-3.5 shrink-0" />
              <span>{showDiacritics ? 'إزالة التشكيل' : 'إظهار التشكيل'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCopy(false)}
            className="ios-tap inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface-subtle hairline text-[12px] font-medium text-ink hover:text-accent transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
            <span>{copied ? 'تم النسخ' : !showDiacritics && containsDiacritics ? 'نسخ النص المعروض' : 'نسخ القصيدة'}</span>
          </button>

          {!showDiacritics && containsDiacritics && (
            <button
              type="button"
              onClick={() => handleCopy(true)}
              className="ios-tap inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface-subtle hairline text-[12px] font-medium text-ink-secondary hover:text-accent transition-colors cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>نسخ بالتشكيل الأصلي</span>
            </button>
          )}
        </div>
      </div>

      {/* Quiet Centered Ornament */}
      <div className="flex justify-center pb-2" aria-hidden="true">
        <span className="w-12 h-px bg-line block" />
      </div>

      {/* Form-aware poem body */}
      {layoutMode === 'prose_poem' ? (
        <div
          dir="rtl"
          lang={isIraqi ? 'ar-IQ' : 'ar'}
          className="poem-verse select-text text-ink max-w-[42rem] mx-auto py-5 sm:py-8 px-1 sm:px-4 space-y-6"
          style={{ wordBreak: 'normal', overflowWrap: 'break-word' }}
        >
          {proseParagraphs.map((para, idx) => (
            <p
              key={idx}
              className="m-0 whitespace-pre-wrap text-right leading-[2.15] text-[1.12em] sm:text-[1.24em]"
            >
              {para}
            </p>
          ))}
        </div>
      ) : layoutMode === 'free_verse' ? (
        <div
          dir="rtl"
          lang={isIraqi ? 'ar-IQ' : 'ar'}
          className="poem-verse select-text text-ink max-w-[40rem] mx-auto py-5 sm:py-8 px-2 sm:px-6 space-y-2"
          style={{ wordBreak: 'normal', overflowWrap: 'break-word' }}
        >
          {parsedLines.map((line, idx) => {
            if (line.type === 'blank') {
              return <div key={idx} className="h-7 sm:h-8" aria-hidden="true" />;
            }
            if (line.type === 'hemistich') {
              return (
                <p
                  key={idx}
                  className="m-0 whitespace-pre-wrap text-right leading-[2.18] text-[1.18em] sm:text-[1.32em]"
                >
                  <span>{line.sadr}</span>
                  <span className="inline-block w-8" aria-hidden="true" />
                  <span>{line.ajuz}</span>
                </p>
              );
            }
            return (
              <p
                key={idx}
                className="m-0 whitespace-pre-wrap text-right leading-[2.18] text-[1.18em] sm:text-[1.32em]"
              >
                {line.text}
              </p>
            );
          })}
        </div>
      ) : (
        <div
          dir="rtl"
          lang={isIraqi ? 'ar-IQ' : 'ar'}
          className={`poem-verse select-text text-ink ${
            layoutMode === 'vertical_couplets' || hasHemistichs
              ? 'max-w-[46rem]'
              : 'max-w-[39rem]'
          } mx-auto py-5 sm:py-8 px-1 sm:px-5 ${
            layoutMode === 'muwashshah' ? 'space-y-3 sm:space-y-4' : 'space-y-2.5 sm:space-y-3.5'
          }`}
          style={{ wordBreak: 'normal', overflowWrap: 'break-word' }}
        >
          {parsedLines.map((line, idx) => {
            if (line.type === 'blank') {
              return (
                <div
                  key={idx}
                  className={layoutMode === 'muwashshah' ? 'h-8 sm:h-9 flex items-center justify-center' : 'h-6 sm:h-7'}
                  aria-hidden="true"
                >
                  {layoutMode === 'muwashshah' && <span className="w-8 h-px bg-line/70 block" />}
                </div>
              );
            }

            if (line.type === 'hemistich') {
              return (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-x-12 sm:gap-y-0 items-baseline text-center sm:text-right py-0.5 text-[1.14em] sm:text-[1.24em]"
                >
                  <span className="block sm:text-left whitespace-pre-wrap leading-[2.2]">
                    {line.sadr}
                  </span>
                  <span className="block sm:text-right whitespace-pre-wrap leading-[2.2]">
                    {line.ajuz}
                  </span>
                </div>
              );
            }

            return (
              <p
                key={idx}
                className="m-0 whitespace-pre-wrap text-center leading-[2.2] text-[1.22em] sm:text-[1.42em]"
              >
                {line.text}
              </p>
            );
          })}
        </div>
      )}

      {/* Closing Ornament */}
      <div className="flex justify-center pt-2" aria-hidden="true">
        <span className="w-12 h-px bg-line block" />
      </div>

      {/* Attribution & intellectual property notice */}
      {showRightsNotice && (
        <div className="mt-8 pt-4 hairline-t flex items-start gap-2.5 text-[12px] leading-relaxed text-ink-muted max-w-[39rem] mx-auto">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-ink-muted" />
          <p className="m-0">
            {subtitle?.includes('الملكية: ملك عام') ? (
              <>
                هذا النص من التراث الشعري في الملكية العامة، منسوب إلى الشاعر
                {poetName ? ` «${poetName}»` : ''} مع حفظ الأمانة النصية والتوثيقية.
              </>
            ) : (
              <>
                جميع حقوق هذا النص محفوظة لصاحب القصيدة
                {poetName ? ` «${poetName}»` : ''}؛ لا يجوز إعادة نشره أو نسبته إلى غير كاتبه دون إذن صريح.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
