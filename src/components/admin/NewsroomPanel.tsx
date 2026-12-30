import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { NewsEditorialCover } from '../news/NewsEditorialCover';
import { NewsOpenRouterSettingsCard } from './NewsOpenRouterSettingsCard';
import { sanitizeNewsPlainText } from '../../lib/newsMediaSanitizer';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  type NewsAdminOverview,
  type NewsAiConfigResponse,
  type NewsRssSource,
} from '../../lib/newsTypes';
import {
  addNewsAiKey,
  deleteNewsAiKeyById,
  fetchNewsAdminOverview,
  fetchNewsAiConfig,
  performNewsItemAction,
  runNewsPipelineNow,
  saveNewsAdminConfig,
  testNewsAiConnection,
  testNewsRssSource,
} from '../../services/newsService';

type ToastKind = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
}

/**
 * Radically simplified ALMASAHA NEWSROOM control screen.
 * Shows only the 6 daily essentials:
 *   1. حالة غرفة الأخبار
 *   2. آخر عملية جلب
 *   3. عدد الأخبار الجديدة
 *   4. عدد الأخبار التي تم نشرها
 *   5. زر «جلب الأخبار الآن»
 *   6. سجل مختصر للأخطاء الحقيقية عند حدوثها
 *
 * Existing RSS sources, Gemini keys, and OpenRouter settings remain safely
 * accessible inside a single collapsed secondary section without cluttering daily use.
 */
export function NewsroomPanel() {
  const [overview, setOverview] = useState<NewsAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runMessage, setRunMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [toastState, setToastState] = useState<ToastState | null>(null);

  // Subtle collapsed settings area (sources & AI keys)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiConfig, setAiConfig] = useState<NewsAiConfigResponse | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [savingEngine, setSavingEngine] = useState(false);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [addingKey, setAddingKey] = useState(false);
  const [testingSourceId, setTestingSourceId] = useState<string | null>(null);
  const [unpublishingId, setUnpublishingId] = useState<string | null>(null);

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = Date.now();
    setToastState({ id, message, kind });
    window.setTimeout(() => {
      setToastState((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchNewsAdminOverview();
      setOverview(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'تعذّر تحميل بيانات غرفة الأخبار حالياً.'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadAi = useCallback(async () => {
    setLoadingAi(true);
    try {
      const cfg = await fetchNewsAiConfig();
      setAiConfig(cfg);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل إعدادات مفاتيح الذكاء الاصطناعي.', 'error');
    } finally {
      setLoadingAi(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (settingsOpen && !aiConfig && !loadingAi) {
      void loadAi();
    }
  }, [settingsOpen, aiConfig, loadingAi, loadAi]);

  const handleFetchNow = async () => {
    if (running) return;
    setRunning(true);
    setRunMessage(null);
    try {
      const res = await runNewsPipelineNow({ mode: 'full' });
      if (res.skippedLocked) {
        setRunMessage({
          text: 'دورة جلب تلقائية قيد التنفيذ حالياً. تم تحديث الحالة.',
          isError: false,
        });
      } else if (!res.ok) {
        setRunMessage({
          text: res.errorMessages?.[0] || res.message || 'تعذّر إتمام عملية الجلب.',
          isError: true,
        });
      } else {
        const parts: string[] = [];
        const freshCount = res.queuedForAi ?? res.timeAccepted ?? 0;
        parts.push(`أخبار جديدة: ${freshCount}`);
        parts.push(`نُشرت تلقائياً: ${res.published}`);
        if (res.rejectedOld > 0) parts.push(`رُفضت قديمة: ${res.rejectedOld}`);
        if (res.errors > 0) parts.push(`أخطاء: ${res.errors}`);
        setRunMessage({
          text: `اكتملت عملية الجلب — ${parts.join(' · ')}`,
          isError: res.errors > 0 && res.published === 0 && freshCount === 0,
        });
      }
      await loadOverview(true);
    } catch (err) {
      setRunMessage({
        text: err instanceof Error ? err.message : 'تعذّر تشغيل عملية الجلب.',
        isError: true,
      });
    } finally {
      setRunning(false);
    }
  };

  const handleToggleEngine = async () => {
    if (!overview || savingEngine) return;
    setSavingEngine(true);
    try {
      const next = {
        ...overview.config,
        engineEnabled: !overview.config.engineEnabled,
      };
      await saveNewsAdminConfig(next);
      toast(
        next.engineEnabled ? 'تم تفعيل التشغيل التلقائي لغرفة الأخبار.' : 'تم إيقاف التشغيل التلقائي مؤقتاً.',
        'success'
      );
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة المحرك.', 'error');
    } finally {
      setSavingEngine(false);
    }
  };

  const handleToggleSource = async (src: NewsRssSource) => {
    if (!overview) return;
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
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة المصدر.', 'error');
    }
  };

  const handleTestSource = async (src: NewsRssSource) => {
    setTestingSourceId(src.id);
    try {
      const res = await testNewsRssSource({ url: src.url, sourceId: src.id });
      if (res.ok) {
        toast(`يعمل ${src.name}: ${res.itemCount} خبر متاح (${res.latencyMs}ms)`, 'success');
      } else {
        toast(`تعذّر ${src.name}: ${res.error || 'لا يستجيب'}`, 'error');
      }
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر فحص المصدر.', 'error');
    } finally {
      setTestingSourceId(null);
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
      toast(err instanceof Error ? err.message : 'تعذّر إضافة مفتاح Gemini.', 'error');
    } finally {
      setAddingKey(false);
    }
  };

  const handleDeleteGeminiKey = async (keyId: string) => {
    try {
      const updated = await deleteNewsAiKeyById(keyId);
      setAiConfig(updated);
      toast('تم حذف المفتاح.', 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف المفتاح.', 'error');
    }
  };

  const handleTestGemini = async () => {
    setTestingAi(true);
    try {
      const res = await testNewsAiConnection();
      if (res.ok) {
        toast(`اتصال Gemini ناجح (${res.latencyMs}ms · ${res.model})`, 'success');
      } else {
        toast(`فشل اتصال Gemini: ${res.error || 'تحقق من المفتاح'}`, 'error');
      }
      if (res.config) setAiConfig(res.config);
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار اتصال Gemini.', 'error');
    } finally {
      setTestingAi(false);
    }
  };

  const handleUnpublish = async (itemId: string) => {
    setUnpublishingId(itemId);
    try {
      await performNewsItemAction(itemId, 'unpublish');
      toast('تم إلغاء نشر الخبر وإعادته للمراجعة.', 'success');
      await loadOverview(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة الخبر.', 'error');
    } finally {
      setUnpublishingId(null);
    }
  };

  // Real recent errors only (deduplicated, concise, max 8)
  const realErrors = useMemo(() => {
    if (!overview) return [];
    const seen = new Set<string>();
    const out: Array<{ id: string; at: string; source: string | null; message: string }> = [];

    if (overview.stats.schedulerAlert) {
      const msg = overview.stats.schedulerAlert.trim();
      if (msg && !seen.has(msg)) {
        seen.add(msg);
        out.push({
          id: 'scheduler-alert',
          at: overview.stats.lastFetchAt || overview.config.lastRunAt || new Date().toISOString(),
          source: 'النظام التلقائي',
          message: msg,
        });
      }
    }

    for (const log of overview.errorLogs ?? []) {
      const msg = (log.message || '').trim();
      if (!msg || seen.has(msg)) continue;
      seen.add(msg);
      out.push({
        id: log.id,
        at: log.at,
        source: log.sourceName || null,
        message: msg,
      });
      if (out.length >= 8) break;
    }

    return out;
  }, [overview]);

  // Derive single honest status
  const statusInfo = useMemo(() => {
    if (!overview) {
      return { label: '—', tone: 'muted' as const };
    }
    if (!overview.config.engineEnabled) {
      return { label: 'متوقفة', tone: 'stopped' as const };
    }
    const lastErrCount = overview.config.lastRunMetrics?.errors ?? 0;
    const hasRecentAlert = Boolean(overview.stats.schedulerAlert) || lastErrCount > 0;
    if (hasRecentAlert) {
      return { label: 'تعمل مع أخطاء', tone: 'warn' as const };
    }
    return { label: 'تعمل تلقائياً', tone: 'ok' as const };
  }, [overview]);

  const lastFetchIso = overview?.stats.lastFetchAt || overview?.config.lastRunAt || null;
  const newCountLastRun =
    overview?.config.lastRunMetrics?.queuedForAi ??
    overview?.config.lastRunMetrics?.timeAccepted ??
    0;
  const publishedTotal = overview?.stats.published ?? 0;
  const publishedToday = overview?.stats.todayPublished ?? 0;
  const latestPublished = useMemo(
    () => (overview?.publishedItems ?? []).slice(0, 8),
    [overview]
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

  return (
    <div dir="rtl" className="space-y-8 pb-12">
      {/* Inline toast notification */}
      {toastState && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 px-4 py-3 text-xs font-semibold border shadow-sm ${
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

      {/* Header + Single Primary Action */}
      <header className="border-b border-[var(--border-hairline)] pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-extrabold text-ink">غرفة الأخبار</h2>
          <p className="text-xs text-ink-muted">
            جلب تلقائي للأخبار الحديثة (آخر 24 ساعة فقط) ومعالجة ونشر تلقائي دون تدخل يدوي.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleFetchNow()}
          disabled={running}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-ink text-bg text-sm font-bold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer shrink-0"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جارٍ الجلب...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4" />
              <span>جلب الأخبار الآن</span>
            </>
          )}
        </button>
      </header>

      {/* Run feedback banner (honest result of latest manual run) */}
      {runMessage && (
        <div
          className={`px-4 py-3 text-xs font-medium border flex items-start gap-2.5 ${
            runMessage.isError
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
              : 'border-[var(--border-hairline)] bg-surface-subtle text-ink'
          }`}
        >
          {runMessage.isError ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          )}
          <span>{runMessage.text}</span>
        </div>
      )}

      {/* The 4 Core Indicators (Status, Last Fetch, New Items, Published Count) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[var(--border-hairline)] divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[var(--border-hairline)] bg-surface">
        <div className="p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-muted">حالة غرفة الأخبار</p>
          <p
            className={`text-lg font-extrabold flex items-center gap-2 ${
              statusInfo.tone === 'ok'
                ? 'text-emerald-700 dark:text-emerald-400'
                : statusInfo.tone === 'warn'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                statusInfo.tone === 'ok'
                  ? 'bg-emerald-600'
                  : statusInfo.tone === 'warn'
                  ? 'bg-amber-500'
                  : 'bg-rose-600'
              }`}
              aria-hidden="true"
            />
            <span>{statusInfo.label}</span>
          </p>
        </div>

        <div className="p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-muted">آخر عملية جلب</p>
          <p className="text-sm font-bold text-ink tabular-nums">
            {lastFetchIso ? formatIraqDisplay(lastFetchIso) : 'لم تُنفَّذ بعد'}
          </p>
        </div>

        <div className="p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-muted">الأخبار الجديدة (آخر دورة)</p>
          <p className="text-2xl font-extrabold text-ink tabular-nums">{newCountLastRun}</p>
        </div>

        <div className="p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-ink-muted">الأخبار المنشورة</p>
          <p className="text-2xl font-extrabold text-ink tabular-nums">
            {publishedTotal}
            <span className="text-xs font-medium text-ink-muted mr-2">
              (اليوم: {publishedToday})
            </span>
          </p>
        </div>
      </section>

      {/* Brief Real Error Log */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
          <h3 className="text-sm font-bold text-ink">سجل الأخطاء</h3>
          {realErrors.length > 0 && (
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
              {realErrors.length}
            </span>
          )}
        </div>

        {realErrors.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">
            لا توجد أخطاء مسجّلة في آخر دورات التشغيل.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
            {realErrors.map((err) => (
              <li key={err.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                <div className="space-y-0.5 min-w-0">
                  {err.source && (
                    <span className="font-bold text-rose-700 dark:text-rose-400 ml-2">
                      {err.source}:
                    </span>
                  )}
                  <span className="text-ink leading-relaxed">{err.message}</span>
                </div>
                <span className="text-[11px] text-ink-muted shrink-0 tabular-nums">
                  {formatIraqDisplay(err.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Latest Published News Preview (Uses Unified NewsEditorialCover) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
          <h3 className="text-sm font-bold text-ink">أحدث الأخبار المنشورة</h3>
          <Link
            to="/news"
            className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline"
          >
            <span>عرض صفحة الأخبار</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        {latestPublished.length === 0 ? (
          <p className="text-xs text-ink-muted py-4">
            لا توجد أخبار منشورة حالياً. عند توفر مصادر فعّالة ومفتاح ذكاء اصطناعي صالح ستُنشر الأخبار الحديثة تلقائياً.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
            {latestPublished.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex items-center gap-3.5"
              >
                <div className="w-24 sm:w-28 aspect-[16/10] shrink-0 overflow-hidden bg-surface-subtle">
                  <NewsEditorialCover item={item} variant="compact" />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-muted">
                    <span className="font-bold text-accent">{getNewsCategoryLabel(item.category)}</span>
                    <span>·</span>
                    <span>{item.sourceName}</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
                    </span>
                  </div>
                  <Link
                    to={`/news/${item.slug}`}
                    className="block text-sm font-bold text-ink hover:text-accent transition-colors line-clamp-2"
                  >
                    {sanitizeNewsPlainText(item.title)}
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnpublish(item.id)}
                  disabled={unpublishingId === item.id}
                  className="text-[11px] text-ink-muted hover:text-rose-600 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {unpublishingId === item.id ? '...' : 'إلغاء النشر'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Collapsed Secondary Settings (Preserves RSS Sources & AI Keys without Daily Clutter) */}
      <section className="border-t border-[var(--border-hairline)] pt-5">
        <button
          type="button"
          onClick={() => setSettingsOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
        >
          {settingsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          <span>إعدادات المصادر ومفاتيح الذكاء الاصطناعي</span>
        </button>

        {settingsOpen && overview && (
          <div className="mt-5 space-y-8">
            {/* Engine Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hairline)] p-4 bg-surface">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-ink">التشغيل التلقائي في الخلفية</p>
                <p className="text-[11px] text-ink-muted">
                  يعمل الخادم تلقائياً دون الحاجة لفتح المتصفح أو لوحة الإدارة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleEngine()}
                disabled={savingEngine}
                className={`px-3.5 py-1.5 text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                  overview.config.engineEnabled
                    ? 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-rose-600/40 text-rose-700 dark:text-rose-400'
                }`}
              >
                {overview.config.engineEnabled ? 'مفعّل — اضغط للإيقاف' : 'متوقف — اضغط للتفعيل'}
              </button>
            </div>

            {/* Gemini Keys */}
            <div className="space-y-3 border border-[var(--border-hairline)] p-4 bg-surface">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-accent" />
                  <span>مفاتيح Gemini لغرفة الأخبار</span>
                </h4>
                <button
                  type="button"
                  onClick={() => void handleTestGemini()}
                  disabled={testingAi}
                  className="text-xs font-semibold text-accent hover:underline cursor-pointer disabled:opacity-50"
                >
                  {testingAi ? 'جارٍ الاختبار...' : 'اختبار الاتصال'}
                </button>
              </div>

              {loadingAi ? (
                <p className="text-xs text-ink-muted">جارٍ تحميل المفاتيح...</p>
              ) : (
                <>
                  {aiConfig && aiConfig.keys.length > 0 ? (
                    <ul className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
                      {aiConfig.keys.map((k) => (
                        <li key={k.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <span className="font-bold text-ink">{k.label}</span>
                            <span className="mx-2 text-ink-muted font-mono">{k.maskedKey}</span>
                            {k.isPrimary && (
                              <span className="text-[10px] font-bold text-accent">أساسي</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteGeminiKey(k.id)}
                            aria-label="حذف المفتاح"
                            className="text-ink-muted hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      {aiConfig?.hasKey
                        ? `مفتاح مفعّل من بيئة الخادم (${aiConfig.maskedKey || aiConfig.keySource}).`
                        : 'لا يوجد مفتاح Gemini محفوظ بعد.'}
                    </p>
                  )}

                  <form onSubmit={(e) => void handleAddGeminiKey(e)} className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={newKeyLabel}
                      onChange={(e) => setNewKeyLabel(e.target.value)}
                      placeholder="اسم المفتاح (اختياري)"
                      className="sm:w-40 px-3 py-2 text-xs bg-transparent border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                    <input
                      type="password"
                      value={newKeyValue}
                      onChange={(e) => setNewKeyValue(e.target.value)}
                      placeholder="أدخل مفتاح Gemini API الجديد"
                      className="flex-1 px-3 py-2 text-xs bg-transparent border border-[var(--border-hairline)] text-ink focus:outline-none focus:border-accent"
                    />
                    <button
                      type="submit"
                      disabled={addingKey || !newKeyValue.trim()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold bg-ink text-bg cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة</span>
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* OpenRouter Settings (Preserved Intact) */}
            <NewsOpenRouterSettingsCard onToast={toast} onUpdated={() => void loadOverview(true)} />

            {/* RSS Sources List */}
            <div className="space-y-3 border border-[var(--border-hairline)] p-4 bg-surface">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-ink">
                  مصادر الأخبار ({overview.config.sources.filter((s) => s.enabled).length} مفعّل من {overview.config.sources.length})
                </h4>
              </div>
              <div className="divide-y divide-[var(--border-hairline)] max-h-96 overflow-y-auto">
                {overview.config.sources.map((src) => (
                  <div key={src.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-semibold text-ink truncate">{src.name}</p>
                      <p className="text-[11px] text-ink-muted truncate" dir="ltr">
                        {src.url}
                      </p>
                      {src.lastError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 truncate">
                          {src.lastError}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTestSource(src)}
                        disabled={testingSourceId === src.id}
                        className="text-[11px] text-accent hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {testingSourceId === src.id ? '...' : 'اختبار'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleSource(src)}
                        className={`text-[11px] font-bold cursor-pointer ${
                          src.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink-muted'
                        }`}
                      >
                        {src.enabled ? 'مفعّل' : 'متوقف'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
