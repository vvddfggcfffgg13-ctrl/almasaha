import { supabase } from '../lib/supabase';
import type { SavedCoverTemplate } from '../lib/newsCoverConfig';
import type {
  NewsAdminOverview,
  NewsAiConfigResponse,
  NewsArchiveRestoreState,
  NewsCategoryId,
  NewsConfig,
  NewsItem,
  NewsSchedulerState,
  NewsSchedulerTaskId,
} from '../lib/newsTypes';
import type { SiteControlConfig } from '../lib/siteControl';

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!supabase) {
    throw new Error('لم يتم ربط قاعدة بيانات Supabase للتحقق من جلسة المؤسس الأعلى.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('يرجى تسجيل الدخول بحساب المؤسس الأعلى أولاً.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  timeoutMsg: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new Error(timeoutMsg);
    }
    throw new Error('تعذّر الاتصال بالخادم (خطأ شبكة أو انقطاع مؤقت).');
  } finally {
    clearTimeout(timer);
  }
}

function safeDiagPath(url: string): string {
  try {
    return new URL(url, window.location.origin).pathname;
  } catch {
    return (url || '').split('?')[0].slice(0, 120);
  }
}

async function parseJson<T>(res: Response, fallbackError: string): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const diagPath = safeDiagPath(res.url || '');
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (readErr) {
    const readMsg = readErr instanceof Error ? readErr.message : String(readErr);
    console.error('[news-api] response body read failed', {
      path: diagPath,
      status: res.status,
      contentType: contentType || '(empty)',
      error: readMsg.slice(0, 160),
    });
    throw new Error(
      `${fallbackError} (انقطعت قراءة استجابة الخادم قبل اكتمالها — HTTP ${res.status}، نوع المحتوى: ${contentType || 'غير محدد'}).`
    );
  }

  const trimmed = rawText.trim();
  let data: (T & { ok?: boolean; error?: string }) | null = null;
  let parseErrorMsg: string | null = null;
  if (trimmed) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as T & { ok?: boolean; error?: string };
      } else {
        parseErrorMsg = 'non_object_json';
      }
    } catch (jsonErr) {
      parseErrorMsg = jsonErr instanceof Error ? jsonErr.message : 'invalid_json';
      data = null;
    }
  }

  if (!data) {
    const looksHtml =
      contentType.includes('text/html') || /^\s*<!doctype\s+html/i.test(rawText) || /^\s*<html/i.test(rawText);
    console.error('[news-api] invalid or empty response', {
      path: diagPath,
      status: res.status,
      contentType: contentType || '(empty)',
      bodyBytes: rawText.length,
      parseError: parseErrorMsg || (trimmed ? 'empty_object' : 'empty_body'),
      snippet: trimmed.slice(0, 160).replace(/\s+/g, ' '),
    });
    if (!res.ok) {
      throw new Error(
        looksHtml
          ? `${fallbackError} (أعاد الخادم صفحة HTML برمز HTTP ${res.status} — تأكد من نشر مسارات API).`
          : trimmed
          ? `${fallbackError} (رمز HTTP ${res.status}، استجابة غير بصيغة JSON — نوع المحتوى: ${contentType || 'غير محدد'}).`
          : `${fallbackError} (رمز HTTP ${res.status} مع استجابة فارغة من الخادم).`
      );
    }
    if (looksHtml) {
      throw new Error(`${fallbackError} (مسار API غير منشور أو يعيد صفحة الموقع HTML — HTTP ${res.status}).`);
    }
    if (!trimmed) {
      throw new Error(`${fallbackError} (أعاد الخادم استجابة فارغة — HTTP ${res.status}، نوع المحتوى: ${contentType || 'غير محدد'}).`);
    }
    if (parseErrorMsg === 'non_object_json') {
      throw new Error(`${fallbackError} (تنسيق JSON غير متوقع من الخادم — HTTP ${res.status}).`);
    }
    throw new Error(
      `${fallbackError} (استجابة JSON مقطوعة أو غير مكتملة — HTTP ${res.status}، الحجم: ${rawText.length} حرف، نوع المحتوى: ${contentType || 'غير محدد'}).`
    );
  }

  if (!res.ok) {
    throw new Error(data.error || `${fallbackError} (HTTP ${res.status}).`);
  }
  return data;
}

/* ============================================================================
 * SITE CONTROL
 * ============================================================================ */
export async function fetchSiteControlConfig(): Promise<SiteControlConfig> {
  const res = await fetch('/api/site-control', { cache: 'no-store' });
  const data = await parseJson<{ config: SiteControlConfig }>(
    res,
    'تعذّر تحميل إعدادات إدارة الأزرار والأقسام.'
  );
  return data.config;
}

export async function saveSiteControlConfig(config: SiteControlConfig): Promise<SiteControlConfig> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/site-control', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ config }),
  });
  const data = await parseJson<{ config: SiteControlConfig }>(
    res,
    'تعذّر حفظ إعدادات إدارة الأزرار والأقسام.'
  );
  return data.config;
}

/* ============================================================================
 * PUBLIC NEWSROOM (NO LOGIN REQUIRED)
 * ============================================================================ */
export interface PublicNewsListResponse {
  ok: boolean;
  items: NewsItem[];
  total: number;
  enabledCategories: string[];
  scopes: string[];
  lastRunAt: string | null;
  iraqNowDisplay?: string;
  cutoffDisplay?: string;
}

export async function fetchPublicNews(filters?: {
  section?: string;
  category?: string;
  country?: string;
  governorate?: string;
  q?: string;
}): Promise<PublicNewsListResponse> {
  const params = new URLSearchParams();
  if (filters?.section && filters.section !== 'all') params.set('section', filters.section);
  if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters?.country && filters.country !== 'all') params.set('country', filters.country);
  if (filters?.governorate && filters.governorate !== 'all') {
    params.set('governorate', filters.governorate);
  }
  if (filters?.q?.trim()) params.set('q', filters.q.trim());
  const qs = params.toString();
  const targetUrl = `/api/news${qs ? `?${qs}` : ''}`;
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchWithTimeout(
        targetUrl,
        { cache: 'no-store' },
        15_000,
        'انتهت مهلة تحميل أخبار المساحة. يرجى إعادة المحاولة.'
      );
      lastRes = res;
      if (res.ok || (res.status !== 502 && res.status !== 503 && res.status !== 504)) {
        return parseJson<PublicNewsListResponse>(res, 'تعذّر تحميل أخبار المساحة حالياً.');
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw err;
    }
  }
  return parseJson<PublicNewsListResponse>(lastRes!, 'تعذّر تحميل أخبار المساحة حالياً.');
}

export async function fetchPublicNewsDetail(slug: string): Promise<{
  item: NewsItem;
  related: NewsItem[];
}> {
  const res = await fetch(`/api/news/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  return parseJson<{ item: NewsItem; related: NewsItem[] }>(
    res,
    'تعذّر تحميل تفاصيل الخبر.'
  );
}

/* ============================================================================
 * NEWSROOM ADMIN (FOUNDER ONLY)
 * ============================================================================ */
function isValidNewsAdminOverview(data: unknown): data is NewsAdminOverview {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<NewsAdminOverview>;
  return (
    Boolean(obj.config && typeof obj.config === 'object') &&
    Boolean(obj.stats && typeof obj.stats === 'object') &&
    Array.isArray(obj.publishedItems) &&
    Array.isArray(obj.queueItems)
  );
}

export async function fetchNewsAdminOverview(): Promise<NewsAdminOverview> {
  const headers = await getAuthHeaders();
  const fallback = 'تعذّر تحميل بيانات غرفة أخبار المساحة.';
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchWithTimeout(
        '/api/news/admin/overview',
        { headers, cache: 'no-store' },
        25_000,
        'انتهت مهلة تحميل بيانات غرفة أخبار المساحة (تجاوز الطلب 25 ثانية).'
      );

      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt === 0) {
        await res.text().catch(() => '');
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }

      const data = await parseJson<NewsAdminOverview>(res, fallback);
      if (!isValidNewsAdminOverview(data)) {
        console.error('[news-api] overview shape mismatch', {
          hasConfig: Boolean((data as Partial<NewsAdminOverview>)?.config),
          hasStats: Boolean((data as Partial<NewsAdminOverview>)?.stats),
          publishedIsArray: Array.isArray((data as Partial<NewsAdminOverview>)?.publishedItems),
          queueIsArray: Array.isArray((data as Partial<NewsAdminOverview>)?.queueItems),
        });
        throw new Error(`${fallback} (بنية البيانات المستلمة من الخادم غير مطابقة للوحة الأخبار).`);
      }
      return data;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      const isTransientReadOrNetwork =
        msg.includes('انقطعت قراءة استجابة الخادم') ||
        msg.includes('مقطوعة أو غير مكتملة') ||
        msg.includes('خطأ شبكة أو انقطاع مؤقت');
      if (attempt === 0 && isTransientReadOrNetwork) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(fallback);
}

export async function fetchNewsAdminItem(itemId: string): Promise<NewsItem> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    `/api/news/admin/items/${encodeURIComponent(itemId)}`,
    { headers, cache: 'no-store' },
    15_000,
    'انتهت مهلة تحميل النص الكامل للخبر.'
  );
  const data = await parseJson<{ ok: boolean; item: NewsItem }>(res, 'تعذّر تحميل النص الكامل للخبر.');
  if (!data.item || typeof data.item !== 'object') {
    throw new Error('تعذّر تحميل النص الكامل للخبر (بيانات الخبر غير متوفرة في الاستجابة).');
  }
  return data.item;
}

export async function saveNewsAdminConfig(config: NewsConfig): Promise<NewsConfig> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/config', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ config }),
  });
  const data = await parseJson<{ config: NewsConfig }>(
    res,
    'تعذّر حفظ إعدادات غرفة الأخبار.'
  );
  return data.config;
}

export async function testNewsRssSource(input: {
  url: string;
  sourceId?: string;
}): Promise<{
  ok: boolean;
  feedTitle: string | null;
  itemCount: number;
  latencyMs: number;
  httpStatus?: number;
  sampleTitles: string[];
  error: string | null;
}> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    '/api/news/admin/sources/test',
    {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    },
    25_000,
    'انتهت مهلة اختبار مصدر RSS.'
  );
  return parseJson(res, 'تعذّر اختبار مصدر RSS.');
}

export async function runNewsPipelineNow(opts?: {
  mode?: 'full' | 'ingest_only' | 'process_ai' | 'retry_queue' | 'publish_ready';
  forceRetryAll?: boolean;
}): Promise<{
  ok: boolean;
  skippedLocked?: boolean;
  recoveredStaleLock?: boolean;
  message: string;
  sourcesChecked: number;
  sourcesSucceeded?: number;
  sourcesFailed?: number;
  discovered: number;
  timeAccepted: number;
  rejectedOld: number;
  rejectedNoDate: number;
  rejectedFuture?: number;
  processed: number;
  coversPrepared?: number;
  coverErrors?: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  filteredOut: number;
  duplicatesSkipped: number;
  queuedForAi?: number;
  errors: number;
  errorMessages?: string[];
  cutoffDisplay?: string;
  iraqNowDisplay?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    '/api/news/admin/pipeline/run',
    {
      method: 'POST',
      headers,
      body: JSON.stringify(opts ?? { mode: 'full' }),
    },
    95_000,
    'انتهت مهلة طلب التشغيل من المتصفح (قد تستمر الدورة في الخادم — حدّث الصفحة بعد قليل للاطلاع على النتائج).'
  );
  return parseJson(res, 'تعذّر تشغيل جلب ومعالجة الأخبار.');
}

export async function performNewsItemAction(
  itemId: string,
  action: 'publish' | 'unpublish' | 'reject' | 'archive' | 'retry_ai' | 'reprocess' | 'edit' | 'save_draft' | 'delete',
  patch?: {
    title?: string;
    subtitle?: string | null;
    summary?: string;
    body?: string;
    category?: string;
    subcategory?: string | null;
    keywords?: string[];
    authorName?: string | null;
    sourceName?: string;
    imageUrl?: string | null;
    imageAlt?: string | null;
    imageSourceName?: string | null;
    imageLicense?: string | null;
    imageIsIllustrative?: boolean;
    coverUrl?: string | null;
    coverMeta?: Record<string, unknown> | null;
    isBreaking?: boolean;
  }
): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/admin/items/${encodeURIComponent(itemId)}/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, ...(patch ?? {}) }),
  });
  await parseJson(res, 'تعذّر تنفيذ الإجراء على الخبر.');
}

export async function archiveOldNewsItems(olderThanDays: number): Promise<number> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/archive-old', {
    method: 'POST',
    headers,
    body: JSON.stringify({ olderThanDays }),
  });
  const data = await parseJson<{ archivedCount: number }>(res, 'تعذّرت أرشفة الأخبار القديمة.');
  return data.archivedCount;
}

/* ============================================================================
 * INDEPENDENT NEWS MEDIA SEARCH & COVER TEMPLATES (FOUNDER ONLY)
 * ============================================================================ */
export interface NewsMediaCandidate {
  id: string;
  url: string;
  thumbnailUrl: string;
  alt: string;
  title: string;
  sourceName: string;
  provider: string;
  license: string;
  attribution: string;
  width?: number;
  height?: number;
  isIllustrative: boolean;
}

export async function searchNewsMedia(input: {
  query: string;
  category?: string;
  limit?: number;
}): Promise<{
  ok: boolean;
  englishQuery: string;
  candidates: NewsMediaCandidate[];
  providers: Array<{ id: string; label: string; configured: boolean; count: number; note?: string }>;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/media/search', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return parseJson(res, 'تعذّر البحث عن صور للأخبار.');
}

export async function validateNewsImageUrl(url: string): Promise<{
  ok: boolean;
  url: string;
  contentType: string | null;
  error: string | null;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/media/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ url }),
  });
  return res.json();
}

export async function runNewsMediaBackfillNow(opts?: {
  limit?: number;
  force?: boolean;
}): Promise<{
  ok: boolean;
  checked: number;
  imagesAdded: number;
  videosAdded: number;
  galleryAdded: number;
  noMatch: number;
  message: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/media/backfill', {
    method: 'POST',
    headers,
    body: JSON.stringify(opts ?? { limit: 8 }),
  });
  return parseJson(res, 'تعذّر استكمال الوسائط الناقصة للأخبار المنشورة.');
}

export async function rediscoverRejectedPoliticalNews(opts?: {
  limit?: number;
}): Promise<{
  ok: boolean;
  checked: number;
  rediscovered: number;
  queuedPendingAi: number;
  queuedReview: number;
  alreadyPublished: number;
  expired: number;
  blockedByCoverage: number;
  unreachable: number;
  message: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/pipeline/rediscover', {
    method: 'POST',
    headers,
    body: JSON.stringify(opts ?? { limit: 15 }),
  });
  return parseJson(res, 'تعذّرت إعادة اكتشاف الأخبار السياسية المرفوضة سابقاً.');
}

export async function fetchCoverTemplates(): Promise<SavedCoverTemplate[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/covers/templates', { headers, cache: 'no-store' });
  const data = await parseJson<{ templates: SavedCoverTemplate[] }>(
    res,
    'تعذّر تحميل قوالب الأغلفة المحفوظة.'
  );
  return data.templates ?? [];
}

export async function saveCoverTemplate(
  name: string,
  settings: SavedCoverTemplate['settings']
): Promise<SavedCoverTemplate[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/covers/templates', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name, settings }),
  });
  const data = await parseJson<{ templates: SavedCoverTemplate[] }>(
    res,
    'تعذّر حفظ قالب الغلاف.'
  );
  return data.templates ?? [];
}

export async function deleteCoverTemplate(id: string): Promise<SavedCoverTemplate[]> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/admin/covers/templates?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await parseJson<{ templates: SavedCoverTemplate[] }>(
    res,
    'تعذّر حذف قالب الغلاف.'
  );
  return data.templates ?? [];
}

/* ============================================================================
 * ISOLATED NEWSROOM MULTI-KEY GEMINI AI SETTINGS (FOUNDER ONLY)
 * ============================================================================ */
export async function fetchNewsAiConfig(): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/ai/config', { headers, cache: 'no-store' });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر تحميل إعدادات Gemini للأخبار.'
  );
  return data.config;
}

export async function saveNewsAiSettings(input: {
  apiKey?: string;
  label?: string;
  model?: string;
  enabled?: boolean;
  autoFailoverEnabled?: boolean;
  preferPrimary?: boolean;
}): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/ai/config', {
    method: 'PUT',
    headers,
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر حفظ إعدادات Gemini للأخبار.'
  );
  return data.config;
}

export async function addNewsAiKey(input: {
  label: string;
  apiKey: string;
  makePrimary?: boolean;
}): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    '/api/news/ai/keys',
    {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    },
    25_000,
    'انتهت مهلة حفظ مفتاح Gemini على الخادم.'
  );
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر إضافة مفتاح Gemini الجديد.'
  );
  return data.config;
}

export async function updateNewsAiKey(
  keyId: string,
  input: { label?: string; enabled?: boolean; apiKey?: string }
): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/ai/keys/${encodeURIComponent(keyId)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر تحديث المفتاح.'
  );
  return data.config;
}

export async function deleteNewsAiKeyById(keyId: string): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/ai/keys/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر حذف المفتاح.'
  );
  return data.config;
}

export async function setPrimaryNewsAiKey(keyId: string): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/ai/keys/${encodeURIComponent(keyId)}/primary`, {
    method: 'POST',
    headers,
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر تعيين المفتاح الأساسي.'
  );
  return data.config;
}

export async function reorderNewsAiKeys(orderedIds: string[]): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/ai/keys/order', {
    method: 'POST',
    headers,
    body: JSON.stringify({ orderedIds }),
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر إعادة ترتيب المفاتيح.'
  );
  return data.config;
}

export async function deleteNewsAiApiKey(): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/ai/config', {
    method: 'DELETE',
    headers,
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر حذف مفاتيح Gemini للأخبار.'
  );
  return data.config;
}

export async function testNewsAiKey(keyId: string): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string;
  httpStatus?: number | null;
  error: string | null;
  config?: NewsAiConfigResponse;
}> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    `/api/news/ai/keys/${encodeURIComponent(keyId)}/test`,
    {
      method: 'POST',
      headers,
    },
    35_000,
    'انتهت مهلة اختبار مفتاح Gemini.'
  );
  return parseJson(res, 'تعذّر اختبار مفتاح Gemini.');
}

export async function testNewsAiConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string;
  requestedModel?: string;
  fallbackUsed?: boolean;
  keyFailoverUsed?: boolean;
  usedKeyLabel?: string | null;
  usedKeyMasked?: string | null;
  attempts?: number;
  httpStatus?: number | null;
  keySource?: string;
  error: string | null;
  config?: NewsAiConfigResponse;
}> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    '/api/news/ai/test',
    {
      method: 'POST',
      headers,
    },
    45_000,
    'انتهت مهلة اختبار سلسلة مفاتيح Gemini.'
  );
  return parseJson(res, 'تعذّر اختبار اتصال Gemini للأخبار.');
}

/* ============================================================================
 * ARCHIVE MEDIA RESTORATION, DECOUPLED QUEUES, HEALTH & SCHEDULERS (FOUNDER)
 * ============================================================================ */
export async function fetchNewsArchiveRestoreStatus(): Promise<{
  ok: boolean;
  state: NewsArchiveRestoreState;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/media/restore-archive', { headers, cache: 'no-store' });
  return parseJson(res, 'تعذّر قراءة حالة استعادة صور الأرشيف.');
}

export async function triggerNewsArchiveRestore(body: {
  action: 'run' | 'pause' | 'resume' | 'configure' | 'reset' | 'health_check';
  batchSize?: number;
  force?: boolean;
  autoEnabled?: boolean;
  intervalMinutes?: number;
}): Promise<{
  ok: boolean;
  state?: NewsArchiveRestoreState;
  checked?: number;
  restored?: number;
  sanitized?: number;
  unmatched?: number;
  failed?: number;
  remaining?: number;
  broken?: number;
  message?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/media/restore-archive', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return parseJson(res, 'تعذّر تنفيذ مهمة استعادة صور الأرشيف.');
}

export async function fetchNewsQueues(): Promise<{
  ok: boolean;
  counts: {
    pendingFresh: number;
    retryQueue: number;
    failedJobs: number;
    publicationReady: number;
    review: number;
  };
  queues: {
    pendingFresh: NewsItem[];
    retryQueue: NewsItem[];
    failedJobs: NewsItem[];
    publicationReady: NewsItem[];
  };
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/queues', { headers, cache: 'no-store' });
  return parseJson(res, 'تعذّر تحميل طوابير غرفة الأخبار.');
}

export async function performNewsQueueAction(
  action: 'requeue_failed' | 'run_process_ai' | 'run_retry_queue' | 'publish_ready' | 'recover_stuck'
): Promise<{
  ok: boolean;
  requeued?: number;
  recovered?: number;
  startedCount?: number;
  processed?: number;
  errors?: number;
  errorMessages?: string[];
  cloudflareProcessed?: number;
  geminiProcessed?: number;
  recoveredStuck?: number;
  skippedLocked?: boolean;
  lockUnavailable?: boolean;
  durationMs?: number;
  published?: number;
  sentToReview?: number;
  pendingAi?: number;
  message?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(
    '/api/news/admin/queues',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ action }),
    },
    45_000,
    'انتهت مهلة طلب معالجة الطابور (تم حفظ ما اكتمل على الخادم — حدّث الصفحة للتحقق).'
  );
  return parseJson(res, 'تعذّر تنفيذ إجراء الطابور.');
}

export async function fetchNewsHealth(): Promise<{
  ok: boolean;
  checkedAt: string;
  engine: {
    enabled: boolean;
    autoPublishEnabled: boolean;
    serverSchedulerEnabled: boolean;
    intervalMinutes: number;
    locked: boolean;
    lastRunAt: string | null;
  };
  sources: { total: number; active: number; ok: number; error: number; cooldown: number };
  gemini: {
    enabled: boolean;
    hasKey: boolean;
    storageBackend: string;
    lastTestStatus: string;
    lastTestError: string | null;
    activeKeys: number;
    invalidKeys: number;
    cooldownKeys: number;
  };
  queues: {
    pendingFresh: number;
    retryQueue: number;
    failedJobs: number;
    publicationReady: number;
    review: number;
  };
  archiveRestore: NewsArchiveRestoreState;
  schedulers: NewsSchedulerState;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/health', { headers, cache: 'no-store' });
  return parseJson(res, 'تعذّر فحص صحة غرفة الأخبار.');
}

export async function fetchNewsSchedulers(): Promise<{
  ok: boolean;
  schedulers: NewsSchedulerState;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/schedulers', { headers, cache: 'no-store' });
  return parseJson(res, 'تعذّر قراءة الجداول المستقلة لغرفة الأخبار.');
}

export async function updateNewsSchedulerTask(input: {
  taskId: NewsSchedulerTaskId;
  enabled?: boolean;
  intervalMinutes?: number;
}): Promise<{
  ok: boolean;
  schedulers: NewsSchedulerState;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/schedulers', {
    method: 'PUT',
    headers,
    body: JSON.stringify(input),
  });
  return parseJson(res, 'تعذّر تحديث إعدادات المهمة المجدولة.');
}

export interface ScannedOldCoverItem {
  id: string;
  title: string;
  category: NewsCategoryId;
  status: string;
  reason: string;
  coverUrl: string | null;
  previousCoverUrl: string | null;
  imageUrl: string | null;
  coverPrepared: boolean;
  coverRestoredAt: string | null;
}

export async function handoffNewsItemToDraft(itemId: string): Promise<{
  ok: boolean;
  articleId?: string;
  slug?: string;
  retryable?: boolean;
  error?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/admin/items/${encodeURIComponent(itemId)}/handoff`, {
    method: 'POST',
    headers,
  });
  return parseJson(res, 'تعذّر نقل الخبر إلى المسودات الاعتيادية.');
}

export async function scanOldNewsCovers(): Promise<{
  ok: boolean;
  totalScanned: number;
  affectedCount: number;
  items: ScannedOldCoverItem[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/covers/scan', { headers, cache: 'no-store' });
  return parseJson(res, 'تعذّر فحص الأغلفة القديمة.');
}

export async function saveRestoredNewsCover(
  itemId: string,
  coverDataUrl: string
): Promise<{ ok: boolean; error?: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/admin/items/${encodeURIComponent(itemId)}/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'edit',
      coverUrl: coverDataUrl,
      isRestore: true,
    }),
  });
  return parseJson(res, 'تعذّر حفظ الغلاف المستعاد.');
}

export async function revertPreviousNewsCover(
  itemId: string
): Promise<{ ok: boolean; error?: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/news/admin/items/${encodeURIComponent(itemId)}/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'edit',
      restorePreviousCover: true,
    }),
  });
  return parseJson(res, 'تعذّر التراجع إلى الغلاف السابق.');
}

