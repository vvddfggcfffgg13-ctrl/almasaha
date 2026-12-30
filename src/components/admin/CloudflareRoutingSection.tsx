import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Wifi,
} from 'lucide-react';
import {
  testCloudflareAiConnection,
  updateAiRouting,
} from '../../services/aiService';
import type { AiConfigResponse, AiRoutingPrefs } from '../../lib/aiTypes';

const CF_TEXT_MODELS = [
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', label: 'Llama 3.3 70B Instruct FP8 (موصى به للعربية)' },
  { id: '@cf/qwen/qwen2.5-72b-instruct', label: 'Qwen 2.5 72B Instruct (متعدد اللغات)' },
  { id: '@cf/meta/llama-3.1-8b-instruct-fast', label: 'Llama 3.1 8B Instruct Fast (سريع واقتصادي)' },
  { id: '@cf/meta/llama-4-scout-17b-16e-instruct', label: 'Llama 4 Scout 17B Instruct' },
];

interface CloudflareRoutingSectionProps {
  config: AiConfigResponse;
  onConfigUpdate: (next: AiConfigResponse) => void;
  onNotify: (msg: string, type: 'success' | 'error') => void;
}

export function CloudflareRoutingSection({
  config,
  onConfigUpdate,
  onNotify,
}: CloudflareRoutingSectionProps) {
  const [saving, setSaving] = useState(false);
  const [testingCf, setTestingCf] = useState(false);
  const [cfTestResult, setCfTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
    model?: string;
  } | null>(null);

  const cfStatus = config.cloudflareStatus;
  const routing: AiRoutingPrefs = config.routing ?? {
    defaultProvider: 'gemini',
    textProvider: 'auto',
    imageProvider: 'cloudflare',
    cloudflareTextModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    cloudflareImageModel: '@cf/black-forest-labs/flux-1-schnell',
    autoFallback: true,
    updatedAt: '',
  };

  const geminiConfigured =
    config.keys.some((k) => k.provider === 'gemini' && k.enabled) ||
    config.envFallbacks.some((f) => f.provider === 'gemini' && f.configured);

  const applyPatch = async (
    patch: Partial<
      Pick<
        AiRoutingPrefs,
        'defaultProvider' | 'textProvider' | 'imageProvider' | 'cloudflareTextModel' | 'autoFallback'
      >
    >
  ) => {
    setSaving(true);
    try {
      const res = await updateAiRouting(patch);
      if (res.config) {
        onConfigUpdate(res.config);
      } else {
        onConfigUpdate({ ...config, routing: res.routing });
      }
      onNotify('تم حفظ تفضيلات توجيه مزودي الذكاء الاصطناعي بنجاح.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'تعذّر حفظ إعدادات التوجيه.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestCloudflare = async () => {
    setTestingCf(true);
    setCfTestResult(null);
    try {
      const res = await testCloudflareAiConnection(routing.cloudflareTextModel);
      if (res.config) {
        onConfigUpdate(res.config);
      }
      if (res.ok) {
        setCfTestResult({
          ok: true,
          latencyMs: res.latencyMs,
          model: res.model,
          message: `اتصال ناجح مع Cloudflare Workers AI (${res.latencyMs}ms)${res.sample ? ` — «${res.sample}»` : ''}`,
        });
        onNotify('تم التحقق من اتصال Cloudflare Workers AI بنجاح.', 'success');
      } else {
        setCfTestResult({
          ok: false,
          model: res.model,
          message: res.error || 'تعذّر الاتصال بـ Cloudflare Workers AI.',
        });
        onNotify(res.error || 'فشل اختبار Cloudflare Workers AI.', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر اختبار Cloudflare Workers AI.';
      setCfTestResult({ ok: false, message: msg });
      onNotify(msg, 'error');
    } finally {
      setTestingCf(false);
    }
  };

  return (
    <section className="admin-glass-panel p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <Cloud className="w-5 h-5 text-accent" />
            <span>محركا الذكاء الاصطناعي الموحدان: Cloudflare Workers AI + Gemini</span>
          </h3>
          <p className="text-xs text-ink-secondary leading-relaxed max-w-2xl">
            تحكّم موحد في اختيار المزود الافتراضي ومزود النصوص ومزود الصور والتبديل التلقائي بينهما عبر
            جميع أدوات المجلة (المحرر الذكي، استوديو الإنتاج، غرفة الأخبار، المقالات، القصائد، ومساعد
            «اسأل المساحة»). بيانات Cloudflare تُقرأ حصراً من الخادم ولا تُرسل للمتصفح مطلقاً.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleTestCloudflare()}
          disabled={testingCf || saving}
          className="ios-tap min-h-[38px] px-3.5 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {testingCf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
          <span>اختبار Cloudflare AI</span>
        </button>
      </div>

      {/* Live status cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-4 rounded-xl bg-surface/65 hairline space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">Cloudflare Workers AI</span>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                cfStatus?.configured
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {cfStatus?.configured ? 'متغيرات الخادم مهيأة' : 'غير مضبوط على الخادم'}
            </span>
          </div>
          <p className="text-[11px] text-ink-muted">
            المتغيرات المطلوبة (Server-only): <code className="font-mono">CLOUDFLARE_ACCOUNT_ID</code> و
            <code className="font-mono"> CLOUDFLARE_API_TOKEN</code>
          </p>
          <p className="text-[11px] text-ink-secondary">
            نموذج الصور: <code className="font-mono">@cf/black-forest-labs/flux-1-schnell</code>
          </p>
          {routing.lastCloudflareTest && (
            <p className="text-[11px] text-ink-muted">
              آخر اختبار:{' '}
              <span className={routing.lastCloudflareTest.ok ? 'text-emerald-600' : 'text-rose-600'}>
                {routing.lastCloudflareTest.ok ? 'ناجح' : 'فشل'}
              </span>
              {routing.lastCloudflareTest.latencyMs ? ` (${routing.lastCloudflareTest.latencyMs}ms)` : ''}
              {routing.lastCloudflareTest.error ? ` — ${routing.lastCloudflareTest.error}` : ''}
            </p>
          )}
        </div>

        <div className="p-4 rounded-xl bg-surface/65 hairline space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">Google Gemini</span>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                geminiConfigured
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {geminiConfigured ? 'مفعّل' : 'غير مضبوط'}
            </span>
          </div>
          <p className="text-[11px] text-ink-muted">
            جميع مفاتيح Gemini وإعداداتها الحالية محفوظة بالكامل وتعمل بالتكامل مع Cloudflare.
          </p>
          <p className="text-[11px] text-ink-secondary">
            آخر عملية نصية:{' '}
            {routing.lastTextOutcome ? (
              <span>
                <span className={routing.lastTextOutcome.ok ? 'text-emerald-600' : 'text-rose-600'}>
                  {routing.lastTextOutcome.ok ? 'نجاح' : 'خطأ'}
                </span>{' '}
                ({routing.lastTextOutcome.provider}
                {routing.lastTextOutcome.fallbackUsed ? ' — تبديل تلقائي' : ''})
              </span>
            ) : (
              'لا توجد عملية مسجلة بعد'
            )}
          </p>
          <p className="text-[11px] text-ink-secondary flex items-center gap-1">
            <ImageIcon className="w-3.5 h-3.5 text-ink-muted" />
            <span>
              آخر توليد صورة:{' '}
              {routing.lastImageOutcome
                ? `${routing.lastImageOutcome.ok ? 'نجاح' : 'خطأ'} (${routing.lastImageOutcome.provider})`
                : 'لا توجد عملية مسجلة بعد'}
            </span>
          </p>
        </div>
      </div>

      {/* Warning banner when Cloudflare env vars are missing */}
      {!cfStatus?.configured && cfStatus?.warningAr && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <p className="leading-relaxed">{cfStatus.warningAr}</p>
        </div>
      )}

      {/* Test result feedback */}
      {cfTestResult && (
        <div
          className={`p-3.5 rounded-xl flex items-start gap-2.5 text-xs ${
            cfTestResult.ok
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          {cfTestResult.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          )}
          <p className="leading-relaxed">{cfTestResult.message}</p>
        </div>
      )}

      {/* Routing selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-ink-muted block">المزود الافتراضي</span>
          <select
            value={routing.defaultProvider}
            disabled={saving}
            onChange={(e) =>
              void applyPatch({ defaultProvider: e.target.value as 'gemini' | 'cloudflare' })
            }
            className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
          >
            <option value="gemini">Google Gemini</option>
            <option value="cloudflare">Cloudflare Workers AI</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-ink-muted block">مزود النصوص والتحرير</span>
          <select
            value={routing.textProvider}
            disabled={saving}
            onChange={(e) =>
              void applyPatch({ textProvider: e.target.value as 'gemini' | 'cloudflare' | 'auto' })
            }
            className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
          >
            <option value="auto">تلقائي (حسب المزود الافتراضي + تبديل)</option>
            <option value="cloudflare">Cloudflare Workers AI أولاً</option>
            <option value="gemini">Google Gemini أولاً</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-ink-muted block">مزود توليد الصور النظيفة</span>
          <select
            value={routing.imageProvider}
            disabled={saving}
            onChange={(e) =>
              void applyPatch({ imageProvider: e.target.value as 'gemini' | 'cloudflare' })
            }
            className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
          >
            <option value="cloudflare">Cloudflare FLUX.1 Schnell</option>
            <option value="gemini">Google Gemini Image</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-ink-muted block">نموذج النصوص في Cloudflare</span>
          <select
            value={routing.cloudflareTextModel}
            disabled={saving}
            onChange={(e) => void applyPatch({ cloudflareTextModel: e.target.value })}
            className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
          >
            {CF_TEXT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Auto-fallback toggle */}
      <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface/50 hairline cursor-pointer">
        <div className="space-y-0.5">
          <span className="text-xs font-semibold text-ink flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5 text-accent" />
            تفعيل التبديل التلقائي الذكي (Cloudflare ⇄ Gemini)
          </span>
          <p className="text-[11px] text-ink-muted">
            عند تعذّر أحد المزودين أو انتهاء حصته، ينتقل النظام تلقائياً إلى المزود الآخر لنفس نوع
            المهمة فقط (النصوص إلى النصوص، والصور إلى الصور) مع الحفاظ الكامل على النص الأصلي.
          </p>
        </div>
        <input
          type="checkbox"
          checked={routing.autoFallback !== false}
          disabled={saving}
          onChange={(e) => void applyPatch({ autoFallback: e.target.checked })}
          className="h-4 w-4 accent-accent cursor-pointer"
        />
      </label>
    </section>
  );
}
