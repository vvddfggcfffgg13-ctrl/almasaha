import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  ExternalLink,
  FileClock,
  Music,
  Plus,
  Radio,
  Search,
  Trash2,
  Youtube,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError } from '../../lib/supabase';
import {
  AUDIO_WORK_CATEGORIES,
  audioWorkAttribution,
  audioWorkTypeLabel,
  isSoundCloudAudioWork,
  type AudioWork,
  type AudioWorkType,
} from '../../lib/audioWorksConfig';
import {
  listEditorDrafts,
  removeEditorDraftByKey,
  type AudioWorkDraftFields,
  type SavedEditorDraft,
} from '../../lib/editorDrafts';
import { formatArabicDate, formatDuration } from '../../lib/utils';
import { getPlayerLogoById } from '../../lib/playerLogos';
import { deleteAudioWork, setAudioWorkPublished } from '../../services/adminService';
import { EmptyState } from '../ui/EmptyState';
import { AudioWorkEditor } from './AudioWorkEditor';

export type AudioWorksManagerMode = 'all' | 'create' | 'published' | 'drafts';

interface AudioWorksManagerProps {
  mode: AudioWorksManagerMode;
  works: AudioWork[];
  actorId: string;
  loadError?: string;
  onRefresh: () => Promise<void>;
  onModeChange: (mode: AudioWorksManagerMode) => void;
}

export function AudioWorksManager({
  mode,
  works,
  actorId,
  loadError,
  onRefresh,
  onModeChange,
}: AudioWorksManagerProps) {
  const { toast } = useToast();

  const [editingWork, setEditingWork] = useState<AudioWork | null>(null);
  const [creating, setCreating] = useState(mode === 'create');
  const [activeDraft, setActiveDraft] = useState<SavedEditorDraft<AudioWorkDraftFields> | null>(null);
  const [localDrafts, setLocalDrafts] = useState<SavedEditorDraft<AudioWorkDraftFields>[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | AudioWorkType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AudioWork | null>(null);
  const prevModeRef = useRef<AudioWorksManagerMode>(mode);

  const reloadLocalDrafts = () => {
    setLocalDrafts(
      listEditorDrafts('audio_work', actorId) as SavedEditorDraft<AudioWorkDraftFields>[]
    );
  };

  useEffect(() => {
    reloadLocalDrafts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorId, creating, editingWork?.id]);

  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;
    if (mode === 'create') {
      setActiveDraft(null);
      setEditingWork(null);
      setCreating(true);
    } else {
      setActiveDraft(null);
      setCreating(false);
      setEditingWork(null);
    }
  }, [mode]);

  const publishedCount = useMemo(() => works.filter((w) => w.is_published).length, [works]);
  const draftCount = useMemo(() => works.filter((w) => !w.is_published).length, [works]);

  const filteredWorks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return works.filter((w) => {
      if (mode === 'published' && !w.is_published) return false;
      if (mode === 'drafts' && w.is_published) return false;
      if (typeFilter !== 'all' && w.work_type !== typeFilter) return false;
      if (q) {
        const hay = `${w.title} ${w.poet_name} ${w.performer_name} ${w.description} ${audioWorkTypeLabel(w.work_type)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [works, mode, typeFilter, search]);

  const handleTogglePublish = async (work: AudioWork) => {
    setBusyId(work.id);
    try {
      await setAudioWorkPublished(work.id, !work.is_published, actorId);
      toast(
        !work.is_published ? 'تم نشر العمل الصوتي.' : 'تم تحويل العمل إلى مسودة.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تغيير حالة العمل.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await deleteAudioWork(confirmDelete.id, actorId);
      toast('تم حذف العمل الصوتي.', 'success');
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف العمل.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (creating || editingWork) {
    return (
      <AudioWorkEditor
        work={editingWork}
        initialDraft={activeDraft}
        actorId={actorId}
        onCancel={() => {
          setActiveDraft(null);
          setCreating(false);
          setEditingWork(null);
          reloadLocalDrafts();
          if (mode === 'create') onModeChange('all');
        }}
        onSaved={async (saved) => {
          // Stay inside editor after saving — never close editor or redirect!
          setEditingWork(saved);
          setCreating(false);
          setActiveDraft(null);
          reloadLocalDrafts();
          await onRefresh();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="ios-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">الأغاني والشعر الصوتي</h2>
          <p className="text-xs text-ink-muted">
            قسم مستقل عن البودكاست — {publishedCount} منشور · {draftCount} مسودة.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingWork(null);
            setCreating(true);
          }}
          className="ios-tap min-h-[40px] px-4 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إضافة عمل صوتي</span>
        </button>
      </div>

      {loadError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/20 p-3.5 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Local browser saved drafts (honestly distinguished from server DB rows) */}
      {localDrafts.length > 0 && (
        <section className="ios-card p-4 space-y-3 border border-amber-500/25 bg-amber-500/5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-100">
              <FileClock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>مسودات محفوظة محلياً في هذا المتصفح ({localDrafts.length})</span>
            </div>
            <span className="text-[11px] text-ink-muted">لا تُنشر تلقائياً</span>
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {localDrafts.map((draft) => {
              const target = draft.targetId ? works.find((w) => w.id === draft.targetId) ?? null : null;
              return (
                <div key={draft.key} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-ink truncate">
                      {draft.titlePreview}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {draft.targetId ? 'مسودة تعديل لعمل موجود' : 'مسودة عمل جديد'} · محفوظ محلياً كمسودة ·{' '}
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
                        setEditingWork(target);
                        setCreating(!target);
                      }}
                      className="ios-tap min-h-[32px] px-3 rounded-full bg-accent text-white text-[11px] font-semibold cursor-pointer"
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
                      className="ios-tap min-h-[32px] px-2.5 rounded-full bg-surface-subtle hover:text-rose-600 text-[11px] font-medium text-ink-muted cursor-pointer"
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

      {/* Status tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar">
          {([
            { id: 'all', label: `الكل (${works.length})` },
            { id: 'published', label: `المنشورة (${publishedCount})` },
            { id: 'drafts', label: `المسودات (${draftCount})` },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onModeChange(item.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                mode === item.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالعنوان أو اسم الشاعر أو المؤدي..."
            className="w-full min-h-[38px] pr-9 pl-3 rounded-full bg-surface hairline text-xs text-ink outline-none focus:border-accent"
          />
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setTypeFilter('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
            typeFilter === 'all'
              ? 'bg-accent text-white'
              : 'bg-surface-subtle text-ink-secondary hover:text-ink'
          }`}
        >
          جميع التصنيفات
        </button>
        {AUDIO_WORK_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setTypeFilter(cat.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              typeFilter === cat.id
                ? 'bg-accent text-white'
                : 'bg-surface-subtle text-ink-secondary hover:text-ink'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* List */}
      {filteredWorks.length === 0 ? (
        <EmptyState
          icon={<Music className="w-7 h-7" />}
          title="لا توجد أعمال صوتية مطابقة"
          description="أضف عملاً صوتياً جديداً (أغنية، قصيدة صوتية، شعر شعبي أو فصيح مسموع) برفع ملف MP3 أو تضمين YouTube رسمي."
          actionLabel="إضافة عمل صوتي"
          onAction={() => {
            setEditingWork(null);
            setCreating(true);
          }}
        />
      ) : (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {filteredWorks.map((w) => {
            const attr = audioWorkAttribution(w);
            const busy = busyId === w.id;
            return (
              <div
                key={w.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-surface-subtle/40 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0 flex items-center justify-center">
                    {w.cover_image_url ? (
                      <img
                        src={w.cover_image_url}
                        alt={w.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music className="w-5 h-5 text-ink-muted" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-ink truncate max-w-full">
                        {w.title}
                      </h3>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          w.is_published
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {w.is_published ? 'منشور' : 'مسودة'}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-subtle text-ink-secondary">
                        {audioWorkTypeLabel(w.work_type)}
                      </span>
                      {w.source_kind === 'youtube' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
                          <Youtube className="w-3 h-3" />
                          <span>YouTube</span>
                        </span>
                      )}
                      {isSoundCloudAudioWork(w) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-orange-500/12 text-orange-700 dark:text-orange-300">
                          <Radio className="w-3 h-3" />
                          <span>SoundCloud</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-accent-soft text-accent tabular-nums">
                        شعار {getPlayerLogoById(w.player_logo_id).code}
                      </span>
                    </div>
                    {attr && <p className="text-xs text-ink-secondary truncate">{attr}</p>}
                    <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>{formatArabicDate(w.published_at)}</span>
                      {w.duration_seconds > 0 && (
                        <span className="font-mono tabular-nums">
                          {formatDuration(w.duration_seconds)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`/audio/${w.slug}${!w.is_published ? '?preview=1' : ''}`}
                    target="_blank"
                    rel="noreferrer"
                    className="ios-tap min-h-[34px] px-3 rounded-full bg-surface-subtle hover:bg-surface hairline text-xs font-medium text-ink inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{w.is_published ? 'عرض' : 'معاينة'}</span>
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleTogglePublish(w)}
                    className="ios-tap min-h-[34px] px-3 rounded-full bg-surface-subtle hover:bg-surface hairline text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
                  >
                    {w.is_published ? 'تحويل لمسودة' : 'نشر'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingWork(w)}
                    className="ios-tap min-h-[34px] px-3 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(w)}
                    aria-label="حذف"
                    className="p-2 rounded-full text-ink-muted hover:text-rose-600 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-app Delete Confirmation Dialog */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
        >
          <div className="ios-card w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-bold text-ink">
              حذف «{confirmDelete.title}»؟
            </h3>
            <p className="text-xs text-ink-secondary leading-relaxed">
              سيتم حذف هذا العمل الصوتي نهائياً من قسم الأغاني والشعر الصوتي ولا يمكن التراجع عن هذه العملية.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="ios-tap min-h-[38px] px-4 rounded-full bg-surface-subtle text-xs font-semibold text-ink cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={handleConfirmDelete}
                className="ios-tap min-h-[38px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                حذف نهائياً
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
