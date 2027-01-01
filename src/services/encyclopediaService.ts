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
import type {
  DiscoveredPoemCandidate,
  DiscoveredWorkCandidate,
  EncyclopediaWorkRecord,
  FiguresOnlyStats,
  PoetOriginScope,
  PoetPeriodFilter,
  PoetStyleFilter,
  PoetsOnlyStats,
  SourceConnectorHealth,
  WorkOwnerType,
  WorkType,
} from '../lib/encyclopediaConfig';
import type { PoetStatus, RightsStatus } from '../lib/poetsConfig';
import type {
  PoetrySourceDefinition,
  PoetrySourceHealthResult,
  PoetrySourcesPrefsMap,
} from '../lib/poetrySourcesRegistry';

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
  source_name?: string | null;
  source_ref?: string | null;
  internal_source_url?: string | null;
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
  id?: string;
  q?: string;
  scope?: string;
  category?: string;
  country?: string;
  period?: string;
  sort?: 'alpha' | 'recent';
  limit?: number;
} = {}): Promise<{ ok: boolean; figures: FigureRecord[]; schemaReady?: boolean; error?: string; migrationRequired?: boolean }> {
  const params = new URLSearchParams();
  if (filters.id) params.set('id', filters.id);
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

export interface PublicPublishedWork {
  id: string;
  title: string;
  work_type: string;
  year_info: string;
  short_description: string;
  language: string;
}

export async function fetchPublicFigureBySlug(slug: string): Promise<{
  ok: boolean;
  figure?: FigureRecord;
  articles: LinkedFigureArticle[];
  poems: LinkedFigurePoem[];
  publishedWorks: PublicPublishedWork[];
  error?: string;
}> {
  const res = await fetch(`/api/figures/${encodeURIComponent(slug)}`);
  const data = await parseJson<{
    ok?: boolean;
    figure?: FigureRecord;
    articles?: LinkedFigureArticle[];
    poems?: LinkedFigurePoem[];
    publishedWorks?: PublicPublishedWork[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok && data.figure),
    figure: data.figure,
    articles: Array.isArray(data.articles) ? data.articles : [],
    poems: Array.isArray(data.poems) ? data.poems : [],
    publishedWorks: Array.isArray(data.publishedWorks) ? data.publishedWorks : [],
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

/* ==================== STRICTLY SEPARATED POETS / FIGURES / POEMS / WORKS ==================== */

export async function fetchSourcesStatusApi(): Promise<{
  ok: boolean;
  connectors: SourceConnectorHealth[];
  checkedAt?: string;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/sources-status', { headers: await getAuthHeaders() });
  const data = await parseJson<{
    ok?: boolean;
    connectors?: SourceConnectorHealth[];
    checkedAt?: string;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
    checkedAt: data.checkedAt,
    error: data.error,
  };
}

export async function fetchPoetsOnlyStats(): Promise<{ ok: boolean; stats?: PoetsOnlyStats; error?: string }> {
  const res = await fetch('/api/poets/stats', { headers: await getAuthHeaders() });
  const data = await parseJson<{ ok?: boolean; stats?: PoetsOnlyStats; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), stats: data.stats, error: data.error };
}

export async function fetchFiguresOnlyStats(): Promise<{ ok: boolean; stats?: FiguresOnlyStats; error?: string }> {
  const res = await fetch('/api/figures/stats', { headers: await getAuthHeaders() });
  const data = await parseJson<{ ok?: boolean; stats?: FiguresOnlyStats; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), stats: data.stats, error: data.error };
}

export interface SeparatedPoetCandidate {
  fullName: string;
  englishName: string;
  normalizedName: string;
  aliases: string[];
  originScope: PoetOriginScope;
  poetryStyle: 'fusha' | 'popular_iraqi' | 'global';
  era: string;
  country: string;
  birthInfo: string;
  deathInfo: string;
  poeticSchool: string;
  shortBio: string;
  literaryBiography: string;
  notableWorks: string[];
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  sourceRef: string;
  rightsStatus: RightsStatus;
  rightsNote: string;
}

export async function discoverPoetsOnlyApi(params: {
  originScope: PoetOriginScope;
  period?: PoetPeriodFilter;
  poetryStyle?: PoetStyleFilter;
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  ok: boolean;
  candidates: SeparatedPoetCandidate[];
  skippedPublished: number;
  skippedDuplicates: number;
  connectors: SourceConnectorHealth[];
  error?: string;
}> {
  const res = await fetch('/api/poets/discover', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    candidates?: SeparatedPoetCandidate[];
    skippedPublished?: number;
    skippedDuplicates?: number;
    connectors?: SourceConnectorHealth[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    skippedPublished: data.skippedPublished ?? 0,
    skippedDuplicates: data.skippedDuplicates ?? 0,
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
    error: data.error,
  };
}

export async function discoverPoemsApi(params: {
  poetId?: string;
  poetName: string;
  englishName?: string;
  poemTitle?: string;
  poetryStyle?: 'all' | 'fusha' | 'popular_iraqi' | 'global';
  allowPublicDomainFullText?: boolean;
  limit?: number;
}): Promise<{
  ok: boolean;
  poems: DiscoveredPoemCandidate[];
  connectors: SourceConnectorHealth[];
  error?: string;
}> {
  const res = await fetch('/api/poets/poems/discover', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    poems?: DiscoveredPoemCandidate[];
    connectors?: SourceConnectorHealth[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    poems: Array.isArray(data.poems) ? data.poems : [],
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
    error: data.error,
  };
}

export async function importPoemCandidateApi(params: {
  poetId?: string | null;
  poetName?: string;
  candidate: DiscoveredPoemCandidate;
  allowMetadataDraft?: boolean;
}): Promise<{
  ok: boolean;
  status?: 'draft' | 'in_review';
  article?: { id: string; slug: string; title: string };
  needsPoetLinking?: boolean;
  duplicate?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/poets/poems/import', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    status?: 'draft' | 'in_review';
    article?: { id: string; slug: string; title: string };
    needsPoetLinking?: boolean;
    duplicate?: boolean;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    status: data.status,
    article: data.article,
    needsPoetLinking: data.needsPoetLinking,
    duplicate: data.duplicate,
    error: data.error,
  };
}

export interface SeparatedFigureCandidate {
  fullName: string;
  englishName: string;
  normalizedName: string;
  aliases: string[];
  originScope: FigureOriginScope;
  categories: FigureCategoryId[];
  primaryRole: string;
  nationality: string;
  birthPlace: string;
  birthInfo: string;
  deathInfo: string;
  shortBio: string;
  biography: string;
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  sourceRef: string;
  rightsStatus: RightsStatus;
  rightsNote: string;
  confidenceScore: number;
}

export async function discoverFiguresOnlyApi(params: {
  originScope: FigureOriginScope;
  category?: FigureCategoryId | 'all';
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  ok: boolean;
  candidates: SeparatedFigureCandidate[];
  skippedPublished: number;
  skippedPoets: number;
  skippedDuplicates: number;
  connectors: SourceConnectorHealth[];
  error?: string;
}> {
  const res = await fetch('/api/figures/discover', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    candidates?: SeparatedFigureCandidate[];
    skippedPublished?: number;
    skippedPoets?: number;
    skippedDuplicates?: number;
    connectors?: SourceConnectorHealth[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    skippedPublished: data.skippedPublished ?? 0,
    skippedPoets: data.skippedPoets ?? 0,
    skippedDuplicates: data.skippedDuplicates ?? 0,
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
    error: data.error,
  };
}

export async function searchFiguresOnlyApi(params: {
  query: string;
  originScope?: FigureOriginScope;
  limit?: number;
}): Promise<{
  ok: boolean;
  candidates: SeparatedFigureCandidate[];
  skippedPublished: number;
  skippedPoets: number;
  skippedDuplicates: number;
  connectors: SourceConnectorHealth[];
  error?: string;
}> {
  const res = await fetch('/api/figures/search', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    candidates?: SeparatedFigureCandidate[];
    skippedPublished?: number;
    skippedPoets?: number;
    skippedDuplicates?: number;
    connectors?: SourceConnectorHealth[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    skippedPublished: data.skippedPublished ?? 0,
    skippedPoets: data.skippedPoets ?? 0,
    skippedDuplicates: data.skippedDuplicates ?? 0,
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
    error: data.error,
  };
}

export async function importFigureOneApi(params: {
  candidate: SeparatedFigureCandidate;
  fetchPortrait?: boolean;
  publishIfVerified?: boolean;
}): Promise<{ ok: boolean; figure?: FigureRecord; portraitStatus?: PortraitStatus; error?: string }> {
  const res = await fetch('/api/figures/import-one', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{ ok?: boolean; figure?: FigureRecord; portraitStatus?: PortraitStatus; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), figure: data.figure, portraitStatus: data.portraitStatus, error: data.error };
}

/* ==================== INDEPENDENT WORKS APIs ==================== */

function worksBase(ownerType: WorkOwnerType): string {
  return ownerType === 'poet' ? '/api/poets/works' : '/api/figures/works';
}

export async function fetchOwnerWorks(
  ownerType: WorkOwnerType,
  ownerId?: string
): Promise<{ ok: boolean; works: EncyclopediaWorkRecord[]; migrationRequired?: boolean; error?: string }> {
  const q = ownerId ? `?ownerId=${encodeURIComponent(ownerId)}` : '';
  const res = await fetch(`${worksBase(ownerType)}${q}`, { headers: await getAuthHeaders() });
  const data = await parseJson<{
    ok?: boolean;
    works?: EncyclopediaWorkRecord[];
    migrationRequired?: boolean;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    works: Array.isArray(data.works) ? data.works : [],
    migrationRequired: data.migrationRequired,
    error: data.error,
  };
}

export async function createOwnerWork(
  ownerType: WorkOwnerType,
  payload: {
    owner_id: string;
    title: string;
    work_type?: WorkType;
    year_info?: string;
    short_description?: string;
    language?: string;
    external_ref?: string | null;
    source_name?: string | null;
    source_url?: string | null;
    rights_status?: RightsStatus;
    rights_note?: string | null;
    status?: PoetStatus;
    verified?: boolean;
  }
): Promise<{ ok: boolean; work?: EncyclopediaWorkRecord; duplicate?: boolean; error?: string }> {
  const res = await fetch(worksBase(ownerType), {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok?: boolean; work?: EncyclopediaWorkRecord; duplicate?: boolean; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), work: data.work, duplicate: data.duplicate, error: data.error };
}

export async function updateOwnerWork(
  ownerType: WorkOwnerType,
  id: string,
  patch: Partial<{
    title: string;
    work_type: WorkType;
    year_info: string;
    short_description: string;
    language: string;
    status: PoetStatus;
    verified: boolean;
  }>
): Promise<{ ok: boolean; work?: EncyclopediaWorkRecord; error?: string }> {
  const res = await fetch(`${worksBase(ownerType)}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ ok?: boolean; work?: EncyclopediaWorkRecord; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), work: data.work, error: data.error };
}

export async function deleteOwnerWork(
  ownerType: WorkOwnerType,
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${worksBase(ownerType)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{ ok?: boolean; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), error: data.error };
}

export async function discoverOwnerWorks(
  ownerType: WorkOwnerType,
  params: { ownerId?: string; ownerName: string; englishName?: string; limit?: number }
): Promise<{
  ok: boolean;
  works: DiscoveredWorkCandidate[];
  connectors: SourceConnectorHealth[];
  error?: string;
}> {
  const res = await fetch(`${worksBase(ownerType)}/discover`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{
    ok?: boolean;
    works?: DiscoveredWorkCandidate[];
    connectors?: SourceConnectorHealth[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    works: Array.isArray(data.works) ? data.works : [],
    connectors: Array.isArray(data.connectors) ? data.connectors : [],
    error: data.error,
  };
}

/* ==================== INDEPENDENT JOBS APIs ==================== */

function jobsBase(domain: 'poets' | 'figures'): string {
  return domain === 'poets' ? '/api/poets/jobs' : '/api/figures/jobs';
}

export async function fetchDomainJobs(domain: 'poets' | 'figures'): Promise<{
  ok: boolean;
  jobs: EncyclopediaImportJob[];
  migrationRequired?: boolean;
  error?: string;
}> {
  const res = await fetch(jobsBase(domain), { headers: await getAuthHeaders() });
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

export async function createDomainJob(
  domain: 'poets' | 'figures',
  params: {
    jobType: 'discover_import' | 'portrait_backfill';
    originScope: 'all' | FigureOriginScope;
    categoryFilter?: string;
    period?: PoetPeriodFilter;
    poetryStyle?: PoetStyleFilter;
    query?: string;
    autoFetchPortraits?: boolean;
    autoPublishVerified?: boolean;
    batchSize?: number;
    discoverLimit?: number;
    items?: Array<Record<string, unknown>>;
  }
): Promise<{ ok: boolean; job?: EncyclopediaImportJob; error?: string }> {
  const res = await fetch(jobsBase(domain), {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<{ ok?: boolean; job?: EncyclopediaImportJob; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), job: data.job, error: data.error };
}

export async function stepDomainJob(
  domain: 'poets' | 'figures',
  jobId: string,
  action: 'step' | 'pause' | 'resume' | 'retry_failed',
  stepSize?: number
): Promise<{ ok: boolean; job?: EncyclopediaImportJob; error?: string }> {
  const res = await fetch(`${jobsBase(domain)}/${encodeURIComponent(jobId)}/step`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action, stepSize }),
  });
  const data = await parseJson<{ ok?: boolean; job?: EncyclopediaImportJob; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), job: data.job, error: data.error };
}

/* ==================== SMART TAXONOMY, WORK DETAIL & ENRICHMENT ==================== */

export interface TaxonomyCategorySummary {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  profileLayout: string;
  count: number;
  subcategories: Array<{ id: string; label: string; count: number }>;
}

export async function fetchFiguresTaxonomy(): Promise<{
  ok: boolean;
  categories: TaxonomyCategorySummary[];
  totalPublished: number;
}> {
  const res = await fetch('/api/figures/taxonomy');
  const data = await parseJson<{
    ok?: boolean;
    categories?: TaxonomyCategorySummary[];
    totalPublished?: number;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    categories: Array.isArray(data.categories) ? data.categories : [],
    totalPublished: data.totalPublished ?? 0,
  };
}

export async function fetchPublicWorkDetail(
  ownerType: WorkOwnerType,
  id: string
): Promise<{
  ok: boolean;
  work?: PublicPublishedWork & { owner_type: WorkOwnerType; owner_id: string };
  owner?: { id: string; slug: string; full_name: string; avatar_url: string | null } | null;
  error?: string;
}> {
  const res = await fetch(`/api/works/${encodeURIComponent(ownerType)}/${encodeURIComponent(id)}`);
  const data = await parseJson<{
    ok?: boolean;
    work?: PublicPublishedWork & { owner_type: WorkOwnerType; owner_id: string };
    owner?: { id: string; slug: string; full_name: string; avatar_url: string | null } | null;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok && data.work),
    work: data.work,
    owner: data.owner ?? null,
    error: data.error,
  };
}

export type EnrichModeClient = 'full' | 'missing_only' | 'bio' | 'works' | 'poems' | 'classification' | 'timeline';

export async function enrichFigureApi(
  figureId: string,
  mode: EnrichModeClient = 'missing_only',
  importWorks = true
): Promise<{
  ok: boolean;
  figure?: FigureRecord;
  worksSaved?: number;
  completeness?: { score: number; filledCount: number; totalCount: number; missingFields: string[]; isComplete: boolean };
  schema016Applied?: boolean;
  rejectedAsPrimaryPoet?: boolean;
  warnings?: string[];
  fieldDiffs?: Array<{ field: string; label: string; oldValue: string; newValue: string; status: 'added' | 'unchanged' | 'conflict' }>;
  updatedFieldsCount?: number;
  unchangedFieldsCount?: number;
  conflictsCount?: number;
  error?: string;
}> {
  const res = await fetch(`/api/figures/${encodeURIComponent(figureId)}/enrich`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ mode, importWorks }),
  });
  const data = await parseJson<{
    ok?: boolean;
    figure?: FigureRecord;
    worksSaved?: number;
    completeness?: { score: number; filledCount: number; totalCount: number; missingFields: string[]; isComplete: boolean };
    schema016Applied?: boolean;
    rejectedAsPrimaryPoet?: boolean;
    warnings?: string[];
    fieldDiffs?: Array<{ field: string; label: string; oldValue: string; newValue: string; status: 'added' | 'unchanged' | 'conflict' }>;
    updatedFieldsCount?: number;
    unchangedFieldsCount?: number;
    conflictsCount?: number;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    figure: data.figure,
    worksSaved: data.worksSaved,
    completeness: data.completeness,
    schema016Applied: data.schema016Applied,
    rejectedAsPrimaryPoet: data.rejectedAsPrimaryPoet,
    warnings: data.warnings,
    fieldDiffs: data.fieldDiffs,
    updatedFieldsCount: data.updatedFieldsCount,
    unchangedFieldsCount: data.unchangedFieldsCount,
    conflictsCount: data.conflictsCount,
    error: data.error,
  };
}

export async function enrichPoetApi(
  poetId: string,
  mode: EnrichModeClient = 'missing_only',
  importWorks = true,
  importPoems = true
): Promise<{
  ok: boolean;
  worksSaved?: number;
  poemsSaved?: number;
  completeness?: { score: number; filledCount: number; totalCount: number; missingFields: string[]; isComplete: boolean };
  schema016Applied?: boolean;
  warnings?: string[];
  fieldDiffs?: Array<{ field: string; label: string; oldValue: string; newValue: string; status: 'added' | 'unchanged' | 'conflict' }>;
  updatedFieldsCount?: number;
  unchangedFieldsCount?: number;
  conflictsCount?: number;
  error?: string;
}> {
  const res = await fetch(`/api/poets/${encodeURIComponent(poetId)}/enrich`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ mode, importWorks, importPoems }),
  });
  const data = await parseJson<{
    ok?: boolean;
    worksSaved?: number;
    poemsSaved?: number;
    completeness?: { score: number; filledCount: number; totalCount: number; missingFields: string[]; isComplete: boolean };
    schema016Applied?: boolean;
    warnings?: string[];
    fieldDiffs?: Array<{ field: string; label: string; oldValue: string; newValue: string; status: 'added' | 'unchanged' | 'conflict' }>;
    updatedFieldsCount?: number;
    unchangedFieldsCount?: number;
    conflictsCount?: number;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    worksSaved: data.worksSaved,
    poemsSaved: data.poemsSaved,
    completeness: data.completeness,
    schema016Applied: data.schema016Applied,
    warnings: data.warnings,
    fieldDiffs: data.fieldDiffs,
    updatedFieldsCount: data.updatedFieldsCount,
    unchangedFieldsCount: data.unchangedFieldsCount,
    conflictsCount: data.conflictsCount,
    error: data.error,
  };
}

export async function reviewFigureApi(
  figureId: string,
  payload: {
    primary_category?: string;
    subcategories?: string[];
    classification_status?: 'verified' | 'needs_review' | 'misc_fallback';
    identity_reviewed?: boolean;
    approvePublish?: boolean;
  }
): Promise<{ ok: boolean; figure?: FigureRecord; error?: string }> {
  const res = await fetch(`/api/figures/${encodeURIComponent(figureId)}/review`, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ ok?: boolean; figure?: FigureRecord; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), figure: data.figure, error: data.error };
}

/* ==================== AUTONOMOUS DISCOVERY CENTER & REVIEW QUEUE ==================== */

import type {
  AutonomousDashboardStats,
  AutonomousEngineId,
  DiscoveryRunRecord,
  EngineConfigRecord,
  ReviewQueueDomain,
  ReviewQueueItem,
  SchedulePreset,
} from '../lib/autonomousDiscoveryConfig';

export interface AutonomousOverviewResponse {
  ok: boolean;
  schemaReady: boolean;
  migrationRequired?: boolean;
  migrationMessage?: string | null;
  configs: EngineConfigRecord[];
  runs: DiscoveryRunRecord[];
  stats: AutonomousDashboardStats;
  cronConfigured: boolean;
  userRole?: string;
  error?: string;
}

export async function fetchAutonomousOverview(): Promise<AutonomousOverviewResponse> {
  const res = await fetch('/api/encyclopedia/autonomous/overview', {
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<AutonomousOverviewResponse>(res);
  if (!res.ok) {
    return {
      ok: false,
      schemaReady: false,
      configs: [],
      runs: [],
      stats: {
        discovered: 0,
        enriching: 0,
        readyForReview: 0,
        needsCompletion: 0,
        needsVerification: 0,
        approved: 0,
        published: 0,
        rejected: 0,
        duplicatesExcluded: 0,
        runsRunning: 0,
        runsPaused: 0,
        runsFailed: 0,
      },
      cronConfigured: false,
      error: data.error || 'تعذّر تحميل مركز الاكتشاف التلقائي.',
    };
  }
  return data;
}

export async function toggleAutonomousMaster(enabled: boolean): Promise<{ ok: boolean; config?: EngineConfigRecord; error?: string }> {
  const res = await fetch('/api/encyclopedia/autonomous/master', {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ enabled }),
  });
  const data = await parseJson<{ ok?: boolean; config?: EngineConfigRecord; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), config: data.config, error: data.error };
}

export async function updateAutonomousEngine(
  engineId: AutonomousEngineId,
  patch: {
    enabled?: boolean;
    schedule_preset?: SchedulePreset;
    interval_hours?: number;
    target_results?: number;
    batch_size?: number;
    enabled_sources?: string[];
    refresh_completed?: boolean;
  }
): Promise<{ ok: boolean; config?: EngineConfigRecord; error?: string }> {
  const res = await fetch(`/api/encyclopedia/autonomous/engines/${encodeURIComponent(engineId)}`, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ ok?: boolean; config?: EngineConfigRecord; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), config: data.config, error: data.error };
}

export async function runAutonomousEngineNow(
  engineId: AutonomousEngineId
): Promise<{ ok: boolean; result?: Record<string, unknown>; error?: string }> {
  const res = await fetch(`/api/encyclopedia/autonomous/engines/${encodeURIComponent(engineId)}/run`, {
    method: 'POST',
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{ ok?: boolean; result?: Record<string, unknown>; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), result: data.result, error: data.error };
}

export async function controlAutonomousRun(
  runId: string,
  action: 'pause' | 'resume' | 'cancel'
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/encyclopedia/autonomous/runs/${encodeURIComponent(runId)}/control`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action }),
  });
  const data = await parseJson<{ ok?: boolean; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), error: data.error };
}

export async function fetchReviewQueue(params: {
  domain: ReviewQueueDomain;
  stage?: string;
  q?: string;
  duplicatesOnly?: boolean;
}): Promise<{ ok: boolean; items: ReviewQueueItem[]; error?: string }> {
  const sp = new URLSearchParams();
  sp.set('domain', params.domain);
  if (params.stage && params.stage !== 'all') sp.set('stage', params.stage);
  if (params.q) sp.set('q', params.q);
  if (params.duplicatesOnly) sp.set('duplicatesOnly', 'true');
  const res = await fetch(`/api/encyclopedia/autonomous/review-queue?${sp.toString()}`, {
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{ ok?: boolean; items?: ReviewQueueItem[]; error?: string }>(res);
  return { ok: Boolean(res.ok && data.ok), items: data.items || [], error: data.error };
}

export async function executeReviewAction(payload: {
  domain: ReviewQueueDomain;
  action: 'approve' | 'reject' | 'draft' | 'publish' | 'bulk_publish' | 'update_item';
  id?: string;
  ids?: string[];
  rejectionReason?: string;
  updates?: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  publishedCount?: number;
  blockedUnapprovedCount?: number;
  error?: string;
}> {
  const res = await fetch('/api/encyclopedia/autonomous/review-action', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{
    ok?: boolean;
    publishedCount?: number;
    blockedUnapprovedCount?: number;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    publishedCount: data.publishedCount,
    blockedUnapprovedCount: data.blockedUnapprovedCount,
    error: data.error,
  };
}

/* ==================== UNIFIED POETRY SOURCES & POET COMPARISON ==================== */

export interface PoetrySourcesSummary {
  totalUnique: number;
  mergedDuplicatesCount: number;
  openApis: number;
  poetrySites: number;
  librariesArchives: number;
  pendingVerification: number;
  protectedNoApi: number;
}

export async function fetchPoetrySourcesApi(): Promise<{
  ok: boolean;
  sources: PoetrySourceDefinition[];
  prefs: PoetrySourcesPrefsMap;
  backend?: string;
  summary?: PoetrySourcesSummary;
  error?: string;
}> {
  const res = await fetch('/api/poets/sources', {
    headers: await getAuthHeaders(),
  });
  const data = await parseJson<{
    ok?: boolean;
    sources?: PoetrySourceDefinition[];
    prefs?: PoetrySourcesPrefsMap;
    backend?: string;
    summary?: PoetrySourcesSummary;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    sources: Array.isArray(data.sources) ? data.sources : [],
    prefs: data.prefs || {},
    backend: data.backend,
    summary: data.summary,
    error: data.error,
  };
}

export async function savePoetrySourcesPrefsApi(
  prefs: PoetrySourcesPrefsMap
): Promise<{
  ok: boolean;
  prefs?: PoetrySourcesPrefsMap;
  backend?: string;
  warnings?: string[];
  error?: string;
}> {
  const res = await fetch('/api/poets/sources', {
    method: 'PUT',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ prefs }),
  });
  const data = await parseJson<{
    ok?: boolean;
    prefs?: PoetrySourcesPrefsMap;
    backend?: string;
    warnings?: string[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    prefs: data.prefs,
    backend: data.backend,
    warnings: data.warnings,
    error: data.error,
  };
}

export async function probePoetrySourcesApi(sourceIds?: string[]): Promise<{
  ok: boolean;
  results: PoetrySourceHealthResult[];
  checkedAt?: string;
  error?: string;
}> {
  const res = await fetch('/api/poets/sources/probe', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(sourceIds && sourceIds.length > 0 ? { sourceIds } : {}),
  });
  const data = await parseJson<{
    ok?: boolean;
    results?: PoetrySourceHealthResult[];
    checkedAt?: string;
    error?: string;
  }>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    results: Array.isArray(data.results) ? data.results : [],
    checkedAt: data.checkedAt,
    error: data.error,
  };
}

export interface UnifiedPoetSourceProfile {
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  sourceRef: string;
  fullName: string;
  englishName?: string;
  aliases: string[];
  birthInfo: string;
  deathInfo: string;
  birthPlace: string;
  deathPlace: string;
  era: string;
  country: string;
  shortBio: string;
  literaryBiography: string;
  notableWorks: string[];
  rightsStatus: RightsStatus;
  rightsNote: string;
}

export interface UnifiedPoetFieldConflict {
  field: 'birthInfo' | 'deathInfo' | 'birthPlace' | 'deathPlace' | 'country' | 'era' | 'fullName' | 'englishName';
  label: string;
  options: Array<{ sourceId: string; sourceName: string; sourceUrl: string; value: string }>;
}

export interface UnifiedPoetSearchResponse {
  ok: boolean;
  query: string;
  merged: {
    fullName: string;
    englishName: string;
    aliases: string[];
    birthInfo: string;
    deathInfo: string;
    birthPlace: string;
    deathPlace: string;
    era: string;
    country: string;
    originScope: 'iraqi' | 'arab' | 'global';
    shortBio: string;
    literaryBiography: string;
    notableWorks: string[];
    primarySourceName: string;
    primarySourceUrl: string;
    primarySourceRef: string;
    rightsStatus: RightsStatus;
    rightsNote: string;
  } | null;
  sources: UnifiedPoetSourceProfile[];
  conflicts: UnifiedPoetFieldConflict[];
  portraits: PortraitCandidate[];
  referenceLinks: Array<{
    sourceId: string;
    sourceName: string;
    group: 'poetry_sites' | 'libraries_archives';
    url: string;
    accessMethod: string;
    note?: string;
  }>;
  searchedSourceIds: string[];
  warnings: string[];
  existingMatch: { id: string; full_name: string; slug: string; status: string } | null;
  ambiguousMatches: Array<{ id: string; full_name: string; slug: string }>;
  error?: string;
}

export async function searchPoetUnifiedApi(params: {
  query: string;
  includePortraits?: boolean;
}): Promise<UnifiedPoetSearchResponse> {
  const res = await fetch('/api/poets/search-unified', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = await parseJson<UnifiedPoetSearchResponse>(res);
  return {
    ok: Boolean(res.ok && data.ok),
    query: data.query || params.query,
    merged: data.merged || null,
    sources: Array.isArray(data.sources) ? data.sources : [],
    conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
    portraits: Array.isArray(data.portraits) ? data.portraits : [],
    referenceLinks: Array.isArray(data.referenceLinks) ? data.referenceLinks : [],
    searchedSourceIds: Array.isArray(data.searchedSourceIds) ? data.searchedSourceIds : [],
    warnings: Array.isArray(data.warnings) ? data.warnings : [],
    existingMatch: data.existingMatch || null,
    ambiguousMatches: Array.isArray(data.ambiguousMatches) ? data.ambiguousMatches : [],
    error: data.error,
  };
}

