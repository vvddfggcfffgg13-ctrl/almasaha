import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  ExternalLink,
  FileClock,
  Headphones,
  Plus,
  Radio,
  Search,
  Trash2,
  Youtube,
} from 'lucide-react';
import {
  deletePodcastEpisode,
  deletePodcastShow,
  savePodcastShow,
  setPodcastEpisodePublished,
} from '../../services/adminService';
import { formatSupabaseError } from '../../lib/supabase';
import { classifyAudioUrl } from '../../lib/mediaMeta';
import {
  listEditorDrafts,
  removeEditorDraftByKey,
  type PodcastDraftFields,
  type SavedEditorDraft,
} from '../../lib/editorDrafts';
import { formatArabicDate, formatDuration } from '../../lib/utils';
import { getPlayerLogoById } from '../../lib/playerLogos';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState } from '../ui/EmptyState';
import { PodcastEditor } from './PodcastEditor';
import type { Category, PodcastEpisode, PodcastShow } from '../../types/database';

export type PodcastsViewMode = 'all' | 'create' | 'published' | 'drafts';

interface PodcastsManagerProps {
  mode: PodcastsViewMode;
  shows: PodcastShow[];
  episodes: PodcastEpisode[];
  categories: Category[];
  actorId: string;
  loadError?: string;
  onRefresh: () => Promise<void>;
  onModeChange: (next: PodcastsViewMode) => void;
}

export function PodcastsManager({
  mode,
  shows,
  episodes,
  categories,
  actorId,
  loadError,
  onRefresh,
  onModeChange,
}: PodcastsManagerProps) {
  const { toast } = useToast();
  const [editingEpisode, setEditingEpisode] = useState<PodcastEpisode | null>(null);
  const [showEditor, setShowEditor] = useState(mode === 'create');
  const [activeDraft, setActiveDraft] = useState<SavedEditorDraft<PodcastDraftFields> | null>(null);
  const [localDrafts, setLocalDrafts] = useState<SavedEditorDraft<PodcastDraftFields>[]>([]);
  const [showShowsPanel, setShowShowsPanel] = useState(false);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [localShows, setLocalShows] = useState<PodcastShow[]>(shows);
  const prevModeRef = useRef<PodcastsViewMode>(mode);

  // Quick show editor inside Shows drawer
  const [editingShow, setEditingShow] = useState<PodcastShow | null>(null);
  const [showTitle, setShowTitle] = useState('');
  const [showHost, setShowHost] = useState('');
  const [showCategoryId, setShowCategoryId] = useState('');
  const [showDesc, setShowDesc] = useState('');
  const [savingShow, setSavingShow] = useState(false);

  const reloadLocalDrafts = () => {
    setLocalDrafts(
      listEditorDrafts('podcast_episode', actorId) as SavedEditorDraft<PodcastDraftFields>[]
    );
  };

  useEffect(() => {
    setLocalShows(shows);
  }, [shows]);

  useEffect(() => {
    reloadLocalDrafts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorId, showEditor, editingEpisode?.id]);

  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;
    if (mode === 'create') {
      setActiveDraft(null);
      setEditingEpisode(null);
      setShowEditor(true);
      setShowShowsPanel(false);
    } else {
      setActiveDraft(null);
      setShowEditor(false);
      setEditingEpisode(null);
    }
  }, [mode]);

  if (showEditor) {
    return (
      <PodcastEditor
        episode={editingEpisode}
        initialDraft={activeDraft}
        shows={localShows}
        categories={categories}
        actorId={actorId}
        onShowCreated={(created) => {
          setLocalShows((prev) => [created, ...prev]);
        }}
        onSaved={async (saved) => {
          // Stay inside editor after saving — never close editor or redirect!
          setEditingEpisode(saved);
          setActiveDraft(null);
          reloadLocalDrafts();
          await onRefresh();
        }}
        onCancel={() => {
          setActiveDraft(null);
          setShowEditor(false);
          setEditingEpisode(null);
          reloadLocalDrafts();
          if (mode === 'create') onModeChange('all');
        }}
      />
    );
  }

  const normalizedSearch = search.trim().toLowerCase();
  const filteredEpisodes = episodes.filter((ep) => {
    if (mode === 'published' && !ep.is_published) return false;
    if (mode === 'drafts' && ep.is_published) return false;
    if (normalizedSearch) {
      const hay = `${ep.title} ${ep.description} ${ep.show?.title ?? ''} ${ep.show?.host_name ?? ''}`.toLowerCase();
      if (!hay.includes(normalizedSearch)) return false;
    }
    return true;
  });

  const handleTogglePublish = async (ep: PodcastEpisode) => {
    setBusyId(ep.id);
    try {
      await setPodcastEpisodePublished(ep.id, !ep.is_published, actorId);
      toast(
        !ep.is_published ? 'تم نشر الحلقة للزوار.' : 'أُعيدت الحلقة إلى المسودات.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة النشر.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ep: PodcastEpisode) => {
    setBusyId(ep.id);
    try {
      await deletePodcastEpisode(ep.id, actorId);
      toast('تم حذف الحلقة الصوتية.', 'success');
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف الحلقة.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const startEditShow = (s?: PodcastShow) => {
    setEditingShow(s ?? null);
    setShowTitle(s?.title ?? '');
    setShowHost(s?.host_name ?? '');
    setShowCategoryId(s?.category_id ?? '');
    setShowDesc(s?.description ?? '');
  };

  const handleSaveShow = async () => {
    if (!showTitle.trim() || !showHost.trim()) {
      toast('اسم البرنامج واسم المقدم مطلوبان.', 'error');
      return;
    }
    setSavingShow(true);
    try {
      await savePodcastShow(
        {
          id: editingShow?.id,
          title: showTitle,
          host_name: showHost,
          category_id: showCategoryId || null,
          description: showDesc,
          is_active: true,
        },
        actorId
      );
      toast(editingShow ? 'تم تحديث البرنامج الصوتي.' : 'تم إنشاء البرنامج الصوتي.', 'success');
      startEditShow(undefined);
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ البرنامج الصوتي.'), 'error');
    } finally {
      setSavingShow(false);
    }
  };

  const heading =
    mode === 'published'
      ? 'الحلقات المنشورة'
      : mode === 'drafts'
      ? 'مسودات البودكاست'
      : 'إدارة البودكاست والحلقات الصوتية';

  return (
    <div className="space-y-5 animate-soft-enter">
      <div className="admin-glass-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-xl font-bold text-ink">{heading}</h2>
          <p className="text-xs text-ink-muted">
            {filteredEpisodes.length} حلقة · {localShows.length} برامج صوتية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowShowsPanel((v) => !v)}
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{showShowsPanel ? 'عرض الحلقات' : 'البرامج الصوتية'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingEpisode(null);
              setShowEditor(true);
            }}
            className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة حلقة صوتية</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Local browser saved drafts (honestly distinguished from server DB rows) */}
      {localDrafts.length > 0 && !showShowsPanel && (
        <section className="admin-glass-panel p-4 space-y-3 border border-amber-500/25 bg-amber-500/5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-100">
              <FileClock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>مسودات بودكاست محفوظة محلياً في هذا المتصفح ({localDrafts.length})</span>
            </div>
            <span className="text-[11px] text-ink-muted">لا تُنشر تلقائياً</span>
          </div>
          <div className="divide-y admin-glass-divider">
            {localDrafts.map((draft) => {
              const target = draft.targetId ? episodes.find((e) => e.id === draft.targetId) ?? null : null;
              return (
                <div key={draft.key} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-ink truncate">{draft.titlePreview}</p>
                    <p className="text-[11px] text-ink-muted">
                      {draft.targetId ? 'مسودة تعديل لحلقة موجودة' : 'مسودة حلقة جديدة'} · محفوظ محلياً كمسودة ·{' '}
                      {new Date(draft.updatedAt).toLocaleString('ar-IQ', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDraft(draft);
                        setEditingEpisode(target);
                        setShowEditor(true);
                      }}
                      className="ios-tap min-h-[32px] px-3 rounded-lg bg-accent text-white text-[11px] font-semibold cursor-pointer"
                    >
                      استئناف التحرير
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        removeEditorDraftByKey(draft.key);
                        reloadLocalDrafts();
                        toast('تم حذف المسودة المحلية.', 'info');
                      }}
                      className="ios-tap min-h-[32px] px-2.5 rounded-lg admin-glass-subtle-btn hover:text-rose-600 text-[11px] font-medium text-ink-muted cursor-pointer"
                    >
                      حذف المسودة
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showShowsPanel ? (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 admin-glass-panel p-5 space-y-3">
            <h3 className="text-sm font-bold text-ink">
              {editingShow ? 'تعديل برنامج صوتي' : 'إنشاء برنامج صوتي جديد'}
            </h3>
            <input
              type="text"
              value={showTitle}
              onChange={(e) => setShowTitle(e.target.value)}
              placeholder="عنوان البرنامج *"
              className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
            />
            <input
              type="text"
              value={showHost}
              onChange={(e) => setShowHost(e.target.value)}
              placeholder="اسم المقدم *"
              className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
            />
            <select
              value={showCategoryId}
              onChange={(e) => setShowCategoryId(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
            >
              <option value="">التصنيف (اختياري)</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_ar}
                </option>
              ))}
            </select>
            <textarea
              rows={3}
              value={showDesc}
              onChange={(e) => setShowDesc(e.target.value)}
              placeholder="وصف البرنامج"
              className="w-full p-3 rounded-xl bg-surface hairline text-xs text-ink"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={savingShow}
                onClick={handleSaveShow}
                className="ios-tap flex-1 h-10 rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingShow ? 'جارٍ الحفظ...' : editingShow ? 'تحديث البرنامج' : 'إضافة البرنامج'}
              </button>
              {editingShow && (
                <button
                  type="button"
                  onClick={() => startEditShow(undefined)}
                  className="ios-tap h-10 px-3 rounded-xl admin-glass-subtle-btn text-xs cursor-pointer"
                >
                  إلغاء
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 admin-glass-panel divide-y admin-glass-divider overflow-hidden">
            {localShows.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                لا توجد برامج صوتية بعد. أنشئ أول برنامج من النموذج المجاور.
              </div>
            ) : (
              localShows.map((s) => (
                <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-bold text-ink truncate">{s.title}</p>
                    <p className="text-xs text-ink-muted">
                      تقديم: {s.host_name}
                      {s.category_id && (
                        <> · {categories.find((c) => c.id === s.category_id)?.name_ar || ''}</>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditShow(s)}
                      className="ios-tap px-3 py-1.5 rounded-lg admin-glass-subtle-btn text-xs font-medium cursor-pointer"
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deletePodcastShow(s.id, actorId);
                          toast('تم حذف البرنامج الصوتي.', 'success');
                          await onRefresh();
                        } catch (err) {
                          toast(formatSupabaseError(err, 'تعذّر حذف البرنامج.'), 'error');
                        }
                      }}
                      className="p-2 rounded-lg text-ink-muted hover:text-rose-600 cursor-pointer"
                      aria-label="حذف البرنامج"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Search & quick filter */}
          <div className="admin-glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث في الحلقات الصوتية..."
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

          {filteredEpisodes.length === 0 ? (
            <EmptyState
              icon={<Headphones className="w-7 h-7" />}
              title={
                mode === 'drafts'
                  ? 'لا توجد مسودات بودكاست حالياً'
                  : mode === 'published'
                  ? 'لا توجد حلقات منشورة حالياً'
                  : 'لا توجد حلقات صوتية بعد'
              }
              description="ابدأ بإضافة أول حلقة صوتية مع رفع ملف MP3 أو تضمين رابط YouTube رسمي."
            />
          ) : (
            <div className="admin-glass-panel divide-y admin-glass-divider overflow-hidden">
              {filteredEpisodes.map((ep) => {
                const sourceKind = classifyAudioUrl(ep.audio_url);
                const busy = busyId === ep.id;
                return (
                  <div
                    key={ep.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4"
                  >
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-surface-subtle shrink-0 hairline flex items-center justify-center">
                      {ep.cover_image_url ? (
                        <img
                          src={ep.cover_image_url}
                          alt={ep.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Headphones className="w-6 h-6 text-ink-muted" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            ep.is_published
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {ep.is_published ? 'منشورة' : 'مسودة'}
                        </span>
                        {sourceKind === 'youtube' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/12 text-rose-700 dark:text-rose-300 font-medium">
                            <Youtube className="w-3 h-3" />
                            YouTube
                          </span>
                        )}
                        {sourceKind === 'soundcloud' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/12 text-orange-700 dark:text-orange-300 font-medium">
                            <Radio className="w-3 h-3" />
                            SoundCloud
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-soft text-accent font-mono font-medium tabular-nums">
                          شعار {getPlayerLogoById(ep.player_logo_id).code}
                        </span>
                        <span className="text-ink-muted truncate">
                          {ep.show?.title || 'بودكاست'} · {formatArabicDate(ep.published_at)} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatDuration(ep.duration_seconds)}
                          </span>
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-ink truncate">{ep.title}</h3>
                      {ep.description && (
                        <p className="text-xs text-ink-muted line-clamp-1">{ep.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={`/podcast/${ep.slug}${!ep.is_published ? '?preview=1' : ''}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ios-tap h-9 px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1"
                        title={ep.is_published ? 'عرض الحلقة' : 'معاينة'}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{ep.is_published ? 'عرض' : 'معاينة'}</span>
                      </a>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTogglePublish(ep)}
                        className="ios-tap h-9 px-3 rounded-lg admin-glass-subtle-btn text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {ep.is_published ? 'إلغاء النشر' : 'نشر'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEpisode(ep);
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
                        onClick={() => handleDelete(ep)}
                        className="p-2 rounded-lg text-ink-muted hover:text-rose-600 cursor-pointer disabled:opacity-50"
                        aria-label="حذف الحلقة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
