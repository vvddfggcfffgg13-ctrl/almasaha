/**
 * Safe JSON & HTTP Response parsing utilities shared across Frontend and Backend.
 * Eliminates raw `Unexpected end of JSON input` crashes caused by empty bodies,
 * HTML fallback pages, truncated JSON, upstream 502/503/504 responses, or timeouts.
 */

export type SafeJsonErrorKind =
  | 'empty'
  | 'html'
  | 'invalid_json'
  | 'non_json_content_type'
  | 'http_error'
  | 'network'
  | 'timeout';

export interface SafeParseResult<T> {
  ok: boolean;
  data: T | null;
  errorKind: SafeJsonErrorKind | null;
  error: string | null;
}

export interface SafeResponseResult<T> {
  ok: boolean;
  httpOk: boolean;
  status: number;
  contentType: string;
  data: T | null;
  errorKind: SafeJsonErrorKind | null;
  error: string | null;
  rawPreview: string;
}

export function redactSecretsForLog(raw: string): string {
  return String(raw ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/sk-[A-Za-z0-9._-]{16,}/g, '[REDACTED_KEY]')
    .replace(
      /(["']?(?:api[_-]?key|x-goog-api-key|authorization|token|secret)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export function looksLikeHtml(text: string): boolean {
  const t = text.trimStart().slice(0, 300).toLowerCase();
  return (
    t.startsWith('<!doctype html') ||
    t.startsWith('<html') ||
    t.startsWith('<head') ||
    t.startsWith('<body') ||
    /<\/(?:html|head|body|title)>/i.test(t)
  );
}

export function formatHttpErrorArabic(status: number, fallback?: string): string {
  switch (status) {
    case 400:
      return fallback || 'البيانات المرسلة غير صالحة. يرجى التحقق من الحقول المطلوبة ثم إعادة المحاولة.';
    case 401:
      return fallback || 'انتهت جلسة تسجيل الدخول أو أن الصلاحية غير متوفرة. أعد تسجيل الدخول بحساب المؤسس.';
    case 403:
      return fallback || 'هذه العملية متاحة لحساب المؤسس الأعلى فقط.';
    case 404:
      return fallback || 'المسار المطلوب غير متوفر على الخادم حالياً.';
    case 408:
    case 504:
      return fallback || 'انتهت مهلة انتظار الاستجابة من الخادم. يرجى إعادة المحاولة.';
    case 409:
      return fallback || 'توجد عملية أخرى قيد التنفيذ حالياً. انتظر لحظة ثم أعد المحاولة.';
    case 429:
      return fallback || 'تم تجاوز حد الطلبات المؤقت. انتظر قليلاً ثم أعد المحاولة.';
    case 500:
      return fallback || 'حدث خطأ داخلي في الخادم أثناء معالجة الطلب.';
    case 502:
      return fallback || 'وصلت استجابة غير مكتملة من البوابة أو الخدمة الخلفية (502).';
    case 503:
      return fallback || 'الخدمة غير متاحة مؤقتاً أو قاعدة البيانات غير مهيأة (503).';
    default:
      return fallback || (status >= 400 ? `تعذّر إتمام الطلب (HTTP ${status}).` : 'تعذّر قراءة استجابة الخادم.');
  }
}

export function parseJsonSafely<T = unknown>(rawText: string): SafeParseResult<T> {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      data: null,
      errorKind: 'empty',
      error: 'وصلت استجابة فارغة من الخادم.',
    };
  }
  if (looksLikeHtml(trimmed)) {
    return {
      ok: false,
      data: null,
      errorKind: 'html',
      error: 'وصلت صفحة HTML بدلاً من بيانات JSON من الخادم (قد يكون المسار غير منشور أو هناك خطأ توجيه).',
    };
  }
  try {
    return {
      ok: true,
      data: JSON.parse(trimmed) as T,
      errorKind: null,
      error: null,
    };
  } catch {
    return {
      ok: false,
      data: null,
      errorKind: 'invalid_json',
      error: 'وصلت بيانات غير مكتملة أو غير صالحة (JSON تالف).',
    };
  }
}

export async function readResponseJsonSafely<T = Record<string, unknown>>(
  res: Response,
  fallbackError?: string
): Promise<SafeResponseResult<T>> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      httpOk: res.ok,
      status: res.status,
      contentType,
      data: null,
      errorKind: 'network',
      error: 'تعذّرت قراءة استجابة الخادم بسبب انقطاع الاتصال.',
      rawPreview: '',
    };
  }

  const rawPreview = redactSecretsForLog(rawText);
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      ok: false,
      httpOk: res.ok,
      status: res.status,
      contentType,
      data: null,
      errorKind: res.ok ? 'empty' : 'http_error',
      error: res.ok
        ? 'وصلت استجابة فارغة من الخادم.'
        : formatHttpErrorArabic(res.status, fallbackError),
      rawPreview: '',
    };
  }

  if (looksLikeHtml(trimmed) || (contentType.includes('text/html') && !trimmed.startsWith('{'))) {
    return {
      ok: false,
      httpOk: res.ok,
      status: res.status,
      contentType,
      data: null,
      errorKind: 'html',
      error: res.ok
        ? 'وصلت صفحة HTML بدلاً من استجابة JSON (تحقق من نشر مسارات API على الاستضافة).'
        : formatHttpErrorArabic(
            res.status,
            res.status === 404
              ? 'مسار الخدمة غير متوفر على الخادم (404 HTML).'
              : undefined
          ),
      rawPreview,
    };
  }

  const parsed = parseJsonSafely<T>(trimmed);
  if (!parsed.ok) {
    const isJsonHeader = contentType.includes('application/json') || contentType.includes('+json');
    return {
      ok: false,
      httpOk: res.ok,
      status: res.status,
      contentType,
      data: null,
      errorKind: !res.ok ? 'http_error' : isJsonHeader ? parsed.errorKind : 'non_json_content_type',
      error: !res.ok
        ? formatHttpErrorArabic(res.status, fallbackError)
        : parsed.error || fallbackError || 'تعذّر تحليل استجابة الخادم كـ JSON صالح.',
      rawPreview,
    };
  }

  if (!res.ok) {
    const maybeErr = (parsed.data as { error?: unknown; message?: unknown } | null);
    const serverMsg =
      typeof maybeErr?.error === 'string' && maybeErr.error.trim()
        ? redactSecretsForLog(maybeErr.error)
        : typeof maybeErr?.message === 'string' && maybeErr.message.trim()
        ? redactSecretsForLog(maybeErr.message)
        : '';
    return {
      ok: false,
      httpOk: false,
      status: res.status,
      contentType,
      data: parsed.data,
      errorKind: 'http_error',
      error: serverMsg || formatHttpErrorArabic(res.status, fallbackError),
      rawPreview,
    };
  }

  return {
    ok: true,
    httpOk: true,
    status: res.status,
    contentType,
    data: parsed.data,
    errorKind: null,
    error: null,
    rawPreview,
  };
}

/**
 * Extracts a strictly valid JSON object from an LLM response:
 *   1. Rejects empty responses and HTML pages.
 *   2. Tries direct JSON.parse first.
 *   3. Tries any fenced ```json ... ``` or ``` ... ``` code blocks cleanly.
 *   4. Falls back to balanced `{ ... }` scanning (string/escape aware) without destructive stripping.
 */
export function extractStructuredJsonObject(
  raw: string
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string; kind: SafeJsonErrorKind } {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'عاد نموذج الذكاء الاصطناعي باستجابة فارغة.', kind: 'empty' };
  }
  if (looksLikeHtml(trimmed)) {
    return { ok: false, error: 'عاد مزوّد الخدمة بصفحة HTML بدلاً من JSON.', kind: 'html' };
  }

  // 1) Direct parse
  try {
    const direct = JSON.parse(trimmed) as unknown;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return { ok: true, value: direct as Record<string, unknown> };
    }
  } catch {
    // Continue to code-fence & balanced-object extraction
  }

  // 2) Code fences (```json ... ``` or ``` ... ```)
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fenceMatch: RegExpExecArray | null;
  while ((fenceMatch = fenceRe.exec(trimmed)) !== null) {
    const inner = (fenceMatch[1] || '').trim();
    if (!inner) continue;
    try {
      const parsed = JSON.parse(inner) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ok: true, value: parsed as Record<string, unknown> };
      }
    } catch {
      // Check next fence
    }
  }

  // 3) Balanced JSON object scan (respects quoted strings and backslash escapes)
  let start = -1;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        const slice = trimmed.slice(start, i + 1);
        try {
          const parsed = JSON.parse(slice) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return { ok: true, value: parsed as Record<string, unknown> };
          }
        } catch {
          // Continue scanning in case there is another valid JSON block after prose
        }
        start = -1;
      }
    }
  }

  return {
    ok: false,
    error: 'لم يُرجع نموذج الذكاء الاصطناعي بنية JSON صالحة أو مكتملة.',
    kind: 'invalid_json',
  };
}
