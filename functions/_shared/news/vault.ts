/**
 * Isolated storage layer for ALMASAHA NEWS & SITE CONTROL.
 * Uses ONLY existing Supabase tables (zero new tables created!):
 *   - public.site_settings (public read, admin write):
 *       * key = 'site_control'   -> Site Control button/section visibility
 *       * key = 'news_config'    -> News Coverage Control, RSS sources, auto-publish & public AI meta
 *       * key = 'news_items'     -> Published news items (100% isolated from public.articles)
 *   - public.audit_logs (admin-only RLS):
 *       * entity_type = 'news_ai_vault_snapshot', entity_id = 'news_ai_vault_v1'
 *         -> AES-256-GCM encrypted Gemini API key exclusively for the Newsroom AI Engine.
 *            COMPLETELY ISOLATED from Smart Editor (ai_vault_v1).
 *       * entity_type = 'news_draft_queue', entity_id = 'news_queue_v1'
 *         -> Admin-only review/pending_ai/rejected/archived news queue + logs.
 *
 * Also mirrors to Cloudflare KV when AI_CONFIG_KV or NEWS_CONFIG_KV is bound
 * under dedicated `almasaha:news_*` keys so it never collides with Smart Editor.
 */

import {
  decryptApiKey,
  encryptApiKey,
  maskApiKey,
} from '../ai/crypto.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  createDefaultNewsConfig,
  NEWS_GEMINI_MODELS,
  normalizeNewsConfig,
  type NewsAiConfigResponse,
  type NewsConfig,
  type NewsItem,
  type NewsLogEntry,
} from '../../../src/lib/newsTypes.ts';
import {
  createDefaultSiteControlConfig,
  normalizeSiteControlConfig,
  type SiteControlConfig,
} from '../../../src/lib/siteControl.ts';

export interface NewsRuntimeEnv extends AiRuntimeEnv {
  NEWS_CONFIG_KV?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string) => Promise<void>;
    delete?: (key: string) => Promise<void>;
  };
  NEWS_CRON_SECRET?: string;
}

const SITE_CONTROL_KEY = 'site_control';
const NEWS_CONFIG_KEY = 'news_config';
const NEWS_ITEMS_KEY = 'news_items';

const KV_SITE_CONTROL_KEY = 'almasaha:site_control:v1';
const KV_NEWS_CONFIG_KEY = 'almasaha:news_config:v1';
const KV_NEWS_ITEMS_KEY = 'almasaha:news_items:v1';
const KV_NEWS_QUEUE_KEY = 'almasaha:news_queue:v1';
const KV_NEWS_AI_VAULT_KEY = 'almasaha:news_ai_vault:v1';

const AUDIT_NEWS_VAULT_ENTITY = 'news_ai_vault_snapshot';
const AUDIT_NEWS_VAULT_ID = 'news_ai_vault_v1';
const AUDIT_NEWS_VAULT_ACTION = 'news_ai_vault_sync';

const AUDIT_NEWS_QUEUE_ENTITY = 'news_draft_queue';
const AUDIT_NEWS_QUEUE_ID = 'news_queue_v1';
const AUDIT_NEWS_QUEUE_ACTION = 'news_queue_sync';

const SUPABASE_TIMEOUT_MS = 10_000;
const MAX_PUBLISHED_ITEMS = 120;
const MAX_QUEUE_ITEMS = 150;
const MAX_LOGS = 80;

export interface NewsQueuePayload {
  items: NewsItem[];
  logs: NewsLogEntry[];
  updatedAt: string;
}

interface NewsAiVaultPayload {
  version: 1;
  encryptedKey: string | null;
  maskedKey: string | null;
  enabled: boolean;
  model: string;
  lastTestedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestError: string | null;
  updatedAt: string;
}

// Local dev memory fallbacks (used only when neither KV nor Supabase credentials exist)
let memSiteControl: SiteControlConfig | null = null;
let memNewsConfig: NewsConfig | null = null;
let memNewsItems: NewsItem[] | null = null;
let memNewsQueue: NewsQueuePayload | null = null;
let memNewsAiVault: NewsAiVaultPayload | null = null;

function getKv(env: NewsRuntimeEnv) {
  return env.NEWS_CONFIG_KV || env.AI_CONFIG_KV || null;
}

function getEncryptionSecret(env: NewsRuntimeEnv): string | null {
  const s = (env.AI_KEY_ENCRYPTION_SECRET ?? '').trim();
  return s.length >= 16 ? s : null;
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
    // Fall through to KV/memory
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
  let persisted = false;
  if (getSupabaseConfig(env)) {
    const ok = await writeSiteSetting(env, SITE_CONTROL_KEY, next, authCtx);
    if (ok) persisted = true;
  }
  if (kv) {
    try {
      await kv.put(KV_SITE_CONTROL_KEY, JSON.stringify(next));
      persisted = true;
    } catch {
      // Ignore
    }
  }
  memSiteControl = next;
  if (!persisted && getSupabaseConfig(env)) {
    // Keep in-memory copy updated and return it gracefully
  }
  return next;
}

/* ============================================================================
 * 2. NEWS CONFIG STORAGE (coverage, RSS sources, auto-publish, public AI meta)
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
 * 3. PUBLISHED NEWS ITEMS (public read, isolated from public.articles)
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
 * 4. ADMIN-ONLY NEWS QUEUE & LOGS (review, pending_ai, rejected, archived)
 * ============================================================================ */
function emptyQueue(): NewsQueuePayload {
  return { items: [], logs: [], updatedAt: new Date().toISOString() };
}

export async function readNewsQueue(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsQueuePayload> {
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(KV_NEWS_QUEUE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NewsQueuePayload>;
        return {
          items: Array.isArray(parsed.items) ? parsed.items : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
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
      return {
        items: Array.isArray(q.items) ? q.items : [],
        logs: Array.isArray(q.logs) ? q.logs : [],
        updatedAt: typeof q.updatedAt === 'string' ? q.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // Ignore
  }
  return memNewsQueue ?? emptyQueue();
}

export async function writeNewsQueue(
  env: NewsRuntimeEnv,
  payload: NewsQueuePayload,
  authCtx?: VaultAuthContext
): Promise<NewsQueuePayload> {
  const normalized: NewsQueuePayload = {
    items: payload.items.slice(0, MAX_QUEUE_ITEMS),
    logs: payload.logs.slice(0, MAX_LOGS),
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
 * 5. ISOLATED NEWSROOM GEMINI AI VAULT (Founder ONLY, AES-256-GCM encrypted)
 *    Completely separate from Smart Editor (ai_vault_v1) — ZERO shared keys!
 * ============================================================================ */
function emptyAiVault(): NewsAiVaultPayload {
  return {
    version: 1,
    encryptedKey: null,
    maskedKey: null,
    enabled: true,
    model: 'gemini-helium',
    lastTestedAt: null,
    lastTestStatus: 'untested',
    lastTestError: null,
    updatedAt: new Date().toISOString(),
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
    const raw = await kv.get(KV_NEWS_AI_VAULT_KEY);
    if (raw) {
      return { ...emptyAiVault(), ...(JSON.parse(raw) as Partial<NewsAiVaultPayload>) };
    }
  } else if (backend === 'supabase_vault') {
    const snap = await readAuditSnapshot(env, AUDIT_NEWS_VAULT_ENTITY, AUDIT_NEWS_VAULT_ID, authCtx);
    if (snap.found && snap.details?.vault) {
      return { ...emptyAiVault(), ...(snap.details.vault as Partial<NewsAiVaultPayload>) };
    }
  }
  return memNewsAiVault ? { ...memNewsAiVault } : emptyAiVault();
}

async function writeNewsAiVault(
  env: NewsRuntimeEnv,
  vault: NewsAiVaultPayload,
  authCtx?: VaultAuthContext
): Promise<void> {
  vault.updatedAt = new Date().toISOString();
  const backend = resolveVaultBackend(env, authCtx);
  const kv = getKv(env);
  if (backend === 'cloudflare_kv' && kv) {
    await kv.put(KV_NEWS_AI_VAULT_KEY, JSON.stringify(vault));
  } else if (backend === 'supabase_vault') {
    const ok = await writeAuditSnapshot(
      env,
      AUDIT_NEWS_VAULT_ENTITY,
      AUDIT_NEWS_VAULT_ID,
      AUDIT_NEWS_VAULT_ACTION,
      { schema: 1, vault },
      authCtx
    );
    if (!ok) {
      throw new Error('تعذّر حفظ مفتاح Gemini المشفّر في خزنة قاعدة البيانات.');
    }
  }
  memNewsAiVault = { ...vault };
}

export async function getPublicNewsAiConfig(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const backend = resolveVaultBackend(env, authCtx);
  const hasSecret = Boolean(getEncryptionSecret(env));
  const warnings: string[] = [];

  if (backend === 'supabase_vault' && !hasSecret) {
    warnings.push(
      'لحفظ مفتاح Gemini بشكل دائم ومشفّر في Supabase، أضف المتغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات بيئة الخادم.'
    );
  }
  if (backend === 'server_memory') {
    warnings.push(
      'يُحفظ المفتاح حالياً في ذاكرة الخادم المؤقتة المشفّرة (يُفقد بعد إعادة التشغيل). لحفظ دائم، اربط Supabase أو Cloudflare KV مع AI_KEY_ENCRYPTION_SECRET.'
    );
  }
  if (!vault.encryptedKey) {
    warnings.push(
      'لم يُضَف مفتاح Google Gemini الخاص بغرفة الأخبار بعد. أضفه من Google AI Studio لتفعيل إعادة الصياغة والتحليل التلقائي.'
    );
  }

  return {
    hasKey: Boolean(vault.encryptedKey),
    maskedKey: vault.maskedKey,
    enabled: vault.enabled,
    model: vault.model,
    availableModels: NEWS_GEMINI_MODELS.map((m) => ({ ...m })),
    storageBackend: backend,
    encryptionReady: backend === 'server_memory' || hasSecret,
    encryptionSecretConfigured: hasSecret,
    lastTestedAt: vault.lastTestedAt,
    lastTestStatus: vault.lastTestStatus,
    lastTestError: vault.lastTestError,
    warnings,
  };
}

export async function saveNewsAiConfig(
  env: NewsRuntimeEnv,
  input: {
    apiKey?: string;
    model?: string;
    enabled?: boolean;
  },
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  const backend = resolveVaultBackend(env, authCtx);
  const secret = getEncryptionSecret(env);

  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    const cleanKey = input.apiKey.trim();
    if (cleanKey.length < 15 || cleanKey.length > 512) {
      throw new Error('مفتاح Google Gemini غير صالح أو قصير جداً.');
    }
    if ((backend === 'cloudflare_kv' || backend === 'supabase_vault') && !secret) {
      throw new Error(
        'يتطلب الحفظ الدائم المشفّر إضافة AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في متغيرات الخادم.'
      );
    }
    vault.encryptedKey = await encryptApiKey(cleanKey, secret);
    vault.maskedKey = maskApiKey(cleanKey);
    vault.lastTestStatus = 'untested';
    vault.lastTestError = null;
  }

  if (typeof input.model === 'string' && input.model.trim()) {
    const modelId = input.model.trim();
    const allowed = NEWS_GEMINI_MODELS.some((m) => m.id === modelId);
    if (!allowed) {
      throw new Error('النموذج المختار غير مدعوم في غرفة الأخبار.');
    }
    if (modelId !== vault.model) {
      vault.model = modelId;
      vault.lastTestStatus = 'untested';
      vault.lastTestError = null;
    }
  }

  if (typeof input.enabled === 'boolean') {
    vault.enabled = input.enabled;
  }

  await writeNewsAiVault(env, vault, authCtx);

  // Sync non-secret public metadata into news_config
  const newsCfg = await readNewsConfig(env);
  newsCfg.ai = {
    enabled: vault.enabled,
    model: vault.model,
    lastTestedAt: vault.lastTestedAt,
    lastTestStatus: vault.lastTestStatus,
    lastTestError: vault.lastTestError,
  };
  await writeNewsConfig(env, newsCfg, authCtx);

  return getPublicNewsAiConfig(env, authCtx);
}

export async function deleteNewsAiKey(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<NewsAiConfigResponse> {
  const vault = await readNewsAiVault(env, authCtx);
  vault.encryptedKey = null;
  vault.maskedKey = null;
  vault.lastTestedAt = null;
  vault.lastTestStatus = 'untested';
  vault.lastTestError = null;
  await writeNewsAiVault(env, vault, authCtx);

  const newsCfg = await readNewsConfig(env);
  newsCfg.ai.lastTestedAt = null;
  newsCfg.ai.lastTestStatus = 'untested';
  newsCfg.ai.lastTestError = null;
  await writeNewsConfig(env, newsCfg, authCtx);

  return getPublicNewsAiConfig(env, authCtx);
}

export async function recordNewsAiTestResult(
  env: NewsRuntimeEnv,
  status: 'ok' | 'error',
  errorMsg: string | null,
  authCtx?: VaultAuthContext
): Promise<void> {
  const vault = await readNewsAiVault(env, authCtx);
  const now = new Date().toISOString();
  vault.lastTestedAt = now;
  vault.lastTestStatus = status;
  vault.lastTestError = errorMsg ? errorMsg.slice(0, 300) : null;
  await writeNewsAiVault(env, vault, authCtx);

  const newsCfg = await readNewsConfig(env);
  newsCfg.ai.lastTestedAt = now;
  newsCfg.ai.lastTestStatus = status;
  newsCfg.ai.lastTestError = vault.lastTestError;
  await writeNewsConfig(env, newsCfg, authCtx);
}

/**
 * Resolves the decrypted Gemini API key strictly on the server for Newsroom AI Engine ONLY.
 * Never returns the key to any browser response or logs it.
 * Note: Does NOT read from Smart Editor vault.
 */
export async function resolveNewsGeminiCredential(
  env: NewsRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<{ apiKey: string; model: string; enabled: boolean } | null> {
  const vault = await readNewsAiVault(env, authCtx);
  if (!vault.encryptedKey) return null;
  const secret = getEncryptionSecret(env);
  const apiKey = (await decryptApiKey(vault.encryptedKey, secret)).trim();
  if (!apiKey) return null;
  return {
    apiKey,
    model: vault.model || 'gemini-helium',
    enabled: vault.enabled !== false,
  };
}
