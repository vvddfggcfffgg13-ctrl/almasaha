import type {
  AiProviderId,
  GeminiServerCallParams,
  GeminiServerCaller,
} from './types';

export class AiProviderError extends Error {
  public readonly status: number;
  public readonly code: 'quota_exceeded' | 'invalid_key' | 'model_not_found' | 'rate_limited' | 'upstream_error' | 'network_error';

  constructor(
    message: string,
    status: number,
    code: AiProviderError['code']
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
    this.code = code;
  }
}

export interface UnifiedAiCallParams {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  systemInstruction?: string;
  prompt: string;
  jsonSchema?: Record<string, unknown>;
  expectJson?: boolean;
  geminiCaller?: GeminiServerCaller;
}

function classifyHttpError(providerLabel: string, status: number, rawBody: string): AiProviderError {
  const lower = rawBody.toLowerCase();
  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return new AiProviderError(
      `تم تجاوز حد الاستخدام أو الحصة المتاحة لدى ${providerLabel} (HTTP ${status}). الخطط المجانية محدودة؛ يمكنك الانتظار قليلاً أو التبديل إلى مفتاح/نموذج آخر من إعدادات الذكاء الاصطناعي.`,
      429,
      'quota_exceeded'
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthorized') ||
    lower.includes('permission_denied')
  ) {
    return new AiProviderError(
      `مفتاح API غير صالح أو مرفوض الصلاحية لدى ${providerLabel} (HTTP ${status}). تحقق من صحة المفتاح في إعدادات الذكاء الاصطناعي.`,
      status === 403 ? 403 : 401,
      'invalid_key'
    );
  }
  if (status === 404 || lower.includes('not_found') || lower.includes('model not found')) {
    return new AiProviderError(
      `النموذج المختار غير متوفر حالياً لدى ${providerLabel} (HTTP 404). جرّب اختيار نموذج آخر من القائمة.`,
      404,
      'model_not_found'
    );
  }
  return new AiProviderError(
    `تعذّر الحصول على استجابة من ${providerLabel} (HTTP ${status}). يرجى المحاولة مجدداً.`,
    502,
    'upstream_error'
  );
}

/**
 * Gemini Interactions API over REST (used on Cloudflare Workers where Node SDK is not loaded).
 */
async function callGeminiInteractionsRest(params: GeminiServerCallParams): Promise<string> {
  const body: Record<string, unknown> = {
    model: params.model,
    input: params.input,
    store: false,
  };
  if (params.systemInstruction) {
    body.system_instruction = params.systemInstruction;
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
  const timer = setTimeout(() => controller.abort(), 25_000);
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
        ? 'انتهت مهلة انتظار استجابة Google Gemini. يرجى المحاولة مجدداً أو اختيار نموذج أسرع.'
        : 'تعذّر الاتصال بخادم Google Gemini بسبب مشكلة في الشبكة.',
      isTimeout ? 504 : 503,
      'network_error'
    );
  } finally {
    clearTimeout(timer);
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw classifyHttpError('Google Gemini', res.status, rawText);
  }

  try {
    const parsed = JSON.parse(rawText) as {
      output_text?: string;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };
    if (typeof parsed.output_text === 'string' && parsed.output_text.trim()) {
      return parsed.output_text.trim();
    }
    // Fallback: extract trailing model_output text from steps
    const parts: string[] = [];
    for (const step of parsed.steps ?? []) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const c of step.content) {
          if (c?.type === 'text' && typeof c.text === 'string') {
            parts.push(c.text);
          }
        }
      }
    }
    return parts.join('').trim();
  } catch {
    throw new AiProviderError('تعذّر قراءة استجابة Google Gemini.', 502, 'upstream_error');
  }
}

/**
 * Strictly allowlisted OpenRouter chat completions host (prevents SSRF).
 */
async function callOpenRouter(params: UnifiedAiCallParams): Promise<string> {
  const endpoint = 'https://openrouter.ai/api/v1/chat/completions';
  const label = 'OpenRouter';

  const messages: Array<{ role: string; content: string }> = [];
  if (params.systemInstruction) {
    messages.push({ role: 'system', content: params.systemInstruction });
  }
  messages.push({ role: 'user', content: params.prompt });

  const body: Record<string, unknown> = {
    model: params.model,
    messages,
  };
  if (params.expectJson) {
    body.response_format = { type: 'json_object' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.apiKey}`,
    'HTTP-Referer': 'https://almasaha.pages.dev',
    'X-Title': 'ALMASAHA Magazine',
  };

  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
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
        ? `انتهت مهلة انتظار استجابة ${label}. يرجى المحاولة مجدداً أو اختيار نموذج آخر.`
        : `تعذّر الاتصال بخادم ${label} بسبب مشكلة في الشبكة.`,
      isTimeout ? 504 : 503,
      'network_error'
    );
  } finally {
    clearTimeout(timer);
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw classifyHttpError(label, res.status, rawText);
  }

  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: string; code?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };
    if (parsed.error) {
      throw classifyHttpError(
        label,
        typeof parsed.error.code === 'number' ? parsed.error.code : 502,
        parsed.error.message || rawText
      );
    }
    const text = parsed.choices?.[0]?.message?.content ?? '';
    return text.trim();
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    throw new AiProviderError(`تعذّر قراءة استجابة ${label}.`, 502, 'upstream_error');
  }
}

export async function runAiCompletion(params: UnifiedAiCallParams): Promise<string> {
  if (params.provider === 'gemini') {
    const callParams: GeminiServerCallParams = {
      apiKey: params.apiKey,
      model: params.model,
      systemInstruction: params.systemInstruction,
      input: params.prompt,
      jsonSchema: params.expectJson ? params.jsonSchema : undefined,
    };
    try {
      if (params.geminiCaller) {
        return await params.geminiCaller(callParams);
      }
      return await callGeminiInteractionsRest(callParams);
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      const status = (err as { status?: number })?.status ?? 502;
      const msg = err instanceof Error ? err.message : String(err);
      throw classifyHttpError('Google Gemini', status, msg);
    }
  }

  if (params.provider === 'openrouter') {
    return callOpenRouter(params);
  }

  throw new AiProviderError('مزود الذكاء الاصطناعي غير مدعوم.', 400, 'upstream_error');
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
