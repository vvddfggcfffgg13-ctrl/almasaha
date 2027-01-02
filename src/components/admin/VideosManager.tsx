import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Home,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Youtube,
} from 'lucide-react';
import {
  deleteVideo,
  deleteVideoSection,
  fetchVideoSectionsAdmin,
  saveHomepageVideosConfig,
  saveVideoSection,
  setVideoStatus,
  updateVideoHomepageControl,
} from '../../services/adminService';
import { useSiteSettings } from '../../contexts/SiteSettingsContext';
import { formatSupabaseError } from '../../lib/supabase';
import { normalizeHomepageVideosConfig } from '../../lib/homepageMediaSettings';
import { formatArabicDate, formatDuration } from '../../lib/utils';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState } from '../ui/EmptyState';
import { VideoEditor } from './VideoEditor';
import type { Category, VideoItem, VideoSection, VideoStatus } from '../../types/database';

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

const statusLabelMap: Record<VideoStatus, string> = {
  published: 'منشور',
  in_review: 'قيد المراجعة',
  draft: 'مسودة',
  archived: 'مؤرشف',
};

const statusStyleMap: Record<VideoStatus, string> = {
  published: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  in_review: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  draft: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  archived: 'bg-surface-subtle text-ink-muted',
};

export function VideosManager({
  mode,
  videos,
  actorId,
  loadError,
  onRefresh,
  onModeChange,
}: VideosManagerProps) {
  const { toast } = useToast();
  const { settings, refreshSettings } = useSiteSettings();
  const currentHomeCfg = normalizeHomepageVideosConfig(settings.homepage_videos_config);

  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [showEditor, setShowEditor] = useState(mode === 'create');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | VideoStatus>(
    mode === 'published' ? 'published' : mode === 'drafts' ? 'draft' : 'all'
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Independent Video Sections state
  const [videoSections, setVideoSections] = useState<VideoSection[]>([]);
  const [sectionsSchemaReady, setSectionsSchemaReady] = useState(true);
  const [showSectionsPanel, setShowSectionsPanel] = useState(false);
  const [secEditingId, setSecEditingId] = useState<string | null>(null);
  const [secNameAr, setSecNameAr] = useState('');
  const [secNameEn, setSecNameEn] = useState('');
  const [secDesc, setSecDesc] = useState('');
  const [secOrder, setSecOrder] = useState(0);
  const [savingSection, setSavingSection] = useState(false);
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<string | null>(null);

  // Homepage global videos settings state
  const [showHomeSettings, setShowHomeSettings] = useState(false);
  const [homeEnabled, setHomeEnabled] = useState(currentHomeCfg.enabled);
  const [homeLimit, setHomeLimit] = useState(currentHomeCfg.limit);
  const [savingHomeCfg, setSavingHomeCfg] = useState(false);

  const loadSections = useCallback(async () => {
    try {
      const res = await fetchVideoSectionsAdmin();
      setVideoSections(res.items);
      setSectionsSchemaReady(res.schemaReady);
    } catch {
      // Keep UI functional even if sections query fails transiently
    }
  }, []);

  useEffect(() => {
    void loadSections();
  }, [loadSections]);

  useEffect(() => {
    setHomeEnabled(currentHomeCfg.enabled);
    setHomeLimit(currentHomeCfg.limit);
  }, [currentHomeCfg.enabled, currentHomeCfg.limit]);

  useEffect(() => {
    if (mode === 'create') {
      setEditingVideo(null);
      setShowEditor(true);
    } else {
      setShowEditor(false);
      setEditingVideo(null);
      setStatusFilter(mode === 'published' ? 'published' : mode === 'drafts' ? 'draft' : 'all');
    }
  }, [mode]);

  if (showEditor) {
    return (
      <VideoEditor
        video={editingVideo}
        videoSections={videoSections}
        sectionsSchemaReady={sectionsSchemaReady}
        actorId={actorId}
        onSectionsChange={loadSections}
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

  const getEffectiveStatus = (vid: VideoItem): VideoStatus =>
    vid.status ?? (vid.is_published ? 'published' : 'draft');

  const normalizedSearch = search.trim().toLowerCase();
  const filteredVideos = videos.filter((vid) => {
    const st = getEffectiveStatus(vid);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (normalizedSearch) {
      const hay = `${vid.title} ${vid.title_en ?? ''} ${vid.description} ${vid.video_section?.name_ar ?? ''} ${vid.category?.name_ar ?? ''}`.toLowerCase();
      if (!hay.includes(normalizedSearch)) return false;
    }
    return true;
  });

  const handleStatusChange = async (vid: VideoItem, nextStatus: VideoStatus) => {
    setBusyId(vid.id);
    try {
      await setVideoStatus(vid.id, nextStatus, actorId);
      toast(`تم تحديث حالة الفيديو إلى «${statusLabelMap[nextStatus]}».`, 'success');
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة الفيديو.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleHomeToggle = async (vid: VideoItem) => {
    const nextShow = vid.show_on_homepage === false;
    setBusyId(vid.id);
    try {
      await updateVideoHomepageControl(vid.id, { show_on_homepage: nextShow }, actorId);
      toast(
        nextShow
          ? 'سيظهر الفيديو في الصفحة الرئيسية.'
          : 'أُخفي الفيديو من الصفحة الرئيسية مع بقائه في صفحة المرئيات.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث ظهور الفيديو في الرئيسية.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handlePinToggle = async (vid: VideoItem) => {
    const nextPin = !vid.is_featured_home;
    setBusyId(vid.id);
    try {
      await updateVideoHomepageControl(vid.id, { is_featured_home: nextPin }, actorId);
      toast(
        nextPin
          ? 'تم تثبيت الفيديو في مقدمة قسم المرئيات بالرئيسية.'
          : 'تم إلغاء تثبيت الفيديو.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث تثبيت الفيديو.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleOrderChange = async (vid: VideoItem, orderVal: number) => {
    setBusyId(vid.id);
    try {
      await updateVideoHomepageControl(
        vid.id,
        { home_sort_order: Math.max(0, Math.round(orderVal)) },
        actorId
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث ترتيب الفيديو.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vid: VideoItem) => {
    setBusyId(vid.id);
    try {
      await deleteVideo(vid.id, actorId);
      toast('تم حذف الفيديو نهائياً.', 'success');
      setConfirmDeleteId(null);
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف الفيديو.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSection = async () => {
    if (!secNameAr.trim()) return;
    setSavingSection(true);
    try {
      await saveVideoSection(
        {
          id: secEditingId ?? undefined,
          name_ar: secNameAr.trim(),
          name_en: secNameEn.trim(),
          description: secDesc.trim(),
          display_order: secOrder,
          is_active: true,
        },
        actorId
      );
      toast(secEditingId ? 'تم تحديث قسم المرئيات.' : 'تم إنشاء قسم مرئيات جديد.', 'success');
      setSecEditingId(null);
      setSecNameAr('');
      setSecNameEn('');
      setSecDesc('');
      setSecOrder(0);
      await loadSections();
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ قسم المرئيات.'), 'error');
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteSection = async (id: string) => {
    try {
      await deleteVideoSection(id, actorId);
      toast('تم حذف قسم المرئيات (دون حذف الفيديوهات المرتبطة).', 'success');
      setConfirmDeleteSectionId(null);
      await loadSections();
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف قسم المرئيات.'), 'error');
    }
  };

  const handleSaveHomeConfig = async () => {
    setSavingHomeCfg(true);
    try {
      await saveHomepageVideosConfig({ enabled: homeEnabled, limit: homeLimit }, actorId);
      await refreshSettings(true);
      toast('تم حفظ إعدادات عرض المرئيات في الصفحة الرئيسية.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ إعدادات الصفحة الرئيسية.'), 'error');
    } finally {
      setSavingHomeCfg(false);
    }
  };

  const heading =
    statusFilter === 'published'
      ? 'الفيديوهات المنشورة'
      : statusFilter === 'in_review'
      ? 'المرئيات قيد المراجعة'
      : statusFilter === 'draft'
      ? 'مسودات المرئيات'
      : statusFilter === 'archived'
      ? 'أرشيف المرئيات'
      : 'إدارة المرئيات والفيديو';

  return (
    <div className="space-y-5 animate-soft-enter">
      {/* Header */}
      <div className="admin-glass-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-xl font-bold text-ink">{heading}</h2>
          <p className="text-xs text-ink-muted">
            {filteredVideos.length} مادة مرئية · {videoSections.length} قسم مستقل للمرئيات
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSectionsPanel((v) => !v)}
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-accent" />
            <span>أقسام المرئيات</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHomeSettings((v) => !v)}
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 text-accent" />
            <span>عرض الرئيسية</span>
          </button>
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
      </div>

      {!sectionsSchemaReady && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            لتفعيل أقسام المرئيات المستقلة والتحكم الكامل بالصفحة الرئيسية وحقول SEO في قاعدة البيانات، يرجى تشغيل ملف الترحيل <code>supabase/migrations/025_videos_sections_homepage_seo.sql</code> في Supabase SQL Editor.
          </span>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Homepage Global Videos Settings Panel */}
      {showHomeSettings && (
        <section className="admin-glass-panel p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-ink">إعدادات قسم المرئيات في الصفحة الرئيسية</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              تفعيل أو إيقاف ظهور الشريط بالكامل، وتحديد عدد الفيديوهات المعروضة في الصفحة الرئيسية.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <label className="p-3.5 rounded-xl bg-surface hairline flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-ink">إظهار قسم المرئيات بالرئيسية</p>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  لا يؤثر إيقافه على صفحة «المرئيات» المستقلة.
                </p>
              </div>
              <input
                type="checkbox"
                checked={homeEnabled}
                onChange={(e) => setHomeEnabled(e.target.checked)}
                className="accent-[var(--brand-accent)] w-4 h-4 cursor-pointer"
              />
            </label>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                عدد الفيديوهات الظاهرة بالرئيسية (1–24)
              </label>
              <input
                type="number"
                min={1}
                max={24}
                value={homeLimit}
                onChange={(e) => setHomeLimit(Math.max(1, Math.min(24, Number(e.target.value) || 8)))}
                className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs font-mono text-ink"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingHomeCfg}
              onClick={handleSaveHomeConfig}
              className="ios-tap px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingHomeCfg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>حفظ إعدادات الرئيسية</span>
            </button>
          </div>
        </section>
      )}

      {/* Independent Video Sections Manager Panel */}
      {showSectionsPanel && (
        <section className="admin-glass-panel p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-ink">إدارة أقسام المرئيات (مستقلة تماماً)</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              هذه الأقسام خاصة بالمرئيات فقط ولا ترتبط بأقسام المقالات أو الشعر أو الملفات. يمكنك إنشاء أي اسم قسم وتعديله وحذفه بحرية.
            </p>
          </div>

          <div className="grid sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-4 space-y-1">
              <label className="text-[11px] font-medium text-ink-secondary">اسم القسم بالعربية *</label>
              <input
                type="text"
                value={secNameAr}
                onChange={(e) => setSecNameAr(e.target.value)}
                placeholder="مثال: السينما الوثائقية"
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="text-[11px] font-medium text-ink-secondary">الاسم بالإنجليزية</label>
              <input
                type="text"
                dir="ltr"
                value={secNameEn}
                onChange={(e) => setSecNameEn(e.target.value)}
                placeholder="Documentary"
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[11px] font-medium text-ink-secondary">الترتيب</label>
              <input
                type="number"
                min={0}
                value={secOrder}
                onChange={(e) => setSecOrder(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
              />
            </div>
            <div className="sm:col-span-3 flex items-center gap-2">
              <button
                type="button"
                disabled={savingSection || !secNameAr.trim() || !sectionsSchemaReady}
                onClick={handleSaveSection}
                className="ios-tap flex-1 h-10 px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {savingSection ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{secEditingId ? 'حفظ التعديل' : 'إضافة قسم'}</span>
              </button>
              {secEditingId && (
                <button
                  type="button"
                  onClick={() => {
                    setSecEditingId(null);
                    setSecNameAr('');
                    setSecNameEn('');
                    setSecDesc('');
                    setSecOrder(0);
                  }}
                  className="h-10 px-2.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  إلغاء
                </button>
              )}
            </div>
          </div>

          {videoSections.length === 0 ? (
            <p className="text-xs text-ink-muted py-2">لا توجد أقسام مرئيات مسجلة بعد.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {videoSections.map((sec) => {
                const count = videos.filter((v) => v.video_section_id === sec.id).length;
                return (
                  <div
                    key={sec.id}
                    className="p-3 rounded-xl bg-surface hairline flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink truncate">{sec.name_ar}</p>
                      <p className="text-[10.5px] text-ink-muted truncate">
                        {sec.name_en ? `${sec.name_en} · ` : ''}
                        {count} فيديو · ترتيب {sec.display_order}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSecEditingId(sec.id);
                          setSecNameAr(sec.name_ar);
                          setSecNameEn(sec.name_en ?? '');
                          setSecDesc(sec.description ?? '');
                          setSecOrder(sec.display_order);
                        }}
                        aria-label={`تعديل قسم ${sec.name_ar}`}
                        className="p-1.5 rounded-lg text-ink-muted hover:text-accent cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteSectionId === sec.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteSection(sec.id)}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          تأكيد
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSectionId(sec.id)}
                          aria-label={`حذف قسم ${sec.name_ar}`}
                          className="p-1.5 rounded-lg text-ink-muted hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Search + 4-state Status Filters */}
      <div className="admin-glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالعنوان العربي أو الإنجليزي أو القسم..."
            className="w-full h-10 pr-10 pl-4 rounded-xl bg-surface hairline text-xs text-ink"
          />
        </div>
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-surface-subtle gap-1">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'published', label: 'منشور' },
              { id: 'in_review', label: 'قيد المراجعة' },
              { id: 'draft', label: 'مسودة' },
              { id: 'archived', label: 'مؤرشف' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setStatusFilter(f.id);
                if (f.id === 'published') onModeChange('published');
                else if (f.id === 'draft') onModeChange('drafts');
                else onModeChange('all');
              }}
              className={`ios-tap px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-surface text-accent shadow-xs font-semibold'
                  : 'text-ink-muted'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Videos List */}
      {filteredVideos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title="لا توجد مواد مرئية مطابقة"
          description="أضف فيديو جديداً عبر رابط مباشر أو تضمين YouTube/Vimeo الرسمي أو الرفع من جهازك."
        />
      ) : (
        <div className="admin-glass-panel divide-y admin-glass-divider overflow-hidden">
          {filteredVideos.map((vid) => {
            const busy = busyId === vid.id;
            const st = getEffectiveStatus(vid);
            const shownOnHome = vid.show_on_homepage !== false;
            const pinned = Boolean(vid.is_featured_home);

            return (
              <div
                key={vid.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4"
              >
                <div className="w-28 aspect-video rounded-xl overflow-hidden bg-surface-subtle shrink-0 hairline flex items-center justify-center relative">
                  {vid.home_cover_url || vid.cover_image_url ? (
                    <img
                      src={vid.home_cover_url || vid.cover_image_url || ''}
                      alt={vid.cover_alt || vid.title}
                      referrerPolicy="no-referrer"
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
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${statusStyleMap[st]}`}>
                      {statusLabelMap[st]}
                    </span>
                    <span className="text-ink-secondary font-medium inline-flex items-center gap-1">
                      {vid.embed_provider === 'youtube' && <Youtube className="w-3 h-3 text-rose-500" />}
                      {providerLabel(vid.embed_provider)}
                    </span>
                    <span className="text-ink-muted">·</span>
                    <span className="text-accent font-medium truncate">
                      {vid.video_section?.name_ar || vid.category?.name_ar || 'مرئيات عامة'}
                    </span>
                    {vid.production_year && (
                      <>
                        <span className="text-ink-muted">·</span>
                        <span className="font-mono text-ink-muted">{vid.production_year}</span>
                      </>
                    )}
                    <span className="text-ink-muted">·</span>
                    <span className="text-ink-muted">{formatArabicDate(vid.published_at)}</span>
                  </div>
                  <h3 className="text-base font-bold text-ink truncate">{vid.title}</h3>
                  {vid.title_en && (
                    <p dir="ltr" className="text-[11px] text-ink-muted truncate text-right">
                      {vid.title_en}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-ink-muted">
                    <span className={shownOnHome ? 'text-emerald-700 dark:text-emerald-300' : ''}>
                      {shownOnHome ? 'يظهر بالرئيسية' : 'مخفي من الرئيسية'}
                    </span>
                    {pinned && <span className="text-accent font-semibold">مثبّت في المقدمة</span>}
                    <label className="inline-flex items-center gap-1.5">
                      <span>الترتيب:</span>
                      <input
                        type="number"
                        min={0}
                        defaultValue={vid.home_sort_order ?? 0}
                        onBlur={(e) => {
                          const nextVal = Number(e.target.value) || 0;
                          if (nextVal !== (vid.home_sort_order ?? 0)) {
                            void handleOrderChange(vid, nextVal);
                          }
                        }}
                        className="w-14 h-6 px-1.5 rounded bg-surface hairline text-[11px] font-mono text-ink"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleHomeToggle(vid)}
                    title={shownOnHome ? 'إزالة من الصفحة الرئيسية (يبقى في المرئيات)' : 'إظهار في الصفحة الرئيسية'}
                    className="ios-tap h-8 px-2.5 rounded-lg admin-glass-subtle-btn text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {shownOnHome ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{shownOnHome ? 'إخفاء عن الرئيسية' : 'إظهار بالرئيسية'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePinToggle(vid)}
                    title={pinned ? 'إلغاء تثبيت الفيديو' : 'تثبيت في مقدمة المرئيات بالرئيسية'}
                    className={`ios-tap h-8 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                      pinned ? 'bg-accent text-white' : 'admin-glass-subtle-btn'
                    }`}
                  >
                    {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                  </button>
                  <select
                    disabled={busy}
                    value={st}
                    onChange={(e) => void handleStatusChange(vid, e.target.value as VideoStatus)}
                    aria-label="تغيير حالة نشر الفيديو"
                    className="h-8 px-2 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold cursor-pointer"
                  >
                    <option value="draft">مسودة</option>
                    <option value="in_review">قيد المراجعة</option>
                    <option value="published">منشور</option>
                    <option value="archived">مؤرشف</option>
                  </select>
                  <a
                    href={`/video/${vid.slug}${st !== 'published' ? '?preview=1' : ''}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ios-tap h-8 px-2.5 rounded-lg admin-glass-subtle-btn text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVideo(vid);
                      setShowEditor(true);
                    }}
                    className="ios-tap h-8 px-3 rounded-lg bg-accent-soft text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تحرير</span>
                  </button>
                  {confirmDeleteId === vid.id ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(vid)}
                      className="ios-tap h-8 px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>تأكيد الحذف</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(vid.id)}
                      className="p-2 rounded-lg text-ink-muted hover:text-rose-600 cursor-pointer disabled:opacity-50"
                      aria-label="حذف الفيديو"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
