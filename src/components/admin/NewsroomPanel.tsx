import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileEdit,
  Globe,
  Inbox,
  KeyRound,
  Layers,
  Loader2,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { NewsEditorialCover } from '../news/NewsEditorialCover';
import { NewsCoverStudio } from './NewsCoverStudio';
import { NewsFullEditorModal } from './NewsFullEditorModal';
import { sanitizeNewsPlainText } from '../../lib/newsMediaSanitizer';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  NEWS_CATEGORIES,
  type NewsAdminOverview,
  type NewsAiConfigResponse,
  type NewsCategoryId,
  type NewsGeoScope,
  type NewsItem,
  type NewsRssSource,
} from '../../lib/newsTypes';
import {
  addNewsAiKey,
  deleteNewsAiKeyById,
  fetchNewsAdminOverview,
  fetchNewsAiConfig,
  performNewsItemAction,
  performNewsQueueAction,
  rediscoverRejectedPoliticalNews,
  runNewsPipelineNow,
  saveNewsAdminConfig,
  setPrimaryNewsAiKey,
  testNewsAiConnection,
  testNewsAiKey,
  testNewsRssSource,
  updateNewsAiKey,
} from '../../services/newsService';

type NewsroomTabId =
  | 'overview'
  | 'sources'
  | 'discovered'
  | 'processing'
  | 'ready'
  | 'published'
  | 'rejected'
  | 'covers'
  | 'logs'
  | 'settings';

type ToastKind = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
}

const LOG_STAGE_LABELS: Record<string, string> = {
  rss: 'RSS',
  time: 'التاريخ',
  filter: 'تصفية',
  dedup: 'تكرار',
  ai: 'الذكاء الاصطناعي',
  publish: 'النشر',
  config: 'إعدادات',
  cron: 'جدولة',
  search: 'بحث',
  media: 'وسائط',
  media_search: 'بحث صور',
  cover: 'أغلفة',
  video: 'فيديو',
  full_text: 'نص كامل',
  archive_restore: 'أرشيف الصور',
  queue: 'طابور',
  health: 'فحص',
};

const TRIGGER_LABELS: Record<string, string> = {
  manual: 'يدوي',
  cron: 'تلقائي (24/7)',
  retry_queue: 'إعادة محاولة',
  process_ai: 'معالجة ذكية',
  ingest_only: 'جلب فقط',
  publish_ready: 'نشر الجاهز',
};

export function NewsroomPanel() {
  const [activeTab, setActiveTab] = useState<NewsroomTabId>('overview');
  const [overview, setOverview] = useState<NewsAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toastState, setToastState] = useState<ToastState | null>(null);

  // Full editor & cover studio state
  const [editingItem, setEditingItem] = useState<NewsItem | null>(null);
  const [coverStudioItem, setCoverStudioItem] = useState<NewsItem | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'error' | 'warning' | 'info'>('all');

  // New RSS source form
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newSourceRegion, setNewSourceRegion] = useState<NewsGeoScope>('iraq');
  const [newSourceCountry, setNewSourceCountry] = useState('IQ');
  const [newSourceCategory, setNewSourceCategory] = useState<NewsCategoryId>('politics');
  const [addingSource, setAddingSource] = useState(false);

  // AI Keys state
  const [aiConfig, setAiConfig] = useState<NewsAiConfigResponse | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [addingKey, setAddingKey] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [lastQueueResult, setLastQueueResult] = useState<{
    actionLabel: string;
    at: string;
    ok: boolean;
    started: number;
    succeeded: number;
    failed: number;
    published: number;
    recovered: number;
    cloudflare: number;
    gemini: number;
    skippedLocked?: boolean;
    lockUnavailable?: boolean;
    errorMessages: string[];
    message: string;
  } | null>(null);

  // Editable config draft for Settings tab
  const [savingSettings, setSavingSettings] = useState(false);
  const [intervalMinutes, setIntervalMinutes] = useState(5);
  const [maxItemsPerRun, setMaxItemsPerRun] = useState(12);
  const [dailyPublishCap, setDailyPublishCap] = useState(0);
  const [requireReviewForSensitive, setRequireReviewForSensitive] = useState(false);
  const [allowedAutoCats, setAllowedAutoCats] = useState<NewsCategoryId[]>(
    NEWS_CATEGORIES.map((c) => c.id)
  );
  const [engineEnabledDraft, setEngineEnabledDraft] = useState(true);
  const [schedulerEnabledDraft, setSchedulerEnabledDraft] = useState(true);
  const [autoPublishDraft, setAutoPublishDraft] = useState(true);

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = Date.now();
    setToastState({ id, message, kind });
    window.setTimeout(() => {
      setToastState((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const syncDraftFromOverview = useCallback((data: NewsAdminOverview) => {
    setEngineEnabledDraft(data.config.engineEnabled);
    setSchedulerEnabledDraft(Boolean(data.config.autoPublish.serverSchedulerEnabled));
    setAutoPublishDraft(data.config.autoPublish.autoPublishNormal);
    setIntervalMinutes(Math.max(5, Math.min(180, data.config.autoPublish.intervalMinutes || 5)));
    setMaxItemsPerRun(Math.max(1, data.config.autoPublish.maxItemsPerRun || 12));
    setDailyPublishCap(Math.max(0, data.config.autoPublish.dailyPublishCap || 0));
    setRequireReviewForSensitive(Boolean(data.config.autoPublish.requireReviewForSensitive));
    setAllowedAutoCats(
      data.config.autoPublish.allowedAutoPublishCategories?.length
        ? data.config.autoPublish.allowedAutoPublishCategories
        : NEWS_CATEGORIES.map((c) => c.id)
    );
  }, []);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setLoadError(null);
      try {
        const data = await fetchNewsAdminOverview();
        setOverview(data);
        syncDraftFromOverview(data);
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'تعذّر تحميل بيانات غرفة الأخبار حالياً.'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [syncDraftFromOverview]
  );

  const loadAi = useCallback(async () => {
    setLoadingAi(true);
    try {
      const cfg = await fetchNewsAiConfig();
      setAiConfig(cfg);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'تعذّر تحميل إعدادات مفاتيح Gemini.',
        'error'
      );
    } finally {
      setLoadingAi(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'settings' && !aiConfig && !loadingAi) {
      void loadAi();
    }
  }, [activeTab, aiConfig, loadingAi, loadAi]);

  // Derived real queues
  const allItems = useMemo(
    () => (overview ? [...overview.publishedItems, ...overview.queueItems] : []),
    [overview]
  );

  const discoveredItems = useMemo(
    () =>
      (overview?.queueItems ?? []).filter(
        (i) => i.status === 'pending_ai' || i.status === 'review'
      ),
    [overview]
  );

  const processingGroups = useMemo(() => {
    const items = (overview?.queueItems ?? []).filter((i) => i.status === 'pending_ai');
    const nowMs = Date.now();
    const activelyProcessing: NewsItem[] = [];
    const pendingFresh: NewsItem[] = [];
    const retryQueue: NewsItem[] = [];
    const stuckJobs: NewsItem[] = [];
    const failedJobs: NewsItem[] = [];
    for (const item of items) {
      const procStartMs = item.processingStartedAt ? Date.parse(item.processingStartedAt) : NaN;
      const isActivelyProcessing =
        !item.aiProcessed && Number.isFinite(procStartMs) && nowMs - procStartMs < 3 * 60_000;
      const isStaleLease =
        !item.aiProcessed && Number.isFinite(procStartMs) && nowMs - procStartMs >= 3 * 60_000;
      const aiFailedHard =
        item.aiAttempts >= 8 ||
        Boolean(item.lastError && !item.nextRetryAt && item.aiAttempts > 0 && !item.aiProcessed);
      const coverFailedHard = item.aiProcessed && !item.coverPrepared && (item.coverAttempts ?? 0) >= 6;
      if (isActivelyProcessing) {
        activelyProcessing.push(item);
      } else if (aiFailedHard || coverFailedHard) {
        failedJobs.push(item);
      } else if (isStaleLease) {
        stuckJobs.push(item);
      } else if (item.nextRetryAt || item.aiAttempts > 0 || (item.aiProcessed && !item.coverPrepared)) {
        retryQueue.push(item);
      } else {
        pendingFresh.push(item);
      }
    }
    return { activelyProcessing, pendingFresh, retryQueue, stuckJobs, failedJobs };
  }, [overview]);

  const readyItems = useMemo(
    () => (overview?.queueItems ?? []).filter((i) => i.status === 'review'),
    [overview]
  );

  const publishedItems = useMemo(() => overview?.publishedItems ?? [], [overview]);

  const rejectedItems = useMemo(
    () =>
      (overview?.queueItems ?? []).filter(
        (i) => i.status === 'rejected' || i.status === 'archived'
      ),
    [overview]
  );

  const filterList = useCallback(
    (items: NewsItem[]) => {
      const q = searchQuery.trim().toLowerCase();
      return items.filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          (item.sourceName || '').toLowerCase().includes(q) ||
          (item.summary || '').toLowerCase().includes(q)
        );
      });
    },
    [searchQuery, categoryFilter]
  );

  const filteredLogs = useMemo(() => {
    const logs = overview?.logs ?? [];
    if (logLevelFilter === 'all') return logs;
    return logs.filter((l) => l.level === logLevelFilter);
  }, [overview, logLevelFilter]);

  // Actions
  const handleRunPipeline = async (
    mode: 'full' | 'ingest_only' | 'process_ai' | 'retry_queue' | 'publish_ready',
    forceRetryAll = false
  ) => {
    const key = `run-${mode}`;
    setBusyKey(key);
    try {
      const res = await runNewsPipelineNow({ mode, forceRetryAll });
      if (res.skippedLocked) {
        toast('هناك دورة جلب قيد التنفيذ حالياً. تم تحديث البيانات.', 'info');
      } else if (!res.ok) {
        toast(res.errorMessages?.[0] || res.message || 'تعذّر إتمام الدورة.', 'error');
      } else {
        const failedSrc = res.sourcesFailed ?? 0;
        const okSrc = res.sourcesSucceeded ?? Math.max(0, res.sourcesChecked - failedSrc);
        const nothingSucceeded = res.sourcesChecked > 0 && okSrc === 0 && res.discovered === 0;
        const summaryToast = `اكتملت الدورة — مصادر (نجح ${okSrc}/تعذّر ${failedSrc}) · مكتشف: ${res.discovered} · مقبول: ${res.timeAccepted} · مرفوض قديم: ${res.rejectedOld} · معالج: ${res.processed} · منشور: ${res.published}${res.pendingAi > 0 ? ` · بانتظار المعالجة: ${res.pendingAi}` : ''}${res.errors > 0 ? ` · أخطاء: ${res.errors}` : ''}`;
        toast(
          nothingSucceeded
            ? res.errorMessages?.[0] || `تعذّر الاتصال بجميع المصادر (${failedSrc}).`
            : summaryToast,
          nothingSucceeded || (res.errors > 0 && res.published === 0 && res.processed === 0)
            ? 'error'
            : res.errors > 0 || failedSrc > 0
            ? 'info'
            : 'success'
        );
      }
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تشغيل الدورة.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQueueAction = async (
    action: 'requeue_failed' | 'run_process_ai' | 'run_retry_queue' | 'publish_ready' | 'recover_stuck'
  ) => {
    const actionLabels: Record<typeof action, string> = {
      run_process_ai: 'معالجة قائمة الانتظار الآن',
      run_retry_queue: 'تشغيل إعادة المحاولات',
      requeue_failed: 'إعادة المهام الفاشلة للطابور',
      recover_stuck: 'استعادة المهام العالقة',
      publish_ready: 'نشر جميع الأخبار الجاهزة',
    };
    setBusyKey(`q-${action}`);
    try {
      const res = await performNewsQueueAction(action);
      const started = res.startedCount ?? res.requeued ?? res.recovered ?? 0;
      const succeeded =
        action === 'requeue_failed'
          ? res.requeued ?? 0
          : action === 'recover_stuck'
          ? res.recovered ?? 0
          : res.processed ?? res.published ?? 0;
      const failed = res.errors ?? 0;
      const resultPayload = {
        actionLabel: actionLabels[action],
        at: new Date().toISOString(),
        ok: Boolean(res.ok) && !res.lockUnavailable,
        started,
        succeeded,
        failed,
        published: res.published ?? 0,
        recovered: res.recoveredStuck ?? res.recovered ?? 0,
        cloudflare: res.cloudflareProcessed ?? 0,
        gemini: res.geminiProcessed ?? 0,
        skippedLocked: res.skippedLocked,
        lockUnavailable: res.lockUnavailable,
        errorMessages: Array.isArray(res.errorMessages) ? res.errorMessages.slice(0, 6) : [],
        message: res.message || 'اكتمل الإجراء.',
      };
      setLastQueueResult(resultPayload);
      const summaryKind: ToastKind =
        res.lockUnavailable || (!res.ok && succeeded === 0)
          ? 'error'
          : failed > 0 && succeeded === 0
          ? 'error'
          : failed > 0 || res.skippedLocked
          ? 'info'
          : 'success';
      toast(
        `${actionLabels[action]}: بدأت ${started} · نجحت ${succeeded} · فشلت ${failed}${
          resultPayload.published > 0 ? ` · نُشرت ${resultPayload.published}` : ''
        }`,
        summaryKind
      );
      await loadOverview(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر تنفيذ إجراء الطابور.';
      setLastQueueResult({
        actionLabel: actionLabels[action],
        at: new Date().toISOString(),
        ok: false,
        started: 0,
        succeeded: 0,
        failed: 1,
        published: 0,
        recovered: 0,
        cloudflare: 0,
        gemini: 0,
        errorMessages: [msg],
        message: msg,
      });
      toast(msg, 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRediscoverPolitical = async () => {
    setBusyKey('rediscover');
    try {
      const res = await rediscoverRejectedPoliticalNews({ limit: 20 });
      toast(res.message, 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّرت إعادة اكتشاف الأخبار.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleItemAction = async (
    itemId: string,
    action: 'publish' | 'unpublish' | 'reject' | 'archive' | 'retry_ai' | 'delete'
  ) => {
    setBusyKey(`item-${itemId}-${action}`);
    try {
      await performNewsItemAction(itemId, action);
      const labels: Record<string, string> = {
        publish: 'تم اعتماد ونشر الخبر يدوياً على الموقع.',
        unpublish: 'تم إلغاء نشر الخبر وإعادته للمراجعة.',
        reject: 'تم رفض الخبر.',
        archive: 'تمت أرشفة الخبر.',
        retry_ai: 'تمت إعادة معالجة الخبر بالذكاء الاصطناعي.',
        delete: 'تم حذف الخبر.',
      };
      toast(labels[action] || 'تم تنفيذ الإجراء.', 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ الإجراء.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickToggleAutoPublish = async (enableAuto: boolean) => {
    if (!overview) return;
    setBusyKey('mode-toggle');
    try {
      const nextConfig = {
        ...overview.config,
        autoPublish: {
          ...overview.config.autoPublish,
          autoPublishNormal: enableAuto,
        },
      };
      await saveNewsAdminConfig(nextConfig);
      toast(
        enableAuto
          ? 'تم تفعيل وضع النشر التلقائي (جلب + معالجة + نشر مؤهل تلقائياً).'
          : 'تم التحويل إلى وضع النشر اليدوي (يستمر الجلب والمعالجة، وتنتظر الأخبار قرارك).',
        'success'
      );
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تغيير وضع النشر.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || savingSettings) return;
    setSavingSettings(true);
    try {
      const nextConfig = {
        ...overview.config,
        engineEnabled: engineEnabledDraft,
        timeFilter: {
          ...overview.config.timeFilter,
          mode: 'dynamic_now' as const,
          customCutoffIso: '',
          dynamicWindowHours: 24,
          rejectMissingDate: true,
        },
        autoPublish: {
          ...overview.config.autoPublish,
          serverSchedulerEnabled: schedulerEnabledDraft,
          autoPublishNormal: autoPublishDraft,
          intervalMinutes: Math.max(5, Math.min(180, intervalMinutes)),
          maxItemsPerRun: Math.max(1, Math.min(40, maxItemsPerRun)),
          dailyPublishCap: Math.max(0, dailyPublishCap),
          requireReviewForSensitive,
          allowedAutoPublishCategories: allowedAutoCats,
        },
      };
      await saveNewsAdminConfig(nextConfig);
      toast('تم حفظ إعدادات التشغيل والنشر بنجاح.', 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleSource = async (src: NewsRssSource) => {
    if (!overview) return;
    setBusyKey(`src-toggle-${src.id}`);
    try {
      const nextSources = overview.config.sources.map((s) =>
        s.id === src.id ? { ...s, enabled: !s.enabled } : s
      );
      await saveNewsAdminConfig({ ...overview.config, sources: nextSources });
      toast(
        !src.enabled ? `تم تفعيل المصدر: ${src.name}` : `تم إيقاف المصدر: ${src.name}`,
        'success'
      );
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث المصدر.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestSource = async (src: NewsRssSource) => {
    setBusyKey(`src-test-${src.id}`);
    try {
      const res = await testNewsRssSource({ url: src.url, sourceId: src.id });
      toast(
        res.ok
          ? `يعمل ${src.name}: ${res.itemCount} خبر متاح (${res.latencyMs}ms)`
          : `تعذّر ${src.name}: ${res.error || 'لا يستجيب'}`,
        res.ok ? 'success' : 'error'
      );
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر فحص المصدر.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSource = async (src: NewsRssSource) => {
    if (!overview) return;
    setBusyKey(`src-del-${src.id}`);
    try {
      const nextSources = overview.config.sources.filter((s) => s.id !== src.id);
      await saveNewsAdminConfig({ ...overview.config, sources: nextSources });
      toast(`تمت إزالة المصدر: ${src.name}`, 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف المصدر.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !newSourceName.trim() || !newSourceUrl.trim() || addingSource) return;
    setAddingSource(true);
    try {
      const newSrc: NewsRssSource = {
        id: `custom-${Date.now().toString(36)}`,
        name: newSourceName.trim(),
        url: newSourceUrl.trim(),
        region: newSourceRegion,
        countryCode: newSourceRegion === 'iraq' ? 'IQ' : newSourceCountry.trim().toUpperCase() || 'GLOBAL',
        categories: [newSourceCategory],
        enabled: true,
        excluded: false,
        priority: 2,
        lastFetchedAt: null,
        lastStatus: 'untested',
        lastError: null,
        lastItemCount: 0,
        lastLatencyMs: null,
      };
      await saveNewsAdminConfig({
        ...overview.config,
        sources: [newSrc, ...overview.config.sources],
      });
      setNewSourceName('');
      setNewSourceUrl('');
      toast(`تمت إضافة المصدر: ${newSrc.name}`, 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إضافة المصدر.', 'error');
    } finally {
      setAddingSource(false);
    }
  };

  const handleAddGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyValue.trim() || addingKey) return;
    setAddingKey(true);
    try {
      const updated = await addNewsAiKey({
        label: newKeyLabel.trim() || 'مفتاح Gemini',
        apiKey: newKeyValue.trim(),
        makePrimary: true,
      });
      setAiConfig(updated);
      setNewKeyLabel('');
      setNewKeyValue('');
      toast('تم حفظ مفتاح Gemini بنجاح.', 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إضافة المفتاح.', 'error');
    } finally {
      setAddingKey(false);
    }
  };

  const handleTestSingleKey = async (keyId: string) => {
    setTestingKeyId(keyId);
    try {
      const res = await testNewsAiKey(keyId);
      toast(
        res.ok
          ? `المفتاح يعمل (${res.latencyMs}ms · ${res.model})`
          : `فشل المفتاح: ${res.error || 'تحقق منه'}`,
        res.ok ? 'success' : 'error'
      );
      if (res.config) setAiConfig(res.config);
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار المفتاح.', 'error');
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleTestGeminiChain = async () => {
    setBusyKey('ai-chain-test');
    try {
      const res = await testNewsAiConnection();
      toast(
        res.ok
          ? `اتصال Gemini ناجح (${res.latencyMs}ms · ${res.model})`
          : `فشل اتصال Gemini: ${res.error || 'تحقق من المفاتيح'}`,
        res.ok ? 'success' : 'error'
      );
      if (res.config) setAiConfig(res.config);
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار الاتصال.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const openCoverStudioForItem = (item: NewsItem) => {
    setCoverStudioItem(item);
    setActiveTab('covers');
  };

  const tabs: Array<{ id: NewsroomTabId; label: string; icon: typeof Activity; count?: number }> = [
    { id: 'overview', label: 'لوحة الحالة', icon: Activity },
    { id: 'sources', label: 'الجلب والمصادر', icon: Globe, count: overview?.stats.activeSources },
    { id: 'discovered', label: 'المكتشفة', icon: Inbox, count: discoveredItems.length },
    {
      id: 'processing',
      label: 'قيد المعالجة',
      icon: Sparkles,
      count: overview?.stats.pendingAi,
    },
    { id: 'ready', label: 'الجاهزة للنشر', icon: Send, count: readyItems.length },
    { id: 'published', label: 'المنشورة', icon: CheckCircle2, count: publishedItems.length },
    { id: 'rejected', label: 'المرفوضة', icon: XCircle, count: rejectedItems.length },
    { id: 'covers', label: 'استوديو الأغلفة', icon: Palette },
    {
      id: 'logs',
      label: 'السجل والأخطاء',
      icon: ScrollText,
      count: overview?.errorLogs.length,
    },
    { id: 'settings', label: 'الإعدادات والتحكم', icon: Settings },
  ];

  const renderNewsRow = (item: NewsItem, mode: 'discovered' | 'processing' | 'ready' | 'published' | 'rejected') => (
    <div
      key={item.id}
      className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 hover:bg-surface-subtle/40 transition-colors"
    >
      <div className="w-full sm:w-32 aspect-[16/10] shrink-0 overflow-hidden bg-surface-subtle border border-[var(--border-hairline)]">
        <NewsEditorialCover item={item} variant="compact" />
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
          {item.isBreaking && (
            <span className="font-extrabold text-rose-600 dark:text-rose-400">عاجل</span>
          )}
          <span className="font-bold text-accent">{getNewsCategoryLabel(item.category)}</span>
          <span>·</span>
          <span>{item.sourceName}</span>
          <span>·</span>
          <span className="tabular-nums">
            المصدر: {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
          </span>
          {mode === 'published' && (
            <>
              <span>·</span>
              <span
                className={`font-bold ${
                  item.publishMethod === 'manual'
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {item.publishMethod === 'manual' ? 'نشر يدوي' : 'نشر تلقائي'}
              </span>
            </>
          )}
          {item.aiProcessed && (
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">· معالج ذكياً</span>
          )}
        </div>

        <h4 className="text-sm font-bold text-ink leading-snug line-clamp-2">
          {sanitizeNewsPlainText(item.title)}
        </h4>

        {(item.reviewReason || item.lastError) && mode !== 'published' && (
          <p
            className={`text-[11px] leading-relaxed ${
              item.status === 'pending_ai' && item.lastError
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {item.status === 'review'
              ? item.reviewReason || item.lastError
              : item.lastError || item.reviewReason}
          </p>
        )}

        {item.magazinePublishedAt && mode === 'published' && (
          <p className="text-[11px] text-ink-muted tabular-nums">
            نُشر بالمجلة: {formatIraqDisplay(item.magazinePublishedAt)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setEditingItem(item)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer"
        >
          <FileEdit className="w-3.5 h-3.5" />
          <span>تحرير</span>
        </button>

        <button
          type="button"
          onClick={() => openCoverStudioForItem(item)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[var(--border-hairline)] text-ink-secondary hover:text-ink hover:border-accent cursor-pointer"
        >
          <Palette className="w-3.5 h-3.5" />
          <span>الغلاف</span>
        </button>

        {(mode === 'ready' || mode === 'discovered') && (
          <button
            type="button"
            onClick={() => void handleItemAction(item.id, 'publish')}
            disabled={busyKey !== null}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-ink text-bg hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>نشر</span>
          </button>
        )}

        {mode === 'processing' && (
          <button
            type="button"
            onClick={() => void handleItemAction(item.id, 'retry_ai')}
            disabled={busyKey !== null}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-accent text-accent hover:bg-accent/10 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة محاولة</span>
          </button>
        )}

        {mode === 'published' && (
          <div className="flex items-center gap-2 text-[11px] pt-0.5">
            <Link
              to={`/news/${item.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1 font-bold text-accent hover:underline"
            >
              <span>عرض</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={() => void handleItemAction(item.id, 'unpublish')}
              disabled={busyKey !== null}
              className="text-ink-muted hover:text-rose-600 cursor-pointer disabled:opacity-50"
            >
              إلغاء النشر
            </button>
          </div>
        )}

        {mode === 'rejected' && (
          <button
            type="button"
            onClick={() => void handleItemAction(item.id, 'delete')}
            disabled={busyKey !== null}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1 text-[11px] text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3 h-3" />
            <span>حذف</span>
          </button>
        )}
      </div>
    </div>
  );

  if (loading && !overview) {
    return (
      <div dir="rtl" className="py-20 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        <span>جارٍ تحميل غرفة الأخبار...</span>
      </div>
    );
  }

  if (loadError && !overview) {
    return (
      <div dir="rtl" className="max-w-xl mx-auto py-16 text-center space-y-4">
        <AlertTriangle className="w-6 h-6 text-rose-600 mx-auto" />
        <p className="text-sm text-ink">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!overview) return null;
  const s = overview.stats;
  const isAutoPublishOn = overview.config.autoPublish.autoPublishNormal;

  const hasStuckJobs = processingGroups.stuckJobs.length > 0;
  const hasEngineIssue = Boolean(
    s.schedulerAlert ||
      (s.lastRunErrorsCount ?? 0) > 0 ||
      (s.failedCount ?? 0) > 0 ||
      hasStuckJobs
  );
  const engineStatusLabel =
    busyKey === 'run-process_ai' || busyKey === 'q-run_process_ai' || busyKey === 'q-run_retry_queue'
      ? 'يعالج'
      : busyKey === 'q-publish_ready' || busyKey === 'run-full'
      ? 'ينشر'
      : !overview.config.engineEnabled
      ? 'متوقف'
      : processingGroups.activelyProcessing.length > 0
      ? 'يعالج'
      : hasStuckJobs
      ? 'مهام عالقة'
      : hasEngineIssue
      ? 'توجد مشكلة'
      : 'يعمل';
  const engineStatusTone =
    engineStatusLabel === 'متوقف' || engineStatusLabel === 'توجد مشكلة'
      ? 'border-rose-600/40 text-rose-700 dark:text-rose-400'
      : engineStatusLabel === 'يعالج' || engineStatusLabel === 'ينشر' || engineStatusLabel === 'مهام عالقة'
      ? 'border-amber-600/50 text-amber-700 dark:text-amber-300'
      : 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400';

  return (
    <div dir="rtl" className="space-y-6 pb-16">
      {/* Toast */}
      {toastState && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 px-4 py-3 text-xs font-semibold border shadow-sm max-w-md ${
            toastState.kind === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/90 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : toastState.kind === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-surface border-[var(--border-hairline)] text-ink'
          }`}
        >
          {toastState.message}
        </div>
      )}

      {/* Header */}
      <header className="border-b border-[var(--border-hairline)] pb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink">غرفة أخبار المساحة</h2>
            <span className={`px-2 py-0.5 text-[11px] font-bold border ${engineStatusTone}`}>
              حالة المحرك: {engineStatusLabel}
            </span>
            <span className="px-2 py-0.5 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink-secondary">
              {isAutoPublishOn ? 'النشر التلقائي: مفعّل (بدون انتظار الغلاف)' : 'النشر التلقائي: متوقف (وضع يدوي)'}
            </span>
            <span className="px-2 py-0.5 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink-secondary">
              الذكاء الاصطناعي: Gemini + Cloudflare Workers AI
            </span>
          </div>
          <p className="text-xs text-ink-muted tabular-nums">
            بتوقيت بغداد: {s.iraqNowDisplay} · شرط الحداثة الصارم: آخر 24 ساعة فقط ({s.cutoffDisplay})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث قائمة الأخبار</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRunPipeline('full')}
            disabled={busyKey !== null}
            className="inline-flex items-center gap-2 px-4 py-2 bg-ink text-bg text-xs sm:text-sm font-bold hover:opacity-90 cursor-pointer disabled:opacity-60"
          >
            {busyKey === 'run-full' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>جلب الأخبار الآن</span>
          </button>
        </div>
      </header>

      {/* Main Navigation Tabs */}
      <nav
        aria-label="أقسام غرفة الأخبار"
        className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-[var(--border-hairline)]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-accent text-ink bg-surface-subtle/60'
                  : 'border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 bg-surface-subtle border border-[var(--border-hairline)] text-ink-secondary tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Scheduler Alert */}
          {s.schedulerAlert && (
            <div className="p-3.5 border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">تنبيه من محرك التشغيل التلقائي</p>
                <p>{s.schedulerAlert}</p>
              </div>
            </div>
          )}

          {/* Auto vs Manual Quick Mode Banner */}
          <div className="border border-[var(--border-hairline)] bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-accent" />
                <span>وضع النشر الحالي: {isAutoPublishOn ? 'النشر التلقائي مفعّل' : 'النشر اليدوي مفعّل'}</span>
              </p>
              <p className="text-[11px] text-ink-muted">
                {isAutoPublishOn
                  ? 'الأخبار الحديثة المكتملة المعالجة عبر Gemini أو Cloudflare Workers AI تُنشر تلقائياً دون انتظار صورة الغلاف (يُستخدم تصميم المساحة الافتراضي ويمكن إضافة الغلاف لاحقاً دون إعادة النشر).'
                  : 'يستمر جلب الأخبار ومعالجتها تلقائياً، وتُحفظ في تبويب «الجاهزة للنشر» بانتظار اعتمادك اليدوي.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center border border-[var(--border-hairline)] shrink-0">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleQuickToggleAutoPublish(true)}
                className={`px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                  isAutoPublishOn ? 'bg-ink text-bg' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                تشغيل النشر التلقائي
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleQuickToggleAutoPublish(false)}
                className={`px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                  !isAutoPublishOn ? 'bg-ink text-bg' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                إيقاف النشر التلقائي
              </button>
            </div>
          </div>

          {/* Real Database Stats Grid */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-[var(--border-hairline)] bg-surface">
            {[
              { label: 'آخر عملية جلب', value: s.lastFetchAt ? formatIraqDisplay(s.lastFetchAt) : 'لم تُنفَّذ بعد', small: true },
              { label: 'المكتشفة (آخر دورة)', value: s.discovered },
              { label: 'الحديثة المقبولة (<24س)', value: s.timeAccepted },
              { label: 'القديمة المرفوضة (>24س)', value: s.rejectedOld },
              { label: 'قيد المعالجة', value: s.pendingAi },
              {
                label:
                  (s.reviewOnlyCount ?? 0) > 0
                    ? `الجاهزة للنشر (ومراجعة: ${s.reviewOnlyCount})`
                    : 'الجاهزة للنشر',
                value: s.publicationReadyCount ?? s.review,
              },
              { label: 'المنشورة تلقائياً', value: s.autoPublishedCount ?? 0 },
              { label: 'المنشورة يدوياً', value: s.manualPublishedCount ?? 0 },
              { label: 'إجمالي المنشور', value: s.published },
              {
                label:
                  (s.lastRunErrorsCount ?? 0) > 0 || (s.lastRunSourcesFailed ?? 0) > 0
                    ? `المهام الفاشلة (أخطاء آخر دورة: ${s.lastRunErrorsCount ?? 0})`
                    : 'المهام الفاشلة',
                value: s.failedCount ?? 0,
                warn:
                  (s.failedCount ?? 0) > 0 ||
                  (s.lastRunErrorsCount ?? 0) > 0 ||
                  (s.lastRunSourcesFailed ?? 0) > 0,
              },
            ].map((stat, idx) => (
              <div
                key={idx}
                className="p-4 border-b border-l border-[var(--border-hairline)] space-y-1"
              >
                <p className="text-[11px] text-ink-muted">{stat.label}</p>
                <p
                  className={`font-extrabold tabular-nums ${
                    stat.small ? 'text-xs leading-snug' : 'text-2xl'
                  } ${stat.warn ? 'text-rose-600 dark:text-rose-400' : 'text-ink'}`}
                >
                  {stat.value}
                </p>
              </div>
            ))}
          </section>

          {/* Primary + Fallback Provider Honest Status Strip */}
          {(() => {
            const m = overview.config.lastRunMetrics;
            const gActive = s.geminiActiveKeys ?? 0;
            const gCooling = s.geminiCooldownKeys ?? 0;
            const gErrors = m?.geminiErrors ?? 0;
            const gProcessed = m?.geminiProcessed ?? 0;
            const cfErrors = m?.cloudflareErrors ?? 0;
            const cfProcessed = m?.cloudflareProcessed ?? 0;
            const cfConfigured = s.cloudflareConfigured;

            const isBusyAi =
              busyKey === 'run-process_ai' ||
              busyKey === 'q-run_process_ai' ||
              busyKey === 'q-run_retry_queue' ||
              busyKey === 'run-full';

            const cfStatusLabel = isBusyAi
              ? 'يعالج'
              : cfConfigured === false
              ? 'غير مهيّأ'
              : cfErrors > 0 && cfProcessed === 0
              ? 'فشل اتصال'
              : cfProcessed > 0 && cfErrors > 0
              ? 'يعمل جزئياً'
              : cfProcessed > 0 && cfErrors === 0
              ? 'يعمل'
              : s.cloudflareLastSuccessAt
              ? 'جاهز (بنجاح سابق)'
              : 'لم يُختبر بعد';
            const cfTone =
              cfStatusLabel === 'يعمل' || cfStatusLabel === 'يعمل جزئياً' || cfStatusLabel === 'جاهز (بنجاح سابق)'
                ? 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                : cfStatusLabel === 'يعالج'
                ? 'border-amber-600/50 text-amber-700 dark:text-amber-300'
                : cfStatusLabel === 'فشل اتصال'
                ? 'border-rose-600/40 text-rose-700 dark:text-rose-400'
                : 'border-[var(--border-hairline)] text-ink-muted';

            const geminiStatusLabel = isBusyAi
              ? 'احتياطي'
              : gCooling > 0 && gActive === 0
              ? 'حصة مستنفدة / تهدئة'
              : gErrors > 0 && gProcessed === 0
              ? 'ينتظر استعادة الخدمة'
              : gProcessed > 0 && gErrors === 0
              ? 'يعمل (احتياطي)'
              : s.geminiLastSuccessAt
              ? 'جاهز (احتياطي — بنجاح سابق)'
              : gActive > 0
              ? 'بانتظار اختبار اتصال فعلي'
              : 'غير مفعّل';
            const geminiTone =
              geminiStatusLabel === 'يعمل (احتياطي)' || geminiStatusLabel === 'جاهز (احتياطي — بنجاح سابق)'
                ? 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                : geminiStatusLabel === 'حصة مستنفدة / تهدئة' || geminiStatusLabel === 'ينتظر استعادة الخدمة'
                ? 'border-rose-600/40 text-rose-700 dark:text-rose-400'
                : 'border-[var(--border-hairline)] text-ink-muted';

            return (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="border border-[var(--border-hairline)] bg-surface p-3.5 flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-ink">Cloudflare Workers AI — المزوّد الأساسي</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      آخر دورة: عولج {cfProcessed} · أخطاء {cfErrors} · الإجمالي المسجّل: {s.cloudflareProcessedTotal ?? cfProcessed}
                    </p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      آخر نجاح فعلي: {s.cloudflareLastSuccessAt ? formatIraqDisplay(s.cloudflareLastSuccessAt) : 'غير مسجّل'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 text-[11px] font-bold border shrink-0 whitespace-nowrap ${cfTone}`}>
                    {cfStatusLabel}
                  </span>
                </div>
                <div className="border border-[var(--border-hairline)] bg-surface p-3.5 flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-ink">Google Gemini — المزوّد الاحتياطي</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      نشطة: {gActive} · قيد التهدئة: {gCooling} · آخر دورة: عولج {gProcessed} · أخطاء {gErrors}
                    </p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      آخر نجاح فعلي: {s.geminiLastSuccessAt ? formatIraqDisplay(s.geminiLastSuccessAt) : 'غير مسجّل'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 text-[11px] font-bold border shrink-0 whitespace-nowrap ${geminiTone}`}>
                    {geminiStatusLabel}
                  </span>
                </div>
              </section>
            );
          })()}

          {/* Honest Queue & Latency Breakdown */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
            {[
              { label: 'بانتظار المعالجة (AI)', value: s.waitingAiCount ?? s.pendingAi },
              { label: 'قيد المعالجة فعلياً', value: s.activelyProcessingCount ?? 0 },
              { label: 'مستعادة من التعليق', value: s.recoveredStuckCount ?? overview.config.lastRunMetrics?.recoveredStuck ?? 0 },
              { label: 'مرفوضة (>24 ساعة)', value: s.rejectedOldCount ?? s.rejectedOld },
              {
                label: 'متوسط زمن المعالجة',
                value:
                  typeof (s.avgProcessingMs ?? overview.config.lastRunMetrics?.avgProcessingMs) === 'number'
                    ? `${Math.round(((s.avgProcessingMs ?? overview.config.lastRunMetrics?.avgProcessingMs) || 0) / 100) / 10} ث`
                    : '—',
              },
              {
                label: 'متوسط زمن النشر',
                value:
                  typeof (s.avgPublishMs ?? overview.config.lastRunMetrics?.avgPublishMs) === 'number'
                    ? `${Math.round(((s.avgPublishMs ?? overview.config.lastRunMetrics?.avgPublishMs) || 0) / 1000)} ث`
                    : '—',
              },
            ].map((cell, idx) => (
              <div key={idx} className="p-2.5 bg-surface border border-[var(--border-hairline)] space-y-0.5">
                <span className="text-ink-muted block">{cell.label}</span>
                <span className="font-bold text-ink tabular-nums text-sm">{cell.value}</span>
              </div>
            ))}
          </section>

          {/* True Failure Reasons Breakdown */}
          {Array.isArray(s.failureReasons) && s.failureReasons.length > 0 && (
            <section className="border border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20 p-3.5 text-xs space-y-1.5">
              <p className="font-bold text-rose-800 dark:text-rose-200">أسباب الفشل الحقيقية في قائمة الانتظار</p>
              <ul className="space-y-1 text-[11px] text-rose-800 dark:text-rose-200">
                {s.failureReasons.map((fr, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2">
                    <span className="truncate">{fr.reason}</span>
                    <span className="font-bold tabular-nums shrink-0">{fr.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Last Cycle Telemetry Report */}
          {overview.config.lastRunMetrics && (
            <section className="border border-[var(--border-hairline)] bg-surface p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-ink">تقرير آخر دورة تشغيل فعلية (بتوقيت بغداد UTC+3)</p>
                <span className="text-[11px] text-ink-muted tabular-nums">
                  {overview.config.lastRunMetrics.at ? formatIraqDisplay(overview.config.lastRunMetrics.at) : '—'}
                  {overview.config.lastRunMetrics.finishedAt
                    ? ` ← ${formatIraqDisplay(overview.config.lastRunMetrics.finishedAt)}`
                    : ''}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px]">
                <div className="p-2 bg-bg border border-[var(--border-hairline)]">
                  <span className="text-ink-muted block">المصادر</span>
                  <span className="font-bold text-ink tabular-nums">
                    {overview.config.lastRunMetrics.sourcesChecked} (نجح {overview.config.lastRunMetrics.sourcesSucceeded ?? Math.max(0, overview.config.lastRunMetrics.sourcesChecked - (overview.config.lastRunMetrics.sourcesFailed ?? 0))} / تعثّر {overview.config.lastRunMetrics.sourcesFailed ?? 0})
                  </span>
                </div>
                <div className="p-2 bg-bg border border-[var(--border-hairline)]">
                  <span className="text-ink-muted block">مكتشف / حديث</span>
                  <span className="font-bold text-ink tabular-nums">
                    {overview.config.lastRunMetrics.discovered} / {overview.config.lastRunMetrics.timeAccepted}
                  </span>
                </div>
                <div className="p-2 bg-bg border border-[var(--border-hairline)]">
                  <span className="text-ink-muted block">مرفوض قديم / مكرر</span>
                  <span className="font-bold text-ink tabular-nums">
                    {overview.config.lastRunMetrics.rejectedOld} / {overview.config.lastRunMetrics.duplicates}
                  </span>
                </div>
                <div className="p-2 bg-bg border border-[var(--border-hairline)]">
                  <span className="text-ink-muted block">معالج (Cloudflare / Gemini)</span>
                  <span className="font-bold text-ink tabular-nums">
                    {overview.config.lastRunMetrics.processed} ({overview.config.lastRunMetrics.cloudflareProcessed ?? 0} / {overview.config.lastRunMetrics.geminiProcessed ?? 0})
                  </span>
                </div>
                <div className="p-2 bg-bg border border-[var(--border-hairline)]">
                  <span className="text-ink-muted block">نُشر / للمراجعة</span>
                  <span className="font-bold text-ink tabular-nums">
                    {overview.config.lastRunMetrics.published} / {overview.config.lastRunMetrics.sentToReview}
                  </span>
                </div>
                <div className="p-2 bg-bg border border-[var(--border-hairline)]">
                  <span className="text-ink-muted block">آخر نجاح حقيقي</span>
                  <span className="font-bold text-ink tabular-nums">
                    {s.lastSuccessAt ? formatIraqDisplay(s.lastSuccessAt) : '—'}
                  </span>
                </div>
              </div>
              {overview.config.lastRunMetrics.errorMessages && overview.config.lastRunMetrics.errorMessages.length > 0 && (
                <div className="p-2.5 border border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20 text-[11px] text-rose-800 dark:text-rose-200 space-y-1">
                  <p className="font-bold">أسباب الفشل في آخر دورة ({overview.config.lastRunMetrics.errors}):</p>
                  <ul className="list-disc pr-4 space-y-0.5">
                    {overview.config.lastRunMetrics.errorMessages.slice(0, 5).map((errMsg, idx) => (
                      <li key={idx}>{errMsg}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Quick Operational Controls */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRunPipeline('ingest_only')}
              disabled={busyKey !== null}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              {busyKey === 'run-ingest_only' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>جلب الأخبار فقط</span>
            </button>
            <button
              type="button"
              onClick={() => void handleQueueAction('run_process_ai')}
              disabled={busyKey !== null}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              {busyKey === 'q-run_process_ai' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>معالجة الأخبار الآن</span>
            </button>
            <button
              type="button"
              onClick={() => void handleQueueAction('publish_ready')}
              disabled={busyKey !== null}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold border border-emerald-600/70 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
            >
              {busyKey === 'q-publish_ready' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>نشر الأخبار الجاهزة</span>
            </button>
            <button
              type="button"
              onClick={() => void handleQueueAction('recover_stuck')}
              disabled={busyKey !== null}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              {busyKey === 'q-recover_stuck' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>استعادة الأخبار العالقة</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('processing')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span>إدارة الأخبار المعلقة ({s.pendingAi})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('covers')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-accent text-accent hover:bg-accent/10 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>إدارة الأغلفة والصور</span>
            </button>
            <Link
              to="/news"
              target="_blank"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-accent hover:underline"
            >
              <span>معاينة صفحة الأخبار العامة</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Latest Published Preview */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
              <h3 className="text-sm font-bold text-ink">أحدث الأخبار المنشورة</h3>
              <button
                type="button"
                onClick={() => setActiveTab('published')}
                className="text-xs font-bold text-accent hover:underline cursor-pointer"
              >
                عرض الكل ({publishedItems.length})
              </button>
            </div>
            {publishedItems.length === 0 ? (
              <p className="text-xs text-ink-muted py-4">
                لا توجد أخبار منشورة حالياً. تأكد من تفعيل المصادر وإعداد مفتاح Gemini أو Cloudflare Workers AI.
              </p>
            ) : (
              <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
                {publishedItems.slice(0, 5).map((item) => renderNewsRow(item, 'published'))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: SOURCES & FETCH */}
      {activeTab === 'sources' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hairline)] p-4 bg-surface">
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-ink">
                المصادر النشطة: {s.activeSources} / {s.totalSources} (سليمة: {s.okSources} · أخطاء: {s.errorSources})
              </p>
              <p className="text-ink-muted">
                يعمل الجلب التلقائي كل {s.schedulerIntervalMinutes || 5} دقيقة بشكل مستقل عن لوحة الإدارة، ولا يتوقف عند فشل مصدر واحد.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleRunPipeline('full')}
                disabled={busyKey !== null}
                className="px-4 py-2 bg-ink text-bg text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                جلب ومعالجة ونشر الآن
              </button>
              <button
                type="button"
                onClick={() => void handleRunPipeline('ingest_only')}
                disabled={busyKey !== null}
                className="px-3.5 py-2 border border-[var(--border-hairline)] text-xs font-bold text-ink hover:border-accent cursor-pointer disabled:opacity-50"
              >
                جلب فقط
              </button>
            </div>
          </div>

          {/* Add New Source */}
          <form
            onSubmit={(e) => void handleAddSource(e)}
            className="border border-[var(--border-hairline)] p-4 bg-surface space-y-3"
          >
            <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-accent" />
              <span>إضافة مصدر RSS جديد</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="text"
                value={newSourceName}
                onChange={(e) => setNewSourceName(e.target.value)}
                placeholder="اسم المصدر"
                required
                className="px-3 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink"
              />
              <input
                type="url"
                dir="ltr"
                value={newSourceUrl}
                onChange={(e) => setNewSourceUrl(e.target.value)}
                placeholder="https://example.com/rss.xml"
                required
                className="lg:col-span-2 px-3 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink"
              />
              <select
                value={newSourceRegion}
                onChange={(e) => setNewSourceRegion(e.target.value as NewsGeoScope)}
                className="px-2.5 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink"
              >
                <option value="iraq">العراق</option>
                <option value="arab">العالم العربي</option>
                <option value="global">دولي</option>
              </select>
              <select
                value={newSourceCategory}
                onChange={(e) => setNewSourceCategory(e.target.value as NewsCategoryId)}
                className="px-2.5 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink"
              >
                {NEWS_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {newSourceRegion !== 'iraq' && (
                <input
                  type="text"
                  value={newSourceCountry}
                  onChange={(e) => setNewSourceCountry(e.target.value)}
                  placeholder="رمز الدولة (مثل EG, SA, GLOBAL)"
                  className="px-3 py-1.5 text-xs bg-bg border border-[var(--border-hairline)] text-ink w-48"
                />
              )}
              <button
                type="submit"
                disabled={addingSource}
                className="px-4 py-2 text-xs font-bold bg-ink text-bg cursor-pointer disabled:opacity-50"
              >
                {addingSource ? 'جارٍ الإضافة...' : 'إضافة المصدر'}
              </button>
            </div>
          </form>

          {/* Sources Table */}
          <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
            {overview.config.sources.map((src) => (
              <div
                key={src.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink">{src.name}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 border ${
                        src.lastStatus === 'ok'
                          ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400'
                          : src.lastStatus === 'error'
                          ? 'border-rose-500/40 text-rose-700 dark:text-rose-400'
                          : 'border-[var(--border-hairline)] text-ink-muted'
                      }`}
                    >
                      {src.lastStatus === 'ok' ? 'يعمل' : src.lastStatus === 'error' ? 'خطأ' : 'غير مفحوص'}
                    </span>
                    {typeof src.lastLatencyMs === 'number' && (
                      <span className="text-[10px] text-ink-muted tabular-nums">{src.lastLatencyMs}ms</span>
                    )}
                    {typeof src.lastAcceptedCount === 'number' && (
                      <span className="text-[10px] text-ink-secondary tabular-nums">
                        مقبول: {src.lastAcceptedCount}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-ink-muted truncate" dir="ltr">
                    {src.url}
                  </p>
                  {src.lastError && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">{src.lastError}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleTestSource(src)}
                    disabled={busyKey === `src-test-${src.id}`}
                    className="px-2.5 py-1.5 text-[11px] font-semibold border border-[var(--border-hairline)] text-accent hover:border-accent cursor-pointer disabled:opacity-50"
                  >
                    {busyKey === `src-test-${src.id}` ? '...' : 'اختبار'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleSource(src)}
                    disabled={busyKey === `src-toggle-${src.id}`}
                    className={`px-2.5 py-1.5 text-[11px] font-bold border cursor-pointer ${
                      src.enabled
                        ? 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-[var(--border-hairline)] text-ink-muted'
                    }`}
                  >
                    {src.enabled ? 'مفعّل' : 'متوقف'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSource(src)}
                    disabled={busyKey === `src-del-${src.id}`}
                    aria-label="حذف المصدر"
                    className="p-1.5 text-ink-muted hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SHARED FILTER BAR for list tabs */}
      {(activeTab === 'discovered' || activeTab === 'ready' || activeTab === 'published' || activeTab === 'rejected') && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالعنوان أو المصدر..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-surface border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-surface border border-[var(--border-hairline)] text-ink sm:w-48"
          >
            <option value="all">جميع التصنيفات</option>
            {NEWS_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.labelAr}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* TAB 3: DISCOVERED */}
      {activeTab === 'discovered' && (
        <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
          {filterList(discoveredItems).length === 0 ? (
            <p className="p-6 text-xs text-ink-muted text-center">لا توجد أخبار مكتشفة مطابقة حالياً.</p>
          ) : (
            filterList(discoveredItems).map((item) => renderNewsRow(item, 'discovered'))
          )}
        </div>
      )}

      {/* TAB 4: PROCESSING */}
      {activeTab === 'processing' && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleQueueAction('run_process_ai')}
              disabled={busyKey !== null}
              className="px-4 py-2 text-xs font-bold bg-ink text-bg cursor-pointer disabled:opacity-50"
            >
              معالجة قائمة الانتظار الآن
            </button>
            <button
              type="button"
              onClick={() => void handleQueueAction('run_retry_queue')}
              disabled={busyKey !== null}
              className="px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              تشغيل إعادة المحاولات
            </button>
            <button
              type="button"
              onClick={() => void handleQueueAction('recover_stuck')}
              disabled={busyKey !== null}
              className="px-3.5 py-2 text-xs font-bold border border-amber-600/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer disabled:opacity-50"
            >
              استعادة المهام العالقة ({processingGroups.stuckJobs.length})
            </button>
            <button
              type="button"
              onClick={() => void handleQueueAction('requeue_failed')}
              disabled={busyKey !== null}
              className="px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              إعادة المهام الفاشلة للطابور ({processingGroups.failedJobs.length})
            </button>
          </div>

          {lastQueueResult && (
            <div
              className={`border p-4 text-xs space-y-2 ${
                !lastQueueResult.ok || (lastQueueResult.failed > 0 && lastQueueResult.succeeded === 0)
                  ? 'border-rose-500/40 bg-rose-500/5 text-rose-900 dark:text-rose-200'
                  : lastQueueResult.failed > 0 || lastQueueResult.skippedLocked
                  ? 'border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">نتيجة آخر إجراء: {lastQueueResult.actionLabel}</p>
                <span className="text-[11px] opacity-80 tabular-nums">
                  {formatIraqDisplay(lastQueueResult.at)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] tabular-nums">
                <div>بدأت معالجتها: <strong>{lastQueueResult.started}</strong></div>
                <div>نجحت: <strong>{lastQueueResult.succeeded}</strong></div>
                <div>فشلت: <strong>{lastQueueResult.failed}</strong></div>
                <div>نُشرت: <strong>{lastQueueResult.published}</strong></div>
                <div>Cloudflare: <strong>{lastQueueResult.cloudflare}</strong></div>
                <div>Gemini: <strong>{lastQueueResult.gemini}</strong></div>
              </div>
              <p className="text-[11px] opacity-90">{lastQueueResult.message}</p>
              {lastQueueResult.errorMessages.length > 0 && (
                <ul className="list-disc pr-5 space-y-0.5 text-[11px]">
                  {lastQueueResult.errorMessages.map((errMsg, idx) => (
                    <li key={idx}>{errMsg}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {[
            { title: 'قيد المعالجة النشطة الآن', items: processingGroups.activelyProcessing },
            { title: 'بانتظار المعالجة الأولية', items: processingGroups.pendingFresh },
            { title: 'في قائمة إعادة المحاولة', items: processingGroups.retryQueue },
            { title: 'مهام عالقة (>3 دقائق دون إكمال)', items: processingGroups.stuckJobs },
            { title: 'مهام متعثرة / فاشلة نهائياً', items: processingGroups.failedJobs },
          ].map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-xs font-bold text-ink flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-accent" />
                <span>
                  {group.title} ({group.items.length})
                </span>
              </h3>
              <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
                {group.items.length === 0 ? (
                  <p className="p-4 text-xs text-ink-muted">لا توجد عناصر في هذه القائمة.</p>
                ) : (
                  group.items.map((item) => renderNewsRow(item, 'processing'))
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* TAB 5: READY TO PUBLISH */}
      {activeTab === 'ready' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">
              الأخبار التي أكملت المعالجة وبانتظار الاعتماد اليدوي أو النشر الجماعي.
            </p>
            <button
              type="button"
              onClick={() => void handleQueueAction('publish_ready')}
              disabled={busyKey !== null || readyItems.length === 0}
              className="px-4 py-2 text-xs font-bold bg-ink text-bg cursor-pointer disabled:opacity-50"
            >
              نشر جميع الأخبار الجاهزة المؤهلة
            </button>
          </div>
          <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
            {filterList(readyItems).length === 0 ? (
              <p className="p-6 text-xs text-ink-muted text-center">
                لا توجد أخبار بانتظار المراجعة اليدوية حالياً.
              </p>
            ) : (
              filterList(readyItems).map((item) => renderNewsRow(item, 'ready'))
            )}
          </div>
        </div>
      )}

      {/* TAB 6: PUBLISHED */}
      {activeTab === 'published' && (
        <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
          {filterList(publishedItems).length === 0 ? (
            <p className="p-6 text-xs text-ink-muted text-center">لا توجد أخبار منشورة مطابقة.</p>
          ) : (
            filterList(publishedItems).map((item) => renderNewsRow(item, 'published'))
          )}
        </div>
      )}

      {/* TAB 7: REJECTED & ARCHIVED */}
      {activeTab === 'rejected' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">
              الأخبار المرفوضة (مثل تجاوز 24 ساعة) أو المؤرشفة دون حذف الأرشيف المنشور.
            </p>
            <button
              type="button"
              onClick={() => void handleRediscoverPolitical()}
              disabled={busyKey === 'rediscover'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>إعادة اكتشاف الأخبار السياسية المرفوضة</span>
            </button>
          </div>
          <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface">
            {filterList(rejectedItems).length === 0 ? (
              <p className="p-6 text-xs text-ink-muted text-center">لا توجد أخبار مرفوضة أو مؤرشفة حالياً.</p>
            ) : (
              filterList(rejectedItems).map((item) => renderNewsRow(item, 'rejected'))
            )}
          </div>
        </div>
      )}

      {/* TAB 8: FULL PRESERVED COVER STUDIO */}
      {activeTab === 'covers' && (
        <div className="border border-[var(--border-hairline)] bg-surface p-3 sm:p-5">
          <NewsCoverStudio
            items={allItems}
            initialItem={coverStudioItem}
            onCoverSaved={() => {
              void loadOverview(true);
            }}
          />
        </div>
      )}

      {/* TAB 9: LOGS & RUN HISTORY */}
      {activeTab === 'logs' && (
        <div className="space-y-6">
          {/* Run History */}
          {(overview.runHistory ?? []).length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-accent" />
                <span>سجل دورات الجلب الأخيرة</span>
              </h3>
              <div className="overflow-x-auto border border-[var(--border-hairline)] bg-surface">
                <table className="w-full text-xs text-right">
                  <thead className="bg-surface-subtle border-b border-[var(--border-hairline)] text-[11px] text-ink-muted">
                    <tr>
                      <th className="p-2.5 font-semibold">الوقت</th>
                      <th className="p-2.5 font-semibold">النوع</th>
                      <th className="p-2.5 font-semibold">المصادر</th>
                      <th className="p-2.5 font-semibold">مكتشف</th>
                      <th className="p-2.5 font-semibold">مقبول &lt;24س</th>
                      <th className="p-2.5 font-semibold">مرفوض قديم</th>
                      <th className="p-2.5 font-semibold">معالج</th>
                      <th className="p-2.5 font-semibold">منشور</th>
                      <th className="p-2.5 font-semibold">أخطاء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] tabular-nums">
                    {(overview.runHistory ?? []).slice(0, 15).map((r) => (
                      <tr key={r.id}>
                        <td className="p-2.5 whitespace-nowrap">{formatIraqDisplay(r.at)}</td>
                        <td className="p-2.5">{TRIGGER_LABELS[r.trigger] || r.trigger}</td>
                        <td className="p-2.5">{r.sourcesChecked}</td>
                        <td className="p-2.5">{r.discovered}</td>
                        <td className="p-2.5 font-semibold text-emerald-700 dark:text-emerald-400">
                          {r.timeAccepted}
                        </td>
                        <td className="p-2.5">{r.rejectedOld}</td>
                        <td className="p-2.5">{r.processed}</td>
                        <td className="p-2.5 font-bold text-ink">{r.published}</td>
                        <td
                          className={`p-2.5 font-bold ${
                            r.errors > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink-muted'
                          }`}
                        >
                          {r.errors}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Event Logs */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">سجل العمليات والأخطاء التفصيلي</h3>
              <div className="flex border border-[var(--border-hairline)]">
                {(['all', 'error', 'warning', 'info'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLogLevelFilter(lvl)}
                    className={`px-3 py-1 text-[11px] font-bold cursor-pointer ${
                      logLevelFilter === lvl ? 'bg-ink text-bg' : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {lvl === 'all' ? 'الكل' : lvl === 'error' ? 'أخطاء' : lvl === 'warning' ? 'تحذيرات' : 'معلومات'}
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] bg-surface max-h-[520px] overflow-y-auto">
              {filteredLogs.length === 0 ? (
                <p className="p-6 text-xs text-ink-muted text-center">لا توجد سجلات مطابقة.</p>
              ) : (
                filteredLogs.map((log) => (
                  <div key={log.id} className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 border ${
                            log.level === 'error'
                              ? 'border-rose-500/40 text-rose-700 dark:text-rose-400'
                              : log.level === 'warning'
                              ? 'border-amber-500/40 text-amber-700 dark:text-amber-400'
                              : 'border-[var(--border-hairline)] text-ink-muted'
                          }`}
                        >
                          {LOG_STAGE_LABELS[log.stage] || log.stage}
                        </span>
                        {log.sourceName && <span className="font-bold text-ink">{log.sourceName}</span>}
                      </div>
                      <p className="text-ink leading-relaxed">{log.message}</p>
                      {log.autoAction && <p className="text-[11px] text-ink-muted">{log.autoAction}</p>}
                    </div>
                    <span className="text-[10px] text-ink-muted shrink-0 tabular-nums">
                      {formatIraqDisplay(log.at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 10: SETTINGS & AI KEYS */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="border border-[var(--border-hairline)] bg-surface p-5 space-y-5"
          >
            <h3 className="text-sm font-bold text-ink border-b border-[var(--border-hairline)] pb-2.5">
              إعدادات التشغيل والنشر على مدار 24 ساعة
            </h3>

            {/* Auto vs Manual Publish Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAutoPublishDraft(true)}
                className={`p-3.5 text-right border cursor-pointer space-y-1 ${
                  autoPublishDraft ? 'border-accent bg-accent/5' : 'border-[var(--border-hairline)]'
                }`}
              >
                <p className="text-xs font-extrabold text-ink">وضع النشر التلقائي</p>
                <p className="text-[11px] text-ink-muted">
                  يجلب الأخبار الحديثة ويعالجها وينشر الأخبار المؤهلة تلقائياً على الموقع.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setAutoPublishDraft(false)}
                className={`p-3.5 text-right border cursor-pointer space-y-1 ${
                  !autoPublishDraft ? 'border-accent bg-accent/5' : 'border-[var(--border-hairline)]'
                }`}
              >
                <p className="text-xs font-extrabold text-ink">وضع النشر اليدوي</p>
                <p className="text-[11px] text-ink-muted">
                  يجلب ويعالج الأخبار تلقائياً، ثم يترك قرار النشر النهائي للمحرر.
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={engineEnabledDraft}
                  onChange={(e) => setEngineEnabledDraft(e.target.checked)}
                />
                <span>تفعيل محرك غرفة الأخبار</span>
              </label>
              <label className="flex items-center gap-2 font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={schedulerEnabledDraft}
                  onChange={(e) => setSchedulerEnabledDraft(e.target.checked)}
                />
                <span>تشغيل الجدولة التلقائية بالخادم (24/7)</span>
              </label>
              <label className="flex items-center gap-2 font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireReviewForSensitive}
                  onChange={(e) => setRequireReviewForSensitive(e.target.checked)}
                />
                <span>مراجعة الأخبار الحساسة قبل النشر</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1">
                <label className="text-ink-muted block">فترة الجلب التلقائي (دقيقة)</label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value) || 5)}
                  className="w-full px-3 py-2 bg-bg border border-[var(--border-hairline)] text-ink"
                />
              </div>
              <div className="space-y-1">
                <label className="text-ink-muted block">الحد الأقصى للمعالجة بكل دورة</label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={maxItemsPerRun}
                  onChange={(e) => setMaxItemsPerRun(Number(e.target.value) || 12)}
                  className="w-full px-3 py-2 bg-bg border border-[var(--border-hairline)] text-ink"
                />
              </div>
              <div className="space-y-1">
                <label className="text-ink-muted block">السقف اليومي للنشر (0 = بلا حد)</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={dailyPublishCap}
                  onChange={(e) => setDailyPublishCap(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-bg border border-[var(--border-hairline)] text-ink"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <p className="text-ink-muted font-semibold">التصنيفات المسموح بنشرها تلقائياً:</p>
              <div className="flex flex-wrap gap-2">
                {NEWS_CATEGORIES.map((cat) => {
                  const checked = allowedAutoCats.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 border cursor-pointer ${
                        checked ? 'border-accent bg-accent/5 text-ink font-semibold' : 'border-[var(--border-hairline)] text-ink-muted'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setAllowedAutoCats((prev) =>
                            prev.includes(cat.id)
                              ? prev.filter((id) => id !== cat.id)
                              : [...prev, cat.id]
                          )
                        }
                      />
                      <span>{cat.labelAr}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[var(--border-hairline)] pt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-ink-muted">
                قاعدة الحداثة الإلزامية مفعّلة دائماً: تُقبل فقط الأخبار المنشورة خلال آخر 24 ساعة من وقت المصدر الأصلي.
              </p>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-ink text-bg text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>حفظ الإعدادات</span>
              </button>
            </div>
          </form>

          {/* Gemini Multi-Key Pool */}
          <section className="border border-[var(--border-hairline)] bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-accent" />
                <span>مفاتيح Gemini لغرفة الأخبار (التبديل التلقائي)</span>
              </h3>
              <button
                type="button"
                onClick={() => void handleTestGeminiChain()}
                disabled={busyKey === 'ai-chain-test'}
                className="text-xs font-bold text-accent hover:underline cursor-pointer disabled:opacity-50"
              >
                {busyKey === 'ai-chain-test' ? 'جارٍ الاختبار...' : 'اختبار السلسلة'}
              </button>
            </div>

            {loadingAi ? (
              <p className="text-xs text-ink-muted">جارٍ تحميل المفاتيح...</p>
            ) : (
              <>
                {aiConfig && aiConfig.keys.length > 0 ? (
                  <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)]">
                    {aiConfig.keys.map((k) => (
                      <li key={k.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-ink">{k.label}</span>
                            <span className="font-mono text-ink-muted">{k.maskedKey}</span>
                            {k.isPrimary && <span className="text-[10px] font-bold text-accent">أساسي</span>}
                            <span className="text-[10px] text-ink-muted">({k.status})</span>
                          </div>
                          {k.lastError && <p className="text-[11px] text-rose-600">{k.lastError}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleTestSingleKey(k.id)}
                            disabled={testingKeyId === k.id}
                            className="text-[11px] text-accent hover:underline cursor-pointer"
                          >
                            {testingKeyId === k.id ? '...' : 'اختبار'}
                          </button>
                          {!k.isPrimary && (
                            <button
                              type="button"
                              onClick={async () => {
                                const updated = await setPrimaryNewsAiKey(k.id);
                                setAiConfig(updated);
                                toast('تم تعيين المفتاح كأساسي.', 'success');
                              }}
                              className="text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                            >
                              تعيين أساسي
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const updated = await updateNewsAiKey(k.id, { enabled: !k.enabled });
                              setAiConfig(updated);
                            }}
                            className="text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            {k.enabled ? 'تعطيل' : 'تفعيل'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const updated = await deleteNewsAiKeyById(k.id);
                              setAiConfig(updated);
                              toast('تم حذف المفتاح.', 'success');
                              void loadOverview(true);
                            }}
                            className="text-ink-muted hover:text-rose-600 cursor-pointer"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-ink-muted">
                    {aiConfig?.hasKey
                      ? `مفتاح مفعّل من بيئة الخادم (${aiConfig.maskedKey || aiConfig.keySource}).`
                      : 'لا توجد مفاتيح Gemini محفوظة بعد.'}
                  </p>
                )}

                <form onSubmit={(e) => void handleAddGeminiKey(e)} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.target.value)}
                    placeholder="اسم المفتاح"
                    className="sm:w-44 px-3 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink"
                  />
                  <input
                    type="password"
                    value={newKeyValue}
                    onChange={(e) => setNewKeyValue(e.target.value)}
                    placeholder="أدخل مفتاح Gemini API"
                    className="flex-1 px-3 py-2 text-xs bg-bg border border-[var(--border-hairline)] text-ink"
                  />
                  <button
                    type="submit"
                    disabled={addingKey || !newKeyValue.trim()}
                    className="px-4 py-2 text-xs font-bold bg-ink text-bg cursor-pointer disabled:opacity-50"
                  >
                    إضافة مفتاح
                  </button>
                </form>
              </>
            )}
          </section>

        </div>
      )}

      {/* Full Editorial Editor Modal */}
      {editingItem && (
        <NewsFullEditorModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={async (msg) => {
            if (msg) toast(msg, 'success');
            await loadOverview(true);
          }}
          onOpenCoverStudio={(it) => openCoverStudioForItem(it)}
        />
      )}
    </div>
  );
}
