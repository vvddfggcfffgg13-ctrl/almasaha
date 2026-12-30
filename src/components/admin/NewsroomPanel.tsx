import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Globe,
  History,
  KeyRound,
  Loader2,
  Newspaper,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Save,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Undo2,
  X,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  addNewsAiKey,
  archiveOldNewsItems,
  deleteNewsAiApiKey,
  deleteNewsAiKeyById,
  fetchNewsAdminOverview,
  fetchNewsAiConfig,
  handoffNewsItemToDraft,
  performNewsItemAction,
  performNewsQueueAction,
  rediscoverRejectedPoliticalNews,
  reorderNewsAiKeys,
  runNewsMediaBackfillNow,
  runNewsPipelineNow,
  saveNewsAdminConfig,
  saveNewsAiSettings,
  setPrimaryNewsAiKey,
  testNewsAiConnection,
  testNewsAiKey,
  testNewsRssSource,
  triggerNewsArchiveRestore,
  updateNewsAiKey,
  updateNewsSchedulerTask,
} from '../../services/newsService';
import {
  CATALOG_SUMMARY_STATS,
  formatIraqDisplay,
  getCountryNameAr,
  getNewsCategoryLabel,
  getNewsSubcategoryLabel,
  IRAQ_GOVERNORATES,
  NEWS_CATEGORIES,
  NEWS_COUNTRIES,
  NEWS_SCOPE_PRESETS,
  type NewsAdminOverview,
  type NewsAiConfigResponse,
  type NewsApiKeyStatus,
  type NewsCategoryId,
  type NewsConfig,
  type NewsGeoScope,
  type NewsItem,
  type NewsRssSource,
  type NewsSchedulerTaskId,
} from '../../lib/newsTypes';
import { formatArabicDate } from '../../lib/utils';
import { NewsEditorialCover } from '../news/NewsEditorialCover';
import { NewsCoverStudio } from './NewsCoverStudio';
import { NewsOpenRouterSettingsCard } from './NewsOpenRouterSettingsCard';

type NewsroomTab =
  | 'overview'
  | 'coverage'
  | 'sources'
  | 'gemini'
  | 'items'
  | 'covers'
  | 'automation';

function getKeyStatusBadge(status: NewsApiKeyStatus): { label: string; cls: string } {
  switch (status) {
    case 'active':
      return { label: 'نشط', cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' };
    case 'invalid':
      return { label: 'غير صالح (401/403)', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30' };
    case 'quota_exceeded':
      return { label: 'تهدئة حصة (429)', cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30' };
    case 'cooldown':
      return { label: 'تهدئة مؤقتة (5xx)', cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30' };
    case 'error':
      return { label: 'خطأ مؤقت', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30' };
    default:
      return { label: 'غير مختبر', cls: 'bg-surface-subtle text-ink-muted border-transparent' };
  }
}

function getVerificationBadge(src: NewsRssSource): { label: string; cls: string } {
  switch (src.verificationStatus) {
    case 'verified_ok':
      return { label: 'RSS موثّق', cls: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' };
    case 'blocked_html':
      return { label: 'محجوب/HTML', cls: 'text-amber-700 dark:text-amber-400 bg-amber-500/10' };
    case 'api_required':
      return { label: 'يتطلب API', cls: 'text-sky-700 dark:text-sky-400 bg-sky-500/10' };
    default:
      return { label: 'غير مختبر', cls: 'text-ink-muted bg-surface-subtle' };
  }
}

export function NewsroomPanel() {
  const { toast } = useToast();
  const [tab, setTab] = useState<NewsroomTab>('overview');
  const [overview, setOverview] = useState<NewsAdminOverview | null>(null);
  const [config, setConfig] = useState<NewsConfig | null>(null);
  const [aiCfg, setAiCfg] = useState<NewsAiConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [backfillingMedia, setBackfillingMedia] = useState(false);
  const [rediscoveringPolitical, setRediscoveringPolitical] = useState(false);
  const [archiveActionBusy, setArchiveActionBusy] = useState<string | null>(null);
  const [queueActionBusy, setQueueActionBusy] = useState<string | null>(null);
  const [updatingSchedulerId, setUpdatingSchedulerId] = useState<NewsSchedulerTaskId | null>(null);
  const [testingSourceId, setTestingSourceId] = useState<string | null>(null);
  const [archiveDays, setArchiveDays] = useState(30);
  const [itemsFilter, setItemsFilter] = useState<'published' | 'review' | 'pending_ai' | 'rejected' | 'archived'>('review');
  const [coverInitialItem, setCoverInitialItem] = useState<NewsItem | null>(null);

  // Source filter & add state
  const [srcQuery, setSrcQuery] = useState('');
  const [srcRegionFilter, setSrcRegionFilter] = useState<'all' | NewsGeoScope>('all');
  const [srcVerifyFilter, setSrcVerifyFilter] = useState<'all' | 'verified_ok' | 'blocked_html' | 'api_required'>('all');
  const [newSrcName, setNewSrcName] = useState('');
  const [newSrcUrl, setNewSrcUrl] = useState('');
  const [newSrcCountry, setNewSrcCountry] = useState('IQ');
  const [newSrcRegion, setNewSrcRegion] = useState<NewsGeoScope>('iraq');
  const [newSrcPriority, setNewSrcPriority] = useState(1);
  const [newSrcCats, setNewSrcCats] = useState<NewsCategoryId[]>(['politics', 'economy', 'culture', 'society']);

  // Multi-key Gemini pool state
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyInput, setNewKeyInput] = useState('');
  const [newKeyPrimary, setNewKeyPrimary] = useState(false);
  const [geminiModel, setGeminiModel] = useState('gemini-helium');
  const [geminiEnabled, setGeminiEnabled] = useState(true);
  const [autoFailover, setAutoFailover] = useState(true);
  const [preferPrimary, setPreferPrimary] = useState(true);
  const [testingGemini, setTestingGemini] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [savingGemini, setSavingGemini] = useState(false);
  const [retryingQueue, setRetryingQueue] = useState(false);
  const [lastManualRunReport, setLastManualRunReport] = useState<{
    at: string;
    ok: boolean;
    message: string;
    sourcesChecked: number;
    sourcesSucceeded?: number;
    sourcesFailed?: number;
    discovered: number;
    timeAccepted: number;
    rejectedOld: number;
    rejectedNoDate: number;
    duplicatesSkipped: number;
    queuedForAi?: number;
    processed: number;
    coversPrepared?: number;
    coverErrors?: number;
    published: number;
    sentToReview: number;
    pendingAi: number;
    errors: number;
    errorMessages?: string[];
  } | null>(null);

  // Full editorial item edit modal & revisions viewer
  const [editingItem, setEditingItem] = useState<NewsItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editCat, setEditCat] = useState<NewsCategoryId>('culture');
  const [editSub, setEditSub] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editImageAlt, setEditImageAlt] = useState('');
  const [editImageSource, setEditImageSource] = useState('');
  const [editImageIllustrative, setEditImageIllustrative] = useState(false);
  const [editBreaking, setEditBreaking] = useState(false);
  const [revisionItem, setRevisionItem] = useState<NewsItem | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, ai] = await Promise.all([
        fetchNewsAdminOverview(),
        fetchNewsAiConfig(),
      ]);
      setOverview(ov);
      setConfig(structuredClone(ov.config));
      setAiCfg(ai);
      setGeminiModel(ai.model);
      setGeminiEnabled(ai.enabled);
      setAutoFailover(ai.autoFailoverEnabled !== false);
      setPreferPrimary(ai.preferPrimary !== false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل بيانات غرفة الأخبار.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async (nextCfg?: NewsConfig) => {
    const target = nextCfg ?? config;
    if (!target) return;
    setSaving(true);
    try {
      const saved = await saveNewsAdminConfig(target);
      setConfig(structuredClone(saved));
      toast('تم حفظ إعدادات غرفة الأخبار وتطبيقها على الأخبار القادمة.', 'success');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ إعدادات غرفة الأخبار.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunPipeline = async (
    mode: 'full' | 'ingest_only' | 'process_ai' | 'retry_queue' | 'publish_ready' = 'full'
  ) => {
    if (mode === 'retry_queue') setRetryingQueue(true);
    else setRunningPipeline(true);
    try {
      const res = await runNewsPipelineNow({ mode, forceRetryAll: mode === 'retry_queue' });
      setLastManualRunReport({
        at: new Date().toISOString(),
        ok: Boolean(res.ok),
        message: res.message,
        sourcesChecked: res.sourcesChecked,
        sourcesSucceeded: res.sourcesSucceeded,
        sourcesFailed: res.sourcesFailed,
        discovered: res.discovered,
        timeAccepted: res.timeAccepted,
        rejectedOld: res.rejectedOld,
        rejectedNoDate: res.rejectedNoDate,
        duplicatesSkipped: res.duplicatesSkipped,
        queuedForAi: res.queuedForAi,
        processed: res.processed,
        coversPrepared: res.coversPrepared,
        coverErrors: res.coverErrors,
        published: res.published,
        sentToReview: res.sentToReview,
        pendingAi: res.pendingAi,
        errors: res.errors,
        errorMessages: res.errorMessages,
      });
      if (!res.ok) {
        toast(res.message || 'فشلت دورة جلب الأخبار.', 'error');
      } else if (res.skippedLocked) {
        toast(res.message, 'info');
      } else if (res.errors > 0) {
        toast(res.message, 'info');
      } else {
        toast(res.message, 'success');
      }
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تشغيل دورة الأخبار.', 'error');
    } finally {
      setRunningPipeline(false);
      setRetryingQueue(false);
    }
  };

  const handleTestSource = async (source: NewsRssSource) => {
    setTestingSourceId(source.id);
    try {
      const res = await testNewsRssSource({ url: source.url, sourceId: source.id });
      if (res.ok) {
        toast(`اتصال ناجح بـ «${source.name}» (${res.itemCount} خبر · ${res.latencyMs}ms).`, 'success');
      } else {
        toast(`فشل اختبار «${source.name}»: ${res.error || 'خطأ في الاتصال'}`, 'error');
      }
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار المصدر.', 'error');
    } finally {
      setTestingSourceId(null);
    }
  };

  const handleAddSource = () => {
    if (!config) return;
    if (!newSrcName.trim() || !newSrcUrl.trim()) {
      toast('أدخل اسم المصدر ورابط RSS أولاً.', 'error');
      return;
    }
    const added: NewsRssSource = {
      id: `rss-${Date.now().toString(36)}`,
      name: newSrcName.trim(),
      url: newSrcUrl.trim(),
      countryCode: newSrcRegion === 'global' ? 'GLOBAL' : newSrcCountry,
      region: newSrcRegion,
      priority: newSrcPriority,
      feedType: 'rss',
      verificationStatus: 'untested',
      categories: newSrcCats.length > 0 ? newSrcCats : ['society'],
      enabled: true,
      excluded: false,
      lastFetchedAt: null,
      lastStatus: 'untested',
      lastError: null,
      lastItemCount: 0,
      lastLatencyMs: null,
    };
    const next = { ...config, sources: [added, ...config.sources] };
    setConfig(next);
    setNewSrcName('');
    setNewSrcUrl('');
    toast('تمت إضافة المصدر للمسودة. اضغط حفظ المصادر لتثبيته.', 'info');
  };

  const handleBulkToggleVerified = (enable: boolean) => {
    if (!config) return;
    const nextSources = config.sources.map((s) =>
      s.verificationStatus === 'verified_ok' ? { ...s, enabled: enable, excluded: false } : s
    );
    setConfig({ ...config, sources: nextSources });
    toast(enable ? 'تم تفعيل جميع المصادر الموثّقة في المسودة. اضغط حفظ المصادر.' : 'تم تعطيل المصادر في المسودة.', 'info');
  };

  const handleAddKey = async () => {
    const cleanedKey = newKeyInput.trim().replace(/^["']+|["']+$/g, '').trim();
    if (!cleanedKey) {
      toast('أدخل مفتاح Google Gemini أولاً.', 'error');
      return;
    }
    if (/\s/.test(cleanedKey) || cleanedKey.length < 15) {
      toast('مفتاح Google Gemini غير صالح أو قصير جداً. انسخ المفتاح وحده كاملاً.', 'error');
      return;
    }
    setSavingGemini(true);
    try {
      const saved = await addNewsAiKey({
        label: newKeyLabel.trim() || `مفتاح ${(aiCfg?.keys?.length ?? 0) + 1}`,
        apiKey: cleanedKey,
        makePrimary: newKeyPrimary || (aiCfg?.keys?.length ?? 0) === 0,
      });
      setAiCfg(saved);
      setNewKeyInput('');
      setNewKeyLabel('');
      setNewKeyPrimary(false);
      toast('تمت إضافة المفتاح المشفّر بنجاح إلى مجموعة مفاتيح الأخبار.', 'success');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إضافة المفتاح.', 'error');
    } finally {
      setSavingGemini(false);
    }
  };

  const handleSetPrimaryKeySafe = async (keyId: string) => {
    try {
      const updated = await setPrimaryNewsAiKey(keyId);
      setAiCfg(updated);
      toast('تم تعيين المفتاح كأساسي بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تعيين المفتاح الأساسي.', 'error');
    }
  };

  const handleToggleKeySafe = async (keyId: string, enabled: boolean) => {
    try {
      const updated = await updateNewsAiKey(keyId, { enabled });
      setAiCfg(updated);
      toast(enabled ? 'تم تفعيل المفتاح.' : 'تم تعطيل المفتاح.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة المفتاح.', 'error');
    }
  };

  const handleDeleteKeySafe = async (keyId: string) => {
    try {
      const updated = await deleteNewsAiKeyById(keyId);
      setAiCfg(updated);
      toast('تم حذف المفتاح من الخزنة.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف المفتاح.', 'error');
    }
  };

  const handleSaveGeminiPolicy = async () => {
    setSavingGemini(true);
    try {
      const saved = await saveNewsAiSettings({
        model: geminiModel,
        enabled: geminiEnabled,
        autoFailoverEnabled: autoFailover,
        preferPrimary,
      });
      setAiCfg(saved);
      toast('تم حفظ سياسة التبديل التلقائي والنموذج بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.', 'error');
    } finally {
      setSavingGemini(false);
    }
  };

  const handleTestKey = async (keyId: string) => {
    setTestingKeyId(keyId);
    try {
      const res = await testNewsAiKey(keyId);
      if (res.config) setAiCfg(res.config);
      if (res.ok) {
        toast(`المفتاح يعمل بنجاح (${res.model} · ${res.latencyMs}ms).`, 'success');
      } else {
        toast(`فشل اختبار المفتاح: ${res.error || 'خطأ في الاتصال'}`, 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار المفتاح.', 'error');
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleTestAllKeys = async () => {
    setTestingGemini(true);
    try {
      const res = await testNewsAiConnection();
      if (res.config) setAiCfg(res.config);
      if (res.ok) {
        toast(
          `اتصال Gemini ناجح (${res.model}${res.keyFailoverUsed ? ` · عبر ${res.usedKeyLabel}` : ''} · ${res.latencyMs}ms).`,
          'success'
        );
      } else {
        toast(`فشل الاتصال: ${res.error || 'تحقق من المفاتيح'}`, 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار الاتصال.', 'error');
    } finally {
      setTestingGemini(false);
    }
  };

  const handleReorderKey = async (index: number, dir: -1 | 1) => {
    if (!aiCfg) return;
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= aiCfg.keys.length) return;
    const ids = aiCfg.keys.map((k) => k.id);
    [ids[index], ids[targetIdx]] = [ids[targetIdx], ids[index]];
    try {
      const updated = await reorderNewsAiKeys(ids);
      setAiCfg(updated);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إعادة ترتيب المفاتيح.', 'error');
    }
  };

  const handleDeleteAllKeys = async () => {
    try {
      const next = await deleteNewsAiApiKey();
      setAiCfg(next);
      toast('تم حذف جميع المفاتيح المحفوظة في الخزنة.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر الحذف.', 'error');
    }
  };

  const openEditModal = (item: NewsItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditSummary(item.summary);
    setEditBody(item.body);
    setEditCat(item.category);
    setEditSub(item.subcategory || '');
    setEditImageUrl(item.imageUrl || '');
    setEditImageAlt(item.imageAlt || '');
    setEditImageSource(item.imageSourceName || '');
    setEditImageIllustrative(Boolean(item.imageIsIllustrative));
    setEditBreaking(Boolean(item.isBreaking));
  };

  const handleSaveItemEdit = async () => {
    if (!editingItem) return;
    try {
      await performNewsItemAction(editingItem.id, 'edit', {
        title: editTitle.trim(),
        summary: editSummary.trim(),
        body: editBody.trim(),
        category: editCat,
        subcategory: editSub || null,
        imageUrl: editImageUrl.trim() || null,
        imageAlt: editImageAlt.trim() || null,
        imageSourceName: editImageSource.trim() || null,
        imageIsIllustrative: editImageIllustrative,
        isBreaking: editBreaking,
      });
      setEditingItem(null);
      toast('تم حفظ تعديلات الخبر وتسجيلها في سجل التعديلات.', 'success');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ التعديل.', 'error');
    }
  };

  const handleItemAction = async (
    itemId: string,
    action: 'publish' | 'unpublish' | 'reject' | 'archive' | 'retry_ai' | 'reprocess' | 'delete'
  ) => {
    try {
      await performNewsItemAction(itemId, action);
      toast('تم تنفيذ الإجراء بنجاح.', 'success');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ الإجراء.', 'error');
    }
  };

  const handleArchiveOld = async () => {
    try {
      const count = await archiveOldNewsItems(archiveDays);
      toast(
        count > 0
          ? `تمت أرشفة ${count} خبر أقدم من ${archiveDays} يوماً.`
          : 'لا توجد أخبار منشورة أقدم من المدة المحددة.',
        'info'
      );
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّرت أرشفة الأخبار.', 'error');
    }
  };

  const filteredSources = useMemo(() => {
    if (!config) return [];
    const q = srcQuery.trim().toLowerCase();
    return config.sources.filter((s) => {
      if (srcRegionFilter !== 'all' && s.region !== srcRegionFilter) return false;
      if (srcVerifyFilter !== 'all' && s.verificationStatus !== srcVerifyFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.url.toLowerCase().includes(q) &&
        !s.countryCode.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [config, srcQuery, srcRegionFilter, srcVerifyFilter]);

  if (loading && !overview) {
    return (
      <div className="ios-card p-12 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
        <Loader2 className="w-5 h-5 animate-spin text-accent" />
        <span>جارٍ تحميل غرفة أخبار المساحة...</span>
      </div>
    );
  }

  if (!config || !overview) {
    return (
      <div className="ios-card p-8 text-center space-y-3">
        <p className="text-sm text-ink-muted">تعذّر تحميل بيانات غرفة الأخبار.</p>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="ios-tap h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const allItemsByFilter: NewsItem[] =
    itemsFilter === 'published'
      ? overview.publishedItems
      : overview.queueItems.filter((i) => i.status === itemsFilter);

  const toggleScope = (scope: NewsGeoScope) => {
    const has = config.coverage.scopes.includes(scope);
    const nextScopes = has
      ? config.coverage.scopes.filter((s) => s !== scope)
      : [...config.coverage.scopes, scope];
    if (nextScopes.length === 0) return;
    setConfig({ ...config, coverage: { ...config.coverage, scopes: nextScopes } });
  };

  const toggleListItem = <T extends string>(list: T[], val: T): T[] =>
    list.includes(val) ? list.filter((x) => x !== val) : [...list, val];

  const healthyKeysCount =
    aiCfg?.keys?.filter((k) => k.enabled && k.status !== 'invalid').length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="ios-card-lg p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
            <Newspaper className="w-4 h-4" />
            <span>ALMASAHA NEWSROOM · نظام صحفي مستقل</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-ink">غرفة أخبار المساحة</h2>
          <p className="text-xs sm:text-sm text-ink-muted">
            جلب متعدد المصادر، تدوير وتبديل تلقائي لمفاتيح Gemini، استوديو أغلفة الأخبار، وجدولة خادم محمية بقفل منع التداخل.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/news"
            className="ios-tap h-9 px-3.5 rounded-xl bg-surface hairline text-xs font-semibold text-ink hover:text-accent inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>فتح غرفة الأخبار</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleRunPipeline('retry_queue')}
            disabled={retryingQueue || overview.stats.pendingAi === 0}
            className="ios-tap h-9 px-3.5 rounded-xl bg-surface hairline text-xs font-semibold text-ink hover:text-accent inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {retryingQueue ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>معالجة الانتظار ({overview.stats.pendingAi})</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRunPipeline('full')}
            disabled={runningPipeline}
            className="ios-tap h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shadow-sm"
          >
            {runningPipeline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>جلب ومعالجة الآن</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'overview', label: 'نظرة عامة', icon: Activity },
            { id: 'coverage', label: 'النطاق والدول', icon: Globe },
            { id: 'sources', label: `مصادر الأخبار (${config.sources.length})`, icon: Rss },
            { id: 'gemini', label: `مفاتيح Gemini (${aiCfg?.keys?.length ?? 0})`, icon: KeyRound },
            { id: 'items', label: `الأخبار والمراجعة (${overview.stats.review + overview.stats.pendingAi})`, icon: Newspaper },
            { id: 'covers', label: 'استوديو الأغلفة', icon: Palette },
            { id: 'automation', label: 'الجدولة والسجل', icon: Clock },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`ios-tap shrink-0 h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === id
                ? 'bg-accent text-white shadow-sm'
                : 'bg-surface hairline text-ink-secondary hover:text-ink'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">منشور اليوم</p>
              <p className="text-xl font-bold text-accent tabular-nums">{overview.stats.todayPublished}</p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">إجمالي المنشور</p>
              <p className="text-xl font-bold text-ink tabular-nums">{overview.stats.published}</p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">أخبار عاجلة</p>
              <p className="text-xl font-bold text-rose-600 tabular-nums">{overview.stats.breakingCount}</p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">العراق / عربي / دولي</p>
              <p className="text-sm font-bold text-ink tabular-nums">
                {overview.stats.iraqCount} / {overview.stats.arabCount} / {overview.stats.globalCount}
              </p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">مفاتيح Gemini الجاهزة</p>
              <p className={`text-sm font-bold ${healthyKeysCount > 0 || aiCfg?.hasKey ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
                {aiCfg?.keys?.length ? `${healthyKeysCount} / ${aiCfg.keys.length} مفعّل` : aiCfg?.hasKey ? 'متغير خادم' : 'غير مضاف'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">قيد المراجعة</p>
              <p className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">{overview.stats.review}</p>
            </div>
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">انتظار المعالجة</p>
              <p className="text-lg font-bold text-ink tabular-nums">{overview.stats.pendingAi}</p>
            </div>
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">مصادر سليمة / أخطاء</p>
              <p className="text-sm font-bold tabular-nums">
                <span className="text-emerald-600">{overview.stats.okSources}</span> /{' '}
                <span className="text-rose-600">{overview.stats.errorSources}</span>
              </p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">الجدولة التلقائية / القفل</p>
              <p className="text-xs font-bold text-ink mt-1">
                {overview.stats.schedulerRunning
                  ? `تلقائي كل ${overview.stats.schedulerIntervalMinutes ?? 12} د`
                  : 'يدوي فقط'}{' '}
                · {overview.stats.pipelineLocked ? 'جاري التنفيذ' : 'جاهز'}
              </p>
              {overview.stats.pipelineLocked && overview.stats.lockOwner && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400">
                  القفل: {overview.stats.lockOwner}
                  {overview.stats.lockExpiresAt ? ` (حتى ${formatIraqDisplay(overview.stats.lockExpiresAt)})` : ''}
                </p>
              )}
              {(overview.stats.cooldownSources ?? 0) > 0 && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400">
                  مصادر في تهدئة مؤقتة: {overview.stats.cooldownSources}
                </p>
              )}
              <p className="text-[10px] text-ink-secondary">
                Gemini: {overview.stats.geminiHealthy ? 'متاح' : 'متعثر / بلا مفتاح نشط'}
                {typeof overview.stats.geminiActiveKeys === 'number'
                  ? ` (${overview.stats.geminiActiveKeys} نشط · ${overview.stats.geminiCooldownKeys ?? 0} تهدئة)`
                  : ''}
              </p>
              {overview.stats.lastAutoRunAt && (
                <p className="text-[10px] text-ink-muted">
                  آخر دورة: {formatIraqDisplay(overview.stats.lastAutoRunAt)}
                </p>
              )}
              {overview.stats.nextScheduledRunAt && overview.stats.schedulerRunning && (
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  التالية: {formatIraqDisplay(overview.stats.nextScheduledRunAt)}
                </p>
              )}
              {(typeof overview.stats.coversPreparedLastRun === 'number' ||
                (overview.stats.coverErrorsLastRun ?? 0) > 0) && (
                <p className="text-[10px] text-ink-secondary">
                  أغلفة آخر دورة: {overview.stats.coversPreparedLastRun ?? 0}
                  {(overview.stats.coverErrorsLastRun ?? 0) > 0 ? (
                    <span className="text-rose-600"> · أخطاء غلاف: {overview.stats.coverErrorsLastRun}</span>
                  ) : null}
                </p>
              )}
            </div>
          </div>

          {/* Decoupled Queues Monitor */}
          <div className="ios-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-ink">طوابير المعالجة المستقلة (مفصولة عن جلب الأخبار)</h3>
                <p className="text-[11px] text-ink-muted">
                  يستمر جلب الأخبار وحفظها حتى عند توقف Gemini، وتُستأنف المعالجة والنشر من الطابور تلقائياً.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'run_process_ai', label: 'معالجة Gemini' },
                    { id: 'run_retry_queue', label: 'إعادة المحاولة' },
                    { id: 'requeue_failed', label: 'إعادة جدولة المتعثرة' },
                    { id: 'publish_ready', label: 'نشر الجاهزة' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    disabled={queueActionBusy !== null}
                    onClick={async () => {
                      setQueueActionBusy(btn.id);
                      try {
                        const res = await performNewsQueueAction(btn.id);
                        toast(res.message || 'تم تنفيذ إجراء الطابور.', 'success');
                        await loadAll();
                      } catch (err) {
                        toast(err instanceof Error ? err.message : 'تعذّر تنفيذ إجراء الطابور.', 'error');
                      } finally {
                        setQueueActionBusy(null);
                      }
                    }}
                    className="ios-tap h-7 px-2.5 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink hover:text-accent inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    {queueActionBusy === btn.id && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{btn.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">جديدة بانتظار المعالجة</p>
                <p className="text-base font-bold text-ink tabular-nums">{overview.stats.freshPendingCount ?? overview.stats.pendingAi}</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">إعادة محاولة</p>
                <p className="text-base font-bold text-amber-600 tabular-nums">{overview.stats.retryQueueCount ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">مهام متعثرة</p>
                <p className="text-base font-bold text-rose-600 tabular-nums">{overview.stats.failedJobsCount ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">جاهزة للنشر</p>
                <p className="text-base font-bold text-emerald-600 tabular-nums">{overview.stats.publicationReadyCount ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">مراجعة تحريرية فقط</p>
                <p className="text-base font-bold text-accent tabular-nums">{overview.stats.reviewOnlyCount ?? overview.stats.review}</p>
              </div>
            </div>
          </div>

          {/* Persistent Archive Media Restoration Job */}
          {overview.archiveRestore && (() => {
            const ar = overview.archiveRestore;
            const totalWork = Math.max(1, ar.restoredCount + ar.sanitizedCount + ar.unmatchedCount + ar.failedCount + ar.remainingCount);
            const pct = Math.min(100, Math.round(((ar.restoredCount + ar.sanitizedCount + ar.unmatchedCount) / totalWork) * 100));
            return (
              <div className="ios-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-ink">
                      استعادة صور الأرشيف المستمرة · الحالة: {ar.status}
                    </h3>
                    <p className="text-[11px] text-ink-muted">
                      تستخلص الصور من HTML/JSON/Markdown وتبحث في المصادر الأصلية دون حذف أي خبر أو تغيير النصوص أو الصور السليمة.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={archiveActionBusy !== null}
                      onClick={async () => {
                        setArchiveActionBusy('run');
                        try {
                          const res = await triggerNewsArchiveRestore({ action: 'run', batchSize: ar.batchSize || 8 });
                          toast(res.message || 'تم تنفيذ دفعة استعادة صور الأرشيف.', 'success');
                          await loadAll();
                        } catch (err) {
                          toast(err instanceof Error ? err.message : 'تعذّر تشغيل دفعة الاستعادة.', 'error');
                        } finally {
                          setArchiveActionBusy(null);
                        }
                      }}
                      className="ios-tap h-7 px-2.5 rounded-lg bg-accent text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      {archiveActionBusy === 'run' && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>تشغيل دفعة الآن</span>
                    </button>
                    <button
                      type="button"
                      disabled={archiveActionBusy !== null}
                      onClick={async () => {
                        const act = ar.status === 'paused' || !ar.autoEnabled ? 'resume' : 'pause';
                        setArchiveActionBusy(act);
                        try {
                          const res = await triggerNewsArchiveRestore({ action: act });
                          toast(res.message || 'تم تحديث حالة المهمة.', 'info');
                          await loadAll();
                        } catch (err) {
                          toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة المهمة.', 'error');
                        } finally {
                          setArchiveActionBusy(null);
                        }
                      }}
                      className="ios-tap h-7 px-2.5 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink cursor-pointer disabled:opacity-60"
                    >
                      {ar.status === 'paused' || !ar.autoEnabled ? 'استئناف' : 'إيقاف مؤقت'}
                    </button>
                    <button
                      type="button"
                      disabled={archiveActionBusy !== null}
                      onClick={async () => {
                        setArchiveActionBusy('health_check');
                        try {
                          const res = await triggerNewsArchiveRestore({ action: 'health_check', batchSize: 12 });
                          toast(res.message || `تم فحص سلامة الصور (${res.broken ?? 0} تالفة).`, 'info');
                          await loadAll();
                        } catch (err) {
                          toast(err instanceof Error ? err.message : 'تعذّر فحص سلامة الصور.', 'error');
                        } finally {
                          setArchiveActionBusy(null);
                        }
                      }}
                      className="ios-tap h-7 px-2.5 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink cursor-pointer disabled:opacity-60"
                    >
                      فحص سلامة الصور
                    </button>
                    <button
                      type="button"
                      disabled={archiveActionBusy !== null}
                      onClick={async () => {
                        setArchiveActionBusy('reset');
                        try {
                          const res = await triggerNewsArchiveRestore({ action: 'reset' });
                          toast(res.message || 'تمت إعادة ضبط مؤشر المسح.', 'info');
                          await loadAll();
                        } catch (err) {
                          toast(err instanceof Error ? err.message : 'تعذّرت إعادة ضبط المؤشر.', 'error');
                        } finally {
                          setArchiveActionBusy(null);
                        }
                      }}
                      className="ios-tap h-7 px-2.5 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink-secondary cursor-pointer disabled:opacity-60"
                    >
                      إعادة ضبط المؤشر
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="h-2 w-full bg-surface-subtle overflow-hidden">
                    <div className="h-full bg-accent transition-all duration-300" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted tabular-nums">
                    <span>
                      مستعادة: <strong className="text-emerald-600">{ar.restoredCount}</strong> · منقّاة من كود خام:{' '}
                      <strong className="text-sky-600">{ar.sanitizedCount}</strong> · متبقية:{' '}
                      <strong className="text-amber-600">{ar.remainingCount}</strong> · بلا تطابق:{' '}
                      <strong>{ar.unmatchedCount}</strong> · أخطاء: <strong className="text-rose-600">{ar.failedCount}</strong>
                    </span>
                    <span>
                      {ar.lastRunAt ? `آخر تشغيل: ${formatIraqDisplay(ar.lastRunAt)}` : 'لم تُشغّل بعد'}
                    </span>
                  </div>
                  {ar.lastError && (
                    <p className="text-[11px] text-rose-600">آخر خطأ: {ar.lastError}</p>
                  )}
                </div>
              </div>
            );
          })()}

          {overview.stats.schedulerAlert && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">تنبيه الجدولة التلقائية لغرفة الأخبار</p>
                <p>{overview.stats.schedulerAlert}</p>
              </div>
            </div>
          )}

          {/* Iraq clock & cutoff strip */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">الوقت الحالي في العراق (Asia/Baghdad)</p>
              <p className="text-sm font-bold text-ink">{overview.stats.iraqNowDisplay}</p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">بداية قبول الأخبار المعتمدة</p>
              <p className="text-sm font-bold text-accent">{overview.stats.cutoffDisplay}</p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">ملخص المصادر المفحوصة</p>
              <p className="text-xs font-semibold text-ink-secondary">
                {CATALOG_SUMMARY_STATS.verifiedOk} RSS موثّق · {CATALOG_SUMMARY_STATS.blockedOrHtml} محجوب · {CATALOG_SUMMARY_STATS.apiRequired} يتطلب API
              </p>
            </div>
          </div>

          {/* Funnel counters */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مكتشف</p>
              <p className="text-lg font-bold text-ink tabular-nums">{overview.stats.discovered}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مقبول زمنياً</p>
              <p className="text-lg font-bold text-emerald-600 tabular-nums">{overview.stats.timeAccepted}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مرفوض قديم</p>
              <p className="text-lg font-bold text-rose-600 tabular-nums">{overview.stats.rejectedOld}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">بلا تاريخ</p>
              <p className="text-lg font-bold text-rose-600 tabular-nums">{overview.stats.rejectedNoDate}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مكرر مدموج</p>
              <p className="text-lg font-bold text-amber-600 tabular-nums">{overview.stats.duplicates}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">عولج بـ Gemini</p>
              <p className="text-lg font-bold text-accent tabular-nums">{overview.stats.processed}</p>
            </div>
          </div>

          {/* Media & full-text completeness metrics */}
          <div className="ios-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-ink">مؤشرات الوسائط واكتمال النصوص</h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                <span>
                  آخر جلب:{' '}
                  <strong className="text-ink-secondary">
                    {overview.stats.lastFetchAt ? formatIraqDisplay(overview.stats.lastFetchAt) : '—'}
                  </strong>
                </span>
                <span>
                  آخر نشر:{' '}
                  <strong className="text-ink-secondary">
                    {overview.stats.lastPublishAt ? formatIraqDisplay(overview.stats.lastPublishAt) : '—'}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={backfillingMedia}
                  onClick={async () => {
                    setBackfillingMedia(true);
                    try {
                      const res = await runNewsMediaBackfillNow({ limit: 8 });
                      toast(res.message, 'success');
                      await loadAll();
                    } catch (err) {
                      toast(err instanceof Error ? err.message : 'تعذّر استكمال الوسائط الناقصة.', 'error');
                    } finally {
                      setBackfillingMedia(false);
                    }
                  }}
                  className="ios-tap h-7 px-3 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink hover:text-accent inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {backfillingMedia ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                  <span>استكمال الوسائط الناقصة</span>
                </button>
                <button
                  type="button"
                  disabled={rediscoveringPolitical}
                  onClick={async () => {
                    setRediscoveringPolitical(true);
                    try {
                      const res = await rediscoverRejectedPoliticalNews({ limit: 15 });
                      toast(res.message, res.rediscovered > 0 ? 'success' : 'info');
                      await loadAll();
                    } catch (err) {
                      toast(err instanceof Error ? err.message : 'تعذّرت إعادة اكتشاف الأخبار السياسية المرفوضة سابقاً.', 'error');
                    } finally {
                      setRediscoveringPolitical(false);
                    }
                  }}
                  className="ios-tap h-7 px-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {rediscoveringPolitical ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  <span>إعادة اكتشاف السياسة ({overview.stats.rejectedPoliticalCount ?? 0})</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">منشور بصور</p>
                <p className="text-base font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                  {overview.stats.withImagesCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">منشور بفيديو</p>
                <p className="text-base font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {overview.stats.withVideosCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">صورة وفيديو معاً</p>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {overview.stats.withBothImageAndVideoCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">بلا صورة حالياً</p>
                <p className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {overview.stats.missingImageCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">بلا فيديو حالياً</p>
                <p className="text-base font-bold text-ink tabular-nums">
                  {overview.stats.missingVideoCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">فشل استخراج وسائط</p>
                <p className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {overview.stats.mediaFailedCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">نصوص غير مكتملة</p>
                <p className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {overview.stats.fullTextIncompleteCount ?? 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[11px] text-ink-muted">بلا تطابق موثّق</p>
                <p className="text-base font-bold text-ink-secondary tabular-nums">
                  {overview.stats.mediaUnmatchedCount ?? 0}
                </p>
              </div>
            </div>
          </div>

          {/* Iraq time cutoff control */}
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">توقيت قبول الأخبار (Asia/Baghdad)</h3>
                <p className="text-[11px] text-ink-muted">يُرفض تلقائياً أي خبر سابق لهذا التوقيت أو بلا تاريخ نشر أصلي موثوق.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="ios-tap h-8 px-3.5 rounded-lg bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ التوقيت</span>
              </button>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <select
                value={config.timeFilter.mode}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    timeFilter: {
                      ...config.timeFilter,
                      mode: e.target.value === 'dynamic_now' ? 'dynamic_now' : 'custom',
                    },
                  })
                }
                className="h-9 px-3 rounded-lg bg-surface hairline text-ink"
              >
                <option value="custom">تاريخ ووقت محدد (ISO)</option>
                <option value="dynamic_now">آخر N ساعة (ديناميكي)</option>
              </select>
              {config.timeFilter.mode === 'custom' ? (
                <input
                  type="text"
                  dir="ltr"
                  value={config.timeFilter.customCutoffIso}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      timeFilter: { ...config.timeFilter, customCutoffIso: e.target.value },
                    })
                  }
                  placeholder={new Date(Date.now() - 24 * 3_600_000).toISOString()}
                  className="h-9 px-3 rounded-lg bg-surface hairline text-ink sm:col-span-2"
                />
              ) : (
                <div className="flex items-center gap-2 sm:col-span-2">
                  <span className="text-ink-muted">قبول أخبار آخر:</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={Math.min(24, Math.max(1, config.timeFilter.dynamicWindowHours || 24))}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        timeFilter: {
                          ...config.timeFilter,
                          dynamicWindowHours: Math.min(24, Math.max(1, Number(e.target.value) || 24)),
                        },
                      })
                    }
                    className="w-20 h-9 px-2 rounded-lg bg-surface hairline text-center text-ink"
                  />
                  <span className="text-ink-muted">ساعة بتوقيت العراق (الحد الأقصى 24 ساعة)</span>
                </div>
              )}
            </div>
            {config.timeFilter.mode === 'custom' && (() => {
              const parsed = Date.parse(config.timeFilter.customCutoffIso);
              const isFuture = Number.isFinite(parsed) && parsed > Date.now();
              const isVeryOld = Number.isFinite(parsed) && Date.now() - parsed > 7 * 86_400_000;
              if (!isFuture && !isVeryOld) return null;
              return (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <span>
                    {isFuture
                      ? 'تنبيه: وقت البداية المخصص في المستقبل، مما سيرفض جميع الأخبار الحالية كأخبار قديمة!'
                      : 'تنبيه: وقت البداية المخصص أقدم من 7 أيام. يُنصح بالتحويل إلى الوضع الديناميكي (آخر 48 ساعة).'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveConfig({
                        ...config,
                        timeFilter: {
                          ...config.timeFilter,
                          mode: 'dynamic_now',
                          dynamicWindowHours: 48,
                        },
                      })
                    }
                    className="h-7 px-3 rounded-lg bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    التبديل إلى آخر 48 ساعة
                  </button>
                </div>
              );
            })()}
          </div>

          {lastManualRunReport && (
            <div
              className={`ios-card p-4 space-y-2 border ${
                !lastManualRunReport.ok
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20'
                  : lastManualRunReport.errors > 0
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/20'
                  : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-ink">
                  تقرير آخر تشغيل يدوي ({formatIraqDisplay(lastManualRunReport.at)})
                </h4>
                <button
                  type="button"
                  onClick={() => setLastManualRunReport(null)}
                  className="text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                >
                  إخفاء
                </button>
              </div>
              <p className="text-xs text-ink-secondary">{lastManualRunReport.message}</p>
              <div className="flex flex-wrap gap-3 text-[11px] text-ink-muted">
                <span>المصادر المفحوصة: {lastManualRunReport.sourcesChecked}</span>
                {typeof lastManualRunReport.sourcesSucceeded === 'number' && (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    ناجحة: {lastManualRunReport.sourcesSucceeded}
                  </span>
                )}
                {typeof lastManualRunReport.sourcesFailed === 'number' && lastManualRunReport.sourcesFailed > 0 && (
                  <span className="text-rose-600">فاشلة: {lastManualRunReport.sourcesFailed}</span>
                )}
                <span>مكتشف: {lastManualRunReport.discovered}</span>
                <span>مقبول زمنياً: {lastManualRunReport.timeAccepted}</span>
                <span>قديم: {lastManualRunReport.rejectedOld}</span>
                <span>بلا تاريخ: {lastManualRunReport.rejectedNoDate}</span>
                <span>مكرر: {lastManualRunReport.duplicatesSkipped}</span>
                <span>معالج: {lastManualRunReport.processed}</span>
                <span>منشور: {lastManualRunReport.published}</span>
                <span>مراجعة: {lastManualRunReport.sentToReview}</span>
                <span>انتظار: {lastManualRunReport.pendingAi}</span>
              </div>
              {lastManualRunReport.errorMessages && lastManualRunReport.errorMessages.length > 0 && (
                <ul className="text-[11px] text-rose-700 dark:text-rose-300 space-y-0.5 list-disc pr-4">
                  {lastManualRunReport.errorMessages.map((em, idx) => (
                    <li key={idx}>{em}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="ios-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">ملخص آخر تشغيل</h3>
              <button
                type="button"
                onClick={() => void handleSaveConfig({ ...config, engineEnabled: !config.engineEnabled })}
                className={`ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline cursor-pointer ${
                  config.engineEnabled ? 'bg-rose-500/10 text-rose-600' : 'bg-emerald-500/10 text-emerald-700'
                }`}
              >
                {config.engineEnabled ? 'إيقاف محرك الأخبار' : 'تشغيل محرك الأخبار'}
              </button>
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {config.lastRunSummary || 'لم يتم تشغيل دورة جلب ومعالجة الأخبار بعد.'}
            </p>
            {config.lastRunAt && (
              <p className="text-[11px] text-ink-muted">آخر وقت تشغيل: {formatArabicDate(config.lastRunAt)}</p>
            )}
          </div>
        </div>
      )}

      {/* 2. COVERAGE */}
      {tab === 'coverage' && (
        <div className="space-y-5">
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-ink">إعدادات نطاق الأخبار والدول</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  تُطبّق القواعد على الأخبار القادمة أثناء الجلب والتحليل والنشر.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="ios-tap h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ النطاق</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {NEWS_SCOPE_PRESETS.map((preset) => {
                const active =
                  preset.scopes.length === config.coverage.scopes.length &&
                  preset.scopes.every((s) => config.coverage.scopes.includes(s));
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        coverage: { ...config.coverage, scopes: [...preset.scopes] },
                      })
                    }
                    className={`ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline cursor-pointer ${
                      active ? 'bg-accent text-white border-accent' : 'bg-surface text-ink-secondary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              {(['iraq', 'arab', 'global'] as const).map((s) => {
                const active = config.coverage.scopes.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleScope(s)}
                    className={`ios-tap h-9 px-4 rounded-xl text-xs font-semibold hairline inline-flex items-center gap-1.5 cursor-pointer ${
                      active ? 'bg-accent-soft text-accent border-accent/30' : 'bg-surface text-ink-muted'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{s === 'iraq' ? 'العراق' : s === 'arab' ? 'الدول العربية' : 'الأخبار العالمية'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Countries */}
          <div className="ios-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">الدول المسموحة والمستبعدة</h3>
              <button
                type="button"
                onClick={() =>
                  setConfig({
                    ...config,
                    coverage: { ...config.coverage, allowedCountries: [], excludedCountries: [] },
                  })
                }
                className="text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                مسح القيود
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 max-h-72 overflow-y-auto">
              {NEWS_COUNTRIES.map((c) => {
                const isAllowed = config.coverage.allowedCountries.includes(c.code);
                const isExcluded = config.coverage.excludedCountries.includes(c.code);
                return (
                  <div
                    key={c.code}
                    className={`p-2 rounded-xl hairline flex items-center justify-between gap-1 text-xs ${
                      isExcluded ? 'bg-rose-500/10' : isAllowed ? 'bg-emerald-500/10' : 'bg-surface'
                    }`}
                  >
                    <span className="truncate font-medium text-ink">{c.nameAr}</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            coverage: {
                              ...config.coverage,
                              allowedCountries: toggleListItem(config.coverage.allowedCountries, c.code),
                              excludedCountries: config.coverage.excludedCountries.filter((x) => x !== c.code),
                            },
                          })
                        }
                        className={`w-6 h-6 rounded text-[10px] font-bold ${isAllowed ? 'bg-emerald-600 text-white' : 'bg-surface-subtle text-ink-muted'}`}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            coverage: {
                              ...config.coverage,
                              excludedCountries: toggleListItem(config.coverage.excludedCountries, c.code),
                              allowedCountries: config.coverage.allowedCountries.filter((x) => x !== c.code),
                            },
                          })
                        }
                        className={`w-6 h-6 rounded text-[10px] font-bold ${isExcluded ? 'bg-rose-600 text-white' : 'bg-surface-subtle text-ink-muted'}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 18 Iraqi Governorates */}
          <div className="ios-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">المحافظات العراقية (18 محافظة)</h3>
              <button
                type="button"
                onClick={() =>
                  setConfig({
                    ...config,
                    coverage: { ...config.coverage, iraqAllGovernorates: !config.coverage.iraqAllGovernorates },
                  })
                }
                className="ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline bg-surface"
              >
                {config.coverage.iraqAllGovernorates ? 'العراق بالكامل مفعّل' : 'محافظات محددة فقط'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {IRAQ_GOVERNORATES.map((g) => {
                const isAllowed = config.coverage.allowedGovernorates.includes(g.id);
                const isExcluded = config.coverage.excludedGovernorates.includes(g.id);
                return (
                  <div
                    key={g.id}
                    className={`p-2 rounded-xl hairline flex items-center justify-between text-xs ${
                      isExcluded ? 'bg-rose-500/10' : isAllowed && !config.coverage.iraqAllGovernorates ? 'bg-emerald-500/10' : 'bg-surface'
                    }`}
                  >
                    <span className="truncate font-medium">{g.nameAr}</span>
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            coverage: {
                              ...config.coverage,
                              iraqAllGovernorates: false,
                              allowedGovernorates: toggleListItem(config.coverage.allowedGovernorates, g.id),
                              excludedGovernorates: config.coverage.excludedGovernorates.filter((x) => x !== g.id),
                            },
                          })
                        }
                        className={`w-5 h-5 rounded text-[10px] font-bold ${isAllowed && !config.coverage.iraqAllGovernorates ? 'bg-emerald-600 text-white' : 'bg-surface-subtle text-ink-muted'}`}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            coverage: {
                              ...config.coverage,
                              excludedGovernorates: toggleListItem(config.coverage.excludedGovernorates, g.id),
                              allowedGovernorates: config.coverage.allowedGovernorates.filter((x) => x !== g.id),
                            },
                          })
                        }
                        className={`w-5 h-5 rounded text-[10px] font-bold ${isExcluded ? 'bg-rose-600 text-white' : 'bg-surface-subtle text-ink-muted'}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 14 Categories */}
          <div className="ios-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-ink">تصنيفات الأخبار المفعّلة (14 مجالاً)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {NEWS_CATEGORIES.map((cat) => {
                const enabled = config.coverage.enabledCategories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        coverage: {
                          ...config.coverage,
                          enabledCategories: toggleListItem(config.coverage.enabledCategories, cat.id),
                        },
                      })
                    }
                    className={`p-2.5 rounded-xl hairline text-xs font-bold cursor-pointer ${
                      enabled ? 'bg-accent-soft text-accent border-accent/25' : 'bg-surface opacity-55'
                    }`}
                  >
                    {cat.labelAr}
                  </button>
                );
              })}
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span>أرشفة الأخبار الأقدم من:</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={archiveDays}
                  onChange={(e) => setArchiveDays(Number(e.target.value) || 0)}
                  className="w-16 h-8 px-2 rounded-lg bg-surface hairline text-center"
                />
                <button
                  type="button"
                  onClick={() => void handleArchiveOld()}
                  className="h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>أرشفة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. SCALABLE NEWS SOURCES CATALOG */}
      {tab === 'sources' && (
        <div className="space-y-5">
          <div className="ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">إضافة مصدر RSS جديد</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="text"
                placeholder="اسم المصدر"
                value={newSrcName}
                onChange={(e) => setNewSrcName(e.target.value)}
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs"
              />
              <input
                type="url"
                dir="ltr"
                placeholder="https://example.com/rss.xml"
                value={newSrcUrl}
                onChange={(e) => setNewSrcUrl(e.target.value)}
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs lg:col-span-2"
              />
              <select
                value={newSrcRegion}
                onChange={(e) => {
                  const r = e.target.value as NewsGeoScope;
                  setNewSrcRegion(r);
                  if (r === 'iraq') setNewSrcCountry('IQ');
                  else if (r === 'global') setNewSrcCountry('GLOBAL');
                }}
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs"
              >
                <option value="iraq">العراق</option>
                <option value="arab">عربي</option>
                <option value="global">عالمي</option>
              </select>
              <button
                type="button"
                onClick={handleAddSource}
                className="h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-ink-muted">الأولوية:</span>
              <select
                value={newSrcPriority}
                onChange={(e) => setNewSrcPriority(Number(e.target.value))}
                className="h-8 px-2 rounded-lg bg-surface hairline"
              >
                <option value={1}>1 — أولوية قصوى (عراقي رسمي)</option>
                <option value={2}>2 — رئيسي</option>
                <option value={3}>3 — ثانوي</option>
              </select>
              {NEWS_CATEGORIES.slice(0, 7).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewSrcCats(toggleListItem(newSrcCats, c.id))}
                  className={`h-7 px-2 rounded-lg text-[11px] hairline cursor-pointer ${
                    newSrcCats.includes(c.id) ? 'bg-accent-soft text-accent' : 'bg-surface text-ink-muted'
                  }`}
                >
                  {c.labelAr}
                </button>
              ))}
            </div>
          </div>

          <div className="ios-card overflow-hidden">
            <div className="px-5 py-3.5 bg-surface-subtle/60 hairline-b flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute right-2.5 top-2.5" />
                  <input
                    value={srcQuery}
                    onChange={(e) => setSrcQuery(e.target.value)}
                    placeholder="ابحث في المصادر..."
                    className="w-full h-8 pr-8 pl-2 rounded-lg bg-surface hairline text-xs"
                  />
                </div>
                <select
                  value={srcRegionFilter}
                  onChange={(e) => setSrcRegionFilter(e.target.value as 'all' | NewsGeoScope)}
                  className="h-8 px-2 rounded-lg bg-surface hairline text-xs"
                >
                  <option value="all">كل المناطق</option>
                  <option value="iraq">العراق</option>
                  <option value="arab">عربي</option>
                  <option value="global">عالمي</option>
                </select>
                <select
                  value={srcVerifyFilter}
                  onChange={(e) =>
                    setSrcVerifyFilter(e.target.value as 'all' | 'verified_ok' | 'blocked_html' | 'api_required')
                  }
                  className="h-8 px-2 rounded-lg bg-surface hairline text-xs"
                >
                  <option value="all">كل الحالات</option>
                  <option value="verified_ok">موثّق يعمل</option>
                  <option value="blocked_html">محجوب / HTML</option>
                  <option value="api_required">يتطلب API</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkToggleVerified(true)}
                  className="h-8 px-2.5 rounded-lg bg-emerald-500/10 text-emerald-700 text-xs font-semibold cursor-pointer"
                >
                  تفعيل الموثّق
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveConfig()}
                  disabled={saving}
                  className="h-8 px-3.5 rounded-lg bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ ({filteredSources.length})</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] max-h-[640px] overflow-y-auto">
              {filteredSources.map((src) => {
                const vBadge = getVerificationBadge(src);
                return (
                  <div key={src.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">{src.name}</span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${vBadge.cls}`}>
                          {vBadge.label}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          {src.region === 'iraq' ? 'العراق' : src.region === 'arab' ? getCountryNameAr(src.countryCode) : 'عالمي'} · أولوية {src.priority ?? 2}
                        </span>
                        {src.lastStatus === 'ok' && (
                          <span className="text-[11px] font-semibold text-emerald-600">
                            آخر فحص: {src.lastItemCount} خبر ({src.lastLatencyMs}ms)
                          </span>
                        )}
                        {src.lastStatus === 'error' && (
                          <span className="text-[11px] font-semibold text-rose-600">
                            خطأ{src.consecutiveFailures ? ` (${src.consecutiveFailures} متتالية)` : ''}
                          </span>
                        )}
                        {src.cooldownUntil && Date.parse(src.cooldownUntil) > Date.now() && (
                          <span className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">
                            تهدئة مؤقتة حتى {formatIraqDisplay(src.cooldownUntil)}
                          </span>
                        )}
                      </div>
                      <p dir="ltr" className="text-[11px] text-ink-muted truncate text-right">{src.url}</p>
                      {(src.providerNote || src.lastError) && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          {src.lastError || src.providerNote}
                        </p>
                      )}
                      {src.lastAutoAction && (
                        <p className="text-[10.5px] text-sky-700 dark:text-sky-400">
                          الإجراء التلقائي: {src.lastAutoAction}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <label className="inline-flex items-center gap-1 text-xs cursor-pointer px-2">
                        <input
                          type="checkbox"
                          checked={src.enabled}
                          onChange={(e) => {
                            const next = config.sources.map((s) =>
                              s.id === src.id ? { ...s, enabled: e.target.checked } : s
                            );
                            setConfig({ ...config, sources: next });
                          }}
                        />
                        <span>مفعّل</span>
                      </label>
                      {src.url.startsWith('http') && (
                        <button
                          type="button"
                          onClick={() => void handleTestSource(src)}
                          disabled={testingSourceId === src.id}
                          className="h-7 px-2.5 rounded-lg bg-surface hairline text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          {testingSourceId === src.id ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                          <span>اختبار</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setConfig({
                            ...config,
                            sources: config.sources.filter((s) => s.id !== src.id),
                          });
                        }}
                        className="h-7 w-7 rounded-lg bg-rose-500/10 text-rose-600 inline-flex items-center justify-center cursor-pointer"
                        title="حذف المصدر"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. MULTI-KEY GEMINI API POOL */}
      {tab === 'gemini' && (
        <div className="space-y-5">
          {aiCfg?.warnings && aiCfg.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-1">
              {aiCfg.warnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* Add new key card */}
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">إضافة مفتاح Google Gemini جديد (تشفير AES-256-GCM)</h3>
                <p className="text-[11px] text-ink-muted">لا تُعرض المفاتيح كاملة أبداً بعد الحفظ. عند تعطل أو نفاد حصة المفتاح الأول ينتقل النظام تلقائياً للاحتياطي.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleTestAllKeys()}
                disabled={testingGemini}
                className="h-8 px-3.5 rounded-lg bg-surface hairline text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {testingGemini ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>اختبار سلسلة التبديل</span>
              </button>
            </div>
            <div className="grid sm:grid-cols-12 gap-2.5">
              <input
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="التسمية (مثال: مفتاح احتياطي 2)"
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs sm:col-span-3"
              />
              <input
                type="password"
                dir="ltr"
                value={newKeyInput}
                onChange={(e) => setNewKeyInput(e.target.value)}
                placeholder="AIza..."
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs sm:col-span-5"
              />
              <label className="flex items-center gap-1.5 text-xs sm:col-span-2 cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={newKeyPrimary}
                  onChange={(e) => setNewKeyPrimary(e.target.checked)}
                />
                <span>تعيين كأساسي</span>
              </label>
              <button
                type="button"
                onClick={() => void handleAddKey()}
                disabled={savingGemini}
                className="h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 sm:col-span-2 cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </div>
          </div>

          {/* Keys Table */}
          <div className="ios-card overflow-hidden">
            <div className="px-5 py-3.5 bg-surface-subtle/60 hairline-b flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">مجموعة مفاتيح غرفة الأخبار ({aiCfg?.keys?.length ?? 0})</h3>
              {(aiCfg?.keys?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => void handleDeleteAllKeys()}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  حذف الكل
                </button>
              )}
            </div>
            {!aiCfg?.keys || aiCfg.keys.length === 0 ? (
              <p className="p-6 text-center text-xs text-ink-muted">
                لا توجد مفاتيح محفوظة في الخزنة بعد. {aiCfg?.hasKey ? `يُستخدم حالياً مفتاح من متغيرات البيئة (${aiCfg.maskedKey}).` : ''}
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {aiCfg.keys.map((k, idx) => {
                  const badge = getKeyStatusBadge(k.status);
                  return (
                    <div key={k.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">{k.label}</span>
                          {k.isPrimary && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                              أساسي
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span dir="ltr" className="font-mono text-xs text-ink-muted">{k.maskedKey}</span>
                        </div>
                        <div className="flex flex-wrap gap-3 text-[11px] text-ink-muted">
                          <span>استدعاءات: {k.totalCalls}</span>
                          <span>إخفاقات: {k.totalFailures}</span>
                          {k.lastHttpStatus && <span>آخر HTTP: {k.lastHttpStatus}</span>}
                          {k.cooldownUntil && Date.parse(k.cooldownUntil) > Date.now() && (
                            <span className="text-amber-600">تهدئة حتى: {formatIraqDisplay(k.cooldownUntil)}</span>
                          )}
                        </div>
                        {k.lastError && <p className="text-[11px] text-rose-600">{k.lastError}</p>}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleReorderKey(idx, -1)}
                          disabled={idx === 0}
                          className="h-7 w-7 rounded-lg bg-surface hairline inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                          title="رفع الأولوية"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReorderKey(idx, 1)}
                          disabled={idx === aiCfg.keys.length - 1}
                          className="h-7 w-7 rounded-lg bg-surface hairline inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                          title="خفض الأولوية"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        {!k.isPrimary && (
                          <button
                            type="button"
                            onClick={() => void handleSetPrimaryKeySafe(k.id)}
                            className="h-7 px-2.5 rounded-lg bg-amber-500/10 text-amber-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Star className="w-3 h-3" />
                            <span>أساسي</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleToggleKeySafe(k.id, !k.enabled)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            k.enabled ? 'bg-emerald-500/10 text-emerald-700' : 'bg-surface-subtle text-ink-muted'
                          }`}
                        >
                          {k.enabled ? 'مفعّل' : 'معطّل'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTestKey(k.id)}
                          disabled={testingKeyId === k.id}
                          className="h-7 px-2.5 rounded-lg bg-surface hairline text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {testingKeyId === k.id ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                          <span>اختبار</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteKeySafe(k.id)}
                          className="h-7 w-7 rounded-lg bg-rose-500/10 text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          title="حذف المفتاح"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Model & Failover Policy */}
          <div className="ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">النموذج وسياسة التبديل التلقائي</h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-ink-muted mb-1">نموذج Gemini الأساسي</label>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-surface hairline text-ink"
                >
                  {(aiCfg?.availableModels ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={geminiEnabled} onChange={(e) => setGeminiEnabled(e.target.checked)} />
                  <span>تفعيل معالجة الأخبار بـ Gemini</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={autoFailover} onChange={(e) => setAutoFailover(e.target.checked)} />
                  <span>التبديل التلقائي بين المفاتيح عند 429/503/401</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={preferPrimary} onChange={(e) => setPreferPrimary(e.target.checked)} />
                  <span>العودة تلقائياً للمفتاح الأساسي بعد انتهاء التهدئة</span>
                </label>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveGeminiPolicy()}
              disabled={savingGemini}
              className="h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>حفظ السياسة</span>
            </button>
          </div>

          <NewsOpenRouterSettingsCard onToast={toast} onUpdated={() => void loadAll()} />
        </div>
      )}

      {/* 5. ITEMS & REVIEW */}
      {tab === 'items' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'review', label: `قيد المراجعة (${overview.stats.review})` },
                { id: 'published', label: `المنشورة (${overview.stats.published})` },
                { id: 'pending_ai', label: `انتظار الذكاء (${overview.stats.pendingAi})` },
                { id: 'rejected', label: `مرفوضة (${overview.stats.rejected})` },
                { id: 'archived', label: `مؤرشفة (${overview.stats.archived})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setItemsFilter(f.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold hairline cursor-pointer ${
                  itemsFilter === f.id ? 'bg-accent text-white' : 'bg-surface text-ink-secondary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {allItemsByFilter.length === 0 ? (
            <div className="ios-card p-10 text-center text-xs text-ink-muted">
              لا توجد أخبار ضمن هذه القائمة حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {allItemsByFilter.map((item) => (
                <div key={item.id} className="ios-card p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="w-full sm:w-44 aspect-[16/9] rounded-lg overflow-hidden shrink-0 bg-surface-subtle hairline">
                      <NewsEditorialCover item={item} variant="card" />
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {item.isBreaking && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold">عاجل</span>
                        )}
                        <span className="font-bold text-accent">{getNewsCategoryLabel(item.category)}</span>
                        {item.subcategory && (
                          <span className="text-ink-muted">/ {getNewsSubcategoryLabel(item.category, item.subcategory)}</span>
                        )}
                        <span className="text-ink-muted">· {item.countryNameAr}</span>
                        <span className="text-ink-muted">· {item.sourceName}</span>
                        <span className="text-ink-muted">· {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                      </div>
                      <h4 className="text-sm font-bold text-ink leading-snug">{item.title}</h4>
                      <p className="text-xs text-ink-secondary line-clamp-2">{item.summary}</p>
                      {item.reviewReason && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">{item.reviewReason}</p>
                      )}
                      {item.lastError && (
                        <p className="text-[11px] text-rose-600">{item.lastError}</p>
                      )}
                      {item.additionalSources && item.additionalSources.length > 0 && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          مصادر إضافية مدموجة ({item.additionalSources.length}):{' '}
                          {item.additionalSources.map((s) => s.name).join('، ')}
                        </p>
                      )}
                      {(item.video?.url || (item.galleryImages?.length ?? 0) > 0 || item.fullTextStatus || item.mediaExtractionError) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] pt-0.5 text-ink-muted">
                          {item.video?.url && (
                            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                              فيديو ({item.video.embeddable ? 'مضمّن' : 'خارجي'})
                            </span>
                          )}
                          {(item.galleryImages?.length ?? 0) > 0 && (
                            <span className="text-sky-600 dark:text-sky-400">
                              معرض صور: {item.galleryImages?.length}
                            </span>
                          )}
                          {item.fullTextStatus === 'full' && (
                            <span className="text-emerald-600 dark:text-emerald-400">نص كامل</span>
                          )}
                          {(item.fullTextStatus === 'partial' || item.fullTextStatus === 'rss_only') && (
                            <span className="text-amber-600 dark:text-amber-400">مقتطف / جزئي</span>
                          )}
                          {item.fullTextStatus === 'restricted_copyright' && (
                            <span className="text-amber-700 dark:text-amber-300">مقيّد بحقوق النشر</span>
                          )}
                          {item.fullTextStatus === 'failed' && (
                            <span className="text-rose-600">فشل النص الكامل</span>
                          )}
                          {item.mediaExtractionError && (
                            <span className="text-rose-600">خطأ وسائط: {item.mediaExtractionError}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 hairline-t">
                    {item.status !== 'published' && (
                      <button
                        type="button"
                        onClick={() => void handleItemAction(item.id, 'publish')}
                        className="h-7 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>نشر</span>
                      </button>
                    )}
                    {item.status === 'published' && (
                      <button
                        type="button"
                        onClick={() => void handleItemAction(item.id, 'unpublish')}
                        className="h-7 px-3 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>إلغاء النشر</span>
                      </button>
                    )}
                    {item.linkedArticleId ? (
                      <a
                        href={`/admin?tab=drafts&article=${encodeURIComponent(item.linkedArticleId)}`}
                        className="h-7 px-3 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <span>فتح في المحرر الاعتيادي</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await handoffNewsItemToDraft(item.id);
                            if (res.ok && res.articleId) {
                              toast('تم نقل الخبر إلى المسودات الاعتيادية للمجلة.', 'success');
                              await loadAll();
                            } else {
                              toast(res.error || 'تعذّر نقل الخبر إلى المسودات الاعتيادية.', 'error');
                            }
                          } catch (err) {
                            toast(err instanceof Error ? err.message : 'تعذّر نقل الخبر.', 'error');
                          }
                        }}
                        className="h-7 px-3 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>إرسال للمسودات الاعتيادية</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="h-7 px-3 rounded-lg bg-surface hairline text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تحرير</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCoverInitialItem(item);
                        setTab('covers');
                      }}
                      className="h-7 px-3 rounded-lg bg-surface hairline text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>غلاف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleItemAction(item.id, item.status === 'pending_ai' ? 'retry_ai' : 'reprocess')}
                      className="h-7 px-3 rounded-lg bg-surface hairline text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة معالجة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevisionItem(item)}
                      className="h-7 px-3 rounded-lg bg-surface hairline text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>السجل ({item.revisions?.length ?? 0})</span>
                    </button>
                    {item.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => void handleItemAction(item.id, 'reject')}
                        className="h-7 px-2.5 rounded-lg bg-rose-500/10 text-rose-600 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>رفض</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleItemAction(item.id, 'delete')}
                      className="h-7 px-2.5 rounded-lg bg-rose-500/10 text-rose-600 text-xs font-semibold cursor-pointer"
                      title="حذف نهائي"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. ALMASAHA COVER STUDIO */}
      {tab === 'covers' && (
        <NewsCoverStudio
          items={[...overview.publishedItems, ...overview.queueItems]}
          initialItem={coverInitialItem}
          onCoverSaved={() => void loadAll()}
        />
      )}

      {/* 7. AUTOMATION, SCHEDULER & LOGS */}
      {tab === 'automation' && (
        <div className="space-y-5">
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">الجدولة التلقائية وأولويات النشر</h3>
                <p className="text-[11px] text-ink-muted">تعمل الجدولة الخلفية بقفل حماية يمنع تداخل الدورات المتزامنة.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ الجدولة</span>
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-ink-muted mb-1">الفاصل الزمني (دقيقة — الافتراضي 12)</label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={config.autoPublish.intervalMinutes}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, intervalMinutes: Number(e.target.value) || 12 },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg bg-surface hairline"
                />
              </div>
              <div>
                <label className="block text-ink-muted mb-1">أقصى عدد بكل دورة</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.autoPublish.maxItemsPerRun}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, maxItemsPerRun: Number(e.target.value) || 12 },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg bg-surface hairline"
                />
              </div>
              <div>
                <label className="block text-ink-muted mb-1">الحد اليومي للنشر (0 = بلا سقف)</label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={config.autoPublish.dailyPublishCap ?? 0}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: {
                        ...config.autoPublish,
                        dailyPublishCap: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg bg-surface hairline"
                />
              </div>
              <div>
                <label className="block text-ink-muted mb-1">نسب التغطية (عراق/عربي/دولي %)</label>
                <div className="grid grid-cols-3 gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={config.autoPublish.ratioIraq ?? 50}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        autoPublish: { ...config.autoPublish, ratioIraq: Number(e.target.value) || 0 },
                      })
                    }
                    className="h-9 px-1 text-center rounded-lg bg-surface hairline"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={config.autoPublish.ratioArab ?? 30}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        autoPublish: { ...config.autoPublish, ratioArab: Number(e.target.value) || 0 },
                      })
                    }
                    className="h-9 px-1 text-center rounded-lg bg-surface hairline"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={config.autoPublish.ratioGlobal ?? 20}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        autoPublish: { ...config.autoPublish, ratioGlobal: Number(e.target.value) || 0 },
                      })
                    }
                    className="h-9 px-1 text-center rounded-lg bg-surface hairline"
                  />
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold">
                  تشغيل الجدولة التلقائية بالخادم كل {config.autoPublish.intervalMinutes || 12} دقيقة (Express Scheduler)
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(config.autoPublish.serverSchedulerEnabled)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, serverSchedulerEnabled: e.target.checked },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold">
                  تفعيل الجلب والنشر التلقائي الخلفي (Cloudflare Cron · كل {config.autoPublish.intervalMinutes || 12} دقيقة)
                </span>
                <input
                  type="checkbox"
                  checked={config.autoPublish.enabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, enabled: e.target.checked },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold">أولوية الأخبار العراقية</span>
                <input
                  type="checkbox"
                  checked={config.autoPublish.iraqPriority !== false}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, iraqPriority: e.target.checked },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold">مراجعة بشرية للأخبار السياسية والأمنية الحساسة</span>
                <input
                  type="checkbox"
                  checked={config.autoPublish.requireReviewForSensitive}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, requireReviewForSensitive: e.target.checked },
                    })
                  }
                />
              </label>
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-xs font-bold text-ink">الأقسام المسموح نشرها تلقائياً (الباقي يُحال للمراجعة):</p>
              <div className="flex flex-wrap gap-1.5">
                {NEWS_CATEGORIES.map((c) => {
                  const list = config.autoPublish.allowedAutoPublishCategories ?? [];
                  const active = list.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setConfig({
                          ...config,
                          autoPublish: {
                            ...config.autoPublish,
                            allowedAutoPublishCategories: toggleListItem(list, c.id),
                          },
                        })
                      }
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold hairline cursor-pointer ${
                        active ? 'bg-accent-soft text-accent border-accent/25' : 'bg-surface text-ink-muted'
                      }`}
                    >
                      {c.labelAr}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 8 Independent Persisted Schedulers */}
          {overview.schedulers && (
            <div className="ios-card overflow-hidden">
              <div className="px-5 py-3 bg-surface-subtle/60 hairline-b">
                <h3 className="text-sm font-bold text-ink">الجداول المستقلة لمهام غرفة الأخبار (8 مهام)</h3>
                <p className="text-[11px] text-ink-muted">
                  كل مهمة تعمل بجدول مستقل حتى لا يؤدي تعثّر إحداها إلى توقّف البقية.
                </p>
              </div>
              <div className="divide-y divide-[var(--border-hairline)]">
                {Object.values(overview.schedulers.tasks).map((task) => (
                  <div key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-bold text-ink">{task.labelAr}</p>
                      <p className="text-[11px] text-ink-muted tabular-nums">
                        آخر تشغيل: {task.lastRunAt ? formatIraqDisplay(task.lastRunAt) : '—'}
                        {' · '}آخر نجاح: {task.lastSuccessAt ? formatIraqDisplay(task.lastSuccessAt) : '—'}
                        {task.consecutiveFailures > 0 ? ` · إخفاقات متتالية: ${task.consecutiveFailures}` : ''}
                      </p>
                      {task.lastError && <p className="text-[11px] text-rose-600">{task.lastError}</p>}
                      {task.lastAutoAction && <p className="text-[10.5px] text-sky-700 dark:text-sky-400">الإجراء التلقائي: {task.lastAutoAction}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={5}
                        max={360}
                        defaultValue={task.intervalMinutes}
                        disabled={updatingSchedulerId === task.id}
                        onBlur={async (e) => {
                          const val = Math.max(5, Math.min(360, Number(e.target.value) || task.intervalMinutes));
                          if (val === task.intervalMinutes) return;
                          setUpdatingSchedulerId(task.id);
                          try {
                            await updateNewsSchedulerTask({ taskId: task.id, intervalMinutes: val });
                            toast(`تم تحديث فترة «${task.labelAr}» إلى ${val} دقيقة.`, 'success');
                            await loadAll();
                          } catch (err) {
                            toast(err instanceof Error ? err.message : 'تعذّر تحديث الجدول.', 'error');
                          } finally {
                            setUpdatingSchedulerId(null);
                          }
                        }}
                        className="w-16 h-8 px-2 rounded-lg bg-surface hairline text-center tabular-nums"
                        aria-label={`فترة ${task.labelAr} بالدقائق`}
                      />
                      <span className="text-[11px] text-ink-muted">د</span>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={task.enabled}
                          disabled={updatingSchedulerId === task.id}
                          onChange={async (e) => {
                            setUpdatingSchedulerId(task.id);
                            try {
                              await updateNewsSchedulerTask({ taskId: task.id, enabled: e.target.checked });
                              toast(`تم ${e.target.checked ? 'تفعيل' : 'إيقاف'} «${task.labelAr}».`, 'info');
                              await loadAll();
                            } catch (err) {
                              toast(err instanceof Error ? err.message : 'تعذّر تحديث الجدول.', 'error');
                            } finally {
                              setUpdatingSchedulerId(null);
                            }
                          }}
                        />
                        <span>مفعّل</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Run History */}
          <div className="ios-card overflow-hidden">
            <div className="px-5 py-3 bg-surface-subtle/60 hairline-b flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-ink">
                سجل الدورات التلقائية واليدوية ({overview.runHistory?.length ?? 0})
              </span>
              {overview.stats.nextScheduledRunAt && overview.stats.schedulerRunning && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  الدورة التالية: {formatIraqDisplay(overview.stats.nextScheduledRunAt)}
                </span>
              )}
            </div>
            {(overview.runHistory?.length ?? 0) === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-ink-muted">
                لا توجد دورات مسجّلة بعد. ستظهر هنا تفاصيل كل دورة تلقائية أو يدوية فور تنفيذها.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] max-h-96 overflow-y-auto">
                {(overview.runHistory ?? []).map((run) => {
                  const triggerLabel =
                    run.trigger === 'cron'
                      ? 'تلقائي'
                      : run.trigger === 'retry_queue'
                      ? 'إعادة محاولة'
                      : 'يدوي';
                  const triggerClass =
                    run.trigger === 'cron'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : run.trigger === 'retry_queue'
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'bg-accent-soft text-accent';
                  return (
                    <div key={run.id} className="px-4 py-3 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${triggerClass}`}>
                            {triggerLabel}
                          </span>
                          <span className="font-semibold text-ink">
                            {run.skippedLocked ? 'تم تخطي الدورة (قفل نشط)' : run.ok ? 'مكتملة' : 'بأخطاء'}
                          </span>
                          <span className="text-ink-muted">· {run.message}</span>
                        </div>
                        <span className="text-[10px] text-ink-muted shrink-0">
                          {formatIraqDisplay(run.at)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary tabular-nums">
                        <span>مصادر: {run.sourcesChecked}</span>
                        <span>مكتشف: {run.discovered}</span>
                        <span>جديد بالانتظار: {run.queuedForAi}</span>
                        <span>معالج: {run.processed}</span>
                        <span className="text-sky-600 dark:text-sky-400">أغلفة جاهزة: {run.coversPrepared}</span>
                        {(run.fullTextFetched ?? 0) > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400">نصوص كاملة: {run.fullTextFetched}</span>
                        )}
                        {(run.videosFound ?? 0) > 0 && (
                          <span className="text-indigo-600 dark:text-indigo-400">
                            فيديو: {run.videosFound} (مضمّن {run.videosEmbeddable ?? 0})
                          </span>
                        )}
                        {(run.imagesAndVideos ?? 0) > 0 && (
                          <span>صورة+فيديو: {run.imagesAndVideos}</span>
                        )}
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          منشور: {run.published}
                        </span>
                        <span className="text-amber-600 dark:text-amber-400">مراجعة: {run.sentToReview}</span>
                        {run.duplicates > 0 && <span>مكرر: {run.duplicates}</span>}
                        {(run.fullTextFailed ?? 0) > 0 && (
                          <span className="text-amber-600">نصوص ناقصة: {run.fullTextFailed}</span>
                        )}
                        {(run.mediaFailed ?? 0) > 0 && (
                          <span className="text-rose-600">فشل وسائط: {run.mediaFailed}</span>
                        )}
                        {run.coverErrors > 0 && (
                          <span className="text-rose-600">أخطاء غلاف: {run.coverErrors}</span>
                        )}
                        {run.errors > 0 && (
                          <span className="text-rose-600 font-semibold">أخطاء: {run.errors}</span>
                        )}
                      </div>
                      {run.errorMessages && run.errorMessages.length > 0 && (
                        <ul className="pt-1 space-y-0.5 text-[11px] text-rose-600 dark:text-rose-400 list-disc pr-4">
                          {run.errorMessages.slice(0, 4).map((msg, i) => (
                            <li key={i} className="break-words">{msg}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Operation Logs */}
          <div className="ios-card overflow-hidden">
            <div className="px-5 py-3 bg-surface-subtle/60 hairline-b text-sm font-bold text-ink">
              سجل العمليات والأخطاء ({overview.logs.length})
            </div>
            <div className="divide-y divide-[var(--border-hairline)] max-h-96 overflow-y-auto">
              {overview.logs.slice(0, 60).map((log) => (
                <div key={log.id} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <span
                      className={`font-semibold ${
                        log.level === 'error'
                          ? 'text-rose-600'
                          : log.level === 'warning'
                          ? 'text-amber-600'
                          : 'text-ink-secondary'
                      }`}
                    >
                      [{log.stage}] {log.sourceName ? `${log.sourceName}: ` : ''}
                      {log.message}
                    </span>
                    {log.autoAction && (
                      <p className="text-[10.5px] text-sky-700 dark:text-sky-400">
                        الإجراء التلقائي: {log.autoAction}
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] text-ink-muted shrink-0">{formatIraqDisplay(log.at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Full Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-surface rounded-2xl border border-[var(--border-hairline)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">تحرير الخبر</h3>
              <button type="button" onClick={() => setEditingItem(null)} className="p-1 text-ink-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">العنوان</label>
                <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full h-9 px-3 rounded-lg bg-surface-subtle hairline text-sm" />
              </div>
              <div>
                <label className="block font-semibold mb-1">الملخص</label>
                <textarea rows={2} value={editSummary} onChange={(e) => setEditSummary(e.target.value)} className="w-full p-2.5 rounded-lg bg-surface-subtle hairline text-sm" />
              </div>
              <div>
                <label className="block font-semibold mb-1">النص الكامل</label>
                <textarea rows={5} value={editBody} onChange={(e) => setEditBody(e.target.value)} className="w-full p-2.5 rounded-lg bg-surface-subtle hairline text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">التصنيف</label>
                  <select value={editCat} onChange={(e) => setEditCat(e.target.value as NewsCategoryId)} className="w-full h-9 px-2 rounded-lg bg-surface-subtle hairline">
                    {NEWS_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.labelAr}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">التصنيف الفرعي</label>
                  <input value={editSub} onChange={(e) => setEditSub(e.target.value)} className="w-full h-9 px-2 rounded-lg bg-surface-subtle hairline" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">رابط الصورة</label>
                  <input dir="ltr" value={editImageUrl} onChange={(e) => setEditImageUrl(e.target.value)} className="w-full h-9 px-2 rounded-lg bg-surface-subtle hairline" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">مصدر الصورة</label>
                  <input value={editImageSource} onChange={(e) => setEditImageSource(e.target.value)} className="w-full h-9 px-2 rounded-lg bg-surface-subtle hairline" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">النص البديل للصورة (ALT)</label>
                <input value={editImageAlt} onChange={(e) => setEditImageAlt(e.target.value)} className="w-full h-9 px-2 rounded-lg bg-surface-subtle hairline" />
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editBreaking} onChange={(e) => setEditBreaking(e.target.checked)} />
                  <span className="font-semibold text-rose-600">وسم كخبر عاجل</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editImageIllustrative} onChange={(e) => setEditImageIllustrative(e.target.checked)} />
                  <span>صورة توضيحية</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingItem(null)} className="h-9 px-4 rounded-xl bg-surface hairline text-xs font-semibold">إلغاء</button>
              <button type="button" onClick={() => void handleSaveItemEdit()} className="h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold">حفظ التعديلات</button>
            </div>
          </div>
        </div>
      )}

      {/* Revisions History Modal */}
      {revisionItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-surface rounded-2xl border border-[var(--border-hairline)] max-w-lg w-full max-h-[80vh] overflow-y-auto p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">سجل التعديلات والمراجعة</h3>
              <button type="button" onClick={() => setRevisionItem(null)} className="p-1 text-ink-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs font-semibold text-ink-secondary">{revisionItem.title}</p>
            {!revisionItem.revisions || revisionItem.revisions.length === 0 ? (
              <p className="text-xs text-ink-muted py-4 text-center">لا توجد تعديلات مسجّلة بعد.</p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {revisionItem.revisions.map((r, i) => (
                  <div key={i} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink">{r.action} · {r.actor}</span>
                      <span className="text-[10px] text-ink-muted">{formatIraqDisplay(r.at)}</span>
                    </div>
                    <p className="text-ink-secondary">{r.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
