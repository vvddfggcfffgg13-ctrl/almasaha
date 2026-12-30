import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileEdit,
  Heading2,
  Heading3,
  Loader2,
  Palette,
  Quote,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { NewsEditorialCover } from '../news/NewsEditorialCover';
import { sanitizeNewsPlainText } from '../../lib/newsMediaSanitizer';
import {
  formatIraqDisplay,
  NEWS_CATEGORIES,
  type NewsCategoryId,
  type NewsItem,
} from '../../lib/newsTypes';
import {
  fetchNewsAdminItem,
  handoffNewsItemToDraft,
  performNewsItemAction,
} from '../../services/newsService';

interface NewsFullEditorModalProps {
  item: NewsItem;
  onClose: () => void;
  onSaved: (message?: string) => Promise<void> | void;
  onOpenCoverStudio: (item: NewsItem) => void;
}

/**
 * Full-featured ALMASAHA Newsroom Editorial Editor Modal.
 * Preserves every editorial control:
 * - Title, subtitle, summary (lead), full body with formatting toolbar (H2, H3, Quote, Bullets, Paragraph)
 * - Live broadsheet preview matching public `/news/:slug`
 * - Category & subcategory, keywords chips, sources & fact attributions, author/editor name
 * - Image metadata & direct jump to NewsCoverStudio for full template/cover design
 * - Protected original source publishedAt (read-only so old news can never be disguised as new)
 * - Save edits (including published items), Save as Draft, Manual Publish, Reprocess AI, Handoff to Articles, Reject, Archive
 */
export function NewsFullEditorModal({
  item,
  onClose,
  onSaved,
  onOpenCoverStudio,
}: NewsFullEditorModalProps) {
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [title, setTitle] = useState(item.title || '');
  const [subtitle, setSubtitle] = useState(item.subtitle || '');
  const [summary, setSummary] = useState(item.summary || '');
  const [body, setBody] = useState(item.body || '');
  const [category, setCategory] = useState<NewsCategoryId>(item.category);
  const [subcategory, setSubcategory] = useState<string>(item.subcategory || '');
  const [keywords, setKeywords] = useState<string[]>(item.keywords ?? []);
  const [keywordInput, setKeywordInput] = useState('');
  const [authorName, setAuthorName] = useState(item.authorName || '');
  const [sourceName, setSourceName] = useState(item.sourceName || '');
  const [imageUrl, setImageUrl] = useState(item.imageUrl || '');
  const [imageAlt, setImageAlt] = useState(item.imageAlt || '');
  const [imageSourceName, setImageSourceName] = useState(item.imageSourceName || '');
  const [imageLicense, setImageLicense] = useState(item.imageLicense || '');
  const [imageIsIllustrative, setImageIsIllustrative] = useState(Boolean(item.imageIsIllustrative));
  const [isBreaking, setIsBreaking] = useState(Boolean(item.isBreaking));

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const needsFullFetch = Boolean(item.overviewCompact || !item.body?.trim());
  const [fullItemLoading, setFullItemLoading] = useState<boolean>(needsFullFetch);
  const [fullItemError, setFullItemError] = useState<string | null>(null);
  const [loadedItem, setLoadedItem] = useState<NewsItem>(item);
  const [reloadNonce, setReloadNonce] = useState(0);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!needsFullFetch) {
      setLoadedItem(item);
      setFullItemLoading(false);
      setFullItemError(null);
      return;
    }
    let cancelled = false;
    setFullItemLoading(true);
    setFullItemError(null);
    fetchNewsAdminItem(item.id)
      .then((full) => {
        if (cancelled) return;
        setLoadedItem(full);
        setTitle(full.title || '');
        setSubtitle(full.subtitle || '');
        setSummary(full.summary || '');
        setBody(full.body || '');
        setCategory(full.category);
        setSubcategory(full.subcategory || '');
        setKeywords(full.keywords ?? []);
        setAuthorName(full.authorName || '');
        setSourceName(full.sourceName || '');
        setImageUrl(full.imageUrl || '');
        setImageAlt(full.imageAlt || '');
        setImageSourceName(full.imageSourceName || '');
        setImageLicense(full.imageLicense || '');
        setImageIsIllustrative(Boolean(full.imageIsIllustrative));
        setIsBreaking(Boolean(full.isBreaking));
      })
      .catch((err) => {
        if (cancelled) return;
        setFullItemError(err instanceof Error ? err.message : 'تعذّر تحميل النص الكامل للخبر.');
      })
      .finally(() => {
        if (!cancelled) setFullItemLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, needsFullFetch, reloadNonce]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeCategoryObj = useMemo(
    () => NEWS_CATEGORIES.find((c) => c.id === category) ?? NEWS_CATEGORIES[0],
    [category]
  );

  const previewItem = useMemo<NewsItem>(
    () => ({
      ...loadedItem,
      title: title.trim() || loadedItem.title,
      subtitle: subtitle.trim() || null,
      summary: summary.trim() || loadedItem.summary,
      body: body.trim() || loadedItem.body,
      category,
      subcategory: subcategory || null,
      keywords,
      authorName: authorName.trim() || null,
      sourceName: sourceName.trim() || item.sourceName,
      imageUrl: imageUrl.trim() || null,
      imageAlt: imageAlt.trim() || title.trim() || item.imageAlt,
      imageSourceName: imageSourceName.trim() || null,
      imageLicense: imageLicense.trim() || null,
      imageIsIllustrative,
      isBreaking,
    }),
    [
      loadedItem,
      title,
      subtitle,
      summary,
      body,
      category,
      subcategory,
      keywords,
      authorName,
      sourceName,
      imageUrl,
      imageAlt,
      imageSourceName,
      imageLicense,
      imageIsIllustrative,
      isBreaking,
    ]
  );

  const insertFormat = (prefix: string, placeholder: string) => {
    const el = bodyRef.current;
    if (!el) {
      setBody((prev) => `${prev ? `${prev}\n\n` : ''}${prefix}${placeholder}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end).trim() || placeholder;
    const insertion = `\n\n${prefix}${selected}\n\n`;
    const next = `${body.slice(0, start)}${insertion}${body.slice(end)}`.replace(/\n{3,}/g, '\n\n');
    setBody(next.trimStart());
    window.requestAnimationFrame(() => {
      el.focus();
    });
  };

  const handleAddKeyword = () => {
    const cleaned = keywordInput.trim().replace(/[،,]/g, '');
    if (!cleaned) return;
    if (!keywords.includes(cleaned) && keywords.length < 20) {
      setKeywords((prev) => [...prev, cleaned]);
    }
    setKeywordInput('');
  };

  const buildPatch = () => ({
    title: title.trim(),
    subtitle: subtitle.trim() || null,
    summary: summary.trim(),
    body: body.trim(),
    category,
    subcategory: subcategory || null,
    keywords,
    authorName: authorName.trim() || null,
    sourceName: sourceName.trim() || item.sourceName,
    imageUrl: imageUrl.trim() || null,
    imageAlt: imageAlt.trim() || title.trim() || null,
    imageSourceName: imageSourceName.trim() || null,
    imageLicense: imageLicense.trim() || null,
    imageIsIllustrative,
    isBreaking,
  });

  const handleSave = async (asDraft = false) => {
    if (fullItemLoading || fullItemError) {
      setFeedback({ kind: 'err', text: 'انتظر اكتمال تحميل النص الكامل للخبر قبل الحفظ.' });
      return;
    }
    if (!title.trim() || !body.trim()) {
      setFeedback({ kind: 'err', text: 'يرجى إدخال العنوان والنص الكامل قبل الحفظ.' });
      return;
    }
    setBusyAction(asDraft ? 'draft' : 'save');
    setFeedback(null);
    try {
      await performNewsItemAction(item.id, asDraft ? 'save_draft' : 'edit', buildPatch());
      const msg = asDraft ? 'تم حفظ الخبر كمسودة للمراجعة.' : 'تم حفظ تعديلات الخبر بنجاح.';
      setFeedback({ kind: 'ok', text: msg });
      await onSaved(msg);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذّر حفظ التعديلات.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublish = async () => {
    if (fullItemLoading || fullItemError) {
      setFeedback({ kind: 'err', text: 'انتظر اكتمال تحميل النص الكامل للخبر قبل النشر.' });
      return;
    }
    if (!title.trim() || body.trim().length < 20) {
      setFeedback({ kind: 'err', text: 'لا يمكن النشر قبل استكمال العنوان والنص الكامل للخبر.' });
      return;
    }
    setBusyAction('publish');
    setFeedback(null);
    try {
      await performNewsItemAction(item.id, 'edit', buildPatch());
      await performNewsItemAction(item.id, 'publish');
      await onSaved('تم حفظ التعديلات ونشر الخبر يدوياً على الموقع.');
      onClose();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذّر نشر الخبر.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReprocessAi = async () => {
    setBusyAction('ai');
    setFeedback(null);
    try {
      await performNewsItemAction(item.id, 'retry_ai');
      await onSaved('تمت إعادة معالجة الخبر بالذكاء الاصطناعي وتحديثه في المراجعة.');
      onClose();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذّرت إعادة المعالجة.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleHandoff = async () => {
    if (fullItemLoading || fullItemError) {
      setFeedback({ kind: 'err', text: 'انتظر اكتمال تحميل النص الكامل للخبر قبل التحويل.' });
      return;
    }
    setBusyAction('handoff');
    setFeedback(null);
    try {
      await performNewsItemAction(item.id, 'edit', buildPatch());
      const res = await handoffNewsItemToDraft(item.id);
      if (!res.ok) throw new Error(res.error || 'تعذّر نقل الخبر إلى المسودات الاعتيادية.');
      const msg = 'تم نقل نسخة من الخبر إلى مسودات المقالات الاعتيادية.';
      setFeedback({ kind: 'ok', text: msg });
      await onSaved(msg);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذّر النقل إلى مسودات المقالات.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStatusAction = async (action: 'reject' | 'archive') => {
    setBusyAction(action);
    setFeedback(null);
    try {
      await performNewsItemAction(item.id, action);
      await onSaved(action === 'reject' ? 'تم رفض الخبر.' : 'تمت أرشفة الخبر.');
      onClose();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذّر تنفيذ الإجراء.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const previewBlocks = sanitizeNewsPlainText(body)
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="محرر الأخبار الكامل"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[94vh] bg-surface border border-[var(--border-hairline)] flex flex-col overflow-hidden"
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 bg-surface-subtle">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <FileEdit className="w-4 h-4 text-accent shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-ink truncate">
                محرر الأخبار الكامل
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 border border-[var(--border-hairline)] text-ink-secondary">
                {item.status === 'published'
                  ? 'منشور'
                  : item.status === 'review'
                  ? 'جاهز للمراجعة / مسودة'
                  : item.status === 'pending_ai'
                  ? 'قيد المعالجة'
                  : item.status === 'rejected'
                  ? 'مرفوض'
                  : 'مؤرشف'}
              </span>
            </div>
            <p className="text-[11px] text-ink-muted tabular-nums">
              تاريخ المصدر الأصلي (محمي): {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
              {item.magazinePublishedAt && ` · نشر في المجلة: ${formatIraqDisplay(item.magazinePublishedAt)}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex border border-[var(--border-hairline)] bg-surface">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'edit' ? 'bg-ink text-bg' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>تحرير</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'preview' ? 'bg-ink text-bg' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>معاينة</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المحرر"
              className="w-8 h-8 flex items-center justify-center border border-[var(--border-hairline)] text-ink-secondary hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Full Item Loading / Error Guard */}
        {fullItemLoading && (
          <div className="px-5 py-2.5 text-xs font-semibold flex items-center gap-2 border-b border-[var(--border-hairline)] bg-surface-subtle text-ink-secondary">
            <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
            <span>جارٍ تحميل النص الكامل وبيانات الخبر من الخادم…</span>
          </div>
        )}
        {fullItemError && !fullItemLoading && (
          <div className="px-5 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 border-b bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{fullItemError}</span>
            </div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="px-3 py-1 text-[11px] font-bold border border-rose-300 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
            >
              إعادة تحميل النص الكامل
            </button>
          </div>
        )}

        {/* Inline Feedback */}
        {feedback && (
          <div
            className={`px-5 py-2.5 text-xs font-semibold flex items-center gap-2 border-b ${
              feedback.kind === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {viewMode === 'preview' ? (
            <article className="max-w-3xl mx-auto space-y-6">
              <div className="space-y-3 border-b border-[var(--border-hairline)] pb-4">
                <p className="text-xs font-bold text-accent">
                  {isBreaking && <span className="text-rose-600 ml-2">عاجل ·</span>}
                  {activeCategoryObj.labelAr}
                  {subcategory && ` / ${activeCategoryObj.subcategories.find((s) => s.id === subcategory)?.labelAr || subcategory}`}
                  <span className="text-ink-muted mx-2">·</span>
                  <span className="text-ink-muted font-normal tabular-nums">
                    {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
                  </span>
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-ink leading-snug">
                  {title || 'بدون عنوان'}
                </h1>
                {subtitle && (
                  <p className="text-base sm:text-lg font-medium text-ink-secondary leading-relaxed">
                    {subtitle}
                  </p>
                )}
                {summary && (
                  <p className="text-sm sm:text-base text-ink-secondary border-t border-b border-[var(--border-hairline)] py-3 leading-relaxed">
                    {summary}
                  </p>
                )}
                <p className="text-xs text-ink-muted">
                  المصدر: <strong className="text-ink">{sourceName || item.sourceName}</strong>
                  {authorName && (
                    <>
                      {' · '}إعداد: <strong className="text-ink">{authorName}</strong>
                    </>
                  )}
                </p>
              </div>

              <div className="aspect-[16/9] w-full overflow-hidden bg-surface-subtle">
                <NewsEditorialCover item={previewItem} variant="detail" priority />
              </div>

              <div className="space-y-4 text-base text-ink leading-[2]">
                {previewBlocks.map((block, idx) => {
                  if (block.startsWith('## ')) {
                    return (
                      <h2 key={idx} className="text-xl font-bold text-ink pt-3 border-b border-[var(--border-hairline)] pb-1">
                        {block.replace(/^##\s+/, '')}
                      </h2>
                    );
                  }
                  if (block.startsWith('### ')) {
                    return (
                      <h3 key={idx} className="text-lg font-bold text-ink pt-2">
                        {block.replace(/^###\s+/, '')}
                      </h3>
                    );
                  }
                  if (block.startsWith('> ')) {
                    return (
                      <blockquote key={idx} className="border-r-2 border-accent pr-4 py-1 text-ink-secondary italic">
                        {block.replace(/^>\s+/gm, '')}
                      </blockquote>
                    );
                  }
                  return <p key={idx}>{block}</p>;
                })}
              </div>

              {keywords.length > 0 && (
                <p className="pt-4 border-t border-[var(--border-hairline)] text-xs text-ink-secondary">
                  <strong className="text-ink ml-2">الكلمات المفتاحية:</strong>
                  {keywords.join(' · ')}
                </p>
              )}
            </article>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Main Editorial Column */}
              <div className="lg:col-span-8 space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-ink">العنوان الرئيسي *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="اكتب عنوان الخبر..."
                    className="w-full px-3.5 py-2.5 text-base font-bold bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-ink">العنوان الفرعي (اختياري)</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="عنوان توضيحي مختصر يظهر تحت العنوان الرئيسي..."
                    className="w-full px-3.5 py-2 text-sm bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-ink">المقدمة / الملخص التحريري *</label>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="ملخص واضح وموجز يوضح أهم الوقائع..."
                    className="w-full px-3.5 py-2 text-sm bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent leading-relaxed"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-ink">النص الكامل للخبر *</label>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => insertFormat('## ', 'عنوان داخلي')}
                        title="عنوان داخلي"
                        className="px-2 py-1 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink-secondary hover:text-ink hover:border-accent flex items-center gap-1 cursor-pointer"
                      >
                        <Heading2 className="w-3.5 h-3.5" />
                        <span>عنوان</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormat('### ', 'عنوان ثانوي')}
                        title="عنوان ثانوي"
                        className="px-2 py-1 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink-secondary hover:text-ink hover:border-accent flex items-center gap-1 cursor-pointer"
                      >
                        <Heading3 className="w-3.5 h-3.5" />
                        <span>فرعي</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormat('> ', 'اقتباس أو تصريح موثّق')}
                        title="اقتباس"
                        className="px-2 py-1 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink-secondary hover:text-ink hover:border-accent flex items-center gap-1 cursor-pointer"
                      >
                        <Quote className="w-3.5 h-3.5" />
                        <span>اقتباس</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertFormat('- ', 'نقطة رئيسية')}
                        title="نقطة"
                        className="px-2 py-1 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink-secondary hover:text-ink hover:border-accent cursor-pointer"
                      >
                        قائمة
                      </button>
                    </div>
                  </div>
                  <textarea
                    ref={bodyRef}
                    rows={14}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="اكتب فقرات الخبر مفصولة بسطر فارغ..."
                    className="w-full px-3.5 py-3 text-sm bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent leading-[1.95]"
                  />
                  <p className="text-[11px] text-ink-muted tabular-nums">
                    عدد الأحرف: {body.trim().length} · استخدم ## للعنوان الداخلي و &gt; للاقتباس.
                  </p>
                </div>
              </div>

              {/* Metadata & Cover Sidebar */}
              <div className="lg:col-span-4 space-y-5">
                {/* Cover Preview + Open Cover Studio */}
                <div className="border border-[var(--border-hairline)] p-3.5 space-y-3 bg-surface-subtle/50">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-ink">صورة الغلاف</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCoverStudio(previewItem);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-accent hover:underline cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>فتح استوديو الأغلفة</span>
                    </button>
                  </div>
                  <div className="aspect-[16/9] w-full overflow-hidden bg-surface-subtle border border-[var(--border-hairline)]">
                    <NewsEditorialCover item={previewItem} variant="card" />
                  </div>
                  <div className="space-y-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... رابط صورة الخبر"
                      className="w-full px-2.5 py-1.5 text-[11px] bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                    <input
                      type="text"
                      value={imageAlt}
                      onChange={(e) => setImageAlt(e.target.value)}
                      placeholder="وصف بديل للصورة (Alt)"
                      className="w-full px-2.5 py-1.5 text-[11px] bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={imageSourceName}
                        onChange={(e) => setImageSourceName(e.target.value)}
                        placeholder="مصدر الصورة"
                        className="w-full px-2.5 py-1.5 text-[11px] bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                      />
                      <input
                        type="text"
                        value={imageLicense}
                        onChange={(e) => setImageLicense(e.target.value)}
                        placeholder="الترخيص"
                        className="w-full px-2.5 py-1.5 text-[11px] bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-ink-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={imageIsIllustrative}
                        onChange={(e) => setImageIsIllustrative(e.target.checked)}
                      />
                      <span>صورة توضيحية</span>
                    </label>
                  </div>
                </div>

                {/* Classification & Publish Settings */}
                <div className="border border-[var(--border-hairline)] p-3.5 space-y-3 bg-surface-subtle/50">
                  <h3 className="text-xs font-bold text-ink">التصنيف وإعدادات النشر</h3>
                  <div className="space-y-2">
                    <label className="block text-[11px] text-ink-muted">التصنيف الرئيسي</label>
                    <select
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value as NewsCategoryId);
                        setSubcategory('');
                      }}
                      className="w-full px-2.5 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    >
                      {NEWS_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.labelAr}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeCategoryObj.subcategories.length > 0 && (
                    <div className="space-y-1">
                      <label className="block text-[11px] text-ink-muted">القسم الفرعي</label>
                      <select
                        value={subcategory}
                        onChange={(e) => setSubcategory(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                      >
                        <option value="">— بدون —</option>
                        {activeCategoryObj.subcategories.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.labelAr}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={isBreaking}
                      onChange={(e) => setIsBreaking(e.target.checked)}
                    />
                    <span>تمييز كخبر عاجل</span>
                  </label>
                </div>

                {/* Author & Sources */}
                <div className="border border-[var(--border-hairline)] p-3.5 space-y-3 bg-surface-subtle/50">
                  <h3 className="text-xs font-bold text-ink">الكاتب والمصادر والمراجع</h3>
                  <div className="space-y-1">
                    <label className="block text-[11px] text-ink-muted">اسم الكاتب / المحرر</label>
                    <input
                      type="text"
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="هيئة تحرير أخبار المساحة"
                      className="w-full px-2.5 py-1.5 text-xs bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] text-ink-muted">اسم المصدر الأصلي</label>
                    <input
                      type="text"
                      value={sourceName}
                      onChange={(e) => setSourceName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  {item.sourceUrl && (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline break-all"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>فتح رابط المصدر الأصلي</span>
                    </a>
                  )}
                  {item.additionalSources && item.additionalSources.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
                      <p className="text-[11px] font-semibold text-ink-muted">مصادر إضافية مدمجة:</p>
                      <ul className="space-y-0.5 text-[11px] text-ink-secondary">
                        {item.additionalSources.map((s, idx) => (
                          <li key={idx}>• {s.name}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Keywords */}
                <div className="border border-[var(--border-hairline)] p-3.5 space-y-2.5 bg-surface-subtle/50">
                  <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-accent" />
                    <span>الكلمات المفتاحية</span>
                  </h3>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={keywordInput}
                      onChange={(e) => setKeywordInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddKeyword();
                        }
                      }}
                      placeholder="أضف كلمة ثم Enter"
                      className="flex-1 px-2.5 py-1.5 text-xs bg-bg border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={handleAddKeyword}
                      className="px-3 py-1.5 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer"
                    >
                      إضافة
                    </button>
                  </div>
                  {keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {keywords.map((kw) => (
                        <span
                          key={kw}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-bg border border-[var(--border-hairline)] text-ink"
                        >
                          <span>{kw}</span>
                          <button
                            type="button"
                            onClick={() => setKeywords((prev) => prev.filter((k) => k !== kw))}
                            className="text-ink-muted hover:text-rose-600 cursor-pointer"
                            aria-label={`حذف ${kw}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="px-4 sm:px-6 py-3 border-t border-[var(--border-hairline)] bg-surface-subtle flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleReprocessAi()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'ai' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-accent" />}
              <span>إعادة معالجة بالذكاء</span>
            </button>
            <button
              type="button"
              onClick={() => void handleHandoff()}
              disabled={busyAction !== null || fullItemLoading || Boolean(fullItemError)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'handoff' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>تحويل لمسودة مقال</span>
            </button>
            <button
              type="button"
              onClick={() => void handleStatusAction('archive')}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs text-ink-muted hover:text-ink cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>أرشفة</span>
            </button>
            <button
              type="button"
              onClick={() => void handleStatusAction('reject')}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>رفض</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSave(true)}
              disabled={busyAction !== null || fullItemLoading || Boolean(fullItemError)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'draft' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>حفظ كمسودة</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave(false)}
              disabled={busyAction !== null || fullItemLoading || Boolean(fullItemError)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold border border-ink text-ink hover:bg-ink hover:text-bg transition-colors cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ التعديلات</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePublish()}
              disabled={busyAction !== null || fullItemLoading || Boolean(fullItemError)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-ink text-bg hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'publish' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{item.status === 'published' ? 'حفظ وتحديث النشر' : 'اعتماد ونشر يدوياً'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
