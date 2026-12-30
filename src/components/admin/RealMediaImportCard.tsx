import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { importMediaImage, type MediaImportResponse } from '../../services/mediaStudioService';
import {
  MEDIA_RIGHTS_FIVE_STATE_META,
  type FounderMediaLibraryItem,
  type MediaRightsCategory,
  type MediaRightsFiveState,
} from '../../lib/mediaStudioTypes';

interface RealMediaImportCardProps {
  onImported: (item: FounderMediaLibraryItem) => void;
}

type ImportMode = 'pinterest_pin' | 'direct_url' | 'manual_upload';

export const RealMediaImportCard: React.FC<RealMediaImportCardProps> = ({ onImported }) => {
  const [mode, setMode] = useState<ImportMode>('pinterest_pin');
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [attributionInput, setAttributionInput] = useState('');
  const [rightsState, setRightsState] = useState<MediaRightsFiveState>('unverified');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MediaImportResponse | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setBusy(true);
    setResult(null);
    try {
      const mappedRightsCategory: MediaRightsCategory =
        rightsState === 'public_domain'
          ? 'reusable_open'
          : rightsState === 'licensed'
          ? 'external_licensed'
          : rightsState === 'direct_permission'
          ? 'user_uploaded'
          : 'rights_unclear';
      const rightsLabel = MEDIA_RIGHTS_FIVE_STATE_META[rightsState].label;
      const res = await importMediaImage({
        mode,
        pinUrl: mode === 'pinterest_pin' ? trimmed : undefined,
        url: mode === 'direct_url' ? trimmed : undefined,
        title: titleInput.trim() || undefined,
        attributionText: attributionInput.trim() || undefined,
        license: rightsLabel,
        rightsCategory: mappedRightsCategory,
      });
      setResult(res);
      if (res.ok && res.item) {
        onImported(res.item);
        setUrlInput('');
        setTitleInput('');
        setAttributionInput('');
      }
    } catch (err) {
      setResult({
        ok: false,
        error: err instanceof Error ? err.message : 'تعذّر إتمام الاستيراد الفعلي.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setResult({
        ok: false,
        error: 'حجم الملف يتجاوز 8MB. يرجى ضغط الصورة قبل الرفع.',
      });
      e.target.value = '';
      return;
    }

    setBusy(true);
    setResult(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذّر قراءة الملف المحلي.'));
        reader.readAsDataURL(file);
      });
      const res = await importMediaImage({
        mode: 'manual_upload',
        fileName: file.name,
        mimeType: file.type,
        dataBase64: dataUrl,
        title: titleInput.trim() || file.name.replace(/\.[^.]+$/, ''),
        attributionText: attributionInput.trim() || 'رفع يدوي قانوني',
        rightsCategory: 'user_uploaded',
      });
      setResult(res);
      if (res.ok && res.item) {
        onImported(res.item);
        setTitleInput('');
        setAttributionInput('');
      }
    } catch (err) {
      setResult({
        ok: false,
        error: err instanceof Error ? err.message : 'تعذّر رفع الملف.',
      });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="ios-card p-4 space-y-3" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
            <Link2 className="w-4 h-4 text-accent" />
            <span>استيراد من Pinterest ومصادر الصور (إلى مكتبة المساحة)</span>
          </h3>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            يجلب الخادم بايتات الصورة الحقيقية، يفحص التوقيع الثنائي (JPEG/PNG/WebP/GIF بحد 8MB)، يزيل التكرار عبر SHA-256، ويرفعها إلى حاوية{' '}
            <code className="font-mono text-[10px]">article-images</code> ويتحقق من قراءتها فعلياً قبل إعلان النجاح.
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'pinterest_pin', label: 'رابط Pin من Pinterest' },
              { id: 'direct_url', label: 'رابط صورة HTTPS مباشر' },
              { id: 'manual_upload', label: 'رفع ملف يدوي' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setMode(opt.id);
                setResult(null);
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer transition-colors ${
                mode === opt.id
                  ? 'border-accent bg-accent text-white'
                  : 'border-[var(--border-hairline)] text-ink-secondary hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'pinterest_pin' && (
        <div className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300/70 dark:border-amber-800 px-3 py-2 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold">التمييز بين صلاحيات Pinterest الرسمية:</p>
            <p className="leading-relaxed">
              • <strong>Trial Access</strong>: يتيح دبابيس الحساب المصرّح به فقط (لا يوفر بحثاً عاماً في Pinterest).<br />
              • <strong>Standard Access</strong>: يتطلب موافقة Pinterest الرسمية للوصول الأوسع.<br />
              • <strong>استيراد رابط Pin مباشر</strong>: يجرب الخادم جلبه عبر <code className="font-mono text-[10px]">PINTEREST_ACCESS_TOKEN</code> دون تجاوز أي حماية؛ وإذا تعذّر الوصول يعرض السبب بوضوح مع خيار الرفع اليدوي.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <input
          type="text"
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder="عنوان اختياري للصورة داخل المكتبة"
          className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
        />
        <input
          type="text"
          value={attributionInput}
          onChange={(e) => setAttributionInput(e.target.value)}
          placeholder="الإسناد أو ملاحظة الحقوق (داخلياً)"
          className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
        />
        <select
          value={rightsState}
          onChange={(e) => setRightsState(e.target.value as MediaRightsFiveState)}
          aria-label="حالة حقوق الصورة"
          className="min-h-[38px] px-2.5 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
        >
          {(Object.keys(MEDIA_RIGHTS_FIVE_STATE_META) as MediaRightsFiveState[]).map((key) => (
            <option key={key} value={key}>
              الحقوق: {MEDIA_RIGHTS_FIVE_STATE_META[key].label}
            </option>
          ))}
        </select>
      </div>

      {mode === 'manual_upload' ? (
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{busy ? 'جاري الفحص والرفع...' : 'اختيار صورة قانونية ورفعها فعلياً'}</span>
          </button>
          <span className="text-[11px] text-ink-muted">JPEG / PNG / WebP / GIF · حتى 8MB</span>
        </div>
      ) : (
        <form onSubmit={(e) => void handleUrlImport(e)} className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            required
            dir="ltr"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={
              mode === 'pinterest_pin'
                ? 'https://www.pinterest.com/pin/1234567890/'
                : 'https://example.org/path/to/image.jpg'
            }
            className="flex-1 min-h-[38px] px-3 bg-canvas hairline text-xs text-ink outline-none focus:border-accent text-left"
          />
          <button
            type="submit"
            disabled={busy || !urlInput.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            <span>{busy ? 'جاري التحقق والاستيراد...' : 'استيراد فعلي'}</span>
          </button>
        </form>
      )}

      {result && (
        <div
          className={`p-3 border text-xs space-y-1.5 ${
            result.ok
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
              : 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2 font-bold">
              {result.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>
                {result.ok
                  ? result.duplicate
                    ? 'تم العثور على نسخة مطابقة (SHA-256) في مكتبة المساحة دون تكرار.'
                    : 'تم الاستيراد الفعلي والتحقق من قابلية القراءة في Supabase Storage.'
                  : result.error}
              </span>
            </div>
            <span
              className={`px-2 py-0.5 text-[10px] font-bold ${
                result.ok
                  ? 'bg-emerald-600/15 text-emerald-900 dark:text-emerald-200 border border-emerald-500/30'
                  : 'bg-rose-600/15 text-rose-900 dark:text-rose-200 border border-rose-500/30'
              }`}
            >
              {result.ok ? 'تم استيراد الملف بنجاح' : 'فشل الاستيراد مع توضيح السبب'}
            </span>
          </div>
          {result.ok && result.publicUrl && (
            <div className="pr-6 space-y-0.5 text-[11px]">
              <p className="font-mono break-all text-left" dir="ltr">
                {result.publicUrl}
              </p>
              <p className="tabular-nums">
                الحجم: {Math.round((result.bytes || 0) / 1024)} KB · النوع: {result.mimeType} · المصدر: {result.provider}
                {result.contentHash ? ` · SHA-256: ${result.contentHash.slice(0, 12)}…` : ''}
              </p>
              {result.rightsWarning && <p className="font-semibold">{result.rightsWarning}</p>}
            </div>
          )}
          {!result.ok && result.fallbackSuggestion && (
            <p className="pr-6 text-[11px] opacity-90">{result.fallbackSuggestion}</p>
          )}
        </div>
      )}
    </div>
  );
};
