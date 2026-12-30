/**
 * newsAIService — Independent Google Gemini AI Engine for ALMASAHA NEWS.
 *
 * RELIABILITY & MULTI-KEY FAILOVER UPGRADE:
 *   - Multi-key automatic failover chain: Primary -> Backup 2 -> Backup 3 -> Env Fallback.
 *   - Distinguishes permanent auth errors (401/403 -> mark invalid & switch immediately)
 *     from temporary quota/overload/timeout errors (429/500/502/503/504 -> cooldown + switch).
 *   - Exponential Backoff + Jitter retry across verified active models:
 *       ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']
 *   - Strict API key redaction in all error messages and logs.
 *   - Extracts breaking indicator, per-fact source attribution, and English image query.
 */

import {
  DEFAULT_NEWS_FALLBACK_MODELS,
  detectBreakingNews,
  detectSubcategoryFromText,
  IRAQ_GOVERNORATES,
  NEWS_CATEGORIES,
  NEWS_COUNTRIES,
  type NewsAiKeySource,
  type NewsCategoryId,
  type NewsFactAttribution,
  type NewsGeoScope,
  type NewsOpenRouterPriority,
  type NewsOpenRouterTaskId,
} from '../../../src/lib/newsTypes.ts';
import {
  CLOUDFLARE_DEFAULT_TEXT_MODEL,
  CloudflareAiError,
  getCloudflareAiConfig,
  runCloudflareTextGeneration,
} from '../ai/cloudflare.ts';
import {
  callOpenRouterWithFallback,
  NewsOpenRouterError,
  type NewsOpenRouterCaller,
  type NewsOpenRouterUsage,
} from './openrouterService.ts';

export interface NewsGeminiCallArgs {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
}

export type NewsGeminiCaller = (args: NewsGeminiCallArgs) => Promise<string>;

export interface NewsFailoverKey {
  id: string;
  label: string;
  apiKey: string;
  maskedKey?: string;
  keySource?: NewsAiKeySource;
}

export type NewsKeyOutcomeCallback = (
  keyId: string,
  outcome: { ok: boolean; httpStatus: number | null; error?: string | null }
) => Promise<void> | void;

export class NewsGeminiError extends Error {
  readonly httpStatus: number | null;
  readonly retryable: boolean;
  readonly model: string;
  readonly keyId: string | null;

  constructor(
    message: string,
    opts: { httpStatus?: number | null; retryable?: boolean; model?: string; keyId?: string | null } = {}
  ) {
    super(message);
    this.name = 'NewsGeminiError';
    this.httpStatus = typeof opts.httpStatus === 'number' ? opts.httpStatus : null;
    this.retryable = Boolean(opts.retryable);
    this.model = opts.model || 'unknown';
    this.keyId = opts.keyId ?? null;
  }
}

export interface ProcessedNewsDraft {
  title: string;
  summary: string;
  body: string;
  category: NewsCategoryId;
  subcategory: string | null;
  countryCode: string | null;
  region: NewsGeoScope | 'unknown';
  governorateId: string | null;
  keywords: string[];
  isBreaking: boolean;
  factAttributions: NewsFactAttribution[];
  imageSearchQuery: string | null;
  isSensitive: boolean;
  requiresReview: boolean;
  reviewReason: string | null;
  factualCheckOk: boolean;
  usedModel: string;
  usedProvider?: 'gemini' | 'openrouter' | 'cloudflare';
  usedKeyId: string;
  usedKeyLabel: string;
  usedKeyMasked: string;
  usedKeySource: NewsAiKeySource;
  fallbackUsed: boolean;
  keyFailoverUsed: boolean;
  attempts: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
}

export function extractHttpStatusFromError(err: unknown): number | null {
  if (!err) return null;
  if (err instanceof NewsGeminiError && err.httpStatus !== null) return err.httpStatus;
  const obj = err as {
    status?: number;
    statusCode?: number;
    code?: number;
    response?: { status?: number };
    message?: string;
  };
  for (const cand of [obj.status, obj.statusCode, obj.response?.status, obj.code]) {
    if (typeof cand === 'number' && cand >= 400 && cand < 600) return cand;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\bHTTP\s+(\d{3})\b/i) || msg.match(/\bstatus[:\s]+(\d{3})\b/i);
  if (match) {
    const code = Number(match[1]);
    if (code >= 400 && code < 600) return code;
  }
  if (/service_unavailable|high demand|overloaded|unavailable/i.test(msg)) return 503;
  if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) return 429;
  if (/NOT_FOUND|model.*not found/i.test(msg)) return 404;
  if (/API_KEY_INVALID|UNAUTHENTICATED|invalid api key/i.test(msg)) return 401;
  if (/PERMISSION_DENIED/i.test(msg)) return 403;
  if (/DEADLINE_EXCEEDED|timeout|timed out|AbortError/i.test(msg)) return 504;
  if (/INTERNAL|BAD_GATEWAY/i.test(msg)) return 502;
  return null;
}

export function isRetryableGeminiStatus(status: number | null, message: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return /service_unavailable|high demand|overloaded|timeout|timed out|AbortError|ECONNRESET|ETIMEDOUT|fetch failed|temporarily/i.test(
    message
  );
}

export function isModelUnavailableStatus(status: number | null, message: string): boolean {
  if (status === 404) return true;
  return /NOT_FOUND|model.*not supported|unknown model|deprecated/i.test(message);
}

export function sanitizeAiError(msg: string, apiKeys?: string | string[]): string {
  let clean = (msg || 'حدث خطأ غير معروف من مزود Gemini.').trim();
  const list = Array.isArray(apiKeys) ? apiKeys : apiKeys ? [apiKeys] : [];
  for (const k of list) {
    if (k && k.length >= 6) {
      clean = clean.split(k).join('[REDACTED]');
    }
  }
  clean = clean.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
  if (/API_KEY_INVALID|invalid api key|key not valid/i.test(clean)) {
    return 'مفتاح Google Gemini غير صالح (HTTP 401). يرجى التحقق منه أو استبداله.';
  }
  if (/PERMISSION_DENIED|\b403\b/i.test(clean)) {
    return 'رُفض الوصول من Google Gemini (HTTP 403). تأكد من صلاحية المفتاح.';
  }
  if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(clean)) {
    return 'تم تجاوز حصة استخدام المفتاح مؤقتاً (HTTP 429).';
  }
  if (/\b503\b|service_unavailable|high demand|overloaded/i.test(clean)) {
    return 'نموذج Google Gemini يشهد ضغطاً مؤقتاً (HTTP 503).';
  }
  if (/\b504\b|DEADLINE_EXCEEDED|AbortError|timeout|timed out/i.test(clean)) {
    return 'انتهت مهلة الاتصال بنموذج Google Gemini (HTTP 504).';
  }
  if (/\b500\b|\b502\b/i.test(clean)) {
    return 'خطأ مؤقت في خادم Google Gemini (HTTP 5xx).';
  }
  if (/NOT_FOUND|\b404\b/i.test(clean)) {
    return 'النموذج المحدد غير متوفر حالياً (HTTP 404).';
  }
  return clean.slice(0, 280);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const defaultNewsGeminiRestCaller: NewsGeminiCaller = async ({
  apiKey,
  model,
  systemInstruction,
  input,
  jsonSchema,
  timeoutMs = 25_000,
}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const body: Record<string, unknown> = {
      model,
      input,
      store: false,
      ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      ...(jsonSchema
        ? {
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: jsonSchema,
            },
          }
        : {}),
    };

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const rawMsg = `HTTP ${res.status}: ${errText}`;
      throw new NewsGeminiError(sanitizeAiError(rawMsg, apiKey), {
        httpStatus: res.status,
        retryable: isRetryableGeminiStatus(res.status, rawMsg),
        model,
      });
    }

    const data = (await res.json()) as {
      output_text?: string;
      status?: string;
      steps?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    };

    if (data.status === 'failed' || data.status === 'incomplete') {
      throw new NewsGeminiError(`فشلت استجابة Gemini (الحالة: ${data.status}).`, {
        httpStatus: 502,
        retryable: true,
        model,
      });
    }

    if (typeof data.output_text === 'string' && data.output_text.trim()) {
      return data.output_text.trim();
    }

    const fallbackText = (data.steps ?? [])
      .flatMap((s) => s.content ?? [])
      .filter((c) => c?.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();

    if (!fallbackText) {
      throw new NewsGeminiError('أعاد Google Gemini استجابة فارغة.', {
        httpStatus: 502,
        retryable: true,
        model,
      });
    }
    return fallbackText;
  } catch (err) {
    if (err instanceof NewsGeminiError) throw err;
    const rawMsg = err instanceof Error ? err.message : String(err);
    const httpStatus = extractHttpStatusFromError(err);
    throw new NewsGeminiError(sanitizeAiError(rawMsg, apiKey), {
      httpStatus,
      retryable: isRetryableGeminiStatus(httpStatus, rawMsg),
      model,
    });
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Single-key resilient invocation with Exponential Backoff + model fallback chain.
 */
export async function callGeminiWithRetryAndFallback(opts: {
  caller: NewsGeminiCaller;
  apiKey: string;
  primaryModel: string;
  fallbackModels?: string[];
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
  maxRetriesPerModel?: number;
  baseBackoffMs?: number;
}): Promise<{ text: string; usedModel: string; fallbackUsed: boolean; attempts: number }> {
  const uniqueChain = Array.from(
    new Set([opts.primaryModel, ...(opts.fallbackModels ?? DEFAULT_NEWS_FALLBACK_MODELS)].filter(Boolean))
  );
  const maxRetries = Math.max(0, Math.min(3, opts.maxRetriesPerModel ?? 2));
  const baseBackoffMs = Math.max(50, Math.min(4000, opts.baseBackoffMs ?? 700));

  let attempts = 0;
  let lastError: NewsGeminiError | null = null;

  for (let mIdx = 0; mIdx < uniqueChain.length; mIdx += 1) {
    const model = uniqueChain[mIdx];
    for (let r = 0; r <= maxRetries; r += 1) {
      attempts += 1;
      try {
        const text = await opts.caller({
          apiKey: opts.apiKey,
          model,
          systemInstruction: opts.systemInstruction,
          input: opts.input,
          jsonSchema: opts.jsonSchema,
          timeoutMs: opts.timeoutMs ?? 25_000,
        });
        return {
          text,
          usedModel: model,
          fallbackUsed: mIdx > 0,
          attempts,
        };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        const status = extractHttpStatusFromError(err);
        const retryable = isRetryableGeminiStatus(status, rawMsg);
        const modelUnavailable = isModelUnavailableStatus(status, rawMsg);
        const cleanMsg = sanitizeAiError(rawMsg, opts.apiKey);

        lastError = new NewsGeminiError(cleanMsg, {
          httpStatus: status,
          retryable,
          model,
        });

        // Auth/key errors (401/403): fail immediately so failover switches to next key
        if (status === 401 || status === 403 || /غير صالح \(HTTP 401\)/.test(cleanMsg)) {
          throw lastError;
        }

        // Quota exceeded (429): fail immediately for this key when multiple keys may be queued
        if (status === 429 && r >= Math.min(1, maxRetries)) {
          throw lastError;
        }

        // Model unsupported/404: jump straight to next fallback model
        if (modelUnavailable) {
          break;
        }

        if (retryable && r < maxRetries) {
          const expDelay = Math.min(3500, baseBackoffMs * Math.pow(2, r));
          const jitter = Math.floor(Math.random() * Math.min(250, baseBackoffMs));
          await sleep(expDelay + jitter);
          continue;
        }

        if (!retryable) {
          throw lastError;
        }
        break;
      }
    }
  }

  throw lastError ?? new NewsGeminiError('تعذّر الاتصال بـ Google Gemini بعد عدة محاولات.', { retryable: true });
}

/**
 * Multi-key failover wrapper:
 *   Tries Primary Key -> Backup Key 2 -> Backup Key 3 ...
 *   Records outcome per key so invalid keys (401/403) are permanently skipped
 *   and quota/overload keys enter automatic cooldown while traffic flows seamlessly.
 */
export async function callGeminiWithKeyFailover(opts: {
  caller: NewsGeminiCaller;
  keys: NewsFailoverKey[];
  autoFailover?: boolean;
  primaryModel: string;
  fallbackModels?: string[];
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
  maxRetriesPerModel?: number;
  baseBackoffMs?: number;
  onKeyOutcome?: NewsKeyOutcomeCallback;
}): Promise<{
  text: string;
  usedModel: string;
  usedKey: NewsFailoverKey;
  fallbackUsed: boolean;
  keyFailoverUsed: boolean;
  attempts: number;
}> {
  if (!opts.keys || opts.keys.length === 0) {
    throw new NewsGeminiError('لا يوجد أي مفتاح Gemini مفعّل أو متاح حالياً.', {
      httpStatus: 401,
      retryable: false,
    });
  }

  const maxKeysToTry = opts.autoFailover === false ? 1 : opts.keys.length;
  const allSecrets = opts.keys.map((k) => k.apiKey);
  let totalAttempts = 0;
  let lastError: NewsGeminiError | null = null;

  for (let kIdx = 0; kIdx < maxKeysToTry; kIdx += 1) {
    const keyEntry = opts.keys[kIdx];
    try {
      const res = await callGeminiWithRetryAndFallback({
        caller: opts.caller,
        apiKey: keyEntry.apiKey,
        primaryModel: opts.primaryModel,
        fallbackModels: opts.fallbackModels,
        systemInstruction: opts.systemInstruction,
        input: opts.input,
        jsonSchema: opts.jsonSchema,
        timeoutMs: opts.timeoutMs,
        maxRetriesPerModel: maxKeysToTry > 1 && kIdx < maxKeysToTry - 1
          ? Math.min(1, opts.maxRetriesPerModel ?? 1)
          : opts.maxRetriesPerModel ?? 1,
        baseBackoffMs: opts.baseBackoffMs ?? 600,
      });
      totalAttempts += res.attempts;
      await opts.onKeyOutcome?.(keyEntry.id, { ok: true, httpStatus: 200, error: null });
      return {
        text: res.text,
        usedModel: res.usedModel,
        usedKey: keyEntry,
        fallbackUsed: res.fallbackUsed,
        keyFailoverUsed: kIdx > 0,
        attempts: totalAttempts,
      };
    } catch (err) {
      const httpStatus = extractHttpStatusFromError(err);
      const cleanMsg = sanitizeAiError(err instanceof Error ? err.message : String(err), allSecrets);
      const retryable = isRetryableGeminiStatus(httpStatus, cleanMsg);
      totalAttempts += 1;
      lastError = new NewsGeminiError(cleanMsg, {
        httpStatus,
        retryable,
        keyId: keyEntry.id,
      });
      await opts.onKeyOutcome?.(keyEntry.id, {
        ok: false,
        httpStatus,
        error: cleanMsg,
      });
      // Continue seamlessly to next backup key for auth/quota/overload/timeout/server errors!
      continue;
    }
  }

  throw lastError ?? new NewsGeminiError('تعذّر الاتصال عبر جميع مفاتيح Gemini المتاحة.', { retryable: true });
}

export async function testNewsGeminiConnection(
  args: {
    apiKey?: string;
    keys?: NewsFailoverKey[];
    autoFailover?: boolean;
    model: string;
    fallbackModels?: string[];
    onKeyOutcome?: NewsKeyOutcomeCallback;
  },
  caller?: NewsGeminiCaller
): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string;
  requestedModel: string;
  fallbackUsed: boolean;
  keyFailoverUsed: boolean;
  usedKeyId: string | null;
  usedKeyLabel: string | null;
  usedKeyMasked: string | null;
  keySource: NewsAiKeySource;
  attempts: number;
  httpStatus: number | null;
  error: string | null;
}> {
  const run = caller ?? defaultNewsGeminiRestCaller;
  const start = Date.now();
  const keyChain: NewsFailoverKey[] =
    args.keys && args.keys.length > 0
      ? args.keys
      : args.apiKey
      ? [{ id: 'single', label: 'المفتاح المحدد', apiKey: args.apiKey }]
      : [];

  if (keyChain.length === 0) {
    return {
      ok: false,
      latencyMs: 0,
      model: args.model,
      requestedModel: args.model,
      fallbackUsed: false,
      keyFailoverUsed: false,
      usedKeyId: null,
      usedKeyLabel: null,
      usedKeyMasked: null,
      keySource: 'none',
      attempts: 0,
      httpStatus: 401,
      error: 'لا يوجد مفتاح Gemini متاح للاختبار.',
    };
  }

  try {
    const res = await callGeminiWithKeyFailover({
      caller: run,
      keys: keyChain,
      autoFailover: args.autoFailover ?? true,
      primaryModel: args.model,
      fallbackModels: args.fallbackModels,
      systemInstruction: 'أجب بكلمة واحدة فقط: متصل',
      input: 'اختبار اتصال غرفة أخبار مجلة المساحة.',
      timeoutMs: 15_000,
      maxRetriesPerModel: 1,
      baseBackoffMs: 500,
      onKeyOutcome: args.onKeyOutcome,
    });
    if (!res.text || !res.text.trim()) {
      throw new NewsGeminiError('استجابة فارغة من Google Gemini.', { retryable: true, model: res.usedModel });
    }
    return {
      ok: true,
      latencyMs: Date.now() - start,
      model: res.usedModel,
      requestedModel: args.model,
      fallbackUsed: res.fallbackUsed,
      keyFailoverUsed: res.keyFailoverUsed,
      usedKeyId: res.usedKey.id,
      usedKeyLabel: res.usedKey.label,
      usedKeyMasked: res.usedKey.maskedKey ?? null,
      keySource: res.usedKey.keySource ?? 'vault',
      attempts: res.attempts,
      httpStatus: 200,
      error: null,
    };
  } catch (err) {
    const httpStatus = extractHttpStatusFromError(err);
    return {
      ok: false,
      latencyMs: Date.now() - start,
      model: args.model,
      requestedModel: args.model,
      fallbackUsed: false,
      keyFailoverUsed: false,
      usedKeyId: null,
      usedKeyLabel: null,
      usedKeyMasked: null,
      keySource: keyChain[0].keySource ?? 'vault',
      attempts: keyChain.length,
      httpStatus,
      error: sanitizeAiError(
        err instanceof Error ? err.message : String(err),
        keyChain.map((k) => k.apiKey)
      ),
    };
  }
}

const VALID_CATEGORY_IDS = NEWS_CATEGORIES.map((c) => c.id);
const VALID_COUNTRY_CODES = NEWS_COUNTRIES.map((c) => c.code);
const VALID_GOV_IDS = IRAQ_GOVERNORATES.map((g) => g.id);

const SUBCATEGORY_GUIDE = NEWS_CATEGORIES.map(
  (c) => `${c.id}: [${c.subcategories.map((s) => s.id).join(', ')}]`
).join(' | ');

const NEWS_PROCESS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'عنوان صحفي عربي رصين ومختصر ومطابق للوقائع.' },
    summary: { type: 'string', description: 'ملخص دقيق للخبر من جملة إلى جملتين.' },
    body: {
      type: 'string',
      description:
        'النص الكامل للخبر باللغة العربية مع الحفاظ التام على جميع الفقرات والعناوين الفرعية (استخدم ## قبل كل عنوان فرعي) والأرقام والتصريحات والتفاصيل وترتيبها الأصلي، دون اختصار أو تلخيص أو حذف أو اختلاق.',
    },
    category: { type: 'string', enum: VALID_CATEGORY_IDS },
    subcategory: { type: 'string', description: 'معرف التصنيف الفرعي المناسب من القائمة أو NONE.' },
    countryCode: { type: 'string', description: 'رمز الدولة ISO مثل IQ أو JO أو SA أو US أو UN، أو UNKNOWN عند عدم التأكد.' },
    region: { type: 'string', enum: ['iraq', 'arab', 'global', 'unknown'] },
    governorateId: { type: 'string', description: 'معرف المحافظة العراقية عند وجود خبر عراقي محدد مثل baghdad أو diyala، أو NONE.' },
    keywords: { type: 'array', items: { type: 'string' }, description: 'من 3 إلى 6 كلمات مفتاحية عربية.' },
    isBreaking: { type: 'boolean', description: 'صحيح فقط إذا كان الخبر عاجلاً فعلياً أو حدثاً طارئاً آنياً.' },
    imageSearchQuery: { type: 'string', description: 'عبارة بحث فوتوغرافية إنجليزية قصيرة من كلمتين إلى 5 كلمات تمثل موضوع الخبر بدقة.' },
    factAttributions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string', description: 'الواقعة أو الرقم أو التصريح المنسوب للمصدر.' },
          sourceName: { type: 'string', description: 'اسم المصدر كما ورد.' },
        },
        required: ['claim', 'sourceName'],
      },
      description: 'قائمة مختصرة بنسبة أهم الوقائع للمصدر (1 إلى 3 عناصر).',
    },
    isSensitive: { type: 'boolean', description: 'صحيح للأخبار السياسية أو الأمنية أو النزاعات أو الادعاءات الحساسة.' },
    requiresReview: { type: 'boolean', description: 'صحيح إذا كان الخبر غير مؤكد أو متضارباً أو حساساً أو يحتاج تحققاً بشرياً.' },
    reviewReason: { type: 'string', description: 'سبب طلب المراجعة إن وجد، وإلا نص فارغ.' },
    factualCheckOk: { type: 'boolean', description: 'صحيح إذا كانت الصياغة مستندة كلياً إلى المصدر دون اختلاق أرقام أو تصريحات.' },
  },
  required: [
    'title',
    'summary',
    'body',
    'category',
    'subcategory',
    'countryCode',
    'region',
    'governorateId',
    'keywords',
    'isBreaking',
    'imageSearchQuery',
    'factAttributions',
    'isSensitive',
    'requiresReview',
    'reviewReason',
    'factualCheckOk',
  ],
};

export async function processNewsItemWithGemini(
  args: {
    apiKey?: string;
    keys?: NewsFailoverKey[];
    autoFailover?: boolean;
    model: string;
    fallbackModels?: string[];
    sourceName: string;
    sourceUrl?: string;
    originalTitle: string;
    originalText: string;
    sourceCountryCode: string;
    sourceRegion: NewsGeoScope;
    additionalSources?: Array<{ name: string; url: string }>;
    maxRetriesPerModel?: number;
    baseBackoffMs?: number;
    onKeyOutcome?: NewsKeyOutcomeCallback;
    /** Optional server-only Cloudflare Workers AI credentials for primary or fallback processing. */
    cloudflareEnv?: {
      CLOUDFLARE_ACCOUNT_ID?: string;
      CLOUDFLARE_API_TOKEN?: string;
    };
    cloudflareTextModel?: string;
    preferCloudflare?: boolean;
    autoFallbackProvider?: boolean;
    /** Optional server-only OpenRouter AI configuration (free-first, isolated from Gemini). */
    openrouterConfig?: {
      enabled: boolean;
      apiKey: string;
      maskedKey?: string;
      keySource?: NewsAiKeySource;
      priority: NewsOpenRouterPriority;
      primaryModel: string;
      fallbackModel?: string;
      allowPaidModels?: boolean;
      dailyTokenLimit?: number;
      totalTokens?: number;
      taskModels?: Partial<Record<NewsOpenRouterTaskId, string>>;
      caller?: NewsOpenRouterCaller;
      onUsage?: (outcome: {
        ok: boolean;
        model?: string;
        error?: string | null;
        inputTokens?: number;
        outputTokens?: number;
        totalTokens?: number;
        costUsd?: number;
      }) => Promise<void> | void;
    };
  },
  caller?: NewsGeminiCaller
): Promise<ProcessedNewsDraft> {
  const run = caller ?? defaultNewsGeminiRestCaller;
  const keyChain: NewsFailoverKey[] =
    args.keys && args.keys.length > 0
      ? args.keys
      : args.apiKey
      ? [{ id: 'single', label: 'المفتاح المحدد', apiKey: args.apiKey }]
      : [];

  const extraSourcesText =
    args.additionalSources && args.additionalSources.length > 0
      ? `\nمصادر إضافية للحدث نفسه: ${args.additionalSources.map((s) => s.name).join('، ')}`
      : '';

  const systemInstruction = `أنت محرر أخبار محترف في غرفة أخبار مجلة «المساحة | ALMASAHA NEWS».
مهمتك تحرير الخبر الأصلي كاملاً بأسلوب صحفي عربي رصين ومحايد ودقيق مع الحفاظ على كامل معلوماته.
قواعد صارمة لا تقبل الاستثناء:
1. ممنوع اختلاق أي معلومة أو رقم أو تصريح أو اسم غير موجود في النص الأصلي.
2. ممنوع اختصار الخبر أو تلخيصه أو حذف أي فقرة أو تفصيل أو اقتباس أو رقم؛ انشر النص كاملاً مع جميع فقراته بفاصل سطرين (\\n\\n)، وحافظ على العناوين الفرعية بصيغة (## العنوان الفرعي) وبنفس ترتيبها الأصلي.
3. التزم بالموضوع الأصلي فقط دون حشو أو مواضيع جانبية غير مطلوبة.
4. لا تنسب الخبر لدولة أو محافظة عراقية عشوائياً؛ إن لم يكن الموقع واضحاً اجعل countryCode="UNKNOWN" وregion="unknown" وrequiresReview=true.
5. لا تنشر ادعاءات غير مؤكدة أو متضاربة كحقائق؛ ضع requiresReview=true عند وجود شك أو طابع سياسي/أمني حساس.
6. انسب أهم الوقائع والأرقام والتصريحات إلى المصدر داخل factAttributions.
7. اكتب imageSearchQuery بالإنجليزية (2 إلى 5 كلمات) لوصف صورة فوتوغرافية واقعية مطابقة لموضوع الخبر.
8. حافظ على دقة التصنيف (لا تصنّف الأخبار الثقافية أو الفنية أو العلمية أو الرياضية كسياسة).
9. التصنيفات الفرعية المسموحة لكل قسم: ${SUBCATEGORY_GUIDE}
10. قائمة المحافظات العراقية المسموحة فقط: ${VALID_GOV_IDS.join(', ')}. إذا لم تكن محافظة محددة فاجعل governorateId="NONE".
11. قائمة رموز الدول العربية والعالمية المسموحة: ${VALID_COUNTRY_CODES.join(', ')}.`;

  const input = `المصدر الأساسي: ${args.sourceName}${extraSourcesText}
نطاق المصدر الافتراضي: ${args.sourceRegion} (${args.sourceCountryCode})
العنوان الأصلي: ${args.originalTitle}
النص الأصلي الكامل (يجب الحفاظ على جميع فقراته وعناوينه الفرعية وتفاصيله دون اختصار):
${(args.originalText || args.originalTitle).slice(0, 28_000)}

أعد النتيجة بصيغة JSON مطابقة للمخطط المطلوب فقط.`;

  const cfCfg = args.cloudflareEnv ? getCloudflareAiConfig(args.cloudflareEnv) : null;
  const cfConfigured = Boolean(cfCfg?.configured);
  const hasGeminiKeys = keyChain.length > 0;
  const orCfg = args.openrouterConfig;
  const orTokenLimitReached = Boolean(
    orCfg &&
      typeof orCfg.dailyTokenLimit === 'number' &&
      orCfg.dailyTokenLimit > 0 &&
      (orCfg.totalTokens ?? 0) >= orCfg.dailyTokenLimit
  );
  const orUsable = Boolean(
    orCfg &&
      orCfg.enabled &&
      orCfg.priority !== 'gemini_only' &&
      orCfg.apiKey &&
      orCfg.apiKey.trim().length >= 16 &&
      !orTokenLimitReached
  );
  const allowCrossFallback = args.autoFallbackProvider !== false;

  type ProviderAttemptResult = {
    text: string;
    usedModel: string;
    usedProvider: 'gemini' | 'openrouter' | 'cloudflare';
    usedKey: NewsFailoverKey;
    fallbackUsed: boolean;
    keyFailoverUsed: boolean;
    attempts: number;
    usage?: NewsOpenRouterUsage;
  };

  let result: ProviderAttemptResult;

  const runCloudflareNewsAttempt = async (isFallback: boolean): Promise<ProviderAttemptResult> => {
    const cfRes = await runCloudflareTextGeneration({
      env: args.cloudflareEnv!,
      model: args.cloudflareTextModel || CLOUDFLARE_DEFAULT_TEXT_MODEL,
      systemInstruction,
      prompt: input,
      jsonSchema: NEWS_PROCESS_SCHEMA,
      expectJson: true,
      maxTokens: 4096,
      temperature: 0.25,
      timeoutMs: 42_000,
      maxRetries: 1,
    });
    return {
      text: cfRes.text,
      usedModel: cfRes.model,
      usedProvider: 'cloudflare',
      usedKey: {
        id: 'env_cloudflare',
        label: 'Cloudflare Workers AI',
        apiKey: '',
        maskedKey: 'CF-ENV',
        keySource: 'env' as NewsAiKeySource,
      },
      fallbackUsed: isFallback,
      keyFailoverUsed: isFallback,
      attempts: cfRes.attempts,
    };
  };

  const runGeminiNewsAttempt = async (isFallback = false): Promise<ProviderAttemptResult> => {
    const gRes = await callGeminiWithKeyFailover({
      caller: run,
      keys: keyChain,
      autoFailover: args.autoFailover ?? true,
      primaryModel: args.model,
      fallbackModels: args.fallbackModels,
      systemInstruction,
      input,
      jsonSchema: NEWS_PROCESS_SCHEMA,
      timeoutMs: 28_000,
      maxRetriesPerModel: args.maxRetriesPerModel ?? 1,
      baseBackoffMs: args.baseBackoffMs ?? 600,
      onKeyOutcome: args.onKeyOutcome,
    });
    return {
      ...gRes,
      usedProvider: 'gemini',
      fallbackUsed: isFallback || gRes.fallbackUsed,
      keyFailoverUsed: isFallback || gRes.keyFailoverUsed,
    };
  };

  const runOpenRouterNewsAttempt = async (isFallback: boolean): Promise<ProviderAttemptResult> => {
    if (!orCfg) {
      throw new NewsOpenRouterError('OpenRouter غير مُعدّ.', { httpStatus: 401, retryable: false });
    }
    try {
      const oRes = await callOpenRouterWithFallback({
        caller: orCfg.caller,
        apiKey: orCfg.apiKey,
        task: 'editing',
        primaryModel: orCfg.primaryModel,
        fallbackModel: orCfg.fallbackModel,
        taskModels: orCfg.taskModels,
        allowPaidModels: orCfg.allowPaidModels,
        systemInstruction,
        input,
        jsonSchema: NEWS_PROCESS_SCHEMA,
        expectJson: true,
        temperature: 0.2,
        maxTokens: 4096,
        timeoutMs: 32_000,
      });
      await orCfg.onUsage?.({
        ok: true,
        model: oRes.usedModel,
        inputTokens: oRes.usage.inputTokens,
        outputTokens: oRes.usage.outputTokens,
        totalTokens: oRes.usage.totalTokens,
        costUsd: oRes.usage.costUsd,
      });
      return {
        text: oRes.text,
        usedModel: oRes.usedModel,
        usedProvider: 'openrouter',
        usedKey: {
          id: orCfg.keySource === 'env_openrouter' ? 'env_openrouter' : 'openrouter_vault',
          label: `OpenRouter (${oRes.usedModel})`,
          apiKey: '',
          maskedKey: orCfg.maskedKey || 'OR-KEY',
          keySource: orCfg.keySource ?? 'openrouter_vault',
        },
        fallbackUsed: isFallback || oRes.fallbackUsed,
        keyFailoverUsed: isFallback,
        attempts: oRes.attempts,
        usage: oRes.usage,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر الاتصال بـ OpenRouter.';
      await orCfg.onUsage?.({ ok: false, model: orCfg.primaryModel, error: msg });
      throw err;
    }
  };

  // Build ordered provider chain respecting priority without ever breaking Gemini-only mode
  const providerOrder: Array<'gemini' | 'openrouter' | 'cloudflare'> = [];
  if (args.preferCloudflare && cfConfigured) {
    providerOrder.push('cloudflare');
    if (allowCrossFallback && hasGeminiKeys) providerOrder.push('gemini');
    if (allowCrossFallback && orUsable) providerOrder.push('openrouter');
  } else if (orCfg?.priority === 'openrouter_first' && orUsable) {
    providerOrder.push('openrouter');
    if (allowCrossFallback && hasGeminiKeys) providerOrder.push('gemini');
    if (allowCrossFallback && cfConfigured) providerOrder.push('cloudflare');
  } else {
    if (hasGeminiKeys) providerOrder.push('gemini');
    if ((allowCrossFallback || !hasGeminiKeys) && orUsable) providerOrder.push('openrouter');
    if ((allowCrossFallback || (!hasGeminiKeys && !orUsable)) && cfConfigured) {
      providerOrder.push('cloudflare');
    }
  }

  if (providerOrder.length === 0) {
    throw new NewsGeminiError('لا يوجد أي مزوّد ذكاء اصطناعي متاح حالياً.', {
      httpStatus: 401,
      retryable: false,
    });
  }

  let succeeded: ProviderAttemptResult | null = null;
  let lastErr: unknown = null;
  for (let pIdx = 0; pIdx < providerOrder.length; pIdx += 1) {
    const provider = providerOrder[pIdx];
    const isFallback = pIdx > 0;
    try {
      if (provider === 'gemini') succeeded = await runGeminiNewsAttempt(isFallback);
      else if (provider === 'openrouter') succeeded = await runOpenRouterNewsAttempt(isFallback);
      else succeeded = await runCloudflareNewsAttempt(isFallback);
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!succeeded) {
    if (lastErr instanceof CloudflareAiError) {
      throw new NewsGeminiError(lastErr.message, {
        httpStatus: lastErr.httpStatus,
        retryable: lastErr.retryable,
        model: args.cloudflareTextModel || CLOUDFLARE_DEFAULT_TEXT_MODEL,
      });
    }
    if (lastErr instanceof NewsOpenRouterError) {
      throw new NewsGeminiError(lastErr.message, {
        httpStatus: lastErr.httpStatus,
        retryable: lastErr.retryable,
        model: lastErr.model,
      });
    }
    throw lastErr;
  }
  result = succeeded;

  let parsed: Partial<ProcessedNewsDraft>;
  try {
    const cleaned = result.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    parsed = JSON.parse(cleaned) as Partial<ProcessedNewsDraft>;
  } catch {
    throw new NewsGeminiError('أعاد مزوّد الذكاء الاصطناعي نصاً غير قابل للقراءة بصيغة JSON.', {
      httpStatus: 502,
      retryable: true,
      model: result.usedModel,
    });
  }

  const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 220) : '';
  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim().slice(0, 500) : '';
  const body = typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim().slice(0, 40_000) : '';

  if (title.length < 5 || summary.length < 10 || body.length < 25) {
    throw new NewsGeminiError(
      'نتيجة الذكاء الاصطناعي غير مكتملة أو مقطوعة (العنوان أو الملخص أو المحتوى قصير جداً أو فارغ).',
      {
        httpStatus: 502,
        retryable: true,
        model: result.usedModel,
      }
    );
  }

  const category: NewsCategoryId = VALID_CATEGORY_IDS.includes(parsed.category as NewsCategoryId)
    ? (parsed.category as NewsCategoryId)
    : 'society';

  const catDef = NEWS_CATEGORIES.find((c) => c.id === category);
  const rawSub = String(parsed.subcategory || '').trim().toLowerCase();
  const validSub =
    rawSub && rawSub !== 'none' && catDef?.subcategories.some((s) => s.id === rawSub)
      ? rawSub
      : detectSubcategoryFromText(category, `${title} ${summary} ${body}`);

  const rawCountry = String(parsed.countryCode || '').toUpperCase().trim();
  const countryCode =
    rawCountry && rawCountry !== 'UNKNOWN' && VALID_COUNTRY_CODES.includes(rawCountry)
      ? rawCountry
      : null;

  const region: NewsGeoScope | 'unknown' =
    parsed.region === 'iraq' || parsed.region === 'arab' || parsed.region === 'global'
      ? parsed.region
      : countryCode === 'IQ'
      ? 'iraq'
      : 'unknown';

  const rawGov = String(parsed.governorateId || '').toLowerCase().trim();
  const governorateId =
    countryCode === 'IQ' && rawGov && rawGov !== 'none' && VALID_GOV_IDS.includes(rawGov)
      ? rawGov
      : null;

  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords
        .map((k) => String(k || '').trim())
        .filter((k) => k.length > 1 && k.length <= 40)
        .slice(0, 6)
    : [];

  const factAttributions: NewsFactAttribution[] = Array.isArray(parsed.factAttributions)
    ? parsed.factAttributions
        .filter((f): f is { claim: string; sourceName: string } => Boolean(f && f.claim && f.sourceName))
        .slice(0, 5)
        .map((f) => ({
          claim: String(f.claim).trim().slice(0, 260),
          sourceName: String(f.sourceName).trim().slice(0, 100),
          sourceUrl: args.sourceUrl,
        }))
    : [];

  const imageSearchQuery =
    typeof parsed.imageSearchQuery === 'string' && parsed.imageSearchQuery.trim().length >= 3
      ? parsed.imageSearchQuery.trim().slice(0, 90)
      : null;

  const isBreaking = Boolean(parsed.isBreaking || detectBreakingNews(args.originalTitle, title));

  return {
    title,
    summary,
    body,
    category,
    subcategory: validSub,
    countryCode,
    region,
    governorateId,
    keywords,
    isBreaking,
    factAttributions,
    imageSearchQuery,
    isSensitive: Boolean(parsed.isSensitive || category === 'security'),
    requiresReview: Boolean(parsed.requiresReview || !parsed.factualCheckOk),
    reviewReason:
      typeof parsed.reviewReason === 'string' && parsed.reviewReason.trim()
        ? parsed.reviewReason.trim().slice(0, 260)
        : null,
    factualCheckOk: parsed.factualCheckOk !== false,
    usedModel: result.usedModel,
    usedProvider: result.usedProvider,
    usedKeyId: result.usedKey.id,
    usedKeyLabel: result.usedKey.label,
    usedKeyMasked: result.usedKey.maskedKey ?? '****',
    usedKeySource: result.usedKey.keySource ?? 'vault',
    fallbackUsed: result.fallbackUsed,
    keyFailoverUsed: result.keyFailoverUsed,
    attempts: result.attempts,
    inputTokens: result.usage?.inputTokens,
    outputTokens: result.usage?.outputTokens,
    totalTokens: result.usage?.totalTokens,
    costUsd: result.usage?.costUsd,
  };
}
