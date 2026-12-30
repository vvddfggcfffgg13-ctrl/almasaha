import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  formatIraqDisplay,
  NEWS_OPENROUTER_TASKS,
  type NewsOpenRouterConfigResponse,
  type NewsOpenRouterModelInfo,
  type NewsOpenRouterPriority,
  type NewsOpenRouterTaskId,
} from '../../lib/newsTypes';
import {
  deleteNewsOpenRouterKey,
  fetchNewsOpenRouterConfig,
  fetchNewsOpenRouterModels,
  saveNewsOpenRouterSettings,
  testNewsOpenRouterConnection,
} from '../../services/newsService';

interface NewsOpenRouterSettingsCardProps {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onUpdated?: () => void;
}

const DEFAULT_MODEL_OPTION: NewsOpenRouterModelInfo = {
  id: 'openrouter/free',
  name: 'OpenRouter Free Router (مجاني تلقائي)',
  isFree: true,
  contextLength: 128_000,
  supportsJsonMode: true,
  promptPricePerMillion: 0,
  completionPricePerMillion: 0,
};

export function NewsOpenRouterSettingsCard({
  onToast,
  onUpdated,
}: NewsOpenRouterSettingsCardProps) {
  const [cfg, setCfg] = useState<NewsOpenRouterConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [priority, setPriority] = useState<NewsOpenRouterPriority>('gemini_first');
  const [primaryModel, setPrimaryModel] = useState('openrouter/free');
  const [fallbackModel, setFallbackModel] = useState('openrouter/free');
  const [allowPaidModels, setAllowPaidModels] = useState(false);
  const [dailyTokenLimit, setDailyTokenLimit] = useState(0);
  const [taskModels, setTaskModels] = useState<Partial<Record<NewsOpenRouterTaskId, string>>>({});
  const [apiKeyInput, setApiKeyInput] = useState('');

  const [models, setModels] = useState<NewsOpenRouterModelInfo[]>([DEFAULT_MODEL_OPTION]);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const applyConfig = useCallback((next: NewsOpenRouterConfigResponse) => {
    setCfg(next);
    setEnabled(next.enabled);
    setPriority(next.priority);
    setPrimaryModel(next.primaryModel || 'openrouter/free');
    setFallbackModel(next.fallbackModel || 'openrouter/free');
    setAllowPaidModels(next.allowPaidModels);
    setDailyTokenLimit(next.dailyTokenLimit || 0);
    setTaskModels(next.taskModels ?? {});
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchNewsOpenRouterConfig();
      applyConfig(next);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تحميل إعدادات OpenRouter.', 'error');
    } finally {
      setLoading(false);
    }
  }, [applyConfig, onToast]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleLoadModels = async (includePaid = allowPaidModels) => {
    setLoadingModels(true);
    try {
      const res = await fetchNewsOpenRouterModels(includePaid);
      if (res.models.length > 0) setModels(res.models);
      if (res.error) onToast(res.error, 'error');
      else onToast(`تم تحديث قائمة النماذج (${res.models.length}).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر جلب قائمة نماذج OpenRouter.', 'error');
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveNewsOpenRouterSettings({
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        enabled,
        priority,
        primaryModel: primaryModel.trim() || 'openrouter/free',
        fallbackModel: fallbackModel.trim() || 'openrouter/free',
        allowPaidModels,
        dailyTokenLimit: Math.max(0, Math.floor(Number(dailyTokenLimit) || 0)),
        taskModels,
      });
      setApiKeyInput('');
      applyConfig(saved);
      onToast('تم حفظ إعدادات OpenRouter بنجاح.', 'success');
      onUpdated?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر حفظ إعدادات OpenRouter.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKey = async () => {
    setSaving(true);
    try {
      const next = await deleteNewsOpenRouterKey();
      applyConfig(next);
      onToast('تم حذف مفتاح OpenRouter من الخزنة.', 'info');
      onUpdated?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر حذف المفتاح.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestBanner(null);
    try {
      const res = await testNewsOpenRouterConnection({
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        primaryModel: primaryModel.trim() || 'openrouter/free',
        fallbackModel: fallbackModel.trim() || 'openrouter/free',
        allowPaidModels,
      });
      if (res.result.ok) {
        setTestBanner({
          ok: true,
          text: `الاتصال ناجح عبر ${res.result.usedModel} (${res.result.latencyMs}ms)${res.result.fallbackUsed ? ' — عبر النموذج الاحتياطي' : ''}.`,
        });
        onToast('نجح اختبار اتصال OpenRouter.', 'success');
      } else {
        setTestBanner({
          ok: false,
          text: res.result.error || 'فشل اختبار الاتصال.',
        });
        onToast(res.result.error || 'فشل اختبار OpenRouter.', 'error');
      }
      if (!apiKeyInput.trim()) await loadConfig();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر اختبار الاتصال.';
      setTestBanner({ ok: false, text: msg });
      onToast(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleRevertGeminiOnly = async () => {
    setSaving(true);
    try {
      const saved = await saveNewsOpenRouterSettings({
        enabled: false,
        priority: 'gemini_only',
      });
      applyConfig(saved);
      onToast('تمت العودة الفورية إلى وضع Gemini فقط دون المساس بأي بيانات.', 'success');
      onUpdated?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر التبديل إلى Gemini فقط.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const modelOptions = models.some((m) => m.id === primaryModel)
    ? models
    : [{ ...DEFAULT_MODEL_OPTION, id: primaryModel, name: primaryModel }, ...models];

  return (
    <div className="ios-card p-5 space-y-5 border border-line">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-ink tracking-wide">
            OPENROUTER AI SETTINGS
          </h3>
          <p className="text-[11px] text-ink-muted mt-0.5">
            مزوّد اختياري ومساند بجانب Gemini. افتراضياً يعمل بالنماذج المجانية فقط (openrouter/free)، ولا يؤثر تعطلُه على غرفة الأخبار أبداً.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRevertGeminiOnly()}
            disabled={saving || (!enabled && priority === 'gemini_only')}
            className="h-8 px-3 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink hover:text-accent inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>العودة إلى Gemini فقط</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLoadModels(allowPaidModels)}
            disabled={loadingModels}
            className="h-8 px-3 rounded-lg bg-surface-subtle hairline text-[11px] font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {loadingModels ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>تحديث النماذج</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-6 flex items-center justify-center text-xs text-ink-muted gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>جاري تحميل إعدادات OpenRouter...</span>
        </div>
      ) : (
        <>
          {cfg?.warnings && cfg.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-1">
              {cfg.warnings.map((w, i) => (
                <p key={i} className="text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* Status & Usage Summary */}
          {cfg && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[10px] text-ink-muted">حالة الاتصال</p>
                <p className={`text-xs font-bold mt-0.5 ${cfg.lastStatus === 'ok' ? 'text-emerald-600' : cfg.lastStatus === 'error' ? 'text-rose-600' : 'text-ink-secondary'}`}>
                  {cfg.hasKey
                    ? cfg.lastStatus === 'ok'
                      ? 'متصل'
                      : cfg.lastStatus === 'error'
                      ? 'خطأ في آخر تجربة'
                      : 'جاهز للاختبار'
                    : 'بدون مفتاح'}
                </p>
                <p className="text-[10px] text-ink-muted mt-0.5 truncate" dir="ltr">
                  {cfg.maskedKey || (cfg.envConfigured ? 'ENV' : '—')}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[10px] text-ink-muted">الاستدعاءات / الإخفاقات</p>
                <p className="text-xs font-bold text-ink mt-0.5 tabular-nums">
                  {cfg.totalCalls} / <span className="text-rose-600">{cfg.totalFailures}</span>
                </p>
                <p className="text-[10px] text-ink-muted mt-0.5 truncate">
                  {cfg.lastUsedModel || primaryModel}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[10px] text-ink-muted">إجمالي الرموز (Tokens)</p>
                <p className="text-xs font-bold text-ink mt-0.5 tabular-nums">
                  {cfg.totalTokens.toLocaleString()}
                </p>
                <p className="text-[10px] text-ink-muted mt-0.5 tabular-nums">
                  إدخال {cfg.totalInputTokens} · إخراج {cfg.totalOutputTokens}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-subtle hairline">
                <p className="text-[10px] text-ink-muted">التكلفة المقدّرة (USD)</p>
                <p className="text-xs font-bold text-ink mt-0.5 tabular-nums">
                  ${cfg.totalCostUsd.toFixed(4)}
                </p>
                <p className="text-[10px] text-ink-muted mt-0.5 truncate">
                  {cfg.lastUsedAt ? formatIraqDisplay(cfg.lastUsedAt) : 'لم يُستخدم بعد'}
                </p>
              </div>
            </div>
          )}

          {/* Toggle & Priority */}
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                <span>تفعيل OpenRouter في غرفة الأخبار</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={allowPaidModels}
                  onChange={(e) => setAllowPaidModels(e.target.checked)}
                />
                <span>السماح بالنماذج المدفوعة (افتراضياً: معطّل — مجاني فقط)</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">أولوية المزوّد</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as NewsOpenRouterPriority)}
                  className="w-full h-9 px-2.5 rounded-xl bg-surface hairline text-ink"
                >
                  <option value="gemini_only">Gemini فقط</option>
                  <option value="gemini_first">Gemini أولاً ثم OpenRouter</option>
                  <option value="openrouter_first">OpenRouter أولاً ثم Gemini</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">سقف الرموز اليومي (0 = بلا سقف)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={dailyTokenLimit}
                  onChange={(e) => setDailyTokenLimit(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-2.5 rounded-xl bg-surface hairline text-ink tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Key Management */}
          <div className="grid sm:grid-cols-12 gap-2.5 items-end text-xs">
            <div className="sm:col-span-6">
              <label className="block text-[11px] text-ink-muted mb-1">
                مفتاح OpenRouter API (مشفّر في الخادم، لا يُعرض بعد الحفظ)
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-2.5" />
                <input
                  type="password"
                  dir="ltr"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={cfg?.hasKey ? `محفوظ (${cfg.maskedKey || '****'}) — أدخل مفتاحاً جديداً للاستبدال` : 'sk-or-v1-...'}
                  className="w-full h-9 pr-9 pl-3 rounded-xl bg-surface hairline text-ink"
                />
              </div>
            </div>
            <div className="sm:col-span-3">
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={testing}
                className="w-full h-9 px-3 rounded-xl bg-surface-subtle hairline text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>اختبار الاتصال</span>
              </button>
            </div>
            <div className="sm:col-span-3">
              <button
                type="button"
                onClick={() => void handleDeleteKey()}
                disabled={saving || cfg?.keySource !== 'vault'}
                className="w-full h-9 px-3 rounded-xl bg-surface hairline text-xs font-semibold text-rose-600 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف المفتاح</span>
              </button>
            </div>
          </div>

          {testBanner && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                testBanner.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
              }`}
            >
              {testBanner.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{testBanner.text}</span>
            </div>
          )}

          {/* Primary & Fallback Models */}
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">النموذج الأساسي (Primary Model)</label>
              <select
                value={primaryModel}
                onChange={(e) => setPrimaryModel(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface hairline text-ink"
                dir="ltr"
              >
                {modelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} {m.isFree ? '(FREE)' : '(PAID)'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-ink-muted mb-1">النموذج الاحتياطي (Fallback Model)</label>
              <select
                value={fallbackModel}
                onChange={(e) => setFallbackModel(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface hairline text-ink"
                dir="ltr"
              >
                {modelOptions.map((m) => (
                  <option key={`fb-${m.id}`} value={m.id}>
                    {m.id} {m.isFree ? '(FREE)' : '(PAID)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Per-task Model Routing */}
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-ink-secondary">توجيه النماذج حسب المهمة (اختياري — الافتراضي يستخدم النموذج الأساسي)</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px]">
              {NEWS_OPENROUTER_TASKS.map((t) => (
                <div key={t.id} className="space-y-1">
                  <label className="text-ink-muted block">{t.labelAr}</label>
                  <select
                    value={taskModels[t.id] || ''}
                    onChange={(e) =>
                      setTaskModels((prev) => ({
                        ...prev,
                        [t.id]: e.target.value,
                      }))
                    }
                    className="w-full h-8 px-2 rounded-lg bg-surface hairline text-ink"
                    dir="ltr"
                  >
                    <option value="">Default ({primaryModel})</option>
                    {modelOptions.map((m) => (
                      <option key={`${t.id}-${m.id}`} value={m.id}>
                        {m.id} {m.isFree ? '(FREE)' : '(PAID)'}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-ink-muted">
              {cfg?.lastError && cfg.lastStatus === 'error'
                ? `آخر خطأ مسجّل: ${cfg.lastError}`
                : 'يتم التبديل التلقائي إلى Gemini عند أي خطأ أو انتهاء مهلة أو نفاد رصيد في OpenRouter.'}
            </p>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ إعدادات OpenRouter</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
