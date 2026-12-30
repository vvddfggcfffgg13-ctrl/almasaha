import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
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
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useAiStatus } from '../../contexts/AiStatusContext';
import { useToast } from '../../contexts/ToastContext';
import {
  addAiKey,
  deleteAiKey,
  fetchAiConfig,
  listSmartEditorJobs,
  reorderAiKeys,
  setActiveAiKey,
  testAiKeyConnection,
  testAllAiProviders,
  updateAiFailoverPolicy,
  updateAiFlags,
  updateAiKey,
  verifyAvailableModels,
} from '../../services/aiService';
import { CloudflareRoutingSection } from './CloudflareRoutingSection';
import {
  DEFAULT_AI_PROVIDER_CATALOG,
  type AiConfigResponse,
  type AiEditorJobStats,
  type AiErrorCategory,
  type AiErrorCode,
  type AiModelsVerificationResponse,
  type AiProviderId,
  type AiProviderTestAllResponse,
  type PublicAiKeyMetadata,
} from '../../lib/aiTypes';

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

function categoryBadge(category: AiErrorCategory): { label: string; cls: string } {
  switch (category) {
    case 'ok':
      return { label: 'نجاح تبديل', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' };
    case 'key':
      return { label: 'المفتاح', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' };
    case 'billing':
      return { label: 'الفوترة', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' };
    case 'quota':
      return { label: 'الحصة', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
    case 'model':
      return { label: 'النموذج', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
    case 'network':
      return { label: 'الشبكة', cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' };
    case 'timeout':
      return { label: 'المهلة', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
    case 'format':
      return { label: 'الصيغة', cls: 'bg-purple-500/12 text-purple-700 dark:text-purple-300' };
    default:
      return { label: 'خادم المزود', cls: 'bg-surface-subtle text-ink-secondary' };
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
  const [newSetActive, setNewSetActive] = useState(true);

  // Edit/replace existing key modal state
  const [editingKey, setEditingKey] = useState<PublicAiKeyMetadata | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editProvider, setEditProvider] = useState<AiProviderId>('gemini');
  const [editModel, setEditModel] = useState('');
  const [editCustomModel, setEditCustomModel] = useState('');
  const [editApiKey, setEditApiKey] = useState('');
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
  const [showDiagLogs, setShowDiagLogs] = useState(false);
  const [jobStats, setJobStats] = useState<AiEditorJobStats | null>(null);
  const [jobsStorageBackend, setJobsStorageBackend] = useState<string | null>(null);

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

  useEffect(() => {
    if (role === 'founder') {
      void loadConfig();
    }
  }, [role, loadConfig]);

  // Double guard on client side (primary enforcement is strictly server-side)
  if (role !== 'founder') {
    return (
      <div className="admin-glass-panel p-6 text-center space-y-2">
        <ShieldCheck className="w-7 h-7 mx-auto text-rose-600" />
        <h2 className="text-base font-bold text-ink">صلاحية مقصورة على المؤسس الأعلى فقط</h2>
        <p className="text-xs text-ink-muted">
          لا تتوفر إدارة مزودي الذكاء الاصطناعي ومفاتيح API لغير حساب المؤسس الأعلى.
        </p>
      </div>
    );
  }

  // Always keep Gemini & OpenRouter catalog populated even if server fetch fails
  const providers =
    config?.providers && config.providers.length > 0
      ? config.providers
      : DEFAULT_AI_PROVIDER_CATALOG;
  const selectedProviderMeta = providers.find((p) => p.id === newProvider) ?? providers[0];
  const editProviderMeta = providers.find((p) => p.id === editProvider) ?? providers[0];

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
        if (res.checkedModelValid === false) {
          toast(`النموذج «${res.checkedModel}» غير متاح لهذا المزود.`, 'error');
        } else {
          toast(`تم التحقق من ${res.models.length} نموذج متاح.`, 'success');
        }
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
        if (res.checkedModelValid === false) {
          toast(`النموذج «${k.model}» غير متاح حالياً لهذا المفتاح.`, 'error');
        } else {
          toast(`تم التحقق من النماذج المتاحة (${res.models.length}).`, 'success');
        }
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
      const updated = await updateAiKey({
        id: k.id,
        model: suggestedModel,
      });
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
      newLabel.trim() || `مفتاح ${selectedProviderMeta?.shortLabel ?? newProvider}`;

    savingNewRef.current = true;
    setSavingNew(true);
    try {
      const updated = await addAiKey({
        label: resolvedLabel,
        provider: newProvider,
        model: chosenModel,
        apiKey: trimmedKey,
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
      setCustomModel('');
      const storageNote = updated.persistent
        ? updated.storageBackend === 'cloudflare_kv'
          ? 'في Cloudflare KV بشكل دائم ومشفّر'
          : 'في خزنة Supabase بشكل دائم ومشفّر'
        : 'في ذاكرة الخادم المؤقتة فقط (غير دائم بعد إعادة التشغيل)';
      const okMsg = `تم حفظ المفتاح «${resolvedLabel}» ${storageNote} بنجاح (إجمالي المفاتيح المحفوظة: ${updated.keys.length}).`;
      setSaveFeedback({ type: 'success', text: okMsg });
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
    setBusyId(keyId ?? 'test-active');
    try {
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
  };

  const handleToggleKeyEnabled = async (record: PublicAiKeyMetadata, nextEnabled: boolean) => {
    setBusyId(record.id);
    try {
      const updated = await updateAiKey({
        id: record.id,
        enabled: nextEnabled,
      });
      const verified = updated.keys.find((k) => k.id === record.id);
      if (!verified || verified.enabled !== nextEnabled) {
        throw new Error('لم يتم التحقق من تحديث حالة تفعيل المفتاح على الخادم.');
      }
      setConfig(updated);
      toast(
        nextEnabled
          ? `تم تفعيل المفتاح «${record.label}».`
          : `تم إيقاف المفتاح «${record.label}» دون حذفه.`,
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
      });
      const verified = updated.keys.find((k) => k.id === editingKey.id);
      if (!verified || verified.provider !== editProvider || verified.model !== chosenModel) {
        throw new Error('لم يتم التحقق من حفظ تعديلات المفتاح على الخادم.');
      }
      setConfig(updated);
      setEditingKey(null);
      setEditApiKey('');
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
          : 'تم إيقاف مساعد «اسأل المساحة» لجميع الزوار وحفظ القرار بنجاح (يبقى «المحرر الذكي» فعالاً).',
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
      if (res.testedCount === 0) {
        toast('لا توجد مفاتيح مفعّلة لاختبارها حالياً.', 'error');
      } else if (res.failedCount === 0) {
        toast(`نجح اختبار جميع المزودات (${res.passedCount}/${res.testedCount}).`, 'success');
      } else {
        toast(
          `نجح ${res.passedCount} من أصل ${res.testedCount} مزود. راجع تفاصيل الفشل أدناه.`,
          'error'
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر اختبار جميع المزودات.', 'error');
    } finally {
      setTestingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Independent Visitor Assistant & Badge Controls */}
      {config && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="admin-glass-panel p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Power className="w-4 h-4 text-accent shrink-0" />
                  <span>حالة مساعد اسأل المساحة</span>
                </h2>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  يتحكم هذا الخيار في مساعد الزوار «اسأل المساحة» فقط في جميع الصفحات ونسخة PWA
                  ويحجب طلباته من الخادم أيضاً عند الإيقاف. لا يؤثر إطلاقاً على «المحرر الذكي».
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${
                  config.askAlmasahaEnabled
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                }`}
              >
                {config.askAlmasahaEnabled ? 'يعمل' : 'متوقف'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={savingFlags !== null}
                aria-pressed={config.askAlmasahaEnabled}
                onClick={() => void handleToggleAskAlmasaha(true)}
                className={`ios-tap min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                  config.askAlmasahaEnabled
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-surface hairline text-ink-secondary hover:text-ink'
                }`}
              >
                {savingFlags === 'ask' && !config.askAlmasahaEnabled ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Power className="w-3.5 h-3.5" />
                )}
                <span>تشغيل المساعد</span>
              </button>
              <button
                type="button"
                disabled={savingFlags !== null}
                aria-pressed={!config.askAlmasahaEnabled}
                onClick={() => void handleToggleAskAlmasaha(false)}
                className={`ios-tap min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                  !config.askAlmasahaEnabled
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-surface hairline text-ink-secondary hover:text-ink'
                }`}
              >
                {savingFlags === 'ask' && config.askAlmasahaEnabled ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Power className="w-3.5 h-3.5" />
                )}
                <span>إيقاف المساعد</span>
              </button>
            </div>
          </div>

          <div className="admin-glass-panel p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-ink flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
                  <span>إظهار علامة الذكاء الاصطناعي</span>
                </h2>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  خيار بصري مستقل لإظهار أو إخفاء أيقونة/نجمة الذكاء الاصطناعي وشعارته في الواجهة.
                  لا يوقف «اسأل المساحة» ولا «المحرر الذكي».
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${
                  config.showAiBadge
                    ? 'bg-accent-soft text-accent'
                    : 'bg-surface-subtle text-ink-muted'
                }`}
              >
                {config.showAiBadge ? 'ظاهرة' : 'مخفية'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={savingFlags !== null}
                aria-pressed={config.showAiBadge}
                onClick={() => void handleToggleAiBadge(true)}
                className={`ios-tap min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                  config.showAiBadge
                    ? 'bg-accent text-white shadow-sm'
                    : 'bg-surface hairline text-ink-secondary hover:text-ink'
                }`}
              >
                {savingFlags === 'badge' && !config.showAiBadge ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>إظهار العلامة</span>
              </button>
              <button
                type="button"
                disabled={savingFlags !== null}
                aria-pressed={!config.showAiBadge}
                onClick={() => void handleToggleAiBadge(false)}
                className={`ios-tap min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                  !config.showAiBadge
                    ? 'bg-ink text-canvas shadow-sm'
                    : 'bg-surface hairline text-ink-secondary hover:text-ink'
                }`}
              >
                {savingFlags === 'badge' && config.showAiBadge ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span>إخفاء العلامة</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {config && (
        <CloudflareRoutingSection
          config={config}
          onConfigUpdate={(next) => setConfig(next)}
          onNotify={(msg, type) => toast(msg, type)}
        />
      )}

      {/* Header summary */}
      <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-ink flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-accent" />
                <span>إعدادات الذكاء الاصطناعي ومفاتيح API</span>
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
              إدارة موحدة ومشفّرة على الخادم للمحرر الذكي ومساعد «اسأل المساحة». لا تُحفظ المفاتيح في
              المتصفح ولا في Local Storage ولا تُكشف للقراء أو لبقية المستخدمين مطلقاً.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadConfig()}
            disabled={loading}
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث الحالة</span>
          </button>
        </div>

        {config && (
          <>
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
                <p className="text-[10px] text-ink-muted">
                  حالة «اسأل المساحة»:{' '}
                  {config.flagsStorageBackend === 'site_settings'
                    ? 'محفوظة دائماً في Supabase'
                    : config.flagsStorageBackend === 'cloudflare_kv'
                    ? 'محفوظة دائماً في Cloudflare KV'
                    : 'ذاكرة مؤقتة'}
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

            {config.providerStates && config.providerStates.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {config.providerStates.map((ps) => (
                  <div
                    key={ps.provider}
                    className="p-3.5 rounded-xl bg-surface/55 hairline flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-bold text-ink">{ps.label}</p>
                      <p className="text-[11px] text-ink-muted truncate" dir="ltr">
                        {ps.activeModel ? ps.activeModel : 'لا يوجد نموذج نشط'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-ink-secondary text-[10px] font-medium">
                        {ps.enabledCount}/{ps.keysCount} مفعّل
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          ps.hasActiveKey
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : ps.enabledCount > 0 || ps.envConfigured
                            ? 'bg-accent-soft text-accent'
                            : 'bg-surface-subtle text-ink-muted'
                        }`}
                      >
                        {ps.hasActiveKey
                          ? 'نشط'
                          : ps.enabledCount > 0
                          ? 'جاهز'
                          : ps.envConfigured
                          ? 'بيئة الخادم'
                          : 'غير مهيّأ'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {config?.warnings.map((w, idx) => (
          <div
            key={idx}
            className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2 leading-relaxed"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{w}</span>
          </div>
        ))}
      </section>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={loadConfig} className="underline font-semibold cursor-pointer">
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Add new API key */}
      <form onSubmit={handleAddKey} className="admin-glass-panel p-5 sm:p-6 space-y-4">
        <h3 className="text-sm font-bold text-ink flex items-center gap-2">
          <Plus className="w-4 h-4 text-accent" />
          <span>إضافة مفتاح API جديد</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-ink-secondary">اسم المفتاح</span>
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="مثال: Gemini الرئيسي"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-ink-secondary">المزود</span>
            <select
              value={newProvider}
              onChange={(e) => handleProviderChange(e.target.value as AiProviderId)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-ink-secondary">النموذج</span>
            <select
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            >
              {(selectedProviderMeta?.models ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-ink-secondary">مفتاح API (يُشفّر فوراً)</span>
            <input
              type="password"
              autoComplete="off"
              dir="ltr"
              value={newApiKey}
              onChange={(e) => setNewApiKey(e.target.value)}
              placeholder="AIza... أو sk-or-..."
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent font-mono"
            />
          </label>
        </div>

        {selectedProviderMeta && (
          <div className="space-y-3">
            <p className="text-[11px] text-ink-muted leading-relaxed">
              {selectedProviderMeta.description}{' '}
              {!customModel.trim() && selectedProviderMeta.models.find((m) => m.id === newModel)?.freeTierNote}
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 block flex-1 min-w-[240px] max-w-md">
                <span className="text-[11px] font-medium text-ink-muted">
                  {newProvider === 'openrouter'
                    ? 'نموذج OpenRouter مخصص (اختياري — النماذج غير المنتهية بـ :free قد تكون مدفوعة)'
                    : 'نموذج Gemini مخصص (اختياري — يمكنك اختياره بعد فحص النماذج المتاحة)'}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder={
                    newProvider === 'openrouter'
                      ? 'اتركه فارغاً لاستخدام النموذج المجاني المختار أعلاه'
                      : 'مثال: gemini-helium'
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink outline-none focus:border-accent"
                />
              </label>

              <button
                type="button"
                disabled={checkingModels === 'form'}
                onClick={() => void handleVerifyFormModels()}
                className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {checkingModels === 'form' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>التحقق من النماذج المتاحة</span>
              </button>
            </div>

            {formModelsResult && (
              <div className="p-3.5 rounded-xl bg-surface/70 hairline space-y-2.5">
                {!formModelsResult.ok ? (
                  <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                    {errorCodeLabel(formModelsResult.errorCode)
                      ? `${errorCodeLabel(formModelsResult.errorCode)}: `
                      : ''}
                    {formModelsResult.error || 'تعذّر التحقق من النماذج المتاحة.'}
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-ink">
                        النماذج المتاحة فعلياً ({formModelsResult.models.length})
                      </p>
                      {formModelsResult.checkedModelValid === false && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                            النموذج «{formModelsResult.checkedModel}» غير متاح
                          </span>
                          {formModelsResult.suggestedModel && (
                            <button
                              type="button"
                              onClick={() => {
                                const suggested = formModelsResult.suggestedModel!;
                                const inList = selectedProviderMeta.models.some((m) => m.id === suggested);
                                if (inList) {
                                  setNewModel(suggested);
                                  setCustomModel('');
                                } else {
                                  setCustomModel(suggested);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-accent text-white text-[11px] font-semibold cursor-pointer"
                            >
                              تطبيق النموذج المقترح ({formModelsResult.suggestedModel})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                      {formModelsResult.models.slice(0, 40).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            const inCatalog = selectedProviderMeta.models.some((c) => c.id === m.id);
                            if (inCatalog) {
                              setNewModel(m.id);
                              setCustomModel('');
                            } else {
                              setCustomModel(m.id);
                            }
                          }}
                          className="p-2 rounded-lg bg-surface hairline hover:border-accent/50 text-right flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <span className="text-[11px] font-mono text-ink truncate" dir="ltr">
                            {m.id}
                          </span>
                          {formModelsResult.provider === 'openrouter' && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                m.isFree && m.pricingVerified
                                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {m.isFree && m.pricingVerified ? 'مجاني (0/0 مُتحقّق)' : 'مدفوع'}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {saveFeedback && (
          <div
            role="status"
            className={`p-3 rounded-xl text-xs leading-relaxed flex items-start gap-2 ${
              saveFeedback.type === 'success'
                ? 'bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300'
            }`}
          >
            {saveFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{saveFeedback.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={newSetActive}
              onChange={(e) => setNewSetActive(e.target.checked)}
              className="rounded accent-[var(--brand-accent)]"
            />
            <span>تفعيل هذا المفتاح مباشرة بعد الحفظ</span>
          </label>

          <button
            type="submit"
            disabled={savingNew}
            className="ios-tap min-h-[42px] px-5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {savingNew ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{savingNew ? 'جارٍ التشفير والحفظ...' : 'حفظ المفتاح على الخادم'}</span>
          </button>
        </div>
      </form>

      {/* Failover Policy & Last Generation Info */}
      {config && (
        <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                <span>التبديل التلقائي بين المزودين وسجل آخر توليد</span>
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed max-w-2xl">
                عند تعثّر المزود الرئيسي (انتهاء مهلة، حصة، عطل مؤقت أو خطأ مفتاح/نموذج)، ينتقل
                النظام تلقائياً إلى المزود الاحتياطي المفعّل التالي حسب الأولوية، دون تكرار المسودات
                أو إيقاف عمل المحرر الذكي.
              </p>
            </div>
            <button
              type="button"
              disabled={testingAll}
              onClick={() => void handleTestAll()}
              className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {testingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span>{testingAll ? 'جارٍ اختبار الجميع...' : 'اختبار جميع المزودات المفعّلة'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="p-3.5 rounded-xl bg-surface/65 hairline flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={savingPolicy}
                checked={config.failoverPolicy?.autoFailoverEnabled !== false}
                onChange={(e) =>
                  void handleUpdatePolicy({ autoFailoverEnabled: e.target.checked })
                }
                className="mt-0.5 rounded accent-[var(--brand-accent)]"
              />
              <span className="space-y-0.5">
                <span className="text-xs font-bold text-ink block">تفعيل التبديل التلقائي</span>
                <span className="text-[11px] text-ink-muted block">
                  تجربة المزودين الاحتياطيين تلقائياً عند تعثّر المزود الحالي.
                </span>
              </span>
            </label>

            <label className="p-3.5 rounded-xl bg-surface/65 hairline flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={savingPolicy}
                checked={config.failoverPolicy?.preferPrimary !== false}
                onChange={(e) => void handleUpdatePolicy({ preferPrimary: e.target.checked })}
                className="mt-0.5 rounded accent-[var(--brand-accent)]"
              />
              <span className="space-y-0.5">
                <span className="text-xs font-bold text-ink block">العودة التلقائية للرئيسي</span>
                <span className="text-[11px] text-ink-muted block">
                  تبدأ كل عملية جديدة بالمفتاح الرئيسي النشط بمجرد عودته للعمل.
                </span>
              </span>
            </label>

            <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
              <p className="text-[11px] text-ink-muted">آخر مزود أنتج مسودة بنجاح</p>
              {config.lastGenerationInfo ? (
                <>
                  <p className="text-xs font-bold text-ink font-mono" dir="ltr">
                    {config.lastGenerationInfo.provider} · {config.lastGenerationInfo.model}
                  </p>
                  <p className="text-[11px] text-ink-secondary">
                    {new Date(config.lastGenerationInfo.at).toLocaleString('ar-IQ')}
                    {config.lastGenerationInfo.failoverUsed
                      ? ` · تبديل تلقائي (${config.lastGenerationInfo.attempts} محاولات)`
                      : ' · من المحاولة الأولى'}
                  </p>
                </>
              ) : (
                <p className="text-xs text-ink-muted">لم تُسجّل عملية توليد بعد.</p>
              )}
            </div>
          </div>

          {testAllResult && (
            <div className="p-3.5 rounded-xl bg-surface/75 hairline space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-ink">
                  نتائج اختبار جميع المزودات المفعّلة ({testAllResult.passedCount} ناجح /{' '}
                  {testAllResult.failedCount} فاشل)
                </span>
                <button
                  type="button"
                  onClick={() => setTestAllResult(null)}
                  className="text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                >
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
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                          item.ok
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {item.ok ? `متصل (${item.latencyMs}ms)` : errorCodeLabel(item.errorCode) ?? 'فشل'}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted font-mono truncate" dir="ltr">
                      {item.provider} · {item.model}
                    </p>
                    {!item.ok && item.error && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-relaxed">
                        {item.error}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Vault keys list */}
      <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            المفاتيح المحفوظة وترتيب الأولوية ({config?.keys.length ?? 0})
          </h3>
          {config && config.activeSource !== 'none' && (
            <button
              type="button"
              disabled={busyId === 'test-active'}
              onClick={() => handleTest()}
              className="ios-tap min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busyId === 'test-active' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span>اختبار المفتاح النشط</span>
            </button>
          )}
        </div>

        {loading && !config ? (
          <div className="py-6 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>جارٍ تحميل الحالة...</span>
          </div>
        ) : (config?.keys.length ?? 0) === 0 ? (
          <p className="text-xs text-ink-muted py-4 text-center">
            لا توجد مفاتيح مضافة يدوياً بعد. أضف مفتاحاً أعلاه أو اعتمد على متغيرات بيئة الخادم الموضحة أدناه.
          </p>
        ) : (
          <div className="space-y-3">
            {config?.keys.map((k, keyIdx) => {
              const diag = keyTestDiagnostics[k.id];
              const effectiveErrorCode = diag?.errorCode ?? k.lastErrorCode ?? null;
              const st = statusMeta(k.lastStatus, effectiveErrorCode);
              const provLabel = config.providers.find((p) => p.id === k.provider)?.shortLabel ?? k.provider;
              const isBusy = busyId === k.id;
              const modelsCheck = keyModelsResults[k.id];
              const suggestedModel =
                diag?.suggestedModel ||
                (modelsCheck?.checkedModelValid === false ? modelsCheck.suggestedModel : null) ||
                null;
              return (
                <div
                  key={k.id}
                  className={`p-4 rounded-2xl hairline space-y-3 transition-colors ${
                    k.isActive ? 'bg-accent-soft border-accent/35' : 'bg-surface/65'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-surface-subtle text-ink-muted text-[10px] font-bold">
                          أولوية #{keyIdx + 1}
                        </span>
                        <span className="text-sm font-bold text-ink">{k.label}</span>
                        {k.isActive && (
                          <span className="px-2 py-0.5 rounded-md bg-accent text-white text-[11px] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            رئيسي نشط
                          </span>
                        )}
                        {k.enabled === false && (
                          <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-ink-muted text-[11px] font-semibold">
                            موقوف
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${st.cls}`}>
                          {st.label}
                        </span>
                        {diag?.httpStatus && k.lastStatus !== 'ok' && (
                          <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-ink-muted text-[10px] font-mono" dir="ltr">
                            HTTP {diag.httpStatus}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-secondary font-mono" dir="ltr">
                        {provLabel} · {k.model} · {k.maskedKey}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
                        {k.lastTestedAt && (
                          <span>آخر اختبار: {new Date(k.lastTestedAt).toLocaleString('ar-IQ')}</span>
                        )}
                        {k.lastSuccessAt && (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            آخر اتصال ناجح: {new Date(k.lastSuccessAt).toLocaleString('ar-IQ')}
                          </span>
                        )}
                      </div>
                      {k.lastError && (
                        <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed pt-0.5">
                          {k.lastError}
                        </p>
                      )}
                      {suggestedModel && suggestedModel !== k.model && (
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-ink-muted">
                            نموذج مقترح متاح: <code className="font-mono text-ink">{suggestedModel}</code>
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApplySuggestedModel(k, suggestedModel)}
                            className="px-2.5 py-1 rounded-lg bg-accent text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            تطبيق النموذج المقترح
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {config.keys.length > 1 && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={reordering || keyIdx === 0}
                            onClick={() => void handleMoveKeyPriority(keyIdx, 'up')}
                            aria-label="رفع الأولوية"
                            title="رفع الأولوية"
                            className="ios-tap min-h-[34px] px-2 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer disabled:opacity-35"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={reordering || keyIdx === config.keys.length - 1}
                            onClick={() => void handleMoveKeyPriority(keyIdx, 'down')}
                            aria-label="خفض الأولوية"
                            title="خفض الأولوية"
                            className="ios-tap min-h-[34px] px-2 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer disabled:opacity-35"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {!k.isActive && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleActivate(k.id)}
                          className="ios-tap min-h-[34px] px-3 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          تعيين كرئيسي
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleKeyEnabled(k, k.enabled === false)}
                        className="ios-tap min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{k.enabled === false ? 'تشغيل' : 'إيقاف'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleTest(k.id)}
                        className="ios-tap min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
                        <span>اختبار</span>
                      </button>
                      <button
                        type="button"
                        disabled={checkingModels === k.id || isBusy}
                        onClick={() => void handleVerifySavedKeyModels(k)}
                        className="ios-tap min-h-[34px] px-3 rounded-lg admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {checkingModels === k.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>فحص النماذج</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(k)}
                        aria-label="تعديل أو استبدال المفتاح"
                        className="ios-tap min-h-[34px] px-2.5 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer disabled:opacity-50"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === k.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(k.id)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(k.id)}
                          aria-label="حذف المفتاح"
                          className="ios-tap min-h-[34px] px-2.5 rounded-lg text-rose-600 hover:bg-rose-500/10 text-xs cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {modelsCheck && (
                    <div className="p-3 rounded-xl bg-surface/80 hairline space-y-2">
                      {!modelsCheck.ok ? (
                        <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                          {errorCodeLabel(modelsCheck.errorCode)
                            ? `${errorCodeLabel(modelsCheck.errorCode)}: `
                            : ''}
                          {modelsCheck.error || 'تعذّر التحقق من النماذج المتاحة لهذا المفتاح.'}
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-ink">
                              النماذج المتاحة فعلياً ({modelsCheck.models.length})
                            </span>
                            <span
                              className={
                                modelsCheck.checkedModelValid === false
                                  ? 'font-semibold text-rose-700 dark:text-rose-300'
                                  : 'font-semibold text-emerald-700 dark:text-emerald-300'
                              }
                            >
                              {modelsCheck.checkedModelValid === false
                                ? `النموذج الحالي (${k.model}) غير متاح`
                                : `النموذج الحالي (${k.model}) متاح`}
                            </span>
                          </div>
                          <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {modelsCheck.models.slice(0, 30).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                disabled={isBusy || m.id === k.model}
                                onClick={() => void handleApplySuggestedModel(k, m.id)}
                                className={`p-1.5 px-2.5 rounded-lg hairline text-right flex items-center justify-between gap-2 text-[11px] cursor-pointer disabled:cursor-default ${
                                  m.id === k.model
                                    ? 'bg-accent-soft border-accent/40'
                                    : 'bg-surface hover:border-accent/40'
                                }`}
                              >
                                <span className="font-mono text-ink truncate" dir="ltr">
                                  {m.id}
                                </span>
                                {modelsCheck.provider === 'openrouter' && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                      m.isFree && m.pricingVerified
                                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                    }`}
                                  >
                                    {m.isFree && m.pricingVerified ? 'مجاني (0/0 مُتحقّق)' : 'مدفوع'}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Internal Provider Diagnostics & Failover Log (Secret-free, founder-only) */}
      {config && (
        <section className="admin-glass-panel p-5 sm:p-6 space-y-3">
          <button
            type="button"
            onClick={() => setShowDiagLogs((prev) => !prev)}
            className="w-full flex items-center justify-between gap-3 text-right cursor-pointer"
          >
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                <span>سجل تشخيص الأخطاء والتبديل التلقائي ({config.diagnosticLogs?.length ?? 0})</span>
              </h3>
              <p className="text-[11px] text-ink-muted">
                سجل داخلي للمؤسس فقط يوثّق أخطاء المزودين وعمليات التبديل التلقائي دون حفظ أي مفاتيح أو أسرار.
              </p>
            </div>
            {showDiagLogs ? (
              <ChevronUp className="w-4 h-4 text-ink-muted shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
            )}
          </button>

          {showDiagLogs && (
            (config.diagnosticLogs?.length ?? 0) === 0 ? (
              <p className="text-xs text-ink-muted py-3 text-center">
                لا توجد أحداث أخطاء أو تبديل تلقائي مسجّلة حتى الآن.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {config.diagnosticLogs.map((log) => {
                  const badge = categoryBadge(log.errorCategory);
                  return (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-surface/65 hairline space-y-1 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="font-bold text-ink">{log.keyLabel}</span>
                          <span className="text-[10px] text-ink-muted font-mono" dir="ltr">
                            {log.provider} · {log.model}
                          </span>
                          {log.httpStatus && (
                            <span className="px-1.5 py-0.5 rounded bg-surface-subtle text-[10px] text-ink-muted font-mono" dir="ltr">
                              HTTP {log.httpStatus}
                            </span>
                          )}
                          {log.attemptedFailover && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[10px] font-semibold">
                              {log.failoverSucceeded ? 'نجح البديل' : log.allFailed ? 'فشلت جميع الخدمات' : 'تحوّل لبديل'}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-ink-muted">
                          {new Date(log.at).toLocaleString('ar-IQ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary leading-relaxed">{log.message}</p>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </section>
      )}

      {/* Server Environment Fallbacks */}
      {config && (
        <section className="admin-glass-panel p-5 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">أسرار بيئة الخادم (Cloudflare Secrets / .env)</h3>
            {config.activeKeyId && config.envFallbacks.some((f) => f.configured) && (
              <button
                type="button"
                disabled={busyId === 'env'}
                onClick={() => handleActivate(null)}
                className="text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                استخدام مفتاح الخادم الافتراضي
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {config.envFallbacks.map((f) => (
              <div
                key={f.envVar}
                className="p-3.5 rounded-xl bg-surface/65 hairline flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink font-mono" dir="ltr">
                    {f.envVar}
                  </p>
                  <p className="text-[11px] text-ink-muted truncate">{f.model}</p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                    f.configured
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'bg-surface-subtle text-ink-muted'
                  }`}
                >
                  {f.configured ? 'متوفر' : 'غير مضبوط'}
                </span>
              </div>
            ))}
            <div className="p-3.5 rounded-xl bg-surface/65 hairline flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-ink font-mono" dir="ltr">
                  AI_KEY_ENCRYPTION_SECRET
                </p>
                <p className="text-[11px] text-ink-muted truncate">تشفير خزنة المفاتيح الدائمة</p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                  config.encryptionSecretConfigured
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/12 text-amber-800 dark:text-amber-200'
                }`}
              >
                {config.encryptionSecretConfigured ? 'متوفر' : 'غير مضبوط'}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            ملاحظة Cloudflare Pages: المتغيرات المضافة محلياً أو في بيئة المعاينة لا تنتقل تلقائياً
            إلى الموقع المنشور. لحفظ المفاتيح بشكل دائم وآمن بعد إعادة النشر وإعادة التشغيل، اضبط{' '}
            <code className="font-mono">AI_KEY_ENCRYPTION_SECRET</code> (16 حرفاً على الأقل) مع ربط{' '}
            <code className="font-mono">AI_CONFIG_KV</code> (الخيار المفضّل) أو إضافة{' '}
            <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> في{' '}
            <strong>Settings → Environment variables</strong>. وتُحفظ حالة تشغيل/إيقاف «اسأل المساحة»
            تلقائياً ودائماً في جدول <code className="font-mono">site_settings</code> داخل Supabase.
          </p>
        </section>
      )}

      {/* Smart Editor Async Jobs Monitoring (Founder-only, zero secrets) */}
      {jobStats && (
        <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                <span>مراقبة مهام المحرر الذكي</span>
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                مؤشرات المهام المحفوظة دون عرض أي مفاتيح أو أسرار أو نصوص داخلية.
                {jobsStorageBackend
                  ? ` · مخزن المهام: ${
                      jobsStorageBackend === 'cloudflare_kv'
                        ? 'Cloudflare KV دائم'
                        : jobsStorageBackend === 'supabase_vault'
                        ? 'قاعدة البيانات الدائمة'
                        : 'ذاكرة محلية مؤقتة'
                    }`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadConfig()}
              className="ios-tap px-3 py-1.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث المؤشرات</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="p-3 rounded-xl bg-surface/70 hairline text-center space-y-0.5">
              <p className="text-lg font-bold text-ink tabular-nums">{jobStats.totalJobs}</p>
              <p className="text-[11px] text-ink-muted">إجمالي المهام</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 hairline text-center space-y-0.5">
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {jobStats.succeededCount}
              </p>
              <p className="text-[11px] text-ink-muted">مهام مكتملة</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-500/10 hairline text-center space-y-0.5">
              <p className="text-lg font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                {jobStats.failedCount}
              </p>
              <p className="text-[11px] text-ink-muted">مهام فاشلة</p>
            </div>
            <div className="p-3 rounded-xl bg-sky-500/10 hairline text-center space-y-0.5">
              <p className="text-lg font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                {jobStats.activeCount}
              </p>
              <p className="text-[11px] text-ink-muted">قيد التنفيذ</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 hairline text-center space-y-0.5">
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {jobStats.savedDraftsCount}
              </p>
              <p className="text-[11px] text-ink-muted">مسودات محفوظة</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 hairline text-center space-y-0.5">
              <p className="text-lg font-bold text-amber-800 dark:text-amber-200 tabular-nums">
                {jobStats.unsavedGeneratedCount}
              </p>
              <p className="text-[11px] text-ink-muted">بانتظار الحفظ</p>
            </div>
          </div>
          {jobStats.failoverEventsCount > 0 && (
            <p className="text-[11px] text-ink-secondary">
              عدد مرات التبديل التلقائي إلى مزود احتياطي في المهام المسجلة:{' '}
              <strong className="tabular-nums">{jobStats.failoverEventsCount}</strong>
            </p>
          )}
        </section>
      )}

      {/* Edit / Replace Key Modal */}
      {editingKey && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEdit}
            className="ios-card-lg max-w-md w-full p-6 space-y-4 animate-soft-enter"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-ink">تعديل أو استبدال المفتاح</h3>
              <button
                type="button"
                onClick={() => setEditingKey(null)}
                className="p-1.5 rounded-full bg-surface-subtle text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">الاسم</span>
              <input
                type="text"
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
              />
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
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">النموذج</span>
              <select
                value={editModel}
                onChange={(e) => {
                  setEditModel(e.target.value);
                  setEditCustomModel('');
                }}
                className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink outline-none focus:border-accent"
              >
                {(editProviderMeta?.models ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">
                نموذج مخصص (اختياري — يتجاوز الاختيار أعلاه)
              </span>
              <input
                type="text"
                dir="ltr"
                value={editCustomModel}
                onChange={(e) => setEditCustomModel(e.target.value)}
                placeholder="اتركه فارغاً لاستخدام النموذج المختار"
                className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono outline-none focus:border-accent"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">
                مفتاح بديل (اتركه فارغاً للإبقاء على المفتاح الحالي)
              </span>
              <input
                type="password"
                autoComplete="off"
                dir="ltr"
                value={editApiKey}
                onChange={(e) => setEditApiKey(e.target.value)}
                placeholder={editingKey.maskedKey}
                className="w-full min-h-[40px] px-3 rounded-xl bg-surface hairline text-sm text-ink font-mono outline-none focus:border-accent"
              />
            </label>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 min-h-[42px] rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
              </button>
              <button
                type="button"
                onClick={() => setEditingKey(null)}
                className="flex-1 min-h-[42px] rounded-xl admin-glass-subtle-btn text-xs font-medium cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
