import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  CheckCircle2,
  Cpu,
  DollarSign,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useAiStatus } from '../../contexts/AiStatusContext';
import { useToast } from '../../contexts/ToastContext';
import {
  addAiKey,
  bulkImportGeminiKeys,
  clearAiOperationLogs,
  deleteAiKey,
  fetchAiConfig,
  fetchAiMonitor,
  listSmartEditorJobs,
  reorderAiKeys,
  setActiveAiKey,
  testAiKeyConnection,
  testAllAiProviders,
  testCloudflareAiConnection,
  updateAiAlertConfig,
  updateAiFailoverPolicy,
  updateAiFlags,
  updateAiKey,
  updateAiRouting,
  verifyAvailableModels,
} from '../../services/aiService';
import { AiUsageMonitorSection } from './AiUsageMonitorSection';
import {
  DEFAULT_AI_PROVIDER_CATALOG,
  type AiConfigResponse,
  type AiEditorJobStats,
  type AiErrorCode,
  type AiModelsVerificationResponse,
  type AiMonitorSnapshot,
  type AiProviderId,
  type AiProviderTestAllResponse,
  type AiQuotaThreshold,
  type AiRoutingPrefs,
  type BulkGeminiImportResponse,
  type PublicAiKeyMetadata,
} from '../../lib/aiTypes';

type SettingsTabId =
  | 'providers'
  | 'keys'
  | 'models'
  | 'usage'
  | 'quotas'
  | 'logs'
  | 'alerts';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'providers', label: 'المزودون', icon: Server },
  { id: 'keys', label: 'المفاتيح والاتصال', icon: KeyRound },
  { id: 'models', label: 'النماذج', icon: Sliders },
  { id: 'usage', label: 'استهلاك الموارد', icon: BarChart3 },
  { id: 'quotas', label: 'التكاليف والحصص', icon: DollarSign },
  { id: 'logs', label: 'سجل العمليات', icon: Activity },
  { id: 'alerts', label: 'التنبيهات', icon: Bell },
];

const TASK_ROUTE_ROWS: Array<{
  key: 'article' | 'news' | 'poem' | 'edit_text' | 'proofread' | 'ask' | 'search' | 'text' | 'image';
  label: string;
  desc: string;
  imageOnly?: boolean;
}> = [
  { key: 'article', label: 'المقالات والدراسات', desc: 'استوديو الإنتاج التحريري والمحرر الذكي' },
  { key: 'news', label: 'غرفة الأخبار', desc: 'معالجة الأخبار العربية وتصنيفها وتنقيحها' },
  { key: 'poem', label: 'الشعر والقصائد', desc: 'كتابة وتحرير القصائد والنصوص الأدبية' },
  { key: 'edit_text', label: 'التحرير وإعادة الصياغة', desc: 'تطوير الأسلوب والسبك والمراجعة الشاملة' },
  { key: 'proofread', label: 'التدقيق اللغوي', desc: 'مهام قصيرة وسريعة للنحو والإملاء' },
  { key: 'ask', label: 'مساعد اسأل المساحة', desc: 'الردود الفورية المستندة إلى أرشيف المجلة' },
  { key: 'search', label: 'البحث وتحليل النتائج', desc: 'فهم طلبات البحث العربية والإنجليزية وتحليل الكيانات' },
  { key: 'text', label: 'المهام النصية العامة', desc: 'التلخيص والاستعلامات الافتراضية' },
  { key: 'image', label: 'توليد الصور والأغلفة التوضيحية', desc: 'مفصول صارماً عن نماذج النصوص (Gemini أو Cloudflare FLUX فقط)', imageOnly: true },
];

function errorCodeLabel(code?: AiErrorCode | null): string | null {
  switch (code) {
    case 'invalid_key':
      return 'مفتاح غير صالح أو مرفوض';
    case 'billing_error':
      return 'الرصيد غير كافٍ أو الفوترة متوقفة';
    case 'model_not_found':
      return 'النموذج غير متوفر';
    case 'timeout':
      return 'انتهت مهلة الاستجابة';
    case 'quota_exceeded':
      return 'تجاوز الحصة المتاحة';
    case 'rate_limited':
      return 'حد الطلبات المؤقت';
    case 'network_error':
      return 'خطأ اتصال شبكي';
    case 'invalid_request':
      return 'طلب غير متوافق مع النموذج';
    case 'payload_too_large':
      return 'حجم النص كبير جداً';
    case 'empty_response':
      return 'استجابة فارغة';
    case 'upstream_error':
      return 'عطل مؤقت لدى المزود';
    default:
      return null;
  }
}

function statusMeta(
  status: PublicAiKeyMetadata['lastStatus'],
  errorCode?: AiErrorCode | null
) {
  if (status === 'ok') {
    return {
      label: 'متصل بنجاح',
      cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (status === 'quota_exceeded' || errorCode === 'quota_exceeded' || errorCode === 'rate_limited') {
    return {
      label: errorCode === 'rate_limited' ? 'حد الطلبات المؤقت' : 'تجاوز الحصة / حد الاستخدام',
      cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    };
  }
  if (status === 'error') {
    const specific = errorCodeLabel(errorCode);
    return {
      label: specific ?? 'خطأ في الاتصال',
      cls:
        errorCode === 'timeout' || errorCode === 'upstream_error'
          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
          : 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
    };
  }
  return {
    label: 'لم يُختبر بعد',
    cls: 'bg-surface-subtle text-ink-muted',
  };
}

export function AiSettingsPanel() {
  const { role } = useAuth();
  const { applyLocalStatus } = useAiStatus();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTabId>('providers');
  const [config, setConfig] = useState<AiConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingFlags, setSavingFlags] = useState<'ask' | 'badge' | null>(null);
  const [savingNew, setSavingNew] = useState(false);
  const savingNewRef = useRef(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Add new key form
  const [newLabel, setNewLabel] = useState('');
  const [newProvider, setNewProvider] = useState<AiProviderId>('gemini');
  const [newModel, setNewModel] = useState('gemini-helium');
  const [customModel, setCustomModel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [newCloudflareAccountId, setNewCloudflareAccountId] = useState('');
  const [newSetActive, setNewSetActive] = useState(true);

  // Gemini bulk import state
  const [bulkRawKeys, setBulkRawKeys] = useState('');
  const [bulkModel, setBulkModel] = useState('gemini-helium');
  const [bulkLabelPrefix, setBulkLabelPrefix] = useState('Gemini Key');
  const [bulkTestKeys, setBulkTestKeys] = useState(true);
  const [importingBulk, setImportingBulk] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkGeminiImportResponse | null>(null);

  // Edit/replace existing key modal state
  const [editingKey, setEditingKey] = useState<PublicAiKeyMetadata | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editProvider, setEditProvider] = useState<AiProviderId>('gemini');
  const [editModel, setEditModel] = useState('');
  const [editCustomModel, setEditCustomModel] = useState('');
  const [editApiKey, setEditApiKey] = useState('');
  const [editCloudflareAccountId, setEditCloudflareAccountId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Live model verification, test-all & per-key diagnostics
  const [checkingModels, setCheckingModels] = useState<string | null>(null);
  const [formModelsResult, setFormModelsResult] = useState<AiModelsVerificationResponse | null>(null);
  const [keyModelsResults, setKeyModelsResults] = useState<Record<string, AiModelsVerificationResponse>>({});
  const [keyTestDiagnostics, setKeyTestDiagnostics] = useState<
    Record<string, { errorCode?: AiErrorCode; httpStatus?: number; suggestedModel?: string | null }>
  >({});
  const [testingAll, setTestingAll] = useState(false);
  const [testAllResult, setTestAllResult] = useState<AiProviderTestAllResponse | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [jobStats, setJobStats] = useState<AiEditorJobStats | null>(null);
  const [jobsStorageBackend, setJobsStorageBackend] = useState<string | null>(null);

  // Cloudflare test & routing state
  const [testingCloudflare, setTestingCloudflare] = useState(false);
  const [cfTestResult, setCfTestResult] = useState<{
    ok: boolean;
    model: string;
    latencyMs: number;
    sample?: string;
    error?: string;
  } | null>(null);
  const [savingRouting, setSavingRouting] = useState(false);

  // AI Usage & Cost Monitor state
  const [monitor, setMonitor] = useState<AiMonitorSnapshot | null>(null);
  const [monitorLoading, setMonitorLoading] = useState(false);
  const [monitorRefreshing, setMonitorRefreshing] = useState(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, jobsData] = await Promise.all([
        fetchAiConfig(),
        listSmartEditorJobs().catch(() => null),
      ]);
      setConfig(data);
      if (jobsData) {
        setJobStats(jobsData.stats);
        setJobsStorageBackend(jobsData.storageBackend);
      }
      applyLocalStatus({
        askAlmasahaEnabled: data.askAlmasahaEnabled,
        showAiBadge: data.showAiBadge,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تحميل إعدادات الذكاء الاصطناعي.');
    } finally {
      setLoading(false);
    }
  }, [applyLocalStatus]);

  const loadMonitor = useCallback(async (forceOfficial = false) => {
    if (forceOfficial) setMonitorRefreshing(true);
    else setMonitorLoading(true);
    setMonitorError(null);
    try {
      const snap = await fetchAiMonitor(forceOfficial);
      setMonitor(snap);
    } catch (err) {
      setMonitorError(err instanceof Error ? err.message : 'تعذّر تحميل بيانات مراقبة الاستهلاك.');
    } finally {
      setMonitorLoading(false);
      setMonitorRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (role === 'founder') {
      void loadConfig();
      void loadMonitor(false);
    }
  }, [role, loadConfig, loadMonitor]);

  if (role !== 'founder') {
    return (
      <div className="admin-glass-panel p-6 text-center space-y-2">
        <ShieldCheck className="w-7 h-7 mx-auto text-rose-600" />
        <h2 className="text-base font-bold text-ink">صلاحية مقصورة على المؤسس الأعلى فقط</h2>
        <p className="text-xs text-ink-muted">
          لا تتوفر إدارة مزودي الذكاء الاصطناعي ومفاتيح API ومراقبة الاستهلاك لغير حساب المؤسس الأعلى.
        </p>
      </div>
    );
  }

  const providers =
    config?.providers && config.providers.length > 0
      ? config.providers
      : DEFAULT_AI_PROVIDER_CATALOG;
  const selectedProviderMeta = providers.find((p) => p.id === newProvider) ?? providers[0];
  const editProviderMeta = providers.find((p) => p.id === editProvider) ?? providers[0];
  const routing: AiRoutingPrefs = config?.routing ?? {
    defaultProvider: 'gemini',
    textProvider: 'auto',
    imageProvider: 'cloudflare',
    cloudflareTextModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    cloudflareImageModel: '@cf/black-forest-labs/flux-1-schnell',
    autoFallback: true,
    updatedAt: '',
  };

  const handleSaveRouting = async (
    patch: Partial<
      Pick<
        AiRoutingPrefs,
        'defaultProvider' | 'textProvider' | 'imageProvider' | 'cloudflareTextModel' | 'autoFallback' | 'taskRoutes'
      >
    >
  ) => {
    if (savingRouting) return;
    setSavingRouting(true);
    try {
      const res = await updateAiRouting(patch);
      if (res.config) setConfig(res.config);
      else if (config) setConfig({ ...config, routing: res.routing });
      toast('تم حفظ تفضيلات التوجيه والنماذج بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ تفضيلات التوجيه.', 'error');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleTestCloudflare = async () => {
    if (testingCloudflare) return;
    setTestingCloudflare(true);
    setCfTestResult(null);
    try {
      const res = await testCloudflareAiConnection(routing.cloudflareTextModel);
      if (res.config) setConfig(res.config);
      setCfTestResult({
        ok: res.ok,
        model: res.model,
        latencyMs: res.latencyMs,
        sample: res.sample,
        error: res.error,
      });
      if (res.ok) toast(`نجح اتصال Cloudflare Workers AI (${res.latencyMs}ms).`, 'success');
      else toast(res.error || 'تعذّر الاتصال بـ Cloudflare Workers AI.', 'error');
      void loadMonitor(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر اختبار Cloudflare Workers AI.';
      setCfTestResult({ ok: false, model: routing.cloudflareTextModel, latencyMs: 0, error: msg });
      toast(msg, 'error');
    } finally {
      setTestingCloudflare(false);
    }
  };

  const handleProviderChange = (nextProvider: AiProviderId) => {
    setNewProvider(nextProvider);
    setCustomModel('');
    setSaveFeedback(null);
    setFormModelsResult(null);
    const meta = providers.find((p) => p.id === nextProvider);
    const recommended = meta?.models.find((m) => m.recommended)?.id ?? meta?.models[0]?.id ?? '';
    setNewModel(recommended);
  };

  const handleVerifyFormModels = async () => {
    const modelToCheck = customModel.trim() || newModel;
    setCheckingModels('form');
    setFormModelsResult(null);
    try {
      const res = await verifyAvailableModels({
        provider: newProvider,
        model: modelToCheck || undefined,
        apiKey: newApiKey.trim() || undefined,
      });
      setFormModelsResult(res);
      if (res.ok) {
        if (res.checkedModelValid === false) toast(`النموذج «${res.checkedModel}» غير متاح لهذا المزود.`, 'error');
        else toast(`تم التحقق من ${res.models.length} نموذج متاح.`, 'success');
      } else {
        toast(res.error || 'تعذّر التحقق من النماذج المتاحة.', 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر التحقق من النماذج المتاحة.', 'error');
    } finally {
      setCheckingModels(null);
    }
  };

  const handleVerifySavedKeyModels = async (k: PublicAiKeyMetadata) => {
    setCheckingModels(k.id);
    try {
      const res = await verifyAvailableModels({
        provider: k.provider,
        keyId: k.id,
        model: k.model,
      });
      setKeyModelsResults((prev) => ({ ...prev, [k.id]: res }));
      if (res.ok) {
        if (res.checkedModelValid === false) toast(`النموذج «${k.model}» غير متاح حالياً لهذا المفتاح.`, 'error');
        else toast(`تم التحقق من النماذج المتاحة (${res.models.length}).`, 'success');
      } else {
        toast(res.error || 'تعذّر التحقق من النماذج المتاحة.', 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر التحقق من النماذج المتاحة.', 'error');
    } finally {
      setCheckingModels(null);
    }
  };

  const handleApplySuggestedModel = async (k: PublicAiKeyMetadata, suggestedModel: string) => {
    setBusyId(k.id);
    try {
      const updated = await updateAiKey({ id: k.id, model: suggestedModel });
      setConfig(updated);
      setKeyTestDiagnostics((prev) => {
        const next = { ...prev };
        delete next[k.id];
        return next;
      });
      setKeyModelsResults((prev) => {
        const next = { ...prev };
        delete next[k.id];
        return next;
      });
      toast(`تم تحديث نموذج «${k.label}» إلى ${suggestedModel}. اضغط «اختبار» للتأكد.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث النموذج.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingNewRef.current || savingNew) return;
    setSaveFeedback(null);

    const trimmedKey = newApiKey.trim();
    if (!trimmedKey) {
      const msg = 'يرجى إدخال مفتاح API أولاً.';
      setSaveFeedback({ type: 'error', text: msg });
      toast(msg, 'error');
      return;
    }
    if (trimmedKey.length < 10 || trimmedKey.length > 512) {
      const msg = 'طول مفتاح API غير صالح. تأكد من نسخ المفتاح كاملاً دون مسافات إضافية.';
      setSaveFeedback({ type: 'error', text: msg });
      toast(msg, 'error');
      return;
    }

    const chosenModel = customModel.trim() || newModel;
    if (!chosenModel) {
      const msg = 'يرجى اختيار نموذج مدعوم للمزود المحدد.';
      setSaveFeedback({ type: 'error', text: msg });
      toast(msg, 'error');
      return;
    }

    const resolvedLabel =
      newLabel.trim() ||
      (newProvider === 'cloudflare'
        ? 'Cloudflare AI Account'
        : `مفتاح ${selectedProviderMeta?.shortLabel ?? newProvider}`);

    const trimmedCfAccountId = newCloudflareAccountId.trim();
    if (newProvider === 'cloudflare' && trimmedCfAccountId && !/^[a-f0-9]{16,64}$/i.test(trimmedCfAccountId)) {
      const msg = 'معرّف حساب Cloudflare Account ID غير صالح (يجب أن يكون 16–64 محرفاً سداسياً عشوائياً).';
      setSaveFeedback({ type: 'error', text: msg });
      toast(msg, 'error');
      return;
    }

    savingNewRef.current = true;
    setSavingNew(true);
    try {
      const updated = await addAiKey({
        label: resolvedLabel,
        provider: newProvider,
        model: chosenModel,
        apiKey: trimmedKey,
        ...(newProvider === 'cloudflare' && trimmedCfAccountId
          ? { cloudflareAccountId: trimmedCfAccountId }
          : {}),
        setActive: newSetActive,
        enabled: true,
      });
      const verifiedRecord = updated.keys.find(
        (k) => k.label === resolvedLabel && k.provider === newProvider && k.model === chosenModel
      );
      if (!verifiedRecord) {
        throw new Error('لم يتم التحقق من حفظ المفتاح الجديد ضمن السجلات المسترجعة من الخادم.');
      }
      setConfig(updated);
      setError(null);
      setNewLabel('');
      setNewApiKey('');
      setNewCloudflareAccountId('');
      setCustomModel('');
      const storageNote = updated.persistent
        ? updated.storageBackend === 'cloudflare_kv'
          ? 'في Cloudflare KV بشكل دائم ومشفّر'
          : 'في خزنة Supabase بشكل دائم ومشفّر'
        : 'في ذاكرة الخادم المؤقتة فقط (غير دائم بعد إعادة التشغيل)';
      setSaveFeedback({
        type: 'success',
        text: `تم حفظ المفتاح «${resolvedLabel}» ${storageNote} بنجاح (إجمالي المفاتيح المحفوظة: ${updated.keys.length}).`,
      });
      toast('تم التحقق من حفظ المفتاح مشفّراً على الخادم بنجاح.', 'success');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'تعذّر حفظ المفتاح على الخادم.';
      setSaveFeedback({ type: 'error', text: errMsg });
      toast(errMsg, 'error');
    } finally {
      savingNewRef.current = false;
      setSavingNew(false);
    }
  };

  const detectedBulkCount = bulkRawKeys
    .split(/[\r\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean).length;

  const handleBulkImportGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    if (importingBulk) return;
    if (!bulkRawKeys.trim()) {
      toast('يرجى لصق مفتاح Gemini واحد على الأقل للاستيراد.', 'error');
      return;
    }
    setImportingBulk(true);
    setBulkResult(null);
    try {
      const res = await bulkImportGeminiKeys({
        rawKeys: bulkRawKeys,
        model: bulkModel,
        labelPrefix: bulkLabelPrefix.trim() || 'Gemini Key',
        testKeys: bulkTestKeys,
      });
      setBulkResult(res);
      if (res.config) setConfig(res.config);
      setBulkRawKeys('');
      toast(
        `اكتمل الاستيراد: أُضيف ${res.addedCount} من أصل ${res.totalDetected} (مكرر ${res.duplicateCount}، غير صالح ${res.invalidFormatCount}).`,
        res.addedCount > 0 ? 'success' : 'info'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ الاستيراد الجماعي.', 'error');
    } finally {
      setImportingBulk(false);
    }
  };

  const handleActivate = async (keyId: string | null) => {
    setBusyId(keyId ?? 'env');
    try {
      const updated = await setActiveAiKey(keyId);
      setConfig(updated);
      toast(
        keyId ? 'تم تفعيل المفتاح بنجاح.' : 'تم التحويل إلى مفتاح الخادم الافتراضي.',
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تغيير المفتاح النشط.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (keyId?: string) => {
    const targetId = keyId ?? config?.activeKeyId ?? 'test-active';
    const targetRecord = keyId ? config?.keys.find((k) => k.id === keyId) : undefined;
    setBusyId(keyId ?? 'test-active');
    try {
      if (targetRecord?.provider === 'cloudflare') {
        const cfRes = await testCloudflareAiConnection(targetRecord.model, targetRecord.id);
        if (cfRes.config) setConfig(cfRes.config);
        if (cfRes.ok) {
          toast(
            `نجح اتصال حساب Cloudflare (${cfRes.latencyMs}ms)${cfRes.tokenVerifyStatus ? ` · حالة الرمز: ${cfRes.tokenVerifyStatus}` : ''}.`,
            'success'
          );
        } else {
          toast(cfRes.error || 'فشل اختبار حساب Cloudflare Workers AI.', 'error');
        }
        void loadMonitor(false);
        return;
      }
      const res = await testAiKeyConnection(keyId);
      if (res.config) setConfig(res.config);
      if (res.ok) {
        setKeyTestDiagnostics((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
        toast(`الاتصال ناجح (${res.latencyMs ?? 0} مللي ثانية).`, 'success');
      } else {
        setKeyTestDiagnostics((prev) => ({
          ...prev,
          [targetId]: {
            errorCode: res.errorCode,
            httpStatus: res.httpStatus,
            suggestedModel: res.suggestedModel ?? null,
          },
        }));
        const codeText = errorCodeLabel(res.errorCode);
        const msg = res.error || 'فشل اختبار الاتصال.';
        toast(codeText ? `${codeText}: ${msg}` : msg, 'error');
      }
      void loadMonitor(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار الاتصال.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const updated = await deleteAiKey(id);
      setConfig(updated);
      setConfirmDeleteId(null);
      toast('تم حذف المفتاح من الخادم.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف المفتاح.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (record: PublicAiKeyMetadata) => {
    const provMeta = providers.find((p) => p.id === record.provider);
    const inCatalog = provMeta?.models.some((m) => m.id === record.model);
    setEditingKey(record);
    setEditLabel(record.label);
    setEditProvider(record.provider);
    setEditModel(inCatalog ? record.model : provMeta?.models[0]?.id ?? record.model);
    setEditCustomModel(inCatalog ? '' : record.model);
    setEditApiKey('');
    setEditCloudflareAccountId('');
  };

  const handleToggleKeyEnabled = async (record: PublicAiKeyMetadata, nextEnabled: boolean) => {
    setBusyId(record.id);
    try {
      const updated = await updateAiKey({ id: record.id, enabled: nextEnabled });
      const verified = updated.keys.find((k) => k.id === record.id);
      if (!verified || verified.enabled !== nextEnabled) {
        throw new Error('لم يتم التحقق من تحديث حالة تفعيل المفتاح على الخادم.');
      }
      setConfig(updated);
      toast(
        nextEnabled ? `تم تفعيل المفتاح «${record.label}».` : `تم إيقاف المفتاح «${record.label}» دون حذفه.`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة المفتاح.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKey) return;
    const chosenModel = editCustomModel.trim() || editModel.trim();
    if (!chosenModel) {
      toast('يرجى تحديد اسم النموذج.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await updateAiKey({
        id: editingKey.id,
        label: editLabel.trim(),
        provider: editProvider,
        model: chosenModel,
        apiKey: editApiKey.trim() || undefined,
        ...(editProvider === 'cloudflare' && editCloudflareAccountId.trim()
          ? { cloudflareAccountId: editCloudflareAccountId.trim() }
          : {}),
      });
      setConfig(updated);
      setEditingKey(null);
      setEditApiKey('');
      setEditCloudflareAccountId('');
      setEditCustomModel('');
      toast('تم التحقق من تحديث إعدادات المفتاح وحفظها بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث المفتاح.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleAskAlmasaha = async (nextEnabled: boolean) => {
    if (!config || config.askAlmasahaEnabled === nextEnabled || savingFlags) return;
    setSavingFlags('ask');
    try {
      const updated = await updateAiFlags({ askAlmasahaEnabled: nextEnabled });
      if (updated.askAlmasahaEnabled !== nextEnabled) {
        throw new Error('لم يتم تأكيد تغيير حالة مساعد «اسأل المساحة» من الخادم.');
      }
      setConfig(updated);
      applyLocalStatus({ askAlmasahaEnabled: updated.askAlmasahaEnabled });
      toast(
        nextEnabled
          ? 'تم تشغيل مساعد «اسأل المساحة» للزوار وحفظ القرار بنجاح.'
          : 'تم إيقاف مساعد «اسأل المساحة» لجميع الزوار (يبقى «المحرر الذكي» فعالاً).',
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة مساعد الزوار.', 'error');
    } finally {
      setSavingFlags(null);
    }
  };

  const handleToggleAiBadge = async (nextShow: boolean) => {
    if (!config || config.showAiBadge === nextShow || savingFlags) return;
    setSavingFlags('badge');
    try {
      const updated = await updateAiFlags({ showAiBadge: nextShow });
      if (updated.showAiBadge !== nextShow) {
        throw new Error('لم يتم تأكيد تغيير خيار العلامة من الخادم.');
      }
      setConfig(updated);
      applyLocalStatus({ showAiBadge: updated.showAiBadge });
      toast(
        nextShow
          ? 'تم إظهار علامة الذكاء الاصطناعي في واجهة الموقع.'
          : 'تم إخفاء علامة الذكاء الاصطناعي دون تعطيل أي مساعد.',
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث خيار عرض العلامة.', 'error');
    } finally {
      setSavingFlags(null);
    }
  };

  const handleUpdatePolicy = async (patch: { autoFailoverEnabled?: boolean; preferPrimary?: boolean }) => {
    if (!config || savingPolicy) return;
    setSavingPolicy(true);
    try {
      const updated = await updateAiFailoverPolicy(patch);
      setConfig(updated);
      toast('تم حفظ سياسة التبديل التلقائي والأولوية بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ سياسة التبديل التلقائي.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleMoveKeyPriority = async (index: number, direction: 'up' | 'down') => {
    if (!config || reordering) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= config.keys.length) return;
    const ids = config.keys.map((k) => k.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    setReordering(true);
    try {
      const updated = await reorderAiKeys(ids);
      setConfig(updated);
      toast('تم تحديث ترتيب أولوية المزودين وحفظه بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث ترتيب الأولوية.', 'error');
    } finally {
      setReordering(false);
    }
  };

  const handleTestAll = async () => {
    if (testingAll) return;
    setTestingAll(true);
    setTestAllResult(null);
    try {
      const res = await testAllAiProviders();
      setTestAllResult(res);
      if (res.config) setConfig(res.config);
      if (res.testedCount === 0) toast('لا توجد مفاتيح مفعّلة لاختبارها حالياً.', 'error');
      else if (res.failedCount === 0) toast(`نجح اختبار جميع المزودات (${res.passedCount}/${res.testedCount}).`, 'success');
      else toast(`نجح ${res.passedCount} من أصل ${res.testedCount} مزود. راجع تفاصيل الفشل أدناه.`, 'error');
      void loadMonitor(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار جميع المزودات.', 'error');
    } finally {
      setTestingAll(false);
    }
  };

  const handleUpdateAlerts = async (patch: {
    enabled?: boolean;
    thresholds?: AiQuotaThreshold[];
    providers?: { gemini?: boolean; cloudflare?: boolean };
  }) => {
    if (savingAlerts) return;
    setSavingAlerts(true);
    try {
      const next = await updateAiAlertConfig(patch);
      setMonitor(next);
      toast('تم حفظ إعدادات التنبيهات بنجاح.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ إعدادات التنبيهات.', 'error');
    } finally {
      setSavingAlerts(false);
    }
  };

  const handleClearLogs = async () => {
    if (clearingLogs) return;
    setClearingLogs(true);
    try {
      const next = await clearAiOperationLogs();
      setMonitor(next);
      toast('تم مسح سجل العمليات الداخلي.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر مسح سجل العمليات.', 'error');
    } finally {
      setClearingLogs(false);
    }
  };

  const alertsCount = monitor?.activeAlerts.length ?? 0;

  return (
    <div className="space-y-5">
      {/* Unified Header Summary */}
      <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-ink flex items-center gap-2">
                <Cpu className="w-5 h-5 text-accent" />
                <span>مركز إدارة الذكاء الاصطناعي ومراقبة الاستهلاك</span>
              </h2>
              {loading && !config ? (
                <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-ink-muted text-[11px] font-medium inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  جارٍ فحص الاتصال
                </span>
              ) : error ? (
                <span className="px-2 py-0.5 rounded-md bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                  تعذّر الاتصال
                </span>
              ) : config ? (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                  متصل بالخادم
                </span>
              ) : null}
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed max-w-2xl">
              إدارة موحدة للمزودين المعتمدين فقط (Google Gemini وCloudflare Workers AI)،
              خزنة المفاتيح المشفّرة مع الاستيراد الجماعي لـ Gemini وحسابات Cloudflare المتعددة، والتوجيه حسب المهمة. متاح حصرياً للمؤسس الأعلى.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testingAll}
              onClick={() => void handleTestAll()}
              className="ios-tap min-h-[38px] px-3.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {testingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
              <span>اختبار الجميع</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void loadConfig();
                void loadMonitor(false);
              }}
              disabled={loading}
              className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {/* 7 Clean RTL Horizontally-Scrollable Tabs */}
        <nav aria-label="أقسام إعدادات الذكاء الاصطناعي" className="overflow-x-auto pb-1 -mx-1 px-1">
          <div className="inline-flex items-center gap-1.5 min-w-max">
            {SETTINGS_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`ios-tap min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-accent text-white shadow-sm'
                      : 'bg-surface/75 hairline text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.id === 'alerts' && alertsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold tabular-nums">
                      {alertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={loadConfig} className="underline font-semibold cursor-pointer">
              إعادة المحاولة
            </button>
          </div>
        )}
      </section>

      {/* ====================================================================
       * TAB 1: المزودون (3 Independent Provider Cards + Public Assistant)
       * ==================================================================== */}
      {activeTab === 'providers' && (
        <div className="space-y-4">
          {/* 2 Independent Provider Cards (Gemini & Cloudflare Workers AI) */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {providers.map((catalog) => {
              const ps = config?.providerStates.find((s) => s.provider === catalog.id);
              const envItem = config?.envFallbacks.find((f) => f.provider === catalog.id);
              const isCf = catalog.id === 'cloudflare';
              const cfConfigured = Boolean(config?.cloudflareStatus?.configured || (ps?.enabledCount ?? 0) > 0);
              const configured = isCf
                ? cfConfigured
                : Boolean((ps?.enabledCount ?? 0) > 0 || ps?.envConfigured || envItem?.configured);
              const activeModel = isCf
                ? routing.cloudflareTextModel
                : ps?.activeModel ?? catalog.models.find((m) => m.recommended)?.id ?? catalog.models[0]?.id ?? '—';
              const bucket = monitor?.internalByProvider[catalog.id];
              const officialPill =
                catalog.id === 'cloudflare'
                  ? monitor?.official.cloudflare.available
                    ? `${monitor.official.cloudflare.percentUsed ?? 0}% من 10,000 N`
                    : 'الحصة الرسمية غير متاحة'
                  : 'لا يوجد API رسمي للرصيد';

              const testProvider = () => {
                if (isCf) {
                  void handleTestCloudflare();
                  return;
                }
                const firstEnabled = config?.keys.find((k) => k.provider === catalog.id && k.enabled);
                if (firstEnabled) void handleTest(firstEnabled.id);
                else void handleTest();
              };

              return (
                <div key={catalog.id} className="admin-glass-panel p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-ink">{catalog.label}</h3>
                        <p className="text-[11px] text-ink-muted leading-relaxed mt-0.5">{catalog.description}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                          configured
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-surface-subtle text-ink-muted'
                        }`}
                      >
                        {configured ? 'جاهز' : 'غير مهيّأ'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-surface/65 hairline space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">النموذج الافتراضي</span>
                        <span className="font-mono text-ink truncate max-w-[165px]" dir="ltr">{activeModel}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">النماذج المتاحة (القائمة)</span>
                        <span className="font-bold text-ink tabular-nums">{catalog.models.length}</span>
                      </div>
                      {!isCf && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-ink-muted">المفاتيح المفعّلة</span>
                          <span className="font-bold text-ink tabular-nums">{ps?.enabledCount ?? 0} / {ps?.keysCount ?? 0}</span>
                        </div>
                      )}
                      {isCf && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-ink-muted">متغيرات الخادم</span>
                          <span className="font-semibold text-ink">{cfConfigured ? 'مضبوطة' : 'ناقصة'}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">الحصة الرسمية</span>
                        <span className="text-ink-secondary truncate max-w-[155px]">{officialPill}</span>
                      </div>
                      {bucket?.lastSuccessAt && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-ink-muted">آخر نجاح</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {new Date(bucket.lastSuccessAt).toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad' })}
                          </span>
                        </div>
                      )}
                      {bucket?.lastErrorSummary && (
                        <p className="text-[10px] text-rose-700 dark:text-rose-300 leading-relaxed pt-1 border-t border-hairline">
                          آخر خطأ: {bucket.lastErrorSummary}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isCf ? testingCloudflare : busyId !== null}
                      onClick={testProvider}
                      className="flex-1 min-h-[36px] px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {(isCf && testingCloudflare) || (!isCf && busyId !== null) ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wifi className="w-3.5 h-3.5" />
                      )}
                      <span>اختبار الاتصال</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('keys')}
                      className="min-h-[36px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium cursor-pointer"
                    >
                      المفاتيح
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('quotas')}
                      className="min-h-[36px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium cursor-pointer"
                    >
                      الحصة
                    </button>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Cloudflare Test Feedback (if just tested) */}
          {cfTestResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                cfTestResult.ok
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
              }`}
            >
              {cfTestResult.ok
                ? `Cloudflare Workers AI متصل بنجاح (${cfTestResult.latencyMs}ms) — النموذج: ${cfTestResult.model}`
                : `فشل اختبار Cloudflare Workers AI: ${cfTestResult.error || 'تحقق من متغيرات البيئة على الخادم.'}`}
            </div>
          )}

          {/* Test-All Results Summary */}
          {testAllResult && (
            <section className="admin-glass-panel p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-ink">
                  نتائج اختبار جميع المزودات ({testAllResult.passedCount} ناجح / {testAllResult.failedCount} فاشل)
                </span>
                <button type="button" onClick={() => setTestAllResult(null)} className="text-[11px] text-ink-muted hover:text-ink cursor-pointer">
                  إغلاق
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {testAllResult.results.map((item, idx) => (
                  <div
                    key={`${item.keyId ?? item.provider}-${idx}`}
                    className={`p-2.5 rounded-lg hairline text-xs space-y-1 ${
                      item.ok ? 'bg-emerald-500/8 border-emerald-500/25' : 'bg-rose-500/8 border-rose-500/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink truncate">{item.label}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${item.ok ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
                        {item.ok ? `متصل (${item.latencyMs}ms)` : errorCodeLabel(item.errorCode) ?? 'فشل'}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted font-mono truncate" dir="ltr">{item.provider} · {item.model}</p>
                    {!item.ok && item.error && <p className="text-[11px] text-rose-700 dark:text-rose-300">{item.error}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Independent Visitor Assistant & Badge Controls (Preserved) */}
          {config && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="admin-glass-panel p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                      <Power className="w-4 h-4 text-accent shrink-0" />
                      <span>حالة مساعد اسأل المساحة</span>
                    </h3>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      يتحكم في مساعد الزوار «اسأل المساحة» فقط ويحجب طلباته من الخادم عند الإيقاف. لا يؤثر على «المحرر الذكي».
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${config.askAlmasahaEnabled ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'}`}>
                    {config.askAlmasahaEnabled ? 'يعمل' : 'متوقف'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={savingFlags !== null}
                    onClick={() => void handleToggleAskAlmasaha(true)}
                    className={`ios-tap min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${config.askAlmasahaEnabled ? 'bg-emerald-600 text-white shadow-sm' : 'bg-surface hairline text-ink-secondary hover:text-ink'}`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>تشغيل المساعد</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingFlags !== null}
                    onClick={() => void handleToggleAskAlmasaha(false)}
                    className={`ios-tap min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${!config.askAlmasahaEnabled ? 'bg-rose-600 text-white shadow-sm' : 'bg-surface hairline text-ink-secondary hover:text-ink'}`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>إيقاف المساعد</span>
                  </button>
                </div>
              </div>

              <div className="admin-glass-panel p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
                      <span>إظهار علامة الذكاء الاصطناعي</span>
                    </h3>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      خيار بصري مستقل لإظهار أو إخفاء أيقونة/نجمة الذكاء الاصطناعي دون تعطيل أي مساعد.
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${config.showAiBadge ? 'bg-accent-soft text-accent' : 'bg-surface-subtle text-ink-muted'}`}>
                    {config.showAiBadge ? 'ظاهرة' : 'مخفية'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={savingFlags !== null}
                    onClick={() => void handleToggleAiBadge(true)}
                    className={`ios-tap min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${config.showAiBadge ? 'bg-accent text-white shadow-sm' : 'bg-surface hairline text-ink-secondary hover:text-ink'}`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>إظهار العلامة</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingFlags !== null}
                    onClick={() => void handleToggleAiBadge(false)}
                    className={`ios-tap min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${!config.showAiBadge ? 'bg-ink text-canvas shadow-sm' : 'bg-surface hairline text-ink-secondary hover:text-ink'}`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>إخفاء العلامة</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {config?.warnings && config.warnings.length > 0 && (
            <section className="space-y-2">
              {config.warnings.map((w, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </section>
          )}

          {/* Smart Editor Async Jobs Monitoring Summary (Preserved) */}
          {jobStats && (
            <section className="admin-glass-panel p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink">مؤشرات مهام المحرر الذكي</h3>
                  <p className="text-[11px] text-ink-muted">
                    {jobsStorageBackend === 'cloudflare_kv'
                      ? 'مخزن المهام: Cloudflare KV دائم'
                      : jobsStorageBackend === 'supabase_vault'
                      ? 'مخزن المهام: قاعدة البيانات الدائمة'
                      : 'مخزن المهام: ذاكرة محلية مؤقتة'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="p-3 rounded-xl bg-surface/70 hairline text-center"><p className="text-lg font-bold text-ink tabular-nums">{jobStats.totalJobs}</p><p className="text-[11px] text-ink-muted">إجمالي المهام</p></div>
                <div className="p-3 rounded-xl bg-emerald-500/10 hairline text-center"><p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{jobStats.succeededCount}</p><p className="text-[11px] text-ink-muted">مكتملة</p></div>
                <div className="p-3 rounded-xl bg-rose-500/10 hairline text-center"><p className="text-lg font-bold text-rose-700 dark:text-rose-300 tabular-nums">{jobStats.failedCount}</p><p className="text-[11px] text-ink-muted">فاشلة</p></div>
                <div className="p-3 rounded-xl bg-sky-500/10 hairline text-center"><p className="text-lg font-bold text-sky-700 dark:text-sky-300 tabular-nums">{jobStats.activeCount}</p><p className="text-[11px] text-ink-muted">قيد التنفيذ</p></div>
                <div className="p-3 rounded-xl bg-emerald-500/10 hairline text-center"><p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{jobStats.savedDraftsCount}</p><p className="text-[11px] text-ink-muted">مسودات محفوظة</p></div>
                <div className="p-3 rounded-xl bg-amber-500/10 hairline text-center"><p className="text-lg font-bold text-amber-800 dark:text-amber-200 tabular-nums">{jobStats.unsavedGeneratedCount}</p><p className="text-[11px] text-ink-muted">بانتظار الحفظ</p></div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ====================================================================
       * TAB 2: المفاتيح والاتصال (Full Preserved Encrypted Vault + CF Env)
       * ==================================================================== */}
      {activeTab === 'keys' && (
        <div className="space-y-4">
          {config && (
            <section className="admin-glass-panel p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
                  <p className="text-[11px] text-ink-muted">آلية التخزين الآمن للمفاتيح</p>
                  <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-accent" />
                    {config.storageBackend === 'cloudflare_kv'
                      ? 'Cloudflare KV (دائم ومشفّر AES-256)'
                      : config.storageBackend === 'supabase_vault'
                      ? config.persistent
                        ? 'Supabase Vault (دائم ومشفّر AES-256)'
                        : 'Supabase Vault (بانتظار مفتاح التشفير)'
                      : 'ذاكرة الخادم المؤقتة (غير دائم محلياً)'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
                  <p className="text-[11px] text-ink-muted">المزود النشط حالياً</p>
                  <p className="text-xs font-bold text-ink">
                    {config.activeProvider
                      ? `${config.providers.find((p) => p.id === config.activeProvider)?.shortLabel ?? config.activeProvider} — ${config.activeModel}`
                      : 'غير مفعّل'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
                  <p className="text-[11px] text-ink-muted">مصدر المفتاح النشط</p>
                  <p className="text-xs font-bold text-ink">
                    {config.activeSource === 'vault'
                      ? 'مفتاح محفوظ في الخزنة المشفّرة'
                      : config.activeSource === 'env'
                      ? 'مفتاح بيئة الخادم الافتراضي'
                      : 'لا يوجد مفتاح مفعّل'}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Add New API Key Form */}
          <form onSubmit={handleAddKey} className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <Plus className="w-4 h-4 text-accent" />
              <span>إضافة مفتاح API جديد (يُشفّر على الخادم فوراً)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-ink-secondary">اسم المفتاح</span>
                <input type="text" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="مثال: Gemini الرئيسي" className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent" />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-ink-secondary">المزود</span>
                <select value={newProvider} onChange={(e) => handleProviderChange(e.target.value as AiProviderId)} className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent">
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-ink-secondary">النموذج</span>
                <select value={newModel} onChange={(e) => setNewModel(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent">
                  {(selectedProviderMeta?.models ?? []).map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-ink-secondary">
                  {newProvider === 'cloudflare' ? 'رمز Cloudflare API Token (يُشفّر فوراً)' : 'مفتاح Gemini API (يُشفّر فوراً)'}
                </span>
                <input
                  type="password"
                  autoComplete="off"
                  dir="ltr"
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  placeholder={newProvider === 'cloudflare' ? 'رمز API من لوحة Cloudflare' : 'AIza...'}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent font-mono"
                />
              </label>
            </div>
            {newProvider === 'cloudflare' && (
              <label className="space-y-1.5 block max-w-md">
                <span className="text-xs font-medium text-ink-secondary">معرّف حساب Cloudflare Account ID (يُشفّر ويُخفى جزئياً)</span>
                <input
                  type="password"
                  autoComplete="off"
                  dir="ltr"
                  value={newCloudflareAccountId}
                  onChange={(e) => setNewCloudflareAccountId(e.target.value)}
                  placeholder="مثال: 32 محرفاً سداسياً عشوائياً من لوحة Cloudflare"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent font-mono"
                />
                <span className="text-[11px] text-ink-muted block">
                  يتطلب رمز API صلاحية Workers AI: Read/Write. يُختبر الاتصال مباشرة دون كشف المعرّف الكامل في المتصفح.
                </span>
              </label>
            )}
            {selectedProviderMeta && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="space-y-1 block flex-1 min-w-[240px] max-w-md">
                    <span className="text-[11px] font-medium text-ink-muted">نموذج مخصص (اختياري)</span>
                    <input type="text" dir="ltr" value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="اتركه فارغاً لاستخدام النموذج المختار أعلاه" className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink outline-none focus:border-accent" />
                  </label>
                  <button
                    type="button"
                    disabled={checkingModels === 'form'}
                    onClick={() => void handleVerifyFormModels()}
                    className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {checkingModels === 'form' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    <span>التحقق من النماذج المتاحة</span>
                  </button>
                </div>
                {formModelsResult && (
                  <div className="p-3.5 rounded-xl bg-surface/70 hairline space-y-2">
                    {!formModelsResult.ok ? (
                      <p className="text-xs text-rose-700 dark:text-rose-300">{formModelsResult.error}</p>
                    ) : (
                      <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {formModelsResult.models.slice(0, 40).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              const inCatalog = selectedProviderMeta.models.some((c) => c.id === m.id);
                              if (inCatalog) { setNewModel(m.id); setCustomModel(''); }
                              else setCustomModel(m.id);
                            }}
                            className="p-2 rounded-lg bg-surface hairline hover:border-accent/50 text-right flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="text-[11px] font-mono text-ink truncate" dir="ltr">{m.id}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {saveFeedback && (
              <div role="status" className={`p-3 rounded-xl text-xs flex items-start gap-2 ${saveFeedback.type === 'success' ? 'bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-200' : 'bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300'}`}>
                {saveFeedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{saveFeedback.text}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input type="checkbox" checked={newSetActive} onChange={(e) => setNewSetActive(e.target.checked)} className="rounded accent-[var(--brand-accent)]" />
                <span>تفعيل هذا المفتاح مباشرة بعد الحفظ</span>
              </label>
              <button type="submit" disabled={savingNew} className="ios-tap min-h-[42px] px-5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50">
                {savingNew ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>{savingNew ? 'جارٍ التشفير والحفظ...' : 'حفظ المفتاح على الخادم'}</span>
              </button>
            </div>
          </form>

          {/* Dedicated Gemini Bulk Import Panel */}
          <form onSubmit={handleBulkImportGemini} className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-accent" />
                  <span>الاستيراد الجماعي لمفاتيح Google Gemini</span>
                </h3>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  الصق عدة مفاتيح مفصولة بأسطر جديدة أو فواصل. تُنظَّف وتُفرز وتُمنع التكرارات وتُسمّى تلقائياً، وتُختبر بالتسلسل دون ضغط متزامن.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-surface-subtle text-[11px] font-bold text-ink-secondary tabular-nums">
                مكتشف: {detectedBulkCount}
              </span>
            </div>

            <textarea
              dir="ltr"
              rows={4}
              value={bulkRawKeys}
              onChange={(e) => setBulkRawKeys(e.target.value)}
              placeholder={'AIzaSy...\nAIzaSy...\nAIzaSy...'}
              className="w-full p-3.5 rounded-xl bg-surface hairline text-xs font-mono text-ink outline-none focus:border-accent leading-relaxed"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-ink-secondary">بادئة التسمية التلقائية</span>
                <input
                  type="text"
                  value={bulkLabelPrefix}
                  onChange={(e) => setBulkLabelPrefix(e.target.value)}
                  placeholder="Gemini Key"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-ink-secondary">النموذج الافتراضي للمفاتيح</span>
                <select
                  value={bulkModel}
                  onChange={(e) => setBulkModel(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                >
                  {(providers.find((p) => p.id === 'gemini')?.models ?? []).map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer min-h-[38px]">
                <input
                  type="checkbox"
                  checked={bulkTestKeys}
                  onChange={(e) => setBulkTestKeys(e.target.checked)}
                  className="rounded accent-[var(--brand-accent)]"
                />
                <span>اختبار كل مفتاح بالتسلسل قبل التفعيل</span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[11px] text-ink-muted">
                ملاحظة التزام: لا يُستخدم تعدد المفاتيح لتجاوز حصص المزوّد، بل للاستمرارية وإدارة المفاتيح المصرّح بها.
              </p>
              <button
                type="submit"
                disabled={importingBulk || detectedBulkCount === 0}
                className="ios-tap min-h-[40px] px-5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {importingBulk ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>{importingBulk ? 'جارٍ الاستيراد والاختبار المتسلسل...' : 'استيراد مفاتيح Gemini'}</span>
              </button>
            </div>

            {bulkResult && (
              <div className="p-4 rounded-xl bg-surface/75 hairline space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-[11px]">
                  <div className="p-2 rounded-lg bg-surface hairline">
                    <div className="text-ink-muted">المكتشف</div>
                    <div className="text-sm font-bold text-ink tabular-nums">{bulkResult.totalDetected}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <div className="text-emerald-700 dark:text-emerald-300">أُضيف</div>
                    <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{bulkResult.addedCount}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-surface hairline">
                    <div className="text-ink-muted">مكرر</div>
                    <div className="text-sm font-bold text-ink tabular-nums">{bulkResult.duplicateCount}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                    <div className="text-amber-800 dark:text-amber-300">تنسيق خاطئ</div>
                    <div className="text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums">{bulkResult.invalidFormatCount}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20">
                    <div className="text-rose-700 dark:text-rose-300">فشل الاختبار</div>
                    <div className="text-sm font-bold text-rose-700 dark:text-rose-300 tabular-nums">{bulkResult.testFailedCount}</div>
                  </div>
                </div>
                {bulkResult.items.length > 0 && (
                  <div className="max-h-48 overflow-y-auto divide-y divide-hairline text-[11px]">
                    {bulkResult.items.map((it) => (
                      <div key={`${it.index}-${it.maskedKey}`} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{it.label}</span>
                        <span className="font-mono text-ink-muted" dir="ltr">{it.maskedKey}</span>
                        <span className={`px-2 py-0.5 rounded font-semibold ${
                          it.status === 'added'
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : it.status === 'added_untested'
                            ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                            : it.status === 'duplicate'
                            ? 'bg-surface-subtle text-ink-muted'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                        }`}>
                          {it.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Saved Keys List (All Controls Preserved) */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">المفاتيح المحفوظة وترتيب الأولوية ({config?.keys.length ?? 0})</h3>
              <button
                type="button"
                disabled={testingAll}
                onClick={() => void handleTestAll()}
                className="ios-tap min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {testingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
                <span>اختبار جميع المزودات</span>
              </button>
            </div>
            {(config?.keys.length ?? 0) === 0 ? (
              <p className="text-xs text-ink-muted py-4 text-center">لا توجد مفاتيح مضافة يدوياً بعد.</p>
            ) : (
              <div className="space-y-3">
                {config?.keys.map((k, keyIdx) => {
                  const diag = keyTestDiagnostics[k.id];
                  const st = statusMeta(k.lastStatus, diag?.errorCode ?? k.lastErrorCode ?? null);
                  const provLabel = config.providers.find((p) => p.id === k.provider)?.shortLabel ?? k.provider;
                  const isBusy = busyId === k.id;
                  const modelsCheck = keyModelsResults[k.id];
                  const suggestedModel =
                    diag?.suggestedModel ||
                    (modelsCheck?.checkedModelValid === false ? modelsCheck.suggestedModel : null) ||
                    null;
                  return (
                    <div key={k.id} className={`p-4 rounded-2xl hairline space-y-3 ${k.isActive ? 'bg-accent-soft border-accent/35' : 'bg-surface/65'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-surface-subtle text-ink-muted text-[10px] font-bold">#{keyIdx + 1}</span>
                            <span className="text-sm font-bold text-ink">{k.label}</span>
                            {k.isActive && <span className="px-2 py-0.5 rounded-md bg-accent text-white text-[11px] font-semibold">رئيسي نشط</span>}
                            {k.enabled === false && <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-ink-muted text-[11px] font-semibold">موقوف</span>}
                            {k.importSource === 'bulk' && <span className="px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[10px] font-semibold">مستورد جماعياً</span>}
                            {k.quarantinedUntil && Date.parse(k.quarantinedUntil) > Date.now() && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">معزول مؤقتاً</span>
                            )}
                            {k.cooldownUntil && Date.parse(k.cooldownUntil) > Date.now() && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">تهدئة حصة</span>
                            )}
                            <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${st.cls}`}>{st.label}</span>
                          </div>
                          <p className="text-xs text-ink-secondary font-mono" dir="ltr">
                            {provLabel} · {k.model} · {k.maskedKey}
                            {k.maskedAccountId ? ` · Account ${k.maskedAccountId}` : ''}
                          </p>
                          {k.lastError && <p className="text-xs text-rose-700 dark:text-rose-300">{k.lastError}</p>}
                          {suggestedModel && suggestedModel !== k.model && (
                            <button type="button" disabled={isBusy} onClick={() => void handleApplySuggestedModel(k, suggestedModel)} className="px-2.5 py-1 rounded-lg bg-accent text-white text-[11px] font-semibold cursor-pointer">
                              تطبيق النموذج المقترح ({suggestedModel})
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {config.keys.length > 1 && (
                            <>
                              <button type="button" disabled={reordering || keyIdx === 0} onClick={() => void handleMoveKeyPriority(keyIdx, 'up')} aria-label="رفع الأولوية" className="min-h-[34px] px-2 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer disabled:opacity-35"><ArrowUp className="w-3.5 h-3.5" /></button>
                              <button type="button" disabled={reordering || keyIdx === config.keys.length - 1} onClick={() => void handleMoveKeyPriority(keyIdx, 'down')} aria-label="خفض الأولوية" className="min-h-[34px] px-2 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer disabled:opacity-35"><ArrowDown className="w-3.5 h-3.5" /></button>
                            </>
                          )}
                          {!k.isActive && (
                            <button type="button" disabled={isBusy} onClick={() => handleActivate(k.id)} className="min-h-[34px] px-3 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50">تعيين كرئيسي</button>
                          )}
                          <button type="button" disabled={isBusy} onClick={() => void handleToggleKeyEnabled(k, k.enabled === false)} className="min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium cursor-pointer disabled:opacity-50">{k.enabled === false ? 'تشغيل' : 'إيقاف'}</button>
                          <button type="button" disabled={isBusy} onClick={() => handleTest(k.id)} className="min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"><Wifi className="w-3.5 h-3.5" />اختبار</button>
                          <button type="button" disabled={checkingModels === k.id || isBusy} onClick={() => void handleVerifySavedKeyModels(k)} className="min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium cursor-pointer disabled:opacity-50">فحص النماذج</button>
                          <button type="button" disabled={isBusy} onClick={() => openEditModal(k)} aria-label="تعديل" className="min-h-[34px] px-2.5 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer disabled:opacity-50"><Pencil className="w-3.5 h-3.5" /></button>
                          {confirmDeleteId === k.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button type="button" disabled={isBusy} onClick={() => handleDelete(k.id)} className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">تأكيد</button>
                              <button type="button" onClick={() => setConfirmDeleteId(null)} className="min-h-[34px] px-2 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer">إلغاء</button>
                            </div>
                          ) : (
                            <button type="button" disabled={isBusy} onClick={() => setConfirmDeleteId(k.id)} aria-label="حذف" className="min-h-[34px] px-2.5 rounded-lg text-rose-600 hover:bg-rose-500/10 text-xs cursor-pointer disabled:opacity-50"><Trash2 className="w-3.5 h-3.5" /></button>
                          )}
                        </div>
                      </div>
                      {modelsCheck && (
                        <div className="p-3 rounded-xl bg-surface/80 hairline space-y-2 text-[11px]">
                          {!modelsCheck.ok ? (
                            <p className="text-rose-700 dark:text-rose-300">{modelsCheck.error}</p>
                          ) : (
                            <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {modelsCheck.models.slice(0, 24).map((m) => (
                                <button key={m.id} type="button" disabled={isBusy || m.id === k.model} onClick={() => void handleApplySuggestedModel(k, m.id)} className="p-1.5 px-2.5 rounded-lg bg-surface hairline hover:border-accent/40 text-right flex items-center justify-between gap-2 cursor-pointer">
                                  <span className="font-mono text-ink truncate" dir="ltr">{m.id}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Server-Only Env Vars (including Cloudflare Workers AI + Encryption Secret) */}
          {config && (
            <section className="admin-glass-panel p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">أسرار بيئة الخادم (Cloudflare Secrets / .env)</h3>
                <button
                  type="button"
                  disabled={testingCloudflare}
                  onClick={() => void handleTestCloudflare()}
                  className="min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {testingCloudflare ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
                  <span>اختبار Cloudflare Workers AI</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {config.envFallbacks.map((f) => (
                  <div key={f.envVar} className="p-3.5 rounded-xl bg-surface/65 hairline flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-ink font-mono truncate" dir="ltr">{f.envVar}</p>
                      <p className="text-[10px] text-ink-muted truncate">{f.model}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${f.configured ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-surface-subtle text-ink-muted'}`}>
                      {f.configured ? 'متوفر' : 'غير مضبوط'}
                    </span>
                  </div>
                ))}
                <div className="p-3.5 rounded-xl bg-surface/65 hairline flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-ink font-mono truncate" dir="ltr">AI_KEY_ENCRYPTION_SECRET</p>
                    <p className="text-[10px] text-ink-muted truncate">تشفير خزنة المفاتيح الدائمة</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${config.encryptionSecretConfigured ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/12 text-amber-800 dark:text-amber-200'}`}>
                    {config.encryptionSecretConfigured ? 'متوفر' : 'غير مضبوط'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">
                لا تُرسل بيانات الاتصال أو المفاتيح إلى المتصفح مطلقاً. جميع طلبات الذكاء الاصطناعي تُنفّذ من جهة الخادم فقط.
              </p>
            </section>
          )}
        </div>
      )}

      {/* ====================================================================
       * TAB 3: النماذج (Global + Task-Level Routing + Failover Policy)
       * ==================================================================== */}
      {activeTab === 'models' && (
        <div className="space-y-4">
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-ink">التوجيه العام والنماذج الافتراضية</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink-secondary">المزوّد الافتراضي</span>
                <select
                  disabled={savingRouting}
                  value={routing.defaultProvider}
                  onChange={(e) => void handleSaveRouting({ defaultProvider: e.target.value as AiRoutingPrefs['defaultProvider'] })}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-xs text-ink"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="cloudflare">Cloudflare Workers AI</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink-secondary">مزوّد النصوص العام</span>
                <select
                  disabled={savingRouting}
                  value={routing.textProvider}
                  onChange={(e) => void handleSaveRouting({ textProvider: e.target.value as AiRoutingPrefs['textProvider'] })}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-xs text-ink"
                >
                  <option value="auto">تلقائي (حسب الأولوية)</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="cloudflare">Cloudflare Workers AI</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink-secondary">مزوّد الصور (مفصول صارماً)</span>
                <select
                  disabled={savingRouting}
                  value={routing.imageProvider}
                  onChange={(e) => void handleSaveRouting({ imageProvider: e.target.value as AiRoutingPrefs['imageProvider'] })}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-xs text-ink"
                >
                  <option value="cloudflare">Cloudflare FLUX.1 Schnell</option>
                  <option value="gemini">Google Gemini Image</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink-secondary">نموذج نصوص Cloudflare</span>
                <select
                  disabled={savingRouting}
                  value={routing.cloudflareTextModel}
                  onChange={(e) => void handleSaveRouting({ cloudflareTextModel: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
                  dir="ltr"
                >
                  {(providers.find((p) => p.id === 'cloudflare')?.models ?? []).map((m) => (
                    <option key={m.id} value={m.id}>{m.id}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <label className="p-3.5 rounded-xl bg-surface/65 hairline flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingRouting}
                  checked={routing.autoFallback !== false}
                  onChange={(e) => void handleSaveRouting({ autoFallback: e.target.checked })}
                  className="mt-0.5 rounded accent-[var(--brand-accent)]"
                />
                <span className="space-y-0.5">
                  <span className="text-xs font-bold text-ink block">تحويل تلقائي بين المزودين</span>
                  <span className="text-[11px] text-ink-muted block">عند تعثّر المزوّد المحدد يُستخدم البديل المفعّل تلقائياً.</span>
                </span>
              </label>
              <label className="p-3.5 rounded-xl bg-surface/65 hairline flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingPolicy}
                  checked={config?.failoverPolicy?.autoFailoverEnabled !== false}
                  onChange={(e) => void handleUpdatePolicy({ autoFailoverEnabled: e.target.checked })}
                  className="mt-0.5 rounded accent-[var(--brand-accent)]"
                />
                <span className="space-y-0.5">
                  <span className="text-xs font-bold text-ink block">تبديل تلقائي بين المفاتيح</span>
                  <span className="text-[11px] text-ink-muted block">ينتقل للمفتاح الاحتياطي التالي داخل الخزنة عند تجاوز الحصة.</span>
                </span>
              </label>
              <label className="p-3.5 rounded-xl bg-surface/65 hairline flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingPolicy}
                  checked={config?.failoverPolicy?.preferPrimary !== false}
                  onChange={(e) => void handleUpdatePolicy({ preferPrimary: e.target.checked })}
                  className="mt-0.5 rounded accent-[var(--brand-accent)]"
                />
                <span className="space-y-0.5">
                  <span className="text-xs font-bold text-ink block">العودة التلقائية للرئيسي</span>
                  <span className="text-[11px] text-ink-muted block">تبدأ العمليات الجديدة بالمفتاح الرئيسي عند عودته للعمل.</span>
                </span>
              </label>
            </div>
          </section>

          {/* Task-Level Routing Matrix */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-ink">توجيه النماذج حسب نوع المهمة</h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                اختر المزوّد المفضّل لكل نوع مهمة دون حذف أي مفتاح أو تعطيل البدائل عند تفعيل التحويل التلقائي.
              </p>
            </div>
            <div className="divide-y divide-hairline">
              {TASK_ROUTE_ROWS.map((row) => {
                const current = routing.taskRoutes?.[row.key]?.provider ?? 'auto';
                return (
                  <div key={row.key} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink">{row.label}</p>
                      <p className="text-[11px] text-ink-muted">{row.desc}</p>
                    </div>
                    <select
                      disabled={savingRouting}
                      value={current}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        const nextRoutes = {
                          ...(routing.taskRoutes ?? {}),
                          [row.key]: { provider: nextVal },
                        } as AiRoutingPrefs['taskRoutes'];
                        void handleSaveRouting({ taskRoutes: nextRoutes });
                      }}
                      className="min-h-[36px] px-3 rounded-xl bg-surface hairline text-xs text-ink min-w-[190px]"
                    >
                      <option value="auto">تلقائي (يتبع العام)</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="cloudflare">Cloudflare Workers AI</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </section>

          {monitor?.optimizationNotes && monitor.optimizationNotes.length > 0 && (
            <section className="admin-glass-panel p-5 space-y-2">
              <h3 className="text-xs font-bold text-ink">سياسات تقليل استهلاك الحصص</h3>
              <ul className="space-y-1 text-[11px] text-ink-secondary">
                {monitor.optimizationNotes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* ====================================================================
       * TABS 4–7: Usage Monitor, Quotas & Billing, Operation Logs, Alerts
       * ==================================================================== */}
      {(activeTab === 'usage' || activeTab === 'quotas' || activeTab === 'logs' || activeTab === 'alerts') && (
        <AiUsageMonitorSection
          activeView={activeTab}
          snapshot={monitor}
          loading={monitorLoading}
          refreshing={monitorRefreshing}
          error={monitorError}
          diagnosticLogs={config?.diagnosticLogs ?? []}
          savingAlerts={savingAlerts}
          clearingLogs={clearingLogs}
          onRefresh={(forceOfficial) => void loadMonitor(Boolean(forceOfficial))}
          onUpdateAlerts={(patch) => void handleUpdateAlerts(patch)}
          onClearLogs={() => void handleClearLogs()}
        />
      )}

      {/* Edit / Replace Key Modal (Preserved) */}
      {editingKey && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="ios-card-lg max-w-md w-full p-6 space-y-4 animate-soft-enter">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-ink">تعديل أو استبدال المفتاح</h3>
              <button type="button" onClick={() => setEditingKey(null)} className="p-1.5 rounded-full bg-surface-subtle text-ink-muted hover:text-ink cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">الاسم</span>
              <input type="text" value={editLabel} onChange={(e) => setEditLabel(e.target.value)} className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent" />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">المزود</span>
              <select
                value={editProvider}
                onChange={(e) => {
                  const np = e.target.value as AiProviderId;
                  setEditProvider(np);
                  const meta = providers.find((p) => p.id === np);
                  setEditModel(meta?.models.find((m) => m.recommended)?.id ?? meta?.models[0]?.id ?? '');
                }}
                className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">النموذج</span>
              <select value={editModel} onChange={(e) => { setEditModel(e.target.value); setEditCustomModel(''); }} className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent">
                {(editProviderMeta?.models ?? []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">نموذج مخصص (اختياري)</span>
              <input type="text" dir="ltr" value={editCustomModel} onChange={(e) => setEditCustomModel(e.target.value)} placeholder="اتركه فارغاً لاستخدام النموذج المختار" className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono outline-none focus:border-accent" />
            </label>
            {editProvider === 'cloudflare' && (
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink-secondary">معرّف Cloudflare Account ID بديل (اتركه فارغاً للإبقاء على الحالي)</span>
                <input type="password" autoComplete="off" dir="ltr" value={editCloudflareAccountId} onChange={(e) => setEditCloudflareAccountId(e.target.value)} placeholder={editingKey.maskedAccountId || '32 محرفاً سداسياً عشوائياً'} className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink font-mono outline-none focus:border-accent" />
              </label>
            )}
            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">مفتاح بديل (اتركه فارغاً للإبقاء على المفتاح الحالي)</span>
              <input type="password" autoComplete="off" dir="ltr" value={editApiKey} onChange={(e) => setEditApiKey(e.target.value)} placeholder={editingKey.maskedKey} className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink font-mono outline-none focus:border-accent" />
            </label>
            <div className="flex items-center gap-2 pt-2">
              <button type="submit" disabled={savingEdit} className="flex-1 min-h-[42px] rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                {savingEdit ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
              </button>
              <button type="button" onClick={() => setEditingKey(null)} className="flex-1 min-h-[42px] rounded-xl admin-glass-subtle-btn text-xs font-medium cursor-pointer">
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
