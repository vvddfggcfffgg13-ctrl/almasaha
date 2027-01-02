import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  createMediaPost,
  deleteMediaPost,
  fetchMediaPosts,
  MEDIA_SUBTYPE_OPTIONS,
  MEDIA_TYPE_LABELS,
  reorderMediaPosts,
  updateMediaPost,
  type MediaPostItem,
  type MediaPostType,
} from '../../services/platformService';
import { fetchPublicPoets } from '../../services/poetsService';
import { fetchPublicFigures } from '../../services/encyclopediaService';
import type { Article, Author } from '../../types/database';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { PoetRecord } from '../../lib/poetsConfig';

interface MediaPostsManagerProps {
  articles: Article[];
  authors: Author[];
  canDelete?: boolean;
}

export const MediaPostsManager: React.FC<MediaPostsManagerProps> = ({
  articles,
  authors,
  canDelete = true,
}) => {
  const [items, setItems] = useState<MediaPostItem[]>([]);
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schemaNotice, setSchemaNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [mediaType, setMediaType] = useState<MediaPostType>('image');
  const [mediaSubtype, setMediaSubtype] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [altText, setAltText] = useState('');
  const [sourceCredit, setSourceCredit] = useState('');
  const [creatorCredit, setCreatorCredit] = useState('');
  const [mediaDate, setMediaDate] = useState('');
  const [status, setStatus] = useState<'published' | 'draft' | 'archived'>('published');
  const [articleId, setArticleId] = useState('');
  const [poetId, setPoetId] = useState('');
  const [figureId, setFigureId] = useState('');
  const [authorId, setAuthorId] = useState('');
  const [listFilter, setListFilter] = useState<'all' | MediaPostType>('all');

  const poetMap = useMemo(() => new Map(poets.map((p) => [p.id, p.full_name])), [poets]);
  const figureMap = useMemo(() => new Map(figures.map((f) => [f.id, f.full_name])), [figures]);
  const authorMap = useMemo(() => new Map(authors.map((a) => [a.id, a.display_name])), [authors]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes, fRes] = await Promise.all([
        fetchMediaPosts({ includeAll: true, limit: 100 }),
        fetchPublicPoets().catch(() => ({ poets: [] as PoetRecord[], schemaReady: false })),
        fetchPublicFigures({ limit: 200 }).catch(() => ({ ok: false, figures: [] as FigureRecord[] })),
      ]);
      if (!mRes.schemaReady) {
        setSchemaNotice(
          mRes.message ||
            'يرجى تشغيل supabase/migrations/019_editorial_platform_upgrade.sql و 022_search_media_community_poetry_upgrade.sql لتفعيل الوسائط وربطها بالملفات.'
        );
      } else {
        setSchemaNotice(null);
      }
      setItems(mRes.items || []);
      setPoets(pRes.poets || []);
      setFigures(fRes.figures || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCaption('');
    setMediaType('image');
    setMediaSubtype('');
    setMediaUrl('');
    setThumbnailUrl('');
    setAltText('');
    setSourceCredit('');
    setCreatorCredit('');
    setMediaDate('');
    setStatus('published');
    setArticleId('');
    setPoetId('');
    setFigureId('');
    setAuthorId('');
  };

  const startEdit = (item: MediaPostItem) => {
    setEditingId(item.id);
    setTitle(item.title || '');
    setCaption(item.caption || '');
    setMediaType(item.media_type || 'image');
    setMediaSubtype(item.media_subtype || '');
    setMediaUrl(item.media_url || '');
    setThumbnailUrl(item.thumbnail_url || '');
    setAltText(item.alt_text || '');
    setSourceCredit(item.source_credit || '');
    setCreatorCredit(item.creator_credit || '');
    setMediaDate(item.media_date || '');
    setStatus(item.status || 'published');
    setArticleId(item.article_id || '');
    setPoetId(item.poet_id || '');
    setFigureId(item.figure_id || '');
    setAuthorId(item.author_id || '');
    setError(null);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !mediaUrl.trim()) {
      setError('العنوان ورابط الوسائط مطلوبان.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const payload: Partial<MediaPostItem> = {
      title: title.trim(),
      caption: caption.trim() || null,
      media_type: mediaType,
      media_subtype: mediaSubtype || null,
      media_url: mediaUrl.trim(),
      thumbnail_url: thumbnailUrl.trim() || null,
      alt_text: altText.trim() || null,
      source_credit: sourceCredit.trim() || null,
      creator_credit: creatorCredit.trim() || null,
      media_date: mediaDate.trim() || null,
      article_id: articleId || null,
      poet_id: poetId || null,
      figure_id: figureId || null,
      author_id: authorId || null,
      status,
    };

    try {
      if (editingId) {
        const res = await updateMediaPost(editingId, payload);
        if (!res.ok) {
          setError(res.error || 'تعذّر تحديث المادة الإعلامية.');
          return;
        }
        setNotice('تم تحديث المادة الإعلامية بنجاح.');
      } else {
        const res = await createMediaPost({ ...payload, display_order: items.length });
        if (!res.ok) {
          setError(res.error || 'تعذّر حفظ المادة الإعلامية.');
          return;
        }
        setNotice('تم نشر المادة الإعلامية وربطها بنجاح.');
      }
      resetForm();
      await load();
    } finally {
      setSaving(false);
    }
  };

  const moveItem = async (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    setItems(copy);
    await reorderMediaPosts(copy.map((c) => c.id));
  };

  const handleDelete = async (id: string) => {
    const res = await deleteMediaPost(id);
    if (!res.ok) {
      setError(res.error || 'تعذّر الحذف.');
      return;
    }
    if (editingId === id) resetForm();
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const visibleItems = useMemo(
    () => (listFilter === 'all' ? items : items.filter((i) => i.media_type === listFilter)),
    [items, listFilter]
  );

  const renderIcon = (type: MediaPostType) => {
    if (type === 'video') return <Film className="w-5 h-5" />;
    if (type === 'audio') return <FileAudio className="w-5 h-5" />;
    if (type === 'document') return <FileText className="w-5 h-5" />;
    return <ImageIcon className="w-5 h-5" />;
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h2 className="text-xl font-bold text-ink flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-accent" />
          <span>إدارة المعرض الإعلامي وربط الوسائط بالملفات</span>
        </h2>
        <p className="text-xs text-ink-muted mt-1">
          أضف وعدّل صوراً تاريخية ونادرة أو مقابلات فيديو أو تسجيلات صوتية أو وثائق، واربطها مباشرة بالشاعر أو الشخصية أو الكاتب أو المقال لتظهر تلقائياً في «المعرض الإعلامي».
        </p>
      </div>

      {schemaNotice && (
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
          {schemaNotice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            {editingId ? 'تعديل مادة إعلامية' : 'إضافة مادة إعلامية جديدة'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء التعديل</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="عنوان الصورة أو المقابلة أو الوثيقة *"
            className="sm:col-span-2 rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          />
          <select
            value={mediaType}
            onChange={(e) => setMediaType(e.target.value as MediaPostType)}
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          >
            <option value="image">صورة</option>
            <option value="video">فيديو</option>
            <option value="audio">تسجيل صوتي</option>
            <option value="document">وثيقة / ملف</option>
          </select>
          <select
            value={mediaSubtype}
            onChange={(e) => setMediaSubtype(e.target.value)}
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
          >
            {MEDIA_SUBTYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="url"
            dir="ltr"
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            required
            placeholder="https://... (رابط الصورة / الفيديو / الصوت / الوثيقة) *"
            className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          />
          <input
            type="url"
            dir="ltr"
            value={thumbnailUrl}
            onChange={(e) => setThumbnailUrl(e.target.value)}
            placeholder="https://... (صورة مصغّرة اختيارية)"
            className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          />
        </div>

        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={2}
          placeholder="وصف أو تعليق توثيقي (اختياري)"
          className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={sourceCredit}
            onChange={(e) => setSourceCredit(e.target.value)}
            placeholder="المصدر / الأرشيف (اختياري)"
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink"
          />
          <input
            type="text"
            value={creatorCredit}
            onChange={(e) => setCreatorCredit(e.target.value)}
            placeholder="المصوّر / المُعدّ (اختياري)"
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink"
          />
          <input
            type="text"
            value={mediaDate}
            onChange={(e) => setMediaDate(e.target.value)}
            placeholder="التاريخ (مثال: 1968 أو 2024)"
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink"
          />
          <input
            type="text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="نص بديل للصورة (اختياري)"
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink"
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-muted">ربط المادة بملف أو محتوى:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <select value={poetId} onChange={(e) => setPoetId(e.target.value)} className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink">
              <option value="">ربط بشاعر (اختياري)</option>
              {poets.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
            <select value={figureId} onChange={(e) => setFigureId(e.target.value)} className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink">
              <option value="">ربط بشخصية (اختياري)</option>
              {figures.map((f) => <option key={f.id} value={f.id}>{f.full_name}</option>)}
            </select>
            <select value={authorId} onChange={(e) => setAuthorId(e.target.value)} className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink">
              <option value="">ربط بكاتب (اختياري)</option>
              {authors.map((a) => <option key={a.id} value={a.id}>{a.display_name}</option>)}
            </select>
            <select value={articleId} onChange={(e) => setArticleId(e.target.value)} className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink">
              <option value="">ربط بمقال (اختياري)</option>
              {articles.slice(0, 120).map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'published' | 'draft' | 'archived')}
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
          >
            <option value="published">منشورة</option>
            <option value="draft">مسودة</option>
            <option value="archived">مؤرشفة</option>
          </select>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? 'حفظ التعديلات' : 'نشر المادة'}</span>
          </button>
        </div>
      </form>

      {/* Filter tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle text-xs overflow-x-auto max-w-full">
        {(['all', 'image', 'video', 'audio', 'document'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setListFilter(t)}
            className={`px-3.5 py-1.5 rounded-full font-medium whitespace-nowrap cursor-pointer transition-colors ${
              listFilter === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {t === 'all' ? `الكل (${items.length})` : MEDIA_TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <p className="text-sm text-ink-muted">جارٍ التحميل...</p>
        ) : visibleItems.length === 0 ? (
          <p className="text-sm text-ink-muted col-span-full py-6 text-center">لا توجد مواد إعلامية مطابقة حالياً.</p>
        ) : (
          visibleItems.map((mp) => {
            const idx = items.findIndex((x) => x.id === mp.id);
            const links: string[] = [];
            if (mp.poet_id && poetMap.has(mp.poet_id)) links.push(`شاعر: ${poetMap.get(mp.poet_id)}`);
            if (mp.figure_id && figureMap.has(mp.figure_id)) links.push(`شخصية: ${figureMap.get(mp.figure_id)}`);
            if (mp.author_id && authorMap.has(mp.author_id)) links.push(`كاتب: ${authorMap.get(mp.author_id)}`);
            return (
              <div key={mp.id} className="rounded-2xl border border-hairline bg-surface overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-surface-subtle overflow-hidden flex items-center justify-center text-ink-muted">
                  {mp.media_type === 'image' || mp.thumbnail_url ? (
                    <img
                      src={mp.thumbnail_url || mp.media_url}
                      alt={mp.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-xs">
                      {renderIcon(mp.media_type)}
                      <span>{MEDIA_TYPE_LABELS[mp.media_type]}</span>
                    </div>
                  )}
                </div>
                <div className="p-3.5 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-accent">{MEDIA_TYPE_LABELS[mp.media_type]}</span>
                    {mp.status !== 'published' && (
                      <span className="text-amber-700 dark:text-amber-300">
                        {mp.status === 'draft' ? 'مسودة' : 'مؤرشفة'}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-ink line-clamp-1">{mp.title}</p>
                  {mp.caption && <p className="text-xs text-ink-muted line-clamp-2">{mp.caption}</p>}
                  {links.length > 0 && (
                    <p className="text-[11px] text-ink-secondary line-clamp-1">{links.join(' · ')}</p>
                  )}
                  {(mp.media_date || mp.source_credit || mp.creator_credit) && (
                    <p className="text-[10.5px] text-ink-muted line-clamp-1">
                      {[mp.media_date, mp.creator_credit, mp.source_credit].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="p-2 border-t border-hairline flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx <= 0} className="p-1.5 rounded-lg border border-hairline disabled:opacity-40 cursor-pointer" aria-label="تحريك لأعلى">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1} className="p-1.5 rounded-lg border border-hairline disabled:opacity-40 cursor-pointer" aria-label="تحريك لأسفل">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => startEdit(mp)} className="p-1.5 rounded-lg border border-hairline text-accent hover:bg-accent-soft cursor-pointer" aria-label="تعديل">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {canDelete && (
                    <button type="button" onClick={() => handleDelete(mp.id)} className="p-1.5 rounded-lg border border-hairline text-rose-500 hover:bg-rose-500/10 cursor-pointer" aria-label="حذف">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
