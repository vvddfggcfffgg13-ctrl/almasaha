/**
 * Client service for Founder-only ALMASAHA AI Editorial Production Studio.
 */

import { supabase } from '../lib/supabase';
import type {
  DuplicateCheckResult,
  EditorialStudioBatch,
  EditorialStudioDomain,
  EditorialStudioSchedule,
  EditorialStudioSettings,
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

export interface StudioOverviewResponse {
  ok: boolean;
  settings: EditorialStudioSettings;
  batches: EditorialStudioBatch[];
  schedules: EditorialStudioSchedule[];
  locked: boolean;
  schedulerRunning: boolean;
}

export async function fetchStudioOverview(): Promise<StudioOverviewResponse> {
  const res = await fetch('/api/editorial-studio/overview', {
    method: 'GET',
    headers: await getAuthHeaders(),
  });
  const data = (await res.json()) as StudioOverviewResponse & { error?: string };
  if (!res.ok) throw new Error(data.error || 'تعذّر تحميل استوديو الإنتاج التحريري.');
  return data;
}

export async function saveStudioSettings(
  settings: Partial<EditorialStudioSettings>
): Promise<EditorialStudioSettings> {
  const res = await fetch('/api/editorial-studio/config', {
    method: 'PUT',
    headers: await getAuthHeaders(),
    body: JSON.stringify(settings),
  });
  const data = (await res.json()) as { ok: boolean; settings?: EditorialStudioSettings; error?: string };
  if (!res.ok || !data.settings) throw new Error(data.error || 'تعذّر حفظ إعدادات الاستوديو.');
  return data.settings;
}

export async function checkStudioDuplicate(
  title: string,
  summary = ''
): Promise<DuplicateCheckResult> {
  const res = await fetch('/api/editorial-studio/check-duplicates', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ title, summary }),
  });
  const data = (await res.json()) as { ok: boolean; result?: DuplicateCheckResult; error?: string };
  if (!res.ok || !data.result) throw new Error(data.error || 'تعذّر فحص التكرار.');
  return data.result;
}

export async function createStudioBatch(payload: {
  requestText: string;
  count: number;
  domains: EditorialStudioDomain[];
  minWordCount: number;
}): Promise<EditorialStudioBatch> {
  const res = await fetch('/api/editorial-studio/batches', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok: boolean; batch?: EditorialStudioBatch; error?: string };
  if (!res.ok || !data.batch) throw new Error(data.error || 'تعذّر إنشاء الدفعة التحريرية.');
  return data.batch;
}

export async function runStudioBatch(batchId: string): Promise<EditorialStudioBatch> {
  const res = await fetch(`/api/editorial-studio/batches/${encodeURIComponent(batchId)}/run`, {
    method: 'POST',
    headers: await getAuthHeaders(),
  });
  const data = (await res.json()) as { ok: boolean; batch?: EditorialStudioBatch; error?: string };
  if (!res.ok || !data.batch) throw new Error(data.error || 'تعذّر تشغيل الدفعة.');
  return data.batch;
}

export async function runStudioBatchItemAction(
  batchId: string,
  itemId: string,
  payload: {
    action: 'generate' | 'regenerate' | 'exclude' | 'restore' | 'set_image' | 'set_cover' | 'edit';
    imageUrl?: string;
    imageRightsStatus?: string;
    savedCoverUrl?: string;
    title?: string;
    summary?: string;
  }
): Promise<EditorialStudioBatch> {
  const res = await fetch(
    `/api/editorial-studio/batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(itemId)}/action`,
    {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    }
  );
  const data = (await res.json()) as { ok: boolean; batch?: EditorialStudioBatch; error?: string };
  if (!res.ok || !data.batch) throw new Error(data.error || 'تعذّر تنفيذ الإجراء.');
  return data.batch;
}

export async function saveStudioSchedule(
  payload: Partial<EditorialStudioSchedule>,
  isUpdate = false
): Promise<EditorialStudioSchedule> {
  const res = await fetch('/api/editorial-studio/schedules', {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok: boolean; schedule?: EditorialStudioSchedule; error?: string };
  if (!res.ok || !data.schedule) throw new Error(data.error || 'تعذّر حفظ الجدول.');
  return data.schedule;
}

export async function deleteStudioSchedule(id: string): Promise<void> {
  const res = await fetch(`/api/editorial-studio/schedules?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
  });
  if (!res.ok) throw new Error('تعذّر حذف الجدول.');
}
