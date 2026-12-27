import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Feather,
  Image as ImageIcon,
  PenLine,
  Send,
  SplitSquareHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError, STORAGE_BUCKETS } from '../../lib/supabase';
import {
  createEditorialReview,
  fetchEditorialReviews,
  saveArticle,
  uploadMediaFile,
} from '../../services/adminService';
import { editorialDecisionLabel, formatArabicDate, isEditorOrHigher } from '../../lib/utils';
import {
  ARABIC_METERS,
  CLASSICAL_POETRY_THEMES,
  CLASSICAL_POETRY_TYPES,
  formatPoemMetaSubtitle,
  HEMISTICH_SEPARATOR,
  inferPoetrySpecialty,
  IRAQI_EXTRA_LETTERS,
  IRAQI_POETRY_CATEGORY_SLUG,
  IRAQI_POETRY_THEMES,
  IRAQI_POETRY_TYPE_VALUES,
  IRAQI_POETRY_TYPES,
  isClassicalPoetryType,
  isIraqiPopularPoem,
  isVerticalHemistichType,
  LEGACY_TAFEELA_FREE_TYPES,
  normalizeClassicalPoetryForm,
  parsePoemMetaSubtitle,
  POETRY_SPECIALTIES,
  shouldShowMeter,
  shouldShowRhyme,
  type PoetrySpecialty,
} from '../../lib/poetryConfig';
import { PoemView } from '../articles/PoemView';
import { PoemCover } from '../articles/PoemCover';
import type {
  Article,
  ArticleStatus,
  Author,
  Category,
  EditorialDecision,
  EditorialReview,
} from '../../types/database';

type PoetryTrack = 'classical' | 'iraqi';

interface PoemEditorProps {
  initial?: Article | null;
  categories: Category[];
  authors: Author[];
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Independent mobile-first RTL poetry editor.
 * Reuses `public.articles` (`kind = 'poem'`, `blocks = []`) and `public.editorial_reviews`
 * with zero database schema changes. Preserves Iraqi letters (گ، چ، ژ، پ) verbatim.
 */
export function PoemEditor({
  initial,
  categories,
  authors,
  onClose,
  onSaved,
}: PoemEditorProps) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const canPublish = isEditorOrHigher(role);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const initialParsedMeta = useMemo(
    () => parsePoemMetaSubtitle(initial?.subtitle),
    [initial?.subtitle]
  );

  const initialTrack: PoetryTrack = useMemo(() => {
    if (!initial) return 'classical';
    return isIraqiPopularPoem(initial) ? 'iraqi' : 'classical';
  }, [initial]);

  const initialFormSelection = useMemo(() => {
    const rawType = (initial?.poetry_type ?? '').trim();
    if (!rawType) {
      return { selected: initialTrack === 'iraqi' ? 'الشعر الشعبي العمودي' : 'عمودي', custom: '' };
    }
    if (initialTrack === 'iraqi') {
      if (IRAQI_POETRY_TYPE_VALUES.has(rawType)) {
        return { selected: rawType, custom: '' };
      }
      return { selected: 'أخرى', custom: rawType };
    }
    if (isClassicalPoetryType(rawType)) {
      return { selected: normalizeClassicalPoetryForm(rawType), custom: '' };
    }
    return { selected: 'أخرى', custom: rawType };
  }, [initial?.poetry_type, initialTrack]);

  const availableAuthors = canPublish
    ? authors
    : authors.filter((a) => user?.id && a.user_id === user.id);

  const defaultCategoryId = useMemo(() => {
    if (initial?.category_id) return initial.category_id;
    const preferredSlug = initialTrack === 'iraqi' ? IRAQI_POETRY_CATEGORY_SLUG : 'poetry';
    const matched = categories.find((c) => c.slug.toLowerCase() === preferredSlug);
    return matched?.id ?? categories[0]?.id ?? '';
  }, [initial?.category_id, initialTrack, categories]);

  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [coverPreviewMode, setCoverPreviewMode] = useState<'hero' | 'card'>('hero');
  const [showExcerptOnCover, setShowExcerptOnCover] = useState(true);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [track, setTrack] = useState<PoetryTrack>(initialTrack);
  const [selectedForm, setSelectedForm] = useState(initialFormSelection.selected);
  const [customForm, setCustomForm] = useState(initialFormSelection.custom);
  const [meter, setMeter] = useState(initialParsedMeta.meter ?? '');
  const [rhyme, setRhyme] = useState(initialParsedMeta.rhyme ?? '');
  const [rawi, setRawi] = useState(initialParsedMeta.rawi ?? '');
  const [theme, setTheme] = useState(initialParsedMeta.theme ?? '');
  const [extraNote, setExtraNote] = useState(initialParsedMeta.extraNote ?? '');
  const [specialty, setSpecialty] = useState<PoetrySpecialty>(
    initial
      ? inferPoetrySpecialty(initial)
      : initialTrack === 'iraqi'
      ? 'الشعر الشعبي العراقي'
      : 'الشعر العمودي والبحور'
  );
  const [bodyText, setBodyText] = useState(initial?.body_text ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [poetName, setPoetName] = useState(
    () => initialParsedMeta.poetName ?? initial?.author?.display_name ?? ''
  );
  const [authorId, setAuthorId] = useState(initial?.author_id ?? '');
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? 'draft');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.cover_caption ?? '');
  const [scheduledAt, setScheduledAt] = useState(
    initial?.scheduled_at ? initial.scheduled_at.slice(0, 16) : ''
  );
  const [isFeatured, setIsFeatured] = useState(initial?.is_featured ?? false);
  const [isEditorsPick, setIsEditorsPick] = useState(initial?.is_editors_pick ?? false);
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true);
  const [allowComments, setAllowComments] = useState(initial?.allow_comments ?? true);
  const [seoDescription, setSeoDescription] = useState(initial?.seo_description ?? '');

  const [reviews, setReviews] = useState<EditorialReview[]>([]);
  const [reviewDecision, setReviewDecision] = useState<EditorialDecision>('approved');
  const [reviewNote, setReviewNote] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const isIraqi = track === 'iraqi';
  const effectivePoetryType =
    selectedForm === 'أخرى' ? customForm.trim() || 'أخرى' : selectedForm;
  const showMeterField = !isIraqi && shouldShowMeter(effectivePoetryType);
  const showRhymeFields = shouldShowRhyme(effectivePoetryType);
  const isVerticalForm = isVerticalHemistichType(effectivePoetryType);
  const formOptions = isIraqi ? IRAQI_POETRY_TYPES : [...CLASSICAL_POETRY_TYPES, { value: 'أخرى', label: 'شكل شعري آخر', description: '' }];
  const themeOptions = isIraqi ? IRAQI_POETRY_THEMES : CLASSICAL_POETRY_THEMES;

  useEffect(() => {
    if (!initial?.id) return;
    fetchEditorialReviews(initial.id)
      .then(setReviews)
      .catch(() => {
        // Role may not have reviews yet
      });
  }, [initial?.id]);

  const suggestSpecialtyFor = (nextTrack: PoetryTrack, nextForm: string): PoetrySpecialty => {
    if (nextTrack === 'iraqi') return 'الشعر الشعبي العراقي';
    if (nextForm === 'عمودي' || nextForm === 'العمودي') return 'الشعر العمودي والبحور';
    if (nextForm === 'قصيدة نثر' || LEGACY_TAFEELA_FREE_TYPES.has(nextForm)) {
      return 'الشعر الحر وقصيدة النثر';
    }
    return 'الشعر الفصيح';
  };

  // Non-destructive switching: preserve entered meter/rhyme/rawi in state so switching forms
  // and returning back never wipes out the editor's work.
  const handleTrackChange = (nextTrack: PoetryTrack) => {
    setTrack(nextTrack);
    const defaultForm = nextTrack === 'iraqi' ? 'الشعر الشعبي العمودي' : 'عمودي';
    setSelectedForm(defaultForm);
    setCustomForm('');
    setSpecialty(suggestSpecialtyFor(nextTrack, defaultForm));

    const targetSlug = nextTrack === 'iraqi' ? IRAQI_POETRY_CATEGORY_SLUG : 'poetry';
    const matched = categories.find((c) => c.slug.toLowerCase() === targetSlug);
    if (matched) setCategoryId(matched.id);
  };

  const handleFormChange = (nextForm: string) => {
    setSelectedForm(nextForm);
    if (nextForm !== 'أخرى') {
      setCustomForm('');
    }
    setSpecialty(suggestSpecialtyFor(track, nextForm));
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBodyText((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    const next = bodyText.slice(0, start) + snippet + bodyText.slice(end);
    setBodyText(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!allowedTypes.includes(file.type)) {
      toast('صيغة الصورة غير مدعومة. اختر JPG أو PNG أو WebP أو AVIF.', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('حجم الصورة كبير جداً. الحد الأقصى المسموح هو 8 ميجابايت.', 'error');
      return;
    }
    setUploadingCover(true);
    try {
      const asset = await uploadMediaFile(
        STORAGE_BUCKETS.articleCovers,
        file,
        user.id,
        'covers',
        title || 'poem'
      );
      if (!asset.public_url) throw new Error('لم يُرجع التخزين رابطاً صالحاً للصورة.');
      setCoverUrl(asset.public_url);
      toast(coverUrl ? 'تم استبدال صورة غلاف القصيدة بنجاح.' : 'تم رفع صورة غلاف القصيدة بنجاح.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر رفع الصورة.'), 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = () => {
    setCoverUrl('');
    setCoverCaption('');
    toast('تم حذف صورة الغلاف والعودة إلى التصميم الأدبي الافتراضي.', 'info');
  };

  const selectedAuthorName = authors.find((a) => a.id === authorId)?.display_name;
  const effectivePoetName = poetName.trim() || selectedAuthorName || undefined;

  const currentMeta = useMemo(
    () => ({
      poetName: poetName.trim() || undefined,
      meter: showMeterField ? meter.trim() || undefined : undefined,
      rhyme: showRhymeFields ? rhyme.trim() || undefined : undefined,
      rawi: showRhymeFields ? rawi.trim() || undefined : undefined,
      theme: theme.trim() || undefined,
      specialty,
      extraNote: extraNote.trim() || undefined,
    }),
    [poetName, showMeterField, meter, showRhymeFields, rhyme, rawi, theme, specialty, extraNote]
  );

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (!user || saving) return;
    if (uploadingCover) {
      toast('انتظر حتى يكتمل رفع الصورة أولاً.', 'info');
      return;
    }
    if (title.trim().length < 2) {
      toast('يرجى إدخال عنوان القصيدة.', 'error');
      return;
    }
    if (selectedForm === 'أخرى' && !customForm.trim()) {
      toast('يرجى كتابة اسم الشكل الشعري المخصّص.', 'error');
      return;
    }

    const effectiveStatus: ArticleStatus =
      !canPublish && (targetStatus === 'published' || targetStatus === 'archived')
        ? 'in_review'
        : targetStatus;

    if (effectiveStatus === 'published' && bodyText.trim().length === 0) {
      toast('لا يمكن نشر قصيدة فارغة. اكتب نص القصيدة أولاً.', 'error');
      return;
    }

    const autoExcerpt =
      excerpt.trim() ||
      bodyText
        .split('\n')
        .map((line) => line.replace(HEMISTICH_SEPARATOR, ' … ').trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' / ')
        .slice(0, 180);

    setSaving(true);
    try {
      await saveArticle({
        id: initial?.id,
        slug: initial?.slug,
        existingPublishedAt: initial?.published_at,
        title,
        subtitle: formatPoemMetaSubtitle(currentMeta),
        excerpt: autoExcerpt,
        cover_image_url: coverUrl.trim() || null,
        cover_caption: coverCaption,
        author_id: authorId || null,
        category_id: categoryId || null,
        kind: 'poem',
        poetry_type: effectivePoetryType,
        body_text: bodyText,
        status: effectiveStatus,
        is_featured: canPublish ? isFeatured : false,
        is_editors_pick: canPublish ? isEditorsPick : false,
        is_visible: canPublish ? isVisible : false,
        allow_comments: allowComments,
        scheduled_at: canPublish ? scheduledAt || null : null,
        seo_title: title.trim() || undefined,
        seo_description: seoDescription.trim() || autoExcerpt || undefined,
        blocks: [],
        actorId: user.id,
      });

      toast(
        effectiveStatus === 'published'
          ? 'تم نشر القصيدة بنجاح.'
          : effectiveStatus === 'in_review'
          ? 'أُرسلت القصيدة إلى مراجعة الشعر.'
          : 'تم حفظ مسودة القصيدة بنجاح.',
        'success'
      );
      onSaved();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ القصيدة.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddReview = async (decisionOverride?: EditorialDecision) => {
    if (!initial?.id || !user || !canPublish || submittingReview) return;
    const decision = decisionOverride ?? reviewDecision;
    setSubmittingReview(true);
    try {
      const created = await createEditorialReview(initial.id, user.id, decision, reviewNote);
      setReviews((prev) => [created, ...prev]);
      setReviewNote('');
      if (decision === 'changes_requested') {
        setStatus('draft');
        await handleSave('draft');
        return;
      }
      if (decision === 'rejected') {
        setStatus('archived');
      }
      toast('تم تسجيل قرار المراجعة للقصيدة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ قرار المراجعة.'), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const selectedCategorySlug = categories.find((c) => c.id === categoryId)?.slug;

  return (
    <div className="space-y-5 animate-soft-enter">
      {/* Top Bar */}
      <div className="ios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <Feather className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
              {initial ? 'تحرير القصيدة' : 'قصيدة جديدة'}
            </h2>
            <p className="text-xs text-ink-muted truncate">
              محرر شعر مستقل · يحفظ الأبيات والحروف العراقية (گ چ ژ پ) كما هي دون تصحيح
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap min-h-[40px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{preview ? 'العودة للمحرر' : 'معاينة'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave('draft')}
            disabled={saving || uploadingCover}
            className="ios-tap min-h-[40px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
          >
            {initial?.status === 'published' ? 'إرجاع لمسودة' : 'حفظ مسودة'}
          </button>
          {!canPublish ? (
            <button
              type="button"
              onClick={() => handleSave('in_review')}
              disabled={saving || uploadingCover}
              className="ios-tap min-h-[40px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{saving ? 'جارٍ الإرسال...' : 'إرسال للمراجعة'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSave('published')}
              disabled={saving || uploadingCover}
              className="ios-tap min-h-[40px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving
                ? 'جارٍ الحفظ...'
                : initial?.status === 'published'
                ? 'حفظ التعديلات'
                : 'موافقة ونشر'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </div>

      {preview ? (
        <div className="max-w-3xl mx-auto ios-card-lg p-6 sm:p-10 space-y-6">
          <div className="text-center space-y-2">
            <p className="text-xs font-semibold text-accent">{specialty}</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">
              {title || 'عنوان القصيدة'}
            </h1>
          </div>
          <figure className="space-y-2">
            <PoemCover
              title={title || 'عنوان القصيدة'}
              poetName={effectivePoetName}
              excerpt={showExcerptOnCover ? excerpt : ''}
              coverUrl={coverUrl}
              poetryType={effectivePoetryType}
              categorySlug={selectedCategorySlug}
              isIraqi={isIraqi}
              variant="hero"
              className="rounded-2xl shadow-sm"
            />
            {coverUrl && coverCaption && (
              <figcaption className="text-xs text-ink-muted text-center">
                {coverCaption}
              </figcaption>
            )}
          </figure>
          <PoemView
            title={title || 'عنوان القصيدة'}
            body={bodyText}
            poetryType={effectivePoetryType}
            poetName={effectivePoetName}
            categorySlug={selectedCategorySlug}
            meta={currentMeta}
            showRightsNotice
          />
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Primary Writing Column */}
          <div className="lg:col-span-8 space-y-4">
            {/* Title + Track Selector */}
            <div className="ios-card p-4 sm:p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink-muted">عنوان القصيدة *</label>
                <input
                  type="text"
                  dir="rtl"
                  lang={isIraqi ? 'ar-IQ' : 'ar'}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="اكتب عنوان القصيدة..."
                  className="w-full min-h-[48px] px-4 rounded-xl bg-canvas hairline text-lg sm:text-xl font-bold text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-ink-muted">نوع الشعر</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleTrackChange('classical')}
                    className={`ios-tap min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                      track === 'classical'
                        ? 'bg-accent text-white border-accent'
                        : 'bg-canvas text-ink-secondary border-divider hover:text-ink'
                    }`}
                  >
                    الشعر الفصيح
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrackChange('iraqi')}
                    className={`ios-tap min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                      track === 'iraqi'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-canvas text-ink-secondary border-divider hover:text-ink'
                    }`}
                  >
                    الشعر الشعبي العراقي
                  </button>
                </div>
              </div>
            </div>

            {/* Verse Writing Area */}
            <div className="ios-card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-bold text-ink">نص القصيدة</label>
                <span className="text-[11px] text-ink-muted">
                  {isIraqi ? 'اللهجة العراقية محفوظة حرفياً' : 'التصحيح التلقائي معطّل'}
                </span>
              </div>

              {/* Compact poetry toolbar — only relevant tools */}
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-surface-subtle hairline">
                <button
                  type="button"
                  onClick={() => insertSnippet(` ${HEMISTICH_SEPARATOR} `)}
                  title={
                    isVerticalForm
                      ? 'فصل الصدر عن العجز داخل البيت الواحد'
                      : 'اختياري: فصل شطرين في السطر نفسه'
                  }
                  className={`ios-tap inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                    isVerticalForm
                      ? 'bg-surface border-accent/40 text-accent'
                      : 'bg-surface border-divider text-ink-secondary hover:text-ink'
                  }`}
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5" />
                  <span>فاصل صدر وعجز{!isVerticalForm ? ' (اختياري)' : ''}</span>
                </button>

                <span className="text-[11px] text-ink-muted mr-1">حروف عراقية:</span>
                {IRAQI_EXTRA_LETTERS.map((item) => (
                  <button
                    key={item.char}
                    type="button"
                    onClick={() => insertSnippet(item.char)}
                    title={item.label}
                    aria-label={item.label}
                    className="ios-tap w-9 h-9 rounded-lg bg-surface hairline text-base font-bold text-ink hover:text-accent hover:border-accent/40 cursor-pointer"
                  >
                    {item.char}
                  </button>
                ))}
              </div>

              <textarea
                ref={textareaRef}
                dir="rtl"
                lang={isIraqi ? 'ar-IQ' : 'ar'}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                rows={14}
                placeholder={
                  isVerticalForm
                    ? `اكتب أبيات القصيدة هنا...\nللفصل بين الصدر والعجز اضغط زر «فاصل صدر وعجز» (${HEMISTICH_SEPARATOR}).`
                    : 'اكتب مقاطع القصيدة كما هي، مع ترك سطر فارغ بين كل مقطع وآخر...'
                }
                className="w-full min-h-[320px] p-4 rounded-xl bg-canvas hairline poem-verse text-lg sm:text-xl leading-[2.05] text-ink outline-none focus:border-accent resize-y"
              />

              <p className="text-[11px] leading-relaxed text-ink-muted">
                {isIraqi
                  ? 'التصحيح الإملائي التلقائي معطّل حفاظاً على اللهجة العراقية وترتيب الأبيات وحروف گ، چ، ژ، پ.'
                  : 'يُحفظ ترتيب الأسطر والفراغات بين المقاطع والتشكيل كما تكتبها تماماً. فاصل صدر وعجز اختياري ولا يُفرض على شعر التفعيلة (الحر) أو قصيدة النثر.'}
              </p>
            </div>

            {/* Dedicated Literary Poem Cover Studio */}
            <div className="ios-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-ink">غلاف القصيدة الأدبي</h3>
                    <p className="text-[11px] text-ink-muted">
                      تظهر نصوص العنوان والشاعر والمقتطف فوق التصميم وتبقى قابلة للتعديل في أي وقت
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCoverPreviewMode('hero')}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      coverPreviewMode === 'hero'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    صفحة القصيدة
                  </button>
                  <button
                    type="button"
                    onClick={() => setCoverPreviewMode('card')}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      coverPreviewMode === 'card'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    البطاقة
                  </button>
                </div>
              </div>

              {/* Live Cover Preview */}
              <div className={coverPreviewMode === 'card' ? 'max-w-md mx-auto' : ''}>
                <PoemCover
                  title={title || 'عنوان القصيدة'}
                  poetName={effectivePoetName}
                  excerpt={showExcerptOnCover ? excerpt : ''}
                  coverUrl={coverUrl}
                  poetryType={effectivePoetryType}
                  categorySlug={selectedCategorySlug}
                  isIraqi={isIraqi}
                  variant={coverPreviewMode}
                  showExcerpt={showExcerptOnCover}
                  className="rounded-2xl shadow-sm"
                />
              </div>

              {/* Cover Excerpt Input (optional live overlay) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-ink-muted">
                    مقتطف اختياري من القصيدة (يظهر على الغلاف والبطاقة)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showExcerptOnCover}
                      onChange={(e) => setShowExcerptOnCover(e.target.checked)}
                      className="accent-[var(--brand-accent)]"
                    />
                    <span>إظهار المقتطف في المعاينة</span>
                  </label>
                </div>
                <textarea
                  rows={2}
                  dir="rtl"
                  lang={isIraqi ? 'ar-IQ' : 'ar'}
                  spellCheck={false}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="بيت أو سطر شعري مختار ليظهر فوق الغلاف (يُترك فارغاً إن أردت غلافاً أكثر هدوءاً)..."
                  className="w-full p-3 rounded-xl bg-canvas hairline poem-verse text-sm sm:text-base text-ink outline-none focus:border-accent"
                />
              </div>

              {/* Upload / Replace / Remove Controls */}
              <div className="space-y-2.5 pt-2 border-t border-divider">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="ios-tap min-h-[40px] px-4 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-accent-hover transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingCover
                        ? 'جارٍ رفع الصورة...'
                        : coverUrl
                        ? 'استبدال صورة الغلاف'
                        : 'رفع صورة غلاف'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleCoverUpload}
                      disabled={uploadingCover}
                      className="sr-only"
                    />
                  </label>

                  {coverUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveCover}
                      disabled={uploadingCover}
                      className="ios-tap min-h-[40px] px-4 rounded-full bg-red-500/10 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-red-500/15 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف الصورة</span>
                    </button>
                  )}

                  <span className="text-[11px] text-ink-muted mr-auto">
                    {coverUrl
                      ? 'صورة مخصّصة مرفوعة'
                      : 'يُستخدم حالياً التصميم الافتراضي لهوية مجلة المساحة'}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  <input
                    type="url"
                    dir="ltr"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="أو ألصق رابط صورة مباشرة https://..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
                  />
                  <input
                    type="text"
                    value={coverCaption}
                    onChange={(e) => setCoverCaption(e.target.value)}
                    placeholder="وصف أو مصدر الصورة (اختياري)..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
                <p className="text-[11px] text-ink-muted">
                  الأبعاد الموصى بها: أفقية (16:9 أو 16:10) بدقة مناسبة، JPG / PNG / WebP / AVIF حتى 8 ميجابايت.
                </p>
              </div>
            </div>

            {/* Collapsible Optional Publishing Details */}
            <div className="ios-card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <span>خيارات النشر الإضافية (اختيارية)</span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4 text-ink-muted" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-ink-muted" />
                )}
              </button>

              {showAdvanced && (
                <div className="px-4 sm:px-5 pb-5 pt-2 space-y-4 border-t border-divider">
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">ملاحظة تعريفية قصيرة أسفل العنوان (اختياري)</label>
                    <input
                      type="text"
                      spellCheck={false}
                      value={extraNote}
                      onChange={(e) => setExtraNote(e.target.value)}
                      placeholder="مثال: من ديوان قيد الإعداد · بغداد 2026"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">وصف مختصر لمحركات البحث (اختياري)</label>
                    <textarea
                      rows={2}
                      value={seoDescription}
                      onChange={(e) => setSeoDescription(e.target.value)}
                      className="w-full p-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                  </div>

                  {canPublish && (
                    <div className="space-y-1.5">
                      <label className="text-xs text-ink-muted">جدولة النشر (اختياري)</label>
                      <input
                        type="datetime-local"
                        dir="ltr"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap gap-4 pt-2 border-t border-divider text-xs text-ink-secondary">
                    {canPublish && (
                      <>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isFeatured}
                            onChange={(e) => setIsFeatured(e.target.checked)}
                            className="accent-[var(--brand-accent)]"
                          />
                          <span>قصيدة مميزة</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isEditorsPick}
                            onChange={(e) => setIsEditorsPick(e.target.checked)}
                            className="accent-[var(--brand-accent)]"
                          />
                          <span>اختيار هيئة التحرير</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isVisible}
                            onChange={(e) => setIsVisible(e.target.checked)}
                            className="accent-[var(--brand-accent)]"
                          />
                          <span>مرئية للقرّاء</span>
                        </label>
                      </>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowComments}
                        onChange={(e) => setAllowComments(e.target.checked)}
                        className="accent-[var(--brand-accent)]"
                      />
                      <span>تفعيل التعليقات</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Poetry Metadata & Review Column */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="ios-card p-4 sm:p-5 space-y-4">
              <h3 className="text-sm font-bold text-ink">بيانات القصيدة</h3>

              {/* Manual Poet Name (supports classical, historical, and external poets) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink-muted">اسم الشاعر</label>
                <input
                  type="text"
                  dir="rtl"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={poetName}
                  onChange={(e) => setPoetName(e.target.value)}
                  placeholder="مثال: مظفر النواب، بدر شاكر السياب، نازك الملائكة، محمد مهدي الجواهري"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                />
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  يُكتب اسم الشاعر بحرية دون الحاجة إلى حساب مسجّل أو ربطه بالمشرف الذي أدخل النص.
                </p>
              </div>

              {/* Optional Linked Registered Author Account */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">
                  ربط بحساب كاتب مسجّل (اختياري)
                </label>
                <select
                  value={authorId}
                  onChange={(e) => setAuthorId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">بدون ربط بحساب (شاعر خارجي / تاريخي أو اسم يدوي)</option>
                  {availableAuthors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.display_name}
                    </option>
                  ))}
                </select>
                {!canPublish && availableAuthors.length === 0 && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    يمكنك كتابة اسمك أعلاه وإرسال القصيدة للمراجعة؛ ولن يُربط النص بحساب آخر تلقائياً.
                  </p>
                )}
              </div>

              {/* Form */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">الشكل الشعري</label>
                <select
                  value={selectedForm}
                  onChange={(e) => handleFormChange(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {formOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {selectedForm === 'أخرى' && (
                  <input
                    type="text"
                    spellCheck={false}
                    value={customForm}
                    onChange={(e) => setCustomForm(e.target.value)}
                    placeholder="اكتب الشكل الشعري..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                )}
                {!showMeterField && !showRhymeFields && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    {isIraqi
                      ? 'لا تُفرض حقول البحر أو القافية الموحّدة على هذا الشكل الشعبي، وتبقى القيم المدخلة سابقاً محفوظة إذا عدت لشكل آخر.'
                      : 'في شعر التفعيلة (الحر) وقصيدة النثر والأشكال الأخرى تُخفى حقول البحر والقافية والروي ولا يُفرض فصل صدر وعجز؛ وتبقى أي قيم أدخلتها سابقاً محفوظة مؤقتاً أثناء التبديل.'}
                  </p>
                )}
              </div>

              {/* Conditional Arabic Meter (ONLY for classical vertical poems) */}
              {showMeterField && (
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">البحر الشعري (اختياري)</label>
                  <select
                    value={meter}
                    onChange={(e) => setMeter(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="">غير محدد</option>
                    {ARABIC_METERS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditional Rhyme & Rawi */}
              {showRhymeFields && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">القافية</label>
                    <input
                      type="text"
                      spellCheck={false}
                      value={rhyme}
                      onChange={(e) => setRhyme(e.target.value)}
                      placeholder="مثال: النون"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-ink-muted">الروي</label>
                    <input
                      type="text"
                      spellCheck={false}
                      value={rawi}
                      onChange={(e) => setRawi(e.target.value)}
                      placeholder="مثال: ر"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>
                </div>
              )}

              {/* Theme */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">موضوع القصيدة</label>
                <select
                  value={themeOptions.includes(theme) ? theme : theme ? '__custom__' : ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__custom__') return;
                    setTheme(v);
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">اختر موضوعاً (اختياري)</option>
                  {themeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  {theme && !themeOptions.includes(theme) && (
                    <option value="__custom__">{theme}</option>
                  )}
                </select>
                <input
                  type="text"
                  spellCheck={false}
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  placeholder="أو اكتب موضوعاً آخر..."
                  className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                />
              </div>

              {/* Editorial Poetry Specialty */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">الاختصاص التحريري</label>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value as PoetrySpecialty)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {POETRY_SPECIALTIES.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </div>

              {/* Category */}
              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">القسم في الموقع</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="">بدون قسم</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_ar}
                    </option>
                  ))}
                </select>
              </div>

              {canPublish && (
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">حالة النشر</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="draft">مسودة</option>
                    <option value="in_review">قيد مراجعة الشعر</option>
                    <option value="published">منشور</option>
                    <option value="archived">مؤرشف</option>
                  </select>
                </div>
              )}

              {!canPublish && (
                <div className="pt-2 border-t border-divider">
                  <button
                    type="button"
                    onClick={() => handleSave('in_review')}
                    disabled={saving || uploadingCover}
                    className="ios-tap w-full min-h-[44px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'جارٍ الإرسال...' : 'إرسال القصيدة للمراجعة'}
                  </button>
                </div>
              )}
            </div>

            {/* Independent Poetry Review Panel */}
            {initial?.id && (canPublish || reviews.length > 0) && (
              <div className="ios-card p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-bold text-ink">مراجعة الشعر وملاحظات المحرر</h3>
                {canPublish && (
                  <div className="space-y-2.5 pb-3 border-b border-divider">
                    <select
                      value={reviewDecision}
                      onChange={(e) => setReviewDecision(e.target.value as EditorialDecision)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    >
                      <option value="approved">موافقة تحريرية على القصيدة</option>
                      <option value="changes_requested">طلب تعديل وإعادة للشاعر</option>
                      <option value="rejected">رفض / أرشفة</option>
                    </select>
                    <textarea
                      rows={3}
                      spellCheck={false}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="ملاحظة للشاعر حول الوزن أو اللغة أو الصورة أو الصياغة..."
                      className="w-full p-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submittingReview || saving}
                        onClick={() => handleAddReview()}
                        className="ios-tap flex-1 min-h-[38px] rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {submittingReview ? 'جارٍ الحفظ...' : 'تسجيل الملاحظة'}
                      </button>
                      <button
                        type="button"
                        disabled={submittingReview || saving}
                        onClick={() => handleAddReview('changes_requested')}
                        className="ios-tap min-h-[38px] px-3.5 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
                      >
                        إرجاع للتعديل
                      </button>
                    </div>
                  </div>
                )}

                {reviews.length === 0 ? (
                  <p className="text-xs text-ink-muted">لا توجد ملاحظات مسجّلة على هذه القصيدة بعد.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {reviews.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl bg-canvas hairline space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-accent">
                            {editorialDecisionLabel(r.decision)}
                          </span>
                          <span className="text-ink-muted">{formatArabicDate(r.created_at)}</span>
                        </div>
                        {r.note && (
                          <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
                            {r.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
