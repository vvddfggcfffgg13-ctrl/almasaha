/**
 * Client API service for ALMASAHA's unified Figures Encyclopedia (`الشخصيات`),
 * bulk auto-discovery/import jobs, manual smart search, unified poet <-> figure
 * identity reconciliation, and Smart Real-Image Portrait Engine.
 */

import { supabase } from '../lib/supabase';
import type {
  DiscoveredEncyclopediaCandidate,
  EncyclopediaImportJob,
  EncyclopediaJobType,
  EncyclopediaStats,
  FigureCategoryId,
  FigureOriginScope,
  FigureRecord,
  FigureReference,
  FigureWorkItem,
  PortraitCandidate,
  PortraitStatus,
} from '../lib/figuresConfig';
import type { PoetStatus, RightsStatus } from '../lib/poetsConfig';

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!supabase) {
    return { 'Content-Type': 'application/json' };
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return {} as T;
  }
}

export interface LinkedFigureArticle {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  kind: string;
  published_at: string | null;
  cover_image_url: string | null;
}

export interface LinkedFigurePoem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  poetry_type: string | null;
  published_at: string | null;
  cover_image_url: string | null;
}

export interface EncyclopediaSchemaInfo {
  configured: boolean;
  ready: boolean;
  missingTables: string[];
  migrationFile: string;
  messageAr: string;
}

/* ==================== PUBLIC ==================== */

export async function fetchPublicFigures(filters: {
  q?: string;
  scope?: string;
  category?: string;
  country?: string;
  period?: string;
  sort?: 'alpha' | 'recent';
  limit?: number;
} = {}): Promise<{ ok: boolean; figures: FigureRecord[]; schemaReady?: boolean; error?: string; migrationRequired?: boolean }> {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.scope && filters.scope !== 'all') params.set('scope', filters.scope);
  if (filters.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters.country && filters.country !== 'all') params.set('country', filters.country);
  if (filters.period && filters.period !== 'all') params.set('period', filters.period);
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.limit) params.set('limit', String(filters.limit));

  const res = await fetch(`/api/figures?${params.toString()}`);
  const data = await parseJson<{
    ok?: boolean;
    figures?: FigureRecord[];
    schemaReady?: boolean;
    error?: string;
    migrationRequired?: boolean;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    figures: Array.isArray(data.figures) ? data.figures : [],
    schemaReady: data.schemaReady,
    error: data.error,
    migrationRequired: data.migrationRequired,
  };
}

export async function fetchPublicFigureBySlug(slug: string): Promise<{
  ok: boolean;
  figure?: FigureRecord;
  articles: LinkedFigureArticle[];
  poems: LinkedFigurePoem[];
  linkedPoet: { id: string; slug: string; full_name: string } | null;
  error?: string;
}> {
  const res = await fetch(`/api/figures/${encodeURIComponent(slug)}`);
  const data = await parseJson<{
    ok?: boolean;
    figure?: FigureRecord;
    articles?: LinkedFigureArticle[];
    poems?: LinkedFigurePoem[];
    linkedPoet?: { id: string; slug: string; full_name: string } | null;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok && data.figure),
    figure: data.figure,
    articles: Array.isArray(data.articles) ? data.articles : [],
    poems: Array.isArray(data.poems) ? data.poems : [],
    linkedPoet: data.linkedPoet || null,
    error: data.error,
  };
}

/* ==================== STAFF ==================== */

export async function fetchEncyclopediaStats(): Promise<{
  ok: boolean;
  stats?: EncyclopediaStats;
  schema?: EncyclopediaSchemaInfo;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/stats', { headers: await getAuthHeaders() });
  const data = await parseJson<{ ok?: boolean; stats?: EncyclopediaStats; schema?: EncyclopediaSchemaInfo; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), stats: data.stats, schema: data.schema, error: data.error };
}

export async function fetchStaffFigures(): Promise<{
  ok: boolean;
  figures: FigureRecord[];
  schema?: EncyclopediaSchemaInfo;
  migrationRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/figures/manage', { headers: await getAuthHeaders() });
  const data = await parseJson<{
    ok?: boolean;
    figures?: FigureRecord[];
    schema?: EncyclopediaSchemaInfo;
    migrationRequired?: boolean;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    figures: Array.isArray(data.figures) ? data.figures : [],
    schema: data.schema,
    migrationRequired: data.migrationRequired,
    error: data.error,
  };
}

export interface SaveFigurePayload {
  full_name: string;
  english_name?: string;
  aliases?: string[];
  slug?: string;
  origin_scope?: FigureOriginScope;
  categories?: FigureCategoryId[];
  primary_role?: string;
  nationality?: string;
  birth_place?: string;
  birth_info?: string;
  death_info?: string;
  short_bio?: string;
  biography?: string;
  early_life?: string;
  career?: string;
  milestones?: string[];
  achievements?: string[];
  awards?: string[];
  works?: FigureWorkItem[];
  references_list?: FigureReference[];
  avatar_url?: string | null;
  portrait_status?: PortraitStatus;
  portrait_source_name?: string | null;
  portrait_source_url?: string | null;
  portrait_license?: string | null;
  portrait_library_id?: string | null;
  poet_id?: string | null;
  status?: PoetStatus;
  source_name?: string | null;
  source_url?: string | null;
  source_ref?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  confidence_score?: number;
  verified?: boolean;
  forceDuplicate?: boolean;
}

export async function createStaffFigure(payload: SaveFigurePayload): Promise<{
  ok: boolean;
  figure?: FigureRecord;
  linkedToExistingPoet?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/figures/manage', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok?: boolean; figure?: FigureRecord; linkedToExistingPoet?: boolean; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), figure: data.figure, linkedToExistingPoet: data.linkedToExistingPoet, error: data.error };
}

export async function updateStaffFigure(id: string, patch: Partial<SaveFigurePayload>): Promise<{
  ok: boolean;
  figure?: FigureRecord;
  error?: string;
}> {
  const res = await fetch(`/api/figures/manage/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ ok?: boolean; figure?: FigureRecord; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), figure: data.figure, error: data.error };
}

export async function deleteStaffFigure(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/figures/manage/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{ ok?: boolean; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), error: data.error };
}

export async function discoverEncyclopedia(params: {
  entityType: 'poet' | 'figure';
  originScope: FigureOriginScope;
  category?: FigureCategoryId | 'all';
  limit?: number;
  offset?: number;
}): Promise<{
  ok: boolean;
  sourceUsed?: string;
  candidates: DiscoveredEncyclopediaCandidate[];
  warnings: string[];
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/discover', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    sourceUsed?: string;
    candidates?: DiscoveredEncyclopediaCandidate[];
    warnings?: string[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    sourceUsed: data.sourceUsed,
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
    error: data.error,
  };
}

export async function searchEncyclopedia(params: {
  query: string;
  entityType: 'poet' | 'figure';
  limit?: number;
  withPortraits?: boolean;
}): Promise<{
  ok: boolean;
  candidates: DiscoveredEncyclopediaCandidate[];
  warnings: string[];
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/search', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    candidates?: DiscoveredEncyclopediaCandidate[];
    warnings?: string[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
    error: data.error,
  };
}

export async function importOneCandidate(params: {
  candidate: DiscoveredEncyclopediaCandidate;
  fetchPortrait?: boolean;
  publishIfVerified?: boolean;
}): Promise<{
  ok: boolean;
  entityType?: 'poet' | 'figure';
  record?: unknown;
  portraitStatus?: PortraitStatus;
  portraitMessage?: string;
  linkedToExistingPoet?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/import-one', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    entityType?: 'poet' | 'figure';
    record?: unknown;
    portraitStatus?: PortraitStatus;
    portraitMessage?: string;
    linkedToExistingPoet?: boolean;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    entityType: data.entityType,
    record: data.record,
    portraitStatus: data.portraitStatus,
    portraitMessage: data.portraitMessage,
    linkedToExistingPoet: data.linkedToExistingPoet,
    error: data.error,
  };
}

export async function fetchEncyclopediaJobs(): Promise<{
  ok: boolean;
  jobs: EncyclopediaImportJob[];
  migrationRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/jobs', { headers: await getAuthHeaders() });
  const data = await parseJson<{
    ok?: boolean;
    jobs?: EncyclopediaImportJob[];
    migrationRequired?: boolean;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    jobs: Array.isArray(data.jobs) ? data.jobs : [],
    migrationRequired: data.migrationRequired,
    error: data.error,
  };
}

export async function createEncyclopediaJob(params: {
  jobType: EncyclopediaJobType;
  entityType: 'poet' | 'figure' | 'both';
  originScope: 'all' | FigureOriginScope;
  categoryFilter?: string;
  query?: string;
  autoFetchPortraits?: boolean;
  autoPublishVerified?: boolean;
  batchSize?: number;
  discoverLimit?: number;
  items?: Array<Record<string, unknown>>;
  scheduleEnabled?: boolean;
  intervalHours?: number;
}): Promise<{ ok: boolean; job?: EncyclopediaImportJob; error?: string }> {
  const res = await fetch('/api/encyclopedia/jobs', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{ ok?: boolean; job?: EncyclopediaImportJob; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), job: data.job, error: data.error };
}

export async function stepEncyclopediaJob(
  jobId: string,
  action: 'step' | 'pause' | 'resume' | 'retry_failed',
  stepSize?: number
): Promise<{ ok: boolean; job?: EncyclopediaImportJob; error?: string }> {
  const res = await fetch(`/api/encyclopedia/jobs/${encodeURIComponent(jobId)}/step`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action, stepSize }),
  });
  const data = await parseJson<{ ok?: boolean; job?: EncyclopediaImportJob; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), job: data.job, error: data.error };
}

export async function searchAutoPortraits(params: {
  name: string;
  englishName?: string;
  role?: string;
  country?: string;
  excludeUrls?: string[];
  limit?: number;
}): Promise<{
  ok: boolean;
  candidates: PortraitCandidate[];
  bestCandidate: PortraitCandidate | null;
  portraitStatus: PortraitStatus;
  warnings: string[];
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/portrait/search', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    candidates?: PortraitCandidate[];
    bestCandidate?: PortraitCandidate | null;
    portraitStatus?: PortraitStatus;
    warnings?: string[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    bestCandidate: data.bestCandidate || null,
    portraitStatus: data.portraitStatus || 'not_found',
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
    error: data.error,
  };
}

export async function importPortraitCandidate(params: {
  candidate: PortraitCandidate;
  subjectType: 'poet' | 'figure';
  subjectId?: string;
  subjectName: string;
  attachToRecord?: boolean;
}): Promise<{
  ok: boolean;
  portraitUrl: string | null;
  portraitStatus: PortraitStatus;
  portraitSourceName: string | null;
  portraitSourceUrl: string | null;
  portraitLicense: string | null;
  portraitLibraryId: string | null;
  messageAr?: string;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/portrait/import', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    portraitUrl?: string | null;
    portraitStatus?: PortraitStatus;
    portraitSourceName?: string | null;
    portraitSourceUrl?: string | null;
    portraitLicense?: string | null;
    portraitLibraryId?: string | null;
    messageAr?: string;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    portraitUrl: data.portraitUrl ?? null,
    portraitStatus: data.portraitStatus || 'needs_review',
    portraitSourceName: data.portraitSourceName ?? null,
    portraitSourceUrl: data.portraitSourceUrl ?? null,
    portraitLicense: data.portraitLicense ?? null,
    portraitLibraryId: data.portraitLibraryId ?? null,
    messageAr: data.messageAr,
    error: data.error,
  };
}

export async function reconcileUnifiedProfiles(): Promise<{
  ok: boolean;
  linked: number;
  portraitsSynced: number;
  conflictsSkipped: number;
  pairs: Array<{ poetId: string; poetName: string; figureId: string; figureName: string }>;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/reconcile', {
    method: 'POST',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{
    ok?: boolean;
    linked?: number;
    portraitsSynced?: number;
    conflictsSkipped?: number;
    pairs?: Array<{ poetId: string; poetName: string; figureId: string; figureName: string }>;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    linked: data.linked ?? 0,
    portraitsSynced: data.portraitsSynced ?? 0,
    conflictsSkipped: data.conflictsSkipped ?? 0,
    pairs: Array.isArray(data.pairs) ? data.pairs : [],
    error: data.error,
  };
}
