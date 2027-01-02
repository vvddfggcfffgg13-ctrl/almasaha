import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Image as ImageIcon, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  createMediaPost,
  deleteMediaPost,
  fetchMediaPosts,
  reorderMediaPosts,
  type MediaPostItem,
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

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [articleId, setArticleId] = useState('');
  const [poetId, setPoetId] = useState('');
  const [figureId, setFigureId] = useState('');
  const [authorId, setAuthorId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes, fRes] = await Promise.all([
        fetchMediaPosts({ includeAll: true, limit: 100 }),
        fetchPublicPoets().catch(() => ({ poets: [] as PoetRecord[], schemaReady: false })),
        fetchPublicFigures({ limit: 100 }).catch(() => ({ ok: false, figures: [] as FigureRecord[] })),
      ]);
      if (!mRes.schemaReady) {
        setSchemaNotice(
          mRes.message ||
            'يرجى تشغيل supabase/migrations/019_editorial_platform_upgrade.sql لتفعيل منشورات الوسائط والصور.'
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !mediaUrl.trim()) {
      setError('العنوان ورابط الصورة أو الفيديو مطلوبان.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await createMediaPost({
        title: title.trim(),
        caption: caption.trim() || null,
        media_type: mediaType,
        media_url: mediaUrl.trim(),
        article_id: articleId || null,
        poet_id: poetId || null,
        figure_id: figureId || null,
        author_id: authorId || null,
        display_order: items.length,
        status: 'published',
      });
      if (!res.ok) {
        setError(res.error || 'تعذّر حفظ المنشور.');
        return;
      }
      setTitle('');
      setCaption('');
      setMediaUrl('');
      setArticleId('');
      setPoetId('');
      setFigureId('');
      setAuthorId('');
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
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h2 className="text-xl font-bold text-ink flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-accent" />
          <span>منشورات الصور والوسائط المنتقاة</span>
        </h2>
        <p className="text-xs text-ink-muted mt-1">
          انشر صوراً أو مرئيات مختارة، رتّب ظهورها، واربطها بالمقالات أو ملفات الشعراء والشخصيات والكتّاب.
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

      <form onSubmit={handleCreate} className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="عنوان الصورة أو المادة المرئية"
            className="sm:col-span-2 rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          />
          <select
            value={mediaType}
            onChange={(e) => setMediaType(e.target.value as 'image' | 'video')}
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          >
            <option value="image">صورة</option>
            <option value="video">فيديو</option>
          </select>
        </div>
        <input
          type="url"
          dir="ltr"
          value={mediaUrl}
          onChange={(e) => setMediaUrl(e.target.value)}
          required
          placeholder="https://... (رابط الصورة أو الفيديو)"
          className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
        />
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={2}
          placeholder="وصف أو تعليق توثيقي (اختياري)"
          className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <select value={articleId} onChange={(e) => setArticleId(e.target.value)} className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-ink">
            <option value="">ربط بمقال (اختياري)</option>
            {articles.slice(0, 80).map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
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
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>نشر الوسائط</span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <p className="text-sm text-ink-muted">جارٍ التحميل...</p>
        ) : (
          items.map((mp, idx) => (
            <div key={mp.id} className="rounded-2xl border border-hairline bg-surface overflow-hidden flex flex-col">
              <div className="aspect-[16/10] bg-surface-subtle overflow-hidden">
                <img src={mp.thumbnail_url || mp.media_url} alt={mp.title} className="w-full h-full object-cover" />
              </div>
              <div className="p-3 flex-1 space-y-1">
                <p className="text-sm font-bold text-ink line-clamp-1">{mp.title}</p>
                {mp.caption && <p className="text-xs text-ink-muted line-clamp-2">{mp.caption}</p>}
              </div>
              <div className="p-2 border-t border-hairline flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx === 0} className="p-1.5 rounded-lg border border-hairline disabled:opacity-40 cursor-pointer" aria-label="تحريك لأعلى">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1} className="p-1.5 rounded-lg border border-hairline disabled:opacity-40 cursor-pointer" aria-label="تحريك لأسفل">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                {canDelete && (
                  <button type="button" onClick={() => handleDelete(mp.id)} className="p-1.5 rounded-lg border border-hairline text-rose-500 hover:bg-rose-500/10 cursor-pointer" aria-label="حذف">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
