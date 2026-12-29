import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  Newspaper,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  archiveOldNewsItems,
  deleteNewsAiApiKey,
  fetchNewsAdminOverview,
  fetchNewsAiConfig,
  performNewsItemAction,
  runNewsPipelineNow,
  saveNewsAdminConfig,
  saveNewsAiSettings,
  testNewsAiConnection,
  testNewsRssSource,
} from '../../services/newsService';
import {
  DEFAULT_TEST_CUTOFF_IRAQ_ISO,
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
  type NewsCategoryId,
  type NewsConfig,
  type NewsGeoScope,
  type NewsItem,
  type NewsRssSource,
} from '../../lib/newsTypes';
import { formatArabicDate } from '../../lib/utils';

type NewsroomTab = 'overview' | 'coverage' | 'sources' | 'gemini' | 'items' | 'automation';

export function NewsroomPanel() {
  const { toast } = useToast();
  const [tab, setTab] = useState<NewsroomTab>('overview');
  const [overview, setOverview] = useState<NewsAdminOverview | null>(null);
  const [config, setConfig] = useState<NewsConfig | null>(null);
  const [aiCfg, setAiCfg] = useState<NewsAiConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [testingSourceId, setTestingSourceId] = useState<string | null>(null);
  const [archiveDays, setArchiveDays] = useState(30);
  const [itemsFilter, setItemsFilter] = useState<'published' | 'review' | 'pending_ai' | 'rejected' | 'archived'>('review');

  // New RSS source form
  const [newSrcName, setNewSrcName] = useState('');
  const [newSrcUrl, setNewSrcUrl] = useState('');
  const [newSrcCountry, setNewSrcCountry] = useState('IQ');
  const [newSrcRegion, setNewSrcRegion] = useState<NewsGeoScope>('iraq');
  const [newSrcCats, setNewSrcCats] = useState<NewsCategoryId[]>(['politics', 'economy', 'culture', 'society']);

  // Isolated Newsroom Gemini key form
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-helium');
  const [geminiEnabled, setGeminiEnabled] = useState(true);
  const [testingGemini, setTestingGemini] = useState(false);
  const [savingGemini, setSavingGemini] = useState(false);
  const [retryingQueue, setRetryingQueue] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editCat, setEditCat] = useState<NewsCategoryId>('culture');
  const [editSub, setEditSub] = useState<string>('');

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

  const handleRunPipeline = async (mode: 'full' | 'ingest_only' | 'retry_queue' = 'full') => {
    if (mode === 'retry_queue') setRetryingQueue(true);
    else setRunningPipeline(true);
    try {
      const res = await runNewsPipelineNow({ mode, forceRetryAll: mode === 'retry_queue' });
      toast(res.message, res.errors > 0 ? 'info' : 'success');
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
    toast('تمت إضافة المصدر للمسودة. اضغط حفظ الإعدادات لتثبيته.', 'info');
  };

  const handleSaveGemini = async () => {
    setSavingGemini(true);
    try {
      const saved = await saveNewsAiSettings({
        apiKey: geminiKeyInput.trim() || undefined,
        model: geminiModel,
        enabled: geminiEnabled,
      });
      setAiCfg(saved);
      setGeminiKeyInput('');
      toast('تم حفظ إعدادات Gemini الخاصة بغرفة الأخبار بأمان وتشفير.', 'success');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ إعدادات Gemini.', 'error');
    } finally {
      setSavingGemini(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    try {
      const res = await testNewsAiConnection();
      if (res.ok) {
        toast(`اتصال Gemini ناجح (${res.model} · ${res.latencyMs}ms).`, 'success');
      } else {
        toast(`فشل الاتصال بـ Gemini: ${res.error || 'تحقق من المفتاح'}`, 'error');
      }
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار الاتصال.', 'error');
    } finally {
      setTestingGemini(false);
    }
  };

  const handleDeleteGeminiKey = async () => {
    try {
      const next = await deleteNewsAiApiKey();
      setAiCfg(next);
      toast('تم حذف مفتاح Gemini الخاص بغرفة الأخبار.', 'info');
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف المفتاح.', 'error');
    }
  };

  const handleItemAction = async (
    itemId: string,
    action: 'publish' | 'reject' | 'archive' | 'retry_ai' | 'reprocess' | 'edit' | 'delete',
    patch?: { title?: string; summary?: string; category?: string; subcategory?: string | null }
  ) => {
    try {
      await performNewsItemAction(itemId, action, patch);
      setEditingItemId(null);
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="ios-card-lg p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
            <Newspaper className="w-4 h-4" />
            <span>ALMASAHA NEWSROOM · مستقلة عن المحرر الذكي</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-ink">غرفة أخبار المساحة</h2>
          <p className="text-xs sm:text-sm text-ink-muted">
            تحكم كامل بالنطاق الجغرافي والمحافظات العراقية والتصنيفات ومصادر RSS ومحرك Gemini المستقل للأخبار.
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
            { id: 'coverage', label: 'نطاق الأخبار والدول', icon: Globe },
            { id: 'sources', label: 'مصادر RSS', icon: Rss },
            { id: 'gemini', label: 'إعدادات Gemini للأخبار', icon: KeyRound },
            { id: 'items', label: `الأخبار والمراجعة (${overview.stats.review + overview.stats.pendingAi})`, icon: Newspaper },
            { id: 'automation', label: 'النشر التلقائي والسجل', icon: Clock },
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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">محرك الأخبار</p>
              <p className={`text-sm font-bold ${config.engineEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                {config.engineEnabled ? 'يعمل' : 'متوقف'}
              </p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">حالة Gemini للأخبار</p>
              <p className={`text-sm font-bold ${aiCfg?.hasKey && aiCfg.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {!aiCfg?.hasKey ? 'بانتظار المفتاح' : !aiCfg.enabled ? 'معطّل' : aiCfg.lastTestStatus === 'ok' ? 'متصل وجاهز' : aiCfg.lastTestStatus === 'error' ? 'خطأ بالاتصال' : 'محفوظ (غير مختبر)'}
              </p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">مصادر RSS النشطة</p>
              <p className="text-sm font-bold text-ink tabular-nums">
                {overview.stats.activeSources} / {overview.stats.totalSources}
              </p>
            </div>
            <div className="ios-card p-4 space-y-1">
              <p className="text-[11px] text-ink-muted">الأخبار المنشورة</p>
              <p className="text-xl font-bold text-accent tabular-nums">{overview.stats.published}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">قيد المراجعة</p>
              <p className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">{overview.stats.review}</p>
            </div>
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">انتظار الذكاء</p>
              <p className="text-lg font-bold text-ink tabular-nums">{overview.stats.pendingAi}</p>
            </div>
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">مرفوضة</p>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">{overview.stats.rejected}</p>
            </div>
            <div className="ios-card p-4">
              <p className="text-[11px] text-ink-muted">مؤرشفة</p>
              <p className="text-lg font-bold text-ink-muted tabular-nums">{overview.stats.archived}</p>
            </div>
          </div>

          {/* Iraq clock & active cutoff strip */}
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
              <p className="text-[11px] text-ink-muted">مزود البحث الإخباري الاحتياطي</p>
              <p className={`text-sm font-bold ${overview.searchProviderStatus.configured ? 'text-emerald-600' : 'text-amber-600 dark:text-amber-400'}`}>
                {overview.searchProviderStatus.configured
                  ? `مهيأ (${overview.searchProviderStatus.provider.toUpperCase()})`
                  : 'غير مهيأ (لا يوجد مفتاح API)'}
              </p>
            </div>
          </div>

          {/* Pipeline funnel counters */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مكتشف (آخر دورة)</p>
              <p className="text-lg font-bold text-ink tabular-nums">{overview.stats.discovered}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مقبول زمنياً</p>
              <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{overview.stats.timeAccepted}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مرفوض (قديم)</p>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">{overview.stats.rejectedOld}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مرفوض (بلا تاريخ)</p>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">{overview.stats.rejectedNoDate}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">مكرر مدموج</p>
              <p className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">{overview.stats.duplicates}</p>
            </div>
            <div className="ios-card p-3.5">
              <p className="text-[11px] text-ink-muted">عولج بـ Gemini</p>
              <p className="text-lg font-bold text-accent tabular-nums">{overview.stats.processed}</p>
            </div>
          </div>

          {/* Iraq time cutoff control */}
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">ضبط تاريخ ووقت بداية الأخبار (توقيت العراق Asia/Baghdad)</h3>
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
                <option value="custom">تاريخ ووقت محدد (اختبار/تغطية)</option>
                <option value="dynamic_now">نافذة ديناميكية (آخر N ساعة)</option>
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
                  placeholder={DEFAULT_TEST_CUTOFF_IRAQ_ISO}
                  className="h-9 px-3 rounded-lg bg-surface hairline text-ink sm:col-span-2"
                />
              ) : (
                <div className="flex items-center gap-2 sm:col-span-2">
                  <span className="text-ink-muted">قبول الأخبار المنشورة خلال آخر:</span>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={config.timeFilter.dynamicWindowHours}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        timeFilter: {
                          ...config.timeFilter,
                          dynamicWindowHours: Math.max(1, Number(e.target.value) || 24),
                        },
                      })
                    }
                    className="w-20 h-9 px-2 rounded-lg bg-surface hairline text-center text-ink"
                  />
                  <span className="text-ink-muted">ساعة بتوقيت العراق</span>
                </div>
              )}
            </div>
            <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline text-xs cursor-pointer">
              <span className="font-semibold text-ink">التوازن التحريري (منع هيمنة الأخبار السياسية على العرض)</span>
              <input
                type="checkbox"
                checked={config.autoPublish.editorialBalance}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    autoPublish: { ...config.autoPublish, editorialBalance: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[var(--brand-accent)]"
              />
            </label>
          </div>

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

      {/* 2. NEWS COVERAGE CONTROL */}
      {tab === 'coverage' && (
        <div className="space-y-5">
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-ink">إعدادات نطاق الأخبار | NEWS COVERAGE CONTROL</h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  تُطبّق القواعد على الأخبار القادمة أثناء الجلب والتحليل والنشر، ولا تُحذف الأخبار القديمة تلقائياً.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="ios-tap h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>حفظ النطاق</span>
              </button>
            </div>

            {/* Scope presets */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-ink">اختيار سريع للنطاق الجغرافي</p>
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
                        active
                          ? 'bg-accent text-white border-accent'
                          : 'bg-surface text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Multi-select scopes */}
            <div className="flex flex-wrap gap-2 pt-1">
              {(
                [
                  { id: 'iraq', label: 'العراق' },
                  { id: 'arab', label: 'الدول العربية' },
                  { id: 'global', label: 'الأخبار العالمية' },
                ] as const
              ).map((s) => {
                const active = config.coverage.scopes.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleScope(s.id)}
                    className={`ios-tap h-9 px-4 rounded-xl text-xs font-semibold hairline inline-flex items-center gap-1.5 cursor-pointer ${
                      active ? 'bg-accent-soft text-accent border-accent/30' : 'bg-surface text-ink-muted'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Countries */}
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">التحكم بالدول (تفعيل / استبعاد)</h3>
                <p className="text-[11px] text-ink-muted">
                  إذا لم تحدد دولاً مسموحة بعينها، تُقبل كل دول النطاق المختار ما لم تُستبعد صراحةً. الدولة المستبعدة لا تُنشر أخبارها أبداً.
                </p>
              </div>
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
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 max-h-80 overflow-y-auto pl-1">
              {NEWS_COUNTRIES.map((c) => {
                const isAllowed = config.coverage.allowedCountries.includes(c.code);
                const isExcluded = config.coverage.excludedCountries.includes(c.code);
                return (
                  <div
                    key={c.code}
                    className={`p-2.5 rounded-xl hairline flex items-center justify-between gap-1.5 text-xs ${
                      isExcluded
                        ? 'bg-rose-500/10 border-rose-500/30'
                        : isAllowed
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-surface'
                    }`}
                  >
                    <span className="font-medium text-ink truncate" title={c.nameAr}>
                      {c.nameAr}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="تفعيل هذه الدولة فقط ضمن المسموح"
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
                        className={`w-6 h-6 rounded-md text-[10px] font-bold cursor-pointer ${
                          isAllowed ? 'bg-emerald-600 text-white' : 'bg-surface-subtle text-ink-muted'
                        }`}
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        title="استبعاد الدولة"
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
                        className={`w-6 h-6 rounded-md text-[10px] font-bold cursor-pointer ${
                          isExcluded ? 'bg-rose-600 text-white' : 'bg-surface-subtle text-ink-muted'
                        }`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Iraqi governorates */}
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">التحكم بالمحافظات والمناطق العراقية (18 محافظة)</h3>
                <p className="text-[11px] text-ink-muted">
                  يمكنك تغطية العراق بالكامل أو التركيز على محافظات محددة (مثل ديالى أو بغداد أو البصرة فقط).
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setConfig({
                    ...config,
                    coverage: {
                      ...config.coverage,
                      iraqAllGovernorates: !config.coverage.iraqAllGovernorates,
                    },
                  })
                }
                className={`ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline cursor-pointer ${
                  config.coverage.iraqAllGovernorates
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                }`}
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
                    className={`p-2 rounded-xl hairline flex items-center justify-between gap-1 text-xs ${
                      isExcluded
                        ? 'bg-rose-500/10 border-rose-500/30'
                        : isAllowed && !config.coverage.iraqAllGovernorates
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-surface'
                    }`}
                  >
                    <span className="truncate font-medium text-ink">{g.nameAr}</span>
                    <div className="flex gap-0.5 shrink-0">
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
                        className={`w-5 h-5 rounded text-[10px] font-bold cursor-pointer ${
                          isAllowed && !config.coverage.iraqAllGovernorates
                            ? 'bg-emerald-600 text-white'
                            : 'bg-surface-subtle text-ink-muted'
                        }`}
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
                        className={`w-5 h-5 rounded text-[10px] font-bold cursor-pointer ${
                          isExcluded ? 'bg-rose-600 text-white' : 'bg-surface-subtle text-ink-muted'
                        }`}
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
          <div className="ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">التحكم بمجالات وتصنيفات الأخبار (14 مجالاً)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {NEWS_CATEGORIES.map((cat) => {
                const enabled = config.coverage.enabledCategories.includes(cat.id);
                const sensitive = config.coverage.sensitiveCategories.includes(cat.id);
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
                    className={`ios-tap p-3 rounded-xl hairline text-right space-y-1 cursor-pointer transition-colors ${
                      enabled ? 'bg-accent-soft/60 border-accent/25' : 'bg-surface opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-ink">{cat.labelAr}</span>
                      <span className={`w-2 h-2 rounded-full ${enabled ? 'bg-emerald-500' : 'bg-rose-400'}`} />
                    </div>
                    {sensitive && (
                      <span className="block text-[10px] text-amber-700 dark:text-amber-300">
                        حساس — للمراجعة
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 hairline-t flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-ink-secondary">
                <span>عند عدم التأكد من موقع الخبر:</span>
                <select
                  value={config.coverage.uncertainLocationPolicy}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      coverage: {
                        ...config.coverage,
                        uncertainLocationPolicy: e.target.value === 'reject' ? 'reject' : 'review',
                      },
                    })
                  }
                  className="h-8 px-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                >
                  <option value="review">إرساله للمراجعة البشرية (موصى به)</option>
                  <option value="reject">رفضه وعدم نشره</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={archiveDays}
                  onChange={(e) => setArchiveDays(Number(e.target.value) || 0)}
                  className="w-16 h-8 px-2 rounded-lg bg-surface hairline text-xs text-center text-ink"
                />
                <button
                  type="button"
                  onClick={() => void handleArchiveOld()}
                  className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold text-ink hover:text-accent inline-flex items-center gap-1 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>أرشفة الأقدم من {archiveDays} يوماً</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. RSS SOURCES */}
      {tab === 'sources' && (
        <div className="space-y-5">
          <div className="ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">إضافة مصدر RSS جديد</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                placeholder="اسم المصدر (مثال: وكالة الأنباء)"
                value={newSrcName}
                onChange={(e) => setNewSrcName(e.target.value)}
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              />
              <input
                type="url"
                dir="ltr"
                placeholder="https://example.com/rss.xml"
                value={newSrcUrl}
                onChange={(e) => setNewSrcUrl(e.target.value)}
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              />
              <select
                value={newSrcRegion}
                onChange={(e) => {
                  const r = e.target.value as NewsGeoScope;
                  setNewSrcRegion(r);
                  if (r === 'iraq') setNewSrcCountry('IQ');
                  else if (r === 'global') setNewSrcCountry('GLOBAL');
                }}
                className="h-9 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              >
                <option value="iraq">العراق</option>
                <option value="arab">دولة عربية</option>
                <option value="global">عالمي</option>
              </select>
              <button
                type="button"
                onClick={handleAddSource}
                className="ios-tap h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة للمسودة</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {NEWS_CATEGORIES.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewSrcCats(toggleListItem(newSrcCats, c.id))}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium hairline cursor-pointer ${
                    newSrcCats.includes(c.id) ? 'bg-accent-soft text-accent border-accent/25' : 'bg-surface text-ink-muted'
                  }`}
                >
                  {c.labelAr}
                </button>
              ))}
            </div>
          </div>

          <div className="ios-card overflow-hidden">
            <div className="px-5 py-3.5 bg-surface-subtle/60 hairline-b flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">قائمة المصادر ({config.sources.length})</h3>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="ios-tap h-8 px-3.5 rounded-lg bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ المصادر</span>
              </button>
            </div>
            <div className="divide-y divide-[var(--border-hairline)]">
              {config.sources.map((src) => (
                <div key={src.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{src.name}</span>
                      <span className="text-[11px] text-ink-muted">
                        {src.region === 'iraq' ? 'العراق' : src.region === 'arab' ? getCountryNameAr(src.countryCode) : 'عالمي'}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          src.lastStatus === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : src.lastStatus === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-ink-muted'
                        }`}
                      >
                        {src.lastStatus === 'ok'
                          ? `متصل (مستخرج ${src.lastItemCount} · مقبول ${src.lastAcceptedCount ?? 0} · ${src.lastLatencyMs ?? 0}ms)`
                          : src.lastStatus === 'error'
                          ? `خطأ: ${src.lastError}`
                          : 'لم يُختبر بعد'}
                      </span>
                    </div>
                    <p dir="ltr" className="text-[11px] text-ink-muted truncate text-right">
                      {src.url}
                    </p>
                    {src.lastFetchedAt && (
                      <p className="text-[10px] text-ink-muted">
                        آخر جلب: {formatIraqDisplay(src.lastFetchedAt)}
                        {src.lastSuccessAt ? ` · آخر نجاح: ${formatIraqDisplay(src.lastSuccessAt)}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTestSource(src)}
                      disabled={testingSourceId === src.id}
                      className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold text-ink hover:text-accent inline-flex items-center gap-1 cursor-pointer"
                    >
                      {testingSourceId === src.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                      <span>اختبار</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig({
                          ...config,
                          sources: config.sources.map((s) => (s.id === src.id ? { ...s, enabled: !s.enabled } : s)),
                        })
                      }
                      className={`ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline cursor-pointer ${
                        src.enabled ? 'bg-emerald-500/10 text-emerald-700' : 'bg-surface text-ink-muted'
                      }`}
                    >
                      {src.enabled ? 'مفعّل' : 'معطّل'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig({
                          ...config,
                          sources: config.sources.filter((s) => s.id !== src.id),
                        })
                      }
                      aria-label={`حذف ${src.name}`}
                      className="ios-tap w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. ISOLATED GEMINI SETTINGS FOR NEWSROOM */}
      {tab === 'gemini' && (
        <div className="space-y-5">
          <div className="ios-card-lg p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
                  <KeyRound className="w-4 h-4" />
                  <span>NEWS AI ENGINE · معالجة معزولة عن المحرر</span>
                </div>
                <h3 className="text-lg font-bold text-ink">إعدادات Gemini للأخبار</h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  أدخل مفتاح Google AI Studio الخاص بغرفة الأخبار فقط. يُشفّر المفتاح بـ AES-256-GCM في خزنة الخادم ولا يُكشف في المتصفح أو السجلات.
                </p>
              </div>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold text-accent inline-flex items-center gap-1.5"
              >
                <span>Google AI Studio</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {aiCfg && aiCfg.warnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-1">
                {aiCfg.warnings.map((w, i) => (
                  <p key={i} className="text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-surface-subtle/60 space-y-1">
                <p className="text-[11px] text-ink-muted">حالة المفتاح المخزّن</p>
                <p className="text-sm font-bold text-ink">
                  {aiCfg?.hasKey ? `محفوظ ومشفّر (${aiCfg.maskedKey})` : 'لا يوجد مفتاح محفوظ'}
                </p>
                <p className="text-[11px] text-ink-muted">
                  المصدر:{' '}
                  {aiCfg?.keySource === 'vault'
                    ? 'خزنة غرفة الأخبار المشفّرة'
                    : aiCfg?.keySource === 'env_news'
                    ? 'متغير البيئة NEWS_GEMINI_API_KEY'
                    : aiCfg?.keySource === 'env_gemini'
                    ? 'متغير البيئة GEMINI_API_KEY'
                    : 'غير مضبوط'}
                </p>
                {aiCfg?.fallbackModels && aiCfg.fallbackModels.length > 0 && (
                  <p className="text-[10px] text-ink-muted">
                    النماذج الاحتياطية: {aiCfg.fallbackModels.join(' ← ')}
                  </p>
                )}
              </div>
              <div className="p-4 rounded-xl bg-surface-subtle/60 space-y-1">
                <p className="text-[11px] text-ink-muted">آخر اختبار اتصال</p>
                <p className={`text-sm font-bold ${aiCfg?.lastTestStatus === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : aiCfg?.lastTestStatus === 'error' ? 'text-rose-600' : 'text-ink-muted'}`}>
                  {aiCfg?.lastTestStatus === 'ok' ? 'متصل بنجاح' : aiCfg?.lastTestStatus === 'error' ? `خطأ: ${aiCfg.lastTestError}` : 'لم يُختبر بعد'}
                </p>
                {aiCfg?.lastTestedAt && (
                  <p className="text-[11px] text-ink-muted">{formatArabicDate(aiCfg.lastTestedAt)}</p>
                )}
              </div>
            </div>

            <div className="space-y-4 pt-2">
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface hairline cursor-pointer">
                <div>
                  <p className="text-sm font-bold text-ink">تفعيل محرك Gemini لغرفة الأخبار</p>
                  <p className="text-xs text-ink-muted">عند الإيقاف لا تُنشر أخبار ناقصة بل تُحفظ في انتظار المعالجة.</p>
                </div>
                <input
                  type="checkbox"
                  checked={geminiEnabled}
                  onChange={(e) => setGeminiEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[var(--brand-accent)]"
                />
              </label>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink">
                  {aiCfg?.hasKey ? 'استبدال مفتاح Google AI Studio (اختياري)' : 'إدخال مفتاح Google AI Studio'}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder="AIza..."
                  className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-sm text-ink placeholder:text-ink-muted"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink">نموذج Gemini للأخبار</label>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-sm text-ink"
                >
                  {(aiCfg?.availableModels ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.note}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSaveGemini}
                  disabled={savingGemini}
                  className="ios-tap h-10 px-5 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {savingGemini ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>حفظ الإعدادات والمفتاح</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestGemini}
                  disabled={testingGemini || !aiCfg?.hasKey}
                  className="ios-tap h-10 px-4 rounded-xl bg-surface hairline text-xs font-semibold text-ink hover:text-accent inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {testingGemini ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>اختبار الاتصال</span>
                </button>
                {aiCfg?.hasKey && (
                  <button
                    type="button"
                    onClick={handleDeleteGeminiKey}
                    className="ios-tap h-10 px-4 rounded-xl bg-rose-500/10 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف المفتاح</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. ITEMS & REVIEW QUEUE */}
      {tab === 'items' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'review', label: `للمراجعة (${overview.stats.review})` },
                { id: 'pending_ai', label: `انتظار Gemini (${overview.stats.pendingAi})` },
                { id: 'published', label: `منشورة (${overview.stats.published})` },
                { id: 'rejected', label: `مرفوضة (${overview.stats.rejected})` },
                { id: 'archived', label: `مؤرشفة (${overview.stats.archived})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setItemsFilter(f.id)}
                className={`ios-tap h-8 px-3.5 rounded-full text-xs font-semibold hairline cursor-pointer ${
                  itemsFilter === f.id ? 'bg-accent text-white border-accent' : 'bg-surface text-ink-secondary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {allItemsByFilter.length === 0 ? (
            <div className="ios-card p-10 text-center text-sm text-ink-muted">
              لا توجد أخبار في هذه القائمة حالياً.
            </div>
          ) : (
            <div className="space-y-3">
              {allItemsByFilter.map((item) => (
                <div key={item.id} className="ios-card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        <span className="font-semibold text-accent">{getNewsCategoryLabel(item.category)}</span>
                        {item.subcategory && (
                          <span>/ {getNewsSubcategoryLabel(item.category, item.subcategory)}</span>
                        )}
                        <span>·</span>
                        <span>{item.governorateNameAr || item.countryNameAr}</span>
                        <span>·</span>
                        <span>{item.sourceName}</span>
                        {item.additionalSources && item.additionalSources.length > 0 && (
                          <span className="text-accent">(+{item.additionalSources.length} مصادر مدموجة)</span>
                        )}
                        <span>·</span>
                        <span>{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                        {item.isSensitive && <span className="text-amber-700 dark:text-amber-300 font-semibold">حساس</span>}
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-ink leading-snug">{item.title}</h4>
                      <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2">{item.summary}</p>
                      {item.reviewReason && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">السبب: {item.reviewReason}</p>
                      )}
                      {item.lastError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          الخطأ{item.lastHttpStatus ? ` (HTTP ${item.lastHttpStatus})` : ''}: {item.lastError}
                        </p>
                      )}
                      {editingItemId === item.id && (
                        <div className="pt-2 flex flex-wrap items-center gap-2">
                          <select
                            value={editCat}
                            onChange={(e) => {
                              setEditCat(e.target.value as NewsCategoryId);
                              setEditSub('');
                            }}
                            className="h-8 px-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                          >
                            {NEWS_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>{c.labelAr}</option>
                            ))}
                          </select>
                          <select
                            value={editSub}
                            onChange={(e) => setEditSub(e.target.value)}
                            className="h-8 px-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                          >
                            <option value="">بدون تصنيف فرعي</option>
                            {(NEWS_CATEGORIES.find((c) => c.id === editCat)?.subcategories ?? []).map((sc) => (
                              <option key={sc.id} value={sc.id}>{sc.labelAr}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              void handleItemAction(item.id, 'edit', {
                                category: editCat,
                                subcategory: editSub || null,
                              })
                            }
                            className="ios-tap h-8 px-3 rounded-lg bg-accent text-white text-xs font-semibold cursor-pointer"
                          >
                            حفظ التصنيف
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs text-ink-secondary cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 hairline-t">
                    {item.status !== 'published' && (
                      <button
                        type="button"
                        onClick={() => void handleItemAction(item.id, 'publish')}
                        className="ios-tap h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>اعتماد ونشر</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItemId(item.id);
                        setEditCat(item.category);
                        setEditSub(item.subcategory || '');
                      }}
                      className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold text-ink hover:text-accent cursor-pointer"
                    >
                      تعديل التصنيف
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleItemAction(item.id, 'reprocess')}
                      className="ios-tap h-8 px-3 rounded-lg bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{item.status === 'pending_ai' ? 'معالجة الآن' : 'إعادة المعالجة'}</span>
                    </button>
                    {item.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => void handleItemAction(item.id, 'reject')}
                        className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>رفض</span>
                      </button>
                    )}
                    {item.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => void handleItemAction(item.id, 'archive')}
                        className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-semibold text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>أرشفة</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleItemAction(item.id, 'delete')}
                      className="ios-tap h-8 px-3 rounded-lg bg-rose-500/10 text-rose-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. AUTOMATION & LOGS */}
      {tab === 'automation' && (
        <div className="space-y-5">
          <div className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">إعدادات النشر التلقائي والجدولة (Cloudflare Cron)</h3>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="ios-tap h-8 px-3.5 rounded-lg bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ</span>
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold text-ink">تفعيل النشر التلقائي عبر Cron</span>
                <input
                  type="checkbox"
                  checked={config.autoPublish.enabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, enabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[var(--brand-accent)]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold text-ink">إرسال الأخبار الحساسة للمراجعة</span>
                <input
                  type="checkbox"
                  checked={config.autoPublish.requireReviewForSensitive}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, requireReviewForSensitive: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[var(--brand-accent)]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-surface hairline cursor-pointer">
                <span className="font-semibold text-ink">نشر الأخبار العادية الموثوقة تلقائياً</span>
                <input
                  type="checkbox"
                  checked={config.autoPublish.autoPublishNormal}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: { ...config.autoPublish, autoPublishNormal: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-[var(--brand-accent)]"
                />
              </label>
              <div className="flex items-center justify-between p-3 rounded-xl bg-surface hairline">
                <span className="font-semibold text-ink">الفاصل الافتراضي (دقائق)</span>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={config.autoPublish.intervalMinutes}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPublish: {
                        ...config.autoPublish,
                        intervalMinutes: Math.max(5, Number(e.target.value) || 12),
                      },
                    })
                  }
                  className="w-16 h-7 px-2 rounded-lg bg-surface-subtle text-center text-ink"
                />
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-surface-subtle/60 text-xs text-ink-secondary leading-relaxed space-y-1">
              <p className="font-bold text-ink">مسار الجدولة الجاهز (كل 12 دقيقة):</p>
              <p>تم تجهيز Worker مستقل داخل <code>workers/news-cron/</code> مضبوط على <code>*/12 * * * *</code> لاستدعاء <code>POST /api/news/admin/pipeline/cron</code> مع الترويسة السرية <code>x-cron-secret</code>.</p>
            </div>
          </div>

          <div className="ios-card overflow-hidden">
            <div className="px-5 py-3.5 bg-surface-subtle/60 hairline-b flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">سجل العمليات والأخطاء ({overview.logs.length})</h3>
            </div>
            <div className="divide-y divide-[var(--border-hairline)] max-h-96 overflow-y-auto">
              {overview.logs.length === 0 ? (
                <p className="p-6 text-center text-xs text-ink-muted">لا توجد سجلات بعد.</p>
              ) : (
                overview.logs.map((log) => (
                  <div key={log.id} className="px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className={`shrink-0 font-bold ${
                          log.level === 'error'
                            ? 'text-rose-600'
                            : log.level === 'warning'
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        [{log.stage}]
                      </span>
                      <span className="text-ink-secondary leading-relaxed">{log.message}</span>
                    </div>
                    <span className="text-[10px] text-ink-muted shrink-0">{formatArabicDate(log.at)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
