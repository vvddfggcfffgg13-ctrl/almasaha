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
import {
  AdminAvatar,
  AdminButton,
  AdminModal,
  AdminNotice,
  AdminPageHeader,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
  type AdminStatusTone,
} from './ui/AdminUI';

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

function runStatusLabel(status: string): { label: string; tone: AdminStatusTone } {
  switch (status) {
    case 'running':
      return { label: 'جارية', tone: 'info' };
    case 'paused':
      return { label: 'متوقفة مؤقتاً', tone: 'warning' };
    case 'completed':
      return { label: 'مكتملة', tone: 'success' };
    case 'failed':
      return { label: 'فاشلة', tone: 'danger' };
    case 'cancelled':
      return { label: 'ملغاة', tone: 'neutral' };
    default:
      return { label: 'قيد الانتظار', tone: 'neutral' };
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
    <div className="space-y-5" dir="rtl">
      {/* Header & Master Switch */}
      <AdminPageHeader
        kicker="لا يوجد نشر تلقائي — القرار النهائي بيد المدير دائماً"
        title="مركز الاكتشاف والبحث التلقائي"
        description="يدير هذا المركز عمل المحركات الستة المستقلة في الخلفية عبر Cloudflare Cron، ويضع كل ما يُعثر عليه في قائمة انتظار المراجعة دون نشر أي عنصر تلقائياً."
        icon={<ShieldCheck className="h-5 w-5" />}
        actions={
          <>
            <AdminButton
              variant={masterConfig?.enabled ? 'success' : 'secondary'}
              size="md"
              loading={busyKey === 'master'}
              disabled={!schemaReady}
              icon={<Power className="h-4 w-4" />}
              onClick={handleMasterToggle}
            >
              {masterConfig?.enabled ? 'المفتاح الرئيسي: مفعّل' : 'المفتاح الرئيسي: متوقف'}
            </AdminButton>
            <AdminButton
              variant="secondary"
              size="md"
              loading={loading}
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                loadOverview();
                if (activeTab === 'review') loadQueue();
              }}
            >
              تحديث
            </AdminButton>
          </>
        }
      />

      {!schemaReady && (
        <AdminNotice
          tone="warning"
          title="يتطلب تفعيل قاعدة البيانات تطبيق الترحيل 017"
          description={
            migrationMessage ||
            'شغّل ملف 017_autonomous_discovery_and_review_workflow.sql على Supabase واضبط متغيرات الخادم لتفعيل الجدولة وحفظ سجل المهام والمراجعة.'
          }
        />
      )}

      {schemaReady && !cronConfigured && (
        <AdminNotice
          tone="info"
          description={
            <span>
              لتفعيل التشغيل المستمر عند إغلاق المتصفح، انشر عامل Cloudflare المخصص <strong>almasaha-encyclopedia-cron</strong> واضبط السر <strong>ENCYCLOPEDIA_CRON_SECRET</strong>.
            </span>
          }
        />
      )}

      {/* Real Stats Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <AdminStatCard label="جديد مكتشف" value={stats.discovered} tone="accent" />
        <AdminStatCard label="قيد التجهيز" value={stats.enriching} />
        <AdminStatCard label="جاهز للمراجعة" value={stats.readyForReview} tone="success" />
        <AdminStatCard label="يحتاج تحقق" value={stats.needsVerification} tone="warning" />
        <AdminStatCard label="موافق عليه" value={stats.approved} tone="success" />
        <AdminStatCard label="منشور" value={stats.published} tone="success" />
        <AdminStatCard label="يحتاج استكمال" value={stats.needsCompletion} tone="warning" />
        <AdminStatCard label="مرفوض" value={stats.rejected} tone="danger" />
        <AdminStatCard label="مكرر مستبعد" value={stats.duplicatesExcluded} />
        <AdminStatCard label="مهام جارية" value={stats.runsRunning} tone="accent" />
        <AdminStatCard label="مهام متوقفة" value={stats.runsPaused} tone="warning" />
        <AdminStatCard label="مهام فاشلة" value={stats.runsFailed} tone="danger" />
      </div>

      {/* Navigation Sub-Tabs */}
      <AdminSegmentedControl
        ariaLabel="أقسام مركز الاكتشاف"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { id: 'engines', label: 'المحركات والجدولة', count: 6, icon: <Power className="h-3.5 w-3.5" /> },
          { id: 'review', label: 'مركز المراجعة والموافقة', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
          { id: 'runs', label: 'سجل المهام والأخطاء', icon: <History className="h-3.5 w-3.5" /> },
        ]}
      />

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
              <AdminSurface key={def.id} padding="md" className="flex flex-col justify-between">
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
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition border ${
                        enabled
                          ? 'border-emerald-600/40 bg-emerald-600 text-white shadow-xs'
                          : 'border-divider bg-surface-subtle text-ink-muted hover:text-ink'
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
                        className="admin-select w-full h-9 px-2.5 text-xs"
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
                        className="admin-input w-full h-9 px-2.5 text-xs tabular-nums"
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
                        className="admin-input w-full h-9 px-2.5 text-xs tabular-nums"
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
                        className="admin-input w-full h-9 px-2.5 text-xs tabular-nums"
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
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                              checked
                                ? 'border-accent/40 bg-accent/10 text-ink font-medium'
                                : 'border-divider bg-surface-subtle/60 text-ink-muted hover:text-ink'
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
                    <AdminNotice tone="error" description={`آخر خطأ: ${cfg.last_error}`} />
                  )}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <AdminStatusLabel
                      label={runStatusLabel(cfg?.last_status || 'idle').label}
                      tone={runStatusLabel(cfg?.last_status || 'idle').tone}
                    />
                    <AdminButton
                      variant="poetry"
                      size="sm"
                      loading={busyKey === `run:${def.id}`}
                      disabled={isBusy || !schemaReady}
                      icon={<Play className="h-3.5 w-3.5" />}
                      onClick={() => handleRunEngineNow(def.id)}
                    >
                      تشغيل البحث الآن
                    </AdminButton>
                  </div>
                </div>
              </AdminSurface>
            );
          })}
        </div>
      )}

      {/* TAB 2: UNIFIED SEPARATED REVIEW QUEUE */}
      {activeTab === 'review' && (
        <div className="space-y-4">
          {/* Separated Domain Switcher */}
          <AdminSurface padding="sm" className="flex flex-wrap items-center justify-between gap-3">
            <AdminSegmentedControl
              size="sm"
              ariaLabel="مجال المراجعة"
              value={reviewDomain}
              onChange={setReviewDomain}
              options={[
                { id: 'poets', label: 'الشعراء', icon: <Feather className="h-3.5 w-3.5" /> },
                { id: 'figures', label: 'الشخصيات', icon: <UserRound className="h-3.5 w-3.5" /> },
                { id: 'poems', label: 'القصائد', icon: <ScrollText className="h-3.5 w-3.5" /> },
                { id: 'works', label: 'الدواوين والأعمال', icon: <BookOpen className="h-3.5 w-3.5" /> },
              ]}
            />

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted pointer-events-none" />
                <input
                  value={reviewQuery}
                  onChange={(e) => setReviewQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadQueue()}
                  placeholder="بحث بالاسم أو العنوان..."
                  className="admin-input min-h-[34px] py-1.5 pl-3 pr-8 text-xs"
                />
              </div>
              <select
                value={reviewStage}
                onChange={(e) => setReviewStage(e.target.value)}
                className="admin-select min-h-[34px] px-2.5 text-xs"
              >
                <option value="all">جميع الحالات (8)</option>
                {REVIEW_STAGES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
              <label className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 min-h-[34px] rounded-xl admin-glass-subtle-btn text-xs text-ink">
                <input
                  type="checkbox"
                  checked={duplicatesOnly}
                  onChange={(e) => setDuplicatesOnly(e.target.checked)}
                />
                <span>تشابه محتمل فقط</span>
              </label>
              <AdminButton variant="secondary" size="sm" onClick={loadQueue}>
                تطبيق
              </AdminButton>
            </div>
          </AdminSurface>

          {/* Bulk Approval Action Bar */}
          <AdminSurface padding="sm" className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={queueItems.length > 0 && selectedIds.size === queueItems.length}
                  onChange={toggleSelectAll}
                />
                <span>تحديد الكل ({queueItems.length})</span>
              </label>
              <span className="text-ink-muted tabular-nums">
                محدد: <strong>{selectedIds.size}</strong> · موافق عليه للنشر: <strong className="text-emerald-700 dark:text-emerald-300">{selectedApprovedCount}</strong>
              </span>
            </div>
            <AdminButton
              variant="success"
              size="sm"
              loading={busyKey === 'bulk_publish'}
              disabled={selectedApprovedCount === 0}
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={handleBulkPublishApproved}
            >
              نشر المعتمدة فقط ({selectedApprovedCount})
            </AdminButton>
          </AdminSurface>

          {/* Queue Table */}
          {queueLoading ? (
            <AdminSurface padding="lg" className="text-center text-sm text-ink-muted">
              جارٍ تحميل قائمة المراجعة...
            </AdminSurface>
          ) : queueItems.length === 0 ? (
            <AdminSurface padding="lg" className="text-center text-sm text-ink-muted">
              لا توجد عناصر مطابقة حالياً في هذه القائمة.
            </AdminSurface>
          ) : (
            <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
              {queueItems.map((item) => {
                const stMeta = REVIEW_STAGE_MAP[item.reviewStage];
                const stTone: AdminStatusTone =
                  item.reviewStage === 'approved' || item.reviewStage === 'published_by_admin'
                    ? 'success'
                    : item.reviewStage === 'rejected'
                    ? 'danger'
                    : item.reviewStage === 'needs_verification' || item.reviewStage === 'needs_completion'
                    ? 'warning'
                    : 'info';
                return (
                  <div key={item.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between hover:bg-[var(--admin-glass-hover)] transition-colors">
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleSelectOne(item.id)}
                        className="mt-2 h-4 w-4 shrink-0"
                      />
                      <AdminAvatar
                        src={item.imageUrl}
                        name={item.title}
                        size="md"
                        shape={item.domain === 'poets' || item.domain === 'figures' ? 'circle' : 'rounded'}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="truncate text-sm font-bold text-ink">{item.title}</span>
                          <AdminStatusLabel label={stMeta.label} tone={stTone} />
                          {item.isDuplicateFlagged && (
                            <AdminStatusLabel label="تشابه محتمل" tone="warning" />
                          )}
                          <span className="text-[11px] text-ink-muted tabular-nums">
                            اكتمال: {item.completenessScore}%
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted">{item.subtitle}</p>
                        {item.summary && (
                          <p className="line-clamp-1 text-xs text-ink-muted/90">{item.summary}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <AdminButton
                        variant="secondary"
                        size="xs"
                        icon={<Edit3 className="h-3.5 w-3.5" />}
                        onClick={() => openEditor(item)}
                      >
                        مراجعة وتعديل
                      </AdminButton>
                      {item.reviewStage !== 'approved' && item.reviewStage !== 'published_by_admin' && (
                        <AdminButton
                          variant="soft"
                          size="xs"
                          loading={busyKey === `item:${item.id}`}
                          icon={<Check className="h-3.5 w-3.5" />}
                          onClick={() => handleSingleReviewAction(item, 'approve')}
                        >
                          موافقة
                        </AdminButton>
                      )}
                      {item.reviewStage !== 'published_by_admin' && (
                        <AdminButton
                          variant="success"
                          size="xs"
                          loading={busyKey === `item:${item.id}`}
                          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() => handleSingleReviewAction(item, 'publish')}
                        >
                          نشر
                        </AdminButton>
                      )}
                      {item.reviewStage !== 'rejected' && (
                        <AdminButton
                          variant="danger"
                          size="xs"
                          loading={busyKey === `item:${item.id}`}
                          icon={<XCircle className="h-3.5 w-3.5" />}
                          onClick={() => handleSingleReviewAction(item, 'reject')}
                        >
                          رفض
                        </AdminButton>
                      )}
                    </div>
                  </div>
                );
              })}
            </AdminSurface>
          )}
        </div>
      )}

      {/* TAB 3: RUNS LOG & ERRORS */}
      {activeTab === 'runs' && (
        <AdminSurface padding="none" className="overflow-hidden">
          {runs.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              لا توجد مهام تشغيل مسجلة بعد.
            </div>
          ) : (
            <div className="divide-y admin-glass-divider">
              {runs.map((run) => {
                const st = runStatusLabel(run.status);
                const def = AUTONOMOUS_ENGINE_DEFS.find((d) => d.id === run.engine_id);
                return (
                  <div key={run.id} className="space-y-2.5 p-4 hover:bg-[var(--admin-glass-hover)] transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-sm font-bold text-ink">{def?.label || run.engine_id}</span>
                        <AdminStatusLabel label={st.label} tone={st.tone} />
                        <span className="text-[11px] text-ink-muted">
                          ({run.trigger_type === 'cron' ? 'جدولة تلقائية' : run.trigger_type === 'resume' ? 'استئناف' : 'يدوي'})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {run.status === 'running' && (
                          <AdminButton
                            variant="warning"
                            size="xs"
                            icon={<Pause className="h-3 w-3" />}
                            onClick={() => handleRunControl(run.id, 'pause')}
                          >
                            إيقاف مؤقت
                          </AdminButton>
                        )}
                        {run.status === 'paused' && (
                          <AdminButton
                            variant="success"
                            size="xs"
                            icon={<Play className="h-3 w-3" />}
                            onClick={() => handleRunControl(run.id, 'resume')}
                          >
                            متابعة
                          </AdminButton>
                        )}
                        {(run.status === 'running' || run.status === 'paused') && (
                          <AdminButton
                            variant="danger"
                            size="xs"
                            icon={<Square className="h-3 w-3" />}
                            onClick={() => handleRunControl(run.id, 'cancel')}
                          >
                            إلغاء
                          </AdminButton>
                        )}
                        <span className="text-[11px] text-ink-muted tabular-nums mr-1">{formatDateAr(run.started_at)}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted tabular-nums">
                      <span>مكتشف: <strong className="text-ink">{run.discovered_count}</strong></span>
                      <span>جاهز للمراجعة: <strong className="text-emerald-700 dark:text-emerald-300">{run.ready_for_review_count}</strong></span>
                      <span>يحتاج تحقق: <strong className="text-amber-700 dark:text-amber-300">{run.needs_verification_count}</strong></span>
                      <span>مكرر مستبعد: <strong className="text-ink">{run.duplicates_skipped_count}</strong></span>
                      <span>صور: <strong className="text-ink">{run.images_attached_count}</strong></span>
                      <span>أخطاء: <strong className="text-rose-700 dark:text-rose-300">{run.failed_count}</strong></span>
                    </div>
                    {run.summary_note && <p className="text-xs text-ink-muted">{run.summary_note}</p>}
                    {(run.error_message || (run.error_log && run.error_log.length > 0)) && (
                      <AdminNotice
                        tone="error"
                        title={run.error_message || undefined}
                        description={
                          <div className="space-y-0.5 text-[11px]">
                            {run.error_log?.slice(0, 4).map((e, idx) => (
                              <p key={idx}>• {e.item ? `${e.item}: ` : ''}{e.error}</p>
                            ))}
                          </div>
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </AdminSurface>
      )}

      {/* DETAIL REVIEW & EDIT MODAL */}
      <AdminModal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title="مراجعة الملف وتعديله"
        size="lg"
        footer={
          editingItem ? (
            <>
              <AdminButton
                variant="secondary"
                size="sm"
                loading={busyKey === `save:${editingItem.id}`}
                onClick={handleSaveItemEdits}
              >
                حفظ التعديلات
              </AdminButton>
              <AdminButton
                variant="warning"
                size="sm"
                onClick={() => handleSingleReviewAction(editingItem, 'draft')}
              >
                حفظ كمسودة
              </AdminButton>
              <AdminButton
                variant="danger"
                size="sm"
                onClick={() => handleSingleReviewAction(editingItem, 'reject')}
              >
                رفض
              </AdminButton>
              <AdminButton
                variant="soft"
                size="sm"
                onClick={() => handleSingleReviewAction(editingItem, 'approve')}
              >
                موافقة على النشر
              </AdminButton>
              <AdminButton
                variant="success"
                size="sm"
                onClick={() => handleSingleReviewAction(editingItem, 'publish')}
              >
                نشر الآن
              </AdminButton>
            </>
          ) : null
        }
      >
        {editingItem && (
          <div className="space-y-4 text-sm">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-ink-muted">الاسم / العنوان</span>
              <input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="admin-input w-full min-h-[40px] px-3 text-sm"
              />
            </label>

            {editingItem.domain === 'figures' && (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-ink-muted">التصنيف الرئيسي</span>
                <input
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="admin-input w-full min-h-[40px] px-3 text-sm"
                  placeholder="politics / science / philosophy / literature / ..."
                />
              </label>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-ink-muted">النبذة / الوصف</span>
              <textarea
                rows={4}
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                className="admin-textarea w-full p-3 text-sm"
              />
            </label>

            <AdminNotice
              tone="info"
              title="بيانات التحقق والحقوق الداخلية (لا تظهر للزوار)"
              description={
                <div className="space-y-0.5 text-[11px]">
                  <div>المصدر الداخلي: {editingItem.sourceName || 'غير مسجل'}</div>
                  <div>حالة الحقوق: {editingItem.rightsStatus || 'needs_review'}</div>
                  {editingItem.ownerName && <div>منسوب إلى: {editingItem.ownerName}</div>}
                  {editingItem.sourceUrl && <div className="truncate">الرابط الداخلي: {editingItem.sourceUrl}</div>}
                </div>
              }
            />

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-ink-muted">سبب الرفض (اختياري عند الرفض)</span>
              <input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="admin-input w-full min-h-[38px] px-3 text-xs"
                placeholder="مثال: مكرر أو نسبة القصيدة غير مؤكدة"
              />
            </label>
          </div>
        )}
      </AdminModal>
    </div>
  );
};
