/**
 * Client service for ALMASAHA's independent Poets Encyclopedia (`الشعراء`).
 */

import { supabase } from '../lib/supabase';
import type {
  ExternalPoemCandidate,
  ExternalPoetCandidate,
  PoemImportBatch,
  PoetImportBatch,
  PoetRecord,
  PoetStatus,
  RightsStatus,
} from '../lib/poetsConfig';

export interface PoetsSchemaDiagnostics {
  configured: boolean;
  ready: boolean;
  missingTables: string[];
  missingColumns: string[];
  messageAr: string;
  migrationFile: string;
}

export interface AldiwanProbeStatus {
  source: 'aldiwan';
  referenceUrl: string;
  accessStatus: 'accessible' | 'blocked_by_cloudflare' | 'rate_limited' | 'unreachable';
  httpStatus: number | null;
  checkedAt: string;
  messageAr: string;
}

export interface PublishedPoemItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  poetry_type: string | null;
  published_at: string | null;
  cover_image_url: string | null;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function parseJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new Error(res.ok ? fallbackMsg : `HTTP ${res.status} — ${fallbackMsg}`);
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status} — ${fallbackMsg}`);
  }
  return data;
}

/* ==================== PUBLIC ==================== */

export async function fetchPublicPoets(filters?: {
  q?: string;
  era?: string;
  country?: string;
  school?: string;
}): Promise<{ poets: PoetRecord[]; schemaReady: boolean }> {
  const params = new URLSearchParams();
  if (filters?.q) params.set('q', filters.q);
  if (filters?.era && filters.era !== 'all') params.set('era', filters.era);
  if (filters?.country && filters.country !== 'all') params.set('country', filters.country);
  if (filters?.school && filters.school !== 'all') params.set('school', filters.school);
  const res = await fetch(`/api/poets?${params.toString()}`, { cache: 'no-store' });
  const data = await parseJson<{ ok: boolean; poets: PoetRecord[]; schemaReady: boolean }>(
    res,
    'تعذّر تحميل موسوعة الشعراء.'
  );
  return { poets: data.poets || [], schemaReady: data.schemaReady !== false };
}

export async function fetchPublicPoetDetail(slug: string): Promise<{
  poet: PoetRecord;
  poems: PublishedPoemItem[];
  publishedWorks: Array<{
    id: string;
    title: string;
    work_type: string;
    year_info: string;
    short_description: string;
    language: string;
  }>;
}> {
  const res = await fetch(`/api/poets/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  const data = await parseJson<{
    ok: boolean;
    poet: PoetRecord;
    poems: PublishedPoemItem[];
    publishedWorks?: Array<{
      id: string;
      title: string;
      work_type: string;
      year_info: string;
      short_description: string;
      language: string;
    }>;
  }>(
    res,
    'تعذّر تحميل صفحة الشاعر.'
  );
  return {
    poet: data.poet,
    poems: data.poems || [],
    publishedWorks: Array.isArray(data.publishedWorks) ? data.publishedWorks : [],
  };
}

/* ==================== STAFF ==================== */

export async function fetchPoetsSourceStatus(): Promise<{
  aldiwan: AldiwanProbeStatus;
  schema?: PoetsSchemaDiagnostics;
  alternatives: Array<{ id: string; label: string; license: string; status: string }>;
}> {
  const res = await fetch('/api/poets/status', { headers: await getAuthHeaders(), cache: 'no-store' });
  return parseJson(res, 'تعذّر فحص حالة مصادر الشعراء.');
}

export async function searchExternalPoets(
  query: string,
  source: 'aldiwan' | 'wikipedia_ar' = 'wikipedia_ar'
): Promise<{
  selectedSource?: 'aldiwan' | 'wikipedia_ar';
  aldiwanProbe: AldiwanProbeStatus | null;
  candidates: Array<
    ExternalPoetCandidate & {
      duplicateMatch?: { exact: boolean; score: number; poet: { id: string; full_name: string; slug: string } } | null;
    }
  >;
  wikipediaError?: string;
  noExactMatchMessage?: string;
}> {
  const res = await fetch('/api/poets/search', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ query, source }),
  });
  return parseJson(res, 'تعذّر البحث عن الشاعر.');
}

export async function previewImportedPoem(payload: {
  title: string;
  poetName: string;
  rawText: string;
  era?: string;
  meter?: string;
  theme?: string;
  sourceUrl?: string;
  deathYearGregorian?: number | null;
  rightsStatus?: string | null;
  explicitLicense?: string | null;
}): Promise<ExternalPoemCandidate> {
  const res = await fetch('/api/poets/poems/preview', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok: boolean; candidate: ExternalPoemCandidate }>(
    res,
    'تعذّرت معاينة القصيدة.'
  );
  return data.candidate;
}

export async function fetchStaffPoets(): Promise<{
  poets: PoetRecord[];
  migrationRequired?: boolean;
  schema?: PoetsSchemaDiagnostics;
}> {
  const res = await fetch('/api/poets/manage', { headers: await getAuthHeaders(), cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data?.migrationRequired) {
      return { poets: [], migrationRequired: true, schema: data.schema };
    }
    throw new Error(data?.error || 'تعذّر تحميل سجل الشعراء.');
  }
  return {
    poets: Array.isArray(data.poets) ? data.poets : [],
    migrationRequired: false,
    schema: data.schema,
  };
}

export async function createPoet(payload: {
  full_name: string;
  english_name?: string;
  slug?: string;
  short_bio?: string;
  literary_biography?: string;
  era?: string;
  country?: string;
  birth_info?: string;
  death_info?: string;
  poetic_school?: string;
  notable_works?: string[];
  extra_info?: Record<string, string>;
  avatar_url?: string | null;
  status?: PoetStatus;
  source_name?: string | null;
  source_url?: string | null;
  source_ref?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  verified?: boolean;
  forceDuplicate?: boolean;
}): Promise<PoetRecord> {
  const res = await fetch('/api/poets/manage', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok: boolean; poet: PoetRecord }>(res, 'تعذّر حفظ الشاعر.');
  return data.poet;
}

export async function updatePoet(
  id: string,
  patch: Partial<PoetRecord>
): Promise<PoetRecord> {
  const res = await fetch(`/api/poets/manage/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ ok: boolean; poet: PoetRecord }>(res, 'تعذّر تحديث ملف الشاعر.');
  return data.poet;
}

export async function deletePoet(id: string): Promise<void> {
  const res = await fetch(`/api/poets/manage/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
  });
  await parseJson(res, 'تعذّر حذف ملف الشاعر.');
}

export async function fetchPoetBatches(): Promise<PoetImportBatch[]> {
  const res = await fetch('/api/poets/batches', { headers: await getAuthHeaders(), cache: 'no-store' });
  const data = await parseJson<{ ok: boolean; batches: PoetImportBatch[] }>(res, 'تعذّر تحميل دفعات الاستيراد.');
  return data.batches || [];
}

export async function createPoetBatch(payload: {
  query: string;
  source: string;
  items: Array<Record<string, unknown>>;
}): Promise<PoetImportBatch> {
  const res = await fetch('/api/poets/batches', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok: boolean; batch: PoetImportBatch }>(res, 'تعذّر إنشاء دفعة الاستيراد.');
  return data.batch;
}

export async function stepPoetBatch(
  batchId: string,
  options?: { stepSize?: number; action?: 'step' | 'pause' }
): Promise<PoetImportBatch> {
  const res = await fetch(`/api/poets/batches/${encodeURIComponent(batchId)}/step`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(options || { stepSize: 5 }),
  });
  const data = await parseJson<{ ok: boolean; batch: PoetImportBatch }>(res, 'تعذّر متابعة دفعة الاستيراد.');
  return data.batch;
}

/* ==================== POEM IMPORT BATCHES ==================== */

export async function fetchPoemBatches(): Promise<{ batches: PoemImportBatch[]; migrationRequired?: boolean }> {
  const res = await fetch('/api/poets/poem-batches', { headers: await getAuthHeaders(), cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data?.migrationRequired) return { batches: [], migrationRequired: true };
    throw new Error(data?.error || 'تعذّر تحميل دفعات استيراد القصائد.');
  }
  return { batches: Array.isArray(data.batches) ? data.batches : [], migrationRequired: false };
}

export async function createPoemBatch(payload: {
  query: string;
  source: string;
  batchSize: number;
  filters?: Record<string, string>;
  items: Array<Record<string, unknown>>;
}): Promise<PoemImportBatch> {
  const res = await fetch('/api/poets/poem-batches', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok: boolean; batch: PoemImportBatch }>(res, 'تعذّر إنشاء دفعة استيراد القصائد.');
  return data.batch;
}

export async function stepPoemBatch(
  batchId: string,
  options?: { stepSize?: number; action?: 'step' | 'pause' | 'import_item'; itemIndex?: number }
): Promise<PoemImportBatch> {
  const res = await fetch(`/api/poets/poem-batches/${encodeURIComponent(batchId)}/step`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(options || { stepSize: 5 }),
  });
  const data = await parseJson<{ ok: boolean; batch: PoemImportBatch }>(res, 'تعذّر متابعة دفعة القصائد.');
  return data.batch;
}

export async function relinkPoemsToPoets(): Promise<{
  ok: boolean;
  scanned: number;
  linked: number;
  ambiguous: number;
  unmatched: number;
  links: Array<{ articleId: string; title: string; poetId: string; poetName: string }>;
}> {
  const res = await fetch('/api/poets/relink-poems', {
    method: 'POST',
    headers: await getAuthHeaders(),
  });
  return parseJson(res, 'تعذّر فحص وربط القصائد بالشعراء.');
}
