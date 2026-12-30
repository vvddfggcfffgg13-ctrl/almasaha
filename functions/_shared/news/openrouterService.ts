/**
 * openrouterService — Optional OpenRouter AI provider for ALMASAHA NEWSROOM.
 *
 * Strictly isolated from Gemini & Smart Editor:
 *   - Uses OpenRouter REST API (/api/v1/chat/completions & /api/v1/models).
 *   - Free-first policy: `allowPaidModels` defaults to false; non-free models are blocked
 *     unless explicitly enabled by the founder.
 *   - Automatic primary -> fallback model chain (defaults to `openrouter/free`).
 *   - Retries once without `response_format: json_object` if a free model returns HTTP 400.
 *   - Strict API key redaction (`sk-or-...` and any passed secrets).
 *   - Tracks input/output/total tokens and estimated USD cost per call.
 */

import type {
  NewsOpenRouterModelInfo,
  NewsOpenRouterTaskId,
} from '../../../src/lib/newsTypes.ts';

export const OPENROUTER_DEFAULT_MODEL = 'openrouter/free';
export const OPENROUTER_CHAT_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_MODELS_ENDPOINT = 'https://openrouter.ai/api/v1/models';

export interface NewsOpenRouterUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface NewsOpenRouterCallArgs {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  expectJson?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface NewsOpenRouterCallResult {
  text: string;
  usage: NewsOpenRouterUsage;
}

export type NewsOpenRouterCaller = (
  args: NewsOpenRouterCallArgs
) => Promise<NewsOpenRouterCallResult>;

export class NewsOpenRouterError extends Error {
  readonly httpStatus: number | null;
  readonly retryable: boolean;
  readonly model: string;

  constructor(
    message: string,
    opts: { httpStatus?: number | null; retryable?: boolean; model?: string } = {}
  ) {
    super(message);
    this.name = 'NewsOpenRouterError';
    this.httpStatus = typeof opts.httpStatus === 'number' ? opts.httpStatus : null;
    this.retryable = Boolean(opts.retryable);
    this.model = opts.model || OPENROUTER_DEFAULT_MODEL;
  }
}

export function sanitizeOpenRouterError(msg: string, apiKeys?: string | string[]): string {
  let clean = (msg || 'حدث خطأ غير معروف من مزود OpenRouter.').trim();
  const list = Array.isArray(apiKeys) ? apiKeys : apiKeys ? [apiKeys] : [];
  for (const k of list) {
    if (k && k.length >= 6) {
      clean = clean.split(k).join('[REDACTED]');
    }
  }
  clean = clean
    .replace(/sk-or-v1-[0-9A-Za-z_-]{12,}/g, '[REDACTED]')
    .replace(/sk-or-[0-9A-Za-z_-]{12,}/g, '[REDACTED]')
    .replace(/Bearer\s+[0-9A-Za-z._-]{16,}/gi, 'Bearer [REDACTED]');

  if (/\b401\b|invalid api key|unauthorized|no auth credentials/i.test(clean)) {
    return 'مفتاح OpenRouter غير صالح أو غير مصرح به (HTTP 401).';
  }
  if (/\b402\b|insufficient credits|payment required/i.test(clean)) {
    return 'رصيد حساب OpenRouter غير كافٍ للنموذج المطلوب (HTTP 402).';
  }
  if (/\b403\b|forbidden|permission/i.test(clean)) {
    return 'رُفض الوصول من OpenRouter (HTTP 403).';
  }
  if (/\b429\b|rate limit|quota|too many requests/i.test(clean)) {
    return 'تم تجاوز حد الطلبات المؤقت في OpenRouter (HTTP 429).';
  }
  if (/\b404\b|not found|no endpoints found|model.*unavailable/i.test(clean)) {
    return 'النموذج المحدد غير متاح حالياً على OpenRouter (HTTP 404).';
  }
  if (/\b504\b|timeout|timed out|AbortError/i.test(clean)) {
    return 'انتهت مهلة الاتصال بمزود OpenRouter (HTTP 504).';
  }
  if (/\b503\b|\b502\b|\b500\b|overloaded|provider returned error/i.test(clean)) {
    return 'خدمة OpenRouter أو النموذج يشهد ضغطاً مؤقتاً (HTTP 5xx).';
  }
  return clean.slice(0, 280);
}

export function isRetryableOpenRouterStatus(status: number | null, message: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 404 || status === 402) {
    return true;
  }
  return /rate limit|timeout|timed out|AbortError|ECONNRESET|ETIMEDOUT|fetch failed|overloaded|temporarily|no endpoints/i.test(
    message
  );
}

/**
 * Conservative check whether a model ID represents a free OpenRouter model.
 * Explicit ':free' suffix and 'openrouter/free' are always treated as free.
 */
export function isFreeOpenRouterModelId(modelId: string): boolean {
  const id = (modelId || '').trim().toLowerCase();
  if (!id) return false;
  return id === 'openrouter/free' || id.endsWith(':free');
}

export function resolveOpenRouterTaskModel(opts: {
  task: NewsOpenRouterTaskId;
  primaryModel: string;
  fallbackModel: string;
  taskModels?: Partial<Record<NewsOpenRouterTaskId, string>>;
  allowPaidModels: boolean;
}): { primary: string; fallback: string; chain: string[] } {
  const rawTaskModel = (opts.taskModels?.[opts.task] ?? '').trim();
  const rawPrimary = (rawTaskModel || opts.primaryModel || OPENROUTER_DEFAULT_MODEL).trim();
  const rawFallback = (opts.fallbackModel || OPENROUTER_DEFAULT_MODEL).trim();

  const safePrimary =
    opts.allowPaidModels || isFreeOpenRouterModelId(rawPrimary)
      ? rawPrimary
      : OPENROUTER_DEFAULT_MODEL;
  const safeFallback =
    opts.allowPaidModels || isFreeOpenRouterModelId(rawFallback)
      ? rawFallback
      : OPENROUTER_DEFAULT_MODEL;

  const chain = Array.from(
    new Set(
      [safePrimary, safeFallback, OPENROUTER_DEFAULT_MODEL].filter(
        (m) => Boolean(m) && (opts.allowPaidModels || isFreeOpenRouterModelId(m))
      )
    )
  );
  return {
    primary: chain[0] ?? OPENROUTER_DEFAULT_MODEL,
    fallback: chain[1] ?? OPENROUTER_DEFAULT_MODEL,
    chain: chain.length > 0 ? chain : [OPENROUTER_DEFAULT_MODEL],
  };
}

function emptyUsage(): NewsOpenRouterUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0 };
}

function parseUsage(raw: unknown): NewsOpenRouterUsage {
  if (!raw || typeof raw !== 'object') return emptyUsage();
  const u = raw as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
    cost?: unknown;
  };
  const inputTokens = typeof u.prompt_tokens === 'number' && Number.isFinite(u.prompt_tokens) ? Math.max(0, Math.round(u.prompt_tokens)) : 0;
  const outputTokens = typeof u.completion_tokens === 'number' && Number.isFinite(u.completion_tokens) ? Math.max(0, Math.round(u.completion_tokens)) : 0;
  const totalTokens =
    typeof u.total_tokens === 'number' && Number.isFinite(u.total_tokens)
      ? Math.max(0, Math.round(u.total_tokens))
      : inputTokens + outputTokens;
  const costUsd = typeof u.cost === 'number' && Number.isFinite(u.cost) && u.cost >= 0 ? u.cost : 0;
  return { inputTokens, outputTokens, totalTokens, costUsd };
}

export const defaultNewsOpenRouterRestCaller: NewsOpenRouterCaller = async (args) => {
  const timeoutMs = Math.max(5_000, Math.min(60_000, args.timeoutMs ?? 28_000));
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  let sys = (args.systemInstruction ?? '').trim();

  if (args.expectJson && args.jsonSchema) {
    let schemaStr = '';
    try {
      schemaStr = JSON.stringify(args.jsonSchema);
    } catch {
      schemaStr = '';
    }
    const suffix = schemaStr
      ? `التزم تماماً ببنية JSON التالية وأعد كائن JSON صالحاً فقط بدون أي شرح أو علامات Markdown:\n${schemaStr}`
      : 'أعد كائن JSON صالحاً فقط بدون أي شرح أو علامات Markdown.';
    sys = sys ? `${sys}\n\n${suffix}` : suffix;
  }

  if (sys) messages.push({ role: 'system', content: sys });
  messages.push({ role: 'user', content: args.input });

  const executeAttempt = async (withJsonFormat: boolean): Promise<NewsOpenRouterCallResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const body: Record<string, unknown> = {
        model: args.model,
        messages,
        temperature: typeof args.temperature === 'number' ? args.temperature : 0.2,
        ...(typeof args.maxTokens === 'number' ? { max_tokens: args.maxTokens } : { max_tokens: 4096 }),
        ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      };

      const res = await fetch(OPENROUTER_CHAT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${args.apiKey}`,
          'HTTP-Referer': 'https://almasaha.pages.dev',
          'X-Title': 'ALMASAHA Newsroom',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const rawText = await res.text().catch(() => '');
      if (!res.ok) {
        if (withJsonFormat && res.status === 400 && /response_format|json|unsupported|schema/i.test(rawText)) {
          return executeAttempt(false);
        }
        throw new NewsOpenRouterError(
          sanitizeOpenRouterError(`HTTP ${res.status}: ${rawText}`, args.apiKey),
          {
            httpStatus: res.status,
            retryable: isRetryableOpenRouterStatus(res.status, rawText),
            model: args.model,
          }
        );
      }

      let parsed: {
        error?: { message?: string; code?: number };
        choices?: Array<{ message?: { content?: string | null } }>;
        usage?: unknown;
      };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new NewsOpenRouterError('أعاد OpenRouter استجابة غير قابلة للقراءة.', {
          httpStatus: 502,
          retryable: true,
          model: args.model,
        });
      }

      if (parsed.error) {
        const errCode = typeof parsed.error.code === 'number' ? parsed.error.code : 502;
        const errMsg = parsed.error.message || rawText;
        throw new NewsOpenRouterError(
          sanitizeOpenRouterError(`HTTP ${errCode}: ${errMsg}`, args.apiKey),
          {
            httpStatus: errCode,
            retryable: isRetryableOpenRouterStatus(errCode, errMsg),
            model: args.model,
          }
        );
      }

      const content = (parsed.choices?.[0]?.message?.content ?? '').trim();
      if (!content) {
        throw new NewsOpenRouterError('أعاد OpenRouter استجابة فارغة.', {
          httpStatus: 502,
          retryable: true,
          model: args.model,
        });
      }

      return {
        text: content,
        usage: parseUsage(parsed.usage),
      };
    } catch (err) {
      if (err instanceof NewsOpenRouterError) throw err;
      const isTimeout = (err as { name?: string })?.name === 'AbortError';
      const rawMsg = err instanceof Error ? err.message : String(err);
      throw new NewsOpenRouterError(
        sanitizeOpenRouterError(isTimeout ? 'timeout HTTP 504' : rawMsg, args.apiKey),
        {
          httpStatus: isTimeout ? 504 : 503,
          retryable: true,
          model: args.model,
        }
      );
    } finally {
      clearTimeout(timer);
    }
  };

  return executeAttempt(Boolean(args.expectJson));
};

export async function callOpenRouterWithFallback(opts: {
  caller?: NewsOpenRouterCaller;
  apiKey: string;
  task?: NewsOpenRouterTaskId;
  primaryModel: string;
  fallbackModel?: string;
  taskModels?: Partial<Record<NewsOpenRouterTaskId, string>>;
  allowPaidModels?: boolean;
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  expectJson?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{
  text: string;
  usedModel: string;
  fallbackUsed: boolean;
  attempts: number;
  usage: NewsOpenRouterUsage;
}> {
  const run = opts.caller ?? defaultNewsOpenRouterRestCaller;
  const allowPaidModels = Boolean(opts.allowPaidModels);
  const { chain } = resolveOpenRouterTaskModel({
    task: opts.task ?? 'editing',
    primaryModel: opts.primaryModel || OPENROUTER_DEFAULT_MODEL,
    fallbackModel: opts.fallbackModel || OPENROUTER_DEFAULT_MODEL,
    taskModels: opts.taskModels,
    allowPaidModels,
  });

  if (!opts.apiKey || !opts.apiKey.trim()) {
    throw new NewsOpenRouterError('لا يوجد مفتاح OpenRouter مفعّل حالياً.', {
      httpStatus: 401,
      retryable: false,
      model: chain[0],
    });
  }

  let attempts = 0;
  let lastError: NewsOpenRouterError | null = null;

  for (let i = 0; i < chain.length; i += 1) {
    const model = chain[i];
    attempts += 1;
    try {
      const res = await run({
        apiKey: opts.apiKey,
        model,
        systemInstruction: opts.systemInstruction,
        input: opts.input,
        jsonSchema: opts.jsonSchema,
        expectJson: opts.expectJson,
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
        timeoutMs: opts.timeoutMs,
      });
      return {
        text: res.text,
        usedModel: model,
        fallbackUsed: i > 0,
        attempts,
        usage: res.usage,
      };
    } catch (err) {
      const httpStatus =
        err instanceof NewsOpenRouterError
          ? err.httpStatus
          : typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : null;
      const cleanMsg = sanitizeOpenRouterError(
        err instanceof Error ? err.message : String(err),
        opts.apiKey
      );
      const retryable =
        err instanceof NewsOpenRouterError
          ? err.retryable
          : isRetryableOpenRouterStatus(httpStatus, cleanMsg);

      lastError = new NewsOpenRouterError(cleanMsg, {
        httpStatus,
        retryable,
        model,
      });

      // Auth error (401/403) won't succeed on another model with the same invalid key.
      if (httpStatus === 401 || httpStatus === 403) {
        throw lastError;
      }
      // Otherwise continue to next fallback model (e.g., primary -> openrouter/free).
    }
  }

  throw lastError ?? new NewsOpenRouterError('تعذّر الاتصال عبر نماذج OpenRouter المتاحة.', { retryable: true });
}

export async function testNewsOpenRouterConnection(
  opts: {
    apiKey: string;
    primaryModel: string;
    fallbackModel?: string;
    allowPaidModels?: boolean;
  },
  caller?: NewsOpenRouterCaller
): Promise<{
  ok: boolean;
  latencyMs: number;
  usedModel: string;
  requestedModel: string;
  fallbackUsed: boolean;
  attempts: number;
  httpStatus: number | null;
  usage: NewsOpenRouterUsage;
  error: string | null;
}> {
  const start = Date.now();
  const requestedModel = (opts.primaryModel || OPENROUTER_DEFAULT_MODEL).trim();
  if (!opts.apiKey || !opts.apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      usedModel: requestedModel,
      requestedModel,
      fallbackUsed: false,
      attempts: 0,
      httpStatus: 401,
      usage: emptyUsage(),
      error: 'لا يوجد مفتاح OpenRouter محفوظ أو مفعّل في الخادم.',
    };
  }

  try {
    const res = await callOpenRouterWithFallback({
      caller,
      apiKey: opts.apiKey,
      primaryModel: requestedModel,
      fallbackModel: opts.fallbackModel || OPENROUTER_DEFAULT_MODEL,
      allowPaidModels: opts.allowPaidModels,
      systemInstruction: 'أجب بكلمة واحدة فقط: متصل',
      input: 'اختبار اتصال غرفة أخبار مجلة المساحة.',
      expectJson: false,
      maxTokens: 32,
      temperature: 0,
      timeoutMs: 18_000,
    });
    return {
      ok: true,
      latencyMs: Date.now() - start,
      usedModel: res.usedModel,
      requestedModel,
      fallbackUsed: res.fallbackUsed,
      attempts: res.attempts,
      httpStatus: 200,
      usage: res.usage,
      error: null,
    };
  } catch (err) {
    const httpStatus = err instanceof NewsOpenRouterError ? err.httpStatus : null;
    return {
      ok: false,
      latencyMs: Date.now() - start,
      usedModel: requestedModel,
      requestedModel,
      fallbackUsed: false,
      attempts: 1,
      httpStatus,
      usage: emptyUsage(),
      error: sanitizeOpenRouterError(
        err instanceof Error ? err.message : String(err),
        opts.apiKey
      ),
    };
  }
}

export async function listNewsOpenRouterModels(opts: {
  apiKey?: string;
  includePaid?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; models: NewsOpenRouterModelInfo[]; error: string | null }> {
  const fetcher = opts.fetchImpl ?? fetch;
  const timeoutMs = Math.max(4_000, Math.min(20_000, opts.timeoutMs ?? 12_000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const builtInFree: NewsOpenRouterModelInfo = {
    id: OPENROUTER_DEFAULT_MODEL,
    name: 'OpenRouter Free Router (مجاني تلقائي)',
    isFree: true,
    contextLength: 128_000,
    supportsJsonMode: true,
    promptPricePerMillion: 0,
    completionPricePerMillion: 0,
  };

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.apiKey && opts.apiKey.trim()) {
      headers.Authorization = `Bearer ${opts.apiKey.trim()}`;
    }
    const res = await fetcher(OPENROUTER_MODELS_ENDPOINT, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        models: [builtInFree],
        error: sanitizeOpenRouterError(`HTTP ${res.status}`, opts.apiKey),
      };
    }

    const payload = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        context_length?: number;
        pricing?: { prompt?: string | number; completion?: string | number };
        supported_parameters?: string[];
      }>;
    };

    const rows = Array.isArray(payload.data) ? payload.data : [];
    const mapped: NewsOpenRouterModelInfo[] = [];

    for (const m of rows) {
      const id = typeof m.id === 'string' ? m.id.trim() : '';
      if (!id) continue;
      const pRaw = m.pricing?.prompt !== undefined ? Number(m.pricing.prompt) : NaN;
      const cRaw = m.pricing?.completion !== undefined ? Number(m.pricing.completion) : NaN;
      const isFree =
        isFreeOpenRouterModelId(id) ||
        (Number.isFinite(pRaw) && pRaw === 0 && Number.isFinite(cRaw) && cRaw === 0);

      if (!opts.includePaid && !isFree) continue;

      mapped.push({
        id,
        name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : id,
        isFree,
        contextLength: typeof m.context_length === 'number' && Number.isFinite(m.context_length) ? m.context_length : null,
        supportsJsonMode: Array.isArray(m.supported_parameters)
          ? m.supported_parameters.includes('response_format') || m.supported_parameters.includes('structured_outputs')
          : false,
        promptPricePerMillion: Number.isFinite(pRaw) ? Number((pRaw * 1_000_000).toFixed(4)) : null,
        completionPricePerMillion: Number.isFinite(cRaw) ? Number((cRaw * 1_000_000).toFixed(4)) : null,
      });
    }

    mapped.sort((a, b) => {
      if (a.id === OPENROUTER_DEFAULT_MODEL) return -1;
      if (b.id === OPENROUTER_DEFAULT_MODEL) return 1;
      if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const hasRouter = mapped.some((m) => m.id === OPENROUTER_DEFAULT_MODEL);
    const finalList = hasRouter ? mapped : [builtInFree, ...mapped];

    return {
      ok: true,
      models: finalList.slice(0, 180),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      models: [builtInFree],
      error: sanitizeOpenRouterError(
        err instanceof Error ? err.message : String(err),
        opts.apiKey
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}
