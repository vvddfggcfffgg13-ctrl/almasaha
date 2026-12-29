/**
 * newsAIService — COMPLETELY INDEPENDENT Google Gemini AI Engine for ALMASAHA NEWS.
 *
 * STRICT ISOLATION RULES:
 *   - Never imports or calls the Smart Editor engine, prompts, handlers, or vault.
 *   - Uses ONLY the Newsroom's dedicated encrypted Gemini key vault.
 *   - Never logs or returns raw API keys.
 *   - Uses the modern @google/genai Interactions API (injected via NewsGeminiCaller in Node.js)
 *     or the official Gemini REST endpoint on Cloudflare Workers runtime.
 */

import {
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

export interface ProcessedNewsDraft {
  title: string;
  summary: string;
  body: string;
  category: NewsCategoryId;
  countryCode: string | null;
  region: NewsGeoScope | 'unknown';
  governorateId: string | null;
  keywords: string[];
  isSensitive: boolean;
  requiresReview: boolean;
  reviewReason: string | null;
  factualCheckOk: boolean;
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
  if (/PERMISSION_DENIED|403/i.test(clean)) {
    return 'رُفض الوصول من Google Gemini (403). تأكد من صلاحية المفتاح.';
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(clean)) {
    return 'تم تجاوز حصة استخدام Google Gemini المؤقتة (429).';
  }
  if (/NOT_FOUND|404/i.test(clean)) {
    return 'النموذج المحدد غير متوفر حالياً. جرّب اختيار نموذج آخر مثل gemini-helium.';
  }
  return clean.slice(0, 260);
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
      throw new Error(sanitizeAiError(`HTTP ${res.status}: ${errText}`, apiKey));
    }

    const data = (await res.json()) as {
      output_text?: string;
      status?: string;
      steps?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    };

    if (data.status === 'failed' || data.status === 'incomplete') {
      throw new Error(`فشلت استجابة Gemini (الحالة: ${data.status}).`);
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
      throw new Error('أعاد Google Gemini استجابة فارغة.');
    }
    return fallbackText;
  } catch (err) {
    throw new Error(sanitizeAiError(err instanceof Error ? err.message : String(err), apiKey));
  } finally {
    clearTimeout(timer);
  }
};

export async function testNewsGeminiConnection(
  args: { apiKey: string; model: string },
  caller?: NewsGeminiCaller
): Promise<{ ok: boolean; latencyMs: number; model: string; error: string | null }> {
  const run = caller ?? defaultNewsGeminiRestCaller;
  const start = Date.now();
  try {
    const out = await run({
      apiKey: args.apiKey,
      model: args.model,
      systemInstruction: 'أجب بكلمة واحدة فقط: متصل',
      input: 'اختبار اتصال غرفة أخبار مجلة المساحة.',
      timeoutMs: 15_000,
    });
    if (!out || !out.trim()) {
      throw new Error('استجابة فارغة من Google Gemini.');
    }
    return {
      ok: true,
      latencyMs: Date.now() - start,
      model: args.model,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      model: args.model,
      error: sanitizeAiError(err instanceof Error ? err.message : String(err), args.apiKey),
    };
  }
}

const VALID_CATEGORY_IDS = NEWS_CATEGORIES.map((c) => c.id);
const VALID_COUNTRY_CODES = NEWS_COUNTRIES.map((c) => c.code);
const VALID_GOV_IDS = IRAQ_GOVERNORATES.map((g) => g.id);

const NEWS_PROCESS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'عنوان صحفي عربي رصين ومختصر ومطابق للوقائع.' },
    summary: { type: 'string', description: 'ملخص دقيق للخبر من جملة إلى جملتين.' },
    body: { type: 'string', description: 'نص خبري عربي أعيدت صياغته مهنياً بفقرات واضحة دون اختلاق أو نسخ حرفي.' },
    category: { type: 'string', enum: VALID_CATEGORY_IDS },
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
    sourceName: string;
    originalTitle: string;
    originalText: string;
    sourceCountryCode: string;
    sourceRegion: NewsGeoScope;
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
5. قائمة المحافظات العراقية المسموحة فقط: ${VALID_GOV_IDS.join(', ')}. إذا لم تكن محافظة محددة فاجعل governorateId="NONE".
6. قائمة رموز الدول العربية والعالمية المسموحة: ${VALID_COUNTRY_CODES.join(', ')}.`;

  const input = `المصدر: ${args.sourceName}
نطاق المصدر الافتراضي: ${args.sourceRegion} (${args.sourceCountryCode})
العنوان الأصلي: ${args.originalTitle}
النص الأصلي:
${(args.originalText || args.originalTitle).slice(0, 3500)}

أعد النتيجة بصيغة JSON مطابقة للمخطط المطلوب فقط.`;

  const raw = await run({
    apiKey: args.apiKey,
    model: args.model,
    systemInstruction,
    input,
    jsonSchema: NEWS_PROCESS_SCHEMA,
    timeoutMs: 28_000,
  });

  let parsed: Partial<ProcessedNewsDraft>;
  try {
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    parsed = JSON.parse(cleaned) as Partial<ProcessedNewsDraft>;
  } catch {
    throw new Error('أعاد Google Gemini نصاً غير قابل للقراءة بصيغة JSON.');
  }

  const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 220) : '';
  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim().slice(0, 500) : '';
  const body = typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim().slice(0, 6000) : '';

  if (!title || !summary || !body) {
    throw new Error('نتيجة Google Gemini غير مكتملة (ينقصها العنوان أو الملخص أو المحتوى).');
  }

  const category: NewsCategoryId = VALID_CATEGORY_IDS.includes(parsed.category as NewsCategoryId)
    ? (parsed.category as NewsCategoryId)
    : 'society';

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
  };
}
