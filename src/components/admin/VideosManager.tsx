import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  ExternalLink,
  Film,
  Plus,
  Search,
  Trash2,
  Youtube,
} from 'lucide-react';
import { deleteVideo, setVideoPublished } from '../../services/adminService';
import { formatSupabaseError } from '../../lib/supabase';
import { formatArabicDate, formatDuration } from '../../lib/utils';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState } from '../ui/EmptyState';
import { VideoEditor } from './VideoEditor';
import type { Category, VideoItem } from '../../types/database';

export type VideosViewMode = 'all' | 'create' | 'published' | 'drafts';

interface VideosManagerProps {
  mode: VideosViewMode;
  videos: VideoItem[];
  categories: Category[];
  actorId: string;
  loadError?: string;
  onRefresh: () => Promise<void>;
  onModeChange: (next: VideosViewMode) => void;
}

const providerLabel = (provider: VideoItem['embed_provider']): string => {
  switch (provider) {
    case 'youtube':
      return 'YouTube';
    case 'vimeo':
      return 'Vimeo';
    case 'storage':
      return 'ملف مرفوع';
    default:
      return 'رابط مباشر';
  }
};

export function VideosManager({
  mode,
  videos,
  categories,
  actorId,
  loadError,
  onRefresh,
  onModeChange,
}: VideosManagerProps) {
  const { toast } = useToast();
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [showEditor, setShowEditor] = useState(mode === 'create');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'create') {
      setEditingVideo(null);
      setShowEditor(true);
    } else {
      setShowEditor(false);
      setEditingVideo(null);
    }
  }, [mode]);

  if (showEditor) {
    return (
      <VideoEditor
        video={editingVideo}
        categories={categories}
        actorId={actorId}
        onSaved={async () => {
          await onRefresh();
          setShowEditor(false);
          setEditingVideo(null);
          if (mode === 'create') onModeChange('all');
        }}
        onCancel={() => {
          setShowEditor(false);
          setEditingVideo(null);
          if (mode === 'create') onModeChange('all');
        }}
      />
    );
  }

  const normalizedSearch = search.trim().toLowerCase();
  const filteredVideos = videos.filter((vid) => {
    if (mode === 'published' && !vid.is_published) return false;
    if (mode === 'drafts' && vid.is_published) return false;
    if (normalizedSearch) {
      const hay = `${vid.title} ${vid.description} ${vid.category?.name_ar ?? ''}`.toLowerCase();
      if (!hay.includes(normalizedSearch)) return false;
    }
    return true;
  });

  const handleTogglePublish = async (vid: VideoItem) => {
    setBusyId(vid.id);
    try {
      await setVideoPublished(vid.id, !vid.is_published, actorId);
      toast(!vid.is_published ? 'تم نشر الفيديو للزوار.' : 'أُعيد الفيديو إلى المسودات.', 'success');
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة نشر الفيديو.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vid: VideoItem) => {
    setBusyId(vid.id);
    try {
      await deleteVideo(vid.id, actorId);
      toast('تم حذف الفيديو.', 'success');
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف الفيديو.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const heading =
    mode === 'published'
      ? 'الفيديوهات المنشورة'
      : mode === 'drafts'
      ? 'مسودات المرئيات'
      : 'إدارة المرئيات والفيديو';

  return (
    <div className="space-y-5 animate-soft-enter">
      <div className="admin-glass-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-xl font-bold text-ink">{heading}</h2>
          <p className="text-xs text-ink-muted">{filteredVideos.length} مادة مرئية</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingVideo(null);
            setShowEditor(true);
          }}
          className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة فيديو</span>
        </button>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="admin-glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث في الفيديوهات والمرئيات..."
            className="w-full h-10 pr-10 pl-4 rounded-xl bg-surface hairline text-xs text-ink"
          />
        </div>
        <div className="inline-flex p-1 rounded-xl bg-surface-subtle gap-1">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'published', label: 'المنشورة' },
              { id: 'drafts', label: 'المسودات' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onModeChange(f.id)}
              className={`ios-tap px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                mode === f.id ? 'bg-surface text-accent shadow-xs font-semibold' : 'text-ink-muted'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filteredVideos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title={
            mode === 'drafts'
              ? 'لا توجد مسودات مرئيات حالياً'
              : mode === 'published'
              ? 'لا توجد فيديوهات منشورة حالياً'
              : 'لا توجد مواد مرئية بعد'
          }
          description="أضف فيديو جديداً عبر تضمين YouTube الرسمي أو رفع ملف MP4 من جهازك."
        />
      ) : (
        <div className="admin-glass-panel divide-y admin-glass-divider overflow-hidden">
          {filteredVideos.map((vid) => {
            const busy = busyId === vid.id;
            return (
              <div
                key={vid.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="w-28 aspect-video rounded-xl overflow-hidden bg-surface-subtle shrink-0 hairline flex items-center justify-center relative">
                  {vid.cover_image_url ? (
                    <img
                      src={vid.cover_image_url}
                      alt={vid.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Film className="w-6 h-6 text-ink-muted" />
                  )}
                  {vid.duration_seconds > 0 && (
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono tabular-nums">
                      {formatDuration(vid.duration_seconds)}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        vid.is_published
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {vid.is_published ? 'منشور' : 'مسودة'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-subtle text-ink-secondary font-medium">
                      {vid.embed_provider === 'youtube' && <Youtube className="w-3 h-3 text-rose-500" />}
                      {providerLabel(vid.embed_provider)}
                    </span>
                    <span className="text-ink-muted truncate">
                      {vid.category?.name_ar || 'مرئيات'} · {formatArabicDate(vid.published_at)}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink truncate">{vid.title}</h3>
                  {vid.description && (
                    <p className="text-xs text-ink-muted line-clamp-1">{vid.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`/video/${vid.slug}${!vid.is_published ? '?preview=1' : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ios-tap h-9 px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{vid.is_published ? 'عرض' : 'معاينة'}</span>
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleTogglePublish(vid)}
                    className="ios-tap h-9 px-3 rounded-lg admin-glass-subtle-btn text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {vid.is_published ? 'إلغاء النشر' : 'نشر'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVideo(vid);
                      setShowEditor(true);
                    }}
                    className="ios-tap h-9 px-3 rounded-lg bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تحرير</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelete(vid)}
                    className="p-2 rounded-lg text-ink-muted hover:text-rose-600 cursor-pointer disabled:opacity-50"
                    aria-label="حذف الفيديو"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
