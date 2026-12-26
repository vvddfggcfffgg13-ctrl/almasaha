import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  PenLine,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { STORAGE_BUCKETS } from '../../lib/supabase';
import { saveArticle, uploadMediaFile } from '../../services/adminService';
import { isEditorOrHigher } from '../../lib/utils';
import { ArticleBlockRenderer } from '../articles/ArticleBlockRenderer';
import type {
  Article,
  ArticleBlock,
  ArticleStatus,
  Author,
  BlockType,
  Category,
  ContentKind,
} from '../../types/database';

const BLOCK_TYPE_LABELS: Array<{ type: BlockType; label: string }> = [
  { type: 'paragraph', label: 'فقرة نصية' },
  { type: 'heading2', label: 'عنوان رئيسي' },
  { type: 'heading3', label: 'عنوان فرعي' },
  { type: 'quote', label: 'اقتباس' },
  { type: 'image', label: 'صورة + تعليق' },
  { type: 'list', label: 'قائمة' },
  { type: 'poem_stanza', label: 'مقطع شعري' },
  { type: 'callout', label: 'ملاحظة بارزة' },
  { type: 'audio', label: 'تضمين صوت' },
  { type: 'video', label: 'تضمين فيديو' },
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
  const [uploadingCover, setUploadingCover] = useState(false);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? '');
  const [coverUrl, setCoverUrl] = useState(initial?.cover_image_url ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.cover_caption ?? '');
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? categories[0]?.id ?? '');
  const [authorId, setAuthorId] = useState(initial?.author_id ?? authors[0]?.id ?? '');
  const [kind, setKind] = useState<ContentKind>(initial?.kind ?? 'article');
  const [poetryType, setPoetryType] = useState(initial?.poetry_type ?? 'قصيدة نثر');
  const [bodyText, setBodyText] = useState(initial?.body_text ?? '');
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? 'draft');
  const [isFeatured, setIsFeatured] = useState(initial?.is_featured ?? false);
  const [isEditorsPick, setIsEditorsPick] = useState(initial?.is_editors_pick ?? false);
  const [allowComments, setAllowComments] = useState(initial?.allow_comments ?? true);
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true);
  const [seoTitle, setSeoTitle] = useState(initial?.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(initial?.seo_description ?? '');
  const [blocks, setBlocks] = useState<ArticleBlock[]>(
    initial?.blocks && initial.blocks.length > 0
      ? initial.blocks
      : [{ id: 'init-1', block_order: 0, block_type: 'paragraph', content: { text: '' } }]
  );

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
    if (!file || !user) return;
    setUploadingCover(true);
    try {
      const asset = await uploadMediaFile(STORAGE_BUCKETS.articleCovers, file, user.id, 'covers', title);
      if (asset.public_url) setCoverUrl(asset.public_url);
      toast('تم رفع صورة الغلاف بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الغلاف.', 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (!user) return;
    if (title.trim().length < 3) {
      toast('يرجى إدخال عنوان المادة.', 'error');
      return;
    }
    const effectiveStatus: ArticleStatus =
      !canPublish && (targetStatus === 'published' || targetStatus === 'archived')
        ? 'in_review'
        : targetStatus;

    setSaving(true);
    try {
      await saveArticle({
        id: initial?.id,
        slug: initial?.slug,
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
        is_visible: isVisible,
        allow_comments: allowComments,
        seo_title: seoTitle,
        seo_description: seoDescription,
        blocks: kind === 'poem' ? [] : blocks,
        actorId: user.id,
      });
      toast(
        effectiveStatus === 'published'
          ? 'تم نشر المادة بنجاح.'
          : effectiveStatus === 'in_review'
          ? 'أُرسلت المادة للمراجعة التحريرية.'
          : 'تم حفظ المسودة.',
        'success'
      );
      onSaved();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ المادة.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-soft-enter">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 hairline-b">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            {initial ? 'تعديل المادة' : 'إنشاء مادة جديدة'}
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            محرر تحريري يدعم الكتابة العربية واتجاه RTL والمعاينة قبل النشر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="px-4 py-2 rounded-lg bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {preview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{preview ? 'العودة للمحرر' : 'معاينة'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave('draft')}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-surface hairline text-xs font-medium text-ink cursor-pointer"
          >
            حفظ مسودة
          </button>
          {canPublish ? (
            <button
              type="button"
              onClick={() => handleSave('published')}
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium cursor-pointer"
            >
              {saving ? 'جارٍ الحفظ...' : 'نشر المادة'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSave('in_review')}
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-xs font-medium cursor-pointer"
            >
              إرسال للمراجعة
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </div>

      {preview ? (
        <div className="max-w-3xl mx-auto p-8 rounded-xl bg-surface hairline space-y-6">
          <h1 className="font-display text-4xl font-bold text-ink text-center">{title || 'عنوان المادة'}</h1>
          {subtitle && <p className="text-lg text-ink-secondary text-center">{subtitle}</p>}
          {coverUrl && (
            <img src={coverUrl} alt={title} referrerPolicy="no-referrer" className="w-full rounded-lg aspect-[16/10] object-cover" />
          )}
          {kind === 'poem' ? (
            <div className="poem-verse text-2xl text-ink text-center py-6">{bodyText}</div>
          ) : (
            <ArticleBlockRenderer blocks={blocks} />
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان المادة الرئيسي..."
              className="w-full p-4 rounded-lg bg-surface hairline font-display text-2xl sm:text-3xl font-bold text-ink outline-none focus:border-accent"
            />
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="العنوان الفرعي..."
              className="w-full p-3.5 rounded-lg bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
            <textarea
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              rows={2}
              placeholder="مقدمة مختصرة تظهر في البطاقات والصفحة الرئيسية..."
              className="w-full p-3.5 rounded-lg bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />

            {kind === 'poem' ? (
              <div className="space-y-2">
                <label className="text-xs font-medium text-ink-secondary">نص القصيدة (يحفظ تنسيق الأسطر والأبيات)</label>
                <textarea
                  value={bodyText}
                  onChange={(e) => setBodyText(e.target.value)}
                  rows={14}
                  placeholder="اكتب أبيات القصيدة هنا..."
                  className="w-full p-5 rounded-lg bg-surface hairline poem-verse text-xl text-ink outline-none focus:border-accent"
                />
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs font-medium text-ink-secondary">كتل المحتوى</p>
                {blocks.map((block, idx) => (
                  <div key={block.id || idx} className="p-4 rounded-lg bg-surface hairline space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                      <span className="font-medium text-accent">
                        {BLOCK_TYPE_LABELS.find((l) => l.type === block.block_type)?.label}
                      </span>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveBlock(idx, -1)} className="p-1 hover:text-ink cursor-pointer" aria-label="تحريك لأعلى"><ArrowUp className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => moveBlock(idx, 1)} className="p-1 hover:text-ink cursor-pointer" aria-label="تحريك لأسفل"><ArrowDown className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => removeBlock(idx)} className="p-1 hover:text-red-600 cursor-pointer" aria-label="حذف الكتلة"><Trash2 className="w-3.5 h-3.5" /></button>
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
                          className="w-full px-3 py-2 rounded-md bg-canvas hairline text-xs text-ink text-right outline-none"
                        />
                        <input
                          type="text"
                          value={block.content.caption ?? ''}
                          onChange={(e) => updateBlock(idx, { caption: e.target.value })}
                          placeholder="التعليق التوضيحي..."
                          className="w-full px-3 py-2 rounded-md bg-canvas hairline text-xs text-ink outline-none"
                        />
                      </div>
                    ) : block.block_type === 'list' ? (
                      <textarea
                        rows={4}
                        value={(block.content.items ?? []).join('\n')}
                        onChange={(e) => updateBlock(idx, { items: e.target.value.split('\n') })}
                        placeholder="عنصر في كل سطر..."
                        className="w-full p-3 rounded-md bg-canvas hairline text-sm text-ink outline-none"
                      />
                    ) : (
                      <div className="space-y-2">
                        {block.block_type === 'callout' && (
                          <input
                            type="text"
                            value={block.content.title ?? ''}
                            onChange={(e) => updateBlock(idx, { title: e.target.value })}
                            placeholder="عنوان الملاحظة..."
                            className="w-full px-3 py-2 rounded-md bg-canvas hairline text-xs text-ink outline-none"
                          />
                        )}
                        <textarea
                          rows={block.block_type === 'heading2' || block.block_type === 'heading3' ? 2 : 4}
                          value={block.content.text ?? ''}
                          onChange={(e) => updateBlock(idx, { text: e.target.value })}
                          placeholder="اكتب المحتوى هنا..."
                          className="w-full p-3 rounded-md bg-canvas hairline text-sm text-ink leading-relaxed outline-none"
                        />
                        {block.block_type === 'quote' && (
                          <input
                            type="text"
                            value={block.content.attribution ?? ''}
                            onChange={(e) => updateBlock(idx, { attribution: e.target.value })}
                            placeholder="المصدر أو قائل الاقتباس..."
                            className="w-full px-3 py-2 rounded-md bg-canvas hairline text-xs text-ink outline-none"
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}

                <div className="flex flex-wrap gap-2 pt-2">
                  {BLOCK_TYPE_LABELS.map((b) => (
                    <button
                      key={b.type}
                      type="button"
                      onClick={() => addBlock(b.type)}
                      className="px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-line text-xs text-ink inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> {b.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-5">
            <div className="p-5 rounded-xl bg-surface hairline space-y-4">
              <h3 className="text-sm font-semibold text-ink">إعدادات النشر</h3>

              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">نوع المادة</label>
                <select value={kind} onChange={(e) => setKind(e.target.value as ContentKind)} className="w-full min-h-[40px] px-3 rounded-lg bg-canvas hairline text-xs text-ink">
                  <option value="article">مقال</option>
                  <option value="poem">قصيدة</option>
                  <option value="dialogue">حوار</option>
                  <option value="investigation">تحقيق ودراسة</option>
                  <option value="dossier">ملف خاص</option>
                </select>
              </div>

              {kind === 'poem' && (
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">نوع الشعر</label>
                  <select value={poetryType} onChange={(e) => setPoetryType(e.target.value)} className="w-full min-h-[40px] px-3 rounded-lg bg-canvas hairline text-xs text-ink">
                    <option value="قصيدة نثر">قصيدة نثر</option>
                    <option value="تفعيلة">تفعيلة</option>
                    <option value="عمودي">عمودي</option>
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">القسم</label>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full min-h-[40px] px-3 rounded-lg bg-canvas hairline text-xs text-ink">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-ink-muted">الكاتب</label>
                <select value={authorId} onChange={(e) => setAuthorId(e.target.value)} className="w-full min-h-[40px] px-3 rounded-lg bg-canvas hairline text-xs text-ink">
                  <option value="">هيئة التحرير</option>
                  {authors.map((a) => <option key={a.id} value={a.id}>{a.display_name}</option>)}
                </select>
              </div>

              {canPublish && (
                <div className="space-y-1.5">
                  <label className="text-xs text-ink-muted">الحالة</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as ArticleStatus)} className="w-full min-h-[40px] px-3 rounded-lg bg-canvas hairline text-xs text-ink">
                    <option value="draft">مسودة</option>
                    <option value="in_review">قيد المراجعة</option>
                    <option value="published">منشور</option>
                    <option value="archived">مؤرشف</option>
                  </select>
                </div>
              )}

              <div className="space-y-2.5 pt-2 hairline-t text-xs text-ink-secondary">
                {canPublish && (
                  <>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
                      <span>مادة رئيسية مميزة</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isEditorsPick} onChange={(e) => setIsEditorsPick(e.target.checked)} />
                      <span>اختيار هيئة التحرير</span>
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} />
                  <span>ظهور المادة للجمهور</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={allowComments} onChange={(e) => setAllowComments(e.target.checked)} />
                  <span>السماح بالتعليقات</span>
                </label>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface hairline space-y-3">
              <h3 className="text-sm font-semibold text-ink">صورة الغلاف</h3>
              {coverUrl && <img src={coverUrl} alt="غلاف" className="w-full rounded-lg aspect-[4/3] object-cover" />}
              <input
                type="url"
                dir="ltr"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink text-right outline-none"
              />
              <label className="w-full min-h-[38px] rounded-lg bg-surface-subtle hover:bg-line text-xs font-medium text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'جارٍ الرفع...' : 'رفع من الجهاز'}</span>
                <input type="file" accept="image/*" onChange={handleCoverUpload} className="sr-only" />
              </label>
              <input
                type="text"
                value={coverCaption}
                onChange={(e) => setCoverCaption(e.target.value)}
                placeholder="وصف صورة الغلاف..."
                className="w-full px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>

            <div className="p-5 rounded-xl bg-surface hairline space-y-3">
              <h3 className="text-sm font-semibold text-ink">تحسين محركات البحث (SEO)</h3>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="عنوان SEO مخصص..."
                className="w-full px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink outline-none"
              />
              <textarea
                rows={2}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="وصف SEO..."
                className="w-full px-3 py-2 rounded-lg bg-canvas hairline text-xs text-ink outline-none"
              />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
