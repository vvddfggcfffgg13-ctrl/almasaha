/**
 * newsAIService — Independent Google Gemini AI Engine for ALMASAHA NEWS.
 *
 * RELIABILITY UPGRADE:
 *   - Exponential Backoff + Jitter retry for HTTP 429, 500, 502, 503, 504, and timeouts.
 *   - Automatic model fallback chain across verified active models:
 *       [selectedModel] -> ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']
 *   - Structured NewsGeminiError preserving httpStatus & retryable flag for the queue.
 *   - Strict API key redaction in all error messages.
 *   - Auto-classifies category AND subcategory from the comprehensive taxonomy without fabrication.
 */

import {
  DEFAULT_NEWS_FALLBACK_MODELS,
  detectSubcategoryFromText,
  IRAQ_GOVERNORATES,
  NEWS_CATEGORIES,
  NEWS_COUNTRIES,
  type NewsCategoryId,
  type NewsGeoScope,
} from '../../../src/lib/newsTypes.ts';

export interface NewsGeminiCallArgs {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
}

export type NewsGeminiCaller = (args: NewsGeminiCallArgs) => Promise<string>;

export class NewsGeminiError extends Error {
  readonly httpStatus: number | null;
  readonly retryable: boolean;
  readonly model: string;

  constructor(message: string, opts: { httpStatus?: number | null; retryable?: boolean; model?: string } = {}) {
    super(message);
    this.name = 'NewsGeminiError';
    this.httpStatus = typeof opts.httpStatus === 'number' ? opts.httpStatus : null;
    this.retryable = Boolean(opts.retryable);
    this.model = opts.model || 'unknown';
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
  isSensitive: boolean;
  requiresReview: boolean;
  reviewReason: string | null;
  factualCheckOk: boolean;
  usedModel: string;
  fallbackUsed: boolean;
  attempts: number;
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

function sanitizeAiError(msg: string, apiKey?: string): string {
  let clean = (msg || 'حدث خطأ غير معروف من مزود Gemini.').trim();
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join('[REDACTED]');
  }
  clean = clean.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
  if (/API_KEY_INVALID|invalid api key|key not valid/i.test(clean)) {
    return 'مفتاح Google Gemini غير صالح. يرجى التحقق منه في Google AI Studio.';
  }
  if (/PERMISSION_DENIED|\b403\b/i.test(clean)) {
    return 'رُفض الوصول من Google Gemini (HTTP 403). تأكد من صلاحية المفتاح.';
  }
  if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(clean)) {
    return 'تم تجاوز حصة استخدام Google Gemini المؤقتة (HTTP 429). سيُعاد المحاولة تلقائياً.';
  }
  if (/\b503\b|service_unavailable|high demand|overloaded/i.test(clean)) {
    return 'نموذج Google Gemini يشهد ضغطاً مؤقتاً (HTTP 503). حُفظ الخبر في قائمة الانتظار لإعادة المعالجة تلقائياً.';
  }
  if (/\b504\b|DEADLINE_EXCEEDED|AbortError|timeout|timed out/i.test(clean)) {
    return 'انتهت مهلة الاتصال بنموذج Google Gemini (HTTP 504). حُفظ الخبر في قائمة الانتظار.';
  }
  if (/\b500\b|\b502\b/i.test(clean)) {
    return 'خطأ مؤقت في خادم Google Gemini (HTTP 5xx). حُفظ الخبر في قائمة الانتظار.';
  }
  if (/NOT_FOUND|\b404\b/i.test(clean)) {
    return 'النموذج المحدد غير متوفر حالياً (HTTP 404). جارٍ التحويل لنموذج احتياطي.';
  }
  return clean.slice(0, 280);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Default REST runner for Cloudflare Workers where Node SDK isn't injected.
 * Uses Gemini Interactions API (`v1beta/interactions`).
 */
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
 * Resilient Gemini invocation with:
 *   1. Exponential Backoff + jitter for transient HTTP 429/500/502/503/504 & timeouts
 *   2. Automatic fallback across verified active models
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
  const baseBackoffMs = Math.max(50, Math.min(4000, opts.baseBackoffMs ?? 800));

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

        // Auth/key errors: fail immediately without retrying other models
        if (status === 401 || status === 403 || /مفتاح Google Gemini غير صالح/.test(cleanMsg)) {
          throw lastError;
        }

        // Model unsupported/404: jump straight to next fallback model
        if (modelUnavailable) {
          break;
        }

        // Retry same model with exponential backoff + jitter if transient
        if (retryable && r < maxRetries) {
          const expDelay = Math.min(4000, baseBackoffMs * Math.pow(2, r));
          const jitter = Math.floor(Math.random() * Math.min(300, baseBackoffMs));
          await sleep(expDelay + jitter);
          continue;
        }

        // Exhausted retries for this model -> move to next fallback model if retryable
        if (!retryable) {
          throw lastError;
        }
        break;
      }
    }
  }

  throw lastError ?? new NewsGeminiError('تعذّر الاتصال بـ Google Gemini بعد عدة محاولات.', { retryable: true });
}

export async function testNewsGeminiConnection(
  args: { apiKey: string; model: string; fallbackModels?: string[] },
  caller?: NewsGeminiCaller
): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string;
  requestedModel: string;
  fallbackUsed: boolean;
  attempts: number;
  httpStatus: number | null;
  error: string | null;
}> {
  const run = caller ?? defaultNewsGeminiRestCaller;
  const start = Date.now();
  try {
    const res = await callGeminiWithRetryAndFallback({
      caller: run,
      apiKey: args.apiKey,
      primaryModel: args.model,
      fallbackModels: args.fallbackModels,
      systemInstruction: 'أجب بكلمة واحدة فقط: متصل',
      input: 'اختبار اتصال غرفة أخبار مجلة المساحة.',
      timeoutMs: 15_000,
      maxRetriesPerModel: 1,
      baseBackoffMs: 600,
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
      attempts: 1,
      httpStatus,
      error: sanitizeAiError(err instanceof Error ? err.message : String(err), args.apiKey),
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
    body: { type: 'string', description: 'نص خبري عربي أعيدت صياغته مهنياً بفقرات واضحة دون اختلاق أو نسخ حرفي.' },
    category: { type: 'string', enum: VALID_CATEGORY_IDS },
    subcategory: { type: 'string', description: 'معرف التصنيف الفرعي المناسب من القائمة أو NONE.' },
    countryCode: { type: 'string', description: 'رمز الدولة ISO مثل IQ أو JO أو SA أو US أو UN، أو UNKNOWN عند عدم التأكد.' },
    region: { type: 'string', enum: ['iraq', 'arab', 'global', 'unknown'] },
    governorateId: { type: 'string', description: 'معرف المحافظة العراقية عند وجود خبر عراقي محدد مثل baghdad أو diyala، أو NONE.' },
    keywords: { type: 'array', items: { type: 'string' }, description: 'من 3 إلى 6 كلمات مفتاحية عربية.' },
    isSensitive: { type: 'boolean', description: 'صحيح للأخبار السياسية أو الأمنية أو النزاعات أو الادعاءات الحساسة.' },
    requiresReview: { type: 'boolean', description: 'صحيح إذا كان الخبر غير مؤكد أو حساساً أو يحتاج تحققاً بشرياً.' },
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
    'isSensitive',
    'requiresReview',
    'reviewReason',
    'factualCheckOk',
  ],
};

export async function processNewsItemWithGemini(
  args: {
    apiKey: string;
    model: string;
    fallbackModels?: string[];
    sourceName: string;
    originalTitle: string;
    originalText: string;
    sourceCountryCode: string;
    sourceRegion: NewsGeoScope;
    maxRetriesPerModel?: number;
    baseBackoffMs?: number;
  },
  caller?: NewsGeminiCaller
): Promise<ProcessedNewsDraft> {
  const run = caller ?? defaultNewsGeminiRestCaller;

  const systemInstruction = `أنت محرر أخبار محترف في غرفة أخبار مجلة «المساحة | ALMASAHA NEWS».
مهمتك تحليل الخبر الأصلي وإعادة صياغته بأسلوب صحفي عربي رصين ومحايد.
قواعد صارمة لا تقبل الاستثناء:
1. ممنوع اختلاق أي معلومة أو رقم أو تصريح أو اسم غير موجود في النص الأصلي.
2. ممنوع نسخ الخبر الأصلي حرفياً؛ أعد الصياغة بلغة عربية صحفية سليمة ومنظمة بفقرات واضحة.
3. لا تنسب الخبر لدولة أو محافظة عراقية عشوائياً؛ إن لم يكن الموقع واضحاً اجعل countryCode="UNKNOWN" وregion="unknown" وrequiresReview=true.
4. لا تنشر ادعاءات غير مؤكدة كحقائق؛ ضع requiresReview=true عند وجود شك أو طابع سياسي/أمني حساس.
5. حافظ على دقة التصنيف (لا تصنّف الأخبار الثقافية أو الفنية أو العلمية أو الرياضية كسياسة).
6. التصنيفات الفرعية المسموحة لكل قسم: ${SUBCATEGORY_GUIDE}
7. قائمة المحافظات العراقية المسموحة فقط: ${VALID_GOV_IDS.join(', ')}. إذا لم تكن محافظة محددة فاجعل governorateId="NONE".
8. قائمة رموز الدول العربية والعالمية المسموحة: ${VALID_COUNTRY_CODES.join(', ')}.`;

  const input = `المصدر: ${args.sourceName}
نطاق المصدر الافتراضي: ${args.sourceRegion} (${args.sourceCountryCode})
العنوان الأصلي: ${args.originalTitle}
النص الأصلي:
${(args.originalText || args.originalTitle).slice(0, 3500)}

أعد النتيجة بصيغة JSON مطابقة للمخطط المطلوب فقط.`;

  const result = await callGeminiWithRetryAndFallback({
    caller: run,
    apiKey: args.apiKey,
    primaryModel: args.model,
    fallbackModels: args.fallbackModels,
    systemInstruction,
    input,
    jsonSchema: NEWS_PROCESS_SCHEMA,
    timeoutMs: 28_000,
    maxRetriesPerModel: args.maxRetriesPerModel ?? 2,
    baseBackoffMs: args.baseBackoffMs ?? 800,
  });

  let parsed: Partial<ProcessedNewsDraft>;
  try {
    const cleaned = result.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    parsed = JSON.parse(cleaned) as Partial<ProcessedNewsDraft>;
  } catch {
    throw new NewsGeminiError('أعاد Google Gemini نصاً غير قابل للقراءة بصيغة JSON.', {
      httpStatus: 502,
      retryable: true,
      model: result.usedModel,
    });
  }

  const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 220) : '';
  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim().slice(0, 500) : '';
  const body = typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim().slice(0, 6000) : '';

  if (!title || !summary || !body) {
    throw new NewsGeminiError('نتيجة Google Gemini غير مكتملة (ينقصها العنوان أو الملخص أو المحتوى).', {
      httpStatus: 502,
      retryable: true,
      model: result.usedModel,
    });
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
    isSensitive: Boolean(parsed.isSensitive || category === 'politics' || category === 'security'),
    requiresReview: Boolean(parsed.requiresReview || !parsed.factualCheckOk || region === 'unknown'),
    reviewReason:
      typeof parsed.reviewReason === 'string' && parsed.reviewReason.trim()
        ? parsed.reviewReason.trim().slice(0, 260)
        : null,
    factualCheckOk: parsed.factualCheckOk !== false,
    usedModel: result.usedModel,
    fallbackUsed: result.fallbackUsed,
    attempts: result.attempts,
  };
}
