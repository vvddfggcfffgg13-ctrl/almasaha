/**
 * ALMASAHA — Unified Server-Only Cloudflare Workers AI Engine.
 *
 * SECURITY:
 *   - Uses CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN exclusively on the server.
 *   - Never exposes credentials, account IDs, or Bearer tokens to browser responses, logs, or errors.
 *   - Persists founder routing preferences inside existing public.site_settings (key = 'ai_routing_prefs_v1')
 *     — ZERO Supabase schema changes.
 */

import type {
  AiErrorCode,
  AiProviderId,
  AiRuntimeEnv,
} from './types.ts';

export const CLOUDFLARE_DEFAULT_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const CLOUDFLARE_FAST_TEXT_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
export const CLOUDFLARE_DEFAULT_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';

export const CLOUDFLARE_TEXT_MODELS = [
  {
    id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    label: 'Llama 3.3 70B Instruct FP8 (موصى به للعربية)',
    freeTierNote: 'الأقوى للتحرير العربي والمقالات الطويلة والتحليل واستخراج JSON عبر Cloudflare Workers AI.',
    recommended: true,
  },
  {
    id: '@cf/qwen/qwen2.5-72b-instruct',
    label: 'Qwen 2.5 72B Instruct (متعدد اللغات)',
    freeTierNote: 'أداء قوي جداً في العربية والترجمة والتلخيص والتدقيق اللغوي.',
  },
  {
    id: '@cf/meta/llama-3.1-8b-instruct-fast',
    label: 'Llama 3.1 8B Instruct Fast (سريع واقتصادي)',
    freeTierNote: 'سريع جداً وخفيف لاستهلاك الوحدات؛ مناسب للمهام القصيرة والفحص الاحتياطي.',
  },
  {
    id: '@cf/meta/llama-4-scout-17b-16e-instruct',
    label: 'Llama 4 Scout 17B Instruct',
    freeTierNote: 'نموذج حديث متوازن السرعة والجودة للمهام التحريرية متعددة اللغات.',
  },
] as const;

export const CLOUDFLARE_IMAGE_MODEL_META = {
  id: '@cf/black-forest-labs/flux-1-schnell' as const,
  label: 'Cloudflare FLUX.1 Schnell (Workers AI)',
  description: 'توليد صور نظيفة سريعة عبر Cloudflare Workers AI دون الحاجة لمفتاح Gemini مدفوع للصور.',
  paidKeyRequired: false,
  supportsSizes: ['1K'],
};

const SITE_SETTINGS_ROUTING_KEY = 'ai_routing_prefs_v1';
const KV_ROUTING_KEY = 'almasaha:ai_routing_prefs:v1';
const SUPABASE_TIMEOUT_MS = 10_000;

export interface CloudflareAiOutcome {
  ok: boolean;
  at: string;
  provider: AiProviderId;
  model: string;
  latencyMs?: number;
  httpStatus?: number | null;
  errorCode?: AiErrorCode | null;
  error?: string | null;
  fallbackUsed?: boolean;
}

export interface AiTaskRoutingTarget {
  provider: 'auto' | 'gemini' | 'cloudflare';
  model?: string;
}

export interface AiRoutingPrefs {
  defaultProvider: 'gemini' | 'cloudflare';
  textProvider: 'gemini' | 'cloudflare' | 'auto';
  imageProvider: 'gemini' | 'cloudflare';
  cloudflareTextModel: string;
  cloudflareImageModel: '@cf/black-forest-labs/flux-1-schnell';
  autoFallback: boolean;
  taskModels?: {
    article?: string;
    news?: string;
    editor?: string;
    proofread?: string;
    poem?: string;
    ask?: string;
    search?: string;
    text?: string;
    image?: string;
  };
  taskRoutes?: {
    article?: AiTaskRoutingTarget;
    news?: AiTaskRoutingTarget;
    poem?: AiTaskRoutingTarget;
    edit_text?: AiTaskRoutingTarget;
    proofread?: AiTaskRoutingTarget;
    ask?: AiTaskRoutingTarget;
    search?: AiTaskRoutingTarget;
    text?: AiTaskRoutingTarget;
    image?: { provider: 'auto' | 'gemini' | 'cloudflare'; model?: string };
  };
  lastTextOutcome?: CloudflareAiOutcome | null;
  lastImageOutcome?: CloudflareAiOutcome | null;
  lastCloudflareTest?: CloudflareAiOutcome | null;
  lastGeminiTest?: CloudflareAiOutcome | null;
  updatedAt: string;
}

export interface CloudflareAiEnvConfig {
  configured: boolean;
  mode: 'binding' | 'rest' | 'none';
  accountId: string;
  apiToken: string;
  missingVars: string[];
  warningAr: string | null;
}

export interface CloudflareAiBindingLike {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
}

export interface CloudflareEnvSlice {
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  AI?: CloudflareAiBindingLike;
}

let memoryRoutingPrefs: AiRoutingPrefs | null = null;

export function createDefaultRoutingPrefs(): AiRoutingPrefs {
  return {
    defaultProvider: 'gemini',
    textProvider: 'auto',
    imageProvider: 'cloudflare',
    cloudflareTextModel: CLOUDFLARE_DEFAULT_TEXT_MODEL,
    cloudflareImageModel: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
    autoFallback: true,
    taskModels: {},
    taskRoutes: {
      news: { provider: 'cloudflare' },
    },
    lastTextOutcome: null,
    lastImageOutcome: null,
    lastCloudflareTest: null,
    lastGeminiTest: null,
    updatedAt: new Date().toISOString(),
  };
}

export function getCloudflareAiConfig(env: CloudflareEnvSlice | AiRuntimeEnv): CloudflareAiEnvConfig {
  const aiBinding = (env as CloudflareEnvSlice).AI;
  const hasBinding = Boolean(aiBinding && typeof aiBinding.run === 'function');
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const apiToken = String(env.CLOUDFLARE_API_TOKEN ?? '').trim();
  const missingVars: string[] = [];
  if (!accountId) missingVars.push('CLOUDFLARE_ACCOUNT_ID');
  if (!apiToken) missingVars.push('CLOUDFLARE_API_TOKEN');
  const hasRest = missingVars.length === 0;
  const configured = hasBinding || hasRest;
  return {
    configured,
    mode: hasBinding ? 'binding' : hasRest ? 'rest' : 'none',
    accountId,
    apiToken,
    missingVars: configured ? [] : missingVars,
    warningAr: configured
      ? null
      : `متغيرات Cloudflare Workers AI غير مضبوطة على الخادم (${missingVars.join('، ')} أو ربط AI Binding). أضفها في إعدادات Cloudflare Pages/Workers لتفعيل المحرك.`,
  };
}

export function sanitizeCloudflareError(raw: string, env?: CloudflareEnvSlice | AiRuntimeEnv): string {
  let clean = String(raw ?? 'حدث خطأ غير معروف من Cloudflare Workers AI.').trim();
  const token = String(env?.CLOUDFLARE_API_TOKEN ?? '').trim();
  const accountId = String(env?.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  if (token && token.length >= 6) {
    clean = clean.split(token).join('[REDACTED]');
  }
  if (accountId && accountId.length >= 6) {
    clean = clean.split(accountId).join('[REDACTED_ACCOUNT]');
  }
  clean = clean
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/accounts\/[a-f0-9]{16,40}\//gi, 'accounts/[REDACTED_ACCOUNT]/')
    .replace(/(["']?(?:api[_-]?token|authorization|secret|token|account[_-]?id)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]');
  return clean.replace(/\s+/g, ' ').trim().slice(0, 320);
}

export class CloudflareAiError extends Error {
  public readonly status: number;
  public readonly httpStatus: number;
  public readonly code: AiErrorCode;
  public readonly retryable: boolean;
  public readonly retryAfterMs: number | null;

  constructor(
    message: string,
    status: number,
    code: AiErrorCode,
    retryable = false,
    retryAfterMs: number | null = null
  ) {
    super(message);
    this.name = 'CloudflareAiError';
    this.status = status;
    this.httpStatus = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

export function classifyCloudflareHttpError(
  status: number,
  rawBody: string,
  env?: CloudflareEnvSlice | AiRuntimeEnv,
  model?: string
): CloudflareAiError {
  const safeBody = sanitizeCloudflareError(rawBody, env);
  const lower = safeBody.toLowerCase();

  let detail = '';
  try {
    const parsed = JSON.parse(rawBody) as { errors?: Array<{ message?: string; code?: number }> };
    if (Array.isArray(parsed?.errors) && parsed.errors[0]?.message) {
      detail = sanitizeCloudflareError(parsed.errors[0].message, env).slice(0, 140);
    }
  } catch {
    detail = safeBody.slice(0, 140);
  }

  if (status === 401 || lower.includes('authentication error') || lower.includes('invalid token') || lower.includes('unauthorized')) {
    return new CloudflareAiError(
      'فشلت المصادقة مع Cloudflare Workers AI (HTTP 401). تحقق من صحة CLOUDFLARE_API_TOKEN أو انتهاء صلاحيته.',
      401,
      'invalid_key',
      false
    );
  }
  if (status === 403 || lower.includes('forbidden') || lower.includes('insufficient permissions')) {
    return new CloudflareAiError(
      'رُفض الوصول إلى Cloudflare Workers AI (HTTP 403). تأكد أن الرمز يملك صلاحية Workers AI: Read/Edit على الحساب المحدد.',
      403,
      'invalid_key',
      false
    );
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('quota') || lower.includes('daily free allocation') || lower.includes('neurons')) {
    const isQuota = lower.includes('quota') || lower.includes('allocation') || lower.includes('neurons');
    return new CloudflareAiError(
      isQuota
        ? 'تم تجاوز حصة استخدام Cloudflare Workers AI اليومية مؤقتاً (HTTP 429). سيحاول النظام التبديل تلقائياً إلى Gemini إن كان مفعّلاً.'
        : 'تم تجاوز حد الطلبات المؤقت لدى Cloudflare Workers AI (HTTP 429). يرجى الانتظار قليلاً أو الاعتماد على التبديل التلقائي.',
      429,
      isQuota ? 'quota_exceeded' : 'rate_limited',
      true
    );
  }
  if (status === 404 || lower.includes('no such model') || lower.includes('model not found')) {
    return new CloudflareAiError(
      `النموذج (${model || 'المحدد'}) غير متوفر حالياً على Cloudflare Workers AI (HTTP 404).`,
      404,
      'model_not_found',
      false
    );
  }
  if (status === 400 || status === 422) {
    return new CloudflareAiError(
      `طلب غير صالح لدى Cloudflare Workers AI (HTTP ${status})${detail ? `: ${detail}` : '.'}`,
      status,
      'invalid_request',
      false
    );
  }
  if (status === 504 || status === 408) {
    return new CloudflareAiError(
      'انتهت مهلة الاستجابة من خادم Cloudflare Workers AI.',
      504,
      'timeout',
      true
    );
  }
  if (status >= 500) {
    return new CloudflareAiError(
      `عطل مؤقت في خدمة Cloudflare Workers AI (HTTP ${status}).`,
      status,
      'upstream_error',
      true
    );
  }
  return new CloudflareAiError(
    `تعذّر إتمام الطلب عبر Cloudflare Workers AI (HTTP ${status})${detail ? `: ${detail}` : '.'}`,
    status || 502,
    'upstream_error',
    status >= 500
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidCloudflareModelId(model: string): boolean {
  const m = String(model || '').trim();
  return /^@cf\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(m);
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  const asSec = Number(trimmed);
  if (Number.isFinite(asSec) && asSec > 0) return Math.min(30 * 60_000, Math.round(asSec * 1000));
  const asDate = Date.parse(trimmed);
  if (Number.isFinite(asDate) && asDate > Date.now()) {
    return Math.min(30 * 60_000, asDate - Date.now());
  }
  return null;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1).trim();
  }
  return trimmed;
}

export interface CloudflareTextCallParams {
  env: CloudflareEnvSlice | AiRuntimeEnv;
  model?: string;
  systemInstruction?: string;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  jsonSchema?: Record<string, unknown>;
  expectJson?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
  onUsage?: (usage: { inputTokens?: number | null; outputTokens?: number | null; totalTokens?: number | null; neurons?: number | null }) => void;
}

export async function runCloudflareTextGeneration(
  params: CloudflareTextCallParams
): Promise<{ text: string; model: string; latencyMs: number; attempts: number }> {
  const cfg = getCloudflareAiConfig(params.env);
  if (!cfg.configured) {
    throw new CloudflareAiError(
      cfg.warningAr || 'متغيرات Cloudflare Workers AI غير مضبوطة على الخادم.',
      503,
      'invalid_key',
      false
    );
  }

  const primaryModel =
    params.model && isValidCloudflareModelId(params.model)
      ? params.model.trim()
      : CLOUDFLARE_DEFAULT_TEXT_MODEL;
  const candidateModels =
    params.expectJson && primaryModel !== CLOUDFLARE_FAST_TEXT_MODEL
      ? [primaryModel, CLOUDFLARE_FAST_TEXT_MODEL]
      : [primaryModel];

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  let sys = (params.systemInstruction || '').trim();
  if (params.expectJson) {
    const jsonRule =
      'أعد استجابة JSON صالحة فقط تبدأ بـ { وتنتهي بـ } دون أي مقدمات أو شروحات أو علامات markdown.';
    sys = sys ? `${sys}\n${jsonRule}` : jsonRule;
    if (params.jsonSchema) {
      // Never truncate JSON schema mid-object (previous .slice(0, 2000) corrupted NEWS_PROCESS_SCHEMA!)
      sys += `\nالتزم بدقة بالبنية التالية (JSON Schema): ${JSON.stringify(params.jsonSchema)}`;
    }
  }
  if (sys) {
    messages.push({ role: 'system', content: sys });
  }
  if (Array.isArray(params.history)) {
    for (const msg of params.history.slice(-12)) {
      if (msg && (msg.role === 'user' || msg.role === 'assistant') && msg.content?.trim()) {
        messages.push({ role: msg.role, content: msg.content.trim() });
      }
    }
  }
  messages.push({ role: 'user', content: params.prompt });

  const timeoutMs = Math.max(8_000, Math.min(120_000, params.timeoutMs ?? 45_000));
  const maxRetries = Math.max(0, Math.min(2, params.maxRetries ?? 1));
  const startMs = Date.now();
  let lastErr: CloudflareAiError | null = null;
  let totalAttempts = 0;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx += 1) {
    const model = candidateModels[mIdx];
    const isModelFallback = mIdx > 0;
    const bodyPayload: Record<string, unknown> = {
      messages,
      max_tokens: params.maxTokens ?? (params.expectJson ? 4096 : 2048),
      temperature: typeof params.temperature === 'number' ? params.temperature : params.expectJson ? 0.25 : 0.65,
    };

    // Native Workers AI Binding (when attached on Cloudflare Pages/Worker runtime)
    if (cfg.mode === 'binding' && (params.env as CloudflareEnvSlice).AI) {
      totalAttempts += 1;
      try {
        const aiResult = (await (params.env as CloudflareEnvSlice).AI!.run(model, bodyPayload)) as {
          response?: string | Record<string, unknown>;
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const rawResp = aiResult?.response;
        let text = '';
        if (typeof rawResp === 'string') text = rawResp.trim();
        else if (rawResp && typeof rawResp === 'object') text = JSON.stringify(rawResp);
        else if (typeof aiResult?.choices?.[0]?.message?.content === 'string') {
          text = aiResult.choices[0].message.content.trim();
        }
        if (!text) {
          throw new CloudflareAiError('أعاد Cloudflare Workers AI (Binding) استجابة فارغة.', 502, 'empty_response', true);
        }
        if (params.expectJson) {
          text = stripJsonCodeFences(text);
          JSON.parse(text); // Validate JSON before accepting so model fallback can trigger
        }
        if (params.onUsage && aiResult?.usage) {
          params.onUsage({
            inputTokens: typeof aiResult.usage.prompt_tokens === 'number' ? aiResult.usage.prompt_tokens : null,
            outputTokens: typeof aiResult.usage.completion_tokens === 'number' ? aiResult.usage.completion_tokens : null,
            totalTokens: typeof aiResult.usage.total_tokens === 'number' ? aiResult.usage.total_tokens : null,
          });
        }
        return { text, model, latencyMs: Date.now() - startMs, attempts: totalAttempts };
      } catch (err) {
        const cfErr =
          err instanceof CloudflareAiError
            ? err
            : new CloudflareAiError(
                sanitizeCloudflareError(err instanceof Error ? err.message : String(err), params.env),
                502,
                'upstream_error',
                true
              );
        lastErr = cfErr;
        if (!isModelFallback && mIdx < candidateModels.length - 1 && (cfErr.code === 'model_not_found' || cfErr.code === 'timeout' || cfErr.code === 'empty_response' || cfErr.code === 'upstream_error')) {
          continue;
        }
        // If binding fails on a model and REST creds exist, don't return early — let REST try only when appropriate
        if (cfg.apiToken && cfg.accountId) {
          // fall through to REST API below
        } else {
          throw cfErr;
        }
      }
    }

    if (!cfg.accountId || !cfg.apiToken) {
      if (lastErr) throw lastErr;
      throw new CloudflareAiError('بيانات اعتماد Cloudflare REST API غير مكتملة.', 503, 'invalid_key', false);
    }

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${model}`;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      totalAttempts += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.apiToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(bodyPayload),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
          const baseErr = classifyCloudflareHttpError(res.status, errBody, params.env, model);
          const err = new CloudflareAiError(
            baseErr.message,
            baseErr.status,
            baseErr.code,
            baseErr.retryable,
            retryAfterMs
          );
          lastErr = err;
          if (attempt < maxRetries && err.retryable) {
            const waitMs = retryAfterMs
              ? Math.min(4_000, retryAfterMs)
              : 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
            await sleep(waitMs);
            continue;
          }
          if (!isModelFallback && mIdx < candidateModels.length - 1 && (err.code === 'model_not_found' || err.code === 'timeout')) {
            break;
          }
          throw err;
        }

        const rawText = await res.text();
        let parsed: {
          success?: boolean;
          errors?: Array<{ message?: string }>;
          result?: {
            response?: string | Record<string, unknown>;
            choices?: Array<{ message?: { content?: string } }>;
            usage?: {
              prompt_tokens?: number;
              completion_tokens?: number;
              total_tokens?: number;
            };
          };
        };
        try {
          parsed = JSON.parse(rawText);
        } catch {
          throw new CloudflareAiError(
            'أعاد Cloudflare Workers AI استجابة غير صالحة (ليست JSON).',
            502,
            'upstream_error',
            true
          );
        }

        if (parsed.success === false) {
          const msg = parsed.errors?.[0]?.message || 'رفض Cloudflare Workers AI تنفيذ الطلب.';
          throw classifyCloudflareHttpError(502, JSON.stringify({ errors: [{ message: msg }] }), params.env, model);
        }

        const rawResp = parsed.result?.response;
        let text = '';
        if (typeof rawResp === 'string') {
          text = rawResp.trim();
        } else if (rawResp && typeof rawResp === 'object') {
          text = JSON.stringify(rawResp);
        } else if (typeof parsed.result?.choices?.[0]?.message?.content === 'string') {
          text = parsed.result.choices[0].message.content.trim();
        }

        if (!text) {
          throw new CloudflareAiError(
            'أعاد Cloudflare Workers AI استجابة نصية فارغة.',
            502,
            'empty_response',
            true
          );
        }

        if (params.expectJson) {
          text = stripJsonCodeFences(text);
          try {
            JSON.parse(text);
          } catch {
            throw new CloudflareAiError(
              'أعاد نموذج Cloudflare نصاً غير قابل للتحليل كـ JSON.',
              502,
              'upstream_error',
              true
            );
          }
        }

        if (params.onUsage && parsed.result?.usage) {
          const u = parsed.result.usage;
          params.onUsage({
            inputTokens: typeof u.prompt_tokens === 'number' ? u.prompt_tokens : null,
            outputTokens: typeof u.completion_tokens === 'number' ? u.completion_tokens : null,
            totalTokens: typeof u.total_tokens === 'number' ? u.total_tokens : null,
          });
        }

        return {
          text,
          model,
          latencyMs: Date.now() - startMs,
          attempts: totalAttempts,
        };
      } catch (err) {
        if (err instanceof CloudflareAiError) {
          lastErr = err;
          if (attempt < maxRetries && err.retryable && err.code !== 'quota_exceeded') {
            await sleep(600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
            continue;
          }
          if (!isModelFallback && mIdx < candidateModels.length - 1 && (err.code === 'model_not_found' || err.code === 'timeout' || err.code === 'empty_response' || err.code === 'upstream_error')) {
            break;
          }
          throw err;
        }
        const isTimeout = (err as { name?: string })?.name === 'AbortError' || /timeout|aborted/i.test(String(err));
        const cfErr = new CloudflareAiError(
          isTimeout
            ? `انتهت مهلة انتظار استجابة Cloudflare Workers AI (${Math.round(timeoutMs / 1000)} ثانية).`
            : 'تعذّر الاتصال بخادم Cloudflare Workers AI بسبب مشكلة في الشبكة.',
          isTimeout ? 504 : 503,
          isTimeout ? 'timeout' : 'network_error',
          true
        );
        lastErr = cfErr;
        if (attempt < maxRetries) {
          await sleep(600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
          continue;
        }
        if (!isModelFallback && mIdx < candidateModels.length - 1 && isTimeout) {
          break;
        }
        throw cfErr;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  throw lastErr || new CloudflareAiError('فشل الاتصال بـ Cloudflare Workers AI.', 502, 'upstream_error', false);
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export interface CloudflareImageCallParams {
  env: CloudflareEnvSlice | AiRuntimeEnv;
  prompt: string;
  model?: string;
  steps?: number;
  seed?: number;
  timeoutMs?: number;
}

export async function runCloudflareImageGeneration(
  params: CloudflareImageCallParams
): Promise<{
  dataUrl: string;
  mimeType: string;
  base64: string;
  model: '@cf/black-forest-labs/flux-1-schnell';
  latencyMs: number;
}> {
  const cfg = getCloudflareAiConfig(params.env);
  if (!cfg.configured) {
    throw new CloudflareAiError(
      cfg.warningAr || 'متغيرات Cloudflare Workers AI غير مضبوطة على الخادم.',
      503,
      'invalid_key',
      false
    );
  }

  const prompt = String(params.prompt || '').trim().slice(0, 2000);
  if (!prompt) {
    throw new CloudflareAiError('وصف الصورة فارغ.', 400, 'invalid_request', false);
  }

  const model = CLOUDFLARE_DEFAULT_IMAGE_MODEL;
  const steps = Math.max(1, Math.min(8, Math.round(Number(params.steps) || 4)));
  const payload: Record<string, unknown> = { prompt, steps };
  if (typeof params.seed === 'number' && Number.isFinite(params.seed)) {
    payload.seed = Math.round(params.seed);
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${model}`;
  const timeoutMs = Math.max(10_000, Math.min(90_000, params.timeoutMs ?? 55_000));
  const startMs = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, image/png, image/jpeg',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw classifyCloudflareHttpError(res.status, errBody, params.env, model);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // Handle raw binary image responses if returned directly
    if (contentType.startsWith('image/')) {
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength < 128) {
        throw new CloudflareAiError('أعاد Cloudflare Workers AI بيانات صورة فارغة أو تالفة.', 502, 'empty_response', true);
      }
      const mimeType = contentType.split(';')[0].trim() || 'image/jpeg';
      const base64 = uint8ToBase64(buf);
      return {
        dataUrl: `data:${mimeType};base64,${base64}`,
        mimeType,
        base64,
        model,
        latencyMs: Date.now() - startMs,
      };
    }

    // Standard Cloudflare Workers AI REST envelope: { success, result: { image: "<base64>" } }
    const rawText = await res.text();
    let parsed: {
      success?: boolean;
      errors?: Array<{ message?: string }>;
      result?: { image?: string };
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new CloudflareAiError('استجابة غير صالحة من نموذج توليد الصور في Cloudflare.', 502, 'upstream_error', true);
    }

    if (parsed.success === false) {
      throw classifyCloudflareHttpError(
        502,
        JSON.stringify({ errors: parsed.errors || [] }),
        params.env,
        model
      );
    }

    const rawImage = typeof parsed.result?.image === 'string' ? parsed.result.image.trim() : '';
    if (!rawImage || rawImage.length < 64) {
      throw new CloudflareAiError('لم يُعِد نموذج FLUX.1 Schnell صورة صالحة.', 502, 'empty_response', true);
    }

    let mimeType = 'image/jpeg';
    let base64 = rawImage;
    if (rawImage.startsWith('data:image/')) {
      const m = rawImage.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
      if (m) {
        mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
        base64 = m[2];
      }
    } else if (rawImage.startsWith('iVBOR')) {
      mimeType = 'image/png';
    } else if (rawImage.startsWith('/9j/')) {
      mimeType = 'image/jpeg';
    } else if (rawImage.startsWith('UklGR')) {
      mimeType = 'image/webp';
    }

    return {
      dataUrl: `data:${mimeType};base64,${base64}`,
      mimeType,
      base64,
      model,
      latencyMs: Date.now() - startMs,
    };
  } catch (err) {
    if (err instanceof CloudflareAiError) throw err;
    const isTimeout = (err as { name?: string })?.name === 'AbortError' || /timeout|aborted/i.test(String(err));
    throw new CloudflareAiError(
      isTimeout
        ? `انتهت مهلة توليد الصورة عبر Cloudflare Workers AI (${Math.round(timeoutMs / 1000)} ثانية).`
        : 'تعذّر الاتصال بخادم توليد الصور في Cloudflare Workers AI.',
      isTimeout ? 504 : 503,
      isTimeout ? 'timeout' : 'network_error',
      true
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function testCloudflareAiConnection(
  env: CloudflareEnvSlice | AiRuntimeEnv,
  opts?: { model?: string; timeoutMs?: number }
): Promise<{
  ok: boolean;
  configured: boolean;
  missingVars: string[];
  model: string;
  latencyMs: number;
  sample?: string;
  httpStatus?: number | null;
  errorCode?: AiErrorCode | null;
  error?: string;
}> {
  const cfg = getCloudflareAiConfig(env);
  const model =
    opts?.model && isValidCloudflareModelId(opts.model)
      ? opts.model.trim()
      : CLOUDFLARE_FAST_TEXT_MODEL;

  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      missingVars: cfg.missingVars,
      model,
      latencyMs: 0,
      errorCode: 'invalid_key',
      error: cfg.warningAr || 'متغيرات Cloudflare Workers AI غير مضبوطة على الخادم.',
    };
  }

  try {
    const res = await runCloudflareTextGeneration({
      env,
      model,
      systemInstruction: 'أجب بكلمة عربية واحدة فقط.',
      prompt: 'اكتب كلمة: جاهز',
      maxTokens: 16,
      temperature: 0,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      maxRetries: 0,
    });
    return {
      ok: true,
      configured: true,
      missingVars: [],
      model: res.model,
      latencyMs: res.latencyMs,
      sample: res.text.slice(0, 80),
      httpStatus: 200,
      errorCode: null,
    };
  } catch (err) {
    if (err instanceof CloudflareAiError) {
      return {
        ok: false,
        configured: true,
        missingVars: [],
        model,
        latencyMs: 0,
        httpStatus: err.httpStatus,
        errorCode: err.code,
        error: err.message,
      };
    }
    return {
      ok: false,
      configured: true,
      missingVars: [],
      model,
      latencyMs: 0,
      errorCode: 'upstream_error',
      error: sanitizeCloudflareError(err instanceof Error ? err.message : String(err), env),
    };
  }
}

/* ============================================================================
 * ROUTING PREFERENCES STORAGE (non-secret JSON inside existing public.site_settings)
 * ZERO Supabase schema changes!
 * ============================================================================ */
function getSbConfig(env: AiRuntimeEnv): { url: string; anonKey: string; serviceRoleKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || (!anonKey && !serviceRoleKey)) return null;
  if (url.includes('YOUR_PROJECT_ID') || anonKey.includes('YOUR_SUPABASE_ANON_KEY')) return null;
  return { url, anonKey, serviceRoleKey };
}

function normalizeTaskRoutes(raw: unknown): NonNullable<AiRoutingPrefs['taskRoutes']> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: NonNullable<AiRoutingPrefs['taskRoutes']> = {};
  const textKeys: Array<'article' | 'news' | 'poem' | 'edit_text' | 'proofread' | 'ask' | 'search' | 'text'> = [
    'article',
    'news',
    'poem',
    'edit_text',
    'proofread',
    'ask',
    'search',
    'text',
  ];
  for (const key of textKeys) {
    const entry = src[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const provider = obj.provider;
    if (provider === 'auto' || provider === 'gemini' || provider === 'cloudflare') {
      const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim().slice(0, 160) : undefined;
      out[key] = model ? { provider, model } : { provider };
    }
  }
  const imgEntry = src.image;
  if (imgEntry && typeof imgEntry === 'object' && !Array.isArray(imgEntry)) {
    const obj = imgEntry as Record<string, unknown>;
    const provider = obj.provider;
    if (provider === 'auto' || provider === 'gemini' || provider === 'cloudflare') {
      const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim().slice(0, 160) : undefined;
      out.image = model ? { provider, model } : { provider };
    }
  }
  return out;
}

function normalizeRoutingPrefs(raw: unknown): AiRoutingPrefs {
  const def = createDefaultRoutingPrefs();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const obj = raw as Partial<AiRoutingPrefs>;
  return {
    defaultProvider: obj.defaultProvider === 'cloudflare' ? 'cloudflare' : 'gemini',
    textProvider:
      obj.textProvider === 'cloudflare' || obj.textProvider === 'gemini' || obj.textProvider === 'auto'
        ? obj.textProvider
        : 'auto',
    imageProvider: obj.imageProvider === 'gemini' ? 'gemini' : 'cloudflare',
    cloudflareTextModel:
      typeof obj.cloudflareTextModel === 'string' && isValidCloudflareModelId(obj.cloudflareTextModel)
        ? obj.cloudflareTextModel.trim()
        : CLOUDFLARE_DEFAULT_TEXT_MODEL,
    cloudflareImageModel: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
    autoFallback: typeof obj.autoFallback === 'boolean' ? obj.autoFallback : true,
    taskModels: obj.taskModels && typeof obj.taskModels === 'object' && !Array.isArray(obj.taskModels) ? obj.taskModels : {},
    taskRoutes: normalizeTaskRoutes(obj.taskRoutes),
    lastTextOutcome: obj.lastTextOutcome && typeof obj.lastTextOutcome === 'object' ? obj.lastTextOutcome : null,
    lastImageOutcome: obj.lastImageOutcome && typeof obj.lastImageOutcome === 'object' ? obj.lastImageOutcome : null,
    lastCloudflareTest: obj.lastCloudflareTest && typeof obj.lastCloudflareTest === 'object' ? obj.lastCloudflareTest : null,
    lastGeminiTest: obj.lastGeminiTest && typeof obj.lastGeminiTest === 'object' ? obj.lastGeminiTest : null,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : def.updatedAt,
  };
}

export async function readAiRoutingPrefs(env: AiRuntimeEnv): Promise<AiRoutingPrefs> {
  const sb = getSbConfig(env);
  if (sb) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
      try {
        const res = await fetch(
          `${sb.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(SITE_SETTINGS_ROUTING_KEY)}&select=value&limit=1`,
          {
            method: 'GET',
            headers: {
              apikey: sb.serviceRoleKey || sb.anonKey,
              Authorization: `Bearer ${sb.serviceRoleKey || sb.anonKey}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          }
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<{ value?: unknown }>;
          if (Array.isArray(rows) && rows[0]?.value) {
            return normalizeRoutingPrefs(rows[0].value);
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // fall through to KV or memory
    }
  }

  if (env.AI_CONFIG_KV) {
    try {
      const raw = await env.AI_CONFIG_KV.get(KV_ROUTING_KEY);
      if (raw) return normalizeRoutingPrefs(JSON.parse(raw));
    } catch {
      // fall through
    }
  }

  return memoryRoutingPrefs ? normalizeRoutingPrefs(memoryRoutingPrefs) : createDefaultRoutingPrefs();
}

export async function writeAiRoutingPrefs(
  env: AiRuntimeEnv,
  patch: Partial<AiRoutingPrefs>,
  authCtx?: { accessToken: string; userId: string }
): Promise<AiRoutingPrefs> {
  const current = await readAiRoutingPrefs(env);
  const next: AiRoutingPrefs = normalizeRoutingPrefs({
    ...current,
    ...patch,
    taskModels: {
      ...(current.taskModels || {}),
      ...(patch.taskModels || {}),
    },
    taskRoutes: {
      ...(current.taskRoutes || {}),
      ...(patch.taskRoutes || {}),
    },
    updatedAt: new Date().toISOString(),
  });

  memoryRoutingPrefs = next;

  const sb = getSbConfig(env);
  if (sb) {
    const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
    if (bearer) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
        try {
          await fetch(`${sb.url}/rest/v1/site_settings?on_conflict=key`, {
            method: 'POST',
            headers: {
              apikey: sb.serviceRoleKey || sb.anonKey,
              Authorization: `Bearer ${bearer}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify({
              key: SITE_SETTINGS_ROUTING_KEY,
              value: next,
              ...(authCtx?.userId ? { updated_by: authCtx.userId } : {}),
            }),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // non-fatal; KV/memory still updated
      }
    }
  }

  if (env.AI_CONFIG_KV) {
    try {
      await env.AI_CONFIG_KV.put(KV_ROUTING_KEY, JSON.stringify(next));
    } catch {
      // non-fatal
    }
  }

  return next;
}

export async function recordProviderOutcome(
  env: AiRuntimeEnv,
  kind: 'text' | 'image' | 'cf_test' | 'gemini_test',
  outcome: CloudflareAiOutcome,
  authCtx?: { accessToken: string; userId: string }
): Promise<void> {
  try {
    const safeOutcome: CloudflareAiOutcome = {
      ...outcome,
      error: outcome.error ? sanitizeCloudflareError(outcome.error, env) : null,
    };
    const patch: Partial<AiRoutingPrefs> =
      kind === 'text'
        ? { lastTextOutcome: safeOutcome }
        : kind === 'image'
        ? { lastImageOutcome: safeOutcome }
        : kind === 'cf_test'
        ? { lastCloudflareTest: safeOutcome }
        : { lastGeminiTest: safeOutcome };
    await writeAiRoutingPrefs(env, patch, authCtx);
  } catch {
    // Non-blocking telemetry update
  }
}

export function resetCloudflareRoutingMemoryForTests(): void {
  memoryRoutingPrefs = null;
}
