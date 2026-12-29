import { supabase } from '../lib/supabase';
import type {
  AiConfigResponse,
  AiContentTaskType,
  AiKeyTestResponse,
  AiProviderId,
  AskAlmasahaResponse,
  PublicAiStatusResponse,
  SmartEditorGeneratedDraft,
} from '../lib/aiTypes';

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) throw err;
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
    }
    throw new Error('تعذّر الوصول إلى الخادم. تحقق من اتصال الإنترنت أو من نشر واجهة API.');
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function getFounderAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  if (!supabase) {
    throw new Error('لم يتم ربط قاعدة بيانات Supabase للتحقق من جلسة المؤسس الأعلى.');
  }
  let token: string | undefined;
  if (forceRefresh) {
    const refreshed = await supabase.auth.refreshSession();
    token = refreshed.data.session?.access_token;
  } else {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  }
  if (!token) {
    throw new Error('يرجى تسجيل الدخول بحساب المؤسس الأعلى أولاً.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseErrorResponse(res: Response, fallback: string): Promise<string> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error && typeof data.error === 'string') return data.error;
    } catch {
      // ignore json parse error
    }
  }
  if (res.status === 404) {
    return 'مسار API غير متوفر على هذا الخادم (HTTP 404). تأكد من نشر Cloudflare Pages Functions أو تشغيل الخادم الكامل.';
  }
  if (res.status === 401) {
    return 'انتهت صلاحية الجلسة أو أنها غير صالحة. يرجى تسجيل الدخول بحساب المؤسس الأعلى مجدداً.';
  }
  if (res.status === 403) {
    return 'هذه الأداة مخصصة حصراً لحساب المؤسس الأعلى فقط.';
  }
  if (res.status >= 502 && res.status <= 504) {
    return `الخادم غير مستجيب حالياً (HTTP ${res.status}). يرجى المحاولة بعد قليل.`;
  }
  return fallback;
}

async function founderFetch(
  url: string,
  options: { method: string; body?: unknown; timeoutMs?: number }
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const headers = await getFounderAuthHeaders(false);
  let res = await fetchWithTimeout(
    url,
    {
      method: options.method,
      headers,
      cache: 'no-store',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    },
    timeoutMs
  );

  // Retry once with a refreshed Supabase session if token just expired
  if (res.status === 401 && supabase) {
    try {
      const refreshedHeaders = await getFounderAuthHeaders(true);
      res = await fetchWithTimeout(
        url,
        {
          method: options.method,
          headers: refreshedHeaders,
          cache: 'no-store',
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        },
        timeoutMs
      );
    } catch {
      // Return original 401 response so caller parses clear auth message
    }
  }
  return res;
}

/* ============================================================================
 * PUBLIC AI STATUS (read-only booleans, no auth required)
 * ============================================================================ */
export async function fetchPublicAiStatus(
  signal?: AbortSignal
): Promise<PublicAiStatusResponse> {
  const res = await fetchWithTimeout(
    '/api/ai/status',
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    },
    10_000,
    signal
  );
  if (!res.ok) {
    throw new Error('تعذّر التحقق من حالة المساعد حالياً.');
  }
  const data = (await res.json()) as Partial<PublicAiStatusResponse>;
  return {
    askAlmasahaEnabled: data.askAlmasahaEnabled === true,
    showAiBadge: data.showAiBadge !== false,
  };
}

/* ============================================================================
 * PUBLIC READER ASSISTANT (no authentication required)
 * ============================================================================ */
export async function askAlmasaha(
  question: string,
  signal?: AbortSignal
): Promise<AskAlmasahaResponse> {
  const res = await fetchWithTimeout(
    '/api/ai/ask',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question.trim() }),
    },
    30_000,
    signal
  );

  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر الحصول على إجابة حالياً. يرجى المحاولة مجدداً.'));
  }
  return (await res.json()) as AskAlmasahaResponse;
}

/* ============================================================================
 * FOUNDER-ONLY AI CONFIGURATION & KEY VAULT
 * ============================================================================ */
export async function fetchAiConfig(): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', { method: 'GET', timeoutMs: 15_000 });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر تحميل إعدادات الذكاء الاصطناعي.'));
  }
  return (await res.json()) as AiConfigResponse;
}

export async function addAiKey(input: {
  label: string;
  provider: AiProviderId;
  model: string;
  apiKey: string;
  setActive?: boolean;
}): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'POST',
    body: input,
    timeoutMs: 20_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر إضافة مفتاح API.'));
  }
  return (await res.json()) as AiConfigResponse;
}

export async function updateAiKey(input: {
  id: string;
  label?: string;
  provider?: AiProviderId;
  model?: string;
  apiKey?: string;
}): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PUT',
    body: input,
    timeoutMs: 20_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر تحديث بيانات المفتاح.'));
  }
  return (await res.json()) as AiConfigResponse;
}

export async function setActiveAiKey(activeKeyId: string | null): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PATCH',
    body: { activeKeyId },
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر تفعيل المفتاح المحدد.'));
  }
  return (await res.json()) as AiConfigResponse;
}

export async function updateAiFlags(flags: {
  askAlmasahaEnabled?: boolean;
  showAiBadge?: boolean;
}): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PATCH',
    body: flags,
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر حفظ حالة الإعداد حالياً.'));
  }
  return (await res.json()) as AiConfigResponse;
}

export async function deleteAiKey(id: string): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'DELETE',
    body: { id },
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر حذف المفتاح.'));
  }
  return (await res.json()) as AiConfigResponse;
}

export async function testAiKeyConnection(keyId?: string): Promise<AiKeyTestResponse> {
  const res = await founderFetch('/api/ai/config/test', {
    method: 'POST',
    body: keyId ? { keyId } : {},
    timeoutMs: 32_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر اختبار الاتصال.'));
  }
  return (await res.json()) as AiKeyTestResponse;
}

/* ============================================================================
 * FOUNDER-ONLY SMART EDITOR
 * ============================================================================ */
export async function generateSmartDraft(input: {
  taskType: AiContentTaskType;
  prompt: string;
  length: 'short' | 'medium' | 'long';
  categorySlug?: string;
  toneNote?: string;
  previousTitle?: string;
  categories?: Array<{ slug: string; name_ar: string }>;
}): Promise<SmartEditorGeneratedDraft> {
  const res = await founderFetch('/api/ai/editor', {
    method: 'POST',
    body: input,
    timeoutMs: 65_000,
  });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res, 'تعذّر توليد المسودة. يرجى المحاولة مجدداً.'));
  }
  return (await res.json()) as SmartEditorGeneratedDraft;
}
