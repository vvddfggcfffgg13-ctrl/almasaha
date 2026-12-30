/**
 * Client service for Founder-only ALMASAHA AI Editorial Production Studio.
 * Uses safe JSON/HTTP parsing with explicit timeouts, status checks,
 * HTML/empty body detection, and clear Arabic error messages.
 */

import { supabase } from '../lib/supabase';
import { formatHttpErrorArabic, readResponseJsonSafely } from '../lib/safeJson';
import type {
  DuplicateCheckResult,
  EditorialStudioBatch,
  EditorialStudioDomain,
  EditorialStudioSchedule,
  EditorialStudioSettings,
} from '../lib/mediaStudioTypes';

const TIMEOUT_FAST_MS = 20_000;
const TIMEOUT_PLAN_MS = 90_000;
const TIMEOUT_RUN_MS = 180_000;

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Allow request to proceed; backend will return structured 401 JSON if auth is required.
    }
  }
  return headers;
}

async function fetchStudioJson<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fallbackError: string
): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        ...(await getAuthHeaders()),
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
  } catch (err) {
    globalThis.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بالخادم قبل اكتمال الطلب. يمكنك إعادة المحاولة الآن.');
    }
    if (err instanceof TypeError) {
      throw new Error('تعذّر الاتصال بالخادم (قد يكون الاتصال بالإنترنت منقطعاً أو الخدمة غير متاحة مؤقتاً).');
    }
    const msg = err instanceof Error ? err.message : '';
    throw new Error(msg || fallbackError);
  }

  try {
    const parsed = await readResponseJsonSafely<T & { ok?: boolean; error?: string; message?: string }>(
      res,
      fallbackError
    );
    if (!parsed.ok || !parsed.data) {
      const statusMsg = !parsed.httpOk ? formatHttpErrorArabic(parsed.status, parsed.error || fallbackError) : '';
      throw new Error(parsed.error || statusMsg || fallbackError);
    }
    return parsed.data;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface StudioOverviewResponse {
  ok: boolean;
  settings: EditorialStudioSettings;
  batches: EditorialStudioBatch[];
  schedules: EditorialStudioSchedule[];
  locked: boolean;
  schedulerRunning: boolean;
}

export async function fetchStudioOverview(): Promise<StudioOverviewResponse> {
  return fetchStudioJson<StudioOverviewResponse>(
    '/api/editorial-studio/overview',
    { method: 'GET' },
    TIMEOUT_FAST_MS,
    'تعذّر تحميل استوديو الإنتاج التحريري.'
  );
}

export async function saveStudioSettings(
  settings: Partial<EditorialStudioSettings>
): Promise<EditorialStudioSettings> {
  const data = await fetchStudioJson<{ ok: boolean; settings?: EditorialStudioSettings; error?: string }>(
    '/api/editorial-studio/config',
    {
      method: 'PUT',
      body: JSON.stringify(settings),
    },
    TIMEOUT_FAST_MS,
    'تعذّر حفظ إعدادات الاستوديو.'
  );
  if (!data.settings) {
    throw new Error(data.error || 'استجابة حفظ الإعدادات غير مكتملة من الخادم.');
  }
  return data.settings;
}

export async function checkStudioDuplicate(
  title: string,
  summary = ''
): Promise<DuplicateCheckResult> {
  const data = await fetchStudioJson<{ ok: boolean; result?: DuplicateCheckResult; error?: string }>(
    '/api/editorial-studio/check-duplicates',
    {
      method: 'POST',
      body: JSON.stringify({ title, summary }),
    },
    TIMEOUT_FAST_MS,
    'تعذّر فحص التكرار الدلالي مع الأرشيف.'
  );
  if (!data.result) {
    throw new Error(data.error || 'استجابة فحص التكرار غير مكتملة من الخادم.');
  }
  return data.result;
}

export async function createStudioBatch(payload: {
  requestText: string;
  count: number;
  domains: EditorialStudioDomain[];
  minWordCount: number;
}): Promise<EditorialStudioBatch> {
  const data = await fetchStudioJson<{ ok: boolean; batch?: EditorialStudioBatch; error?: string }>(
    '/api/editorial-studio/batches',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    TIMEOUT_PLAN_MS,
    'تعذّر إنشاء وتخطيط الدفعة التحريرية.'
  );
  if (!data.batch) {
    throw new Error(data.error || 'استجابة تخطيط الدفعة غير مكتملة من الخادم.');
  }
  return data.batch;
}

export async function runStudioBatch(batchId: string): Promise<EditorialStudioBatch> {
  const data = await fetchStudioJson<{ ok: boolean; batch?: EditorialStudioBatch; error?: string }>(
    `/api/editorial-studio/batches/${encodeURIComponent(batchId)}/run`,
    { method: 'POST' },
    TIMEOUT_RUN_MS,
    'تعذّر تشغيل الدفعة التحريرية.'
  );
  if (!data.batch) {
    throw new Error(data.error || 'استجابة تشغيل الدفعة غير مكتملة من الخادم.');
  }
  return data.batch;
}

export async function runStudioBatchItemAction(
  batchId: string,
  itemId: string,
  payload: {
    action: 'generate' | 'regenerate' | 'expand' | 'exclude' | 'restore' | 'set_image' | 'set_cover' | 'edit';
    imageUrl?: string;
    imageRightsStatus?: string;
    savedCoverUrl?: string;
    title?: string;
    summary?: string;
    existingTitle?: string;
    existingSummary?: string;
    existingBlocks?: Array<{
      block_type: 'paragraph' | 'heading' | 'quote' | 'list' | 'image';
      title?: string;
      text?: string;
      items?: string[];
      url?: string;
      alt?: string;
      caption?: string;
    }>;
    targetWordCount?: number;
  }
): Promise<EditorialStudioBatch> {
  const data = await fetchStudioJson<{ ok: boolean; batch?: EditorialStudioBatch; error?: string }>(
    `/api/editorial-studio/batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(itemId)}/action`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    TIMEOUT_RUN_MS,
    'تعذّر تنفيذ الإجراء على المادة.'
  );
  if (!data.batch) {
    throw new Error(data.error || 'استجابة تنفيذ الإجراء غير مكتملة من الخادم.');
  }
  return data.batch;
}

export async function saveStudioSchedule(
  payload: Partial<EditorialStudioSchedule>,
  isUpdate = false
): Promise<EditorialStudioSchedule> {
  const data = await fetchStudioJson<{ ok: boolean; schedule?: EditorialStudioSchedule; error?: string }>(
    '/api/editorial-studio/schedules',
    {
      method: isUpdate ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    },
    TIMEOUT_FAST_MS,
    'تعذّر حفظ الجدول التلقائي.'
  );
  if (!data.schedule) {
    throw new Error(data.error || 'استجابة حفظ الجدول غير مكتملة من الخادم.');
  }
  return data.schedule;
}

export async function deleteStudioSchedule(id: string): Promise<void> {
  await fetchStudioJson<{ ok: boolean; error?: string }>(
    `/api/editorial-studio/schedules?id=${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    TIMEOUT_FAST_MS,
    'تعذّر حذف الجدول التلقائي.'
  );
}

export async function handoffStudioBatchItem(
  batchId: string,
  itemId: string
): Promise<{
  ok: boolean;
  batch: EditorialStudioBatch;
  error?: string;
}> {
  const data = await fetchStudioJson<{
    ok: boolean;
    batch?: EditorialStudioBatch;
    error?: string;
  }>(
    `/api/editorial-studio/batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(itemId)}/handoff`,
    { method: 'POST' },
    TIMEOUT_FAST_MS,
    'تعذّر نقل المقال إلى المسودات الاعتيادية.'
  );
  if (!data.batch) {
    throw new Error(data.error || 'استجابة نقل المقال غير مكتملة من الخادم.');
  }
  return {
    ok: Boolean(data.ok),
    batch: data.batch,
    error: data.error,
  };
}
