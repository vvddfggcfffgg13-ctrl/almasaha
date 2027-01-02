import { searchPublishedMagazine } from './arabicSearch.ts';
import {
  applySurgicalRevisionGuard,
  detectRevisionScope,
  runInternalQualityReview,
} from './editorialGuard.ts';
import {
  buildSmartEditorChapterPrompt,
  buildSmartEditorExpandFromOutlinePrompt,
  buildSmartEditorOutlinePrompt,
  buildSmartEditorSystemInstruction,
  buildSmartEditorUserPrompt,
  resolveTargetWords,
  SMART_EDITOR_JSON_SCHEMA,
  SMART_EDITOR_OUTLINE_JSON_SCHEMA,
} from './prompts.ts';
import {
  AiProviderError,
  errorCodeToCategory,
  extractJsonFromText,
  isFailoverEligibleError,
  runAiCompletion,
  sanitizeProviderErrorText,
} from './providers.ts';
import {
  mapContentTaskToOperationKind,
  recordAiOperation,
  type AiReturnedUsage,
} from './usageMonitor.ts';
import {
  getProviderEntry,
  type AiChatMessage,
  type AiContentTaskType,
  type AiEditorJobAttempt,
  type AiEditorJobOutline,
  type AiEditorJobRecord,
  type AiEditorJobRequest,
  type AiEditorJobsListResponse,
  type AiEditorJobStats,
  type AiEditorSavedDraftMeta,
  type AiRuntimeEnv,
  type AiStorageBackend,
  type GeminiServerCaller,
  type ResolvedActiveCredential,
  type RetrievedMagazineItem,
  type SmartEditorBlock,
  type SmartEditorGeneratedDraft,
  type SmartEditorSource,
  type SmartEditorTopicIdea,
} from './types.ts';
import {
  recordDiagnosticEvents,
  recordKeyRuntimeOutcome,
  resolveCredentialChain,
  type VaultAuthContext,
} from './vault.ts';

const KV_JOB_PREFIX = 'almasaha:ai_editor_job:';
const KV_JOBS_INDEX_KEY = 'almasaha:ai_editor_jobs_index:v1';
const AUDIT_JOB_ENTITY_TYPE = 'ai_editor_job';
const AUDIT_JOB_ACTION = 'ai_editor_job_sync';
const MAX_STORED_JOBS = 60;
const AUDIT_LIST_PAGE_SIZE = 100;
const AUDIT_LIST_MAX_PAGES = 6;
const MAX_ATTEMPTS_PER_JOB = 20;
const MAX_SAVE_RETRIES = 4;
const ACTIVE_JOB_STALE_MS = 3 * 60 * 1000;
const SUPABASE_TIMEOUT_MS = 12_000;
const DEFAULT_STEP_LEASE_MS = 65_000;
const NODE_BG_LEASE_MS = 140_000;

export const DEFAULT_EDITORIAL_CATEGORIES: Array<{ slug: string; name_ar: string }> = [
  { slug: 'philosophy', name_ar: 'الفكر والفلسفة' },
  { slug: 'literature', name_ar: 'الأدب' },
  { slug: 'poetry', name_ar: 'الشعر' },
  { slug: 'iraqi-popular-poetry', name_ar: 'الشعر الشعبي العراقي' },
  { slug: 'literary-criticism', name_ar: 'النقد الأدبي' },
  { slug: 'opinion', name_ar: 'مقالات الرأي' },
  { slug: 'society', name_ar: 'المجتمع' },
  { slug: 'politics-culture', name_ar: 'السياسة والثقافة' },
  { slug: 'history', name_ar: 'التاريخ والذاكرة' },
  { slug: 'culture-arts', name_ar: 'الثقافة والفنون' },
  { slug: 'dialogues', name_ar: 'الحوارات' },
  { slug: 'reviews', name_ar: 'مراجعات الكتب والأعمال' },
  { slug: 'translations', name_ar: 'الترجمات' },
  { slug: 'special-dossiers', name_ar: 'الملفات الخاصة' },
  { slug: 'contemporary-issues', name_ar: 'قضايا معاصرة' },
  { slug: 'studies-research', name_ar: 'الدراسات والبحوث' },
  { slug: 'iraqi-arab-figures', name_ar: 'شخصيات عراقية وعربية' },
];

export const CATEGORY_DEFAULT_COVER: Record<string, string> = {
  philosophy: '/editorial-covers/cover-01-philosophy.jpg',
  literature: '/editorial-covers/cover-02-literature.jpg',
  poetry: '/editorial-covers/cover-03-poetry.svg',
  'iraqi-popular-poetry': '/editorial-covers/cover-04-iraqi-poetry.svg',
  'literary-criticism': '/editorial-covers/cover-05-literary-criticism.svg',
  opinion: '/editorial-covers/cover-06-opinion.svg',
  society: '/editorial-covers/cover-07-society.jpg',
  'politics-culture': '/editorial-covers/cover-08-politics-culture.svg',
  history: '/editorial-covers/cover-09-history.jpg',
  'culture-arts': '/editorial-covers/cover-10-culture-arts.jpg',
  dialogues: '/editorial-covers/cover-11-dialogues.svg',
  reviews: '/editorial-covers/cover-12-reviews.svg',
  translations: '/editorial-covers/cover-13-translations.svg',
  'special-dossiers': '/editorial-covers/cover-14-special-dossiers.svg',
  'contemporary-issues': '/editorial-covers/cover-15-contemporary-issues.jpg',
  'studies-research': '/editorial-covers/cover-16-studies-research.svg',
  'iraqi-arab-figures': '/editorial-covers/cover-33-iraqi-memory.jpg',
};

export const VALID_TASK_TYPES = new Set<AiContentTaskType>([
  'article',
  'study',
  'investigation',
  'biography',
  'dossier',
  'dialogue',
  'poem',
  'topic_ideas',
  'edit_text',
  'proofread',
  'critique',
  'revision',
]);

export const VALID_BLOCK_TYPES = new Set<SmartEditorBlock['block_type']>([
  'paragraph',
  'heading2',
  'heading3',
  'quote',
  'list',
  'callout',
  'poem_stanza',
  'divider',
  'image',
]);

export const VALID_TARGET_KINDS = new Set<SmartEditorGeneratedDraft['targetKind']>([
  'article',
  'poem',
  'dialogue',
  'investigation',
  'dossier',
]);

// Local in-memory fallback ONLY when neither Cloudflare KV nor Supabase is configured
const memoryJobs = new Map<string, string>();
let memoryJobIndex: string[] = [];

export function sanitizeJobString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeJobStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => sanitizeJobString(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function sanitizeSafeExternalUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeSafeMediaUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/editorial-covers/') || trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  return sanitizeSafeExternalUrl(trimmed);
}

export function sanitizeJobHistory(value: unknown, maxMessages = 10, maxLen = 2200): AiChatMessage[] {
  if (!Array.isArray(value)) return [];
  const result: AiChatMessage[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as { role?: unknown; content?: unknown };
    const role = obj.role === 'user' || obj.role === 'assistant' ? obj.role : null;
    const content = sanitizeJobString(obj.content, maxLen);
    if (role && content) {
      result.push({ role, content });
    }
  }
  return result.slice(-maxMessages);
}

function generateJobId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj?.getRandomValues) {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getSupabaseConfig(env: AiRuntimeEnv): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !anonKey) return null;
  if (url.includes('YOUR_PROJECT_ID') || anonKey.includes('YOUR_SUPABASE_ANON_KEY')) return null;
  return { url, anonKey, serviceRoleKey };
}

function resolveJobStorageBackend(env: AiRuntimeEnv, vaultAuth?: VaultAuthContext): AiStorageBackend {
  if (env.AI_CONFIG_KV) return 'cloudflare_kv';
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || vaultAuth?.accessToken)) return 'supabase_vault';
  return 'server_memory';
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = SUPABASE_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getSupabaseWriteHeaders(
  sb: { anonKey: string; serviceRoleKey: string },
  vaultAuth?: VaultAuthContext
): Record<string, string> | null {
  const bearer = sb.serviceRoleKey || vaultAuth?.accessToken || '';
  if (!bearer) return null;
  return {
    apikey: sb.serviceRoleKey || sb.anonKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function parseJobRecord(raw: unknown): AiEditorJobRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<AiEditorJobRecord>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  if (typeof obj.ownerUserId !== 'string' || !obj.ownerUserId.trim()) return null;
  if (!obj.request || typeof obj.request !== 'object') return null;
  return {
    ...(obj as AiEditorJobRecord),
    attempts: Array.isArray(obj.attempts) ? obj.attempts.slice(-MAX_ATTEMPTS_PER_JOB) : [],
    leaseUntil: typeof obj.leaseUntil === 'number' && Number.isFinite(obj.leaseUntil) ? obj.leaseUntil : 0,
    saveAttempts: typeof obj.saveAttempts === 'number' ? obj.saveAttempts : 0,
    failoverCount: typeof obj.failoverCount === 'number' ? obj.failoverCount : 0,
    failoverUsed: obj.failoverUsed === true,
    cancelled: obj.cancelled === true,
    lastError: typeof obj.lastError === 'string' ? sanitizeProviderErrorText(obj.lastError) : null,
  };
}

/* ============================================================================
 * DURABLE JOB PERSISTENCE (KV primary -> existing private audit_logs -> memory)
 * Zero new Supabase tables. NEVER stores API keys or bearer tokens.
 * ============================================================================ */
async function readJobFromKv(env: AiRuntimeEnv, jobId: string): Promise<AiEditorJobRecord | null> {
  if (!env.AI_CONFIG_KV) return null;
  try {
    const raw = await env.AI_CONFIG_KV.get(`${KV_JOB_PREFIX}${jobId}`);
    if (!raw) return null;
    return parseJobRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function readJobIndexFromKv(env: AiRuntimeEnv): Promise<string[]> {
  if (!env.AI_CONFIG_KV) return [];
  try {
    const raw = await env.AI_CONFIG_KV.get(KV_JOBS_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

async function writeJobToKv(env: AiRuntimeEnv, job: AiEditorJobRecord): Promise<boolean> {
  if (!env.AI_CONFIG_KV) return false;
  try {
    await env.AI_CONFIG_KV.put(`${KV_JOB_PREFIX}${job.id}`, JSON.stringify(job));
    const currentIndex = await readJobIndexFromKv(env);
    const nextIndex = [job.id, ...currentIndex.filter((id) => id !== job.id)].slice(0, MAX_STORED_JOBS);
    await env.AI_CONFIG_KV.put(KV_JOBS_INDEX_KEY, JSON.stringify(nextIndex));
    return true;
  } catch {
    return false;
  }
}

async function readJobFromAuditLogs(
  env: AiRuntimeEnv,
  jobId: string,
  vaultAuth?: VaultAuthContext
): Promise<AiEditorJobRecord | null> {
  const sb = getSupabaseConfig(env);
  if (!sb) return null;
  const headers = getSupabaseWriteHeaders(sb, vaultAuth);
  if (!headers) return null;
  try {
    const url = `${sb.url}/rest/v1/audit_logs?entity_type=eq.${encodeURIComponent(
      AUDIT_JOB_ENTITY_TYPE
    )}&entity_id=eq.${encodeURIComponent(jobId)}&select=details,created_at&order=created_at.desc&limit=1`;
    const res = await fetchWithTimeout(url, { method: 'GET', headers });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ details?: { job?: unknown } }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return parseJobRecord(rows[0]?.details?.job);
  } catch {
    return null;
  }
}

function compactJobForAudit(job: AiEditorJobRecord): AiEditorJobRecord {
  // Once a draft is generated and saved, avoid duplicating a second full copy of blocks
  // inside request.currentDraft so audit_logs payloads stay compact and fast to list.
  if (job.status === 'saved' && job.result && job.request.currentDraft) {
    return {
      ...job,
      request: {
        ...job.request,
        currentDraft: {
          title: job.request.currentDraft.title,
          targetKind: job.request.currentDraft.targetKind,
          suggestedCategorySlug: job.request.currentDraft.suggestedCategorySlug,
        },
      },
    };
  }
  return job;
}

async function listJobsFromAuditLogs(
  env: AiRuntimeEnv,
  ownerUserId: string,
  vaultAuth?: VaultAuthContext
): Promise<{ jobs: AiEditorJobRecord[]; ok: boolean; error: string | null }> {
  const sb = getSupabaseConfig(env);
  if (!sb) {
    return {
      jobs: [],
      ok: false,
      error: 'إعدادات Supabase غير متوفرة على الخادم لقراءة سجل المهام الدائم.',
    };
  }
  const headers = getSupabaseWriteHeaders(sb, vaultAuth);
  if (!headers) {
    return {
      jobs: [],
      ok: false,
      error: 'لا يتوفر رمز جلسة صالح لقراءة سجل المهام من قاعدة البيانات.',
    };
  }

  const latestById = new Map<string, AiEditorJobRecord>();
  try {
    // Paginate through audit_logs because authenticated JWTs only have SELECT/INSERT
    // (no DELETE grant), so intermediate job snapshots accumulate and would otherwise
    // push older jobs past a single limit=120 query.
    for (let page = 0; page < AUDIT_LIST_MAX_PAGES; page++) {
      const offset = page * AUDIT_LIST_PAGE_SIZE;
      const url = `${sb.url}/rest/v1/audit_logs?entity_type=eq.${encodeURIComponent(
        AUDIT_JOB_ENTITY_TYPE
      )}&actor_id=eq.${encodeURIComponent(
        ownerUserId
      )}&select=entity_id,details,created_at&order=created_at.desc&limit=${AUDIT_LIST_PAGE_SIZE}&offset=${offset}`;
      const res = await fetchWithTimeout(url, { method: 'GET', headers }, 16_000);
      if (!res.ok) {
        if (page === 0) {
          return {
            jobs: [],
            ok: false,
            error: `تعذّر قراءة سجل المحرر الذكي من قاعدة البيانات (HTTP ${res.status}).`,
          };
        }
        break;
      }
      const rows = (await res.json()) as Array<{ entity_id?: string; details?: { job?: unknown } }>;
      if (!Array.isArray(rows) || rows.length === 0) break;

      for (const row of rows) {
        const parsed = parseJobRecord(row?.details?.job);
        if (!parsed || parsed.ownerUserId !== ownerUserId) continue;
        const existing = latestById.get(parsed.id);
        if (!existing || parsed.updatedAt >= existing.updatedAt) {
          latestById.set(parsed.id, parsed);
        }
      }

      if (rows.length < AUDIT_LIST_PAGE_SIZE || latestById.size >= MAX_STORED_JOBS) {
        break;
      }
    }

    const jobs = Array.from(latestById.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_STORED_JOBS);
    return { jobs, ok: true, error: null };
  } catch {
    return {
      jobs: Array.from(latestById.values())
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, MAX_STORED_JOBS),
      ok: latestById.size > 0,
      error: 'انقطع الاتصال مؤقتاً أثناء تحميل سجل مهام المحرر الذكي.',
    };
  }
}

async function writeJobToAuditLogs(
  env: AiRuntimeEnv,
  job: AiEditorJobRecord,
  vaultAuth?: VaultAuthContext
): Promise<{ ok: boolean; error?: string }> {
  const sb = getSupabaseConfig(env);
  if (!sb) return { ok: false, error: 'إعدادات Supabase غير متوفرة على الخادم.' };
  const headers = getSupabaseWriteHeaders(sb, vaultAuth);
  if (!headers) return { ok: false, error: 'لا يتوفر رمز جلسة صالح لحفظ المهمة في سجل قاعدة البيانات.' };
  try {
    const compacted = compactJobForAudit(job);
    const insertRes = await fetchWithTimeout(`${sb.url}/rest/v1/audit_logs`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({
        actor_id: job.ownerUserId,
        action: AUDIT_JOB_ACTION,
        entity_type: AUDIT_JOB_ENTITY_TYPE,
        entity_id: job.id,
        details: { schema: 1, job: compacted },
      }),
    });
    if (!insertRes.ok) {
      const errDetail = sanitizeProviderErrorText(await insertRes.text().catch(() => ''));
      return {
        ok: false,
        error: `تعذّر تثبيت سجل المهمة في قاعدة البيانات (HTTP ${insertRes.status})${
          errDetail ? `: ${errDetail.slice(0, 90)}` : ''
        }`,
      };
    }
    const insertedRows = (await insertRes.json().catch(() => [])) as Array<{ id?: string }>;
    const keepId = insertedRows?.[0]?.id;
    // Only attempt old-snapshot cleanup when service_role is present; authenticated JWTs
    // intentionally lack DELETE permission on public.audit_logs per existing RLS schema.
    if (keepId && sb.serviceRoleKey) {
      void fetchWithTimeout(
        `${sb.url}/rest/v1/audit_logs?entity_type=eq.${encodeURIComponent(
          AUDIT_JOB_ENTITY_TYPE
        )}&entity_id=eq.${encodeURIComponent(job.id)}&id=neq.${encodeURIComponent(keepId)}`,
        { method: 'DELETE', headers },
        6_000
      ).catch(() => {});
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بقاعدة البيانات لحفظ سجل المهمة.' };
  }
}

async function saveJobRecord(
  env: AiRuntimeEnv,
  job: AiEditorJobRecord,
  vaultAuth?: VaultAuthContext
): Promise<AiEditorJobRecord> {
  const sanitized: AiEditorJobRecord = {
    ...job,
    updatedAt: new Date().toISOString(),
    lastError: job.lastError ? sanitizeProviderErrorText(job.lastError) : null,
    attempts: job.attempts.slice(-MAX_ATTEMPTS_PER_JOB).map((a) => ({
      ...a,
      message: sanitizeProviderErrorText(a.message),
    })),
  };

  // Primary durable storage: Cloudflare KV if bound, else Supabase private audit_logs.
  const wroteKv = await writeJobToKv(env, sanitized);
  const auditWrite = await writeJobToAuditLogs(env, sanitized, vaultAuth);
  const persisted = wroteKv || auditWrite.ok;

  const finalRecord: AiEditorJobRecord = {
    ...sanitized,
    lastPersisted: persisted,
    storageWarning: persisted
      ? null
      : auditWrite.error ||
        'حُفظت المهمة مؤقتاً في ذاكرة الخادم فقط؛ قد لا تستمر بعد إعادة التشغيل ما لم يتوفر KV أو صلاحية حفظ سجل المهام.',
  };

  // Always mirror locally in memory for fast reads in Node.js server.ts
  memoryJobs.set(finalRecord.id, JSON.stringify(finalRecord));
  memoryJobIndex = [finalRecord.id, ...memoryJobIndex.filter((id) => id !== finalRecord.id)].slice(
    0,
    MAX_STORED_JOBS
  );

  return finalRecord;
}

async function loadJobRecord(
  env: AiRuntimeEnv,
  jobId: string,
  vaultAuth?: VaultAuthContext
): Promise<AiEditorJobRecord | null> {
  const candidates: AiEditorJobRecord[] = [];
  const kvJob = await readJobFromKv(env, jobId);
  if (kvJob) candidates.push(kvJob);
  if (!kvJob || !env.AI_CONFIG_KV) {
    const auditJob = await readJobFromAuditLogs(env, jobId, vaultAuth);
    if (auditJob) candidates.push(auditJob);
  }
  const memRaw = memoryJobs.get(jobId);
  if (memRaw) {
    try {
      const memJob = parseJobRecord(JSON.parse(memRaw));
      if (memJob) candidates.push(memJob);
    } catch {
      // ignore corrupted memory entry
    }
  }
  if (candidates.length === 0) return null;
  // Pick the newest snapshot by updatedAt
  candidates.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return candidates[0];
}

export async function listEditorJobsForOwner(
  env: AiRuntimeEnv,
  ownerUserId: string,
  vaultAuth?: VaultAuthContext,
  serverDrivenExecution = false
): Promise<AiEditorJobsListResponse> {
  const byId = new Map<string, AiEditorJobRecord>();

  if (env.AI_CONFIG_KV) {
    const ids = await readJobIndexFromKv(env);
    for (const id of ids.slice(0, MAX_STORED_JOBS)) {
      const job = await readJobFromKv(env, id);
      if (job && job.ownerUserId === ownerUserId) {
        byId.set(job.id, job);
      }
    }
  }

  const auditRes = await listJobsFromAuditLogs(env, ownerUserId, vaultAuth);
  for (const job of auditRes.jobs) {
    const existing = byId.get(job.id);
    if (!existing || job.updatedAt >= existing.updatedAt) {
      byId.set(job.id, job);
    }
  }

  // Merge local memory entries ONLY when fresher or when persistent store isn't populated
  for (const id of memoryJobIndex) {
    const raw = memoryJobs.get(id);
    if (!raw) continue;
    try {
      const job = parseJobRecord(JSON.parse(raw));
      if (!job || job.ownerUserId !== ownerUserId) continue;
      const existing = byId.get(job.id);
      if (!existing || job.updatedAt > existing.updatedAt) {
        byId.set(job.id, job);
      }
    } catch {
      // ignore
    }
  }

  const jobs = Array.from(byId.values())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_STORED_JOBS);

  const activeJob =
    jobs.find((j) => !j.cancelled && isJobInFlight(j)) ??
    jobs.find((j) => !j.cancelled && j.status === 'recoverable_error' && j.result && !j.savedDraft) ??
    null;

  const storageBackend = resolveJobStorageBackend(env, vaultAuth);
  const persistent =
    Boolean(env.AI_CONFIG_KV) || (storageBackend === 'supabase_vault' && auditRes.ok);
  const storageWarning = persistent
    ? null
    : auditRes.error ||
      'لا يتوفر تخزين خادم دائم مفعّل حالياً؛ ستبقى النسخة المحلية محفوظة في المتصفح مؤقتاً.';

  return {
    jobs,
    activeJob,
    stats: computeJobStats(jobs),
    storageBackend,
    persistent,
    serverDrivenExecution,
    storageWarning,
  };
}

export async function getEditorJobForOwner(
  env: AiRuntimeEnv,
  jobId: string,
  ownerUserId: string,
  vaultAuth?: VaultAuthContext
): Promise<AiEditorJobRecord | null> {
  const job = await loadJobRecord(env, jobId, vaultAuth);
  if (!job || job.ownerUserId !== ownerUserId) return null;
  return job;
}

export function isJobInFlight(job: AiEditorJobRecord): boolean {
  if (job.cancelled) return false;
  return (
    job.status === 'pending' ||
    job.status === 'processing' ||
    job.status === 'switching_provider' ||
    job.status === 'generated' ||
    job.status === 'saving'
  );
}

export function computeJobStats(jobs: AiEditorJobRecord[]): AiEditorJobStats {
  let succeededCount = 0;
  let failedCount = 0;
  let activeCount = 0;
  let savedDraftsCount = 0;
  let unsavedGeneratedCount = 0;
  let failoverEventsCount = 0;

  for (const job of jobs) {
    if (job.status === 'saved') succeededCount++;
    else if (job.status === 'failed') failedCount++;
    else if (isJobInFlight(job)) activeCount++;

    if (job.savedDraft?.id) savedDraftsCount++;
    else if (job.result && !job.savedDraft && !job.cancelled) unsavedGeneratedCount++;

    failoverEventsCount += job.failoverCount || 0;
  }

  return {
    totalJobs: jobs.length,
    succeededCount,
    failedCount,
    activeCount,
    savedDraftsCount,
    unsavedGeneratedCount,
    failoverEventsCount,
  };
}

export function shouldUseChunkedGeneration(req: AiEditorJobRequest): boolean {
  if (
    req.taskType === 'poem' ||
    req.taskType === 'topic_ideas' ||
    req.taskType === 'edit_text' ||
    req.taskType === 'proofread' ||
    req.taskType === 'critique' ||
    req.taskType === 'revision'
  ) {
    return false;
  }
  if (req.taskType === 'study' || req.taskType === 'dossier' || req.taskType === 'investigation') {
    return true;
  }
  return req.length === 'long' || req.length === 'research_10k' || req.length === 'research_15k' || (typeof req.targetWords === 'number' && req.targetWords >= 2000);
}

export function normalizeEditorJobRequest(body: Record<string, unknown>): AiEditorJobRequest | null {
  const prompt = sanitizeJobString(body.prompt, 8000);
  if (prompt.length < 4) return null;

  const rawTask = sanitizeJobString(body.taskType, 40) as AiContentTaskType;
  const taskType: AiContentTaskType = VALID_TASK_TYPES.has(rawTask) ? rawTask : 'article';
  const allowedLengths = new Set(['short', 'medium', 'long', 'research_10k', 'research_15k']);
  const length = (
    typeof body.length === 'string' && allowedLengths.has(body.length)
      ? body.length
      : 'medium'
  ) as AiEditorJobRequest['length'];
  const rawTargetWords = Number(body.targetWords);
  const targetWords =
    Number.isFinite(rawTargetWords) && rawTargetWords >= 300
      ? Math.min(15000, Math.round(rawTargetWords))
      : undefined;

  const clientCategories = Array.isArray(body.categories)
    ? body.categories
        .map((c) => {
          const obj = c as { slug?: unknown; name_ar?: unknown };
          const slug = sanitizeJobString(obj?.slug, 80);
          const name_ar = sanitizeJobString(obj?.name_ar, 100);
          return slug && name_ar ? { slug, name_ar } : null;
        })
        .filter((x): x is { slug: string; name_ar: string } => Boolean(x))
        .slice(0, 40)
    : [];

  const currentDraftRaw =
    body.currentDraft && typeof body.currentDraft === 'object' && !Array.isArray(body.currentDraft)
      ? (body.currentDraft as Partial<SmartEditorGeneratedDraft>)
      : null;

  const rawTargetArticleId = sanitizeJobString(body.targetArticleId, 80);
  const validTargetArticleId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawTargetArticleId
  )
    ? rawTargetArticleId
    : undefined;

  return {
    taskType,
    prompt,
    length,
    targetWords,
    categorySlug: sanitizeJobString(body.categorySlug, 80) || undefined,
    authorId: sanitizeJobString(body.authorId, 80) || undefined,
    toneNote: sanitizeJobString(body.toneNote, 600) || undefined,
    previousTitle: sanitizeJobString(body.previousTitle, 200) || undefined,
    targetArticleId: validTargetArticleId,
    currentDraft: currentDraftRaw,
    history: sanitizeJobHistory(body.history, 10, 2200),
    includeArchive: body.includeArchive !== false,
    categories: clientCategories.length > 0 ? clientCategories : DEFAULT_EDITORIAL_CATEGORIES,
  };
}

export function buildSmartEditorDraftFromParsed(params: {
  parsed: Record<string, unknown>;
  taskType: AiContentTaskType;
  categories: Array<{ slug: string; name_ar: string }>;
  preferredCategorySlug?: string;
  currentDraftRaw?: Partial<SmartEditorGeneratedDraft> | null;
  credential: ResolvedActiveCredential;
  failoverUsed: boolean;
  attemptsCount: number;
  attemptedProviders: string[];
}): SmartEditorGeneratedDraft {
  const { parsed, taskType, categories, preferredCategorySlug = '', currentDraftRaw } = params;
  const categoryMap = new Map(categories.map((c) => [c.slug, c.name_ar]));

  const defaultKindForTask: SmartEditorGeneratedDraft['targetKind'] =
    taskType === 'poem'
      ? 'poem'
      : taskType === 'investigation' || taskType === 'study'
      ? 'investigation'
      : taskType === 'dossier'
      ? 'dossier'
      : taskType === 'dialogue'
      ? 'dialogue'
      : taskType === 'revision' &&
        currentDraftRaw?.targetKind &&
        VALID_TARGET_KINDS.has(currentDraftRaw.targetKind)
      ? currentDraftRaw.targetKind
      : 'article';

  const rawKind = sanitizeJobString(parsed.targetKind, 30) as SmartEditorGeneratedDraft['targetKind'];
  const targetKind =
    taskType === 'poem'
      ? 'poem'
      : VALID_TARGET_KINDS.has(rawKind)
      ? rawKind
      : defaultKindForTask;

  const rawCatSlug = sanitizeJobString(parsed.suggestedCategorySlug, 80);
  const resolvedCatSlug = categoryMap.has(rawCatSlug)
    ? rawCatSlug
    : categoryMap.has(preferredCategorySlug)
    ? preferredCategorySlug
    : taskType === 'revision' &&
      currentDraftRaw?.suggestedCategorySlug &&
      categoryMap.has(currentDraftRaw.suggestedCategorySlug)
    ? currentDraftRaw.suggestedCategorySlug
    : taskType === 'poem'
    ? 'poetry'
    : categories[0]?.slug ?? 'literature';
  const resolvedCatName = categoryMap.get(resolvedCatSlug) ?? 'الأدب';

  const rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
  const blocks: SmartEditorBlock[] = rawBlocks
    .map((item) => {
      const b = item as Record<string, unknown>;
      const bt = sanitizeJobString(b?.block_type, 30) as SmartEditorBlock['block_type'];
      if (!VALID_BLOCK_TYPES.has(bt)) return null;
      const cleanBlock: SmartEditorBlock = { block_type: bt };
      if (typeof b.text === 'string' && b.text.trim()) {
        cleanBlock.text = b.text.trim().slice(0, 10000);
      }
      if (typeof b.title === 'string' && b.title.trim()) {
        cleanBlock.title = b.title.trim().slice(0, 200);
      }
      if (typeof b.attribution === 'string' && b.attribution.trim()) {
        cleanBlock.attribution = b.attribution.trim().slice(0, 200);
      }
      if (bt === 'list' && Array.isArray(b.items)) {
        cleanBlock.items = sanitizeJobStringArray(b.items, 30, 500);
        cleanBlock.ordered = b.ordered === true;
      }
      if (bt === 'image') {
        const imgUrl = sanitizeSafeMediaUrl(b.url);
        if (!imgUrl) return null;
        cleanBlock.url = imgUrl;
        if (typeof b.alt === 'string' && b.alt.trim()) {
          cleanBlock.alt = b.alt.trim().slice(0, 250);
        }
        if (typeof b.caption === 'string' && b.caption.trim()) {
          cleanBlock.caption = b.caption.trim().slice(0, 350);
        }
        if (typeof b.sourceName === 'string' && b.sourceName.trim()) {
          cleanBlock.sourceName = b.sourceName.trim().slice(0, 120);
        }
      }
      return cleanBlock;
    })
    .filter((x): x is SmartEditorBlock => Boolean(x))
    .slice(0, 75);

  const rawSources = Array.isArray(parsed.sources) ? parsed.sources : [];
  const sources: SmartEditorSource[] = rawSources
    .map((item) => {
      const s = item as Record<string, unknown>;
      const source_name = sanitizeJobString(s?.source_name, 160);
      const title = sanitizeJobString(s?.title, 240);
      const url = sanitizeSafeExternalUrl(s?.url);
      if (!source_name && !title) return null;
      return {
        source_name: source_name || 'مرجع',
        title: title || source_name,
        url,
      };
    })
    .filter((x): x is SmartEditorSource => Boolean(x))
    .slice(0, 15);

  const rawIdeas = Array.isArray(parsed.topicIdeas) ? parsed.topicIdeas : [];
  const topicIdeas: SmartEditorTopicIdea[] = rawIdeas
    .map((item) => {
      const idea = item as Record<string, unknown>;
      const ideaTitle = sanitizeJobString(idea?.title, 200);
      const angle = sanitizeJobString(idea?.angle, 400);
      if (!ideaTitle) return null;
      const ideaCat = sanitizeJobString(idea?.suggestedCategorySlug, 80);
      const ideaKindRaw = sanitizeJobString(
        idea?.suggestedKind,
        30
      ) as SmartEditorTopicIdea['suggestedKind'];
      return {
        title: ideaTitle,
        angle,
        suggestedCategorySlug: categoryMap.has(ideaCat) ? ideaCat : resolvedCatSlug,
        suggestedKind: VALID_TARGET_KINDS.has(ideaKindRaw) ? ideaKindRaw : 'article',
      };
    })
    .filter((x): x is SmartEditorTopicIdea => Boolean(x))
    .slice(0, 12);

  const editorialNotes = sanitizeJobStringArray(parsed.editorialNotes, 15, 500);
  const providerEntry = getProviderEntry(params.credential.provider);
  const title =
    sanitizeJobString(parsed.title, 220) ||
    sanitizeJobString(currentDraftRaw?.title, 220) ||
    'مسودة تحريرية جديدة';

  return {
    taskType,
    targetKind,
    title,
    subtitle: sanitizeJobString(parsed.subtitle, 300),
    excerpt: sanitizeJobString(parsed.excerpt, 600),
    suggestedCategorySlug: resolvedCatSlug,
    suggestedCategoryName: resolvedCatName,
    seoTitle: sanitizeJobString(parsed.seoTitle, 160) || title,
    seoDescription: sanitizeJobString(parsed.seoDescription, 300),
    keywords: sanitizeJobStringArray(parsed.keywords, 12, 60),
    blocks,
    poemBody: typeof parsed.poemBody === 'string' ? parsed.poemBody.trim().slice(0, 15000) : '',
    poetryType: sanitizeJobString(parsed.poetryType, 60) || 'قصيدة نثر',
    sources,
    coverSuggestion: sanitizeJobString(parsed.coverSuggestion, 500),
    suggestedCoverUrl:
      CATEGORY_DEFAULT_COVER[resolvedCatSlug] ?? '/editorial-covers/cover-02-literature.jpg',
    coverCaption: sanitizeJobString(parsed.coverCaption, 300),
    inlineImageNotes: sanitizeJobStringArray(parsed.inlineImageNotes, 8, 300),
    editorialNotes,
    copyrightNotice:
      sanitizeJobString(parsed.copyrightNotice, 400) ||
      'يُرجى التحقق البشري من دقة المراجع والروابط وحقوق النشر قبل الاعتماد النهائي للنشر.',
    topicIdeas,
    topicFocus: sanitizeJobString(parsed.topicFocus, 260) || sanitizeJobString(currentDraftRaw?.topicFocus, 260) || title,
    imageSearchKeywords: sanitizeJobStringArray(parsed.imageSearchKeywords, 6, 90),
    coverVisualConcept: sanitizeJobString(parsed.coverVisualConcept, 500),
    providerLabel: providerEntry?.shortLabel ?? params.credential.provider,
    modelUsed: params.credential.model,
    failoverUsed: params.failoverUsed,
    attemptsCount: params.attemptsCount,
    attemptedProviders: params.attemptedProviders,
  };
}

function normalizeOutlineFromParsed(
  parsed: Record<string, unknown>,
  req: AiEditorJobRequest,
  credential: ResolvedActiveCredential
): AiEditorJobOutline {
  const categoryMap = new Map(req.categories.map((c) => [c.slug, c.name_ar]));
  const rawKind = sanitizeJobString(parsed.targetKind, 30) as SmartEditorGeneratedDraft['targetKind'];
  const defaultKind: SmartEditorGeneratedDraft['targetKind'] =
    req.taskType === 'investigation' || req.taskType === 'study'
      ? 'investigation'
      : req.taskType === 'dossier'
      ? 'dossier'
      : req.taskType === 'dialogue'
      ? 'dialogue'
      : 'article';
  const rawCat = sanitizeJobString(parsed.suggestedCategorySlug, 80);
  const suggestedCategorySlug = categoryMap.has(rawCat)
    ? rawCat
    : req.categorySlug && categoryMap.has(req.categorySlug)
    ? req.categorySlug
    : req.categories[0]?.slug ?? 'literature';

  const sections = Array.isArray(parsed.sections)
    ? parsed.sections
        .map((s) => {
          const obj = s as { heading?: unknown; keyPoints?: unknown };
          const heading = sanitizeJobString(obj?.heading, 180);
          const keyPoints = sanitizeJobStringArray(obj?.keyPoints, 6, 320);
          return heading ? { heading, keyPoints } : null;
        })
        .filter((x): x is { heading: string; keyPoints: string[] } => Boolean(x))
        .slice(0, 8)
    : [];

  const sources: SmartEditorSource[] = Array.isArray(parsed.sources)
    ? parsed.sources
        .map((s) => {
          const obj = s as { source_name?: unknown; title?: unknown; url?: unknown };
          const source_name = sanitizeJobString(obj?.source_name, 160);
          const title = sanitizeJobString(obj?.title, 240);
          if (!source_name && !title) return null;
          return {
            source_name: source_name || 'مرجع',
            title: title || source_name,
            url: sanitizeSafeExternalUrl(obj?.url),
          };
        })
        .filter((x): x is SmartEditorSource => Boolean(x))
        .slice(0, 12)
    : [];

  const title = sanitizeJobString(parsed.title, 220) || 'مسودة تحريرية جديدة';
  return {
    targetKind: VALID_TARGET_KINDS.has(rawKind) ? rawKind : defaultKind,
    title,
    subtitle: sanitizeJobString(parsed.subtitle, 300),
    excerpt: sanitizeJobString(parsed.excerpt, 600),
    suggestedCategorySlug,
    seoTitle: sanitizeJobString(parsed.seoTitle, 160) || title,
    seoDescription: sanitizeJobString(parsed.seoDescription, 300),
    keywords: sanitizeJobStringArray(parsed.keywords, 12, 60),
    sections:
      sections.length > 0
        ? sections
        : [
            { heading: 'مدخل وسياق عام', keyPoints: ['تأطير الموضوع وطرح سؤاله الرئيسي'] },
            { heading: 'التحليل الرئيسي', keyPoints: ['مناقشة المحاور الجوهرية بالأمثلة والشواهد'] },
            { heading: 'خاتمة مفتوحة', keyPoints: ['تلخيص الخلاصات الفكرية والتحريرية'] },
          ],
    sources,
    coverSuggestion: sanitizeJobString(parsed.coverSuggestion, 500),
    provider: credential.provider,
    model: credential.model,
  };
}

function estimateReadingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function buildServerArticleBlocks(
  draft: SmartEditorGeneratedDraft
): Array<{ block_order: number; block_type: string; content: Record<string, unknown> }> {
  const base: Array<{ block_order: number; block_type: string; content: Record<string, unknown> }> = draft.blocks
    .filter((b) => VALID_BLOCK_TYPES.has(b.block_type))
    .map((b, idx) => ({
      block_order: idx,
      block_type: b.block_type,
      content: {
        ...(b.text !== undefined ? { text: b.text } : {}),
        ...(b.title !== undefined ? { title: b.title } : {}),
        ...(b.attribution !== undefined ? { attribution: b.attribution } : {}),
        ...(b.items !== undefined ? { items: b.items } : {}),
        ...(b.ordered !== undefined ? { ordered: b.ordered } : {}),
        ...(b.block_type === 'image' && b.url !== undefined ? { url: b.url } : {}),
        ...(b.block_type === 'image' && b.alt !== undefined ? { alt: b.alt } : {}),
        ...(b.block_type === 'image' && b.caption !== undefined ? { caption: b.caption } : {}),
      },
    }));

  const cleanedSources = (draft.sources ?? [])
    .filter((s) => s.title.trim() || s.source_name.trim())
    .map((s, idx) => ({
      id: `ai-src-${idx}`,
      source_name: s.source_name.trim() || 'مرجع',
      title: s.title.trim() || s.source_name.trim(),
      url: sanitizeSafeExternalUrl(s.url) || '',
      open_in_new_tab: true,
    }));

  if (cleanedSources.length > 0) {
    const fallbackText = cleanedSources
      .map((src, idx) => {
        const label =
          src.source_name && src.title
            ? `${src.source_name} — ${src.title}`
            : src.title || src.source_name;
        return `${idx + 1}. ${label}${src.url ? ` (${src.url})` : ''}`;
      })
      .join('\n');

    base.push({
      block_order: base.length,
      block_type: 'callout',
      content: {
        role: 'sources',
        title: 'المصادر والمراجع',
        text: fallbackText,
        sources: cleanedSources,
      },
    });
  }
  return base;
}

function buildBodyTextForArticle(draft: SmartEditorGeneratedDraft): string {
  if (draft.targetKind === 'poem') {
    return (draft.poemBody || '').trim();
  }
  return draft.blocks
    .map((b) => {
      if (b.block_type === 'image') return b.caption || '';
      if (b.block_type === 'list') return (b.items ?? []).join('\n');
      return [b.title, b.text, b.attribution].filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 45_000);
}

/**
 * Idempotently persists a generated Smart Editor draft into the EXISTING
 * public.articles + public.article_blocks + public.audit_logs tables.
 *
 * STRICT INVARIANTS:
 * - Always status='draft', is_visible=false, is_featured=false, is_editors_pick=false.
 * - Never auto-publishes.
 * - Never creates duplicate drafts (reuses job.savedDraft?.id or deterministic slug).
 * - Verifies persistence via immediate readback SELECT before returning success.
 */
function formatSaveHttpError(status: number, rawBody: string): string {
  const cleaned = sanitizeProviderErrorText(rawBody).slice(0, 160);
  if (status === 401) {
    return 'انتهت صلاحية الجلسة أو أنها غير صالحة (HTTP 401). أعد تسجيل الدخول ثم أعد محاولة الحفظ.';
  }
  if (status === 403) {
    return 'رفضت قاعدة البيانات صلاحية الحفظ (HTTP 403 / RLS). تأكد من أن الحساب يملك صلاحية المؤسس الأعلى.';
  }
  if (status === 409) {
    return `تعارض في البيانات أثناء الحفظ (HTTP 409).${cleaned ? ` ${cleaned}` : ''}`;
  }
  return `تعذّر حفظ المسودة في قاعدة البيانات (HTTP ${status}). تم الاحتفاظ بالمحتوى لإعادة محاولة الحفظ.${
    cleaned ? ` ${cleaned}` : ''
  }`;
}

export async function saveGeneratedDraftToSupabase(
  env: AiRuntimeEnv,
  job: AiEditorJobRecord,
  vaultAuth?: VaultAuthContext
): Promise<AiEditorSavedDraftMeta> {
  if (!job.result) {
    throw new Error('لا توجد نتيجة مولّدة جاهزة للحفظ بعد.');
  }
  const sb = getSupabaseConfig(env);
  if (!sb) {
    throw new Error('إعدادات قاعدة البيانات غير متوفرة لحفظ المسودة تلقائياً.');
  }
  const headers = getSupabaseWriteHeaders(sb, vaultAuth);
  if (!headers) {
    throw new Error('تعذّر التحقق من صلاحية الحفظ في قاعدة البيانات.');
  }

  const draft = job.result;
  const isPoem = draft.targetKind === 'poem';
  const expectedBlocks = isPoem ? [] : buildServerArticleBlocks(draft);

  const readbackArticle = async (
    articleId: string,
    updatedExisting: boolean
  ): Promise<AiEditorSavedDraftMeta> => {
    const res = await fetchWithTimeout(
      `${sb.url}/rest/v1/articles?id=eq.${encodeURIComponent(
        articleId
      )}&select=id,slug,title,kind,status,is_visible&limit=1`,
      { method: 'GET', headers }
    );
    if (!res.ok) {
      throw new Error(formatSaveHttpError(res.status, await res.text().catch(() => '')));
    }
    const rows = (await res.json()) as Array<{
      id?: string;
      slug?: string;
      title?: string;
      kind?: SmartEditorGeneratedDraft['targetKind'];
      status?: string;
      is_visible?: boolean;
    }>;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row?.id || row.status !== 'draft') {
      throw new Error('لم يؤكّد الخادم بقاء المادة بحالة مسودة بعد الحفظ.');
    }

    let blocksCount = 0;
    if (!isPoem) {
      const blkRes = await fetchWithTimeout(
        `${sb.url}/rest/v1/article_blocks?article_id=eq.${encodeURIComponent(
          row.id
        )}&select=id`,
        { method: 'GET', headers }
      );
      if (blkRes.ok) {
        const blkRows = (await blkRes.json().catch(() => [])) as Array<{ id?: string }>;
        blocksCount = Array.isArray(blkRows) ? blkRows.length : 0;
      }
      if (expectedBlocks.length > 0 && blocksCount === 0) {
        throw new Error('حُفظ عنوان المسودة لكن تعذّر تأكيد حفظ فقرات النص. تم الاحتفاظ بالنص الكامل لإعادة الحفظ.');
      }
    }

    return {
      id: row.id,
      slug: row.slug,
      title: row.title || draft.title,
      kind: row.kind || draft.targetKind,
      status: 'draft',
      is_visible: false,
      savedAt: new Date().toISOString(),
      verifiedByReadback: true,
      updatedExisting,
      blocksCount,
    };
  };

  // Helper: best-effort category UUID resolution
  const resolveCategoryId = async (): Promise<string | null> => {
    if (!draft.suggestedCategorySlug) return null;
    try {
      const catRes = await fetchWithTimeout(
        `${sb.url}/rest/v1/categories?slug=eq.${encodeURIComponent(
          draft.suggestedCategorySlug
        )}&select=id&limit=1`,
        { method: 'GET', headers },
        6_000
      );
      if (catRes.ok) {
        const catRows = (await catRes.json()) as Array<{ id?: string }>;
        if (catRows?.[0]?.id) return catRows[0].id;
      }
    } catch {
      // ignore non-fatal lookup error
    }
    return null;
  };

  const buildArticleWriteFields = (categoryId: string | null) => {
    const bodyText = buildBodyTextForArticle(draft);
    const keywordsLine =
      draft.keywords?.length > 0 ? ` — الكلمات المفتاحية: ${draft.keywords.join('، ')}` : '';
    const seoDescBase = (draft.seoDescription || draft.excerpt || '').slice(0, 290);
    return {
      title: draft.title.trim() || 'مسودة تحريرية جديدة',
      subtitle: (draft.subtitle ?? '').trim(),
      excerpt: (draft.excerpt ?? '').trim() || seoDescBase,
      cover_image_url: (draft.suggestedCoverUrl ?? '').trim() || null,
      cover_caption: (draft.coverCaption ?? '').trim(),
      author_id: job.request.authorId || null,
      category_id: categoryId,
      kind: draft.targetKind,
      poetry_type: isPoem ? draft.poetryType || 'قصيدة نثر' : null,
      body_text: bodyText,
      status: 'draft' as const,
      is_featured: false,
      is_editors_pick: false,
      is_visible: false,
      allow_comments: true,
      reading_time_minutes: estimateReadingMinutes(bodyText),
      published_at: null,
      scheduled_at: null,
      seo_title: (draft.seoTitle || draft.title || '').trim().slice(0, 160) || null,
      seo_description: `${seoDescBase}${keywordsLine}`.slice(0, 320) || null,
    };
  };

  const replaceBlocksSafely = async (articleId: string): Promise<void> => {
    if (isPoem) return;
    // Backup existing blocks in case replacement fails
    let previousBlocks: Array<{
      article_id: string;
      block_order: number;
      block_type: string;
      content: Record<string, unknown>;
    }> = [];
    try {
      const prevRes = await fetchWithTimeout(
        `${sb.url}/rest/v1/article_blocks?article_id=eq.${encodeURIComponent(
          articleId
        )}&select=block_order,block_type,content&order=block_order.asc`,
        { method: 'GET', headers }
      );
      if (prevRes.ok) {
        const rows = (await prevRes.json().catch(() => [])) as Array<{
          block_order: number;
          block_type: string;
          content: Record<string, unknown>;
        }>;
        if (Array.isArray(rows)) {
          previousBlocks = rows.map((r) => ({
            article_id: articleId,
            block_order: r.block_order,
            block_type: r.block_type,
            content: r.content,
          }));
        }
      }
    } catch {
      previousBlocks = [];
    }

    const delRes = await fetchWithTimeout(
      `${sb.url}/rest/v1/article_blocks?article_id=eq.${encodeURIComponent(articleId)}`,
      { method: 'DELETE', headers }
    );
    if (!delRes.ok) {
      throw new Error(formatSaveHttpError(delRes.status, await delRes.text().catch(() => '')));
    }

    if (expectedBlocks.length > 0) {
      const blockRows = expectedBlocks.map((b) => ({
        article_id: articleId,
        block_order: b.block_order,
        block_type: b.block_type,
        content: b.content,
      }));
      const blocksRes = await fetchWithTimeout(`${sb.url}/rest/v1/article_blocks`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify(blockRows),
      });
      if (!blocksRes.ok) {
        // Restore previous blocks so the existing draft never ends up empty
        if (previousBlocks.length > 0) {
          void fetchWithTimeout(`${sb.url}/rest/v1/article_blocks`, {
            method: 'POST',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify(previousBlocks),
          }).catch(() => {});
        }
        throw new Error('تعذّر تحديث فقرات المسودة في قاعدة البيانات. تم الاحتفاظ بالنص الكامل لإعادة الحفظ.');
      }
    }
  };

  // 1. If already saved in an earlier attempt of THIS job, verify via readback and return (idempotent)
  if (job.savedDraft?.id) {
    try {
      return await readbackArticle(job.savedDraft.id, Boolean(job.savedDraft.updatedExisting));
    } catch {
      // Fall through to target / deterministic slug lookup below
    }
  }

  // 2. If revising an existing saved DRAFT (targetArticleId), UPDATE it instead of creating a duplicate!
  if (job.request.targetArticleId) {
    const checkRes = await fetchWithTimeout(
      `${sb.url}/rest/v1/articles?id=eq.${encodeURIComponent(
        job.request.targetArticleId
      )}&select=id,status&limit=1`,
      { method: 'GET', headers }
    );
    if (checkRes.ok) {
      const rows = (await checkRes.json().catch(() => [])) as Array<{ id?: string; status?: string }>;
      const targetRow = rows?.[0];
      if (targetRow?.id) {
        if (targetRow.status !== 'draft') {
          throw new Error(
            'المادة المرتبطة لم تعد بحالة مسودة (قد تكون منشورة). حُفظ النص المعدّل هنا ولن يُعدّل المقال المنشور تلقائياً.'
          );
        }
        const categoryId = await resolveCategoryId();
        const patchPayload = {
          ...buildArticleWriteFields(categoryId),
          updated_at: new Date().toISOString(),
        };
        const patchRes = await fetchWithTimeout(
          `${sb.url}/rest/v1/articles?id=eq.${encodeURIComponent(targetRow.id)}`,
          {
            method: 'PATCH',
            headers: { ...headers, Prefer: 'return=representation' },
            body: JSON.stringify(patchPayload),
          }
        );
        if (!patchRes.ok) {
          throw new Error(formatSaveHttpError(patchRes.status, await patchRes.text().catch(() => '')));
        }
        await replaceBlocksSafely(targetRow.id);
        const verified = await readbackArticle(targetRow.id, true);

        void fetchWithTimeout(
          `${sb.url}/rest/v1/audit_logs`,
          {
            method: 'POST',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({
              actor_id: job.ownerUserId,
              action: 'update_article',
              entity_type: 'articles',
              entity_id: verified.id,
              details: {
                source: 'smart_editor',
                generation_job_id: job.id,
                updated_existing: true,
                title: verified.title,
                status: 'draft',
                provider: job.winningProvider,
                model: job.winningModel,
              },
            }),
          },
          6_000
        ).catch(() => {});

        return verified;
      }
    }
  }

  const deterministicSlug = `ai-job-${job.id.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 12)}`;

  // 3. Check if an article with the deterministic job slug already exists (prevents duplicates on retries)
  const existingRes = await fetchWithTimeout(
    `${sb.url}/rest/v1/articles?slug=eq.${encodeURIComponent(
      deterministicSlug
    )}&select=id,slug,title,kind,status,is_visible&limit=1`,
    { method: 'GET', headers }
  );
  if (existingRes.ok) {
    const existingRows = (await existingRes.json()) as Array<{
      id?: string;
      slug?: string;
      title?: string;
      kind?: SmartEditorGeneratedDraft['targetKind'];
      status?: string;
    }>;
    if (existingRows?.[0]?.id && existingRows[0].status === 'draft') {
      return readbackArticle(existingRows[0].id, false);
    }
  }

  // 4. Insert new draft record
  const categoryId = await resolveCategoryId();
  const insertPayload = {
    slug: deterministicSlug,
    created_by: job.ownerUserId,
    ...buildArticleWriteFields(categoryId),
  };

  const articleRes = await fetchWithTimeout(`${sb.url}/rest/v1/articles`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=representation' },
    body: JSON.stringify(insertPayload),
  });

  if (!articleRes.ok) {
    throw new Error(formatSaveHttpError(articleRes.status, await articleRes.text().catch(() => '')));
  }

  const inserted = (await articleRes.json()) as Array<{ id?: string }>;
  const savedId = inserted?.[0]?.id;
  if (!savedId) {
    throw new Error('لم يُرجع الخادم معرّف المسودة بعد الحفظ.');
  }

  // 5. Insert article_blocks (for non-poems)
  if (!isPoem && expectedBlocks.length > 0) {
    const blockRows = expectedBlocks.map((b) => ({
      article_id: savedId,
      block_order: b.block_order,
      block_type: b.block_type,
      content: b.content,
    }));
    const blocksRes = await fetchWithTimeout(`${sb.url}/rest/v1/article_blocks`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify(blockRows),
    });
    if (!blocksRes.ok) {
      // Delete partial article header so save retry stays clean and doesn't leave an empty draft
      void fetchWithTimeout(
        `${sb.url}/rest/v1/articles?id=eq.${encodeURIComponent(savedId)}`,
        { method: 'DELETE', headers },
        6_000
      ).catch(() => {});
      throw new Error(
        `تعذّر حفظ فقرات المسودة في قاعدة البيانات (HTTP ${blocksRes.status}). تم الاحتفاظ بالنص الكامل لإعادة الحفظ.`
      );
    }
  }

  // 6. Mandatory readback verification
  const verified = await readbackArticle(savedId, false);

  // 7. Tag in audit_logs so existing fetchSmartEditorArticleIds() detects it automatically
  void fetchWithTimeout(
    `${sb.url}/rest/v1/audit_logs`,
    {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        actor_id: job.ownerUserId,
        action: 'create_article',
        entity_type: 'articles',
        entity_id: verified.id,
        details: {
          source: 'smart_editor',
          generation_job_id: job.id,
          title: verified.title,
          status: 'draft',
          provider: job.winningProvider,
          model: job.winningModel,
        },
      }),
    },
    6_000
  ).catch(() => {});

  return verified;
}

export async function createOrReuseEditorJob(params: {
  env: AiRuntimeEnv;
  ownerUserId: string;
  idempotencyKey: string;
  request: AiEditorJobRequest;
  vaultAuth?: VaultAuthContext;
}): Promise<
  | { ok: true; job: AiEditorJobRecord; reused: boolean }
  | { ok: false; status: number; error: string; activeJob?: AiEditorJobRecord }
> {
  const cleanKey = sanitizeJobString(params.idempotencyKey, 96) || generateJobId();
  const existingList = await listEditorJobsForOwner(
    params.env,
    params.ownerUserId,
    params.vaultAuth
  );

  // Idempotent return if same idempotencyKey already created a job
  const sameKeyJob = existingList.jobs.find((j) => j.idempotencyKey === cleanKey);
  if (sameKeyJob) {
    return { ok: true, job: sameKeyJob, reused: true };
  }

  // Prevent launching competing duplicate jobs for the same founder while one is actively running
  const now = Date.now();
  const normalizedPrompt = params.request.prompt.trim().replace(/\s+/g, ' ');
  const competing = existingList.jobs.find((j) => {
    if (j.cancelled || !isJobInFlight(j)) return false;
    const updatedMs = Date.parse(j.updatedAt || j.createdAt || '');
    return j.leaseUntil > now || (Number.isFinite(updatedMs) && now - updatedMs < ACTIVE_JOB_STALE_MS);
  });
  if (competing) {
    const samePrompt =
      competing.request.taskType === params.request.taskType &&
      competing.request.prompt.trim().replace(/\s+/g, ' ') === normalizedPrompt;
    if (samePrompt) {
      return { ok: true, job: competing, reused: true };
    }
    return {
      ok: false,
      status: 409,
      error: 'توجد مهمة تحريرية قيد التنفيذ حالياً. انتظر اكتمالها أو ألغِها قبل بدء مهمة جديدة.',
      activeJob: competing,
    };
  }

  const { chain } = await resolveCredentialChain(params.env, params.vaultAuth);
  if (chain.length === 0) {
    return {
      ok: false,
      status: 503,
      error:
        'لم يتم تفعيل أي مفتاح ذكاء اصطناعي بعد. انتقل إلى «إعدادات الذكاء الاصطناعي» لإضافة مفتاح وتفعيله.',
    };
  }

  const useChunked = shouldUseChunkedGeneration(params.request);
  const nowIso = new Date().toISOString();
  const firstCred = chain[0];

  const newJob: AiEditorJobRecord = {
    id: generateJobId(),
    ownerUserId: params.ownerUserId,
    idempotencyKey: cleanKey,
    status: 'pending',
    stage: 'queued',
    statusMessage: 'جارٍ استلام الطلب...',
    createdAt: nowIso,
    updatedAt: nowIso,
    startedAt: null,
    completedAt: null,
    cancelled: false,
    request: params.request,
    useChunkedGeneration: useChunked,
    providerIndex: 0,
    providerCount: chain.length,
    currentProvider: firstCred.provider,
    currentKeyLabel: firstCred.label,
    currentModel: firstCred.model,
    winningProvider: null,
    winningKeyLabel: null,
    winningModel: null,
    failoverUsed: false,
    failoverCount: 0,
    outline: null,
    result: null,
    savedDraft: null,
    leaseUntil: 0,
    saveAttempts: 0,
    lastError: null,
    lastErrorCode: null,
    recoverableReason: null,
    attempts: [],
  };

  const saved = await saveJobRecord(params.env, newJob, params.vaultAuth);
  return { ok: true, job: saved, reused: false };
}

function appendAttempt(job: AiEditorJobRecord, attempt: AiEditorJobAttempt): AiEditorJobAttempt[] {
  return [...job.attempts, attempt].slice(-MAX_ATTEMPTS_PER_JOB);
}

/**
 * Executes ONE bounded durable step of an editor job.
 * - On Cloudflare Pages Functions: called step-by-step by the client so no single HTTP request times out.
 * - On Node.js server.ts: called in a genuine server-side async loop with generous timeouts.
 */
export async function advanceEditorJobStep(params: {
  env: AiRuntimeEnv;
  jobId: string;
  ownerUserId: string;
  vaultAuth?: VaultAuthContext;
  geminiCaller?: GeminiServerCaller;
  executionMode?: 'step' | 'node_background';
}): Promise<{
  job: AiEditorJobRecord | null;
  leaseActive: boolean;
  shouldContinue: boolean;
}> {
  const job = await getEditorJobForOwner(
    params.env,
    params.jobId,
    params.ownerUserId,
    params.vaultAuth
  );
  if (!job) {
    return { job: null, leaseActive: false, shouldContinue: false };
  }
  if (job.cancelled) {
    return { job, leaseActive: false, shouldContinue: false };
  }
  if (job.status === 'saved' || job.status === 'failed') {
    return { job, leaseActive: false, shouldContinue: false };
  }
  if (job.status === 'recoverable_error' && job.recoverableReason === 'save_failed') {
    // Wait for explicit save-only retry unless caller invoked saveEditorJobDraftOnly
    return { job, leaseActive: false, shouldContinue: false };
  }

  const now = Date.now();
  if (job.leaseUntil > now) {
    return { job, leaseActive: true, shouldContinue: false };
  }

  const leaseMs =
    params.executionMode === 'node_background' ? NODE_BG_LEASE_MS : DEFAULT_STEP_LEASE_MS;

  // PHASE A: If result already generated, execute SAVE phase ONLY (never re-generate!)
  if (job.result) {
    const leasedJob = await saveJobRecord(
      params.env,
      {
        ...job,
        status: 'saving',
        stage: 'saving',
        statusMessage: 'جارٍ حفظ المسودة...',
        leaseUntil: Date.now() + 30_000,
        saveAttempts: job.saveAttempts + 1,
      },
      params.vaultAuth
    );
    const saved = await runSavePhase(params.env, leasedJob, params.vaultAuth);
    return { job: saved, leaseActive: false, shouldContinue: false };
  }

  // Resolve current enabled provider chain (respects admin priority & preferPrimary)
  const { chain, policy } = await resolveCredentialChain(params.env, params.vaultAuth);
  const effectiveChain = (policy.autoFailoverEnabled ? chain : chain.slice(0, 1)).slice(0, 6);

  if (effectiveChain.length === 0) {
    const failed = await saveJobRecord(
      params.env,
      {
        ...job,
        status: 'failed',
        statusMessage: 'لم يُعثر على أي مزود ذكاء اصطناعي مفعّل.',
        lastError: 'أضف مفتاح API وفعّله من إعدادات الذكاء الاصطناعي ثم أعد المحاولة.',
        lastErrorCode: 'invalid_key',
        completedAt: new Date().toISOString(),
        leaseUntil: 0,
      },
      params.vaultAuth
    );
    return { job: failed, leaseActive: false, shouldContinue: false };
  }

  const credIdx = Math.min(Math.max(0, job.providerIndex), effectiveChain.length - 1);
  const cred = effectiveChain[credIdx];
  const providerEntry = getProviderEntry(cred.provider);
  const isOutlinePhase = job.useChunkedGeneration && !job.outline;

  const workingJob = await saveJobRecord(
    params.env,
    {
      ...job,
      status: job.failoverCount > 0 && job.status === 'switching_provider' ? 'switching_provider' : 'processing',
      stage: isOutlinePhase ? 'outline' : 'draft',
      statusMessage:
        job.status === 'switching_provider'
          ? `جارٍ الانتقال إلى مزود احتياطي (${providerEntry?.shortLabel ?? cred.provider})...`
          : isOutlinePhase
          ? 'جارٍ الاتصال بالذكاء الاصطناعي وبناء الهيكل التحريري...'
          : 'جارٍ إعداد المادة التحريرية...',
      startedAt: job.startedAt || new Date().toISOString(),
      providerCount: effectiveChain.length,
      currentProvider: cred.provider,
      currentKeyLabel: cred.label,
      currentModel: cred.model,
      leaseUntil: Date.now() + leaseMs,
    },
    params.vaultAuth
  );

  // Optional read-only published archive context (best effort, never fails job)
  let archiveItems: RetrievedMagazineItem[] = [];
  if (
    workingJob.request.includeArchive !== false &&
    workingJob.request.taskType !== 'proofread' &&
    workingJob.request.prompt.length >= 6
  ) {
    try {
      const archiveSearch = await searchPublishedMagazine(
        workingJob.request.prompt.slice(0, 240),
        params.env,
        5
      );
      archiveItems = archiveSearch.matched;
    } catch {
      archiveItems = [];
    }
  }

  const startedAt = Date.now();
  const systemInstruction = buildSmartEditorSystemInstruction(workingJob.request.categories);
  const categoryMap = new Map(workingJob.request.categories.map((c) => [c.slug, c.name_ar]));
  const preferredCategorySlug =
    workingJob.request.categorySlug && categoryMap.has(workingJob.request.categorySlug)
      ? workingJob.request.categorySlug
      : undefined;

  const timeoutOverride =
    params.executionMode === 'node_background'
      ? isOutlinePhase
        ? 45_000
        : 120_000
      : isOutlinePhase
      ? 26_000
      : 46_000;

  try {
    if (isOutlinePhase) {
      const outlinePrompt = buildSmartEditorOutlinePrompt({
        taskType: workingJob.request.taskType,
        prompt: workingJob.request.prompt,
        length: workingJob.request.length,
        targetWords: workingJob.request.targetWords,
        preferredCategorySlug,
        toneNote: workingJob.request.toneNote,
        archiveItems,
      });

      let outlineUsage: AiReturnedUsage | null = null;
      const rawOutline = await runAiCompletion({
        provider: cred.provider,
        model: cred.model,
        apiKey: cred.apiKey,
        cloudflareAccountId: cred.cloudflareAccountId,
        systemInstruction,
        prompt: outlinePrompt,
        history: workingJob.request.history,
        jsonSchema: SMART_EDITOR_OUTLINE_JSON_SCHEMA,
        expectJson: true,
        taskMode: 'editor_short',
        timeoutMsOverride: timeoutOverride,
        geminiCaller: params.geminiCaller,
        onUsage: (u) => {
          outlineUsage = u;
        },
      });
      await recordAiOperation(
        params.env,
        {
          provider: cred.provider,
          model: cred.model,
          taskType: mapContentTaskToOperationKind(workingJob.request.taskType),
          surface: 'editor_job_outline',
          ok: true,
          latencyMs: Date.now() - startedAt,
          usage: outlineUsage,
          fallbackUsed: workingJob.failoverUsed,
        },
        params.vaultAuth
      ).catch(() => {});
      const parsedOutline = extractJsonFromText(rawOutline);
      if (!parsedOutline) {
        throw new AiProviderError(
          'أعاد النموذج هيكلاً غير مطابق للصيغة المطلوبة.',
          502,
          'empty_response'
        );
      }

      const outline = normalizeOutlineFromParsed(parsedOutline, workingJob.request, cred);
      if (cred.keyId) {
        await recordKeyRuntimeOutcome(params.env, cred.keyId, { ok: true }, params.vaultAuth).catch(() => {});
      }

      const afterOutline = await saveJobRecord(
        params.env,
        {
          ...workingJob,
          status: 'processing',
          stage: 'draft',
          statusMessage: 'جارٍ إعداد المادة التحريرية وفق الهيكل المعتمد...',
          outline,
          leaseUntil: 0,
          lastError: null,
          lastErrorCode: null,
          attempts: appendAttempt(workingJob, {
            at: new Date().toISOString(),
            phase: 'outline',
            provider: cred.provider,
            keyLabel: cred.label,
            model: cred.model,
            ok: true,
            durationMs: Date.now() - startedAt,
            message: 'تم بناء الهيكل التحريري بنجاح.',
          }),
        },
        params.vaultAuth
      );
      return { job: afterOutline, leaseActive: false, shouldContinue: true };
    }

    const detectedRevision =
      workingJob.request.taskType === 'revision' && workingJob.request.currentDraft
        ? detectRevisionScope(
            workingJob.request.prompt,
            Array.isArray(workingJob.request.currentDraft.blocks)
              ? workingJob.request.currentDraft.blocks
              : []
          )
        : null;

    // Long-form sequential multi-chapter generation for deep studies (3,500–15,000 words)
    const targetWordsTotal = resolveTargetWords(
      workingJob.request.length,
      workingJob.request.targetWords
    );
    let parsedDraft: Record<string, unknown> | null = null;
    let draftUsage: AiReturnedUsage | null = null;

    if (
      targetWordsTotal >= 3500 &&
      workingJob.outline &&
      Array.isArray(workingJob.outline.sections) &&
      workingJob.outline.sections.length >= 2
    ) {
      const sections = workingJob.outline.sections;
      const allHeadings = sections.map((s) => s.heading);
      const perChapterWords = Math.max(
        600,
        Math.min(2000, Math.round(targetWordsTotal / sections.length))
      );
      const assembledBlocks: Array<Record<string, unknown>> = [];
      let rollingSummary = '';

      for (let idx = 0; idx < sections.length; idx += 1) {
        const sec = sections[idx];
        const chapterPrompt = buildSmartEditorChapterPrompt({
          taskType: workingJob.request.taskType,
          prompt: workingJob.request.prompt,
          outlineTitle: workingJob.outline.title,
          chapterIndex: idx,
          totalChapters: sections.length,
          chapterHeading: sec.heading,
          chapterKeyPoints: sec.keyPoints || [],
          targetChapterWords: perChapterWords,
          previousContextSummary: rollingSummary,
          allHeadings,
          toneNote: workingJob.request.toneNote,
        });

        const rawChapter = await runAiCompletion({
          provider: cred.provider,
          model: cred.model,
          apiKey: cred.apiKey,
          cloudflareAccountId: cred.cloudflareAccountId,
          systemInstruction,
          prompt: chapterPrompt,
          history: [],
          expectJson: true,
          taskMode: 'editor_long',
          timeoutMsOverride: Math.max(timeoutOverride, 90_000),
          geminiCaller: params.geminiCaller,
          onUsage: (u) => {
            draftUsage = u;
          },
        });

        const parsedChapter = extractJsonFromText(rawChapter);
        const chapBlocks = Array.isArray(parsedChapter?.blocks)
          ? (parsedChapter!.blocks as Array<Record<string, unknown>>)
          : [];

        if (chapBlocks.length > 0) {
          assembledBlocks.push(...chapBlocks);
          const snippet = chapBlocks
            .filter((b) => typeof b?.text === 'string' && String(b.text).trim())
            .slice(-2)
            .map((b) => String(b.text).trim().slice(0, 220))
            .join(' ');
          rollingSummary = `${rollingSummary}\n- ${sec.heading}: ${snippet}`.trim().slice(-1800);
        } else {
          assembledBlocks.push({ block_type: 'heading2', text: sec.heading });
          if (rawChapter.trim()) {
            assembledBlocks.push({ block_type: 'paragraph', text: rawChapter.trim() });
            rollingSummary = `${rollingSummary}\n- ${sec.heading}: ${rawChapter.trim().slice(0, 220)}`.trim().slice(-1800);
          }
        }
      }

      parsedDraft = {
        targetKind: workingJob.request.taskType === 'dossier' ? 'dossier' : 'article',
        title: workingJob.outline.title,
        subtitle: workingJob.outline.subtitle || '',
        excerpt: workingJob.outline.excerpt || '',
        suggestedCategorySlug: workingJob.outline.suggestedCategorySlug || preferredCategorySlug || 'studies-research',
        keywords: [],
        blocks: assembledBlocks,
        sources: workingJob.outline.sources || [],
      };
    } else {
      // Standard single-pass or outline-expanded generation
      const draftPrompt = workingJob.outline
        ? buildSmartEditorExpandFromOutlinePrompt({
            taskType: workingJob.request.taskType,
            prompt: workingJob.request.prompt,
            length: workingJob.request.length,
            targetWords: workingJob.request.targetWords,
            toneNote: workingJob.request.toneNote,
            outline: workingJob.outline,
            archiveItems,
          })
        : buildSmartEditorUserPrompt({
            taskType: workingJob.request.taskType,
            prompt: workingJob.request.prompt,
            length: workingJob.request.length,
            targetWords: workingJob.request.targetWords,
            preferredCategorySlug,
            toneNote: workingJob.request.toneNote,
            previousTitle: workingJob.request.previousTitle,
            currentDraft: workingJob.request.currentDraft,
            revisionScopeNote: detectedRevision?.scopeNote,
            archiveItems,
          });

      const isLongTask =
        workingJob.request.length === 'long' ||
        targetWordsTotal >= 2000 ||
        workingJob.request.taskType === 'study' ||
        workingJob.request.taskType === 'dossier' ||
        workingJob.request.taskType === 'investigation' ||
        workingJob.request.taskType === 'revision';

      const rawDraft = await runAiCompletion({
        provider: cred.provider,
        model: cred.model,
        apiKey: cred.apiKey,
        cloudflareAccountId: cred.cloudflareAccountId,
        systemInstruction,
        prompt: draftPrompt,
        history: workingJob.outline ? [] : workingJob.request.history,
        jsonSchema: SMART_EDITOR_JSON_SCHEMA,
        expectJson: true,
        taskMode: isLongTask ? 'editor_long' : 'editor_short',
        timeoutMsOverride: timeoutOverride,
        geminiCaller: params.geminiCaller,
        onUsage: (u) => {
          draftUsage = u;
        },
      });
      parsedDraft = extractJsonFromText(rawDraft);
    }

    await recordAiOperation(
      params.env,
      {
        provider: cred.provider,
        model: cred.model,
        taskType: mapContentTaskToOperationKind(workingJob.request.taskType),
        surface: 'editor_job_draft',
        ok: true,
        latencyMs: Date.now() - startedAt,
        usage: draftUsage,
        fallbackUsed: workingJob.failoverUsed,
      },
      params.vaultAuth
    ).catch(() => {});

    if (!parsedDraft) {
      throw new AiProviderError(
        'أعاد النموذج نصاً غير مطابق للصيغة التحريرية المطلوبة.',
        502,
        'empty_response'
      );
    }

    // Re-check cancellation before committing result
    const latestCheck = await loadJobRecord(params.env, workingJob.id, params.vaultAuth);
    if (latestCheck?.cancelled) {
      return { job: latestCheck, leaseActive: false, shouldContinue: false };
    }

    const attemptedLabels = Array.from(
      new Set([
        ...workingJob.attempts
          .filter((a) => a.provider && a.model)
          .map((a) => `${getProviderEntry(a.provider!)?.shortLabel ?? a.provider} (${a.model})`),
        `${providerEntry?.shortLabel ?? cred.provider} (${cred.model})`,
      ])
    );

    let draft = buildSmartEditorDraftFromParsed({
      parsed: parsedDraft,
      taskType: workingJob.request.taskType,
      categories: workingJob.request.categories,
      preferredCategorySlug,
      currentDraftRaw: workingJob.request.currentDraft,
      credential: cred,
      failoverUsed: workingJob.failoverUsed,
      attemptsCount: workingJob.attempts.length + 1,
      attemptedProviders: attemptedLabels,
    });

    // Ensure outline metadata carries over cleanly if draft omitted title/seo
    if (workingJob.outline) {
      if (!draft.title || draft.title === 'مسودة تحريرية جديدة') {
        draft.title = workingJob.outline.title;
      }
      if (!draft.subtitle && workingJob.outline.subtitle) {
        draft.subtitle = workingJob.outline.subtitle;
      }
      if (!draft.excerpt && workingJob.outline.excerpt) {
        draft.excerpt = workingJob.outline.excerpt;
      }
      if (draft.sources.length === 0 && workingJob.outline.sources.length > 0) {
        draft.sources = workingJob.outline.sources;
      }
    }

    // Enforce surgical revision preservation on targeted edits
    if (workingJob.request.taskType === 'revision' && workingJob.request.currentDraft) {
      const guarded = applySurgicalRevisionGuard({
        currentDraft: workingJob.request.currentDraft,
        candidateDraft: draft,
        revisionPrompt: workingJob.request.prompt,
      });
      draft = guarded.draft;
    }

    // Run mandatory internal pre-approval quality gate
    draft.qualityReview = runInternalQualityReview({
      draft,
      requestPrompt: workingJob.request.prompt,
    });

    if (cred.keyId) {
      await recordKeyRuntimeOutcome(params.env, cred.keyId, { ok: true }, params.vaultAuth).catch(() => {});
    }

    await recordDiagnosticEvents(
      params.env,
      workingJob.failoverUsed
        ? [
            {
              surface: 'editor',
              taskType: workingJob.request.taskType,
              provider: cred.provider,
              keyLabel: cred.label,
              model: cred.model,
              errorCode: null,
              errorCategory: 'ok',
              httpStatus: 200,
              message: `نجح التبديل التلقائي إلى ${cred.label} (${cred.model}) وأُعدّت المادة التحريرية.`,
              attemptedFailover: true,
              failoverSucceeded: true,
              allFailed: false,
            },
          ]
        : [],
      {
        at: new Date().toISOString(),
        taskType: workingJob.request.taskType,
        provider: cred.provider,
        keyLabel: cred.label,
        model: cred.model,
        failoverUsed: workingJob.failoverUsed,
        attempts: workingJob.attempts.length + 1,
      },
      params.vaultAuth
    ).catch(() => {});

    // Persist generated result BEFORE attempting Supabase draft save (protects content forever!)
    const generatedJob = await saveJobRecord(
      params.env,
      {
        ...workingJob,
        status: 'generated',
        stage: 'saving',
        statusMessage: 'اكتمل التوليد — جارٍ الحفظ كمسودة...',
        winningProvider: cred.provider,
        winningKeyLabel: cred.label,
        winningModel: cred.model,
        result: draft,
        leaseUntil: 0,
        lastError: null,
        lastErrorCode: null,
        recoverableReason: null,
        attempts: appendAttempt(workingJob, {
          at: new Date().toISOString(),
          phase: 'draft',
          provider: cred.provider,
          keyLabel: cred.label,
          model: cred.model,
          ok: true,
          durationMs: Date.now() - startedAt,
          message: 'اكتمل توليد المادة التحريرية بنجاح وجارٍ التحقق من حفظها كمسودة.',
        }),
      },
      params.vaultAuth
    );

    // Immediately trigger automatic draft save step for Node.js mode,
    // or return shouldContinue: true on Cloudflare so the client invokes the fast save step cleanly.
    if (params.executionMode === 'node_background') {
      const savedJob = await runSavePhase(params.env, generatedJob, params.vaultAuth);
      return { job: savedJob, leaseActive: false, shouldContinue: false };
    }
    return { job: generatedJob, leaseActive: false, shouldContinue: true };
  } catch (rawErr) {
    const err =
      rawErr instanceof AiProviderError
        ? rawErr
        : new AiProviderError(
            sanitizeProviderErrorText(
              rawErr instanceof Error ? rawErr.message : String(rawErr),
              cred.apiKey
            ) || 'تعذّر إتمام الاتصال بمزود الذكاء الاصطناعي.',
            502,
            'upstream_error'
          );

    if (cred.keyId) {
      await recordKeyRuntimeOutcome(
        params.env,
        cred.keyId,
        {
          ok: false,
          status: err.code === 'quota_exceeded' ? 'quota_exceeded' : 'error',
          errorCode: err.code,
          errorMessage: err.message,
        },
        params.vaultAuth
      ).catch(() => {});
    }

    const hasNextProvider = credIdx + 1 < effectiveChain.length;
    const canFailover = hasNextProvider && isFailoverEligibleError(err);

    await recordDiagnosticEvents(
      params.env,
      [
        {
          surface: 'editor',
          taskType: workingJob.request.taskType,
          provider: cred.provider,
          keyLabel: cred.label,
          model: cred.model,
          errorCode: err.code,
          errorCategory: errorCodeToCategory(err.code),
          httpStatus: err.httpStatus,
          message: sanitizeProviderErrorText(err.message, cred.apiKey),
          attemptedFailover: canFailover || workingJob.failoverUsed,
          failoverSucceeded: false,
          allFailed: !canFailover,
        },
      ],
      null,
      params.vaultAuth
    ).catch(() => {});

    const updatedAttempts = appendAttempt(workingJob, {
      at: new Date().toISOString(),
      phase: isOutlinePhase ? 'outline' : 'draft',
      provider: cred.provider,
      keyLabel: cred.label,
      model: cred.model,
      ok: false,
      errorCode: err.code,
      httpStatus: err.httpStatus,
      durationMs: Date.now() - startedAt,
      message: sanitizeProviderErrorText(err.message, cred.apiKey),
    });

    if (canFailover) {
      const nextCred = effectiveChain[credIdx + 1];
      const nextLabel = getProviderEntry(nextCred.provider)?.shortLabel ?? nextCred.provider;
      // Preserve validated outline checkpoint cleanly — never mix partial draft output across providers!
      const switched = await saveJobRecord(
        params.env,
        {
          ...workingJob,
          status: 'switching_provider',
          stage: workingJob.outline ? 'draft' : 'outline',
          statusMessage: `جارٍ الانتقال إلى مزود احتياطي (${nextLabel})...`,
          providerIndex: credIdx + 1,
          currentProvider: nextCred.provider,
          currentKeyLabel: nextCred.label,
          currentModel: nextCred.model,
          failoverUsed: true,
          failoverCount: workingJob.failoverCount + 1,
          leaseUntil: 0,
          lastError: sanitizeProviderErrorText(err.message, cred.apiKey),
          lastErrorCode: err.code,
          attempts: updatedAttempts,
        },
        params.vaultAuth
      );
      return { job: switched, leaseActive: false, shouldContinue: true };
    }

    const failed = await saveJobRecord(
      params.env,
      {
        ...workingJob,
        status: 'failed',
        statusMessage: 'تعذّر إتمام إعداد المادة حالياً.',
        leaseUntil: 0,
        completedAt: new Date().toISOString(),
        lastError:
          effectiveChain.length > 1
            ? 'تعذّرت الاستجابة من المزود الأساسي والاحتياطي حالياً. راجع حالة المفاتيح في الإعدادات أو أعد المحاولة.'
            : sanitizeProviderErrorText(err.message, cred.apiKey),
        lastErrorCode: err.code,
        recoverableReason: 'generation_retryable',
        attempts: updatedAttempts,
      },
      params.vaultAuth
    );
    return { job: failed, leaseActive: false, shouldContinue: false };
  }
}

async function runSavePhase(
  env: AiRuntimeEnv,
  job: AiEditorJobRecord,
  vaultAuth?: VaultAuthContext
): Promise<AiEditorJobRecord> {
  const startedAt = Date.now();
  try {
    const savedDraft = await saveGeneratedDraftToSupabase(env, job, vaultAuth);
    return await saveJobRecord(
      env,
      {
        ...job,
        status: 'saved',
        stage: 'done',
        statusMessage: 'تم حفظ المسودة بنجاح',
        savedDraft,
        completedAt: new Date().toISOString(),
        leaseUntil: 0,
        lastError: null,
        lastErrorCode: null,
        recoverableReason: null,
        attempts: appendAttempt(job, {
          at: new Date().toISOString(),
          phase: 'save',
          provider: job.winningProvider ?? undefined,
          keyLabel: job.winningKeyLabel ?? undefined,
          model: job.winningModel ?? undefined,
          ok: true,
          durationMs: Date.now() - startedAt,
          message: 'تم حفظ المسودة والتحقق منها داخل قاعدة البيانات (حالة مسودة، مخفية).',
        }),
      },
      vaultAuth
    );
  } catch (err) {
    const msg = sanitizeProviderErrorText(
      err instanceof Error ? err.message : 'تعذّر حفظ المسودة في قاعدة البيانات.'
    );
    return await saveJobRecord(
      env,
      {
        ...job,
        status: 'recoverable_error',
        stage: 'saving',
        statusMessage: 'تم إعداد النص وحفظه مؤقتاً، لكن تعذّر حفظه في المسودات حالياً.',
        leaseUntil: 0,
        lastError: msg,
        recoverableReason: 'save_failed',
        attempts: appendAttempt(job, {
          at: new Date().toISOString(),
          phase: 'save',
          ok: false,
          durationMs: Date.now() - startedAt,
          message: msg,
        }),
      },
      vaultAuth
    );
  }
}

/**
 * Retries saving an ALREADY-GENERATED draft to public.articles WITHOUT re-calling any AI provider.
 */
export async function saveEditorJobDraftOnly(params: {
  env: AiRuntimeEnv;
  jobId: string;
  ownerUserId: string;
  vaultAuth?: VaultAuthContext;
}): Promise<AiEditorJobRecord | null> {
  const job = await getEditorJobForOwner(
    params.env,
    params.jobId,
    params.ownerUserId,
    params.vaultAuth
  );
  if (!job) return null;
  if (!job.result) {
    return job;
  }
  if (job.status === 'saved' && job.savedDraft?.id) {
    return job;
  }
  if (job.saveAttempts >= MAX_SAVE_RETRIES && job.status === 'recoverable_error') {
    // Allow explicit manual retry to reset counter safely
  }
  const savingJob = await saveJobRecord(
    params.env,
    {
      ...job,
      status: 'saving',
      stage: 'saving',
      statusMessage: 'جارٍ إعادة حفظ المسودة...',
      leaseUntil: Date.now() + 30_000,
      saveAttempts: job.saveAttempts + 1,
    },
    params.vaultAuth
  );
  return runSavePhase(params.env, savingJob, params.vaultAuth);
}

/**
 * Resumes/retries a failed or recoverable job cleanly.
 * If job.result already exists, ONLY retries saving (never duplicates generation!).
 */
export async function retryEditorJob(params: {
  env: AiRuntimeEnv;
  jobId: string;
  ownerUserId: string;
  vaultAuth?: VaultAuthContext;
}): Promise<AiEditorJobRecord | null> {
  const job = await getEditorJobForOwner(
    params.env,
    params.jobId,
    params.ownerUserId,
    params.vaultAuth
  );
  if (!job) return null;
  if (job.status === 'saved') return job;

  if (job.result) {
    return saveEditorJobDraftOnly(params);
  }

  const { chain } = await resolveCredentialChain(params.env, params.vaultAuth);
  if (chain.length === 0) {
    return saveJobRecord(
      params.env,
      {
        ...job,
        status: 'failed',
        lastError: 'لم يتم تفعيل أي مفتاح ذكاء اصطناعي بعد.',
        lastErrorCode: 'invalid_key',
        leaseUntil: 0,
      },
      params.vaultAuth
    );
  }

  return saveJobRecord(
    params.env,
    {
      ...job,
      cancelled: false,
      status: 'pending',
      stage: job.outline ? 'draft' : 'queued',
      statusMessage: 'جارٍ إعادة المحاولة...',
      providerIndex: 0,
      providerCount: chain.length,
      currentProvider: chain[0].provider,
      currentKeyLabel: chain[0].label,
      currentModel: chain[0].model,
      leaseUntil: 0,
      completedAt: null,
      lastError: null,
      lastErrorCode: null,
      recoverableReason: null,
    },
    params.vaultAuth
  );
}

export async function cancelEditorJob(params: {
  env: AiRuntimeEnv;
  jobId: string;
  ownerUserId: string;
  vaultAuth?: VaultAuthContext;
}): Promise<AiEditorJobRecord | null> {
  const job = await getEditorJobForOwner(
    params.env,
    params.jobId,
    params.ownerUserId,
    params.vaultAuth
  );
  if (!job) return null;
  if (job.status === 'saved') return job;

  return saveJobRecord(
    params.env,
    {
      ...job,
      cancelled: true,
      status: job.result ? 'recoverable_error' : 'failed',
      statusMessage: job.result
        ? 'تم إيقاف المتابعة مع الاحتفاظ بالنص المولّد للحفظ لاحقاً.'
        : 'تم إلغاء المهمة بناءً على طلبك.',
      recoverableReason: job.result ? 'save_failed' : null,
      completedAt: new Date().toISOString(),
      leaseUntil: 0,
    },
    params.vaultAuth
  );
}
