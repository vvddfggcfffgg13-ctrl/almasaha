import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SearchCheck,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  checkStudioDuplicate,
  createStudioBatch,
  deleteStudioSchedule,
  fetchStudioOverview,
  runStudioBatch,
  runStudioBatchItemAction,
  saveStudioSchedule,
  saveStudioSettings,
} from '../../services/editorialStudioService';
import { GlobalImageEnginePanel } from './GlobalImageEnginePanel';
import {
  EDITORIAL_STUDIO_DOMAINS,
  createDefaultEditorialStudioSettings,
  type DuplicateCheckResult,
  type EditorialStudioBatch,
  type EditorialStudioBatchItem,
  type EditorialStudioDomain,
  type EditorialStudioSchedule,
  type EditorialStudioSettings,
} from '../../lib/mediaStudioTypes';

type StudioTab = 'compose' | 'batches' | 'schedules' | 'settings';

const ITEM_STATUS_MAP: Record<EditorialStudioBatchItem['status'], { label: string; tone: string }> = {
  planned: { label: 'مخطط له', tone: 'bg-surface-subtle text-ink-secondary' },
  generating: { label: 'جارٍ الإنتاج', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  searching_media: { label: 'بحث عن صورة', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  ready_draft: { label: 'مسودة جاهزة', tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' },
  saved_to_db: { label: 'محفوظ كمسودة', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  published: { label: 'منشور', tone: 'bg-emerald-600 text-white' },
  failed: { label: 'فشل مستقل', tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
  excluded: { label: 'مستبعد', tone: 'bg-surface-subtle text-ink-muted line-through' },
};

const CADENCE_LABELS: Record<EditorialStudioSchedule['cadence'], string> = {
  daily: 'يومياً',
  weekly: 'أسبوعياً',
  monthly: 'شهرياً',
  continuous: 'مستمر (كل فترة)',
};

export function EditorialStudioPanel() {
  const { toast } = useToast();
  const [tab, setTab] = useState<StudioTab>('compose');
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);

  const [settings, setSettings] = useState<EditorialStudioSettings>(
    createDefaultEditorialStudioSettings()
  );
  const [batches, setBatches] = useState<EditorialStudioBatch[]>([]);
  const [schedules, setSchedules] = useState<EditorialStudioSchedule[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  // Compose new batch state
  const [requestText, setRequestText] = useState('');
  const [count, setCount] = useState(5);
  const [minWordCount, setMinWordCount] = useState(1000);
  const [selectedDomains, setSelectedDomains] = useState<EditorialStudioDomain[]>([
    'philosophy',
    'culture',
    'society',
    'literature',
    'history',
  ]);
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [runningBatchId, setRunningBatchId] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Duplicate tester
  const [dupTitle, setDupTitle] = useState('');
  const [dupSummary, setDupSummary] = useState('');
  const [dupResult, setDupResult] = useState<DuplicateCheckResult | null>(null);
  const [dupError, setDupError] = useState<string | null>(null);
  const [checkingDup, setCheckingDup] = useState(false);

  // Schedule form
  const [schedName, setSchedName] = useState('');
  const [schedCadence, setSchedCadence] = useState<EditorialStudioSchedule['cadence']>('daily');
  const [schedInterval, setSchedInterval] = useState(180);
  const [schedHour, setSchedHour] = useState(9);
  const [schedCount, setSchedCount] = useState(3);
  const [schedCap, setSchedCap] = useState(6);
  const [schedMinWords, setSchedMinWords] = useState(1000);
  const [schedPrompt, setSchedPrompt] = useState('');
  const [savingSched, setSavingSched] = useState(false);

  // Settings save state
  const [savingSettings, setSavingSettings] = useState(false);
  const [excludedTopicsInput, setExcludedTopicsInput] = useState('');

  // Image picker modal for a batch item
  const [mediaModalItem, setMediaModalItem] = useState<{
    batchId: string;
    item: EditorialStudioBatchItem;
  } | null>(null);

  // Quick edit modal for a batch item
  const [editModalItem, setEditModalItem] = useState<{
    batchId: string;
    item: EditorialStudioBatchItem;
    title: string;
    summary: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchStudioOverview();
      setSettings(data.settings);
      setExcludedTopicsInput((data.settings.excludedTopics || []).join('، '));
      setBatches(data.batches || []);
      setSchedules(data.schedules || []);
      setLocked(Boolean(data.locked));
      setCount(data.settings.defaultCount || 5);
      setMinWordCount(data.settings.minWordCount || 1000);
      if (data.batches?.length && !selectedBatchId) {
        setSelectedBatchId(data.batches[0].id);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل استوديو الإنتاج التحريري.', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedBatchId, toast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const toggleDomain = (id: EditorialStudioDomain) => {
    setSelectedDomains((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const handleCheckDuplicate = async () => {
    if (!dupTitle.trim()) {
      setDupError('أدخل عنوان المقال المقترح أولاً قبل بدء الفحص.');
      return;
    }
    setCheckingDup(true);
    setDupError(null);
    setDupResult(null);
    try {
      const result = await checkStudioDuplicate(dupTitle.trim(), dupSummary.trim());
      setDupResult(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر فحص التكرار الدلالي مع الأرشيف.';
      setDupError(msg);
      toast(msg, 'error');
    } finally {
      setCheckingDup(false);
    }
  };

  const handleCreateAndRunBatch = async (runImmediately: boolean) => {
    if (!requestText.trim()) {
      toast('اكتب فكرة الدفعة أو توجيه الإنتاج التحريري أولاً.', 'error');
      return;
    }
    if (selectedDomains.length === 0) {
      toast('اختر مجالاً تحريرياً واحداً على الأقل.', 'error');
      return;
    }
    setCreatingBatch(true);
    let plannedBatch: EditorialStudioBatch | null = null;
    try {
      plannedBatch = await createStudioBatch({
        requestText: requestText.trim(),
        count,
        domains: selectedDomains,
        minWordCount,
      });
      setBatches((prev) => [plannedBatch!, ...prev]);
      setSelectedBatchId(plannedBatch.id);
      setTab('batches');
      toast(
        plannedBatch.archiveWarning
          ? 'تم تخطيط الدفعة مع تنبيه: تعذّر تحميل الأرشيف الكامل.'
          : 'تم تخطيط الدفعة التحريرية وفحص التكرار مع الأرشيف.',
        plannedBatch.archiveWarning ? 'info' : 'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تخطيط الدفعة التحريرية.', 'error');
      setCreatingBatch(false);
      return;
    }

    if (runImmediately && plannedBatch) {
      setRunningBatchId(plannedBatch.id);
      try {
        const ran = await runStudioBatch(plannedBatch.id);
        setBatches((prev) => prev.map((b) => (b.id === ran.id ? ran : b)));
        toast(
          `انتهى تشغيل الدفعة (مسودات فقط): ${ran.savedCount} محفوظ · ${ran.failedCount} فشل مستقل من أصل ${ran.totalRequested}.`,
          ran.failedCount > 0 ? 'info' : 'success'
        );
      } catch (err) {
        toast(
          err instanceof Error
            ? `تم حفظ الخطة بنجاح، لكن تعذّر إكمال التوليد: ${err.message}`
            : 'تم حفظ الخطة بنجاح، لكن تعذّر تشغيل توليد المقالات الآن.',
          'error'
        );
      } finally {
        setRunningBatchId(null);
      }
    }
    setCreatingBatch(false);
  };

  const handleRunBatch = async (batchId: string) => {
    setRunningBatchId(batchId);
    try {
      const updated = await runStudioBatch(batchId);
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      toast(`اكتمل التشغيل: ${updated.completedCount} من ${updated.totalRequested}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تشغيل الدفعة.', 'error');
    } finally {
      setRunningBatchId(null);
    }
  };

  const handleItemAction = async (
    batchId: string,
    itemId: string,
    payload: Parameters<typeof runStudioBatchItemAction>[2],
    successMsg: string
  ) => {
    setBusyItemId(itemId);
    try {
      const updated = await runStudioBatchItemAction(batchId, itemId, payload);
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      toast(successMsg, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ الإجراء.', 'error');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim()) {
      toast('أدخل اسماً واضحاً للجدول التلقائي.', 'error');
      return;
    }
    setSavingSched(true);
    try {
      const created = await saveStudioSchedule(
        {
          name: schedName.trim(),
          enabled: true,
          cadence: schedCadence,
          intervalMinutes: schedInterval,
          runHourBaghdad: schedHour,
          countPerRun: schedCount,
          dailyCap: schedCap,
          domains: selectedDomains.length > 0 ? selectedDomains : ['culture', 'philosophy'],
          minWordCount: schedMinWords,
          promptTemplate: schedPrompt.trim() || 'إنتاج تحريري متوازن ومتنوع في المجالات المختارة مع توثيق المصادر.',
        },
        false
      );
      setSchedules((prev) => [created, ...prev]);
      setSchedName('');
      setSchedPrompt('');
      toast('تم إنشاء الجدول التلقائي وحفظه.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الجدول.', 'error');
    } finally {
      setSavingSched(false);
    }
  };

  const handleToggleSchedule = async (sched: EditorialStudioSchedule) => {
    try {
      const updated = await saveStudioSchedule({ id: sched.id, enabled: !sched.enabled }, true);
      setSchedules((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      toast(updated.enabled ? 'تم تفعيل الجدول.' : 'تم إيقاف الجدول مؤقتاً.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث الجدول.', 'error');
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    try {
      await deleteStudioSchedule(id);
      setSchedules((prev) => prev.filter((s) => s.id !== id));
      toast('تم حذف الجدول.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف الجدول.', 'error');
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const excludedTopics = excludedTopicsInput
        .split(/[,،\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await saveStudioSettings({
        ...settings,
        excludedTopics,
      });
      setSettings(saved);
      toast('تم حفظ إعدادات الاستوديو وسياسة النشر.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const activeBatch = batches.find((b) => b.id === selectedBatchId) || batches[0] || null;

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <div className="ios-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="w-5 h-5 text-accent" />
            <h2 className="text-lg font-bold text-ink">ALMASAHA AI EDITORIAL STUDIO</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              <span>حصري للمؤسس</span>
            </span>
            {locked && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300">
                قيد التشغيل الآن
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            استوديو الإنتاج التحريري الذكي لإعداد دفعات المقالات عبر 16 مجالاً، مع فحص التكرار الدلالي مع الأرشيف، البحث التلقائي عن الصور المفتوحة والمرخّصة، تخطيط الأغلفة، وحفظ كل شيء كمسودة افتراضياً.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>تحديث</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-surface-subtle">
        {(
          [
            { id: 'compose', label: 'دفعة جديدة', icon: Plus },
            { id: 'batches', label: `إدارة الدفعات (${batches.length})`, icon: Layers },
            { id: 'schedules', label: `الجدولة التلقائية (${schedules.length})`, icon: CalendarClock },
            { id: 'settings', label: 'الإعدادات وسياسة النشر', icon: Settings },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink hover:bg-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: COMPOSE BATCH ==================== */}
      {tab === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">توجيه إنتاج دفعة تحريرية</h3>
            <textarea
              rows={4}
              value={requestText}
              onChange={(e) => setRequestText(e.target.value)}
              placeholder="مثال: أعدّ دفعة من المقالات والدراسات الفكرية والثقافية والاجتماعية حول التحولات الرقمية في العالم العربي والذاكرة العراقية المعاصرة مع تنوّع الزوايا وتجنب التكرار..."
              className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            />

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-ink-secondary block">عدد المقالات في الدفعة (1–25)</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-sm text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-ink-secondary block">الحد الأدنى للكلمات لكل مادة</span>
                <input
                  type="number"
                  min={400}
                  max={4000}
                  step={100}
                  value={minWordCount}
                  onChange={(e) => setMinWordCount(Math.max(400, Number(e.target.value) || 1000))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-sm text-ink"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  المجالات التحريرية ({selectedDomains.length} من {EDITORIAL_STUDIO_DOMAINS.length})
                </span>
                <div className="flex gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedDomains(EDITORIAL_STUDIO_DOMAINS.map((d) => d.id))}
                    className="text-accent hover:underline cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDomains(['philosophy', 'culture', 'literature'])}
                    className="text-ink-muted hover:text-ink cursor-pointer"
                  >
                    افتراضي
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EDITORIAL_STUDIO_DOMAINS.map((d) => {
                  const active = selectedDomains.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => toggleDomain(d.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent text-accent font-semibold'
                          : 'bg-canvas border-border text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {d.labelAr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-subtle text-[11px] text-ink-secondary flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <span>
                السياسة المعتمدة:{' '}
                <strong>
                  الحفظ كمسودات فقط — لا يُنشر أي مقال تلقائياً ضمن الدفعات
                </strong>
                . كل مادة تُنفَّذ وتُحفظ باستقلالية تامة؛ فشل مادة واحدة أو نقصها لا يوقف بقية الدفعة.
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={creatingBatch || Boolean(runningBatchId)}
                onClick={() => void handleCreateAndRunBatch(true)}
                className="min-h-[42px] px-5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {creatingBatch ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>تخطيط وتشغيل الدفعة الآن</span>
              </button>
              <button
                type="button"
                disabled={creatingBatch}
                onClick={() => void handleCreateAndRunBatch(false)}
                className="min-h-[42px] px-4 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>تخطيط الخطة فقط دون توليد</span>
              </button>
            </div>
          </div>

          {/* Archive Duplicate Checker */}
          <div className="ios-card p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
              <SearchCheck className="w-4 h-4 text-accent" />
              <span>فحص التكرار الدلالي مع الأرشيف</span>
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              قارن أي عنوان مقترح مع أرشيف مقالات المجلة قبل الإنتاج لمنع التكرار الدلالي.
            </p>
            <input
              type="text"
              value={dupTitle}
              onChange={(e) => setDupTitle(e.target.value)}
              placeholder="عنوان المقال المقترح..."
              className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
            />
            <textarea
              rows={2}
              value={dupSummary}
              onChange={(e) => setDupSummary(e.target.value)}
              placeholder="ملخص أو زاوية الفكرة (اختياري)..."
              className="w-full p-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
            />
            <button
              type="button"
              disabled={checkingDup || !dupTitle.trim()}
              onClick={() => void handleCheckDuplicate()}
              className="w-full min-h-[38px] rounded-xl bg-surface-subtle hover:bg-accent-soft text-xs font-semibold text-ink hover:text-accent inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {checkingDup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SearchCheck className="w-3.5 h-3.5" />}
              <span>فحص الآن</span>
            </button>

            {dupError && (
              <div className="p-3 rounded-xl text-xs space-y-2 border bg-rose-500/10 border-rose-500/25 text-rose-800 dark:text-rose-200">
                <div className="flex items-start gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{dupError}</p>
                </div>
                <button
                  type="button"
                  disabled={checkingDup || !dupTitle.trim()}
                  onClick={() => void handleCheckDuplicate()}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            )}

            {dupResult && (
              <div
                className={`p-3 rounded-xl text-xs space-y-1.5 border ${
                  dupResult.isDuplicate
                    ? 'bg-rose-500/10 border-rose-500/25 text-rose-800 dark:text-rose-200'
                    : dupResult.archiveWarning
                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-200'
                    : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                }`}
              >
                <p className="font-bold">
                  {dupResult.isDuplicate
                    ? `تنبيه تشابه موضوعي مرتفع (${dupResult.highestScore}%)`
                    : dupResult.archiveEmpty
                    ? 'الأرشيف فارغ حالياً — لا توجد مقالات مكررة'
                    : `موضوع متاح للمتابعة (أعلى تشابه: ${dupResult.highestScore}%)`}
                </p>
                {dupResult.message && (
                  <p className="text-[11px] leading-relaxed opacity-90">{dupResult.message}</p>
                )}
                {dupResult.archiveWarning && (
                  <p className="text-[11px] flex items-start gap-1 text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{dupResult.archiveWarning}</span>
                  </p>
                )}
                <p className="text-[11px] opacity-80">
                  تم الفحص مقابل {dupResult.checkedArchiveCount} مادة في الأرشيف.
                </p>
                {dupResult.matches.slice(0, 5).map((m) => (
                  <div key={m.id} className="text-[11px] pt-1.5 border-t border-current/15 space-y-0.5">
                    <div>
                      <span className="font-semibold">{m.title}</span> — {m.similarityScore}%
                    </div>
                    {m.reason && <p className="text-[10px] opacity-80">{m.reason}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: BATCHES MANAGER ==================== */}
      {tab === 'batches' && (
        <div className="space-y-4">
          {batches.length === 0 ? (
            <div className="ios-card p-8 text-center space-y-2">
              <Layers className="w-7 h-7 text-ink-muted mx-auto" />
              <p className="text-sm font-semibold text-ink">لا توجد دفعات تحريرية بعد</p>
              <p className="text-xs text-ink-muted">ابدأ من تبويب «دفعة جديدة» لتخطيط وتوليد أول دفعة.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {batches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBatchId(b.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      activeBatch?.id === b.id
                        ? 'bg-accent text-white border-accent'
                        : 'bg-surface border-border text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {b.completedCount} من {b.totalRequested} · {b.requestText.slice(0, 28)}
                  </button>
                ))}
              </div>

              {activeBatch && (
                <div className="space-y-4">
                  {/* Batch Summary */}
                  <div className="ios-card p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-ink">{activeBatch.requestText}</h3>
                        <p className="text-[11px] text-ink-muted">
                          التقدم: {activeBatch.completedCount} من {activeBatch.totalRequested} · المحفوظ: {activeBatch.savedCount} · الفشل المستقل: {activeBatch.failedCount}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={runningBatchId === activeBatch.id}
                        onClick={() => void handleRunBatch(activeBatch.id)}
                        className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {runningBatchId === activeBatch.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>تشغيل / إعادة محاولة المواد غير المكتملة</span>
                      </button>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              ((activeBatch.completedCount + activeBatch.failedCount) /
                                Math.max(1, activeBatch.totalRequested)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                    {activeBatch.archiveWarning && (
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{activeBatch.archiveWarning}</span>
                      </div>
                    )}
                    {activeBatch.stages && activeBatch.stages.length > 0 && (
                      <div className="pt-2 border-t border-border/60 space-y-2">
                        <h4 className="text-[11px] font-bold text-ink-secondary">
                          تقرير مراحل تنفيذ الدفعة
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {activeBatch.stages.map((stage) => {
                            const tone =
                              stage.status === 'ok'
                                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                : stage.status === 'failed'
                                ? 'bg-rose-500/10 border-rose-500/20 text-rose-800 dark:text-rose-300'
                                : stage.status === 'warning'
                                ? 'bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-300'
                                : 'bg-surface-subtle border-border/40 text-ink-muted';
                            const statusLabel =
                              stage.status === 'ok'
                                ? 'مكتمل'
                                : stage.status === 'failed'
                                ? 'فشل'
                                : stage.status === 'warning'
                                ? 'تحذير'
                                : 'تم التجاوز';
                            return (
                              <div
                                key={`${stage.stage}-${stage.at}`}
                                className={`p-2 rounded-xl border text-[11px] space-y-0.5 ${tone}`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-semibold truncate">{stage.labelAr}</span>
                                  <span className="text-[10px] shrink-0">{statusLabel}</span>
                                </div>
                                {stage.detail && (
                                  <p className="text-[10px] opacity-85 line-clamp-2">{stage.detail}</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Items Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeBatch.items.map((item) => {
                      const st = ITEM_STATUS_MAP[item.status];
                      const domainLabel =
                        EDITORIAL_STUDIO_DOMAINS.find((d) => d.id === item.domain)?.labelAr || item.domain;
                      const isBusy = busyItemId === item.id;
                      return (
                        <div key={item.id} className="ios-card p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-bold text-ink-muted">#{item.index + 1}</span>
                                <span className="px-2 py-0.5 rounded-full bg-surface-subtle text-[10px] font-semibold text-ink-secondary">
                                  {domainLabel}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${st.tone}`}>
                                  {st.label}
                                </span>
                              </div>
                              <h4 className="text-sm font-bold text-ink leading-snug">
                                {item.title || item.plannedTopic}
                              </h4>
                            </div>
                          </div>

                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.title || item.plannedTopic}
                              className="w-full aspect-[16/9] object-cover rounded-xl bg-surface-subtle"
                            />
                          ) : item.imageNeedsAiGeneration ? (
                            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>لم يُعثر على صورة مناسبة في البحث — يُقترح اختيار/توليد صورة عبر الاستوديو.</span>
                            </div>
                          ) : null}

                          {item.summary && (
                            <p className="text-xs text-ink-secondary leading-relaxed line-clamp-3">
                              {item.summary}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                            <span>الكلمات: {item.wordCount} / {item.targetWordCount}</span>
                            <span>· تشابه الأرشيف: {item.duplicateCheck?.highestScore ?? 0}%</span>
                            <span>· المصادر: {item.sources?.length ?? 0}</span>
                            {item.coverBlueprint && (
                              <span className="text-accent">· مخطط غلاف جاهز</span>
                            )}
                          </div>

                          {item.error && (
                            <div className="p-2.5 rounded-lg bg-rose-500/10 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{item.error}</span>
                            </div>
                          )}

                          {item.qualityCheck && !item.qualityCheck.passed && item.qualityCheck.issues.length > 0 && (
                            <div className="text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
                              {item.qualityCheck.issues.map((iss, idx) => (
                                <p key={idx}>• {iss}</p>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              disabled={isBusy || item.status === 'excluded'}
                              onClick={() =>
                                void handleItemAction(
                                  activeBatch.id,
                                  item.id,
                                  { action: item.title ? 'regenerate' : 'generate' },
                                  'تم تحديث وإعادة إنتاج المادة.'
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-accent-soft text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                              <span>{item.title ? 'إعادة توليد' : 'توليد'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setMediaModalItem({ batchId: activeBatch.id, item })}
                              className="px-2.5 py-1.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>صورة / توليد</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setEditModalItem({
                                  batchId: activeBatch.id,
                                  item,
                                  title: item.title || item.plannedTopic,
                                  summary: item.summary || '',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>تعديل</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleItemAction(
                                  activeBatch.id,
                                  item.id,
                                  { action: item.status === 'excluded' ? 'restore' : 'exclude' },
                                  item.status === 'excluded' ? 'تمت استعادة المادة.' : 'تم استبعاد المادة.'
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-ink-secondary hover:text-rose-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              {item.status === 'excluded' ? (
                                <>
                                  <RotateCcw className="w-3 h-3" />
                                  <span>استعادة</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3 h-3" />
                                  <span>استبعاد</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Logs */}
                  {activeBatch.logs?.length > 0 && (
                    <div className="ios-card p-4 space-y-2">
                      <h4 className="text-xs font-bold text-ink">سجل تنفيذ الدفعة</h4>
                      <div className="max-h-48 overflow-y-auto space-y-1 text-[11px]">
                        {activeBatch.logs.slice().reverse().map((l, idx) => (
                          <p
                            key={idx}
                            className={
                              l.level === 'error'
                                ? 'text-rose-700 dark:text-rose-300'
                                : l.level === 'warn'
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-ink-secondary'
                            }
                          >
                            <span className="font-mono text-[10px] text-ink-muted ml-2">
                              {new Date(l.at).toLocaleTimeString('ar-IQ')}
                            </span>
                            {l.message}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 3: SCHEDULES ==================== */}
      {tab === 'schedules' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={handleCreateSchedule} className="ios-card p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-ink">إنشاء جدولة إنتاج تلقائية</h3>
            <p className="text-[11px] text-ink-muted">
              تعمل الجدولة على الخادم بقفل منع التداخل (كل دقيقة يفحص الاستحقاق)، وتحفظ المواد كمسودات افتراضياً.
            </p>
            <input
              type="text"
              value={schedName}
              onChange={(e) => setSchedName(e.target.value)}
              placeholder="اسم الجدول (مثال: إنتاج صباحي للثقافة والفكر)"
              className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
            />
            <select
              value={schedCadence}
              onChange={(e) => setSchedCadence(e.target.value as EditorialStudioSchedule['cadence'])}
              className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
            >
              <option value="daily">يومياً</option>
              <option value="weekly">أسبوعياً</option>
              <option value="monthly">شهرياً</option>
              <option value="continuous">مستمر (كل X دقيقة)</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              {schedCadence === 'continuous' ? (
                <label className="space-y-1">
                  <span className="text-[10px] text-ink-muted block">كل (دقيقة)</span>
                  <input
                    type="number"
                    min={30}
                    value={schedInterval}
                    onChange={(e) => setSchedInterval(Number(e.target.value) || 180)}
                    className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                  />
                </label>
              ) : (
                <label className="space-y-1">
                  <span className="text-[10px] text-ink-muted block">ساعة التنفيذ (بغداد)</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={schedHour}
                    onChange={(e) => setSchedHour(Number(e.target.value) || 9)}
                    className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                  />
                </label>
              )}
              <label className="space-y-1">
                <span className="text-[10px] text-ink-muted block">مقالات/دفعة</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={schedCount}
                  onChange={(e) => setSchedCount(Number(e.target.value) || 2)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-ink-muted block">الحد اليومي</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={schedCap}
                  onChange={(e) => setSchedCap(Number(e.target.value) || 6)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-ink-muted block">الحد الأدنى للكلمات</span>
                <input
                  type="number"
                  min={400}
                  step={100}
                  value={schedMinWords}
                  onChange={(e) => setSchedMinWords(Number(e.target.value) || 1000)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={schedPrompt}
              onChange={(e) => setSchedPrompt(e.target.value)}
              placeholder="قالب التوجيه التحريري لهذه الجدولة..."
              className="w-full p-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
            />
            <button
              type="submit"
              disabled={savingSched}
              className="w-full min-h-[40px] rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingSched ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>حفظ الجدولة</span>
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {schedules.length === 0 ? (
              <div className="ios-card p-8 text-center space-y-1">
                <CalendarClock className="w-6 h-6 text-ink-muted mx-auto" />
                <p className="text-sm font-semibold text-ink">لا توجد جداول تلقائية بعد</p>
              </div>
            ) : (
              schedules.map((s) => (
                <div key={s.id} className="ios-card p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-ink">{s.name}</h4>
                      <p className="text-[11px] text-ink-muted">
                        {CADENCE_LABELS[s.cadence]} · {s.countPerRun} مواد/دفعة · حد يومي {s.dailyCap} · إجمالي المنتج: {s.totalProduced}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleSchedule(s)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          s.enabled
                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {s.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{s.enabled ? 'إيقاف مؤقت' : 'تفعيل'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSchedule(s.id)}
                        className="p-1.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {s.lastRunSummary && (
                    <p className="text-xs text-ink-secondary">آخر تشغيل: {s.lastRunSummary}</p>
                  )}
                  {s.errors?.length > 0 && (
                    <div className="p-2 rounded-lg bg-rose-500/10 text-[11px] text-rose-700 dark:text-rose-300">
                      آخر خطأ: {s.errors[0].message}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: SETTINGS & PUBLISH POLICY ==================== */}
      {tab === 'settings' && (
        <div className="ios-card p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-ink block">النبرة التحريرية</span>
              <input
                type="text"
                value={settings.editorialVoice}
                onChange={(e) => setSettings({ ...settings, editorialVoice: e.target.value })}
                className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-ink block">الجمهور المستهدف</span>
              <input
                type="text"
                value={settings.targetAudience}
                onChange={(e) => setSettings({ ...settings, targetAudience: e.target.value })}
                className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-ink block">أسلوب الكتابة الافتراضي</span>
              <input
                type="text"
                value={settings.writingStyle}
                onChange={(e) => setSettings({ ...settings, writingStyle: e.target.value })}
                className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-ink block">الموضوعات المستبعدة (مفصولة بفاصلة)</span>
              <input
                type="text"
                value={excludedTopicsInput}
                onChange={(e) => setExcludedTopicsInput(e.target.value)}
                placeholder="مثال: محتوى ترويجي، أخبار غير موثقة..."
                className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoSearchImages}
                onChange={(e) => setSettings({ ...settings, autoSearchImages: e.target.checked })}
              />
              <span>بحث تلقائي عن الصور من المصادر المفتوحة والمرخّصة</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.suggestAiImageIfNoMatch}
                onChange={(e) =>
                  setSettings({ ...settings, suggestAiImageIfNoMatch: e.target.checked })
                }
              />
              <span>اقتراح توليد صورة بالذكاء الاصطناعي عند عدم وجود تطابق مناسب</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.prepareCoverBlueprint}
                onChange={(e) =>
                  setSettings({ ...settings, prepareCoverBlueprint: e.target.checked })
                }
              />
              <span>تجهيز مخطط الغلاف التحريري تلقائياً</span>
            </label>
          </div>

          <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-ink">سياسة النشر (مسودات فقط بشكل إلزامي)</h4>
                <p className="text-xs text-ink-muted">
                  تُحفظ جميع مقالات الدفعات كمسودات للمراجعة والتحرير فقط، ولا يُنشر أي مقال تلقائياً من الاستوديو.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold opacity-60 cursor-not-allowed">
                <input
                  type="checkbox"
                  checked={false}
                  disabled
                  readOnly
                />
                <span>النشر التلقائي معطّل لحماية الجودة</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الحد اليومي للنشر التلقائي</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={settings.publishPolicy.dailyPublishLimit}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishPolicy: {
                        ...settings.publishPolicy,
                        dailyPublishLimit: Number(e.target.value) || 5,
                      },
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">حظر النشر إذا تجاوز التشابه (%)</span>
                <input
                  type="number"
                  min={20}
                  max={95}
                  value={settings.publishPolicy.blockIfDuplicateScoreAbove}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishPolicy: {
                        ...settings.publishPolicy,
                        blockIfDuplicateScoreAbove: Number(e.target.value) || 62,
                      },
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.publishPolicy.requireReviewPassed}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishPolicy: {
                        ...settings.publishPolicy,
                        requireReviewPassed: e.target.checked,
                      },
                    })
                  }
                />
                <span>اشتراط اجتياز فحص الجودة</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.publishPolicy.requireVerifiedSources}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishPolicy: {
                        ...settings.publishPolicy,
                        requireVerifiedSources: e.target.checked,
                      },
                    })
                  }
                />
                <span>اشتراط مصادر موثّقة</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.publishPolicy.requireClearedImageRights}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      publishPolicy: {
                        ...settings.publishPolicy,
                        requireClearedImageRights: e.target.checked,
                      },
                    })
                  }
                />
                <span>اشتراط صورة بحقوق واضحة</span>
              </label>
            </div>
          </div>

          <button
            type="button"
            disabled={savingSettings}
            onClick={() => void handleSaveSettings()}
            className="min-h-[42px] px-6 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>حفظ إعدادات الاستوديو</span>
          </button>
        </div>
      )}

      {/* Modal: Global Image Engine for a batch item */}
      {mediaModalItem && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center p-3 sm:p-5 overflow-y-auto"
          dir="rtl"
        >
          <div className="w-full max-w-6xl bg-canvas rounded-3xl p-4 sm:p-5 my-4">
            <GlobalImageEnginePanel
              initialTitle={mediaModalItem.item.title || mediaModalItem.item.plannedTopic}
              initialContent={mediaModalItem.item.summary}
              mode="cover"
              compact
              linkedContentId={mediaModalItem.item.id}
              linkedContentType="batch_item"
              linkedContentTitle={mediaModalItem.item.title || mediaModalItem.item.plannedTopic}
              onClose={() => setMediaModalItem(null)}
              onSelectImage={(payload) => {
                void handleItemAction(
                  mediaModalItem.batchId,
                  mediaModalItem.item.id,
                  {
                    action: 'set_image',
                    imageUrl: payload.url,
                    imageRightsStatus: payload.rightsCategory,
                  },
                  'تم ربط الصورة وحقوقها بالمادة بنجاح.'
                );
                setMediaModalItem(null);
              }}
            />
          </div>
        </div>
      )}

      {/* Modal: Quick edit title/summary */}
      {editModalItem && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          dir="rtl"
        >
          <div className="ios-card w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-ink">تعديل عنوان وملخص المادة</h4>
              <button
                type="button"
                onClick={() => setEditModalItem(null)}
                className="p-1.5 rounded-full bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={editModalItem.title}
              onChange={(e) => setEditModalItem({ ...editModalItem, title: e.target.value })}
              className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-sm text-ink"
            />
            <textarea
              rows={4}
              value={editModalItem.summary}
              onChange={(e) => setEditModalItem({ ...editModalItem, summary: e.target.value })}
              className="w-full p-3 rounded-xl bg-canvas hairline text-xs text-ink"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModalItem(null)}
                className="px-4 py-2 rounded-xl bg-surface-subtle text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = editModalItem;
                  setEditModalItem(null);
                  void handleItemAction(
                    target.batchId,
                    target.item.id,
                    { action: 'edit', title: target.title, summary: target.summary },
                    'تم حفظ التعديل.'
                  );
                }}
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer"
              >
                حفظ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
