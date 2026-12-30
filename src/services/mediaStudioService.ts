/**
 * Client service for Founder-only Global Image Search, AI Image Generation,
 * and Media & Rights Library endpoints. Sends verified Supabase Bearer token.
 */

import { supabase } from '../lib/supabase';
import type {
  AiImageConfigStatus,
  AiImageGenerationRequest,
  AiImageGenerationResponse,
  FounderMediaLibraryItem,
  GlobalImageProviderStatus,
  GlobalImageProviderTestResponse,
  GlobalImageSearchRequest,
  GlobalImageSearchResponse,
  ImageAdjustments,
} from '../lib/mediaStudioTypes';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status === 405) {
      throw new Error('HTTP 405 — نقطة نهاية API غير مهيّأة على الخادم لهذه الطريقة.');
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} — تعذّر الاتصال بواجهة الخدمة.`);
    }
    throw new Error('أعاد الخادم صفحة غير متوقعة بدلاً من بيانات JSON. تحقّق من نشر دوال /api/media.');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && !data?.error) {
    throw new Error(res.status === 405 ? 'HTTP 405 — طريقة الطلب غير مدعومة.' : `HTTP ${res.status}`);
  }
  return data;
}

export async function fetchGlobalMediaProviders(): Promise<GlobalImageProviderStatus[]> {
  const res = await fetch('/api/media/global/providers', {
    method: 'GET',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{ ok: boolean; providers?: GlobalImageProviderStatus[]; error?: string }>(res);
  if (!res.ok) throw new Error(data.error || 'تعذّر تحميل مصادر الصور.');
  return data.providers || [];
}

export async function testGlobalMediaProviders(
  query?: string
): Promise<GlobalImageProviderTestResponse> {
  const res = await fetch('/api/media/global/test', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ query: query?.trim() || undefined }),
  });
  const data = await parseJson<GlobalImageProviderTestResponse & { error?: string }>(res);
  if (!res.ok) throw new Error(data.error || 'تعذّر اختبار مصادر الصور.');
  return data;
}

export async function searchGlobalImages(
  payload: GlobalImageSearchRequest
): Promise<GlobalImageSearchResponse> {
  const res = await fetch('/api/media/global/search', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<GlobalImageSearchResponse & { error?: string }>(res);
  if (!res.ok) throw new Error(data.error || 'تعذّر البحث عن الصور.');
  return data;
}

export async function fetchAiImageConfig(): Promise<AiImageConfigStatus> {
  const res = await fetch('/api/media/ai/config', {
    method: 'GET',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<AiImageConfigStatus & { ok: boolean; error?: string }>(res);
  if (!res.ok) throw new Error(data.error || 'تعذّر قراءة إعدادات توليد الصور.');
  return data;
}

export async function generateAiImages(
  payload: AiImageGenerationRequest
): Promise<AiImageGenerationResponse> {
  const res = await fetch('/api/media/ai/generate', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson<AiImageGenerationResponse>(res);
}

export async function fetchFounderMediaLibrary(): Promise<FounderMediaLibraryItem[]> {
  const res = await fetch('/api/media/library', {
    method: 'GET',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{ ok: boolean; items?: FounderMediaLibraryItem[]; error?: string }>(res);
  if (!res.ok) throw new Error(data.error || 'تعذّر تحميل مكتبة الصور.');
  return data.items || [];
}

export async function saveToFounderMediaLibrary(
  payload: Omit<FounderMediaLibraryItem, 'id' | 'versions' | 'createdAt' | 'updatedAt' | 'currentUrl'> & {
    currentUrl?: string;
  }
): Promise<FounderMediaLibraryItem> {
  const res = await fetch('/api/media/library', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok: boolean; item?: FounderMediaLibraryItem; error?: string }>(res);
  if (!res.ok || !data.item) throw new Error(data.error || 'تعذّر حفظ الصورة في المكتبة.');
  return data.item;
}

export async function addMediaLibraryEditedVersion(
  itemId: string,
  payload: {
    label: string;
    url: string;
    width?: number;
    height?: number;
    adjustments?: ImageAdjustments;
    approve?: boolean;
  }
): Promise<FounderMediaLibraryItem> {
  const res = await fetch(`/api/media/library/${encodeURIComponent(itemId)}`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok: boolean; item?: FounderMediaLibraryItem; error?: string }>(res);
  if (!res.ok || !data.item) throw new Error(data.error || 'تعذّر حفظ النسخة المعدّلة.');
  return data.item;
}

export async function updateMediaLibraryRecord(
  itemId: string,
  patch: Partial<FounderMediaLibraryItem> & { revertToVersionId?: string }
): Promise<FounderMediaLibraryItem> {
  const res = await fetch(`/api/media/library/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ ok: boolean; item?: FounderMediaLibraryItem; error?: string }>(res);
  if (!res.ok || !data.item) throw new Error(data.error || 'تعذّر تحديث بيانات الصورة.');
  return data.item;
}

export async function deleteMediaLibraryRecord(itemId: string): Promise<void> {
  const res = await fetch(`/api/media/library/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
  });
  if (!res.ok) throw new Error('تعذّر حذف الصورة من المكتبة.');
}

export interface MediaImportPayload {
  mode: 'pinterest_pin' | 'direct_url' | 'manual_upload';
  url?: string;
  pinUrl?: string;
  title?: string;
  description?: string;
  attributionText?: string;
  license?: string;
  rightsCategory?: FounderMediaLibraryItem['rightsCategory'];
  fileName?: string;
  dataBase64?: string;
  mimeType?: string;
}

export interface MediaImportResponse {
  ok: boolean;
  duplicate?: boolean;
  contentHash?: string;
  storageBucket?: string;
  storagePath?: string;
  publicUrl?: string;
  verifiedReadable?: boolean;
  bytes?: number;
  mimeType?: string;
  provider?: string;
  sourcePageUrl?: string;
  rightsWarning?: string;
  item?: FounderMediaLibraryItem;
  errorCode?: string;
  error?: string;
  fallbackSuggestion?: string;
}

export async function importMediaImage(payload: MediaImportPayload): Promise<MediaImportResponse> {
  const res = await fetch('/api/media/import', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson<MediaImportResponse>(res);
}
