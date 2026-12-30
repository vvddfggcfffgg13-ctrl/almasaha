import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchPoetsSourceStatus,
  previewImportedPoem,
  type AldiwanProbeStatus,
} from '../../services/poetsService';
import {
  POET_ERAS,
  RIGHTS_STATUS_META,
  type ExternalPoemCandidate,
  type PoetRecord,
} from '../../lib/poetsConfig';
import { ARABIC_METERS } from '../../lib/poetryConfig';

interface PoemImportModalProps {
  open: boolean;
  poets: PoetRecord[];
  defaultPoetName?: string;
  onClose: () => void;
  onApply: (data: {
    title: string;
    poetName: string;
    poetId?: string;
    bodyText: string;
    meter?: string;
    theme?: string;
    sourceRef?: string;
    rightsStatus: string;
    rightsNote: string;
    internalSourceUrl?: string;
  }) => void;
}

export const PoemImportModal: React.FC<PoemImportModalProps> = ({
  open,
  poets,
  defaultPoetName = '',
  onClose,
  onApply,
}) => {
  const [title, setTitle] = useState('');
  const [poetName, setPoetName] = useState(defaultPoetName);
  const [era, setEra] = useState<string>('العصر العباسي');
  const [meter, setMeter] = useState('');
  const [theme, setTheme] = useState('');
  const [deathYear, setDeathYear] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [explicitLicense, setExplicitLicense] = useState<
    'auto' | 'public_domain' | 'open_licensed' | 'original' | 'permission_required'
  >('auto');
  const [rawText, setRawText] = useState('');
  const [probe, setProbe] = useState<AldiwanProbeStatus | null>(null);
  const [probing, setProbing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<ExternalPoemCandidate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPoetName(defaultPoetName);
    setError(null);
    setProbing(true);
    fetchPoetsSourceStatus()
      .then((res) => setProbe(res.aldiwan))
      .catch(() => setProbe(null))
      .finally(() => setProbing(false));
  }, [open, defaultPoetName]);

  if (!open) return null;

  const handlePreview = async () => {
    setError(null);
    if (!rawText.trim()) {
      setError('يرجى لصق نص القصيدة أولاً.');
      return;
    }
    setPreviewing(true);
    try {
      const candidate = await previewImportedPoem({
        title: title.trim() || 'قصيدة قيد المراجعة',
        poetName: poetName.trim() || 'شاعر غير محدد',
        rawText,
        era,
        meter: meter || undefined,
        theme: theme || undefined,
        sourceUrl: sourceUrl.trim() || undefined,
        deathYearGregorian: deathYear.trim() ? Number(deathYear.trim()) : null,
        explicitLicense: explicitLicense === 'auto' ? undefined : explicitLicense,
      });
      setPreview(candidate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّرت معاينة القصيدة وتصنيف الحقوق.');
    } finally {
      setPreviewing(false);
    }
  };

  const handleApplyToEditor = () => {
    if (!preview) return;
    const matchedPoet = poets.find(
      (p) => p.full_name.trim() === preview.poetName.trim()
    );
    const formatted = preview.hemistichPairs
      .map((pair) => (pair.second ? `${pair.first} ... ${pair.second}` : pair.first))
      .join('\n');

    onApply({
      title: preview.title,
      poetName: preview.poetName,
      poetId: matchedPoet?.id,
      bodyText: formatted,
      meter: preview.meter,
      theme: preview.theme,
      sourceRef: preview.sourceRef,
      rightsStatus: preview.rightsStatus,
      rightsNote: preview.rightsNote,
      internalSourceUrl: preview.sourceUrl,
    });
    onClose();
  };

  const rightsMeta = preview ? RIGHTS_STATUS_META[preview.rightsStatus] : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="بحث واستيراد قصيدة داخل المحرر الحالي"
    >
      <div className="bg-surface border border-[var(--border-hairline)] w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-accent" />
              <span>استيراد ومعاينة قصيدة (داخل المحرر الحالي)</span>
            </h3>
            <p className="text-xs text-ink-muted">
              يُدرج النص مباشرةً داخل نموذج القصيدة الحالي مع الحفاظ على تنسيق الشطرين وحروف الشعر الشعبي العراقي (گ چ ژ پ).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Honest aldiwan access status */}
        <div className="p-3 border border-amber-300/70 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center gap-2 font-bold">
            {probing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              حالة الاتصال المصرّح بموقع الديوان (aldiwan.net):{' '}
              {probing
                ? 'جاري الفحص...'
                : probe?.accessStatus === 'accessible'
                ? 'متاح (HTTP 200)'
                : probe?.accessStatus === 'blocked_by_cloudflare'
                ? 'محمي بتحدي Cloudflare (HTTP 403)'
                : 'غير متاح للجلب المباشر'}
            </span>
          </div>
          {probe?.messageAr && <p className="pr-5 leading-relaxed opacity-90">{probe.messageAr}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">عنوان القصيدة</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: على قدر أهل العزم"
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">اسم الشاعر</label>
            <input
              type="text"
              list="almasaha-poets-datalist"
              value={poetName}
              onChange={(e) => setPoetName(e.target.value)}
              placeholder="مثال: أبو الطيب المتنبي"
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
            <datalist id="almasaha-poets-datalist">
              {poets.map((p) => (
                <option key={p.id} value={p.full_name} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">العصر الأدبي</label>
            <select
              value={era}
              onChange={(e) => setEra(e.target.value)}
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            >
              {POET_ERAS.map((eName) => (
                <option key={eName} value={eName}>
                  {eName}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">البحر (اختياري)</label>
            <select
              value={meter}
              onChange={(e) => setMeter(e.target.value)}
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            >
              <option value="">غير محدد</option>
              {ARABIC_METERS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">سنة وفاة الشاعر (ميلادي — للتحقق من الحقوق)</label>
            <input
              type="number"
              value={deathYear}
              onChange={(e) => setDeathYear(e.target.value)}
              placeholder="مثال: 965 أو 1964"
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">تصنيف الرخصة / الصلاحية</label>
            <select
              value={explicitLicense}
              onChange={(e) => setExplicitLicense(e.target.value as typeof explicitLicense)}
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            >
              <option value="auto">تصنيف تلقائي محافظ حسب العصر وسنة الوفاة</option>
              <option value="public_domain">ملكية عامة / تراثي</option>
              <option value="open_licensed">رخصة مفتوحة موثّقة</option>
              <option value="original">عمل أصلي / تصريح مباشر</option>
              <option value="permission_required">يتطلب إذن صاحب الحقوق</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">الغرض / الموضوع (اختياري)</label>
            <input
              type="text"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="مثال: فخر، رثاء، وجدانيات، وطنيات"
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">رابط المصدر (يُحفظ داخلياً فقط — لا يظهر للجمهور)</label>
            <input
              type="url"
              dir="ltr"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent text-left"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-ink-muted">
            الأبيات (افصل الشطرين بـ <code className="font-mono">...</code> أو <code className="font-mono">***</code> أو <code className="font-mono">—</code>)
          </label>
          <textarea
            rows={6}
            dir="rtl"
            spellCheck={false}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={'على قدر أهل العزم تأتي العزائم ... وتأتي على قدر الكرام المكارم\nوتعظم في عين الصغير صغارها ... وتصغر في عين العظيم العظائم'}
            className="w-full p-3 bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
          />
        </div>

        {error && (
          <div className="p-2.5 border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={previewing}
            onClick={() => void handlePreview()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {previewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>معاينة الأبيات وفحص الحقوق</span>
          </button>
        </div>

        {preview && rightsMeta && (
          <div className="border border-[var(--border-hairline)] p-4 space-y-3 bg-bg">
            <div className={`p-2.5 border text-xs space-y-1 ${rightsMeta.tone}`}>
              <p className="font-bold flex items-center gap-1.5">
                {preview.allowFullImport ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                <span>حالة الحقوق: {rightsMeta.label}</span>
              </p>
              <p className="text-[11px]">{preview.rightsNote}</p>
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 text-sm leading-relaxed text-ink">
              {preview.hemistichPairs.map((pair, idx) => (
                <div
                  key={idx}
                  className={
                    pair.second
                      ? 'grid grid-cols-1 sm:grid-cols-2 gap-2 border-b border-[var(--border-hairline)] pb-1'
                      : 'border-b border-[var(--border-hairline)] pb-1'
                  }
                >
                  <span>{pair.first}</span>
                  {pair.second && <span className="sm:text-left">{pair.second}</span>}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <span className="text-[11px] text-ink-muted tabular-nums">
                عدد الأبيات / الأسطر: {preview.hemistichPairs.length}
              </span>
              <button
                type="button"
                disabled={!preview.allowFullImport}
                onClick={handleApplyToEditor}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {preview.allowFullImport
                    ? 'إدراج في نموذج القصيدة الحالي'
                    : 'ممنوع الاستيراد التلقائي للنص الكامل دون إذن'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
