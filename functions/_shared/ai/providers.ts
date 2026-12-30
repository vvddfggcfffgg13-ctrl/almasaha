import {
  getDefaultModel,
  type AiChatMessage,
  type AiErrorCategory,
  type AiErrorCode,
  type AiModelsVerificationResponse,
  type AiProviderId,
  type AiTaskMode,
  type GeminiServerCallParams,
  type GeminiServerCaller,
  type LiveVerifiedModel,
} from './types.ts';
import {
  CloudflareAiError,
  runCloudflareTextGeneration,
} from './cloudflare.ts';

export class AiProviderError extends Error {
  public readonly status: number;
  public readonly httpStatus: number;
  public readonly code: AiErrorCode;
  public readonly suggestedModel: string | null;

  constructor(
    message: string,
    status: number,
    code: AiErrorCode,
    opts?: { httpStatus?: number; suggestedModel?: string | null }
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
    this.httpStatus = opts?.httpStatus ?? status;
    this.code = code;
    this.suggestedModel = opts?.suggestedModel ?? null;
  }
}

export interface UnifiedAiCallParams {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  systemInstruction?: string;
  prompt: string;
  history?: AiChatMessage[];
  jsonSchema?: Record<string, unknown>;
  expectJson?: boolean;
  taskMode?: AiTaskMode;
  /** Optional explicit per-call timeout override (used by async job engine). */
  timeoutMsOverride?: number;
  geminiCaller?: GeminiServerCaller;
  /** Server-only Cloudflare Account ID when provider === 'cloudflare'. */
  cloudflareAccountId?: string;
  /** Optional usage callback invoked when the provider returns authoritative token/neuron/cost metrics. */
  onUsage?: (usage: {
    inputTokens?: number | null;
    outputTokens?: number | null;
    totalTokens?: number | null;
    neurons?: number | null;
    costUsd?: number | null;
  }) => void;
}

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

/**
 * Resolves safe, model-compatible thinking_level & task-appropriate timeout.
 * Root-cause fix: gemini-helium and gemini-4-hydrogen default to thinking_level="high",
 * which caused connection tests and long JSON drafts to exceed the old hardcoded 25s timeout.
 */
export function resolveTaskSettings(
  provider: AiProviderId,
  model: string,
  taskMode: AiTaskMode = 'ask',
  timeoutMsOverride?: number
): { timeoutMs: number; thinkingLevel?: 'minimal' | 'low' | 'medium' } {
  const timeoutByMode: Record<AiTaskMode, number> = {
    test: 18_000,
    ask: 28_000,
    editor_short: 42_000,
    editor_long: 56_000,
  };
  const timeoutMs =
    typeof timeoutMsOverride === 'number' && Number.isFinite(timeoutMsOverride) && timeoutMsOverride >= 5_000
      ? Math.min(timeoutMsOverride, 180_000)
      : timeoutByMode[taskMode] ?? 28_000;

  if (provider !== 'gemini') {
    return { timeoutMs };
  }

  const m = model.toLowerCase();
  const supportsMinimal =
    m === 'gemini-helium' ||
    m.startsWith('gemini-helium-') ||
    m.includes('flash-lite');
  const isGemini4OrHelium =
    m === 'gemini-helium' ||
    m.startsWith('gemini-helium-') ||
    m.startsWith('gemini-4-') ||
    m.includes('flash-lite');

  if (!isGemini4OrHelium) {
    return { timeoutMs };
  }

  if (taskMode === 'test') {
    return { timeoutMs, thinkingLevel: supportsMinimal ? 'minimal' : 'low' };
  }
  if (taskMode === 'ask') {
    return { timeoutMs, thinkingLevel: 'low' };
  }
  if (taskMode === 'editor_short') {
    return { timeoutMs, thinkingLevel: 'low' };
  }
  return { timeoutMs, thinkingLevel: 'medium' };
}

function suggestAlternativeModel(provider: AiProviderId, failedModel: string): string | null {
  const fallback = getDefaultModel(provider);
  if (failedModel.trim().toLowerCase() === fallback.toLowerCase()) {
    return provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'openrouter/free';
  }
  return fallback;
}

/**
 * Redacts API keys, bearer tokens, and raw credential patterns from any provider error text.
 */
export function sanitizeProviderErrorText(raw: string, apiKey?: string): string {
  let out = String(raw ?? '');
  if (apiKey && apiKey.trim().length >= 6) {
    out = out.split(apiKey.trim()).join('[REDACTED]');
  }
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/accounts\/[a-f0-9]{16,40}\//gi, 'accounts/[REDACTED_ACCOUNT]/')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/sk-[A-Za-z0-9._-]{16,}/g, '[REDACTED_KEY]')
    .replace(/(["']?(?:api[_-]?key|x-goog-api-key|authorization|token|secret|account[_-]?id)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]');
  return out.replace(/\s+/g, ' ').trim().slice(0, 260);
}

export function errorCodeToCategory(code?: AiErrorCode | null): AiErrorCategory {
  switch (code) {
    case 'invalid_key':
      return 'key';
    case 'model_not_found':
      return 'model';
    case 'quota_exceeded':
    case 'rate_limited':
      return 'quota';
    case 'billing_error':
      return 'billing';
    case 'network_error':
      return 'network';
    case 'timeout':
      return 'timeout';
    case 'empty_response':
      return 'format';
    case 'invalid_request':
      return 'format';
    case 'payload_too_large':
    case 'upstream_error':
      return 'upstream';
    default:
      return 'upstream';
  }
}

export function isFailoverEligibleError(err: AiProviderError): boolean {
  switch (err.code) {
    case 'timeout':
    case 'network_error':
    case 'upstream_error':
    case 'quota_exceeded':
    case 'billing_error':
    case 'rate_limited':
    case 'empty_response':
    case 'model_not_found':
    case 'invalid_key':
      return true;
    case 'payload_too_large':
      return false;
    case 'invalid_request':
      // Allow failover when one provider rejects schema/format parameters that another supports
      return err.httpStatus === 400 || err.httpStatus === 422;
    default:
      return true;
  }
}

function isNetworkErrorLike(err: unknown): boolean {
  const msg = String(
    (err as { message?: string; code?: string; cause?: { code?: string; message?: string } })?.message ?? err ?? ''
  ).toLowerCase();
  const code = String(
    (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code ??
      ''
  ).toUpperCase();
  if (
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'EAI_AGAIN' ||
    code === 'ETIMEDOUT' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_SOCKET'
  ) {
    return true;
  }
  return (
    msg.includes('fetch failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network error') ||
    msg.includes('networkerror') ||
    msg.includes('socket hang up') ||
    msg.includes('enotfound') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('dns')
  );
}

function extractConciseErrorReason(rawBody: string, apiKey?: string): string {
  const trimmed = (rawBody || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string; status?: string } | string;
      message?: string;
    };
    const msg =
      typeof parsed?.error === 'string'
        ? parsed.error
        : parsed?.error?.message || parsed?.message || '';
    if (msg) return sanitizeProviderErrorText(msg, apiKey).slice(0, 140);
  } catch {
    // Plain-text body
  }
  return sanitizeProviderErrorText(trimmed, apiKey).slice(0, 140);
}

export function classifyHttpError(
  provider: AiProviderId,
  providerLabel: string,
  status: number,
  rawBody: string,
  modelName?: string,
  apiKey?: string
): AiProviderError {
  const safeBody = sanitizeProviderErrorText(rawBody || '', apiKey);
  const lower = safeBody.toLowerCase();
  const suggestedModel = modelName ? suggestAlternativeModel(provider, modelName) : null;
  const conciseReason = extractConciseErrorReason(rawBody, apiKey);

  // Invalid / expired / malformed API key (Gemini often returns HTTP 400 INVALID_ARGUMENT API_KEY_INVALID)
  if (
    status === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('invalid_api_key') ||
    lower.includes('unauthorized') ||
    lower.includes('user not found')
  ) {
    return new AiProviderError(
      `مفتاح API غير صالح أو منتهي الصلاحية لدى ${providerLabel}. يرجى التحقق من المفتاح المحفوظ في الإعدادات.`,
      401,
      'invalid_key',
      { httpStatus: status }
    );
  }

  // Permission / billing / region restrictions
  if (status === 403 || lower.includes('permission_denied')) {
    return new AiProviderError(
      `تم رفض الصلاحية لدى ${providerLabel}. تأكد من تفعيل الواجهة البرمجية للمفتاح وعدم تقييده بنطاق أو صلاحيات غير مطابقة.`,
      403,
      'invalid_key',
      { httpStatus: status }
    );
  }

  // Billing / insufficient credits / payment required (OpenRouter 402, Gemini billing disabled)
  if (
    status === 402 ||
    lower.includes('insufficient credits') ||
    lower.includes('insufficient_funds') ||
    lower.includes('payment required') ||
    lower.includes('billing') ||
    lower.includes('credit balance') ||
    lower.includes('free tier is not available')
  ) {
    return new AiProviderError(
      `لا يوجد رصيد كافٍ أو الفوترة غير مفعّلة لهذا الحساب لدى ${providerLabel}. يمكنك التبديل إلى نموذج مجاني أو مزود احتياطي مفعّل.`,
      402,
      'billing_error',
      { httpStatus: status, suggestedModel }
    );
  }

  // Quota / Rate limiting
  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests')
  ) {
    return new AiProviderError(
      `تم تجاوز حد الاستخدام أو الحصة المتاحة مؤقتاً لدى ${providerLabel}. انتظر لحظات ثم أعد المحاولة أو بدّل إلى نموذج آخر متاح.`,
      429,
      'quota_exceeded',
      { httpStatus: status, suggestedModel }
    );
  }

  // Model not found / deprecated / incompatible endpoint
  if (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('model not found') ||
    lower.includes('is not found') ||
    lower.includes('no endpoints found') ||
    lower.includes('does not exist') ||
    lower.includes('deprecated') ||
    (modelName && DEPRECATED_GEMINI_MODELS.has(modelName.toLowerCase()))
  ) {
    const hint = suggestedModel ? ` يمكنك تجربة النموذج: ${suggestedModel}.` : '';
    return new AiProviderError(
      `النموذج المختار${modelName ? ` (${modelName})` : ''} غير متاح حالياً أو غير متوافق مع هذه الواجهة لدى ${providerLabel}.${hint}`,
      404,
      'model_not_found',
      { httpStatus: status, suggestedModel }
    );
  }

  // Request timeout from upstream
  if (status === 408 || status === 504 || lower.includes('deadline_exceeded') || lower.includes('timed out')) {
    return new AiProviderError(
      `انتهت مهلة انتظار استجابة ${providerLabel}. جرّب إعادة المحاولة أو اختيار نموذج أسرع للمهام القصيرة.`,
      504,
      'timeout',
      { httpStatus: status, suggestedModel }
    );
  }

  // Network / DNS / connectivity errors
  if (isNetworkErrorLike(safeBody)) {
    return new AiProviderError(
      `تعذّر الاتصال بخادم ${providerLabel} بسبب مشكلة في الشبكة أو الوصول.`,
      503,
      'network_error',
      { httpStatus: status || 503, suggestedModel }
    );
  }

  // Payload too large
  if (status === 413 || lower.includes('payload too large') || lower.includes('context length')) {
    return new AiProviderError(
      `حجم النص أو السياق المرسل أكبر من الحد الذي يقبله النموذج لدى ${providerLabel}. اختصر النص وأعد المحاولة.`,
      413,
      'payload_too_large',
      { httpStatus: status }
    );
  }

  // Bad request (schema, unsupported parameter, invalid model format)
  if (status === 400 || status === 422 || lower.includes('invalid_argument')) {
    const mentionsModel = lower.includes('model');
    if (mentionsModel) {
      const hint = suggestedModel ? ` النموذج المقترح: ${suggestedModel}.` : '';
      return new AiProviderError(
        `اسم النموذج أو إعداداته غير متوافقة مع واجهة ${providerLabel}.${hint}`,
        400,
        'model_not_found',
        { httpStatus: status, suggestedModel }
      );
    }
    const reasonSuffix = conciseReason ? ` (${conciseReason})` : '';
    return new AiProviderError(
      `تعذّر قبول صيغة الطلب لدى ${providerLabel}. تحقق من توافق النموذج وإعدادات الطلب ثم أعد المحاولة.${reasonSuffix}`,
      status === 422 ? 422 : 400,
      'invalid_request',
      { httpStatus: status, suggestedModel }
    );
  }

  // Upstream temporary unavailability / server errors
  if (status === 500 || status === 502 || status === 503 || lower.includes('overloaded') || lower.includes('unavailable')) {
    const statusNote = status ? `HTTP ${status}` : '';
    const detail = [statusNote, conciseReason].filter(Boolean).join(' — ');
    return new AiProviderError(
      `خادم ${providerLabel} غير مستقر أو أرجع خطأً مؤقتاً${detail ? ` (${detail})` : ''}. أعد المحاولة بعد قليل أو بدّل إلى نموذج/مزود آخر.`,
      status === 503 ? 503 : 502,
      'upstream_error',
      { httpStatus: status, suggestedModel }
    );
  }

  return new AiProviderError(
    `تعذّر الحصول على استجابة مكتملة من ${providerLabel}${status ? ` (HTTP ${status})` : ''}. يرجى المحاولة مجدداً.`,
    502,
    'upstream_error',
    { httpStatus: status }
  );
}

/**
 * Formats multi-turn conversation history for Gemini Interactions API (stateless replay).
 */
export function buildGeminiInputWithHistory(
  prompt: string,
  history?: AiChatMessage[]
): GeminiServerCallParams['input'] | string {
  const cleanHistory = (history ?? [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
    .slice(-10);

  if (cleanHistory.length === 0) {
    return prompt;
  }

  // Represent history explicitly in a clean stateless transcript so every provider & model
  // (including strict schema Interactions calls) preserves full conversational context reliably.
  const transcript = cleanHistory
    .map((m) => `${m.role === 'user' ? 'المستخدم' : 'المساعد'}: ${m.content.trim().slice(0, 2200)}`)
    .join('\n\n');

  return `سياق المحادثة السابقة (للفهم والاستمرارية دون فقدان التفاصيل):\n${transcript}\n\nالطلب الحالي:\n${prompt}`;
}

export function extractGeminiInteractionText(parsed: {
  status?: string;
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (typeof parsed?.output_text === 'string' && parsed.output_text.trim()) {
    return parsed.output_text.trim();
  }
  const parts: string[] = [];
  for (const step of parsed?.steps ?? []) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const c of step.content) {
        if (c?.type === 'text' && typeof c.text === 'string') {
          parts.push(c.text);
        }
      }
    }
  }
  return parts.join('').trim();
}

/**
 * Gemini Interactions API over REST (used on Cloudflare Workers where Node SDK is not loaded).
 */
async function callGeminiInteractionsRest(params: GeminiServerCallParams): Promise<string> {
  const timeoutMs = params.timeoutMs ?? 28_000;
  const body: Record<string, unknown> = {
    model: params.model,
    input: params.input,
    store: false,
  };
  if (params.systemInstruction) {
    body.system_instruction = params.systemInstruction;
  }
  if (params.thinkingLevel) {
    body.generation_config = {
      thinking_level: params.thinkingLevel,
    };
  }
  if (params.jsonSchema) {
    body.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.jsonSchema,
    };
  }

  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    throw new AiProviderError(
      isTimeout
        ? `انتهت مهلة انتظار استجابة Google Gemini (${Math.round(timeoutMs / 1000)} ثانية). جرّب إعادة المحاولة أو نموذجاً أسرع مثل gemini-3.5-flash-lite.`
        : 'تعذّر الاتصال بخادم Google Gemini بسبب مشكلة في الشبكة أو الوصول.',
      isTimeout ? 504 : 503,
      isTimeout ? 'timeout' : 'network_error',
      {
        httpStatus: isTimeout ? 504 : 503,
        suggestedModel: suggestAlternativeModel('gemini', params.model),
      }
    );
  } finally {
    clearTimeout(timer);
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw classifyHttpError('gemini', 'Google Gemini', res.status, rawText, params.model, params.apiKey);
  }

  let parsed: {
    status?: string;
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  const trimmedRaw = (rawText || '').trim();
  if (!trimmedRaw) {
    throw new AiProviderError(
      'وصلت استجابة فارغة من Google Gemini. يرجى إعادة المحاولة.',
      502,
      'empty_response',
      { httpStatus: res.status }
    );
  }
  if (/^<!doctype\s+html|^<html\b/i.test(trimmedRaw)) {
    throw new AiProviderError(
      'وصلت صفحة HTML بدلاً من JSON من Google Gemini (خطأ بوابة مؤقت). يرجى إعادة المحاولة.',
      502,
      'upstream_error',
      { httpStatus: res.status }
    );
  }
  try {
    parsed = JSON.parse(trimmedRaw);
  } catch {
    throw new AiProviderError(
      'استجابة Google Gemini غير قابلة للقراءة كـ JSON صالح أو غير مكتملة.',
      502,
      'upstream_error',
      { httpStatus: res.status }
    );
  }

  if (parsed.status === 'failed' || parsed.status === 'incomplete') {
    throw new AiProviderError(
      'توقّفت عملية التوليد لدى Google Gemini قبل إكمال النص. أعد المحاولة أو عدّل الطلب.',
      502,
      'upstream_error',
      { httpStatus: res.status }
    );
  }

  const text = extractGeminiInteractionText(parsed);
  if (!text) {
    throw new AiProviderError(
      'عاد Google Gemini باستجابة فارغة دون نص مولّد. قد يكون الطلب مقيداً بسياسات الأمان أو أن النموذج لم يُنتج مخرجات.',
      502,
      'empty_response',
      { httpStatus: res.status }
    );
  }

  return text;
}

/**
 * Strictly allowlisted OpenRouter chat completions host (prevents SSRF).
 */
function buildCompactJsonSchemaGuide(schema: Record<string, unknown>): string {
  try {
    return JSON.stringify(schema);
  } catch {
    return '{}';
  }
}

async function callOpenRouter(params: UnifiedAiCallParams): Promise<string> {
  const endpoint = 'https://openrouter.ai/api/v1/chat/completions';
  const label = 'OpenRouter';
  const { timeoutMs } = resolveTaskSettings(
    'openrouter',
    params.model,
    params.taskMode,
    params.timeoutMsOverride
  );

  const messages: Array<{ role: string; content: string }> = [];
  let systemContent = params.systemInstruction ?? '';
  if (params.expectJson && params.jsonSchema) {
    const schemaGuide = buildCompactJsonSchemaGuide(params.jsonSchema);
    systemContent = systemContent
      ? `${systemContent}\n\nالتزم التزاماً صارماً ببنية JSON التالية وأعد كائن JSON فقط بدون أي شرح أو علامات Markdown خارج الكائن:\n${schemaGuide}`
      : `أعد كائن JSON صالحاً فقط يطابق البنية التالية بدون أي شرح إضافي:\n${schemaGuide}`;
  }
  if (systemContent) {
    messages.push({ role: 'system', content: systemContent });
  }
  for (const h of (params.history ?? []).slice(-10)) {
    if ((h.role === 'user' || h.role === 'assistant') && h.content.trim()) {
      messages.push({ role: h.role, content: h.content.trim().slice(0, 2200) });
    }
  }
  messages.push({ role: 'user', content: params.prompt });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.apiKey}`,
    'HTTP-Referer': 'https://almasaha.pages.dev',
    'X-Title': 'ALMASAHA Magazine',
  };

  const executeAttempt = async (withJsonFormat: boolean): Promise<string> => {
    const body: Record<string, unknown> = {
      model: params.model,
      messages,
    };
    if (withJsonFormat) {
      body.response_format = { type: 'json_object' };
    }

    let res: Response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      const isTimeout = (err as { name?: string })?.name === 'AbortError';
      throw new AiProviderError(
        isTimeout
          ? `انتهت مهلة انتظار استجابة ${label} (${Math.round(timeoutMs / 1000)} ثانية). جرّب إعادة المحاولة أو اختيار نموذج أسرع.`
          : `تعذّر الاتصال بخادم ${label} بسبب مشكلة في الشبكة.`,
        isTimeout ? 504 : 503,
        isTimeout ? 'timeout' : 'network_error',
        {
          httpStatus: isTimeout ? 504 : 503,
          suggestedModel: suggestAlternativeModel('openrouter', params.model),
        }
      );
    } finally {
      clearTimeout(timer);
    }

    const rawText = await res.text();
    if (!res.ok) {
      // Some free OpenRouter models reject response_format: json_object with HTTP 400.
      // Retry ONCE cleanly without response_format while keeping the JSON prompt instruction.
      if (withJsonFormat && res.status === 400 && /response_format|json|unsupported/i.test(rawText)) {
        return executeAttempt(false);
      }
      throw classifyHttpError('openrouter', label, res.status, rawText, params.model, params.apiKey);
    }

    let parsed: {
      error?: { message?: string; code?: number };
      choices?: Array<{
        finish_reason?: string;
        message?: { content?: string | null; reasoning?: string | null };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        cost?: number;
      };
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new AiProviderError(`استجابة ${label} غير قابلة للقراءة.`, 502, 'upstream_error', {
        httpStatus: res.status,
      });
    }

    if (parsed.error) {
      throw classifyHttpError(
        'openrouter',
        label,
        typeof parsed.error.code === 'number' ? parsed.error.code : 502,
        parsed.error.message || rawText,
        params.model,
        params.apiKey
      );
    }

    if (parsed.usage && typeof parsed.usage === 'object') {
      params.onUsage?.({
        inputTokens: typeof parsed.usage.prompt_tokens === 'number' ? parsed.usage.prompt_tokens : null,
        outputTokens: typeof parsed.usage.completion_tokens === 'number' ? parsed.usage.completion_tokens : null,
        totalTokens: typeof parsed.usage.total_tokens === 'number' ? parsed.usage.total_tokens : null,
        costUsd: typeof parsed.usage.cost === 'number' && Number.isFinite(parsed.usage.cost) ? parsed.usage.cost : null,
      });
    }

    const text = (parsed.choices?.[0]?.message?.content ?? '').trim();
    if (!text) {
      throw new AiProviderError(
        `عاد ${label} باستجابة فارغة دون نص مولّد. قد يكون النموذج مزدحماً أو أنهى الرموز أثناء التفكير.`,
        502,
        'empty_response',
        {
          httpStatus: res.status,
          suggestedModel: suggestAlternativeModel('openrouter', params.model),
        }
      );
    }
    return text;
  };

  return executeAttempt(Boolean(params.expectJson));
}

export async function runAiCompletion(params: UnifiedAiCallParams): Promise<string> {
  if (params.provider === 'gemini') {
    if (DEPRECATED_GEMINI_MODELS.has(params.model.trim().toLowerCase())) {
      throw new AiProviderError(
        `النموذج (${params.model}) قديم أو متوقف عن الدعم في Google Gemini. اختر نموذجاً حديثاً مثل gemini-helium أو gemini-3.5-flash-lite.`,
        400,
        'model_not_found',
        { httpStatus: 400, suggestedModel: 'gemini-helium' }
      );
    }

    const { timeoutMs, thinkingLevel } = resolveTaskSettings(
      'gemini',
      params.model,
      params.taskMode,
      params.timeoutMsOverride
    );
    const input = buildGeminiInputWithHistory(params.prompt, params.history) as string;
    const callParams: GeminiServerCallParams = {
      apiKey: params.apiKey,
      model: params.model,
      systemInstruction: params.systemInstruction,
      input,
      jsonSchema: params.expectJson ? params.jsonSchema : undefined,
      taskMode: params.taskMode,
      timeoutMs,
      thinkingLevel,
    };

    try {
      if (params.geminiCaller) {
        const result = await params.geminiCaller(callParams);
        if (!result || !result.trim()) {
          throw new AiProviderError(
            'عاد Google Gemini باستجابة فارغة دون نص مولّد.',
            502,
            'empty_response'
          );
        }
        return result.trim();
      }
      return await callGeminiInteractionsRest(callParams);
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      const errName = (err as { name?: string })?.name;
      if (errName === 'AbortError' || /timeout|timed out|aborted/i.test(String(err))) {
        throw new AiProviderError(
          `انتهت مهلة انتظار استجابة Google Gemini (${Math.round(timeoutMs / 1000)} ثانية). جرّب إعادة المحاولة أو نموذجاً أسرع مثل gemini-3.5-flash-lite.`,
          504,
          'timeout',
          {
            httpStatus: 504,
            suggestedModel: suggestAlternativeModel('gemini', params.model),
          }
        );
      }
      const numericStatus = Number(
        (err as { status?: number; statusCode?: number; code?: number })?.status ??
          (err as { statusCode?: number })?.statusCode ??
          0
      );
      if (!numericStatus && isNetworkErrorLike(err)) {
        throw new AiProviderError(
          'تعذّر الاتصال بخادم Google Gemini بسبب مشكلة في الشبكة أو الوصول.',
          503,
          'network_error',
          {
            httpStatus: 503,
            suggestedModel: suggestAlternativeModel('gemini', params.model),
          }
        );
      }
      const status = numericStatus >= 400 && numericStatus < 600 ? numericStatus : 502;
      const msg = err instanceof Error ? err.message : String(err);
      throw classifyHttpError('gemini', 'Google Gemini', status, msg, params.model, params.apiKey);
    }
  }

  if (params.provider === 'openrouter') {
    return callOpenRouter(params);
  }

  if (params.provider === 'cloudflare') {
    const { timeoutMs } = resolveTaskSettings(
      'cloudflare',
      params.model,
      params.taskMode,
      params.timeoutMsOverride
    );
    try {
      const res = await runCloudflareTextGeneration({
        env: {
          CLOUDFLARE_ACCOUNT_ID: params.cloudflareAccountId,
          CLOUDFLARE_API_TOKEN: params.apiKey,
        },
        model: params.model,
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        history: params.history,
        jsonSchema: params.expectJson ? params.jsonSchema : undefined,
        expectJson: params.expectJson,
        timeoutMs,
        maxRetries: params.taskMode === 'test' ? 0 : 1,
        onUsage: params.onUsage,
      });
      return res.text;
    } catch (err) {
      if (err instanceof CloudflareAiError) {
        throw new AiProviderError(
          err.message,
          err.status,
          err.code,
          {
            httpStatus: err.httpStatus,
            suggestedModel: suggestAlternativeModel('cloudflare', params.model),
          }
        );
      }
      const msg = sanitizeProviderErrorText(
        err instanceof Error ? err.message : String(err),
        params.apiKey
      );
      throw new AiProviderError(msg, 502, 'upstream_error', { httpStatus: 502 });
    }
  }

  throw new AiProviderError('مزود الذكاء الاصطناعي غير مدعوم.', 400, 'invalid_request');
}

/**
 * Live model verification against Google Gemini API (key passed in header ONLY, never URL).
 */
export async function verifyGeminiModels(
  apiKey: string,
  checkedModel?: string | null
): Promise<AiModelsVerificationResponse> {
  const checkedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let res: Response;
  try {
    res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    return {
      ok: false,
      provider: 'gemini',
      checkedModel: checkedModel ?? null,
      checkedModelValid: null,
      models: [],
      error: isTimeout
        ? 'انتهت مهلة جلب قائمة نماذج Google Gemini.'
        : 'تعذّر الاتصال بخادم Google Gemini لجلب النماذج.',
      errorCode: isTimeout ? 'timeout' : 'network_error',
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }

  const rawText = await res.text();
  if (!res.ok) {
    const classified = classifyHttpError('gemini', 'Google Gemini', res.status, rawText, checkedModel ?? undefined, apiKey);
    return {
      ok: false,
      provider: 'gemini',
      checkedModel: checkedModel ?? null,
      checkedModelValid: false,
      suggestedModel: classified.suggestedModel,
      models: [],
      error: classified.message,
      errorCode: classified.code,
      checkedAt,
    };
  }

  try {
    const parsed = JSON.parse(rawText) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        inputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
    };

    const models: LiveVerifiedModel[] = (parsed.models ?? [])
      .map((m) => {
        const rawName = (m.name || '').replace(/^models\//, '').trim();
        const methods = m.supportedGenerationMethods ?? [];
        const supportsGeneration =
          methods.includes('generateContent') || methods.includes('createInteraction') || methods.length === 0;
        return {
          id: rawName,
          label: m.displayName?.trim() || rawName,
          available: Boolean(rawName) && !DEPRECATED_GEMINI_MODELS.has(rawName.toLowerCase()),
          pricingVerified: false,
          pricingNote: 'تخضع الحصة والأسعار لخطة مفتاح Google AI Studio الخاص بك.',
          contextLength: m.inputTokenLimit,
          supportsGeneration,
        };
      })
      .filter((m) => m.id.startsWith('gemini-') && m.available && m.supportsGeneration)
      .slice(0, 60);

    const normalizedChecked = (checkedModel ?? '').trim().replace(/^models\//, '');
    const exactMatch = normalizedChecked
      ? models.find((m) => m.id.toLowerCase() === normalizedChecked.toLowerCase())
      : undefined;
    const preferredOrder = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    const suggestedModel =
      preferredOrder.find((id) => models.some((m) => m.id === id)) ?? models[0]?.id ?? null;

    return {
      ok: true,
      provider: 'gemini',
      checkedModel: normalizedChecked || null,
      checkedModelValid: normalizedChecked ? Boolean(exactMatch) : null,
      suggestedModel: exactMatch ? exactMatch.id : suggestedModel,
      models,
      error:
        normalizedChecked && !exactMatch
          ? `النموذج (${normalizedChecked}) غير ظاهر ضمن النماذج المتاحة لهذا المفتاح. النموذج المقترح: ${suggestedModel ?? 'راجع القائمة'}.`
          : undefined,
      errorCode: normalizedChecked && !exactMatch ? 'model_not_found' : undefined,
      checkedAt,
    };
  } catch {
    return {
      ok: false,
      provider: 'gemini',
      checkedModel: checkedModel ?? null,
      checkedModelValid: null,
      models: [],
      error: 'تعذّر قراءة قائمة النماذج من Google Gemini.',
      errorCode: 'upstream_error',
      checkedAt,
    };
  }
}

/**
 * Live model verification against OpenRouter catalog + pricing check (never marks paid as free).
 */
export async function verifyOpenRouterModels(
  apiKey?: string | null,
  checkedModel?: string | null
): Promise<AiModelsVerificationResponse> {
  const checkedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let res: Response;
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey && apiKey.trim()) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }
    res = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    return {
      ok: false,
      provider: 'openrouter',
      checkedModel: checkedModel ?? null,
      checkedModelValid: null,
      models: [],
      error: isTimeout
        ? 'انتهت مهلة جلب قائمة نماذج OpenRouter.'
        : 'تعذّر الاتصال بخادم OpenRouter لجلب النماذج.',
      errorCode: isTimeout ? 'timeout' : 'network_error',
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }

  const rawText = await res.text();
  if (!res.ok) {
    const classified = classifyHttpError('openrouter', 'OpenRouter', res.status, rawText, checkedModel ?? undefined, apiKey ?? undefined);
    return {
      ok: false,
      provider: 'openrouter',
      checkedModel: checkedModel ?? null,
      checkedModelValid: false,
      models: [],
      error: classified.message,
      errorCode: classified.code,
      checkedAt,
    };
  }

  try {
    const parsed = JSON.parse(rawText) as {
      data?: Array<{
        id?: string;
        name?: string;
        context_length?: number;
        pricing?: { prompt?: string | number; completion?: string | number };
      }>;
    };

    const allModels: LiveVerifiedModel[] = (parsed.data ?? [])
      .map((m) => {
        const id = (m.id ?? '').trim();
        const promptPrice = Number(m.pricing?.prompt);
        const completionPrice = Number(m.pricing?.completion);
        const hasPricing =
          m.pricing !== undefined &&
          Number.isFinite(promptPrice) &&
          Number.isFinite(completionPrice);
        const isFree =
          id === 'openrouter/free' || (hasPricing && promptPrice === 0 && completionPrice === 0);
        return {
          id,
          label: m.name?.trim() || id,
          available: Boolean(id),
          isFree,
          pricingVerified: hasPricing || id === 'openrouter/free',
          pricingNote: isFree
            ? 'مجاني (0/0 — تحقّق حي من OpenRouter) ضمن حدود الاستخدام المجاني.'
            : hasPricing
            ? `مدفوع (إدخال: ${m.pricing?.prompt} / إخراج: ${m.pricing?.completion})`
            : 'السعر غير مؤكد — تحقّق قبل الاستخدام.',
          contextLength: m.context_length,
          supportsGeneration: true,
        };
      })
      .filter((m) => m.available);

    // Free models first so founder never confuses paid with free
    const freeModels = allModels.filter((m) => m.isFree);
    const normalizedChecked = (checkedModel ?? '').trim();
    const exactMatch = normalizedChecked
      ? allModels.find((m) => m.id.toLowerCase() === normalizedChecked.toLowerCase())
      : undefined;
    const suggestedModel =
      freeModels.find((m) => m.id === 'openrouter/free')?.id ?? freeModels[0]?.id ?? null;

    // Return all verified free models plus the checked model if it happens to be paid
    const displayList = [...freeModels];
    if (exactMatch && !exactMatch.isFree) {
      displayList.unshift(exactMatch);
    }

    return {
      ok: true,
      provider: 'openrouter',
      checkedModel: normalizedChecked || null,
      checkedModelValid: normalizedChecked ? Boolean(exactMatch) : null,
      suggestedModel: exactMatch ? exactMatch.id : suggestedModel,
      models: displayList.slice(0, 40),
      error:
        normalizedChecked && !exactMatch
          ? `النموذج (${normalizedChecked}) غير موجود في قائمة OpenRouter الحية. النموذج المجاني المقترح: ${suggestedModel ?? 'openrouter/free'}.`
          : undefined,
      errorCode: normalizedChecked && !exactMatch ? 'model_not_found' : undefined,
      checkedAt,
    };
  } catch {
    return {
      ok: false,
      provider: 'openrouter',
      checkedModel: checkedModel ?? null,
      checkedModelValid: null,
      models: [],
      error: 'تعذّر قراءة قائمة النماذج من OpenRouter.',
      errorCode: 'upstream_error',
      checkedAt,
    };
  }
}

export function extractJsonFromText(raw: string): Record<string, unknown> | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    // Strip markdown code fences if a model wraps JSON in ```json ... ```
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as Record<string, unknown>;
      } catch {
        // continue
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}
