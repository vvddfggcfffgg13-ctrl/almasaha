import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Link2,
  Loader2,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { fetchFounderMediaLibrary, importMediaImage } from '../../services/mediaStudioService';
import type { FounderMediaLibraryItem } from '../../lib/mediaStudioTypes';

export interface EntityImageSelection {
  url: string;
  alt: string;
  libraryId?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  isPrimary?: boolean;
  verified?: boolean;
}

interface EntityImagePickerProps {
  entityLabel: string;
  entityName: string;
  currentUrl: string;
  currentAlt?: string;
  isPrimary?: boolean;
  onChange: (next: EntityImageSelection) => void;
  onClear: () => void;
  onNotify?: (message: string, tone: 'success' | 'error' | 'info') => void;
}

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

function isSafeDisplayUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const EntityImagePicker: React.FC<EntityImagePickerProps> = ({
  entityLabel,
  entityName,
  currentUrl,
  currentAlt = '',
  isPrimary = true,
  onChange,
  onClear,
  onNotify,
}) => {
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryItems, setLibraryItems] = useState<FounderMediaLibraryItem[]>([]);
  const [librarySearch, setLibrarySearch] = useState('');
  const [altDraft, setAltDraft] = useState(currentAlt);
  const [previewFailed, setPreviewFailed] = useState(false);
  const lastUploadedFingerprintRef = useRef<string>('');
  const activeUploadRef = useRef(false);

  const notify = (msg: string, tone: 'success' | 'error' | 'info') => {
    if (onNotify) onNotify(msg, tone);
  };

  const effectiveAlt = currentAlt || altDraft || `صورة ${entityName || entityLabel}`;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInlineError(null);

    if (activeUploadRef.current) {
      e.target.value = '';
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      const msg = 'نوع الملف غير مدعوم. يُسمح بصور JPEG / PNG / WebP / GIF / AVIF.';
      setInlineError(msg);
      notify(msg, 'error');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      const msg = 'حجم الصورة يتجاوز الحد المسموح (8MB). ضغّط الصورة وحاول مجدداً.';
      setInlineError(msg);
      notify(msg, 'error');
      e.target.value = '';
      return;
    }

    const fingerprint = `${file.name}:${file.size}:${file.lastModified}`;
    if (fingerprint === lastUploadedFingerprintRef.current && currentUrl) {
      notify('هذه الصورة مرفوعة ومربوطة حالياً — لا حاجة لإعادة الرفع.', 'info');
      e.target.value = '';
      return;
    }

    activeUploadRef.current = true;
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذّرت قراءة ملف الصورة من الجهاز.'));
        reader.readAsDataURL(file);
      });

      const res = await importMediaImage({
        mode: 'manual_upload',
        fileName: file.name,
        mimeType: file.type,
        dataBase64: dataUrl,
        title: `صورة ${entityLabel} ${entityName || file.name}`,
        attributionText: `رفع يدوي لصورة ${entityLabel}`,
        rightsCategory: 'user_uploaded',
      });

      if (res.ok && res.publicUrl && isSafeDisplayUrl(res.publicUrl)) {
        lastUploadedFingerprintRef.current = fingerprint;
        setPreviewFailed(false);
        const nextAlt = altDraft.trim() || currentAlt.trim() || `صورة ${entityName || entityLabel}`;
        setAltDraft(nextAlt);
        onChange({
          url: res.publicUrl,
          alt: nextAlt,
          libraryId: res.item?.id || null,
          sourceName: 'رفع يدوي (تخزين المجلة)',
          sourceUrl: res.publicUrl,
          license: 'مرفوعة يدوياً — بمسؤولية المحرر',
          isPrimary: true,
          verified: Boolean(res.verifiedReadable ?? true),
        });
        notify(
          res.duplicate
            ? 'الصورة موجودة مسبقاً في مكتبة المجلة (SHA-256) وتم ربطها دون تكرار الرفع.'
            : `تم رفع صورة ${entityLabel} إلى تخزين المجلة بنجاح.`,
          'success'
        );
      } else {
        const msg = res.error || 'فشل رفع الصورة إلى التخزين — بيانات النموذج ما زالت محفوظة.';
        setInlineError(msg);
        notify(msg, 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر رفع الصورة — بيانات النموذج لم تُفقد.';
      setInlineError(msg);
      notify(msg, 'error');
    } finally {
      activeUploadRef.current = false;
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleImportOrLinkUrl = async (mode: 'import' | 'direct') => {
    const target = urlInput.trim();
    if (!target) return;
    setInlineError(null);
    if (!isSafeDisplayUrl(target)) {
      const msg = 'الرابط غير صالح. يجب أن يبدأ بـ https:// أو http://.';
      setInlineError(msg);
      notify(msg, 'error');
      return;
    }

    if (mode === 'direct') {
      setPreviewFailed(false);
      const nextAlt = altDraft.trim() || currentAlt.trim() || `صورة ${entityName || entityLabel}`;
      setAltDraft(nextAlt);
      onChange({
        url: target,
        alt: nextAlt,
        libraryId: null,
        sourceName: 'رابط مباشر',
        sourceUrl: target,
        license: 'رابط خارجي — يرجى التحقق',
        isPrimary: true,
        verified: false,
      });
      setUrlInput('');
      notify('تم ربط رابط الصورة المباشر بنجاح.', 'success');
      return;
    }

    if (activeUploadRef.current) return;
    activeUploadRef.current = true;
    setUploading(true);
    try {
      const res = await importMediaImage({
        mode: 'direct_url',
        url: target,
        title: `صورة ${entityLabel} ${entityName || ''}`.trim(),
        attributionText: `مستوردة من مصدر خارجي: ${target}`,
        rightsCategory: 'rights_unclear',
      });
      if (res.ok && res.publicUrl && isSafeDisplayUrl(res.publicUrl)) {
        setPreviewFailed(false);
        const nextAlt = altDraft.trim() || currentAlt.trim() || `صورة ${entityName || entityLabel}`;
        setAltDraft(nextAlt);
        onChange({
          url: res.publicUrl,
          alt: nextAlt,
          libraryId: res.item?.id || null,
          sourceName: res.provider || 'استيراد إلى التخزين',
          sourceUrl: target,
          license: 'تحقّق من حقوق الصورة قبل النشر',
          isPrimary: true,
          verified: Boolean(res.verifiedReadable ?? true),
        });
        setUrlInput('');
        notify('تم استيراد الصورة إلى تخزين المجلة بنجاح.', 'success');
      } else {
        const msg =
          res.error || 'تعذّر تنزيل الصورة من الرابط — يمكنك استخدام خيار «ربط الرابط مباشرة» أو رفع الصورة من الجهاز.';
        setInlineError(msg);
        notify(msg, 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر استيراد الصورة من الرابط.';
      setInlineError(msg);
      notify(msg, 'error');
    } finally {
      activeUploadRef.current = false;
      setUploading(false);
    }
  };

  const handleToggleLibrary = async () => {
    const nextOpen = !libraryOpen;
    setLibraryOpen(nextOpen);
    if (!nextOpen || libraryItems.length > 0) return;
    setLibraryLoading(true);
    setInlineError(null);
    try {
      const items = await fetchFounderMediaLibrary();
      setLibraryItems(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر تحميل مكتبة وسائط المجلة.';
      setInlineError(msg);
      notify(msg, 'error');
    } finally {
      setLibraryLoading(false);
    }
  };

  const filteredLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return libraryItems;
    return libraryItems.filter(
      (item) =>
        (item.title || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.attributionText || '').toLowerCase().includes(q)
    );
  }, [libraryItems, librarySearch]);

  return (
    <div className="p-3.5 bg-surface-subtle border border-[var(--border-hairline)] space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        {currentUrl && !previewFailed ? (
          <img
            src={currentUrl}
            alt={effectiveAlt}
            loading="lazy"
            decoding="async"
            onError={() => setPreviewFailed(true)}
            className="w-16 h-16 rounded-full object-cover hairline bg-canvas shrink-0"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-canvas hairline flex items-center justify-center font-display text-xl text-ink-muted shrink-0">
            {(entityName || entityLabel || 'ص').slice(0, 1)}
          </div>
        )}
        <div className="flex-1 min-w-[220px] space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold text-ink">صورة {entityLabel} الشخصية</p>
            {currentUrl && isPrimary && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <Star className="w-2.5 h-2.5" />
                <span>صورة رئيسية</span>
              </span>
            )}
          </div>
          <p className="text-[11px] text-ink-muted">
            ارفع الصورة من جهازك، أو اختر من مكتبة وسائط المساحة المشتركة، أو اربط رابطاً مباشراً.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-accent text-white cursor-pointer hover:opacity-95">
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{currentUrl ? 'استبدال من الجهاز' : 'رفع صورة من الجهاز'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
                disabled={uploading}
              />
            </label>
            <button
              type="button"
              onClick={() => void handleToggleLibrary()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold border border-[var(--border-hairline)] bg-canvas text-ink hover:border-accent cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-accent" />
              <span>{libraryOpen ? 'إغلاق مكتبة الوسائط' : 'اختيار من مكتبة الوسائط'}</span>
            </button>
            {currentUrl && (
              <button
                type="button"
                onClick={() => {
                  setPreviewFailed(false);
                  lastUploadedFingerprintRef.current = '';
                  onClear();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-[var(--border-hairline)] text-rose-700 dark:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>إزالة الصورة</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {inlineError && (
        <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900 px-2.5 py-1.5">
          {inlineError}
        </p>
      )}

      {currentUrl && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <div className="space-y-1">
            <label className="text-[10.5px] font-semibold text-ink-muted">النص البديل (ALT) للصورة</label>
            <input
              type="text"
              value={altDraft || currentAlt}
              onChange={(e) => {
                const v = e.target.value;
                setAltDraft(v);
                onChange({ url: currentUrl, alt: v, isPrimary });
              }}
              placeholder={`صورة ${entityName || entityLabel}`}
              className="w-full min-h-[34px] px-2.5 bg-canvas hairline text-[11.5px] text-ink"
            />
          </div>
          <div className="flex items-end gap-2 text-[10.5px] text-ink-muted pb-1.5">
            {previewFailed ? (
              <span className="text-amber-700 dark:text-amber-300">
                تعذّرت معاينة الرابط حالياً — يُفضّل رفع الصورة إلى تخزين المجلة.
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>معاينة الصورة جاهزة للحفظ</span>
              </span>
            )}
          </div>
        </div>
      )}

      {libraryOpen && (
        <div className="p-3 bg-canvas border border-[var(--border-hairline)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-ink-secondary">
              مكتبة وسائط المساحة المشتركة ({filteredLibrary.length})
            </p>
            <div className="relative flex-1 max-w-[240px]">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="بحث باسم الصورة..."
                className="w-full min-h-[30px] pr-7 pl-2 bg-surface-subtle hairline text-[11px] text-ink"
              />
            </div>
          </div>
          {libraryLoading ? (
            <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              <span>جارٍ تحميل الصور...</span>
            </p>
          ) : filteredLibrary.length === 0 ? (
            <p className="text-[11px] text-ink-muted">لا توجد صور مطابقة في مكتبة الوسائط حالياً.</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto">
              {filteredLibrary.slice(0, 48).map((item) => {
                const chosenUrl = item.currentUrl || item.thumbUrl || item.originalUrl;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPreviewFailed(false);
                      const nextAlt = item.title || `صورة ${entityName || entityLabel}`;
                      setAltDraft(nextAlt);
                      onChange({
                        url: chosenUrl,
                        alt: nextAlt,
                        libraryId: item.id,
                        sourceName: 'مكتبة وسائط المساحة',
                        sourceUrl: chosenUrl,
                        license: item.license || 'مكتبة المجلة',
                        isPrimary: true,
                        verified: true,
                      });
                      setLibraryOpen(false);
                      notify('تم اختيار الصورة من مكتبة الوسائط المشتركة.', 'success');
                    }}
                    title={item.title}
                    className="group relative aspect-square overflow-hidden hairline bg-surface-subtle hover:border-accent cursor-pointer"
                  >
                    <img
                      src={item.thumbUrl || item.currentUrl || item.originalUrl}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="url"
          dir="ltr"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="https://... رابط صورة مباشر أو من مصدر موثوق"
          className="flex-1 min-h-[36px] px-3 bg-canvas hairline text-xs text-ink text-left"
        />
        <button
          type="button"
          disabled={uploading || !urlInput.trim()}
          onClick={() => void handleImportOrLinkUrl('import')}
          className="min-h-[36px] px-3 bg-canvas hairline hover:border-accent text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Link2 className="w-3.5 h-3.5 text-accent" />
          <span>استيراد للمجلة</span>
        </button>
        <button
          type="button"
          disabled={uploading || !urlInput.trim()}
          onClick={() => void handleImportOrLinkUrl('direct')}
          className="min-h-[36px] px-3 bg-canvas hairline hover:border-accent text-xs font-semibold text-ink-secondary cursor-pointer disabled:opacity-50"
        >
          ربط مباشر
        </button>
      </div>
    </div>
  );
};
