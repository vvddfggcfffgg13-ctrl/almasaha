import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plus,
  Search,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { uploadMediaFileWithProgress } from '../../services/adminService';
import { searchSmartEditorMedia } from '../../services/aiService';
import { GlobalImageEnginePanel } from './GlobalImageEnginePanel';
import { NonDestructiveImageEditor } from './NonDestructiveImageEditor';
import {
  renderEditorialCoverPng,
  type EditorialCoverLayout,
  type EditorialCoverTheme,
} from '../../lib/editorialCoverDesigner';
import { STORAGE_BUCKETS } from '../../lib/supabase';
import type {
  SmartEditorBlock,
  SmartEditorGeneratedDraft,
  SmartMediaCandidate,
} from '../../lib/aiTypes';

interface SmartEditorMediaStudioProps {
  draft: SmartEditorGeneratedDraft;
  actorId?: string;
  categoryName: string;
  onUpdateCover: (patch: { suggestedCoverUrl?: string; coverCaption?: string }) => void;
  onInsertInlineImage: (imageBlock: SmartEditorBlock) => void;
  onReplaceInlineImage: (blockIndex: number, imageBlock: SmartEditorBlock) => void;
  replaceTargetIndex: number | null;
  onClearReplaceTarget: () => void;
}

const LAYOUT_OPTIONS: Array<{ id: EditorialCoverLayout; label: string }> = [
  { id: 'classic', label: 'كلاسيكي صحفي' },
  { id: 'framed', label: 'مؤطّر حديث' },
  { id: 'clean', label: 'صورة صافية' },
];

const THEME_OPTIONS: Array<{ id: EditorialCoverTheme; label: string; swatch: string }> = [
  { id: 'ink', label: 'حبر داكن', swatch: 'bg-[#1b2332]' },
  { id: 'warm', label: 'دفء بغدادي', swatch: 'bg-[#3d261b]' },
  { id: 'slate', label: 'أردوازي هادئ', swatch: 'bg-[#153137]' },
];

export function SmartEditorMediaStudio({
  draft,
  actorId,
  categoryName,
  onUpdateCover,
  onInsertInlineImage,
  onReplaceInlineImage,
  replaceTargetIndex,
  onClearReplaceTarget,
}: SmartEditorMediaStudioProps) {
  const { role } = useAuth();
  const isFounder = role === 'founder';
  const { toast } = useToast();
  const [globalEngineMode, setGlobalEngineMode] = useState<'cover' | 'inline' | null>(null);
  const [coverEditorOpen, setCoverEditorOpen] = useState(false);

  // Cover search & studio state
  const [coverQuery, setCoverQuery] = useState('');
  const [coverSearching, setCoverSearching] = useState(false);
  const [coverResults, setCoverResults] = useState<SmartMediaCandidate[]>([]);
  const [coverArchive, setCoverArchive] = useState<SmartMediaCandidate[]>([]);
  const [coverSearchError, setCoverSearchError] = useState<string | null>(null);
  const [coverSearchedOnce, setCoverSearchedOnce] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Canvas Cover Studio
  const [studioOpen, setStudioOpen] = useState(false);
  const [coverLayout, setCoverLayout] = useState<EditorialCoverLayout>('classic');
  const [coverTheme, setCoverTheme] = useState<EditorialCoverTheme>('ink');
  const [designingCover, setDesigningCover] = useState(false);
  const [designedPreviewUrl, setDesignedPreviewUrl] = useState<string | null>(null);
  const [designedFile, setDesignedFile] = useState<File | null>(null);
  const [usedBgPhoto, setUsedBgPhoto] = useState<boolean>(false);

  // Inline image search state
  const [inlineQuery, setInlineQuery] = useState('');
  const [inlineSearching, setInlineSearching] = useState(false);
  const [inlineResults, setInlineResults] = useState<SmartMediaCandidate[]>([]);
  const [inlineArchive, setInlineArchive] = useState<SmartMediaCandidate[]>([]);
  const [inlineSearchError, setInlineSearchError] = useState<string | null>(null);
  const [inlineSearchedOnce, setInlineSearchedOnce] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);

  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const inlineFileInputRef = useRef<HTMLInputElement>(null);
  const inlineSectionRef = useRef<HTMLDivElement>(null);

  const contentSnippet = draft.blocks
    .filter((b) => b.text?.trim())
    .slice(0, 3)
    .map((b) => b.text!.trim())
    .join(' ')
    .slice(0, 500);

  const existingInlineUrls = draft.blocks
    .filter((b) => b.block_type === 'image' && b.url)
    .map((b) => b.url!);

  useEffect(() => {
    if (replaceTargetIndex !== null && inlineSectionRef.current) {
      inlineSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [replaceTargetIndex]);

  const handleSearchCover = async () => {
    if (coverSearching) return;
    setCoverSearching(true);
    setCoverSearchError(null);
    setCoverSearchedOnce(true);
    try {
      const res = await searchSmartEditorMedia({
        title: draft.title,
        contentSnippet,
        customQuery: coverQuery.trim() || undefined,
        categorySlug: draft.suggestedCategorySlug,
        keywords: draft.imageSearchKeywords,
        mode: 'cover',
        excludeUrls: draft.suggestedCoverUrl ? [draft.suggestedCoverUrl] : [],
      });
      setCoverResults(res.results);
      setCoverArchive(res.archiveSuggestions);
      if (res.externalServiceError) {
        setCoverSearchError(res.externalServiceError);
      } else if (res.results.length === 0 && res.archiveSuggestions.length === 0) {
        setCoverSearchError(
          'لم يُعثر على صور مطابقة بدرجة كافية لعنوان هذا المقال. جرّب عبارة بحث أدق أو ارفع صورة من جهازك أو صمّم غلافاً خاصاً.'
        );
      }
    } catch (err) {
      setCoverResults([]);
      setCoverArchive([]);
      setCoverSearchError(
        err instanceof Error
          ? err.message
          : 'تعذّر البحث عن أغلفة مطابقة للموضوع حالياً. يمكنك رفع صورة من جهازك أو تصميم غلاف تحريري خاص.'
      );
    } finally {
      setCoverSearching(false);
    }
  };

  const handleSearchInline = async () => {
    if (inlineSearching) return;
    setInlineSearching(true);
    setInlineSearchError(null);
    setInlineSearchedOnce(true);
    try {
      const exclude = [...existingInlineUrls];
      if (draft.suggestedCoverUrl) exclude.push(draft.suggestedCoverUrl);
      const res = await searchSmartEditorMedia({
        title: draft.title,
        contentSnippet,
        customQuery: inlineQuery.trim() || undefined,
        categorySlug: draft.suggestedCategorySlug,
        keywords: draft.imageSearchKeywords,
        mode: 'inline',
        excludeUrls: exclude,
      });
      setInlineResults(res.results);
      setInlineArchive(res.archiveSuggestions);
      if (res.externalServiceError) {
        setInlineSearchError(res.externalServiceError);
      } else if (res.results.length === 0 && res.archiveSuggestions.length === 0) {
        setInlineSearchError(
          'لم يُعثر على صور توضيحية مطابقة للموضوع. جرّب وصفاً آخر أو ارفع صورة من جهازك.'
        );
      }
    } catch (err) {
      setInlineResults([]);
      setInlineArchive([]);
      setInlineSearchError(
        err instanceof Error
          ? err.message
          : 'تعذّر البحث عن صور توضيحية حالياً. يمكنك رفع صورة من جهازك مباشرة.'
      );
    } finally {
      setInlineSearching(false);
    }
  };

  const handleUploadCoverFile = async (file: File) => {
    if (!actorId) {
      toast('يجب تسجيل الدخول لرفع صورة الغلاف.', 'error');
      return;
    }
    setUploadingCover(true);
    try {
      const asset = await uploadMediaFileWithProgress(
        STORAGE_BUCKETS.articleCovers,
        file,
        actorId,
        'ai-covers',
        draft.title
      );
      if (!asset.public_url) throw new Error('لم يُرجع التخزين رابط الغلاف.');
      onUpdateCover({
        suggestedCoverUrl: asset.public_url,
        coverCaption: draft.coverCaption || draft.title,
      });
      toast('تم رفع صورة الغلاف وربطها بالمسودة.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع صورة الغلاف.', 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadInlineFile = async (file: File) => {
    if (!actorId) {
      toast('يجب تسجيل الدخول لرفع صورة داخل المقال.', 'error');
      return;
    }
    setUploadingInline(true);
    try {
      const asset = await uploadMediaFileWithProgress(
        STORAGE_BUCKETS.articleImages,
        file,
        actorId,
        'ai-inline',
        draft.title
      );
      if (!asset.public_url) throw new Error('لم يُرجع التخزين رابط الصورة.');
      const block: SmartEditorBlock = {
        block_type: 'image',
        url: asset.public_url,
        alt: `صورة توضيحية لمقال: ${draft.title}`,
        caption: draft.title,
        sourceName: 'ملف مرفوع من جهازك',
      };
      if (replaceTargetIndex !== null) {
        onReplaceInlineImage(replaceTargetIndex, block);
        onClearReplaceTarget();
        toast('تم استبدال الصورة داخل المقال.', 'success');
      } else {
        onInsertInlineImage(block);
        toast('تمت إضافة الصورة داخل متن المقال.', 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الصورة.', 'error');
    } finally {
      setUploadingInline(false);
    }
  };

  const handleGenerateDesignedCover = async (layoutOverride?: EditorialCoverLayout, themeOverride?: EditorialCoverTheme) => {
    const layout = layoutOverride ?? coverLayout;
    const theme = themeOverride ?? coverTheme;
    setDesigningCover(true);
    try {
      const bgCandidate =
        draft.suggestedCoverUrl &&
        !draft.suggestedCoverUrl.startsWith('data:image/')
          ? draft.suggestedCoverUrl
          : undefined;
      const out = await renderEditorialCoverPng({
        title: draft.title,
        subtitle: draft.subtitle,
        categoryName,
        imageUrl: bgCandidate,
        layout,
        theme,
      });
      setDesignedPreviewUrl(out.dataUrl);
      setDesignedFile(out.file);
      setUsedBgPhoto(out.usedBackgroundImage);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'تعذّر إنشاء تصميم الغلاف التحريري.',
        'error'
      );
    } finally {
      setDesigningCover(false);
    }
  };

  const handleApplyDesignedCover = async () => {
    if (!designedPreviewUrl || !designedFile) return;
    if (actorId) {
      setUploadingCover(true);
      try {
        const asset = await uploadMediaFileWithProgress(
          STORAGE_BUCKETS.articleCovers,
          designedFile,
          actorId,
          'editorial-studio',
          draft.title
        );
        if (asset.public_url) {
          onUpdateCover({
            suggestedCoverUrl: asset.public_url,
            coverCaption: draft.coverCaption || `غلاف تحريري — ${draft.title}`,
          });
          toast('تم رفع وتطبيق الغلاف التحريري الخاص على المسودة.', 'success');
          return;
        }
      } catch {
        // Graceful fallback to local dataUrl preview if storage upload is temporarily unavailable
      } finally {
        setUploadingCover(false);
      }
    }
    onUpdateCover({
      suggestedCoverUrl: designedPreviewUrl,
      coverCaption: draft.coverCaption || `غلاف تحريري — ${draft.title}`,
    });
    toast('تم تطبيق الغلاف التحريري على المعاينة. يُفضّل رفعه إلى التخزين عند الحفظ النهائي.', 'success');
  };

  const handlePickInlineCandidate = (candidate: SmartMediaCandidate) => {
    const block: SmartEditorBlock = {
      block_type: 'image',
      url: candidate.url,
      alt: candidate.alt,
      caption: `${candidate.caption}${candidate.attribution ? ` — تصوير/مصدر: ${candidate.attribution}` : ''}`,
      sourceName: candidate.sourceName,
    };
    if (replaceTargetIndex !== null) {
      onReplaceInlineImage(replaceTargetIndex, block);
      onClearReplaceTarget();
      toast('تم استبدال الصورة داخل المقال بصورة مطابقة للموضوع.', 'success');
    } else {
      onInsertInlineImage(block);
      toast('تم إدراج الصورة التوضيحية داخل المقال.', 'success');
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. EDITORIAL COVER STUDIO (Distinct from inline images) */}
      <div className="p-4 rounded-2xl bg-surface/65 hairline space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-accent" />
            <span>الغلاف التحريري (16:9 — مستقل عن الصور الداخلية)</span>
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {isFounder && (
              <button
                type="button"
                onClick={() => setGlobalEngineMode('cover')}
                className="px-2.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>محرك الصور العالمي / AI</span>
              </button>
            )}
            {isFounder && draft.suggestedCoverUrl && (
              <button
                type="button"
                onClick={() => setCoverEditorOpen(true)}
                className="px-2.5 py-1.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>تحرير الغلاف</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !studioOpen;
                setStudioOpen(next);
                if (next && !designedPreviewUrl) {
                  void handleGenerateDesignedCover();
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-accent-soft text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{studioOpen ? 'إخفاء استوديو الغلاف' : 'تصميم غلاف خاص'}</span>
            </button>
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverFileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {uploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>رفع غلاف</span>
            </button>
            <input
              ref={coverFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadCoverFile(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {(draft.coverVisualConcept || draft.coverSuggestion) && (
          <p className="text-xs text-ink-secondary leading-relaxed">
            <strong>تصوّر الغلاف المرتبط بهذا المقال:</strong>{' '}
            {draft.coverVisualConcept || draft.coverSuggestion}
          </p>
        )}

        {/* Current Cover Preview */}
        {draft.suggestedCoverUrl ? (
          <div className="relative rounded-xl overflow-hidden hairline bg-surface-subtle max-w-md">
            <img
              src={draft.suggestedCoverUrl}
              alt={draft.coverCaption || draft.title}
              className="w-full aspect-[16/9] object-cover"
            />
            <button
              type="button"
              onClick={() => onUpdateCover({ suggestedCoverUrl: '' })}
              aria-label="إزالة صورة الغلاف"
              className="absolute top-2 left-2 p-1.5 rounded-lg bg-black/65 hover:bg-rose-600 text-white cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-dashed border-border text-xs text-ink-muted text-center">
            لم يتم تحديد صورة غلاف بعد — يمكنك البحث عن صورة مطابقة، رفع ملف، أو تصميم غلاف تحريري خاص.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] text-ink-muted">رابط أو مسار صورة الغلاف (تعديل يدوي)</span>
            <input
              type="text"
              dir="ltr"
              value={draft.suggestedCoverUrl}
              onChange={(e) => onUpdateCover({ suggestedCoverUrl: e.target.value })}
              placeholder="https://... أو /editorial-covers/..."
              className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono outline-none focus:border-accent"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] text-ink-muted">تعليق الغلاف (Caption)</span>
            <input
              type="text"
              value={draft.coverCaption}
              onChange={(e) => onUpdateCover({ coverCaption: e.target.value })}
              className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
            />
          </label>
        </div>

        {/* Cover Studio Generator */}
        {studioOpen && (
          <div className="p-4 rounded-xl bg-surface hairline space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-ink">استوديو الغلاف التحريري (1200×675 PNG)</p>
                <p className="text-[11px] text-ink-muted">
                  ينشئ غلافاً خاصاً بهذا المقال بخط عربي واضح وهوية مجلة المساحة دون نصوص مشوهة.
                </p>
              </div>
              <button
                type="button"
                disabled={designingCover}
                onClick={() => void handleGenerateDesignedCover()}
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {designingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Palette className="w-3.5 h-3.5" />}
                <span>إعادة توليد التصميم</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-ink-muted">التكوين:</span>
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setCoverLayout(opt.id);
                      void handleGenerateDesignedCover(opt.id, coverTheme);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer ${
                      coverLayout === opt.id
                        ? 'bg-accent text-white font-semibold'
                        : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-ink-muted">الطابع:</span>
                {THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setCoverTheme(t.id);
                      void handleGenerateDesignedCover(coverLayout, t.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1.5 cursor-pointer ${
                      coverTheme === t.id
                        ? 'bg-ink text-surface font-semibold'
                        : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${t.swatch}`} />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {designedPreviewUrl && (
              <div className="space-y-2">
                <img
                  src={designedPreviewUrl}
                  alt="معاينة الغلاف التحريري"
                  className="w-full max-w-lg aspect-[16/9] rounded-xl hairline"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => void handleApplyDesignedCover()}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    اعتماد هذا الغلاف للمقال
                  </button>
                  <a
                    href={designedPreviewUrl}
                    download={`almasaha-cover-${Date.now()}.png`}
                    className="px-3 py-1.5 rounded-lg admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تنزيل PNG</span>
                  </a>
                  {!usedBgPhoto && draft.suggestedCoverUrl && (
                    <span className="text-[11px] text-ink-muted">
                      (استُخدمت خلفية لونية أنيقة لأن الصورة الخارجية لم تسمح بالدمج CORS)
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Topic-Matched Cover Search */}
        <div className="space-y-2 pt-1">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={coverQuery}
              onChange={(e) => setCoverQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearchCover();
                }
              }}
              placeholder="ابحث عن صورة غلاف مطابقة لموضوع المقال (اتركه فارغاً للبحث حسب العنوان تلقائياً)..."
              className="flex-1 min-h-[36px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
            />
            <button
              type="button"
              disabled={coverSearching}
              onClick={() => void handleSearchCover()}
              className="min-h-[36px] px-3.5 rounded-xl bg-surface-subtle hover:bg-accent-soft text-xs font-semibold text-ink hover:text-accent inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {coverSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>بحث عن غلاف مطابق</span>
            </button>
          </div>

          {coverSearchError && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{coverSearchError}</span>
            </div>
          )}

          {coverSearchedOnce && (coverResults.length > 0 || coverArchive.length > 0) && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[...coverResults.slice(0, 4), ...coverArchive.slice(0, 4)].slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onUpdateCover({
                        suggestedCoverUrl: item.url,
                        coverCaption: item.caption,
                      });
                      toast('تم اختيار صورة الغلاف المطابقة للموضوع.', 'success');
                    }}
                    className="group text-right rounded-xl overflow-hidden bg-surface hairline hover:border-accent cursor-pointer transition-colors"
                  >
                    <div className="relative aspect-[16/10] bg-surface-subtle">
                      <img src={item.thumbUrl} alt={item.alt} className="w-full h-full object-cover" loading="lazy" />
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold">
                        تطابق {item.matchScore}%
                      </span>
                    </div>
                    <div className="p-2 space-y-0.5">
                      <p className="text-[11px] font-semibold text-ink line-clamp-1">{item.title}</p>
                      <p className="text-[10px] text-ink-muted line-clamp-1">{item.sourceName}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. INLINE ARTICLE IMAGES (Strictly topic-matched & separate from cover) */}
      <div ref={inlineSectionRef} className="p-4 rounded-2xl bg-surface/65 hairline space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-accent" />
              <span>الصور التوضيحية داخل المقال (Wikimedia Commons + أرشيف المساحة)</span>
            </h3>
            {replaceTargetIndex !== null && (
              <p className="text-[11px] text-accent font-semibold">
                وضع الاستبدال نشط للصورة رقم ({replaceTargetIndex + 1}) داخل المقال —{' '}
                <button
                  type="button"
                  onClick={onClearReplaceTarget}
                  className="underline cursor-pointer"
                >
                  إلغاء الاستبدال
                </button>
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {isFounder && (
              <button
                type="button"
                onClick={() => setGlobalEngineMode('inline')}
                className="px-2.5 py-1.5 rounded-lg bg-accent-soft text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>بحث عالمي / AI</span>
              </button>
            )}
            <button
              type="button"
              disabled={uploadingInline}
              onClick={() => inlineFileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {uploadingInline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>رفع صورة داخلية</span>
            </button>
            <input
              ref={inlineFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadInlineFile(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={inlineQuery}
            onChange={(e) => setInlineQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSearchInline();
              }
            }}
            placeholder="ابحث عن صورة توضيحية مرتبطة بفقرة معيّنة (مثال: شارع المتنبي بغداد، تلوث بيئي، مكتبة عربية)..."
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={inlineSearching}
            onClick={() => void handleSearchInline()}
            className="min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            {inlineSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>بحث عن صور للموضوع</span>
          </button>
        </div>

        {inlineSearchError && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{inlineSearchError}</span>
          </div>
        )}

        {inlineSearchedOnce && (inlineResults.length > 0 || inlineArchive.length > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[...inlineResults.slice(0, 6), ...inlineArchive.slice(0, 2)].map((item) => (
              <div
                key={item.id}
                className="rounded-xl overflow-hidden bg-surface hairline flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/10] bg-surface-subtle">
                    <img src={item.thumbUrl} alt={item.alt} className="w-full h-full object-cover" loading="lazy" />
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold">
                      تطابق {item.matchScore}%
                    </span>
                  </div>
                  <div className="p-2 space-y-0.5">
                    <p className="text-[11px] font-semibold text-ink line-clamp-1">{item.title}</p>
                    <p className="text-[10px] text-ink-muted line-clamp-1">{item.relevanceReason}</p>
                    <p className="text-[9px] text-ink-muted line-clamp-1">
                      {item.sourceName}{item.license ? ` · ${item.license}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handlePickInlineCandidate(item)}
                  className="m-2 mt-0 py-1.5 rounded-lg bg-accent-soft hover:bg-accent text-accent hover:text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{replaceTargetIndex !== null ? 'استبدال الصورة' : 'إدراج في المقال'}</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {draft.inlineImageNotes.length > 0 && (
          <div className="space-y-1 pt-1">
            <span className="text-[11px] font-semibold text-ink-muted">ملاحظات الصور المقترحة لهذا المقال:</span>
            <ul className="text-xs text-ink-secondary list-disc pr-5 space-y-1">
              {draft.inlineImageNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {isFounder && globalEngineMode && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center p-3 sm:p-5 overflow-y-auto"
          dir="rtl"
        >
          <div className="w-full max-w-6xl bg-canvas rounded-3xl p-4 sm:p-5 my-4">
            <GlobalImageEnginePanel
              initialTitle={draft.title}
              initialContent={contentSnippet}
              mode={globalEngineMode}
              compact
              linkedContentType="article"
              linkedContentTitle={draft.title}
              onClose={() => setGlobalEngineMode(null)}
              onSelectImage={(payload) => {
                if (globalEngineMode === 'cover') {
                  onUpdateCover({
                    suggestedCoverUrl: payload.url,
                    coverCaption: `${payload.caption}${payload.attribution ? ` — ${payload.attribution}` : ''}`,
                  });
                } else {
                  const block: SmartEditorBlock = {
                    block_type: 'image',
                    url: payload.url,
                    alt: payload.alt,
                    caption: `${payload.caption}${payload.attribution ? ` — ${payload.attribution}` : ''}`,
                    sourceName: payload.sourceName,
                  };
                  if (replaceTargetIndex !== null) {
                    onReplaceInlineImage(replaceTargetIndex, block);
                    onClearReplaceTarget();
                  } else {
                    onInsertInlineImage(block);
                  }
                }
                setGlobalEngineMode(null);
              }}
            />
          </div>
        </div>
      )}

      {isFounder && coverEditorOpen && draft.suggestedCoverUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          dir="rtl"
        >
          <div className="w-full max-w-5xl my-auto">
            <NonDestructiveImageEditor
              imageUrl={draft.suggestedCoverUrl}
              imageTitle={draft.title || 'غلاف المقال'}
              onSaveVersion={(result) => {
                onUpdateCover({ suggestedCoverUrl: result.dataUrl });
                setCoverEditorOpen(false);
                toast('تم تطبيق النسخة المعدّلة كغلاف دون حذف الأصل.', 'success');
              }}
              onClose={() => setCoverEditorOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
