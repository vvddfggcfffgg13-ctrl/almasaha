import { supabase } from '../lib/supabase';
import type {
  NewsAdminOverview,
  NewsAiConfigResponse,
  NewsConfig,
  NewsItem,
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

async function parseJson<T>(res: Response, fallbackError: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error((data as { error?: string })?.error || fallbackError);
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
  category?: string;
  country?: string;
  governorate?: string;
  q?: string;
}): Promise<PublicNewsListResponse> {
  const params = new URLSearchParams();
  if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters?.country && filters.country !== 'all') params.set('country', filters.country);
  if (filters?.governorate && filters.governorate !== 'all') {
    params.set('governorate', filters.governorate);
  }
  if (filters?.q?.trim()) params.set('q', filters.q.trim());
  const qs = params.toString();
  const res = await fetch(`/api/news${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
  return parseJson<PublicNewsListResponse>(res, 'تعذّر تحميل أخبار المساحة حالياً.');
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
export async function fetchNewsAdminOverview(): Promise<NewsAdminOverview> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/overview', { headers, cache: 'no-store' });
  return parseJson<NewsAdminOverview>(res, 'تعذّر تحميل بيانات غرفة أخبار المساحة.');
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
  sampleTitles: string[];
  error: string | null;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/sources/test', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return res.json();
}

export async function runNewsPipelineNow(opts?: {
  mode?: 'full' | 'ingest_only' | 'retry_queue';
  forceRetryAll?: boolean;
}): Promise<{
  ok: boolean;
  message: string;
  sourcesChecked: number;
  discovered: number;
  timeAccepted: number;
  rejectedOld: number;
  rejectedNoDate: number;
  processed: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  filteredOut: number;
  duplicatesSkipped: number;
  errors: number;
  cutoffDisplay?: string;
  iraqNowDisplay?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/admin/pipeline/run', {
    method: 'POST',
    headers,
    body: JSON.stringify(opts ?? { mode: 'full' }),
  });
  return parseJson(res, 'تعذّر تشغيل جلب ومعالجة الأخبار.');
}

export async function performNewsItemAction(
  itemId: string,
  action: 'publish' | 'reject' | 'archive' | 'retry_ai' | 'reprocess' | 'edit' | 'delete',
  patch?: {
    title?: string;
    summary?: string;
    category?: string;
    subcategory?: string | null;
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
 * ISOLATED NEWSROOM GEMINI AI SETTINGS (FOUNDER ONLY)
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
  model?: string;
  enabled?: boolean;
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

export async function deleteNewsAiApiKey(): Promise<NewsAiConfigResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/ai/config', {
    method: 'DELETE',
    headers,
  });
  const data = await parseJson<{ config: NewsAiConfigResponse }>(
    res,
    'تعذّر حذف مفتاح Gemini للأخبار.'
  );
  return data.config;
}

export async function testNewsAiConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string;
  requestedModel?: string;
  fallbackUsed?: boolean;
  attempts?: number;
  httpStatus?: number | null;
  keySource?: string;
  error: string | null;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news/ai/test', {
    method: 'POST',
    headers,
  });
  return res.json();
}
