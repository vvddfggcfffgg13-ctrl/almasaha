/**
 * ALMASAHA — Server-Only AI Usage, Quota, Cost Monitor & Alert Engine.
 *
 * ZERO SUPABASE SCHEMA CHANGES:
 *   - Persists non-secret ledger inside existing public.site_settings (key = 'ai_usage_ledger_v1').
 *   - Persists founder alert settings inside existing public.site_settings (key = 'ai_usage_alerts_v1').
 *   - Mirrors to Cloudflare KV (AI_CONFIG_KV) when bound, with local memory fallback.
 *
 * STRICT HONESTY & PRIVACY:
 *   - Clearly separates (1) Official Provider Data vs (2) Internal ALMASAHA Request Counter.
 *   - Never invents costs, tokens, neurons, or balances when a provider API does not return them.
 *   - Never stores API keys, account IDs, bearer tokens, raw prompts, or private user content.
 *   - Alert thresholds (50%, 70%, 85%, 95%, 100%) fire ONLY on official percentage quota data.
 */

import { getCloudflareAiConfig, sanitizeCloudflareError } from './cloudflare.ts';
import type { AiErrorCode, AiProviderId, AiRuntimeEnv } from './types.ts';

export type AiOperationTaskKind =
  | 'article'
  | 'news'
  | 'poem'
  | 'edit_text'
  | 'proofread'
  | 'rewrite'
  | 'summarize'
  | 'image_generate'
  | 'cover_generate'
  | 'ask'
  | 'media_query'
  | 'test'
  | 'other';

export type AiQuotaThreshold = 50 | 70 | 85 | 95 | 100;
export const AI_QUOTA_THRESHOLDS: AiQuotaThreshold[] = [50, 70, 85, 95, 100];

export const CLOUDFLARE_DAILY_FREE_NEURONS = 10_000;
export const SITE_SETTINGS_USAGE_LEDGER_KEY = 'ai_usage_ledger_v1';
export const SITE_SETTINGS_USAGE_ALERTS_KEY = 'ai_usage_alerts_v1';
const KV_USAGE_LEDGER_KEY = 'almasaha:ai_usage_ledger:v1';
const KV_USAGE_ALERTS_KEY = 'almasaha:ai_usage_alerts:v1';

const MAX_OPERATION_LOGS = 200;
const MAX_DAILY_BUCKETS = 30;
const FETCH_TIMEOUT_MS = 8_000;
const OFFICIAL_CACHE_TTL_MS = 60_000;
const DB_TIMEOUT_MS = 10_000;

export interface AiReturnedUsage {
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  neurons?: number | null;
  costUsd?: number | null;
}

export interface AiOperationLogEntry {
  id: string;
  at: string;
  dateKeyBaghdad: string;
  provider: AiProviderId;
  model: string;
  taskType: AiOperationTaskKind;
  surface: string;
  ok: boolean;
  latencyMs: number | null;
  requestCount: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  neurons: number | null;
  costUsd: number | null;
  fallbackUsed: boolean;
  httpStatus: number | null;
  errorCode: AiErrorCode | null;
  errorSummary: string | null;
}

export interface AiProviderCounterBucket {
  requests: number;
  successCount: number;
  errorCount: number;
  fallbackCount: number;
  reportedInputTokens: number;
  reportedOutputTokens: number;
  reportedTotalTokens: number;
  reportedNeurons: number;
  reportedCostUsd: number;
  tokensReportedRequests: number;
  neuronsReportedRequests: number;
  costReportedRequests: number;
  lastAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorSummary: string | null;
}

export interface AiUsageLedgerState {
  version: 1;
  providers: Record<AiProviderId, AiProviderCounterBucket>;
  daily: Record<string, Partial<Record<AiProviderId, { requests: number; errors: number; tokens: number; neurons: number; costUsd: number }>>>;
  byModel: Record<string, { provider: AiProviderId; model: string; requests: number; errors: number; reportedTokens: number; reportedNeurons: number; reportedCostUsd: number; lastAt: string }>;
  byTask: Record<string, { taskType: AiOperationTaskKind; requests: number; errors: number; lastAt: string }>;
  logs: AiOperationLogEntry[];
  updatedAt: string;
}

export interface AiOfficialOpenRouterQuota {
  available: boolean;
  source: 'official';
  checkedAt: string;
  reasonAr: string | null;
  keyLabel?: string | null;
  usageUsd?: number | null;
  usageDailyUsd?: number | null;
  usageWeeklyUsd?: number | null;
  usageMonthlyUsd?: number | null;
  limitUsd?: number | null;
  limitRemainingUsd?: number | null;
  limitReset?: string | null;
  percentUsed?: number | null;
  disabled?: boolean | null;
  expiresAt?: string | null;
  accountTotalCreditsUsd?: number | null;
  accountTotalUsageUsd?: number | null;
  accountRemainingUsd?: number | null;
  billingWarningAr: string;
}

export interface AiOfficialCloudflareQuota {
  available: boolean;
  source: 'official';
  checkedAt: string;
  reasonAr: string | null;
  neuronsUsed?: number | null;
  neuronsLimit: number;
  neuronsRemaining?: number | null;
  percentUsed?: number | null;
  requests?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  byModel?: Array<{
    modelId: string;
    requests: number;
    neurons: number;
    inputTokens: number;
    outputTokens: number;
  }>;
  resetUtcIso: string;
  resetBaghdadLabel: string;
  resetCountdownLabel: string;
  minutesUntilReset: number;
  propagationNoteAr: string;
}

export interface AiOfficialGeminiQuota {
  available: boolean;
  source: 'official';
  checkedAt: string;
  reasonAr: string;
  modelsReachable?: boolean | null;
  availableModelsCount?: number | null;
  lastRateLimitAt?: string | null;
}

export interface AiUsageAlertConfig {
  enabled: boolean;
  thresholds: AiQuotaThreshold[];
  providers: {
    gemini: boolean;
    openrouter: boolean;
    cloudflare: boolean;
  };
  updatedAt: string;
}

export interface AiActiveAlert {
  id: string;
  provider: AiProviderId;
  providerLabel: string;
  threshold: AiQuotaThreshold;
  percentUsed: number;
  severity: 'info' | 'warning' | 'critical';
  source: 'official';
  messageAr: string;
  checkedAt: string;
}

export interface AiMonitorSnapshot {
  generatedAt: string;
  baghdadTodayKey: string;
  baghdadNowLabel: string;
  storageBackend: 'site_settings' | 'cloudflare_kv' | 'server_memory';
  persistent: boolean;
  internalTotals: {
    allRequests: number;
    todayRequests: number;
    successCount: number;
    errorCount: number;
    fallbackCount: number;
    reportedCostUsd: number;
    costReportedRequests: number;
    reportedNeurons: number;
    neuronsReportedRequests: number;
    reportedTokens: number;
    tokensReportedRequests: number;
  };
  internalByProvider: Record<AiProviderId, AiProviderCounterBucket>;
  todayByProvider: Record<AiProviderId, { requests: number; errors: number; tokens: number; neurons: number; costUsd: number }>;
  dailyHistory: Array<{
    dateKey: string;
    gemini: number;
    openrouter: number;
    cloudflare: number;
    total: number;
    errors: number;
  }>;
  byModel: Array<{
    provider: AiProviderId;
    model: string;
    requests: number;
    errors: number;
    reportedTokens: number;
    reportedNeurons: number;
    reportedCostUsd: number;
    lastAt: string;
  }>;
  byTask: Array<{
    taskType: AiOperationTaskKind;
    requests: number;
    errors: number;
    lastAt: string;
  }>;
  official: {
    gemini: AiOfficialGeminiQuota;
    openrouter: AiOfficialOpenRouterQuota;
    cloudflare: AiOfficialCloudflareQuota;
  };
  resetInfo: {
    cloudflare: {
      resetUtcIso: string;
      resetBaghdadLabel: string;
      resetCountdownLabel: string;
      minutesUntilReset: number;
    };
  };
  alertsConfig: AiUsageAlertConfig;
  activeAlerts: AiActiveAlert[];
  logs: AiOperationLogEntry[];
  optimizationNotes: string[];
}

/* ============================================================================
 * IN-MEMORY STATE (fast fallback & brief official API cache)
 * ============================================================================ */
let memoryLedger: AiUsageLedgerState | null = null;
let memoryAlertsConfig: AiUsageAlertConfig | null = null;
let officialCache: {
  at: number;
  openrouter?: AiOfficialOpenRouterQuota;
  cloudflare?: AiOfficialCloudflareQuota;
  gemini?: AiOfficialGeminiQuota;
} | null = null;

function emptyBucket(): AiProviderCounterBucket {
  return {
    requests: 0,
    successCount: 0,
    errorCount: 0,
    fallbackCount: 0,
    reportedInputTokens: 0,
    reportedOutputTokens: 0,
    reportedTotalTokens: 0,
    reportedNeurons: 0,
    reportedCostUsd: 0,
    tokensReportedRequests: 0,
    neuronsReportedRequests: 0,
    costReportedRequests: 0,
    lastAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorSummary: null,
  };
}

export function createEmptyUsageLedger(): AiUsageLedgerState {
  return {
    version: 1,
    providers: {
      gemini: emptyBucket(),
      openrouter: emptyBucket(),
      cloudflare: emptyBucket(),
    },
    daily: {},
    byModel: {},
    byTask: {},
    logs: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultAlertConfig(): AiUsageAlertConfig {
  return {
    enabled: true,
    thresholds: [50, 70, 85, 95, 100],
    providers: {
      gemini: true,
      openrouter: true,
      cloudflare: true,
    },
    updatedAt: new Date().toISOString(),
  };
}

/* ============================================================================
 * IRAQ TIMEZONE (Asia/Baghdad = UTC+3 year-round, no DST)
 * ============================================================================ */
export function getBaghdadDateKey(nowMs = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function formatBaghdadDateTime(isoOrMs: string | number): string {
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return String(isoOrMs);
  return new Intl.DateTimeFormat('ar-IQ', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/**
 * Cloudflare Workers AI free allocation (10,000 Neurons/day) resets daily at 00:00 UTC,
 * which equals 03:00 AM Iraq time (Asia/Baghdad, UTC+3 year-round).
 */
export function getNextCloudflareResetBaghdad(nowMs = Date.now()): {
  resetUtcIso: string;
  resetBaghdadLabel: string;
  resetCountdownLabel: string;
  minutesUntilReset: number;
} {
  const now = new Date(nowMs);
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  const diffMs = Math.max(0, nextUtcMidnight - nowMs);
  const minutesUntilReset = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(minutesUntilReset / 60);
  const mins = minutesUntilReset % 60;
  const resetUtcIso = new Date(nextUtcMidnight).toISOString();
  const resetBaghdadLabel = `${formatBaghdadDateTime(nextUtcMidnight)} (بتوقيت بغداد — 00:00 UTC)`;
  const resetCountdownLabel =
    hours > 0
      ? `بعد ${hours} ساعة و${mins} دقيقة`
      : `بعد ${mins} دقيقة`;

  return {
    resetUtcIso,
    resetBaghdadLabel,
    resetCountdownLabel,
    minutesUntilReset,
  };
}

/* ============================================================================
 * SANITIZATION (zero API keys, tokens, account IDs, or private prompts)
 * ============================================================================ */
function sanitizeSummary(raw: unknown, env?: AiRuntimeEnv): string | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  let clean = sanitizeCloudflareError(str, env);
  clean = clean
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/sk-[A-Za-z0-9._-]{14,}/g, '[REDACTED_KEY]')
    .replace(/sk-or-[A-Za-z0-9._-]{14,}/g, '[REDACTED_KEY]');
  return clean.slice(0, 160) || null;
}

function finiteOrNull(val: unknown): number | null {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/* ============================================================================
 * SUPABASE SITE_SETTINGS + KV STORAGE HELPERS (ZERO SCHEMA CHANGES)
 * ============================================================================ */
function getSbCfg(env: AiRuntimeEnv): { url: string; anonKey: string; serviceRoleKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || (!anonKey && !serviceRoleKey)) return null;
  if (url.includes('YOUR_PROJECT_ID') || anonKey.includes('YOUR_SUPABASE_ANON_KEY')) return null;
  return { url, anonKey, serviceRoleKey };
}

function resolveMonitorStorageBackend(env: AiRuntimeEnv): 'site_settings' | 'cloudflare_kv' | 'server_memory' {
  if (getSbCfg(env)) return 'site_settings';
  if (env.AI_CONFIG_KV) return 'cloudflare_kv';
  return 'server_memory';
}

async function readSiteSettingJson<T>(
  env: AiRuntimeEnv,
  siteKey: string,
  kvKey: string
): Promise<T | null> {
  const sb = getSbCfg(env);
  if (sb) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), DB_TIMEOUT_MS);
      try {
        const res = await fetch(
          `${sb.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(siteKey)}&select=value&limit=1`,
          {
            method: 'GET',
            headers: {
              apikey: sb.serviceRoleKey || sb.anonKey,
              Authorization: `Bearer ${sb.serviceRoleKey || sb.anonKey}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          }
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<{ value?: T }>;
          if (Array.isArray(rows) && rows[0]?.value) return rows[0].value;
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // fall through
    }
  }
  if (env.AI_CONFIG_KV) {
    try {
      const raw = await env.AI_CONFIG_KV.get(kvKey);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      // fall through
    }
  }
  return null;
}

async function writeSiteSettingJson<T>(
  env: AiRuntimeEnv,
  siteKey: string,
  kvKey: string,
  value: T,
  authCtx?: { accessToken: string; userId: string }
): Promise<void> {
  const sb = getSbCfg(env);
  if (sb) {
    const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
    if (bearer) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), DB_TIMEOUT_MS);
        try {
          await fetch(`${sb.url}/rest/v1/site_settings?on_conflict=key`, {
            method: 'POST',
            headers: {
              apikey: sb.serviceRoleKey || sb.anonKey,
              Authorization: `Bearer ${bearer}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify({
              key: siteKey,
              value,
              ...(authCtx?.userId ? { updated_by: authCtx.userId } : {}),
            }),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // non-fatal
      }
    }
  }
  if (env.AI_CONFIG_KV) {
    try {
      await env.AI_CONFIG_KV.put(kvKey, JSON.stringify(value));
    } catch {
      // non-fatal
    }
  }
}

function normalizeLedger(raw: unknown): AiUsageLedgerState {
  const empty = createEmptyUsageLedger();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
  const obj = raw as Partial<AiUsageLedgerState>;
  const providers: Record<AiProviderId, AiProviderCounterBucket> = {
    gemini: { ...emptyBucket(), ...(obj.providers?.gemini || {}) },
    openrouter: { ...emptyBucket(), ...(obj.providers?.openrouter || {}) },
    cloudflare: { ...emptyBucket(), ...(obj.providers?.cloudflare || {}) },
  };
  return {
    version: 1,
    providers,
    daily: obj.daily && typeof obj.daily === 'object' ? obj.daily : {},
    byModel: obj.byModel && typeof obj.byModel === 'object' ? obj.byModel : {},
    byTask: obj.byTask && typeof obj.byTask === 'object' ? obj.byTask : {},
    logs: Array.isArray(obj.logs) ? obj.logs.slice(0, MAX_OPERATION_LOGS) : [],
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : empty.updatedAt,
  };
}

function normalizeAlertConfig(raw: unknown): AiUsageAlertConfig {
  const def = createDefaultAlertConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const obj = raw as Partial<AiUsageAlertConfig>;
  const allowed = new Set<AiQuotaThreshold>(AI_QUOTA_THRESHOLDS);
  const thresholds = Array.isArray(obj.thresholds)
    ? Array.from(new Set(obj.thresholds.map(Number).filter((n): n is AiQuotaThreshold => allowed.has(n as AiQuotaThreshold)))).sort((a, b) => a - b)
    : def.thresholds;
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : def.enabled,
    thresholds: thresholds.length > 0 ? thresholds : def.thresholds,
    providers: {
      gemini: typeof obj.providers?.gemini === 'boolean' ? obj.providers.gemini : true,
      openrouter: typeof obj.providers?.openrouter === 'boolean' ? obj.providers.openrouter : true,
      cloudflare: typeof obj.providers?.cloudflare === 'boolean' ? obj.providers.cloudflare : true,
    },
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : def.updatedAt,
  };
}

export async function readAiUsageLedger(env: AiRuntimeEnv): Promise<AiUsageLedgerState> {
  const stored = await readSiteSettingJson<AiUsageLedgerState>(
    env,
    SITE_SETTINGS_USAGE_LEDGER_KEY,
    KV_USAGE_LEDGER_KEY
  );
  if (stored) {
    const normalized = normalizeLedger(stored);
    memoryLedger = normalized;
    return normalized;
  }
  return memoryLedger ? normalizeLedger(memoryLedger) : createEmptyUsageLedger();
}

export async function clearAiOperationLogs(
  env: AiRuntimeEnv,
  authCtx?: { accessToken: string; userId: string }
): Promise<AiUsageLedgerState> {
  const current = await readAiUsageLedger(env);
  const next: AiUsageLedgerState = {
    ...current,
    logs: [],
    updatedAt: new Date().toISOString(),
  };
  memoryLedger = next;
  await writeSiteSettingJson(
    env,
    SITE_SETTINGS_USAGE_LEDGER_KEY,
    KV_USAGE_LEDGER_KEY,
    next,
    authCtx
  );
  return next;
}

export async function readAiAlertConfig(env: AiRuntimeEnv): Promise<AiUsageAlertConfig> {
  const stored = await readSiteSettingJson<AiUsageAlertConfig>(
    env,
    SITE_SETTINGS_USAGE_ALERTS_KEY,
    KV_USAGE_ALERTS_KEY
  );
  if (stored) {
    const normalized = normalizeAlertConfig(stored);
    memoryAlertsConfig = normalized;
    return normalized;
  }
  return memoryAlertsConfig ? normalizeAlertConfig(memoryAlertsConfig) : createDefaultAlertConfig();
}

export async function writeAiAlertConfig(
  env: AiRuntimeEnv,
  patch: Omit<Partial<AiUsageAlertConfig>, 'providers'> & {
    providers?: Partial<AiUsageAlertConfig['providers']>;
  },
  authCtx?: { accessToken: string; userId: string }
): Promise<AiUsageAlertConfig> {
  const current = await readAiAlertConfig(env);
  const next = normalizeAlertConfig({
    ...current,
    ...patch,
    providers: {
      ...current.providers,
      ...(patch.providers || {}),
    },
    updatedAt: new Date().toISOString(),
  });
  memoryAlertsConfig = next;
  await writeSiteSettingJson(
    env,
    SITE_SETTINGS_USAGE_ALERTS_KEY,
    KV_USAGE_ALERTS_KEY,
    next,
    authCtx
  );
  return next;
}

/* ============================================================================
 * INTERNAL OPERATION RECORDER (safe, non-blocking, zero secrets/prompts)
 * ============================================================================ */
export function mapContentTaskToOperationKind(task?: string): AiOperationTaskKind {
  switch (task) {
    case 'article':
    case 'study':
    case 'investigation':
    case 'biography':
    case 'dossier':
    case 'dialogue':
      return 'article';
    case 'poem':
      return 'poem';
    case 'proofread':
      return 'proofread';
    case 'edit_text':
    case 'revision':
      return 'edit_text';
    case 'critique':
      return 'summarize';
    case 'news':
      return 'news';
    case 'ask':
      return 'ask';
    case 'image_generate':
      return 'image_generate';
    case 'cover_generate':
      return 'cover_generate';
    case 'media_query':
      return 'media_query';
    case 'test':
      return 'test';
    default:
      return 'other';
  }
}

export async function recordAiOperation(
  env: AiRuntimeEnv,
  input: {
    provider: AiProviderId;
    model: string;
    taskType: AiOperationTaskKind;
    surface: string;
    ok: boolean;
    latencyMs?: number | null;
    requestCount?: number;
    usage?: AiReturnedUsage | null;
    fallbackUsed?: boolean;
    httpStatus?: number | null;
    errorCode?: AiErrorCode | null;
    error?: string | null;
    at?: string;
  },
  authCtx?: { accessToken: string; userId: string }
): Promise<void> {
  try {
    const ledger = await readAiUsageLedger(env);
    const nowIso = input.at || new Date().toISOString();
    const nowMs = Date.parse(nowIso) || Date.now();
    const dateKey = getBaghdadDateKey(nowMs);
    const requestCount = Math.max(1, Math.round(Number(input.requestCount) || 1));

    const inputTokens = finiteOrNull(input.usage?.inputTokens);
    const outputTokens = finiteOrNull(input.usage?.outputTokens);
    const totalTokens =
      finiteOrNull(input.usage?.totalTokens) ??
      (inputTokens !== null || outputTokens !== null ? (inputTokens ?? 0) + (outputTokens ?? 0) : null);
    const neurons = finiteOrNull(input.usage?.neurons);
    const costUsd = finiteOrNull(input.usage?.costUsd);
    const errorSummary = input.ok ? null : sanitizeSummary(input.error, env);
    const cleanModel = sanitizeSummary(input.model, env)?.slice(0, 110) || input.provider;

    // 1. Provider aggregate bucket
    const bucket = ledger.providers[input.provider] || emptyBucket();
    bucket.requests += requestCount;
    if (input.ok) {
      bucket.successCount += 1;
      bucket.lastSuccessAt = nowIso;
    } else {
      bucket.errorCount += 1;
      bucket.lastErrorAt = nowIso;
      bucket.lastErrorSummary = errorSummary;
    }
    if (input.fallbackUsed) bucket.fallbackCount += 1;
    if (inputTokens !== null) bucket.reportedInputTokens += inputTokens;
    if (outputTokens !== null) bucket.reportedOutputTokens += outputTokens;
    if (totalTokens !== null) {
      bucket.reportedTotalTokens += totalTokens;
      bucket.tokensReportedRequests += 1;
    }
    if (neurons !== null) {
      bucket.reportedNeurons += neurons;
      bucket.neuronsReportedRequests += 1;
    }
    if (costUsd !== null) {
      bucket.reportedCostUsd = Number((bucket.reportedCostUsd + costUsd).toFixed(8));
      bucket.costReportedRequests += 1;
    }
    bucket.lastAt = nowIso;
    ledger.providers[input.provider] = bucket;

    // 2. Daily Iraq bucket
    const dayEntry = ledger.daily[dateKey] || {};
    const dp = dayEntry[input.provider] || { requests: 0, errors: 0, tokens: 0, neurons: 0, costUsd: 0 };
    dp.requests += requestCount;
    if (!input.ok) dp.errors += 1;
    if (totalTokens !== null) dp.tokens += totalTokens;
    if (neurons !== null) dp.neurons += neurons;
    if (costUsd !== null) dp.costUsd = Number((dp.costUsd + costUsd).toFixed(8));
    dayEntry[input.provider] = dp;
    ledger.daily[dateKey] = dayEntry;

    // Keep only latest MAX_DAILY_BUCKETS days
    const sortedDays = Object.keys(ledger.daily).sort().reverse();
    if (sortedDays.length > MAX_DAILY_BUCKETS) {
      for (const oldKey of sortedDays.slice(MAX_DAILY_BUCKETS)) {
        delete ledger.daily[oldKey];
      }
    }

    // 3. Per-model bucket
    const modelKey = `${input.provider}:${cleanModel}`;
    const existingModel = ledger.byModel[modelKey] || {
      provider: input.provider,
      model: cleanModel,
      requests: 0,
      errors: 0,
      reportedTokens: 0,
      reportedNeurons: 0,
      reportedCostUsd: 0,
      lastAt: nowIso,
    };
    existingModel.requests += requestCount;
    if (!input.ok) existingModel.errors += 1;
    if (totalTokens !== null) existingModel.reportedTokens += totalTokens;
    if (neurons !== null) existingModel.reportedNeurons += neurons;
    if (costUsd !== null) existingModel.reportedCostUsd = Number((existingModel.reportedCostUsd + costUsd).toFixed(8));
    existingModel.lastAt = nowIso;
    ledger.byModel[modelKey] = existingModel;

    // Keep model map bounded
    const modelKeys = Object.keys(ledger.byModel);
    if (modelKeys.length > 60) {
      modelKeys
        .sort((a, b) => ledger.byModel[b].lastAt.localeCompare(ledger.byModel[a].lastAt))
        .slice(60)
        .forEach((k) => delete ledger.byModel[k]);
    }

    // 4. Per-task bucket
    const existingTask = ledger.byTask[input.taskType] || {
      taskType: input.taskType,
      requests: 0,
      errors: 0,
      lastAt: nowIso,
    };
    existingTask.requests += requestCount;
    if (!input.ok) existingTask.errors += 1;
    existingTask.lastAt = nowIso;
    ledger.byTask[input.taskType] = existingTask;

    // 5. Sanitized operation log entry (NO keys, NO prompts, NO user content)
    const entry: AiOperationLogEntry = {
      id: `op_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      at: nowIso,
      dateKeyBaghdad: dateKey,
      provider: input.provider,
      model: cleanModel,
      taskType: input.taskType,
      surface: sanitizeSummary(input.surface, env)?.slice(0, 48) || 'system',
      ok: input.ok,
      latencyMs: finiteOrNull(input.latencyMs),
      requestCount,
      inputTokens,
      outputTokens,
      totalTokens,
      neurons,
      costUsd,
      fallbackUsed: Boolean(input.fallbackUsed),
      httpStatus: typeof input.httpStatus === 'number' ? input.httpStatus : null,
      errorCode: input.errorCode ?? null,
      errorSummary,
    };
    ledger.logs = [entry, ...ledger.logs].slice(0, MAX_OPERATION_LOGS);
    ledger.updatedAt = nowIso;

    memoryLedger = ledger;
    await writeSiteSettingJson(
      env,
      SITE_SETTINGS_USAGE_LEDGER_KEY,
      KV_USAGE_LEDGER_KEY,
      ledger,
      authCtx
    );
  } catch {
    // Non-blocking telemetry
  }
}

/* ============================================================================
 * OFFICIAL PROVIDER USAGE FETCHERS (strictly server-side, honest fallbacks)
 * ============================================================================ */
export async function fetchOfficialOpenRouterUsage(
  apiKey: string | null | undefined,
  env?: AiRuntimeEnv
): Promise<AiOfficialOpenRouterQuota> {
  const checkedAt = new Date().toISOString();
  const billingWarningAr =
    'تنبيه مهم: ليست كل نماذج OpenRouter مجانية. النماذج المجانية تنتهي عادةً بـ (:free) أو openrouter/free وتخضع لحدود استخدام مؤقتة؛ أما بقية النماذج فتُخصم مباشرة من رصيد الحساب بالدولار.';

  const key = String(apiKey ?? '').trim();
  if (!key) {
    return {
      available: false,
      source: 'official',
      checkedAt,
      reasonAr: 'البيانات غير متاحة من المزود حالياً — لا يوجد مفتاح OpenRouter مفعّل أو مضبوط على الخادم.',
      billingWarningAr,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch('https://openrouter.ai/api/v1/key', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        available: false,
        source: 'official',
        checkedAt,
        reasonAr:
          res.status === 401 || res.status === 403
            ? `تعذّر جلب بيانات OpenRouter الرسمية (HTTP ${res.status}): تحقق من صلاحية المفتاح.`
            : `البيانات غير متاحة من المزود حالياً (HTTP ${res.status}).`,
        billingWarningAr,
      };
    }

    const parsed = (await res.json()) as {
      data?: {
        label?: string | null;
        usage?: number | null;
        usage_daily?: number | null;
        usage_weekly?: number | null;
        usage_monthly?: number | null;
        limit?: number | null;
        limit_remaining?: number | null;
        limit_reset?: string | null;
        disabled?: boolean | null;
        expires_at?: string | null;
      };
    };
    const d = parsed?.data;
    if (!d || typeof d !== 'object') {
      return {
        available: false,
        source: 'official',
        checkedAt,
        reasonAr: 'البيانات غير متاحة من المزود حالياً (استجابة غير مكتملة من OpenRouter).',
        billingWarningAr,
      };
    }

    const usageUsd = finiteOrNull(d.usage);
    const limitUsd = finiteOrNull(d.limit);
    const limitRemainingUsd = finiteOrNull(d.limit_remaining);
    const percentUsed =
      limitUsd !== null && limitUsd > 0 && usageUsd !== null
        ? Math.min(100, Number(((usageUsd / limitUsd) * 100).toFixed(2)))
        : null;

    // Best-effort global account credits endpoint (never fails the /key result)
    let accountTotalCreditsUsd: number | null = null;
    let accountTotalUsageUsd: number | null = null;
    let accountRemainingUsd: number | null = null;
    try {
      const credController = new AbortController();
      const credTimer = setTimeout(() => credController.abort(), 5_000);
      try {
        const credRes = await fetch('https://openrouter.ai/api/v1/credits', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${key}`,
            Accept: 'application/json',
          },
          signal: credController.signal,
        });
        if (credRes.ok) {
          const credJson = (await credRes.json()) as {
            data?: { total_credits?: number; total_usage?: number };
          };
          accountTotalCreditsUsd = finiteOrNull(credJson?.data?.total_credits);
          accountTotalUsageUsd = finiteOrNull(credJson?.data?.total_usage);
          if (accountTotalCreditsUsd !== null && accountTotalUsageUsd !== null) {
            accountRemainingUsd = Math.max(0, Number((accountTotalCreditsUsd - accountTotalUsageUsd).toFixed(6)));
          }
        }
      } finally {
        clearTimeout(credTimer);
      }
    } catch {
      // Optional enrichment only
    }

    return {
      available: true,
      source: 'official',
      checkedAt,
      reasonAr: null,
      keyLabel: d.label ? sanitizeSummary(d.label, env)?.slice(0, 60) : null,
      usageUsd,
      usageDailyUsd: finiteOrNull(d.usage_daily),
      usageWeeklyUsd: finiteOrNull(d.usage_weekly),
      usageMonthlyUsd: finiteOrNull(d.usage_monthly),
      limitUsd,
      limitRemainingUsd,
      limitReset: typeof d.limit_reset === 'string' ? d.limit_reset : null,
      percentUsed,
      disabled: typeof d.disabled === 'boolean' ? d.disabled : null,
      expiresAt: typeof d.expires_at === 'string' ? d.expires_at : null,
      accountTotalCreditsUsd,
      accountTotalUsageUsd,
      accountRemainingUsd,
      billingWarningAr,
    };
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    return {
      available: false,
      source: 'official',
      checkedAt,
      reasonAr: isTimeout
        ? 'انتهت مهلة قراءة بيانات OpenRouter الرسمية.'
        : 'البيانات غير متاحة من المزود حالياً بسبب تعذّر الاتصال بـ OpenRouter.',
      billingWarningAr,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOfficialCloudflareUsage(
  env: AiRuntimeEnv,
  nowMs = Date.now()
): Promise<AiOfficialCloudflareQuota> {
  const checkedAt = new Date(nowMs).toISOString();
  const reset = getNextCloudflareResetBaghdad(nowMs);
  const propagationNoteAr =
    'تُصفَّر الحصة اليومية المجانية (10,000 Neurons) يومياً عند الساعة 00:00 UTC (03:00 فجراً بتوقيت بغداد). قد يظهر تأخر محدود لدى Cloudflare بعد التصفير قبل استقرار العداد الرسمي.';

  const cfg = getCloudflareAiConfig(env);
  if (!cfg.configured) {
    return {
      available: false,
      source: 'official',
      checkedAt,
      reasonAr: 'البيانات غير متاحة من المزود حالياً — متغيرات CLOUDFLARE_ACCOUNT_ID و CLOUDFLARE_API_TOKEN غير مضبوطة على الخادم.',
      neuronsLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
      ...reset,
      propagationNoteAr,
    };
  }

  const now = new Date(nowMs);
  const utcDayStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  ).toISOString();

  const query = `
    query AlmasahaWorkersAiUsage($accountTag: string!, $startIso: Time!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          aiInferenceAdaptiveGroups(
            limit: 50
            filter: { datetime_geq: $startIso }
          ) {
            sum {
              totalInputTokens
              totalOutputTokens
              totalNeurons
              requests
            }
            dimensions {
              modelId
            }
          }
        }
      }
    }
  `;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: {
          accountTag: cfg.accountId,
          startIso: utcDayStartIso,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        available: false,
        source: 'official',
        checkedAt,
        reasonAr:
          res.status === 401 || res.status === 403
            ? 'البيانات غير متاحة من المزود حالياً — يتطلب رمز Cloudflare صلاحية قراءة التحليلات (Account Analytics: Read).'
            : `البيانات غير متاحة من المزود حالياً (HTTP ${res.status}).`,
        neuronsLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
        ...reset,
        propagationNoteAr,
      };
    }

    const parsed = (await res.json()) as {
      errors?: Array<{ message?: string }>;
      data?: {
        viewer?: {
          accounts?: Array<{
            aiInferenceAdaptiveGroups?: Array<{
              sum?: {
                totalInputTokens?: number;
                totalOutputTokens?: number;
                totalNeurons?: number;
                requests?: number;
              };
              dimensions?: { modelId?: string };
            }>;
          }>;
        };
      };
    };

    if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
      return {
        available: false,
        source: 'official',
        checkedAt,
        reasonAr:
          'البيانات غير متاحة من المزود حالياً (قد يتطلب رمز Cloudflare صلاحية Account Analytics: Read للاستعلام الرسمي).',
        neuronsLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
        ...reset,
        propagationNoteAr,
      };
    }

    const groups = parsed?.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups;
    if (!Array.isArray(groups)) {
      return {
        available: false,
        source: 'official',
        checkedAt,
        reasonAr: 'البيانات غير متاحة من المزود حالياً (لم يُرجع Cloudflare بيانات تحليلية للحساب).',
        neuronsLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
        ...reset,
        propagationNoteAr,
      };
    }

    let neuronsUsed = 0;
    let requests = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    const byModel: NonNullable<AiOfficialCloudflareQuota['byModel']> = [];

    for (const g of groups) {
      const mNeurons = finiteOrNull(g.sum?.totalNeurons) ?? 0;
      const mReq = finiteOrNull(g.sum?.requests) ?? 0;
      const mIn = finiteOrNull(g.sum?.totalInputTokens) ?? 0;
      const mOut = finiteOrNull(g.sum?.totalOutputTokens) ?? 0;
      neuronsUsed += mNeurons;
      requests += mReq;
      inputTokens += mIn;
      outputTokens += mOut;
      if (g.dimensions?.modelId) {
        byModel.push({
          modelId: g.dimensions.modelId,
          requests: mReq,
          neurons: Number(mNeurons.toFixed(2)),
          inputTokens: mIn,
          outputTokens: mOut,
        });
      }
    }

    const roundedNeurons = Number(neuronsUsed.toFixed(2));
    const remaining = Math.max(0, Number((CLOUDFLARE_DAILY_FREE_NEURONS - roundedNeurons).toFixed(2)));
    const percentUsed = Math.min(100, Number(((roundedNeurons / CLOUDFLARE_DAILY_FREE_NEURONS) * 100).toFixed(2)));

    return {
      available: true,
      source: 'official',
      checkedAt,
      reasonAr: null,
      neuronsUsed: roundedNeurons,
      neuronsLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
      neuronsRemaining: remaining,
      percentUsed,
      requests,
      inputTokens,
      outputTokens,
      byModel: byModel.sort((a, b) => b.neurons - a.neurons),
      ...reset,
      propagationNoteAr,
    };
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    return {
      available: false,
      source: 'official',
      checkedAt,
      reasonAr: isTimeout
        ? 'انتهت مهلة استعلام التحليلات الرسمية من Cloudflare.'
        : 'البيانات غير متاحة من المزود حالياً بسبب تعذّر الاتصال بواجهة Cloudflare GraphQL.',
      neuronsLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
      ...reset,
      propagationNoteAr,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function buildHonestGeminiOfficialStatus(
  ledger: AiUsageLedgerState,
  opts?: { modelsReachable?: boolean | null; availableModelsCount?: number | null }
): AiOfficialGeminiQuota {
  const checkedAt = new Date().toISOString();
  const lastRateLimitLog = ledger.logs.find(
    (l) => l.provider === 'gemini' && (l.errorCode === 'quota_exceeded' || l.errorCode === 'rate_limited' || l.httpStatus === 429)
  );
  return {
    available: false,
    source: 'official',
    checkedAt,
    reasonAr:
      'البيانات غير متاحة من المزود حالياً — لا توفر Google واجهة REST رسمية لاستعلام الرصيد أو الحصة المتبقية عبر مفتاح API وحده. يُعرض أدناه عداد العمليات الداخلي للمجلة وتنبيهات حدود الاستخدام (HTTP 429) الرسمية عند حدوثها.',
    modelsReachable: opts?.modelsReachable ?? null,
    availableModelsCount: opts?.availableModelsCount ?? null,
    lastRateLimitAt: lastRateLimitLog?.at ?? null,
  };
}

/* ============================================================================
 * FOUNDER ALERT EVALUATION (strictly on OFFICIAL quota percentages ONLY!)
 * ============================================================================ */
const PROVIDER_LABELS: Record<AiProviderId, string> = {
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
  cloudflare: 'Cloudflare Workers AI',
};

export function evaluateQuotaAlerts(
  official: AiMonitorSnapshot['official'],
  alertsConfig: AiUsageAlertConfig
): AiActiveAlert[] {
  if (!alertsConfig.enabled) return [];
  const sortedThresholds = [...alertsConfig.thresholds].sort((a, b) => b - a);
  const alerts: AiActiveAlert[] = [];

  const checkProvider = (
    provider: AiProviderId,
    percentUsed: number | null | undefined,
    checkedAt: string,
    detailAr: string
  ) => {
    if (!alertsConfig.providers[provider]) return;
    if (typeof percentUsed !== 'number' || !Number.isFinite(percentUsed)) return;
    const hit = sortedThresholds.find((t) => percentUsed >= t);
    if (!hit) return;
    const severity: AiActiveAlert['severity'] =
      hit >= 95 ? 'critical' : hit >= 70 ? 'warning' : 'info';
    alerts.push({
      id: `alert_${provider}_${hit}`,
      provider,
      providerLabel: PROVIDER_LABELS[provider],
      threshold: hit,
      percentUsed: Number(percentUsed.toFixed(1)),
      severity,
      source: 'official',
      messageAr: `وصل استهلاك ${PROVIDER_LABELS[provider]} الرسمي إلى ${percentUsed.toFixed(1)}% (تجاوز حد التنبيه ${hit}%). ${detailAr}`,
      checkedAt,
    });
  };

  if (official.cloudflare.available) {
    checkProvider(
      'cloudflare',
      official.cloudflare.percentUsed,
      official.cloudflare.checkedAt,
      `المستخدم ${official.cloudflare.neuronsUsed ?? 0} من ${official.cloudflare.neuronsLimit} Neurons اليوم. التصفير ${official.cloudflare.resetCountdownLabel}.`
    );
  }
  if (official.openrouter.available) {
    checkProvider(
      'openrouter',
      official.openrouter.percentUsed,
      official.openrouter.checkedAt,
      `الاستهلاك الرسمي للمفتاح $${(official.openrouter.usageUsd ?? 0).toFixed(4)} من حد $${(official.openrouter.limitUsd ?? 0).toFixed(2)}.`
    );
  }
  // Gemini never triggers fake percentage alerts because Google doesn't expose a REST quota percentage endpoint.

  return alerts;
}

/* ============================================================================
 * FULL SNAPSHOT BUILDER
 * ============================================================================ */
export async function buildAiMonitorSnapshot(
  env: AiRuntimeEnv,
  opts?: {
    openRouterApiKey?: string | null;
    refreshOfficial?: boolean;
    nowMs?: number;
  }
): Promise<AiMonitorSnapshot> {
  const nowMs = opts?.nowMs ?? Date.now();
  const baghdadTodayKey = getBaghdadDateKey(nowMs);
  const baghdadNowLabel = formatBaghdadDateTime(nowMs);
  const [ledger, alertsConfig] = await Promise.all([
    readAiUsageLedger(env),
    readAiAlertConfig(env),
  ]);

  const useCache =
    !opts?.refreshOfficial &&
    officialCache &&
    nowMs - officialCache.at < OFFICIAL_CACHE_TTL_MS;

  let openrouterOfficial: AiOfficialOpenRouterQuota;
  let cloudflareOfficial: AiOfficialCloudflareQuota;
  let geminiOfficial: AiOfficialGeminiQuota;

  if (useCache && officialCache?.openrouter && officialCache?.cloudflare && officialCache?.gemini) {
    openrouterOfficial = officialCache.openrouter;
    cloudflareOfficial = officialCache.cloudflare;
    geminiOfficial = officialCache.gemini;
  } else {
    [openrouterOfficial, cloudflareOfficial] = await Promise.all([
      fetchOfficialOpenRouterUsage(opts?.openRouterApiKey ?? env.OPENROUTER_API_KEY ?? null, env),
      fetchOfficialCloudflareUsage(env, nowMs),
    ]);
    geminiOfficial = buildHonestGeminiOfficialStatus(ledger);
    officialCache = {
      at: nowMs,
      openrouter: openrouterOfficial,
      cloudflare: cloudflareOfficial,
      gemini: geminiOfficial,
    };
  }

  const todayEntry = ledger.daily[baghdadTodayKey] || {};
  const todayByProvider: AiMonitorSnapshot['todayByProvider'] = {
    gemini: todayEntry.gemini || { requests: 0, errors: 0, tokens: 0, neurons: 0, costUsd: 0 },
    openrouter: todayEntry.openrouter || { requests: 0, errors: 0, tokens: 0, neurons: 0, costUsd: 0 },
    cloudflare: todayEntry.cloudflare || { requests: 0, errors: 0, tokens: 0, neurons: 0, costUsd: 0 },
  };

  const pIds: AiProviderId[] = ['gemini', 'openrouter', 'cloudflare'];
  const internalTotals: AiMonitorSnapshot['internalTotals'] = {
    allRequests: pIds.reduce((s, p) => s + (ledger.providers[p]?.requests || 0), 0),
    todayRequests: pIds.reduce((s, p) => s + (todayByProvider[p]?.requests || 0), 0),
    successCount: pIds.reduce((s, p) => s + (ledger.providers[p]?.successCount || 0), 0),
    errorCount: pIds.reduce((s, p) => s + (ledger.providers[p]?.errorCount || 0), 0),
    fallbackCount: pIds.reduce((s, p) => s + (ledger.providers[p]?.fallbackCount || 0), 0),
    reportedCostUsd: Number(pIds.reduce((s, p) => s + (ledger.providers[p]?.reportedCostUsd || 0), 0).toFixed(8)),
    costReportedRequests: pIds.reduce((s, p) => s + (ledger.providers[p]?.costReportedRequests || 0), 0),
    reportedNeurons: Number(pIds.reduce((s, p) => s + (ledger.providers[p]?.reportedNeurons || 0), 0).toFixed(2)),
    neuronsReportedRequests: pIds.reduce((s, p) => s + (ledger.providers[p]?.neuronsReportedRequests || 0), 0),
    reportedTokens: pIds.reduce((s, p) => s + (ledger.providers[p]?.reportedTotalTokens || 0), 0),
    tokensReportedRequests: pIds.reduce((s, p) => s + (ledger.providers[p]?.tokensReportedRequests || 0), 0),
  };

  // Last 14 Iraq days sorted oldest -> newest
  const dailyHistory: AiMonitorSnapshot['dailyHistory'] = [];
  for (let i = 13; i >= 0; i--) {
    const dayMs = nowMs - i * 86_400_000;
    const key = getBaghdadDateKey(dayMs);
    const d = ledger.daily[key] || {};
    const g = d.gemini?.requests || 0;
    const o = d.openrouter?.requests || 0;
    const c = d.cloudflare?.requests || 0;
    const errs = (d.gemini?.errors || 0) + (d.openrouter?.errors || 0) + (d.cloudflare?.errors || 0);
    dailyHistory.push({ dateKey: key, gemini: g, openrouter: o, cloudflare: c, total: g + o + c, errors: errs });
  }

  const byModel = Object.values(ledger.byModel).sort((a, b) => b.requests - a.requests).slice(0, 30);
  const byTask = Object.values(ledger.byTask).sort((a, b) => b.requests - a.requests);
  const official = {
    gemini: geminiOfficial,
    openrouter: openrouterOfficial,
    cloudflare: cloudflareOfficial,
  };
  const activeAlerts = evaluateQuotaAlerts(official, alertsConfig);
  const storageBackend = resolveMonitorStorageBackend(env);

  const optimizationNotes: string[] = [
    'تم تفعيل منع التكرار للمقالات والأخبار لمنع إعادة التوليد غير الضرورية واستنزاف الحصة.',
    'يُحترم الفصل الصارم بين مهام النصوص ومهام الصور (لا يُوجَّه توليد الصور إلى نماذج النصوص مطلقاً).',
    'توجيه المهام القصيرة (التدقيق/الاختبار/الاستعلامات) إلى النماذج السريعة والاقتصادية يقلّل استهلاك الوحدات.',
    'تُخفَّض مهلة واستدعاءات التحقق الرسمي (Cache 60 ثانية) لتجنب إرهاق واجهات المزودين.',
  ];

  return {
    generatedAt: new Date(nowMs).toISOString(),
    baghdadTodayKey,
    baghdadNowLabel,
    storageBackend,
    persistent: storageBackend !== 'server_memory',
    internalTotals,
    internalByProvider: ledger.providers,
    todayByProvider,
    dailyHistory,
    byModel,
    byTask,
    official,
    resetInfo: {
      cloudflare: getNextCloudflareResetBaghdad(nowMs),
    },
    alertsConfig,
    activeAlerts,
    logs: ledger.logs.slice(0, MAX_OPERATION_LOGS),
    optimizationNotes,
  };
}

export function resetAiMonitorMemoryForTests(): void {
  memoryLedger = null;
  memoryAlertsConfig = null;
  officialCache = null;
}
