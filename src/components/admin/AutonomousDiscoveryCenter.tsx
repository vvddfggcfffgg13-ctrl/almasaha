import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Feather,
  History,
  Pause,
  Play,
  Power,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Square,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  AUTONOMOUS_ENGINE_DEFS,
  canBulkPublishStage,
  REVIEW_STAGE_MAP,
  REVIEW_STAGES,
  SCHEDULE_PRESETS,
  type AutonomousDashboardStats,
  type AutonomousEngineId,
  type DiscoveryRunRecord,
  type EngineConfigRecord,
  type ReviewQueueDomain,
  type ReviewQueueItem,
  type SchedulePreset,
} from '../../lib/autonomousDiscoveryConfig';
import {
  controlAutonomousRun,
  executeReviewAction,
  fetchAutonomousOverview,
  fetchReviewQueue,
  runAutonomousEngineNow,
  toggleAutonomousMaster,
  updateAutonomousEngine,
} from '../../services/encyclopediaService';

type CenterTab = 'engines' | 'review' | 'runs';

const EMPTY_STATS: AutonomousDashboardStats = {
  discovered: 0,
  enriching: 0,
  readyForReview: 0,
  needsCompletion: 0,
  needsVerification: 0,
  approved: 0,
  published: 0,
  rejected: 0,
  duplicatesExcluded: 0,
  runsRunning: 0,
  runsPaused: 0,
  runsFailed: 0,
};

function formatDateAr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-IQ', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function runStatusLabel(status: string): { label: string; cls: string } {
  switch (status) {
    case 'running':
      return { label: 'جارية', cls: 'bg-sky-100 text-sky-900 border-sky-200' };
    case 'paused':
      return { label: 'متوقفة مؤقتاً', cls: 'bg-amber-100 text-amber-900 border-amber-200' };
    case 'completed':
      return { label: 'مكتملة', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200' };
    case 'failed':
      return { label: 'فاشلة', cls: 'bg-rose-100 text-rose-900 border-rose-200' };
    case 'cancelled':
      return { label: 'ملغاة', cls: 'bg-stone-100 text-stone-700 border-stone-200' };
    default:
      return { label: 'قيد الانتظار', cls: 'bg-stone-100 text-stone-700 border-stone-200' };
  }
}

export const AutonomousDiscoveryCenter: React.FC = () => {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<CenterTab>('engines');
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState<string | null>(null);
  const [cronConfigured, setCronConfigured] = useState(false);
  const [configs, setConfigs] = useState<EngineConfigRecord[]>([]);
  const [runs, setRuns] = useState<DiscoveryRunRecord[]>([]);
  const [stats, setStats] = useState<AutonomousDashboardStats>(EMPTY_STATS);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Review queue state (strictly separated domains)
  const [reviewDomain, setReviewDomain] = useState<ReviewQueueDomain>('poets');
  const [reviewStage, setReviewStage] = useState<string>('all');
  const [reviewQuery, setReviewQuery] = useState('');
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const [queueItems, setQueueItems] = useState<ReviewQueueItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingItem, setEditingItem] = useState<ReviewQueueItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    const res = await fetchAutonomousOverview();
    if (res.ok || res.configs.length > 0) {
      setConfigs(res.configs || []);
      setRuns(res.runs || []);
      setStats(res.stats || EMPTY_STATS);
      setSchemaReady(Boolean(res.schemaReady));
      setMigrationMessage(res.migrationMessage || null);
      setCronConfigured(Boolean(res.cronConfigured));
    } else if (res.error) {
      toast(res.error, 'error');
    }
    setLoading(false);
  }, [toast]);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    const res = await fetchReviewQueue({
      domain: reviewDomain,
      stage: reviewStage,
      q: reviewQuery,
      duplicatesOnly,
    });
    if (res.ok) {
      setQueueItems(res.items);
      setSelectedIds(new Set());
    } else if (res.error) {
      toast(res.error, 'error');
    }
    setQueueLoading(false);
  }, [reviewDomain, reviewStage, reviewQuery, duplicatesOnly, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'review') {
      loadQueue();
    }
  }, [activeTab, loadQueue]);

  const masterConfig = useMemo(
    () => configs.find((c) => c.engine_id === 'master'),
    [configs]
  );

  const engineConfigMap = useMemo(() => {
    const map = new Map<string, EngineConfigRecord>();
    configs.forEach((c) => map.set(c.engine_id, c));
    return map;
  }, [configs]);

  const selectedApprovedCount = useMemo(
    () => queueItems.filter((it) => selectedIds.has(it.id) && canBulkPublishStage(it.reviewStage)).length,
    [queueItems, selectedIds]
  );

  const handleMasterToggle = async () => {
    const next = !masterConfig?.enabled;
    setBusyKey('master');
    const res = await toggleAutonomousMaster(next);
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تعذّر تحديث المفتاح الرئيسي.', 'error');
      return;
    }
    toast(next ? 'تم تشغيل نظام الاكتشاف التلقائي (دون نشر تلقائي).' : 'تم إيقاف جميع محركات الاكتشاف.', 'success');
    loadOverview();
  };

  const handleEngineUpdate = async (
    engineId: AutonomousEngineId,
    patch: {
      enabled?: boolean;
      schedule_preset?: SchedulePreset;
      interval_hours?: number;
      target_results?: number;
      batch_size?: number;
      enabled_sources?: string[];
      refresh_completed?: boolean;
    }
  ) => {
    setBusyKey(engineId);
    const res = await updateAutonomousEngine(engineId, patch);
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تعذّر حفظ إعدادات المحرك.', 'error');
      return;
    }
    toast('تم تحديث إعدادات المحرك بنجاح.', 'success');
    loadOverview();
  };

  const handleRunEngineNow = async (engineId: AutonomousEngineId) => {
    setBusyKey(`run:${engineId}`);
    const res = await runAutonomousEngineNow(engineId);
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تعذّر تشغيل المحرك.', 'error');
      return;
    }
    const note = typeof res.result?.summaryNote === 'string' ? res.result.summaryNote : 'اكتملت دورة البحث ووضعت النتائج في قائمة المراجعة.';
    toast(note, 'success');
    loadOverview();
    if (activeTab === 'review') loadQueue();
  };

  const handleRunControl = async (runId: string, action: 'pause' | 'resume' | 'cancel') => {
    setBusyKey(`ctrl:${runId}`);
    const res = await controlAutonomousRun(runId, action);
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تعذّر التحكم بالمهمة.', 'error');
      return;
    }
    toast(
      action === 'pause' ? 'تم إيقاف المهمة مؤقتاً.' : action === 'resume' ? 'تم استئناف المهمة.' : 'تم إلغاء المهمة.',
      'success'
    );
    loadOverview();
  };

  const handleSingleReviewAction = async (
    item: ReviewQueueItem,
    action: 'approve' | 'reject' | 'draft' | 'publish'
  ) => {
    setBusyKey(`item:${item.id}`);
    const res = await executeReviewAction({
      domain: item.domain,
      action,
      id: item.id,
      rejectionReason: action === 'reject' ? rejectReason : undefined,
    });
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تعذّر تنفيذ الإجراء.', 'error');
      return;
    }
    const msgMap = {
      approve: 'تمت الموافقة على العنصر وأصبح جاهزاً للنشر.',
      reject: 'تم رفض العنصر واستبعاده من النشر.',
      draft: 'حُفظ العنصر كمسودة للمراجعة لاحقاً.',
      publish: 'تم نشر العنصر بعد موافقة المدير.',
    };
    toast(msgMap[action], 'success');
    setEditingItem(null);
    setRejectReason('');
    loadQueue();
    loadOverview();
  };

  const handleSaveItemEdits = async () => {
    if (!editingItem) return;
    setBusyKey(`save:${editingItem.id}`);
    const updates: Record<string, unknown> =
      editingItem.domain === 'poets'
        ? { full_name: editTitle, short_bio: editSummary }
        : editingItem.domain === 'figures'
          ? { full_name: editTitle, short_bio: editSummary, ...(editCategory ? { primary_category: editCategory } : {}) }
          : editingItem.domain === 'poems'
            ? { title: editTitle, excerpt: editSummary }
            : { title: editTitle, short_description: editSummary };

    const res = await executeReviewAction({
      domain: editingItem.domain,
      action: 'update_item',
      id: editingItem.id,
      updates,
    });
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تعذّر حفظ التعديلات.', 'error');
      return;
    }
    toast('تم حفظ التعديلات بنجاح.', 'success');
    setEditingItem(null);
    loadQueue();
  };

  const handleBulkPublishApproved = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBusyKey('bulk_publish');
    const res = await executeReviewAction({
      domain: reviewDomain,
      action: 'bulk_publish',
      ids,
    });
    setBusyKey(null);
    if (!res.ok) {
      toast(res.error || 'تم منع النشر الجماعي لعناصر غير معتمدة.', 'error');
      return;
    }
    const blockedNote =
      res.blockedUnapprovedCount && res.blockedUnapprovedCount > 0
        ? ` (تم استبعاد ${res.blockedUnapprovedCount} عنصر غير موافق عليه بعد)`
        : '';
    toast(`نُشر ${res.publishedCount || 0} عنصر معتمد بنجاح${blockedNote}.`, 'success');
    loadQueue();
    loadOverview();
  };

  const openEditor = (item: ReviewQueueItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditSummary(item.summary);
    setEditCategory(item.primaryCategory || '');
    setRejectReason(item.rejectionReason || '');
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === queueItems.length && queueItems.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(queueItems.map((i) => i.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header & Master Switch */}
      <div className="border border-line bg-surface p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-accent">
              <ShieldCheck className="h-4 w-4" />
              <span>لا يوجد نشر تلقائي — القرار النهائي بيد المدير دائماً</span>
            </div>
            <h2 className="mt-1 font-serif text-2xl font-bold text-ink">
              مركز الاكتشاف والبحث التلقائي
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              يدير هذا المركز عمل المحركات الستة المستقلة في الخلفية عبر Cloudflare Cron، ويضع كل ما يُعثر عليه في قائمة انتظار المراجعة دون نشر أي عنصر تلقائياً.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleMasterToggle}
              disabled={busyKey === 'master' || !schemaReady}
              className={`inline-flex items-center gap-2 border px-4 py-2.5 text-sm font-bold transition ${
                masterConfig?.enabled
                  ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                  : 'border-line bg-surface-subtle text-ink hover:border-ink'
              } disabled:opacity-50`}
            >
              <Power className="h-4 w-4" />
              <span>
                {masterConfig?.enabled ? 'المفتاح الرئيسي: مفعّل' : 'المفتاح الرئيسي: متوقف'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                loadOverview();
                if (activeTab === 'review') loadQueue();
              }}
              className="inline-flex items-center gap-1.5 border border-line bg-surface px-3 py-2.5 text-sm text-ink hover:border-ink"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {!schemaReady && (
          <div className="mt-4 flex items-start gap-2.5 border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">يتطلب تفعيل قاعدة البيانات تطبيق الترحيل 017</p>
              <p className="mt-0.5">
                {migrationMessage ||
                  'شغّل ملف 017_autonomous_discovery_and_review_workflow.sql على Supabase واضبط متغيرات الخادم لتفعيل الجدولة وحفظ سجل المهام والمراجعة.'}
              </p>
            </div>
          </div>
        )}

        {schemaReady && !cronConfigured && (
          <div className="mt-3 flex items-center gap-2 border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              لتفعيل التشغيل المستمر عند إغلاق المتصفح، انشر عامل Cloudflare المخصص <strong>almasaha-encyclopedia-cron</strong> واضبط السر <strong>ENCYCLOPEDIA_CRON_SECRET</strong>.
            </span>
          </div>
        )}
      </div>

      {/* Real Stats Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'جديد مكتشف', value: stats.discovered, tone: 'text-sky-800' },
          { label: 'قيد التجهيز', value: stats.enriching, tone: 'text-indigo-800' },
          { label: 'جاهز للمراجعة', value: stats.readyForReview, tone: 'text-emerald-800' },
          { label: 'يحتاج تحقق', value: stats.needsVerification, tone: 'text-orange-800' },
          { label: 'موافق عليه', value: stats.approved, tone: 'text-teal-800' },
          { label: 'منشور', value: stats.published, tone: 'text-green-800' },
          { label: 'يحتاج استكمال', value: stats.needsCompletion, tone: 'text-amber-800' },
          { label: 'مرفوض', value: stats.rejected, tone: 'text-rose-800' },
          { label: 'مكرر مستبعد', value: stats.duplicatesExcluded, tone: 'text-ink-muted' },
          { label: 'مهام جارية', value: stats.runsRunning, tone: 'text-sky-800' },
          { label: 'مهام متوقفة', value: stats.runsPaused, tone: 'text-amber-800' },
          { label: 'مهام فاشلة', value: stats.runsFailed, tone: 'text-rose-800' },
        ].map((card) => (
          <div key={card.label} className="border border-line bg-surface px-3.5 py-3">
            <div className="text-[11px] font-medium text-ink-muted">{card.label}</div>
            <div className={`mt-1 text-xl font-bold tabular-nums ${card.tone}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {[
          { id: 'engines' as const, label: 'المحركات والجدولة (6)', icon: Power },
          { id: 'review' as const, label: 'مركز المراجعة والموافقة اليدوية', icon: ShieldCheck },
          { id: 'runs' as const, label: 'سجل المهام والأخطاء', icon: History },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-2 border px-4 py-2 text-sm font-semibold transition ${
              activeTab === tab.id
                ? 'border-ink bg-ink text-white'
                : 'border-line bg-surface text-ink hover:border-ink'
            }`}
          >
            <tab.icon className="h-4 w-4" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: ENGINES & SCHEDULING */}
      {activeTab === 'engines' && (
        <div className="grid gap-4 lg:grid-cols-2">
          {AUTONOMOUS_ENGINE_DEFS.map((def) => {
            const cfg = engineConfigMap.get(def.id);
            const isBusy = busyKey === def.id || busyKey === `run:${def.id}`;
            const enabled = Boolean(cfg?.enabled);
            const preset: SchedulePreset = cfg?.schedule_preset || def.defaultPreset;
            const intervalHours = cfg?.interval_hours || def.defaultIntervalHours;
            const targetResults = cfg?.target_results || def.defaultTargetResults;
            const batchSize = cfg?.batch_size || def.defaultBatchSize;
            const enabledSources = cfg?.enabled_sources || [];

            return (
              <div key={def.id} className="flex flex-col justify-between border border-line bg-surface p-5">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-ink">{def.label}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{def.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || !schemaReady}
                      onClick={() => handleEngineUpdate(def.id, { enabled: !enabled })}
                      className={`shrink-0 border px-3 py-1.5 text-xs font-bold transition ${
                        enabled
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-line bg-surface-subtle text-ink-muted hover:text-ink'
                      } disabled:opacity-50`}
                    >
                      {enabled ? 'مفعّل' : 'متوقف'}
                    </button>
                  </div>

                  {/* Schedule & Limits */}
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <label className="space-y-1">
                      <span className="block text-ink-muted">التكرار</span>
                      <select
                        value={preset}
                        disabled={isBusy || !schemaReady}
                        onChange={(e) => {
                          const nextPreset = e.target.value as SchedulePreset;
                          const defH = SCHEDULE_PRESETS.find((p) => p.id === nextPreset)?.defaultHours || 24;
                          handleEngineUpdate(def.id, { schedule_preset: nextPreset, interval_hours: defH });
                        }}
                        className="w-full border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                      >
                        {SCHEDULE_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="block text-ink-muted">الفاصل (ساعة)</span>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        defaultValue={intervalHours}
                        disabled={isBusy || !schemaReady}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v !== intervalHours) {
                            handleEngineUpdate(def.id, { schedule_preset: 'custom', interval_hours: v });
                          }
                        }}
                        className="w-full border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="block text-ink-muted">المستهدف/دورة</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        defaultValue={targetResults}
                        disabled={isBusy || !schemaReady}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v !== targetResults) {
                            handleEngineUpdate(def.id, { target_results: v });
                          }
                        }}
                        className="w-full border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="block text-ink-muted">حجم الدفعة</span>
                      <input
                        type="number"
                        min={1}
                        max={25}
                        defaultValue={batchSize}
                        disabled={isBusy || !schemaReady}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v !== batchSize) {
                            handleEngineUpdate(def.id, { batch_size: v });
                          }
                        }}
                        className="w-full border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                      />
                    </label>
                  </div>

                  {/* Source toggles (internal admin only) */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-ink-muted">مصادر البحث الداخلية المفعّلة:</div>
                    <div className="flex flex-wrap gap-2">
                      {def.availableSources.map((src) => {
                        const checked = enabledSources.includes(src.id);
                        return (
                          <label
                            key={src.id}
                            className={`inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-[11px] ${
                              checked ? 'border-ink bg-ink/5 text-ink' : 'border-line text-ink-muted'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isBusy || !schemaReady}
                              onChange={() => {
                                const next = checked
                                  ? enabledSources.filter((x) => x !== src.id)
                                  : [...enabledSources, src.id];
                                handleEngineUpdate(def.id, { enabled_sources: next });
                              }}
                              className="h-3 w-3"
                            />
                            <span>{src.label}</span>
                            {src.needsKey && <span className="text-[10px] text-amber-700">(مفتاح)</span>}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={Boolean(cfg?.refresh_completed)}
                      disabled={isBusy || !schemaReady}
                      onChange={(e) => handleEngineUpdate(def.id, { refresh_completed: e.target.checked })}
                    />
                    <span>إعادة تحديث العناصر المكتملة سابقاً (افتراضياً معطّل لمنع التكرار)</span>
                  </label>
                </div>

                {/* Timestamps, Error & Action Footer */}
                <div className="mt-4 space-y-2 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>آخر بحث: <strong className="text-ink">{formatDateAr(cfg?.last_run_at)}</strong></span>
                    <span>القادم: <strong className="text-ink">{formatDateAr(cfg?.next_run_at)}</strong></span>
                    <span>مكتشف: <strong className="text-ink">{cfg?.total_discovered || 0}</strong></span>
                  </div>
                  {cfg?.last_error && (
                    <div className="border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                      آخر خطأ: {cfg.last_error}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-ink-muted">
                      الحالة: <strong>{runStatusLabel(cfg?.last_status || 'idle').label}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={isBusy || !schemaReady}
                      onClick={() => handleRunEngineNow(def.id)}
                      className="inline-flex items-center gap-1.5 border border-ink bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
                    >
                      {busyKey === `run:${def.id}` ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      <span>تشغيل البحث الآن</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: UNIFIED SEPARATED REVIEW QUEUE */}
      {activeTab === 'review' && (
        <div className="space-y-4">
          {/* Separated Domain Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-line bg-surface p-4">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'poets' as const, label: 'الشعراء', icon: Feather },
                { id: 'figures' as const, label: 'الشخصيات', icon: UserRound },
                { id: 'poems' as const, label: 'القصائد', icon: ScrollText },
                { id: 'works' as const, label: 'الدواوين والأعمال', icon: BookOpen },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setReviewDomain(d.id)}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold ${
                    reviewDomain === d.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-surface-subtle text-ink hover:border-ink'
                  }`}
                >
                  <d.icon className="h-3.5 w-3.5" />
                  <span>{d.label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute right-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
                <input
                  value={reviewQuery}
                  onChange={(e) => setReviewQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadQueue()}
                  placeholder="بحث بالاسم أو العنوان..."
                  className="border border-line bg-surface py-1.5 pl-3 pr-8 text-xs text-ink"
                />
              </div>
              <select
                value={reviewStage}
                onChange={(e) => setReviewStage(e.target.value)}
                className="border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="all">جميع الحالات (8)</option>
                {REVIEW_STAGES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
              <label className="inline-flex cursor-pointer items-center gap-1.5 border border-line px-2.5 py-1.5 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={duplicatesOnly}
                  onChange={(e) => setDuplicatesOnly(e.target.checked)}
                />
                <span>تشابه محتمل فقط</span>
              </label>
              <button
                type="button"
                onClick={loadQueue}
                className="border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                تطبيق
              </button>
            </div>
          </div>

          {/* Bulk Approval Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-line bg-surface-subtle px-4 py-3 text-xs">
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={queueItems.length > 0 && selectedIds.size === queueItems.length}
                  onChange={toggleSelectAll}
                />
                <span>تحديد الكل ({queueItems.length})</span>
              </label>
              <span className="text-ink-muted">
                محدد: <strong>{selectedIds.size}</strong> · موافق عليه للنشر: <strong className="text-teal-800">{selectedApprovedCount}</strong>
              </span>
            </div>
            <button
              type="button"
              disabled={selectedApprovedCount === 0 || busyKey === 'bulk_publish'}
              onClick={handleBulkPublishApproved}
              className="inline-flex items-center gap-1.5 border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>نشر العناصر المعتمدة فقط ({selectedApprovedCount})</span>
            </button>
          </div>

          {/* Queue Table */}
          {queueLoading ? (
            <div className="border border-line bg-surface p-8 text-center text-sm text-ink-muted">
              جارٍ تحميل قائمة المراجعة...
            </div>
          ) : queueItems.length === 0 ? (
            <div className="border border-line bg-surface p-8 text-center text-sm text-ink-muted">
              لا توجد عناصر مطابقة حالياً في هذه القائمة.
            </div>
          ) : (
            <div className="divide-y divide-line border border-line bg-surface">
              {queueItems.map((item) => {
                const stMeta = REVIEW_STAGE_MAP[item.reviewStage];
                return (
                  <div key={item.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleSelectOne(item.id)}
                        className="mt-1 h-4 w-4 shrink-0"
                      />
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="h-12 w-12 shrink-0 border border-line object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-line bg-surface-subtle text-ink-muted">
                          <Eye className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-ink">{item.title}</span>
                          <span className={`border px-2 py-0.5 text-[11px] font-semibold ${stMeta.badgeClass}`}>
                            {stMeta.label}
                          </span>
                          {item.isDuplicateFlagged && (
                            <span className="border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-900">
                              تشابه محتمل
                            </span>
                          )}
                          <span className="text-[11px] text-ink-muted">
                            اكتمال: {item.completenessScore}%
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted">{item.subtitle}</p>
                        {item.summary && (
                          <p className="line-clamp-1 text-xs text-ink-muted/90">{item.summary}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditor(item)}
                        className="inline-flex items-center gap-1 border border-line px-2.5 py-1.5 text-xs text-ink hover:border-ink"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>مراجعة وتعديل</span>
                      </button>
                      {item.reviewStage !== 'approved' && item.reviewStage !== 'published_by_admin' && (
                        <button
                          type="button"
                          disabled={busyKey === `item:${item.id}`}
                          onClick={() => handleSingleReviewAction(item, 'approve')}
                          className="inline-flex items-center gap-1 border border-teal-700 bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>موافقة</span>
                        </button>
                      )}
                      {item.reviewStage !== 'published_by_admin' && (
                        <button
                          type="button"
                          disabled={busyKey === `item:${item.id}`}
                          onClick={() => handleSingleReviewAction(item, 'publish')}
                          className="inline-flex items-center gap-1 border border-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>نشر</span>
                        </button>
                      )}
                      {item.reviewStage !== 'rejected' && (
                        <button
                          type="button"
                          disabled={busyKey === `item:${item.id}`}
                          onClick={() => handleSingleReviewAction(item, 'reject')}
                          className="inline-flex items-center gap-1 border border-rose-200 px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>رفض</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RUNS LOG & ERRORS */}
      {activeTab === 'runs' && (
        <div className="border border-line bg-surface">
          {runs.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              لا توجد مهام تشغيل مسجلة بعد.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {runs.map((run) => {
                const st = runStatusLabel(run.status);
                const def = AUTONOMOUS_ENGINE_DEFS.find((d) => d.id === run.engine_id);
                return (
                  <div key={run.id} className="space-y-2 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">{def?.label || run.engine_id}</span>
                        <span className={`border px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>
                          {st.label}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          ({run.trigger_type === 'cron' ? 'جدولة تلقائية' : run.trigger_type === 'resume' ? 'استئناف' : 'يدوي'})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {run.status === 'running' && (
                          <button
                            type="button"
                            onClick={() => handleRunControl(run.id, 'pause')}
                            className="inline-flex items-center gap-1 border border-amber-300 px-2.5 py-1 text-[11px] text-amber-900"
                          >
                            <Pause className="h-3 w-3" /> إيقاف مؤقت
                          </button>
                        )}
                        {run.status === 'paused' && (
                          <button
                            type="button"
                            onClick={() => handleRunControl(run.id, 'resume')}
                            className="inline-flex items-center gap-1 border border-emerald-700 px-2.5 py-1 text-[11px] text-emerald-800"
                          >
                            <Play className="h-3 w-3" /> متابعة
                          </button>
                        )}
                        {(run.status === 'running' || run.status === 'paused') && (
                          <button
                            type="button"
                            onClick={() => handleRunControl(run.id, 'cancel')}
                            className="inline-flex items-center gap-1 border border-rose-300 px-2.5 py-1 text-[11px] text-rose-800"
                          >
                            <Square className="h-3 w-3" /> إلغاء
                          </button>
                        )}
                        <span className="text-[11px] text-ink-muted">{formatDateAr(run.started_at)}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
                      <span>مكتشف: <strong className="text-ink">{run.discovered_count}</strong></span>
                      <span>جاهز للمراجعة: <strong className="text-emerald-800">{run.ready_for_review_count}</strong></span>
                      <span>يحتاج تحقق: <strong className="text-orange-800">{run.needs_verification_count}</strong></span>
                      <span>مكرر مستبعد: <strong className="text-ink">{run.duplicates_skipped_count}</strong></span>
                      <span>صور: <strong className="text-ink">{run.images_attached_count}</strong></span>
                      <span>أخطاء: <strong className="text-rose-800">{run.failed_count}</strong></span>
                    </div>
                    {run.summary_note && <p className="text-xs text-ink-muted">{run.summary_note}</p>}
                    {(run.error_message || (run.error_log && run.error_log.length > 0)) && (
                      <div className="border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-900">
                        {run.error_message && <p className="font-semibold">{run.error_message}</p>}
                        {run.error_log?.slice(0, 4).map((e, idx) => (
                          <p key={idx}>• {e.item ? `${e.item}: ` : ''}{e.error}</p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DETAIL REVIEW & EDIT MODAL */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-line bg-surface p-6">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="font-serif text-lg font-bold text-ink">مراجعة الملف وتعديله</h3>
              <button type="button" onClick={() => setEditingItem(null)} className="text-ink-muted hover:text-ink">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-muted">الاسم / العنوان</span>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full border border-line bg-surface px-3 py-2 text-sm text-ink"
                />
              </label>

              {editingItem.domain === 'figures' && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-ink-muted">التصنيف الرئيسي</span>
                  <input
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full border border-line bg-surface px-3 py-2 text-sm text-ink"
                    placeholder="politics / science / philosophy / literature / ..."
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-muted">النبذة / الوصف</span>
                <textarea
                  rows={4}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full border border-line bg-surface px-3 py-2 text-sm text-ink"
                />
              </label>

              {/* Internal provenance (admin-only; never shown to public) */}
              <div className="border border-line bg-surface-subtle p-3 text-xs text-ink-muted space-y-1">
                <div className="font-semibold text-ink">بيانات التحقق والحقوق الداخلية (لا تظهر للزوار)</div>
                <div>المصدر الداخلي: {editingItem.sourceName || 'غير مسجل'}</div>
                <div>حالة الحقوق: {editingItem.rightsStatus || 'needs_review'}</div>
                {editingItem.ownerName && <div>منسوب إلى: {editingItem.ownerName}</div>}
                {editingItem.sourceUrl && (
                  <div className="truncate">الرابط الداخلي: {editingItem.sourceUrl}</div>
                )}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-muted">سبب الرفض (اختياري عند الرفض)</span>
                <input
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full border border-line bg-surface px-3 py-2 text-xs text-ink"
                  placeholder="مثال: مكرر أو نسبة القصيدة غير مؤكدة"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={handleSaveItemEdits}
                disabled={busyKey === `save:${editingItem.id}`}
                className="border border-line px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                حفظ التعديلات
              </button>
              <button
                type="button"
                onClick={() => handleSingleReviewAction(editingItem, 'draft')}
                className="border border-amber-400 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50"
              >
                حفظ كمسودة
              </button>
              <button
                type="button"
                onClick={() => handleSingleReviewAction(editingItem, 'reject')}
                className="border border-rose-300 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50"
              >
                رفض
              </button>
              <button
                type="button"
                onClick={() => handleSingleReviewAction(editingItem, 'approve')}
                className="border border-teal-700 bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                موافقة على النشر
              </button>
              <button
                type="button"
                onClick={() => handleSingleReviewAction(editingItem, 'publish')}
                className="border border-emerald-700 bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                نشر الآن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
