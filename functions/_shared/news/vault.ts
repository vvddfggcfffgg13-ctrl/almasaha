/**
 * Isolated storage layer for ALMASAHA NEWS & SITE CONTROL.
 * Uses ONLY existing Supabase tables (zero new tables created!):
 *   - public.site_settings (public read, admin write):
 *       * key = 'site_control'         -> Site Control button/section visibility
 *       * key = 'news_config'          -> News Coverage Control, time cutoff, RSS sources, metrics & public AI meta
 *       * key = 'news_items'           -> Published news items (100% isolated from public.articles)
 *       * key = 'news_cover_templates' -> Saved ALMASAHA COVER STUDIO favorite templates
 *   - public.audit_logs (admin-only RLS):
 *       * entity_type = 'news_ai_vault_snapshot', entity_id = 'news_ai_vault_v1'
 *         -> Schema v2 multi-key AES-256-GCM encrypted Gemini API key pool exclusively
 *            for the Newsroom AI Engine. Backwards-compatible with v1 single-key snapshots.
 *            COMPLETELY ISOLATED from Smart Editor (ai_vault_v1).
 *       * entity_type = 'news_draft_queue', entity_id = 'news_queue_v1'
 *         -> Admin-only review/pending_ai/rejected/archived news queue + logs.
 *
 * Also mirrors to Cloudflare KV when AI_CONFIG_KV or NEWS_CONFIG_KV is bound.
 * Never leaks raw keys to browser responses or error logs.
 */

import {
  decryptApiKey,
  encryptApiKey,
  maskApiKey,
} from '../ai/crypto.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import type { SavedCoverTemplate } from '../../../src/lib/newsCoverConfig.ts';
import {
  createDefaultNewsConfig,
  DEFAULT_NEWS_FALLBACK_MODELS,
  NEWS_GEMINI_MODELS,
  normalizeNewsConfig,
  type NewsAiConfigResponse,
  type NewsAiKeySource,
  type NewsApiKeyStatus,
  type NewsArchiveRestoreState,
  type NewsConfig,
  type NewsItem,
  type NewsLogEntry,
  type NewsOpenRouterConfigResponse,
  type NewsOpenRouterPriority,
  type NewsOpenRouterTaskId,
  type NewsRunHistoryEntry,
  type NewsSchedulerState,
  type NewsSchedulerTaskId,
  type NewsSearchProviderConfig,
  type PublicNewsApiKeyEntry,
} from '../../../src/lib/newsTypes.ts';
import {
  createDefaultSiteControlConfig,
  normalizeSiteControlConfig,
  type SiteControlConfig,
} from '../../../src/lib/siteControl.ts';

export interface NewsRuntimeEnv extends AiRuntimeEnv {
  NEWS_CONFIG_KV?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
    delete?: (key: string) => Promise<void>;
  };
  NEWS_LOCK?: {
    idFromName: (name: string) => unknown;
    get: (id: unknown) => { fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> };
  };
  NEWS_LOCK_SERVICE?: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };
  NEWS_LOCK_WORKER_URL?: string;
  NEWS_CRON_SECRET?: string;
  NEWS_GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  GNEWS_API_KEY?: string;
  NEWS_API_KEY?: string;
  EUROPEANA_API_KEY?: string;
  SMITHSONIAN_API_KEY?: string;
  DPLA_API_KEY?: string;
  FLICKR_API_KEY?: string;
  GOOGLE_CSE_API_KEY?: string;
  GOOGLE_CSE_CX?: string;
  BING_SEARCH_API_KEY?: string;
  PINTEREST_ACCESS_TOKEN?: string;
  YOUTUBE_API_KEY?: string;
}

const SITE_CONTROL_KEY = 'site_control';
const NEWS_CONFIG_KEY = 'news_config';
const NEWS_ITEMS_KEY = 'news_items';
const NEWS_COVER_TEMPLATES_KEY = 'news_cover_templates';

const KV_SITE_CONTROL_KEY = 'almasaha:site_control:v1';
const KV_NEWS_CONFIG_KEY = 'almasaha:news_config:v1';
const KV_NEWS_ITEMS_KEY = 'almasaha:news_items:v1';
const KV_NEWS_QUEUE_KEY = 'almasaha:news_queue:v1';
const KV_NEWS_AI_VAULT_KEY = 'almasaha:news_ai_vault:v1';
const KV_NEWS_COVER_TEMPLATES_KEY = 'almasaha:news_cover_templates:v1';
const KV_NEWS_ARCHIVE_RESTORE_KEY = 'almasaha:news_archive_restore:v1';
const KV_NEWS_SCHEDULERS_KEY = 'almasaha:news_schedulers:v1';
const KV_NEWS_OPENROUTER_VAULT_KEY = 'almasaha:news_openrouter_vault:v1';

const AUDIT_NEWS_VAULT_ENTITY = 'news_ai_vault_snapshot';
const AUDIT_NEWS_VAULT_ID = 'news_ai_vault_v1';
const AUDIT_NEWS_VAULT_ACTION = 'news_ai_vault_sync';

const AUDIT_NEWS_OPENROUTER_ENTITY = 'news_openrouter_vault_snapshot';
const AUDIT_NEWS_OPENROUTER_ID = 'news_openrouter_vault_v1';
const AUDIT_NEWS_OPENROUTER_ACTION = 'news_openrouter_vault_sync';

const AUDIT_NEWS_QUEUE_ENTITY = 'news_draft_queue';
const AUDIT_NEWS_QUEUE_ID = 'news_queue_v1';
const AUDIT_NEWS_QUEUE_ACTION = 'news_queue_sync';

const AUDIT_NEWS_ARCHIVE_RESTORE_ENTITY = 'news_archive_restore_state';
const AUDIT_NEWS_ARCHIVE_RESTORE_ID = 'news_archive_restore_v1';
const AUDIT_NEWS_ARCHIVE_RESTORE_ACTION = 'news_archive_restore_sync';

const AUDIT_NEWS_SCHEDULERS_ENTITY = 'news_schedulers_state';
const AUDIT_NEWS_SCHEDULERS_ID = 'news_schedulers_v1';
const AUDIT_NEWS_SCHEDULERS_ACTION = 'news_schedulers_sync';

const SUPABASE_TIMEOUT_MS = 10_000;
const MAX_PUBLISHED_ITEMS = 400;
const MAX_QUEUE_ITEMS = 600;
const MAX_LOGS = 200;
const MAX_RUN_HISTORY = 60;
const MAX_KEYS = 12;

export interface NewsQueuePayload {
  items: NewsItem[];
  logs: NewsLogEntry[];
  runHistory?: NewsRunHistoryEntry[];
  updatedAt: string;
}

export interface StoredNewsApiKey {
  id: string;
  label: string;
  encryptedKey: string;
  maskedKey: string;
  enabled: boolean;
  isPrimary: boolean;
  priority: number; // 0 = highest
  status: NewsApiKeyStatus;
  lastUsedAt: string | null;
  lastTestedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastHttpStatus: number | null;
  consecutiveFailures: number;
  cooldownUntil: string | null;
  totalCalls: number;
  totalFailures: number;
  createdAt: string;
}

interface NewsAiVaultPayload {
  version: 2;
  // Legacy v1 compatibility fields (kept synced with primary key metadata)
  encryptedKey: string | null;
  maskedKey: string | null;
  // v2 multi-key pool
  keys: StoredNewsApiKey[];
  activeKeyId: string | null;
  autoFailoverEnabled: boolean;
  preferPrimary: boolean;
  enabled: boolean;
  model: string;
  fallbackModels: string[];
  lastTestedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestError: string | null;
  updatedAt: string;
}

export interface ResolvedNewsGeminiKey {
  id: string;
  label: string;
  apiKey: string;
  maskedKey: string;
  isPrimary: boolean;
  keySource: NewsAiKeySource;
  model: string;
  fallbackModels: string[];
  enabled: boolean;
  inCooldown: boolean;
  cooldownUntil: string | null;
}

// Local dev memory fallbacks (used only when neither KV nor Supabase credentials exist)
let memSiteControl: SiteControlConfig | null = null;
let memNewsConfig: NewsConfig | null = null;
let memNewsItems: NewsItem[] | null = null;
let memNewsQueue: NewsQueuePayload | null = null;
let memNewsAiVault: NewsAiVaultPayload | null = null;
let memNewsOpenRouterVault: NewsOpenRouterVaultPayload | null = null;
let memCoverTemplates: SavedCoverTemplate[] | null = null;
let memArchiveRestoreState: NewsArchiveRestoreState | null = null;
let memSchedulerState: NewsSchedulerState | null = null;

export const NEWS_LOCK_OBJECT_NAME = 'global-newsroom-lock';
const NEWS_LOCK_TIMEOUT_MS = 6_000;

export type NewsLockBackend = 'durable_object';
export type NewsLockTransport = 'do_binding' | 'service_binding' | 'worker_http' | 'unconfigured';
export type NewsLockScope = 'ingest' | 'ai' | 'publish' | 'full';

export interface PersistentNewsLock {
  owner: string;
  trigger: string;
  scope?: NewsLockScope;
  backend?: NewsLockBackend;
  startedAt: string;
  heartbeatAt: string;
  expiresAt: string;
  leaseVersion?: number;
}

export interface PersistentLockAcquireResult {
  acquired: boolean;
  unavailable: boolean;
  lock: PersistentNewsLock | null;
  token: string | null;
  recoveredStale: boolean;
  expiredOwner: string | null;
  expiredAt: string | null;
  backend: NewsLockBackend;
  transport: NewsLockTransport;
  reason: 'acquired' | 'conflict' | 'unavailable';
  error: string | null;
}

export interface PersistentLockHeartbeatResult {
  renewed: boolean;
  unavailable: boolean;
  expired: boolean;
  backend: NewsLockBackend;
  reason: 'renewed' | 'missing' | 'expired' | 'token_mismatch' | 'unavailable';
  error: string | null;
}

export interface PersistentLockReleaseResult {
  released: boolean;
  unavailable: boolean;
  reason:
    | 'released'
    | 'already_absent'
    | 'expired_and_cleared'
    | 'owner_mismatch_expired_cleared'
    | 'token_mismatch'
    | 'unavailable';
  backend: NewsLockBackend;
  error: string | null;
}

export interface PersistentLockStatusResult {
  ok: boolean;
  backend: NewsLockBackend;
  transport: NewsLockTransport;
  locked: boolean;
  expired: boolean;
  unavailable: boolean;
  lock: PersistentNewsLock | null;
  error: string | null;
}

interface LockKvBinding {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
  delete?: (key: string) => Promise<void>;
}

function getKv(env: NewsRuntimeEnv): LockKvBinding | null {
  return (env.NEWS_CONFIG_KV || env.AI_CONFIG_KV || null) as LockKvBinding | null;
}

export function resolveLockTransport(env: NewsRuntimeEnv): NewsLockTransport {
  if (env.NEWS_LOCK && typeof env.NEWS_LOCK.idFromName === 'function' && typeof env.NEWS_LOCK.get === 'function') {
    return 'do_binding';
  }
  if (env.NEWS_LOCK_SERVICE && typeof env.NEWS_LOCK_SERVICE.fetch === 'function') {
    return 'service_binding';
  }
  if (typeof env.NEWS_LOCK_WORKER_URL === 'string' && env.NEWS_LOCK_WORKER_URL.trim().startsWith('http')) {
    return 'worker_http';
  }
  return 'unconfigured';
}

export function resolveLockBackend(env: NewsRuntimeEnv): NewsLockBackend {
  void env;
  return 'durable_object';
}

function getEncryptionSecret(env: NewsRuntimeEnv): string | null {
  const s = (env.AI_KEY_ENCRYPTION_SECRET ?? '').trim();
  return s.length >= 16 ? s : null;
}

function getEnvNewsGeminiKeys(env: NewsRuntimeEnv): Array<{ id: string; label: string; apiKey: string; source: NewsAiKeySource }> {
  const list: Array<{ id: string; label: string; apiKey: string; source: NewsAiKeySource }> = [];
  const dedicated = (env.NEWS_GEMINI_API_KEY ?? '').trim();
  if (dedicated.length >= 15) {
    list.push({
      id: 'env_news',
      label: 'متغير الخادم (NEWS_GEMINI_API_KEY)',
      apiKey: dedicated,
      source: 'env_news',
    });
  }
  const sharedEnv = (env.GEMINI_API_KEY ?? '').trim();
  if (sharedEnv.length >= 15 && sharedEnv !== dedicated) {
    list.push({
      id: 'env_gemini',
      label: 'متغير الخادم الاحتياطي (GEMINI_API_KEY)',
      apiKey: sharedEnv,
      source: 'env_gemini',
    });
  }
  return list;
}

export function getSearchProviderStatus(
  env: NewsRuntimeEnv,
  config: NewsConfig
): NewsSearchProviderConfig {
  const hasGnews = Boolean((env.GNEWS_API_KEY ?? '').trim());
  const hasNewsApi = Boolean((env.NEWS_API_KEY ?? '').trim());
  const configured = hasGnews || hasNewsApi;
  const provider: 'none' | 'gnews' | 'newsapi' =
    config.searchProvider.provider === 'gnews' && hasGnews
      ? 'gnews'
      : config.searchProvider.provider === 'newsapi' && hasNewsApi
      ? 'newsapi'
      : hasGnews
      ? 'gnews'
      : hasNewsApi
      ? 'newsapi'
      : config.searchProvider.provider;

  return {
    ...config.searchProvider,
    provider,
    configured,
    lastStatus: !configured
      ? 'unconfigured'
      : config.searchProvider.lastStatus === 'unconfigured'
      ? 'idle'
      : config.searchProvider.lastStatus,
    lastError: !configured
      ? 'لا يوجد مفتاح API لمزود بحث إخباري خارجي (GNEWS_API_KEY أو NEWS_API_KEY) في متغيرات الخادم.'
      : config.searchProvider.lastError ?? null,
  };
}

function getSupabaseConfig(env: NewsRuntimeEnv): {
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

async function fetchTimeout(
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

async function readSiteSetting(
  env: NewsRuntimeEnv,
  key: string
): Promise<{ found: boolean; value: unknown }> {
  const sb = getSupabaseConfig(env);
  if (!sb) return { found: false, value: null };
  const bearer = sb.serviceRoleKey || sb.anonKey;
  const res = await fetchTimeout(
    `${sb.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(key)}&select=key,value&limit=1`,
    {
      method: 'GET',
      headers: {
        apikey: sb.serviceRoleKey || sb.anonKey,
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
      },
    }
  );
  if (!res.ok) return { found: false, value: null };
  const rows = (await res.json()) as Array<{ key?: string; value?: unknown }>;
  if (!Array.isArray(rows) || rows.length === 0) return { found: false, value: null };
  return { found: true, value: rows[0].value };
}

async function writeSiteSetting(
  env: NewsRuntimeEnv,
  key: string,
  value: unknown,
  authCtx?: VaultAuthContext
): Promise<boolean> {
  const sb = getSupabaseConfig(env);
  if (!sb) return false;
  const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
  if (!bearer) return false;
  const res = await fetchTimeout(`${sb.url}/rest/v1/site_settings?on_conflict=key`, {
    method: 'POST',
    headers: {
      apikey: sb.serviceRoleKey || sb.anonKey,
      Authorization: `Bearer ${bearer}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify({
      key,
      value,
      ...(authCtx?.userId ? { updated_by: authCtx.userId } : {}),
    }),
  });
  if (!res.ok) {
    console.error(`[news-vault] writeSiteSetting(${key}) failed: HTTP ${res.status}`);
  }
  return res.ok;
}

async function readAuditSnapshot(
  env: NewsRuntimeEnv,
  entityType: string,
  entityId: string,
  authCtx?: VaultAuthContext
): Promise<{ found: boolean; details: Record<string, unknown> | null }> {
  const sb = getSupabaseConfig(env);
  if (!sb) return { found: false, details: null };
  const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
  if (!bearer) return { found: false, details: null };
  const res = await fetchTimeout(
    `${sb.url}/rest/v1/audit_logs?entity_type=eq.${encodeURIComponent(
      entityType
    )}&entity_id=eq.${encodeURIComponent(entityId)}&select=details&order=created_at.desc&limit=1`,
    {
      method: 'GET',
      headers: {
        apikey: sb.serviceRoleKey || sb.anonKey,
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
      },
    }
  );
  if (!res.ok) return { found: false, details: null };
  const rows = (await res.json()) as Array<{ details?: Record<string, unknown> | null }>;
  if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.details) {
    return { found: false, details: null };
  }
  return { found: true, details: rows[0].details };
}

async function writeAuditSnapshot(
  env: NewsRuntimeEnv,
  entityType: string,
  entityId: string,
  action: string,
  details: Record<string, unknown>,
  authCtx?: VaultAuthContext
): Promise<boolean> {
  const sb = getSupabaseConfig(env);
  if (!sb) return false;
  const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
  if (!bearer) return false;
  const res = await fetchTimeout(`${sb.url}/rest/v1/audit_logs`, {
    method: 'POST',
    headers: {
      apikey: sb.serviceRoleKey || sb.anonKey,
      Authorization: `Bearer ${bearer}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      actor_id: authCtx?.userId ?? null,
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
    }),
  });
  if (!res.ok) {
    console.error(`[news-vault] writeAuditSnapshot(${entityType}/${entityId}) failed: HTTP ${res.status}`);
  }
  return res.ok;
}

/* ============================================================================
 * 1. SITE CONTROL STORAGE (public read, Founder write)
 * ============================================================================ */
export async function readSiteControl(env: NewsRuntimeEnv): Promise<SiteControlConfig> {
  const kv = getKv(env);
  try {
    const dbRes = await readSiteSetting(env, SITE_CONTROL_KEY);
    if (dbRes.found && dbRes.value) return normalizeSiteControlConfig(dbRes.value);
  } catch {
    // Fall through
  }
  if (kv) {
    try {
      const raw = await kv.get(KV_SITE_CONTROL_KEY);
      if (raw) return normalizeSiteControlConfig(JSON.parse(raw));
    } catch {
      // Ignore
    }
  }
  return memSiteControl ?? createDefaultSiteControlConfig();
}

export async function writeSiteControl(
  env: NewsRuntimeEnv,
  rawConfig: unknown,
  authCtx?: VaultAuthContext
): Promise<SiteControlConfig> {
  const next = normalizeSiteControlConfig(rawConfig);
  next.updatedAt = new Date().toISOString();
  const kv = getKv(env);
  if (getSupabaseConfig(env)) {
    await writeSiteSetting(env, SITE_CONTROL_KEY, next, authCtx).catch(() => false);
  }
  if (kv) {
    await kv.put(KV_SITE_CONTROL_KEY, JSON.stringify(next)).catch(() => undefined);
  }
  memSiteControl = next;
  return next;
}

/* ============================================================================
 * 2. NEWS CONFIG STORAGE
 * ============================================================================ */
export async function readNewsConfig(env: NewsRuntimeEnv): Promise<NewsConfig> {
  try {
    const dbRes = await readSiteSetting(env, NEWS_CONFIG_KEY);
    if (dbRes.found && dbRes.value) return normalizeNewsConfig(dbRes.value);
  } catch {
    // Fall through
  }
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_CONFIG_KEY);
      if (raw) return normalizeNewsConfig(JSON.parse(raw));
    } catch {
      // Ignore
    }
  }
  return memNewsConfig ?? createDefaultNewsConfig();
}

export async function writeNewsConfig(
  env: NewsRuntimeEnv,
  nextConfig: NewsConfig,
  authCtx?: VaultAuthContext
): Promise<NewsConfig> {
  const normalized = normalizeNewsConfig(nextConfig);
  normalized.updatedAt = new Date().toISOString();
  await writeSiteSetting(env, NEWS_CONFIG_KEY, normalized, authCtx).catch(() => false);
  const kv = getKv(env);
  if (kv) {
    await kv.put(KV_NEWS_CONFIG_KEY, JSON.stringify(normalized)).catch(() => undefined);
  }
  memNewsConfig = normalized;
  return normalized;
}

/* ============================================================================
 * 3. PUBLISHED NEWS ITEMS (isolated from public.articles)
 * ============================================================================ */
export async function readPublishedNewsItems(env: NewsRuntimeEnv): Promise<NewsItem[]> {
  try {
    const dbRes = await readSiteSetting(env, NEWS_ITEMS_KEY);
    if (dbRes.found && Array.isArray(dbRes.value)) {
      return (dbRes.value as NewsItem[]).filter((i) => i && i.status === 'published');
    }
  } catch {
    // Fall through
  }
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_ITEMS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return (parsed as NewsItem[]).filter((i) => i && i.status === 'published');
        }
      }
    } catch {
      // Ignore
    }
  }
  return (memNewsItems ?? []).filter((i) => i.status === 'published');
}

export async function writePublishedNewsItems(
  env: NewsRuntimeEnv,
  items: NewsItem[],
  authCtx?: VaultAuthContext
): Promise<NewsItem[]> {
  const trimmed = items
    .filter((i) => i.status === 'published')
    .sort((a, b) => Date.parse(b.publishedAt || b.fetchedAt) - Date.parse(a.publishedAt || a.fetchedAt))
    .slice(0, MAX_PUBLISHED_ITEMS);

  await writeSiteSetting(env, NEWS_ITEMS_KEY, trimmed, authCtx).catch(() => false);
  const kv = getKv(env);
  if (kv) {
    await kv.put(KV_NEWS_ITEMS_KEY, JSON.stringify(trimmed)).catch(() => undefined);
  }
  memNewsItems = trimmed;
  return trimmed;
}

/* ============================================================================
 * 4. SAVED COVER STUDIO TEMPLATES
 * ============================================================================ */
export async function readNewsCoverTemplates(
  env: NewsRuntimeEnv
): Promise<SavedCoverTemplate[]> {
  try {
    const dbRes = await readSiteSetting(env, NEWS_COVER_TEMPLATES_KEY);
    if (dbRes.found && Array.isArray(dbRes.value)) {
      return dbRes.value as SavedCoverTemplate[];
    }
  } catch {
    // Fall through
  }
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_COVER_TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as SavedCoverTemplate[];
      }
    } catch {
      // Ignore
    }
  }
  return memCoverTemplates ? [...memCoverTemplates] : [];
}

export async function writeNewsCoverTemplates(
  env: NewsRuntimeEnv,
  templates: SavedCoverTemplate[],
  authCtx?: VaultAuthContext
): Promise<SavedCoverTemplate[]> {
  const trimmed = templates.slice(0, 24);
  await writeSiteSetting(env, NEWS_COVER_TEMPLATES_KEY, trimmed, authCtx).catch(() => false);
  const kv = getKv(env);
  if (kv) {
    await kv.put(KV_NEWS_COVER_TEMPLATES_KEY, JSON.stringify(trimmed)).catch(() => undefined);
  }
  memCoverTemplates = trimmed;
  return trimmed;
}

/* ============================================================================
 * 5. ADMIN-ONLY NEWS QUEUE & LOGS
 * ============================================================================ */
function emptyQueue(): NewsQueuePayload {
  return { items: [], logs: [], runHistory: [], updatedAt: new Date().toISOString() };
}

export async function readNewsQueue(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsQueuePayload> {
  let kvQueue: NewsQueuePayload | null = null;
  let dbQueue: NewsQueuePayload | null = null;

  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_QUEUE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NewsQueuePayload>;
        kvQueue = {
          items: Array.isArray(parsed.items) ? parsed.items : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          runHistory: Array.isArray(parsed.runHistory) ? parsed.runHistory : [],
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date(0).toISOString(),
        };
      }
    } catch {
      // Ignore
    }
  }
  try {
    const snap = await readAuditSnapshot(env, AUDIT_NEWS_QUEUE_ENTITY, AUDIT_NEWS_QUEUE_ID, authCtx);
    if (snap.found && snap.details?.queue) {
      const q = snap.details.queue as Partial<NewsQueuePayload>;
      dbQueue = {
        items: Array.isArray(q.items) ? q.items : [],
        logs: Array.isArray(q.logs) ? q.logs : [],
        runHistory: Array.isArray(q.runHistory) ? q.runHistory : [],
        updatedAt: typeof q.updatedAt === 'string' ? q.updatedAt : new Date(0).toISOString(),
      };
    }
  } catch {
    // Ignore
  }

  if (kvQueue && dbQueue) {
    const kvMs = Date.parse(kvQueue.updatedAt);
    const dbMs = Date.parse(dbQueue.updatedAt);
    if (Number.isFinite(dbMs) && (!Number.isFinite(kvMs) || dbMs >= kvMs)) {
      return dbQueue;
    }
    return kvQueue;
  }
  if (dbQueue) return dbQueue;
  if (kvQueue) return kvQueue;

  return memNewsQueue
    ? {
        items: [...memNewsQueue.items],
        logs: [...memNewsQueue.logs],
        runHistory: [...(memNewsQueue.runHistory ?? [])],
        updatedAt: memNewsQueue.updatedAt,
      }
    : emptyQueue();
}

export async function writeNewsQueue(
  env: NewsRuntimeEnv,
  payload: NewsQueuePayload,
  authCtx?: VaultAuthContext
): Promise<NewsQueuePayload> {
  // Preserve all active unprocessed items (`pending_ai`, `review`, `published`) before trimming oldest closed records
  const activeItems = payload.items.filter(
    (i) => i.status !== 'archived' && i.status !== 'rejected'
  );
  const closedItems = payload.items.filter(
    (i) => i.status === 'archived' || i.status === 'rejected'
  );
  const remainingSlots = Math.max(0, MAX_QUEUE_ITEMS - activeItems.length);
  const trimmedItems =
    activeItems.length >= MAX_QUEUE_ITEMS
      ? activeItems
      : [...activeItems, ...closedItems.slice(0, remainingSlots)];

  const normalized: NewsQueuePayload = {
    items: trimmedItems,
    logs: payload.logs.slice(0, MAX_LOGS),
    runHistory: (payload.runHistory ?? []).slice(0, MAX_RUN_HISTORY),
    updatedAt: new Date().toISOString(),
  };
  const kv = getKv(env);
  if (kv) {
    await kv.put(KV_NEWS_QUEUE_KEY, JSON.stringify(normalized)).catch(() => undefined);
  }
  await writeAuditSnapshot(
    env,
    AUDIT_NEWS_QUEUE_ENTITY,
    AUDIT_NEWS_QUEUE_ID,
    AUDIT_NEWS_QUEUE_ACTION,
    { schema: 1, queue: normalized },
    authCtx
  ).catch(() => false);
  memNewsQueue = normalized;
  return normalized;
}

export function appendNewsLog(
  logs: NewsLogEntry[],
  entry: Omit<NewsLogEntry, 'id' | 'at'>
): NewsLogEntry[] {
  const next: NewsLogEntry = {
    id: `nl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    ...entry,
  };
  return [next, ...logs].slice(0, MAX_LOGS);
}

/* ============================================================================
 * 5.5 CLOUDFLARE DURABLE OBJECT LOCK (NEWS_LOCK) — SINGLE AUTHORITATIVE SOURCE
 * No Supabase audit_logs lock, no KV lock, no local JS memory lock fallback.
 * If NEWS_LOCK is missing or unreachable, all lock mutations FAIL CLOSED.
 * ============================================================================ */
async function callNewsLockDO(
  env: NewsRuntimeEnv,
  action: 'acquire' | 'heartbeat' | 'release' | 'status',
  opts?: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; query?: string; timeoutMs?: number }
): Promise<{
  ok: boolean;
  status: number;
  data: Record<string, unknown> | null;
  transport: NewsLockTransport;
  unavailable: boolean;
  error: string | null;
}> {
  const transport = resolveLockTransport(env);
  if (transport === 'unconfigured') {
    return {
      ok: false,
      status: 503,
      data: null,
      transport,
      unavailable: true,
      error: 'لم يتم ربط Durable Object المركزي (NEWS_LOCK) بهذه البيئة.',
    };
  }

  const method = opts?.method ?? (action === 'status' ? 'GET' : 'POST');
  const query = opts?.query ?? '';
  const timeoutMs = Math.max(1_000, Math.min(15_000, opts?.timeoutMs ?? NEWS_LOCK_TIMEOUT_MS));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response;
    if (transport === 'do_binding') {
      const id = env.NEWS_LOCK!.idFromName(NEWS_LOCK_OBJECT_NAME);
      const stub = env.NEWS_LOCK!.get(id);
      const req = new Request(`https://news-lock.internal/${action}${query}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(opts?.body ?? {}),
        signal: controller.signal,
      });
      res = await stub.fetch(req);
    } else {
      const secret = (env.NEWS_CRON_SECRET ?? '').trim();
      if (!secret) {
        return {
          ok: false,
          status: 503,
          data: null,
          transport,
          unavailable: true,
          error: 'المفتاح السري NEWS_CRON_SECRET غير مضبوط للاتصال بقفل Durable Object.',
        };
      }
      const base =
        transport === 'service_binding'
          ? 'https://almasaha.internal'
          : env.NEWS_LOCK_WORKER_URL!.trim().replace(/\/+$/, '');
      const url = `${base}/internal/news-lock/${action}${query}`;
      const req = new Request(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': secret,
        },
        body: method === 'GET' ? undefined : JSON.stringify(opts?.body ?? {}),
        signal: controller.signal,
      });
      res =
        transport === 'service_binding'
          ? await env.NEWS_LOCK_SERVICE!.fetch(req)
          : await fetch(req);
    }

    let parsed: Record<string, unknown> | null = null;
    try {
      const raw = await res.text();
      if (raw) {
        const jsonVal = JSON.parse(raw);
        if (jsonVal && typeof jsonVal === 'object' && !Array.isArray(jsonVal)) {
          parsed = jsonVal as Record<string, unknown>;
        }
      }
    } catch {
      parsed = null;
    }

    if (res.status >= 500 || res.status === 401) {
      const errMsg =
        (parsed && typeof parsed.error === 'string' && parsed.error) ||
        `HTTP ${res.status} from NEWS_LOCK (${transport})`;
      return {
        ok: false,
        status: res.status,
        data: parsed,
        transport,
        unavailable: true,
        error: errMsg,
      };
    }

    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      transport,
      unavailable: false,
      error: parsed && typeof parsed.error === 'string' ? parsed.error : null,
    };
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === 'AbortError') ||
      (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError');
    const msg = isAbort
      ? `انتهت مهلة الاتصال بـ Durable Object (NEWS_LOCK) بعد ${timeoutMs}ms`
      : err instanceof Error
      ? err.message
      : String(err);
    console.error(`[news-lock] DO call failed action=${action} transport=${transport}: ${msg}`);
    return {
      ok: false,
      status: 503,
      data: null,
      transport,
      unavailable: true,
      error: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

function parsePublicLock(raw: unknown): PersistentNewsLock | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.owner !== 'string' || typeof obj.expiresAt !== 'string') return null;
  // Never expose any token field even if accidentally present
  return {
    owner: obj.owner,
    trigger: typeof obj.trigger === 'string' ? obj.trigger : 'unknown',
    scope:
      obj.scope === 'ingest' || obj.scope === 'ai' || obj.scope === 'publish' || obj.scope === 'full'
        ? obj.scope
        : 'full',
    backend: 'durable_object',
    startedAt: typeof obj.startedAt === 'string' ? obj.startedAt : new Date(0).toISOString(),
    heartbeatAt: typeof obj.heartbeatAt === 'string' ? obj.heartbeatAt : new Date(0).toISOString(),
    expiresAt: obj.expiresAt,
    leaseVersion: typeof obj.leaseVersion === 'number' ? obj.leaseVersion : undefined,
  };
}

export async function readPersistentNewsLockStatus(
  env: NewsRuntimeEnv,
  opts?: { nowMs?: number }
): Promise<PersistentLockStatusResult> {
  const query = typeof opts?.nowMs === 'number' ? `?nowMs=${Math.floor(opts.nowMs)}` : '';
  const res = await callNewsLockDO(env, 'status', { method: 'GET', query });
  if (res.unavailable || !res.data) {
    return {
      ok: false,
      backend: 'durable_object',
      transport: res.transport,
      locked: false,
      expired: false,
      unavailable: true,
      lock: null,
      error: res.error || 'NEWS_LOCK status unavailable',
    };
  }
  return {
    ok: true,
    backend: 'durable_object',
    transport: res.transport,
    locked: Boolean(res.data.locked),
    expired: Boolean(res.data.expired),
    unavailable: false,
    lock: parsePublicLock(res.data.lock),
    error: null,
  };
}

export async function readPersistentNewsLock(
  env: NewsRuntimeEnv,
  _authCtx?: VaultAuthContext
): Promise<PersistentNewsLock | null> {
  const status = await readPersistentNewsLockStatus(env);
  if (status.unavailable || !status.ok) return null;
  return status.lock;
}

export async function acquirePersistentNewsLock(
  env: NewsRuntimeEnv,
  opts: {
    owner: string;
    trigger: string;
    scope?: NewsLockScope;
    ttlMs?: number;
    nowMs?: number;
    token?: string;
    authCtx?: VaultAuthContext;
  }
): Promise<PersistentLockAcquireResult> {
  const res = await callNewsLockDO(env, 'acquire', {
    method: 'POST',
    body: {
      owner: opts.owner,
      trigger: opts.trigger,
      scope: opts.scope ?? 'full',
      ttlMs: opts.ttlMs ?? 2 * 60_000,
      nowMs: opts.nowMs ?? Date.now(),
      token: opts.token,
    },
  });

  if (res.unavailable || !res.data) {
    console.error(
      `[news-lock] acquire unavailable backend=durable_object transport=${res.transport} owner=${opts.owner} scope=${opts.scope ?? 'full'} error=${res.error ?? 'unknown'}`
    );
    return {
      acquired: false,
      unavailable: true,
      lock: null,
      token: null,
      recoveredStale: false,
      expiredOwner: null,
      expiredAt: null,
      backend: 'durable_object',
      transport: res.transport,
      reason: 'unavailable',
      error: res.error || 'NEWS_LOCK unavailable',
    };
  }

  const publicLock = parsePublicLock(res.data.lock);
  if (res.status === 409 || res.data.acquired === false) {
    return {
      acquired: false,
      unavailable: false,
      lock: publicLock,
      token: null,
      recoveredStale: false,
      expiredOwner: null,
      expiredAt: null,
      backend: 'durable_object',
      transport: res.transport,
      reason: 'conflict',
      error: null,
    };
  }

  const token = typeof res.data.token === 'string' && res.data.token ? res.data.token : null;
  if (!res.ok || !token) {
    return {
      acquired: false,
      unavailable: true,
      lock: publicLock,
      token: null,
      recoveredStale: false,
      expiredOwner: null,
      expiredAt: null,
      backend: 'durable_object',
      transport: res.transport,
      reason: 'unavailable',
      error: res.error || 'NEWS_LOCK returned incomplete acquire response',
    };
  }

  const recoveredStale = Boolean(res.data.recoveredExpired);
  const expiredOwner = typeof res.data.expiredOwner === 'string' ? res.data.expiredOwner : null;
  const expiredAt = typeof res.data.expiredAt === 'string' ? res.data.expiredAt : null;

  if (recoveredStale) {
    console.warn(
      `[news-lock] lock_recovery backend=durable_object prevOwner=${expiredOwner ?? 'unknown'} prevExpiresAt=${expiredAt ?? 'unknown'} newOwner=${opts.owner} scope=${opts.scope ?? 'full'}`
    );
  }

  return {
    acquired: true,
    unavailable: false,
    lock: publicLock,
    token,
    recoveredStale,
    expiredOwner,
    expiredAt,
    backend: 'durable_object',
    transport: res.transport,
    reason: 'acquired',
    error: null,
  };
}

export async function heartbeatPersistentNewsLock(
  env: NewsRuntimeEnv,
  owner: string,
  token: string,
  opts?: { ttlMs?: number; nowMs?: number; authCtx?: VaultAuthContext }
): Promise<PersistentLockHeartbeatResult> {
  if (!owner || !token) {
    return {
      renewed: false,
      unavailable: false,
      expired: false,
      backend: 'durable_object',
      reason: 'token_mismatch',
      error: 'Missing owner or token for lock heartbeat',
    };
  }

  const res = await callNewsLockDO(env, 'heartbeat', {
    method: 'POST',
    body: {
      owner,
      token,
      ttlMs: opts?.ttlMs ?? 2 * 60_000,
      nowMs: opts?.nowMs ?? Date.now(),
    },
  });

  if (res.unavailable || !res.data) {
    console.error(
      `[news-lock] heartbeat unavailable backend=durable_object owner=${owner} error=${res.error ?? 'unknown'}`
    );
    return {
      renewed: false,
      unavailable: true,
      expired: false,
      backend: 'durable_object',
      reason: 'unavailable',
      error: res.error || 'NEWS_LOCK heartbeat unavailable',
    };
  }

  if (res.ok && res.data.renewed === true) {
    return {
      renewed: true,
      unavailable: false,
      expired: false,
      backend: 'durable_object',
      reason: 'renewed',
      error: null,
    };
  }

  const reasonRaw = typeof res.data.reason === 'string' ? res.data.reason : '';
  const reason: PersistentLockHeartbeatResult['reason'] =
    reasonRaw === 'expired'
      ? 'expired'
      : reasonRaw === 'missing'
      ? 'missing'
      : 'token_mismatch';

  console.warn(`[news-lock] heartbeat rejected backend=durable_object owner=${owner} reason=${reason}`);
  return {
    renewed: false,
    unavailable: false,
    expired: reason === 'expired',
    backend: 'durable_object',
    reason,
    error: res.error,
  };
}

export async function releasePersistentNewsLock(
  env: NewsRuntimeEnv,
  owner: string,
  token: string,
  opts?: { nowMs?: number; authCtx?: VaultAuthContext }
): Promise<PersistentLockReleaseResult> {
  if (!owner || !token) {
    return {
      released: false,
      unavailable: false,
      reason: 'token_mismatch',
      backend: 'durable_object',
      error: 'Missing owner or token for lock release',
    };
  }

  const res = await callNewsLockDO(env, 'release', {
    method: 'POST',
    body: {
      owner,
      token,
      nowMs: opts?.nowMs ?? Date.now(),
    },
  });

  if (res.unavailable || !res.data) {
    console.error(
      `[news-lock] release unavailable backend=durable_object owner=${owner} error=${res.error ?? 'unknown'}`
    );
    return {
      released: false,
      unavailable: true,
      reason: 'unavailable',
      backend: 'durable_object',
      error: res.error || 'NEWS_LOCK release unavailable',
    };
  }

  const reasonRaw = typeof res.data.reason === 'string' ? res.data.reason : '';
  if (res.data.released === true) {
    const reason: PersistentLockReleaseResult['reason'] =
      reasonRaw === 'already_absent'
        ? 'already_absent'
        : reasonRaw === 'expired_and_cleared'
        ? 'expired_and_cleared'
        : 'released';
    return {
      released: true,
      unavailable: false,
      reason,
      backend: 'durable_object',
      error: null,
    };
  }

  const reason: PersistentLockReleaseResult['reason'] =
    reasonRaw === 'owner_mismatch_expired_cleared' ? 'owner_mismatch_expired_cleared' : 'token_mismatch';
  console.warn(`[news-lock] release blocked backend=durable_object owner=${owner} reason=${reason}`);
  return {
    released: false,
    unavailable: false,
    reason,
    backend: 'durable_object',
    error: res.error,
  };
}

export function createDefaultArchiveRestoreState(): NewsArchiveRestoreState {
  return {
    status: 'idle',
    totalScanned: 0,
    totalMissing: 0,
    restoredCount: 0,
    sanitizedCount: 0,
    unmatchedCount: 0,
    failedCount: 0,
    remainingCount: 0,
    cursorId: null,
    lastRunAt: null,
    lastCompletedAt: null,
    lastError: null,
    autoEnabled: true,
    intervalMinutes: 30,
    batchSize: 6,
    updatedAt: new Date(0).toISOString(),
  };
}

export async function readArchiveRestoreState(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsArchiveRestoreState> {
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_ARCHIVE_RESTORE_KEY);
      if (raw) {
        return { ...createDefaultArchiveRestoreState(), ...(JSON.parse(raw) as Partial<NewsArchiveRestoreState>) };
      }
    } catch {
      // Ignore
    }
  }
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || authCtx?.accessToken)) {
    try {
      const snap = await readAuditSnapshot(
        env,
        AUDIT_NEWS_ARCHIVE_RESTORE_ENTITY,
        AUDIT_NEWS_ARCHIVE_RESTORE_ID,
        authCtx
      );
      if (snap.found && snap.details?.state) {
        return {
          ...createDefaultArchiveRestoreState(),
          ...(snap.details.state as Partial<NewsArchiveRestoreState>),
        };
      }
    } catch {
      // Ignore
    }
  }
  return memArchiveRestoreState
    ? { ...memArchiveRestoreState }
    : createDefaultArchiveRestoreState();
}

export async function writeArchiveRestoreState(
  env: NewsRuntimeEnv,
  state: NewsArchiveRestoreState,
  authCtx?: VaultAuthContext
): Promise<NewsArchiveRestoreState> {
  const next: NewsArchiveRestoreState = {
    ...createDefaultArchiveRestoreState(),
    ...state,
    updatedAt: new Date().toISOString(),
  };
  memArchiveRestoreState = next;
  const kv = getKv(env);
  if (kv) {
    await kv.put(KV_NEWS_ARCHIVE_RESTORE_KEY, JSON.stringify(next)).catch(() => undefined);
  }
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || authCtx?.accessToken)) {
    await writeAuditSnapshot(
      env,
      AUDIT_NEWS_ARCHIVE_RESTORE_ENTITY,
      AUDIT_NEWS_ARCHIVE_RESTORE_ID,
      AUDIT_NEWS_ARCHIVE_RESTORE_ACTION,
      { schema: 1, state: next },
      authCtx
    ).catch(() => false);
  }
  return next;
}

export function createDefaultNewsSchedulerState(): NewsSchedulerState {
  const mk = (id: NewsSchedulerTaskId, labelAr: string, intervalMinutes: number) => ({
    id,
    labelAr,
    enabled: true,
    intervalMinutes,
    lastRunAt: null,
    lastSuccessAt: null,
    nextDueAt: null,
    lastError: null,
    consecutiveFailures: 0,
    lastAutoAction: null,
  });
  return {
    tasks: {
      fetch: mk('fetch', 'جلب الأخبار الجديدة', 15),
      source_refresh: mk('source_refresh', 'فحص وتحديث المصادر', 30),
      process_ai: mk('process_ai', 'معالجة قائمة الذكاء الاصطناعي', 15),
      retry_failed: mk('retry_failed', 'إعادة محاولة المهام المتعثرة', 15),
      publish_ready: mk('publish_ready', 'نشر الأخبار الجاهزة', 15),
      archive_restore: mk('archive_restore', 'استعادة صور الأخبار القديمة', 30),
      image_health: mk('image_health', 'فحص سلامة الصور المنشورة', 60),
      service_monitor: mk('service_monitor', 'مراقبة صحة الخدمات', 10),
    },
    updatedAt: new Date(0).toISOString(),
  };
}

export async function readNewsSchedulerState(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsSchedulerState> {
  const base = createDefaultNewsSchedulerState();
  const merge = (raw: Partial<NewsSchedulerState>): NewsSchedulerState => {
    const out = createDefaultNewsSchedulerState();
    if (raw.tasks && typeof raw.tasks === 'object') {
      for (const id of Object.keys(out.tasks) as NewsSchedulerTaskId[]) {
        if (raw.tasks[id]) {
          out.tasks[id] = { ...out.tasks[id], ...raw.tasks[id], id };
        }
      }
    }
    out.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : out.updatedAt;
    return out;
  };
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_SCHEDULERS_KEY);
      if (raw) return merge(JSON.parse(raw) as Partial<NewsSchedulerState>);
    } catch {
      // Ignore
    }
  }
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || authCtx?.accessToken)) {
    try {
      const snap = await readAuditSnapshot(
        env,
        AUDIT_NEWS_SCHEDULERS_ENTITY,
        AUDIT_NEWS_SCHEDULERS_ID,
        authCtx
      );
      if (snap.found && snap.details?.schedulers) {
        return merge(snap.details.schedulers as Partial<NewsSchedulerState>);
      }
    } catch {
      // Ignore
    }
  }
  return memSchedulerState ? merge(memSchedulerState) : base;
}

export async function writeNewsSchedulerState(
  env: NewsRuntimeEnv,
  state: NewsSchedulerState,
  authCtx?: VaultAuthContext
): Promise<NewsSchedulerState> {
  const next: NewsSchedulerState = { ...state, updatedAt: new Date().toISOString() };
  memSchedulerState = next;
  const kv = getKv(env);
  if (kv) {
    await kv.put(KV_NEWS_SCHEDULERS_KEY, JSON.stringify(next)).catch(() => undefined);
  }
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || authCtx?.accessToken)) {
    await writeAuditSnapshot(
      env,
      AUDIT_NEWS_SCHEDULERS_ENTITY,
      AUDIT_NEWS_SCHEDULERS_ID,
      AUDIT_NEWS_SCHEDULERS_ACTION,
      { schema: 1, schedulers: next },
      authCtx
    ).catch(() => false);
  }
  return next;
}

/* ============================================================================
 * 6. ISOLATED NEWSROOM MULTI-KEY GEMINI VAULT (Schema v2, Founder ONLY)
 * ============================================================================ */
function emptyAiVault(): NewsAiVaultPayload {
  return {
    version: 2,
    encryptedKey: null,
    maskedKey: null,
    keys: [],
    activeKeyId: null,
    autoFailoverEnabled: true,
    preferPrimary: true,
    enabled: true,
    model: 'gemini-helium',
    fallbackModels: [...DEFAULT_NEWS_FALLBACK_MODELS],
    lastTestedAt: null,
    lastTestStatus: 'untested',
    lastTestError: null,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeAiVault(raw: Partial<NewsAiVaultPayload> | null | undefined): NewsAiVaultPayload {
  const base = emptyAiVault();
  if (!raw) return base;

  const keys: StoredNewsApiKey[] = Array.isArray(raw.keys)
    ? raw.keys
        .filter((k): k is StoredNewsApiKey => Boolean(k && k.id && k.encryptedKey))
        .map((k, idx) => ({
          id: String(k.id),
          label: typeof k.label === 'string' && k.label.trim() ? k.label.trim().slice(0, 60) : `مفتاح ${idx + 1}`,
          encryptedKey: String(k.encryptedKey),
          maskedKey: String(k.maskedKey || '****'),
          enabled: k.enabled !== false,
          isPrimary: Boolean(k.isPrimary),
          priority: typeof k.priority === 'number' ? k.priority : idx,
          status:
            k.status === 'active' ||
            k.status === 'invalid' ||
            k.status === 'quota_exceeded' ||
            k.status === 'cooldown' ||
            k.status === 'error'
              ? k.status
              : 'untested',
          lastUsedAt: typeof k.lastUsedAt === 'string' ? k.lastUsedAt : null,
          lastTestedAt: typeof k.lastTestedAt === 'string' ? k.lastTestedAt : null,
          lastSuccessAt: typeof k.lastSuccessAt === 'string' ? k.lastSuccessAt : null,
          lastError: typeof k.lastError === 'string' ? k.lastError : null,
          lastHttpStatus: typeof k.lastHttpStatus === 'number' ? k.lastHttpStatus : null,
          consecutiveFailures: typeof k.consecutiveFailures === 'number' ? k.consecutiveFailures : 0,
          cooldownUntil: typeof k.cooldownUntil === 'string' ? k.cooldownUntil : null,
          totalCalls: typeof k.totalCalls === 'number' ? k.totalCalls : 0,
          totalFailures: typeof k.totalFailures === 'number' ? k.totalFailures : 0,
          createdAt: typeof k.createdAt === 'string' ? k.createdAt : new Date().toISOString(),
        }))
    : [];

  // Automatic v1 -> v2 migration if legacy single key exists without keys[]
  if (keys.length === 0 && raw.encryptedKey) {
    keys.push({
      id: 'key-primary-legacy',
      label: 'المفتاح الأساسي',
      encryptedKey: String(raw.encryptedKey),
      maskedKey: String(raw.maskedKey || '****'),
      enabled: true,
      isPrimary: true,
      priority: 0,
      status: raw.lastTestStatus === 'ok' ? 'active' : raw.lastTestStatus === 'error' ? 'error' : 'untested',
      lastUsedAt: null,
      lastTestedAt: raw.lastTestedAt ?? null,
      lastSuccessAt: raw.lastTestStatus === 'ok' ? raw.lastTestedAt ?? null : null,
      lastError: raw.lastTestError ?? null,
      lastHttpStatus: null,
      consecutiveFailures: 0,
      cooldownUntil: null,
      totalCalls: 0,
      totalFailures: 0,
      createdAt: raw.updatedAt || new Date().toISOString(),
    });
  }

  // Ensure consistent ordering and exactly one primary when keys exist
  keys.sort((a, b) => (a.isPrimary ? -1 : b.isPrimary ? 1 : a.priority - b.priority));
  if (keys.length > 0 && !keys.some((k) => k.isPrimary)) {
    keys[0].isPrimary = true;
  }
  keys.forEach((k, idx) => {
    k.priority = idx;
  });

  const primary = keys.find((k) => k.isPrimary) ?? keys[0] ?? null;
  const activeKeyId =
    raw.activeKeyId && keys.some((k) => k.id === raw.activeKeyId)
      ? raw.activeKeyId
      : primary?.id ?? null;

  return {
    version: 2,
    encryptedKey: primary?.encryptedKey ?? null,
    maskedKey: primary?.maskedKey ?? null,
    keys,
    activeKeyId,
    autoFailoverEnabled: raw.autoFailoverEnabled !== false,
    preferPrimary: raw.preferPrimary !== false,
    enabled: raw.enabled !== false,
    model:
      typeof raw.model === 'string' && NEWS_GEMINI_MODELS.some((m) => m.id === raw.model)
        ? raw.model
        : 'gemini-helium',
    fallbackModels:
      Array.isArray(raw.fallbackModels) && raw.fallbackModels.length > 0
        ? raw.fallbackModels.filter((m) => NEWS_GEMINI_MODELS.some((x) => x.id === m))
        : [...DEFAULT_NEWS_FALLBACK_MODELS],
    lastTestedAt: raw.lastTestedAt ?? primary?.lastTestedAt ?? null,
    lastTestStatus:
      raw.lastTestStatus === 'ok' || raw.lastTestStatus === 'error'
        ? raw.lastTestStatus
        : 'untested',
    lastTestError: raw.lastTestError ?? null,
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

function resolveVaultBackend(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): 'cloudflare_kv' | 'supabase_vault' | 'server_memory' {
  if (getKv(env)) return 'cloudflare_kv';
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || authCtx?.accessToken)) return 'supabase_vault';
  return 'server_memory';
}

async function readNewsAiVault(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsAiVaultPayload> {
  const backend = resolveVaultBackend(env, authCtx);
  const kv = getKv(env);
  if (backend === 'cloudflare_kv' && kv) {
    try {
      const raw = await kv.get(KV_NEWS_AI_VAULT_KEY);
      if (raw) {
        return normalizeAiVault(JSON.parse(raw) as Partial<NewsAiVaultPayload>);
      }
    } catch {
      // Fall through
    }
  } else if (backend === 'supabase_vault') {
    try {
      const snap = await readAuditSnapshot(env, AUDIT_NEWS_VAULT_ENTITY, AUDIT_NEWS_VAULT_ID, authCtx);
      if (snap.found && snap.details?.vault) {
        return normalizeAiVault(snap.details.vault as Partial<NewsAiVaultPayload>);
      }
    } catch {
      // Fall through
    }
  }
  return memNewsAiVault ? normalizeAiVault(JSON.parse(JSON.stringify(memNewsAiVault))) : emptyAiVault();
}

async function writeNewsAiVault(
  env: NewsRuntimeEnv,
  vault: NewsAiVaultPayload,
  authCtx?: VaultAuthContext
): Promise<NewsAiVaultPayload> {
  const normalized = normalizeAiVault(vault);
  normalized.updatedAt = new Date().toISOString();
  const backend = resolveVaultBackend(env, authCtx);
  const kv = getKv(env);
  if (backend === 'cloudflare_kv' && kv) {
    await kv.put(KV_NEWS_AI_VAULT_KEY, JSON.stringify(normalized));
  } else if (backend === 'supabase_vault') {
    const ok = await writeAuditSnapshot(
      env,
      AUDIT_NEWS_VAULT_ENTITY,
      AUDIT_NEWS_VAULT_ID,
      AUDIT_NEWS_VAULT_ACTION,
      { schema: 2, vault: normalized },
      authCtx
    );
    if (!ok) {
      throw new Error('تعذّر حفظ مفاتيح Gemini المشفّرة في خزنة قاعدة البيانات.');
    }
  }
  memNewsAiVault = JSON.parse(JSON.stringify(normalized));
  return normalized;
}

function toPublicKeyEntry(k: StoredNewsApiKey): PublicNewsApiKeyEntry {
  return {
    id: k.id,
    label: k.label,
    maskedKey: k.maskedKey,
    enabled: k.enabled,
    isPrimary: k.isPrimary,
    priority: k.priority,
    status: k.status,
    lastUsedAt: k.lastUsedAt,
    lastTestedAt: k.lastTestedAt,
    lastSuccessAt: k.lastSuccessAt,
    lastError: k.lastError,
    lastHttpStatus: k.lastHttpStatus,
    consecutiveFailures: k.consecutiveFailures,
    cooldownUntil: k.cooldownUntil,
    totalCalls: k.totalCalls,
    totalFailures: k.totalFailures,
  };
}

export async function getPublicNewsAiConfig(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const backend = resolveVaultBackend(env, authCtx);
  const hasSecret = Boolean(getEncryptionSecret(env));
  const envKeys = getEnvNewsGeminiKeys(env);

  const primaryVaultKey = vault.keys.find((k) => k.isPrimary) ?? vault.keys[0] ?? null;

  let keySource: NewsAiKeySource = 'none';
  let maskedKey: string | null = null;
  let hasKey = false;

  if (vault.keys.some((k) => k.enabled)) {
    keySource = 'vault';
    maskedKey = primaryVaultKey?.maskedKey ?? vault.keys[0].maskedKey;
    hasKey = true;
  } else if (envKeys.length > 0) {
    keySource = envKeys[0].source;
    maskedKey = maskApiKey(envKeys[0].apiKey);
    hasKey = true;
  }

  const warnings: string[] = [];

  if (backend === 'supabase_vault' && !hasSecret) {
    warnings.push(
      'لحفظ مفاتيح Gemini بشكل دائم ومشفّر داخل خزنة Supabase، أضف متغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات الخادم/الاستضافة ثم أعد النشر.'
    );
  }
  if (backend === 'cloudflare_kv' && !hasSecret) {
    warnings.push(
      'لحفظ مفاتيح Gemini بشكل دائم ومشفّر داخل Cloudflare KV، أضف متغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات الخادم/الاستضافة.'
    );
  }
  if (backend === 'server_memory' && envKeys.length === 0) {
    warnings.push(
      'تُحفظ المفاتيح حالياً في ذاكرة الخادم المؤقتة المشفّرة. لحفظ دائم دون فقدانها عند إعادة التشغيل، أضف NEWS_GEMINI_API_KEY في الأسرار أو اربط Supabase/KV.'
    );
  }
  if (!hasKey) {
    warnings.push(
      'لم يُعثر على أي مفتاح Google Gemini مفعّل في خزنة غرفة الأخبار ولا في متغيرات البيئة (NEWS_GEMINI_API_KEY / GEMINI_API_KEY). أضف مفتاحاً واحداً على الأقل لتفعيل المعالجة التلقائية.'
    );
  } else if (keySource === 'env_news') {
    warnings.push('يتم استخدام المفتاح المخصّص من متغير البيئة NEWS_GEMINI_API_KEY.');
  } else if (keySource === 'env_gemini') {
    warnings.push('يتم استخدام المفتاح الاحتياطي من متغير البيئة GEMINI_API_KEY. يُنصح بإضافة مفتاح أو أكثر داخل الخزنة للتبديل التلقائي.');
  }

  const invalidCount = vault.keys.filter((k) => k.status === 'invalid').length;
  if (invalidCount > 0) {
    warnings.push(`يوجد ${invalidCount} مفتاح غير صالح (401/403) — يُنصح باستبداله أو حذفه.`);
  }

  return {
    hasKey,
    keySource,
    maskedKey,
    enabled: vault.enabled,
    model: vault.model,
    fallbackModels: vault.fallbackModels,
    availableModels: NEWS_GEMINI_MODELS.map((m) => ({ ...m })),
    keys: vault.keys.map(toPublicKeyEntry),
    activeKeyId: vault.activeKeyId,
    autoFailoverEnabled: vault.autoFailoverEnabled,
    preferPrimary: vault.preferPrimary,
    storageBackend: backend,
    encryptionReady: backend === 'server_memory' || hasSecret,
    encryptionSecretConfigured: hasSecret,
    lastTestedAt: vault.lastTestedAt,
    lastTestStatus: vault.lastTestStatus,
    lastTestError: vault.lastTestError,
    warnings,
  };
}

async function syncPublicAiMeta(env: NewsRuntimeEnv, vault: NewsAiVaultPayload, authCtx?: VaultAuthContext) {
  const newsCfg = await readNewsConfig(env);
  newsCfg.ai = {
    enabled: vault.enabled,
    model: vault.model,
    fallbackModels: vault.fallbackModels,
    lastTestedAt: vault.lastTestedAt,
    lastTestStatus: vault.lastTestStatus,
    lastTestError: vault.lastTestError,
  };
  await writeNewsConfig(env, newsCfg, authCtx).catch(() => undefined);
}

export async function addNewsAiKey(
  env: NewsRuntimeEnv,
  input: { label?: string; apiKey: string; makePrimary?: boolean; enabled?: boolean },
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const cleanKey = (input.apiKey ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
  if (!cleanKey) {
    throw new Error('أدخل مفتاح Google Gemini أولاً.');
  }
  if (/\s/.test(cleanKey)) {
    throw new Error('مفتاح Google Gemini يحتوي على مسافات غير صالحة. انسخ المفتاح وحده دون نص إضافي.');
  }
  if (cleanKey.length < 15 || cleanKey.length > 512) {
    throw new Error('مفتاح Google Gemini غير صالح أو قصير جداً (تأكد من نسخ المفتاح كاملاً).');
  }

  const vault = await readNewsAiVault(env, authCtx);
  if (vault.keys.length >= MAX_KEYS) {
    throw new Error(`تم بلوغ الحد الأقصى لعدد المفاتيح (${MAX_KEYS}).`);
  }

  const backend = resolveVaultBackend(env, authCtx);
  const secret = getEncryptionSecret(env);
  if ((backend === 'cloudflare_kv' || backend === 'supabase_vault') && !secret) {
    throw new Error(
      'يتطلب الحفظ الدائم المشفّر إضافة متغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات الخادم/الاستضافة ثم إعادة التشغيل.'
    );
  }

  // Prevent accidentally adding the exact same secret twice
  for (const existing of vault.keys) {
    try {
      const dec = (await decryptApiKey(existing.encryptedKey, secret)).trim();
      if (dec === cleanKey) {
        throw new Error(`هذا المفتاح مضاف مسبقاً باسم «${existing.label}».`);
      }
    } catch (dupErr) {
      if (dupErr instanceof Error && dupErr.message.includes('مضاف مسبقاً')) {
        throw dupErr;
      }
    }
  }

  const id = `nk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const isFirst = vault.keys.length === 0;
  const makePrimary = Boolean(input.makePrimary || isFirst);
  if (makePrimary) {
    vault.keys.forEach((k) => {
      k.isPrimary = false;
    });
  }

  const label =
    typeof input.label === 'string' && input.label.trim()
      ? input.label.trim().slice(0, 60)
      : makePrimary
      ? 'المفتاح الأساسي'
      : `مفتاح احتياطي ${vault.keys.length + 1}`;

  const entry: StoredNewsApiKey = {
    id,
    label,
    encryptedKey: await encryptApiKey(cleanKey, secret),
    maskedKey: maskApiKey(cleanKey),
    enabled: input.enabled !== false,
    isPrimary: makePrimary,
    priority: makePrimary ? 0 : vault.keys.length,
    status: 'untested',
    lastUsedAt: null,
    lastTestedAt: null,
    lastSuccessAt: null,
    lastError: null,
    lastHttpStatus: null,
    consecutiveFailures: 0,
    cooldownUntil: null,
    totalCalls: 0,
    totalFailures: 0,
    createdAt: new Date().toISOString(),
  };

  if (makePrimary) {
    vault.keys.unshift(entry);
    vault.activeKeyId = entry.id;
  } else {
    vault.keys.push(entry);
  }

  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

export async function updateNewsAiKey(
  env: NewsRuntimeEnv,
  keyId: string,
  input: { label?: string; enabled?: boolean; apiKey?: string },
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const target = vault.keys.find((k) => k.id === keyId);
  if (!target) throw new Error('المفتاح غير موجود.');

  if (typeof input.label === 'string' && input.label.trim()) {
    target.label = input.label.trim().slice(0, 60);
  }
  if (typeof input.enabled === 'boolean') {
    target.enabled = input.enabled;
    if (input.enabled && target.status === 'cooldown') {
      target.cooldownUntil = null;
    }
  }
  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    const cleanKey = input.apiKey.trim();
    if (cleanKey.length < 15 || cleanKey.length > 512) {
      throw new Error('مفتاح Google Gemini الجديد غير صالح.');
    }
    const backend = resolveVaultBackend(env, authCtx);
    const secret = getEncryptionSecret(env);
    if ((backend === 'cloudflare_kv' || backend === 'supabase_vault') && !secret) {
      throw new Error('يتطلب الحفظ الدائم المشفّر إضافة AI_KEY_ENCRYPTION_SECRET.');
    }
    target.encryptedKey = await encryptApiKey(cleanKey, secret);
    target.maskedKey = maskApiKey(cleanKey);
    target.status = 'untested';
    target.lastError = null;
    target.lastHttpStatus = null;
    target.consecutiveFailures = 0;
    target.cooldownUntil = null;
  }

  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

export async function setPrimaryNewsAiKey(
  env: NewsRuntimeEnv,
  keyId: string,
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const idx = vault.keys.findIndex((k) => k.id === keyId);
  if (idx < 0) throw new Error('المفتاح غير موجود.');
  vault.keys.forEach((k) => {
    k.isPrimary = k.id === keyId;
  });
  const [chosen] = vault.keys.splice(idx, 1);
  chosen.enabled = true;
  vault.keys.unshift(chosen);
  vault.activeKeyId = chosen.id;
  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

export async function reorderNewsAiKeys(
  env: NewsRuntimeEnv,
  orderedIds: string[],
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const map = new Map(vault.keys.map((k) => [k.id, k]));
  const reordered: StoredNewsApiKey[] = [];
  for (const id of orderedIds) {
    const found = map.get(id);
    if (found) {
      reordered.push(found);
      map.delete(id);
    }
  }
  for (const rem of map.values()) reordered.push(rem);
  reordered.forEach((k, idx) => {
    k.priority = idx;
    k.isPrimary = idx === 0;
  });
  vault.keys = reordered;
  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

export async function deleteNewsAiKeyById(
  env: NewsRuntimeEnv,
  keyId: string,
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const before = vault.keys.length;
  vault.keys = vault.keys.filter((k) => k.id !== keyId);
  if (vault.keys.length === before) throw new Error('المفتاح غير موجود.');
  if (vault.keys.length > 0 && !vault.keys.some((k) => k.isPrimary)) {
    vault.keys[0].isPrimary = true;
  }
  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

export async function saveNewsAiConfig(
  env: NewsRuntimeEnv,
  input: {
    apiKey?: string;
    label?: string;
    model?: string;
    fallbackModels?: string[];
    enabled?: boolean;
    autoFailoverEnabled?: boolean;
    preferPrimary?: boolean;
  },
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);

  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    // Backwards-compatible single-key save updates/creates primary key
    const existingPrimary = vault.keys.find((k) => k.isPrimary) ?? vault.keys[0];
    if (existingPrimary) {
      await updateNewsAiKey(env, existingPrimary.id, { apiKey: input.apiKey, label: input.label }, authCtx);
    } else {
      await addNewsAiKey(env, { apiKey: input.apiKey, label: input.label || 'المفتاح الأساسي', makePrimary: true }, authCtx);
    }
    return saveNewsAiConfig(
      env,
      {
        model: input.model,
        fallbackModels: input.fallbackModels,
        enabled: input.enabled,
        autoFailoverEnabled: input.autoFailoverEnabled,
        preferPrimary: input.preferPrimary,
      },
      authCtx
    );
  }

  if (typeof input.model === 'string' && input.model.trim()) {
    const modelId = input.model.trim();
    if (!NEWS_GEMINI_MODELS.some((m) => m.id === modelId)) {
      throw new Error('النموذج المختار غير مدعوم في غرفة الأخبار.');
    }
    if (modelId !== vault.model) {
      vault.model = modelId;
      vault.lastTestStatus = 'untested';
      vault.lastTestError = null;
    }
  }

  if (Array.isArray(input.fallbackModels)) {
    const cleaned = Array.from(
      new Set(input.fallbackModels.filter((m) => NEWS_GEMINI_MODELS.some((x) => x.id === m)))
    );
    if (cleaned.length > 0) vault.fallbackModels = cleaned;
  }

  if (typeof input.enabled === 'boolean') vault.enabled = input.enabled;
  if (typeof input.autoFailoverEnabled === 'boolean') vault.autoFailoverEnabled = input.autoFailoverEnabled;
  if (typeof input.preferPrimary === 'boolean') vault.preferPrimary = input.preferPrimary;

  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

export async function deleteNewsAiKey(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  vault.keys = [];
  vault.encryptedKey = null;
  vault.maskedKey = null;
  vault.activeKeyId = null;
  vault.lastTestedAt = null;
  vault.lastTestStatus = 'untested';
  vault.lastTestError = null;
  const saved = await writeNewsAiVault(env, vault, authCtx);
  await syncPublicAiMeta(env, saved, authCtx);
  return getPublicNewsAiConfig(env, authCtx);
}

/**
 * Updates per-key health metrics after a live API call or test.
 * Distinguishes invalid keys (401/403 -> permanent skip until replaced)
 * from temporary quota/overload/timeout errors (exponential cooldown).
 */
export async function recordNewsKeyOutcome(
  env: NewsRuntimeEnv,
  keyId: string,
  outcome: {
    ok: boolean;
    httpStatus: number | null;
    error?: string | null;
    tested?: boolean;
  },
  authCtx?: VaultAuthContext
): Promise<void> {
  if (keyId.startsWith('env_')) {
    await recordNewsAiTestResult(
      env,
      outcome.ok ? 'ok' : 'error',
      outcome.error ?? null,
      authCtx
    );
    return;
  }
  const vault = await readNewsAiVault(env, authCtx);
  const target = vault.keys.find((k) => k.id === keyId);
  if (!target) return;

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  target.totalCalls += 1;
  target.lastUsedAt = nowIso;
  if (outcome.tested) target.lastTestedAt = nowIso;
  target.lastHttpStatus = outcome.httpStatus;

  if (outcome.ok) {
    target.status = 'active';
    target.lastSuccessAt = nowIso;
    target.lastError = null;
    target.consecutiveFailures = 0;
    target.cooldownUntil = null;
    vault.activeKeyId = target.id;
    vault.lastTestStatus = 'ok';
    vault.lastTestError = null;
    if (outcome.tested) vault.lastTestedAt = nowIso;
  } else {
    target.totalFailures += 1;
    target.consecutiveFailures += 1;
    target.lastError = outcome.error ? outcome.error.slice(0, 300) : 'فشل الاتصال بـ Gemini.';

    if (outcome.httpStatus === 401 || outcome.httpStatus === 403) {
      target.status = 'invalid';
      target.cooldownUntil = null;
    } else if (outcome.httpStatus === 429) {
      target.status = 'quota_exceeded';
      const minutes = Math.min(30, 3 * Math.pow(2, Math.min(3, target.consecutiveFailures - 1)));
      target.cooldownUntil = new Date(now + minutes * 60_000).toISOString();
    } else if (
      outcome.httpStatus === 503 ||
      outcome.httpStatus === 504 ||
      outcome.httpStatus === 502 ||
      outcome.httpStatus === 500
    ) {
      target.status = 'cooldown';
      const minutes = Math.min(15, 2 * Math.pow(2, Math.min(3, target.consecutiveFailures - 1)));
      target.cooldownUntil = new Date(now + minutes * 60_000).toISOString();
    } else {
      target.status = 'error';
      target.cooldownUntil = new Date(now + 2 * 60_000).toISOString();
    }

    if (outcome.tested) {
      vault.lastTestedAt = nowIso;
      vault.lastTestStatus = 'error';
      vault.lastTestError = target.lastError;
    }
  }

  const saved = await writeNewsAiVault(env, vault, authCtx).catch(() => vault);
  await syncPublicAiMeta(env, saved, authCtx);
}

export async function recordNewsAiTestResult(
  env: NewsRuntimeEnv,
  status: 'ok' | 'error',
  errorMsg: string | null,
  authCtx?: VaultAuthContext,
  _testedModel?: string
): Promise<void> {
  const vault = await readNewsAiVault(env, authCtx);
  const now = new Date().toISOString();
  vault.lastTestedAt = now;
  vault.lastTestStatus = status;
  vault.lastTestError = errorMsg ? errorMsg.slice(0, 320) : null;
  const saved = await writeNewsAiVault(env, vault, authCtx).catch(() => vault);
  await syncPublicAiMeta(env, saved, authCtx);
}

/**
 * Resolves the ordered credential failover chain:
 *   - Enabled vault keys (sorted by priority/primary, respecting preferPrimary & cooldowns)
 *   - Followed by env secrets (NEWS_GEMINI_API_KEY -> GEMINI_API_KEY)
 * Automatically skips permanently invalid keys (401/403).
 */
export async function resolveNewsGeminiCredentialChain(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext,
  opts?: { specificKeyId?: string; includeCooldown?: boolean; nowMs?: number }
): Promise<{
  keys: ResolvedNewsGeminiKey[];
  autoFailoverEnabled: boolean;
  enabled: boolean;
  model: string;
  fallbackModels: string[];
}> {
  const vault = await readNewsAiVault(env, authCtx);
  const secret = getEncryptionSecret(env);
  const nowMs = opts?.nowMs ?? Date.now();

  const resolved: ResolvedNewsGeminiKey[] = [];
  const seenSecrets = new Set<string>();

  const candidateVaultKeys = opts?.specificKeyId
    ? vault.keys.filter((k) => k.id === opts.specificKeyId)
    : vault.keys.filter((k) => k.enabled && k.status !== 'invalid');

  // Sort: if preferPrimary is true, primary always leads (once cooldown expires).
  // Otherwise, keep currently active healthy key first.
  const ordered = [...candidateVaultKeys].sort((a, b) => {
    const aCooling = a.cooldownUntil ? Date.parse(a.cooldownUntil) > nowMs : false;
    const bCooling = b.cooldownUntil ? Date.parse(b.cooldownUntil) > nowMs : false;
    if (aCooling !== bCooling) return aCooling ? 1 : -1;
    if (vault.preferPrimary) {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    } else if (vault.activeKeyId) {
      if ((a.id === vault.activeKeyId) !== (b.id === vault.activeKeyId)) {
        return a.id === vault.activeKeyId ? -1 : 1;
      }
    }
    return a.priority - b.priority;
  });

  for (const k of ordered) {
    const inCooldown = k.cooldownUntil ? Date.parse(k.cooldownUntil) > nowMs : false;
    if (inCooldown && !opts?.includeCooldown && !opts?.specificKeyId) continue;
    try {
      const apiKey = (await decryptApiKey(k.encryptedKey, secret)).trim();
      if (!apiKey || seenSecrets.has(apiKey)) continue;
      seenSecrets.add(apiKey);
      resolved.push({
        id: k.id,
        label: k.label,
        apiKey,
        maskedKey: k.maskedKey,
        isPrimary: k.isPrimary,
        keySource: 'vault',
        model: vault.model,
        fallbackModels: vault.fallbackModels,
        enabled: vault.enabled,
        inCooldown,
        cooldownUntil: k.cooldownUntil,
      });
    } catch {
      // Skip undecryptable key cleanly
    }
  }

  // Append server env secrets as automatic backups unless targeting a specific vault key
  if (!opts?.specificKeyId) {
    for (const ek of getEnvNewsGeminiKeys(env)) {
      if (seenSecrets.has(ek.apiKey)) continue;
      seenSecrets.add(ek.apiKey);
      resolved.push({
        id: ek.id,
        label: ek.label,
        apiKey: ek.apiKey,
        maskedKey: maskApiKey(ek.apiKey),
        isPrimary: resolved.length === 0,
        keySource: ek.source,
        model: vault.model,
        fallbackModels: vault.fallbackModels,
        enabled: vault.enabled,
        inCooldown: false,
        cooldownUntil: null,
      });
    }
  }

  return {
    keys: resolved,
    autoFailoverEnabled: vault.autoFailoverEnabled,
    enabled: vault.enabled,
    model: vault.model,
    fallbackModels: vault.fallbackModels,
  };
}

/**
 * Backwards-compatible helper returning the highest-priority usable credential.
 */
export async function resolveNewsGeminiCredential(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<{
  id: string;
  label: string;
  apiKey: string;
  model: string;
  fallbackModels: string[];
  enabled: boolean;
  keySource: NewsAiKeySource;
} | null> {
  const chain = await resolveNewsGeminiCredentialChain(env, authCtx, { includeCooldown: true });
  const first = chain.keys[0];
  if (!first) return null;
  return {
    id: first.id,
    label: first.label,
    apiKey: first.apiKey,
    model: chain.model,
    fallbackModels: chain.fallbackModels,
    enabled: chain.enabled,
    keySource: first.keySource,
  };
}

/* ============================================================================
 * 7. ISOLATED NEWSROOM OPENROUTER AI VAULT (Optional secondary/primary provider)
 *    Never interferes with Gemini vault or Smart Editor.
 * ============================================================================ */
interface NewsOpenRouterVaultPayload {
  version: 1;
  enabled: boolean;
  encryptedKey: string | null;
  maskedKey: string | null;
  priority: NewsOpenRouterPriority;
  primaryModel: string;
  fallbackModel: string;
  allowPaidModels: boolean;
  dailyTokenLimit: number;
  taskModels: Partial<Record<NewsOpenRouterTaskId, string>>;
  lastStatus: 'untested' | 'ok' | 'error';
  lastError: string | null;
  lastTestedAt: string | null;
  lastUsedAt: string | null;
  lastUsedModel: string | null;
  totalCalls: number;
  totalFailures: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  updatedAt: string;
}

const VALID_OR_PRIORITIES: ReadonlyArray<NewsOpenRouterPriority> = [
  'gemini_only',
  'gemini_first',
  'openrouter_first',
];

const VALID_OR_TASKS: ReadonlyArray<NewsOpenRouterTaskId> = [
  'editing',
  'summarizing',
  'rewriting',
  'proofreading',
  'dedup_similarity',
  'quality_check',
];

function emptyOpenRouterVault(): NewsOpenRouterVaultPayload {
  return {
    version: 1,
    enabled: false,
    encryptedKey: null,
    maskedKey: null,
    priority: 'gemini_first',
    primaryModel: 'openrouter/free',
    fallbackModel: 'openrouter/free',
    allowPaidModels: false,
    dailyTokenLimit: 0,
    taskModels: {},
    lastStatus: 'untested',
    lastError: null,
    lastTestedAt: null,
    lastUsedAt: null,
    lastUsedModel: null,
    totalCalls: 0,
    totalFailures: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    totalCostUsd: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function normalizeOpenRouterVault(
  raw: Partial<NewsOpenRouterVaultPayload> | null | undefined
): NewsOpenRouterVaultPayload {
  const base = emptyOpenRouterVault();
  if (!raw || typeof raw !== 'object') return base;
  const taskModels: Partial<Record<NewsOpenRouterTaskId, string>> = {};
  if (raw.taskModels && typeof raw.taskModels === 'object') {
    for (const t of VALID_OR_TASKS) {
      const val = (raw.taskModels as Record<string, unknown>)[t];
      if (typeof val === 'string' && val.trim()) {
        taskModels[t] = val.trim().slice(0, 120);
      }
    }
  }
  return {
    version: 1,
    enabled: Boolean(raw.enabled),
    encryptedKey: typeof raw.encryptedKey === 'string' && raw.encryptedKey.trim() ? raw.encryptedKey : null,
    maskedKey: typeof raw.maskedKey === 'string' && raw.maskedKey.trim() ? raw.maskedKey : null,
    priority:
      raw.priority && VALID_OR_PRIORITIES.includes(raw.priority)
        ? raw.priority
        : 'gemini_first',
    primaryModel:
      typeof raw.primaryModel === 'string' && raw.primaryModel.trim()
        ? raw.primaryModel.trim().slice(0, 120)
        : 'openrouter/free',
    fallbackModel:
      typeof raw.fallbackModel === 'string' && raw.fallbackModel.trim()
        ? raw.fallbackModel.trim().slice(0, 120)
        : 'openrouter/free',
    allowPaidModels: Boolean(raw.allowPaidModels),
    dailyTokenLimit:
      typeof raw.dailyTokenLimit === 'number' && Number.isFinite(raw.dailyTokenLimit) && raw.dailyTokenLimit >= 0
        ? Math.floor(raw.dailyTokenLimit)
        : 0,
    taskModels,
    lastStatus:
      raw.lastStatus === 'ok' || raw.lastStatus === 'error' ? raw.lastStatus : 'untested',
    lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
    lastTestedAt: typeof raw.lastTestedAt === 'string' ? raw.lastTestedAt : null,
    lastUsedAt: typeof raw.lastUsedAt === 'string' ? raw.lastUsedAt : null,
    lastUsedModel: typeof raw.lastUsedModel === 'string' ? raw.lastUsedModel : null,
    totalCalls: typeof raw.totalCalls === 'number' && Number.isFinite(raw.totalCalls) ? Math.max(0, Math.floor(raw.totalCalls)) : 0,
    totalFailures: typeof raw.totalFailures === 'number' && Number.isFinite(raw.totalFailures) ? Math.max(0, Math.floor(raw.totalFailures)) : 0,
    totalInputTokens: typeof raw.totalInputTokens === 'number' && Number.isFinite(raw.totalInputTokens) ? Math.max(0, Math.floor(raw.totalInputTokens)) : 0,
    totalOutputTokens: typeof raw.totalOutputTokens === 'number' && Number.isFinite(raw.totalOutputTokens) ? Math.max(0, Math.floor(raw.totalOutputTokens)) : 0,
    totalTokens: typeof raw.totalTokens === 'number' && Number.isFinite(raw.totalTokens) ? Math.max(0, Math.floor(raw.totalTokens)) : 0,
    totalCostUsd: typeof raw.totalCostUsd === 'number' && Number.isFinite(raw.totalCostUsd) ? Math.max(0, raw.totalCostUsd) : 0,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
  };
}

function getEnvOpenRouterKey(env: NewsRuntimeEnv): string | null {
  const k = (env.OPENROUTER_API_KEY ?? '').trim();
  return k.length >= 16 ? k : null;
}

export async function readNewsOpenRouterVault(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsOpenRouterVaultPayload> {
  const backend = resolveVaultBackend(env, authCtx);
  const kv = getKv(env);
  if (backend === 'cloudflare_kv' && kv) {
    try {
      const raw = await kv.get(KV_NEWS_OPENROUTER_VAULT_KEY);
      if (raw) return normalizeOpenRouterVault(JSON.parse(raw) as Partial<NewsOpenRouterVaultPayload>);
    } catch {
      // Fall through
    }
  } else if (backend === 'supabase_vault') {
    try {
      const snap = await readAuditSnapshot(
        env,
        AUDIT_NEWS_OPENROUTER_ENTITY,
        AUDIT_NEWS_OPENROUTER_ID,
        authCtx
      );
      if (snap.found && snap.details?.vault) {
        return normalizeOpenRouterVault(snap.details.vault as Partial<NewsOpenRouterVaultPayload>);
      }
    } catch {
      // Fall through
    }
  }
  return memNewsOpenRouterVault
    ? normalizeOpenRouterVault(JSON.parse(JSON.stringify(memNewsOpenRouterVault)))
    : emptyOpenRouterVault();
}

async function writeNewsOpenRouterVault(
  env: NewsRuntimeEnv,
  vault: NewsOpenRouterVaultPayload,
  authCtx?: VaultAuthContext
): Promise<NewsOpenRouterVaultPayload> {
  const normalized = normalizeOpenRouterVault(vault);
  normalized.updatedAt = new Date().toISOString();
  const backend = resolveVaultBackend(env, authCtx);
  const kv = getKv(env);
  if (backend === 'cloudflare_kv' && kv) {
    await kv.put(KV_NEWS_OPENROUTER_VAULT_KEY, JSON.stringify(normalized));
  } else if (backend === 'supabase_vault') {
    const ok = await writeAuditSnapshot(
      env,
      AUDIT_NEWS_OPENROUTER_ENTITY,
      AUDIT_NEWS_OPENROUTER_ID,
      AUDIT_NEWS_OPENROUTER_ACTION,
      { schema: 1, vault: normalized },
      authCtx
    );
    if (!ok) {
      throw new Error('تعذّر حفظ إعدادات OpenRouter المشفّرة في خزنة قاعدة البيانات.');
    }
  }
  memNewsOpenRouterVault = JSON.parse(JSON.stringify(normalized));
  return normalized;
}

export async function getPublicNewsOpenRouterConfig(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsOpenRouterConfigResponse> {
  const vault = await readNewsOpenRouterVault(env, authCtx);
  const backend = resolveVaultBackend(env, authCtx);
  const hasSecret = Boolean(getEncryptionSecret(env));
  const envKey = getEnvOpenRouterKey(env);

  let keySource: 'vault' | 'env' | 'none' = 'none';
  let maskedKey: string | null = null;
  let hasKey = false;

  if (vault.encryptedKey) {
    keySource = 'vault';
    maskedKey = vault.maskedKey;
    hasKey = true;
  } else if (envKey) {
    keySource = 'env';
    maskedKey = maskApiKey(envKey);
    hasKey = true;
  }

  const warnings: string[] = [];
  if (vault.enabled && !hasKey) {
    warnings.push(
      'OpenRouter مفعّل لكن لا يوجد مفتاح API محفوظ ولا متغير OPENROUTER_API_KEY على الخادم — سيستمر النظام على Gemini دون توقف.'
    );
  }
  if ((backend === 'supabase_vault' || backend === 'cloudflare_kv') && !hasSecret) {
    warnings.push(
      'لحفظ مفتاح OpenRouter مشفّراً بشكل دائم في الخزنة، أضف متغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات الخادم.'
    );
  }
  if (backend === 'server_memory' && !envKey && vault.encryptedKey) {
    warnings.push(
      'يُحفظ مفتاح OpenRouter حالياً في ذاكرة الخادم المؤقتة. لحفظ دائم أضف OPENROUTER_API_KEY في الأسرار.'
    );
  }
  if (vault.allowPaidModels) {
    warnings.push('تحذير: السماح بالنماذج المدفوعة مفعّل — قد يترتب عليه استهلاك رصيد OpenRouter.');
  }

  return {
    enabled: vault.enabled,
    hasKey,
    keySource,
    maskedKey,
    envConfigured: Boolean(envKey),
    priority: vault.priority,
    primaryModel: vault.primaryModel,
    fallbackModel: vault.fallbackModel,
    allowPaidModels: vault.allowPaidModels,
    dailyTokenLimit: vault.dailyTokenLimit,
    taskModels: { ...vault.taskModels },
    lastStatus: vault.lastStatus,
    lastError: vault.lastError,
    lastTestedAt: vault.lastTestedAt,
    lastUsedAt: vault.lastUsedAt,
    lastUsedModel: vault.lastUsedModel,
    totalCalls: vault.totalCalls,
    totalFailures: vault.totalFailures,
    totalInputTokens: vault.totalInputTokens,
    totalOutputTokens: vault.totalOutputTokens,
    totalTokens: vault.totalTokens,
    totalCostUsd: vault.totalCostUsd,
    storageBackend: backend,
    encryptionReady: backend === 'server_memory' || hasSecret,
    encryptionSecretConfigured: hasSecret,
    warnings,
  };
}

export async function saveNewsOpenRouterConfig(
  env: NewsRuntimeEnv,
  input: {
    apiKey?: string;
    enabled?: boolean;
    priority?: NewsOpenRouterPriority;
    primaryModel?: string;
    fallbackModel?: string;
    allowPaidModels?: boolean;
    dailyTokenLimit?: number;
    taskModels?: Partial<Record<NewsOpenRouterTaskId, string>>;
  },
  authCtx?: VaultAuthContext
): Promise<NewsOpenRouterConfigResponse> {
  const vault = await readNewsOpenRouterVault(env, authCtx);

  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    const cleanKey = input.apiKey.trim().replace(/^["']+|["']+$/g, '').trim();
    if (/\s/.test(cleanKey) || cleanKey.length < 16 || cleanKey.length > 512) {
      throw new Error('مفتاح OpenRouter غير صالح أو قصير جداً. تأكد من نسخه كاملاً دون مسافات.');
    }
    const backend = resolveVaultBackend(env, authCtx);
    const secret = getEncryptionSecret(env);
    if ((backend === 'cloudflare_kv' || backend === 'supabase_vault') && !secret) {
      throw new Error(
        'يتطلب الحفظ الدائم المشفّر إضافة متغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات الخادم.'
      );
    }
    vault.encryptedKey = await encryptApiKey(cleanKey, secret);
    vault.maskedKey = maskApiKey(cleanKey);
    vault.lastStatus = 'untested';
    vault.lastError = null;
  }

  if (typeof input.enabled === 'boolean') vault.enabled = input.enabled;
  if (input.priority && VALID_OR_PRIORITIES.includes(input.priority)) {
    vault.priority = input.priority;
  }
  if (typeof input.primaryModel === 'string' && input.primaryModel.trim()) {
    vault.primaryModel = input.primaryModel.trim().slice(0, 120);
  }
  if (typeof input.fallbackModel === 'string' && input.fallbackModel.trim()) {
    vault.fallbackModel = input.fallbackModel.trim().slice(0, 120);
  }
  if (typeof input.allowPaidModels === 'boolean') {
    vault.allowPaidModels = input.allowPaidModels;
  }
  if (typeof input.dailyTokenLimit === 'number' && Number.isFinite(input.dailyTokenLimit) && input.dailyTokenLimit >= 0) {
    vault.dailyTokenLimit = Math.floor(input.dailyTokenLimit);
  }
  if (input.taskModels && typeof input.taskModels === 'object') {
    const nextTasks: Partial<Record<NewsOpenRouterTaskId, string>> = {};
    for (const t of VALID_OR_TASKS) {
      const val = input.taskModels[t];
      if (typeof val === 'string' && val.trim()) {
        nextTasks[t] = val.trim().slice(0, 120);
      }
    }
    vault.taskModels = nextTasks;
  }

  await writeNewsOpenRouterVault(env, vault, authCtx);
  return getPublicNewsOpenRouterConfig(env, authCtx);
}

export async function deleteNewsOpenRouterKey(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsOpenRouterConfigResponse> {
  const vault = await readNewsOpenRouterVault(env, authCtx);
  vault.encryptedKey = null;
  vault.maskedKey = null;
  vault.lastStatus = 'untested';
  vault.lastError = null;
  await writeNewsOpenRouterVault(env, vault, authCtx);
  return getPublicNewsOpenRouterConfig(env, authCtx);
}

export interface ResolvedNewsOpenRouterCredential {
  apiKey: string;
  maskedKey: string;
  keySource: 'openrouter_vault' | 'env_openrouter';
  enabled: boolean;
  priority: NewsOpenRouterPriority;
  primaryModel: string;
  fallbackModel: string;
  allowPaidModels: boolean;
  dailyTokenLimit: number;
  taskModels: Partial<Record<NewsOpenRouterTaskId, string>>;
  totalTokens: number;
}

export async function resolveNewsOpenRouterCredential(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<ResolvedNewsOpenRouterCredential | null> {
  const vault = await readNewsOpenRouterVault(env, authCtx);
  const secret = getEncryptionSecret(env);

  let apiKey: string | null = null;
  let maskedKey = '';
  let keySource: 'openrouter_vault' | 'env_openrouter' = 'openrouter_vault';

  if (vault.encryptedKey) {
    try {
      const dec = (await decryptApiKey(vault.encryptedKey, secret)).trim();
      if (dec.length >= 16) {
        apiKey = dec;
        maskedKey = vault.maskedKey || maskApiKey(dec);
        keySource = 'openrouter_vault';
      }
    } catch {
      // Fall through to env key
    }
  }

  if (!apiKey) {
    const envKey = getEnvOpenRouterKey(env);
    if (envKey) {
      apiKey = envKey;
      maskedKey = maskApiKey(envKey);
      keySource = 'env_openrouter';
    }
  }

  if (!apiKey) return null;

  return {
    apiKey,
    maskedKey,
    keySource,
    enabled: vault.enabled,
    priority: vault.priority,
    primaryModel: vault.primaryModel,
    fallbackModel: vault.fallbackModel,
    allowPaidModels: vault.allowPaidModels,
    dailyTokenLimit: vault.dailyTokenLimit,
    taskModels: { ...vault.taskModels },
    totalTokens: vault.totalTokens,
  };
}

export async function recordNewsOpenRouterUsage(
  env: NewsRuntimeEnv,
  outcome: {
    ok: boolean;
    model?: string;
    error?: string | null;
    tested?: boolean;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    costUsd?: number;
  },
  authCtx?: VaultAuthContext
): Promise<void> {
  const vault = await readNewsOpenRouterVault(env, authCtx);
  const nowIso = new Date().toISOString();
  vault.totalCalls += 1;
  if (outcome.tested) vault.lastTestedAt = nowIso;
  if (outcome.ok) {
    vault.lastStatus = 'ok';
    vault.lastError = null;
    vault.lastUsedAt = nowIso;
    if (outcome.model) vault.lastUsedModel = outcome.model;
    vault.totalInputTokens += Math.max(0, Math.round(outcome.inputTokens ?? 0));
    vault.totalOutputTokens += Math.max(0, Math.round(outcome.outputTokens ?? 0));
    vault.totalTokens += Math.max(0, Math.round(outcome.totalTokens ?? 0));
    vault.totalCostUsd = Number((vault.totalCostUsd + Math.max(0, outcome.costUsd ?? 0)).toFixed(6));
  } else {
    vault.totalFailures += 1;
    vault.lastStatus = 'error';
    vault.lastError = outcome.error ? outcome.error.slice(0, 300) : 'تعذّر الاتصال بـ OpenRouter.';
  }
  await writeNewsOpenRouterVault(env, vault, authCtx).catch(() => undefined);
}

