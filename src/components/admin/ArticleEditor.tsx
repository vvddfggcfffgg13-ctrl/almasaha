import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  PenLine,
  Plus,
  SplitSquareHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { STORAGE_BUCKETS } from '../../lib/supabase';
import {
  createEditorialReview,
  fetchEditorialReviews,
  saveArticle,
  uploadMediaFile,
} from '../../services/adminService';
import { fetchArticleBlocks } from '../../services/contentService';
import { editorialDecisionLabel, formatArabicDate, isEditorOrHigher } from '../../lib/utils';
import { EDITORIAL_CATEGORIES } from '../../lib/editorialCategories';
import {
  CLASSICAL_POETRY_TYPES,
  HEMISTICH_SEPARATOR,
  IRAQI_EXTRA_LETTERS,
  IRAQI_POETRY_CATEGORY_SLUG,
  IRAQI_POETRY_TYPE_VALUES,
  IRAQI_POETRY_TYPES,
} from '../../lib/poetryConfig';
import { ArticleBlockRenderer } from '../articles/ArticleBlockRenderer';
import { PoemView } from '../articles/PoemView';
import type {
  Article,
  ArticleBlock,
  ArticleStatus,
  Author,
  BlockType,
  Category,
  ContentKind,
  EditorialDecision,
  EditorialReview,
} from '../../types/database';

const BLOCK_TYPE_LABELS: Array<{ type: BlockType; label: string }> = [
  { type: 'paragraph', label: 'فقرة' },
  { type: 'heading2', label: 'عنوان رئيسي' },
  { type: 'heading3', label: 'عنوان فرعي' },
  { type: 'quote', label: 'اقتباس' },
  { type: 'image', label: 'صورة' },
  { type: 'list', label: 'قائمة' },
  { type: 'poem_stanza', label: 'مقطع شعري' },
  { type: 'callout', label: 'ملاحظة' },
  { type: 'audio', label: 'صوت' },
  { type: 'video', label: 'فيديو' },
  { type: 'divider', label: 'فاصل' },
];

interface ArticleEditorProps {
  initial?: Article | null;
  categories: Category[];
  authors: Author[];
  onClose: () => void;
  onSaved: () => void;
}

export function ArticleEditor({
  initial,
  categories,
  authors,
  onClose,
  onSaved,
}: ArticleEditorProps) {
  const { user, role } = useAuth();
  const { toast } = useToast();
  const canPublish = isEditorOrHigher(role);

  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingBlocks, setLoadingBlocks] = useState(Boolean(initial?.id));
  const [uploadingCover, setUploadingCover] = useState(false);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.cover_caption ?? '');
  const availableAuthors = canPublish
    ? authors
    : authors.filter((a) => user?.id && a.user_id === user.id);

  const [categoryId, setCategoryId] = useState(initial?.category_id ?? categories[0]?.id ?? '');
  const [authorId, setAuthorId] = useState(
    initial?.author_id ?? (canPublish ? authors[0]?.id ?? '' : availableAuthors[0]?.id ?? '')
  );
  const poemTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [kind, setKind] = useState<ContentKind>(initial?.kind ?? 'article');
  const [poetryType, setPoetryType] = useState(initial?.poetry_type ?? 'قصيدة نثر');
  const [bodyText, setBodyText] = useState(initial?.body_text ?? '');

  const isSelectedIraqiType =
    IRAQI_POETRY_TYPE_VALUES.has(poetryType) ||
    categories.find((c) => c.id === categoryId)?.slug?.toLowerCase() === IRAQI_POETRY_CATEGORY_SLUG;

  const insertIntoPoem = (snippet: string) => {
    const el = poemTextareaRef.current;
    if (!el) {
      setBodyText((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    setBodyText(bodyText.slice(0, start) + snippet + bodyText.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? 'draft');
  const [scheduledAt, setScheduledAt] = useState(
    initial?.scheduled_at ? initial.scheduled_at.slice(0, 16) : ''
  );
  const [isFeatured, setIsFeatured] = useState(initial?.is_featured ?? false);
  const [isEditorsPick, setIsEditorsPick] = useState(initial?.is_editors_pick ?? false);
  const [allowComments, setAllowComments] = useState(initial?.allow_comments ?? true);
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true);
  const [seoTitle, setSeoTitle] = useState(initial?.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(initial?.seo_description ?? '');
  const [blocks, setBlocks] = useState<ArticleBlock[]>([
    { id: 'init-1', block_order: 0, block_type: 'paragraph', content: { text: initial?.body_text ?? '' } },
  ]);

  const [reviews, setReviews] = useState<EditorialReview[]>([]);
  const [reviewDecision, setReviewDecision] = useState<EditorialDecision>('approved');
  const [reviewNote, setReviewNote] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (!initial?.id) {
      setLoadingBlocks(false);
      return;
    }
    fetchArticleBlocks(initial.id)
      .then((loaded) => {
        if (loaded.length > 0) {
          setBlocks(loaded);
        } else if (initial.body_text) {
          setBlocks([
            { id: 'body-fallback', block_order: 0, block_type: 'paragraph', content: { text: initial.body_text } },
          ]);
        }
      })
      .catch(() => {
        toast('تعذّر تحميل بعض كتل المقال، تم عرض النص البديل مؤقتاً.', 'info');
      })
      .finally(() => setLoadingBlocks(false));

    fetchEditorialReviews(initial.id)
      .then(setReviews)
      .catch(() => {
        // Table may not yet have records visible to this role
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.id, initial?.body_text]);

  const handleAddEditorialReview = async () => {
    if (!initial?.id || !user || !canPublish || submittingReview) return;
    setSubmittingReview(true);
    try {
      const created = await createEditorialReview(initial.id, user.id, reviewDecision, reviewNote);
      setReviews((prev) => [created, ...prev]);
      setReviewNote('');
      if (reviewDecision === 'changes_requested') {
        setStatus('draft');
      } else if (reviewDecision === 'rejected') {
        setStatus('archived');
      }
      toast('تم تسجيل ملاحظة المراجعة التحريرية.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ المراجعة التحريرية.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const addBlock = (type: BlockType) => {
    setBlocks((prev) => [
      ...prev,
      {
        id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        block_order: prev.length,
        block_type: type,
        content: type === 'list' ? { items: [''] } : { text: '' },
      },
    ]);
  };

  const updateBlock = (idx: number, patch: Partial<ArticleBlock['content']>) => {
    setBlocks((prev) =>
      prev.map((b, i) => (i === idx ? { ...b, content: { ...b.content, ...patch } } : b))
    );
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    setBlocks((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const removeBlock = (idx: number) => {
    setBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setUploadingCover(true);
    try {
      const asset = await uploadMediaFile(STORAGE_BUCKETS.articleCovers, file, user.id, 'covers', title);
      if (!asset.public_url) throw new Error('لم يُرجع التخزين رابطاً صالحاً للصورة.');
      setCoverUrl(asset.public_url);
      toast('تم رفع صورة الغلاف بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الغلاف.', 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (!user || saving) return;
    if (uploadingCover) {
      toast('انتظر حتى يكتمل رفع صورة الغلاف أولاً.', 'info');
      return;
    }
    if (title.trim().length < 3) {
      toast('يرجى إدخال عنوان المقال (3 أحرف على الأقل).', 'error');
      return;
    }

    const effectiveStatus: ArticleStatus =
      !canPublish && (targetStatus === 'published' || targetStatus === 'archived')
        ? 'in_review'
        : targetStatus;

    // Validate non-empty content before publishing
    if (effectiveStatus === 'published') {
      const hasPoem = kind === 'poem' && bodyText.trim().length > 0;
      const hasBlocks =
        kind !== 'poem' &&
        blocks.some((b) =>
          b.block_type === 'divider'
            ? false
            : b.block_type === 'list'
            ? (b.content.items ?? []).some((x) => x.trim().length > 0)
            : Boolean(b.content.text?.trim() || b.content.url?.trim())
        );
      if (!hasPoem && !hasBlocks) {
        toast('لا يمكن نشر مقال بدون محتوى. أضف فقرة أو نص القصيدة أولاً.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      await saveArticle({
        id: initial?.id,
        slug: initial?.slug,
        existingPublishedAt: initial?.published_at,
        title,
        subtitle,
        excerpt,
        cover_image_url: coverUrl.trim() || null,
        cover_caption: coverCaption,
        author_id: authorId || null,
        category_id: categoryId || null,
        kind,
        poetry_type: kind === 'poem' ? poetryType : null,
        body_text: bodyText,
        status: effectiveStatus,
        is_featured: canPublish ? isFeatured : false,
        is_editors_pick: canPublish ? isEditorsPick : false,
        is_visible: canPublish ? isVisible : false,
        allow_comments: allowComments,
        scheduled_at: canPublish ? scheduledAt || null : null,
        seo_title: seoTitle,
        seo_description: seoDescription,
        blocks: kind === 'poem' ? [] : blocks,
        actorId: user.id,
      });
      toast(
        effectiveStatus === 'published'
          ? 'تم نشر المقال بنجاح وحفظ جميع الحقول.'
          : effectiveStatus === 'in_review'
          ? 'أُرسل المقال للمراجعة التحريرية.'
          : 'تم حفظ المسودة بنجاح.',
        'success'
      );
      onSaved();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ المقال.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-soft-enter">
      {/* Top Action Bar */}
      <div className="ios-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">
            {initial ? 'تعديل المقال' : 'مقال جديد'}
          </h2>
          <p className="text-xs text-ink-muted">
            يُحفظ المحتوى الكامل والكتل والوسائط وبيانات SEO في قاعدة البيانات.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{preview ? 'المحرر' : 'معاينة'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave('draft')}
            disabled={saving || uploadingCover}
            className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
          >
            {initial?.status === 'published' ? 'إلغاء النشر (مسودة)' : 'حفظ مسودة'}
          </button>
          <button
            type="button"
            onClick={() => handleSave(canPublish ? (status === 'published' || status === 'archived' || status === 'in_review' ? status : 'published') : 'in_review')}
            disabled={saving || uploadingCover}
            className="ios-tap px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving
              ? 'جارٍ الحفظ...'
              : canPublish
              ? status === 'archived'
                ? 'حفظ كمؤرشف'
                : status === 'in_review'
                ? 'حفظ قيد المراجعة'
                : initial?.status === 'published'
                ? 'حفظ التعديلات'
                : 'نشر المقال'
              : 'إرسال للمراجعة'}
          </button>
          <button type="button" onClick={onClose} className="px-3 py-2 text-xs text-ink-muted hover:text-ink cursor-pointer">
            إلغاء
          </button>
        </div>
      </div>

      {loadingBlocks ? (
        <div className="ios-card p-10 text-center text-sm text-ink-muted">
          جارٍ تحميل محتوى المقال...
        </div>
      ) : preview ? (
        <div className="max-w-3xl mx-auto ios-card-lg p-7 sm:p-10 space-y-6">
          <h1 className="text-3xl sm:text-4xl font-bold text-ink text-center">{title || 'عنوان المقال'}</h1>
          {subtitle && <p className="text-base text-ink-muted text-center">{subtitle}</p>}
          {coverUrl && (
            <img src={coverUrl} alt={title} referrerPolicy="no-referrer" className="w-full rounded-2xl aspect-[16/10] object-cover" />
          )}
          {kind === 'poem' ? (
            <PoemView
              title={title || 'عنوان القصيدة'}
              body={bodyText}
              poetryType={poetryType}
              poetName={authors.find((a) => a.id === authorId)?.display_name}
              categorySlug={categories.find((c) => c.id === categoryId)?.slug}
              showRightsNotice
            />
          ) : (
            <ArticleBlockRenderer blocks={blocks} />
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="ios-card p-5 space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="العنوان الرئيسي..."
                className="w-full p-3.5 rounded-xl bg-canvas hairline text-xl sm:text-2xl font-bold text-ink outline-none focus:border-accent"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="العنوان الفرعي..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
              <textarea
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                rows={2}
                placeholder="ملخص المقال..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            {kind === 'poem' ? (
              <div className="ios-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-ink-muted">
                    نص القصيدة {isSelectedIraqiType ? '(شعر شعبي عراقي — يحفظ النص كما هو دون تصحيح)' : ''}
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2 p-2 rounded-xl bg-surface-subtle hairline">
                  <button
                    type="button"
                    onClick={() => insertIntoPoem(` ${HEMISTICH_SEPARATOR} `)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface hairline text-xs font-medium text-ink hover:border-accent/40 cursor-pointer"
                  >
                    <SplitSquareHorizontal className="w-3.5 h-3.5 text-accent" />
                    <span>فاصل صدر وعجز</span>
                  </button>
                  <span className="text-[11px] text-ink-muted mr-1">حروف عراقية:</span>
                  {IRAQI_EXTRA_LETTERS.map((item) => (
                    <button
                      key={item.char}
                      type="button"
                      onClick={() => insertIntoPoem(item.char)}
                      title={item.label}
                      className="w-8 h-8 rounded-lg bg-surface hairline text-sm font-bold text-ink hover:text-accent cursor-pointer"
                    >
                      {item.char}
                    </button>
                  ))}
                </div>
                <textarea
                  ref={poemTextareaRef}
                  dir="rtl"
                  lang={isSelectedIraqiType ? 'ar-IQ' : 'ar'}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={bodyText}
                  onChange={(e) => setBodyText(e.target.value)}
                  rows={14}
                  placeholder={`اكتب أبيات القصيدة هنا...\nللفصل بين الصدر والعجز استخدم زر «فاصل صدر وعجز» (${HEMISTICH_SEPARATOR}).`}
                  className="w-full p-4 rounded-xl bg-canvas hairline poem-verse text-xl text-ink outline-none focus:border-accent"
                />
                <p className="text-[11px] text-ink-muted">
                  التصحيح الإملائي التلقائي معطّل حفاظاً على اللهجة العراقية والوزن وحروف گ، چ، ژ.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {blocks.map((block, idx) => (
                  <div key={block.id || idx} className="ios-card p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span className="font-semibold text-accent">
                        {BLOCK_TYPE_LABELS.find((l) => l.type === block.block_type)?.label}
                      </span>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveBlock(idx, -1)} className="p-1.5 hover:text-ink cursor-pointer" aria-label="لأعلى"><ArrowUp className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => moveBlock(idx, 1)} className="p-1.5 hover:text-ink cursor-pointer" aria-label="لأسفل"><ArrowDown className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => removeBlock(idx)} className="p-1.5 hover:text-red-600 cursor-pointer" aria-label="حذف"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>

                    {block.block_type === 'divider' ? (
                      <div className="h-px bg-line my-2" />
                    ) : block.block_type === 'image' || block.block_type === 'audio' || block.block_type === 'video' ? (
                      <div className="space-y-2">
                        <input
                          type="url"
                          dir="ltr"
                          value={block.content.url ?? ''}
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="رابط الملف أو YouTube / Vimeo..."
                          className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
                        />
                        <input
                          type="text"
                          value={block.content.caption ?? ''}
                          onChange={(e) => updateBlock(idx, { caption: e.target.value })}
                          placeholder="التعليق التوضيحي..."
                          className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                        />
                      </div>
                    ) : block.block_type === 'list' ? (
                      <textarea
                        rows={4}
                        value={(block.content.items ?? []).join('\n')}
                        onChange={(e) => updateBlock(idx, { items: e.target.value.split('\n') })}
                        placeholder="عنصر في كل سطر..."
                        className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none"
                      />
                    ) : (
                      <div className="space-y-2">
                        {block.block_type === 'callout' && (
                          <input
                            type="text"
                            value={block.content.title ?? ''}
                            onChange={(e) => updateBlock(idx, { title: e.target.value })}
                            placeholder="عنوان الملاحظة..."
                            className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                        )}
                        <textarea
                          rows={block.block_type === 'heading2' || block.block_type === 'heading3' ? 2 : 4}
                          value={block.content.text ?? ''}
                          onChange={(e) => updateBlock(idx, { text: e.target.value })}
                          placeholder="اكتب النص..."
                          className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none"
                        />
                        {block.block_type === 'quote' && (
                          <input
                            type="text"
                            value={block.content.attribution ?? ''}
                            onChange={(e) => updateBlock(idx, { attribution: e.target.value })}
                            placeholder="القائل أو المصدر..."
                            className="w-full px-3 py-2 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}

                <div className="ios-card p-4 flex flex-wrap gap-2">
                  {BLOCK_TYPE_LABELS.map((b) => (
                    <button
                      key={b.type}
                      type="button"
                      onClick={() => addBlock(b.type)}
                      className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle hover:bg-line text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-accent" /> {b.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-4">
            <div className="ios-card p-5 space-y-4">
              <h3 className="text-sm font-bold text-ink">إعدادات النشر</h3>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">نوع المادة</label>
                <select value={kind} onChange={(e) => setKind(e.target.value as ContentKind)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
                  <option value="article">مقال</option>
                  <option value="poem">قصيدة</option>
                  <option value="dialogue">حوار</option>
                  <option value="investigation">دراسة / بحث</option>
                  <option value="dossier">ملف خاص</option>
                </select>
              </div>
              {kind === 'poem' && (
                <div className="space-y-2">
                  <label className="text-xs text-ink-muted">نوع الشعر / الشكل الشعري</label>
                  <select
                    value={poetryType}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPoetryType(next);
                      // Suggest matching editorial category automatically when switching tracks
                      const targetSlug = IRAQI_POETRY_TYPE_VALUES.has(next)
                        ? IRAQI_POETRY_CATEGORY_SLUG
                        : 'poetry';
                      const matched = categories.find((c) => c.slug.toLowerCase() === targetSlug);
                      if (matched) setCategoryId(matched.id);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <optgroup label="الشعر الفصيح">
                      {CLASSICAL_POETRY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="الشعر الشعبي العراقي">
                      {IRAQI_POETRY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </optgroup>
                  </select>
                  <input
                    type="text"
                    spellCheck={false}
                    value={poetryType}
                    onChange={(e) => setPoetryType(e.target.value)}
                    placeholder="أو اكتب شكلاً شعرياً مخصّصاً..."
                    className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">القسم</label>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
                  <option value="">بدون قسم</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
                {categories.length === 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    لا توجد أقسام بعد. أغلق المحرر واضغط «تجهيز الأقسام التحريرية ({EDITORIAL_CATEGORIES.length})» في لوحة الإدارة.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-xs text-ink-muted">الكاتب</label>
                <select value={authorId} onChange={(e) => setAuthorId(e.target.value)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
                  <option value="">{canPublish ? 'هيئة التحرير' : 'بدون ملف كاتب مرتبط'}</option>
                  {availableAuthors.map((a) => <option key={a.id} value={a.id}>{a.display_name}</option>)}
                </select>
                {!canPublish && availableAuthors.length === 0 && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    حسابك غير مرتبط بملف كاتب بعد؛ يمكنك إرسال المسودة للمراجعة وستقوم الإدارة بربط ملفك قبل النشر.
                  </p>
                )}
              </div>
              {canPublish && (
                <>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">الحالة</label>
                    <select value={status} onChange={(e) => setStatus(e.target.value as ArticleStatus)} className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink">
                      <option value="draft">مسودة</option>
                      <option value="in_review">قيد المراجعة</option>
                      <option value="published">منشور</option>
                      <option value="archived">مؤرشف</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-ink-muted">جدولة النشر (اختياري)</label>
                    <input
                      type="datetime-local"
                      dir="ltr"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    />
                  </div>
                </>
              )}
              <div className="space-y-2.5 pt-3 hairline-t text-xs text-ink-secondary">
                {canPublish && (
                  <>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-[var(--brand-accent)]" />
                      <span>مقال افتتاحي مميز</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isEditorsPick} onChange={(e) => setIsEditorsPick(e.target.checked)} className="accent-[var(--brand-accent)]" />
                      <span>ضمن المقالات المختارة</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} className="accent-[var(--brand-accent)]" />
                      <span>مرئي للقرّاء</span>
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={allowComments} onChange={(e) => setAllowComments(e.target.checked)} className="accent-[var(--brand-accent)]" />
                  <span>تفعيل التعليقات</span>
                </label>
              </div>
            </div>

            {initial?.id && (canPublish || reviews.length > 0) && (
              <div className="ios-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-ink">المراجعة التحريرية والملاحظات</h3>
                {canPublish && (
                  <div className="space-y-2 pb-3 hairline-b">
                    <select
                      value={reviewDecision}
                      onChange={(e) => setReviewDecision(e.target.value as EditorialDecision)}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
                    >
                      <option value="approved">اعتماد تحريري</option>
                      <option value="changes_requested">طلب تعديلات (يعود لمسودة عند الحفظ)</option>
                      <option value="rejected">رفض / أرشفة</option>
                    </select>
                    <textarea
                      rows={3}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="ملاحظة تحريرية للكاتب أو لهيئة التحرير..."
                      className="w-full p-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
                    />
                    <button
                      type="button"
                      disabled={submittingReview}
                      onClick={handleAddEditorialReview}
                      className="ios-tap w-full min-h-[36px] rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submittingReview ? 'جارٍ التسجيل...' : 'حفظ قرار المراجعة'}
                    </button>
                  </div>
                )}
                {reviews.length === 0 ? (
                  <p className="text-xs text-ink-muted">لا توجد ملاحظات مراجعة مسجّلة لهذه المادة بعد.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {reviews.map((r) => (
                      <div key={r.id} className="p-2.5 rounded-xl bg-canvas hairline space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-accent">{editorialDecisionLabel(r.decision)}</span>
                          <span className="text-ink-muted">{formatArabicDate(r.created_at)}</span>
                        </div>
                        {r.note && <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">{r.note}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="ios-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">صورة الغلاف</h3>
              {coverUrl && (
                <img src={coverUrl} alt="غلاف المقال" referrerPolicy="no-referrer" className="w-full rounded-xl aspect-[4/3] object-cover" />
              )}
              <input
                type="url"
                dir="ltr"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none"
              />
              <label className="ios-tap w-full min-h-[40px] rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'جارٍ الرفع...' : 'رفع صورة من الجهاز'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={handleCoverUpload} disabled={uploadingCover} className="sr-only" />
              </label>
              <input
                type="text"
                value={coverCaption}
                onChange={(e) => setCoverCaption(e.target.value)}
                placeholder="وصف صورة الغلاف..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>

            <div className="ios-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink">بيانات SEO</h3>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="عنوان محركات البحث..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
              <textarea
                rows={2}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="وصف مختصر لمحركات البحث..."
                className="w-full px-3 py-2.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
