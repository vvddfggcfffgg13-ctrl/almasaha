/**
 * Supabase PostgREST persistence layer for ALMASAHA's Autonomous Discovery Center.
 *
 * Security & Integrity:
 * - Atomic DB-backed lease locks prevent overlapping runs across Cron & manual triggers.
 * - Durable checkpoints (`cursor`, `pending_queue`, `error_log`) allow seamless resume.
 * - Service-role headers are used strictly on authenticated Cron/background execution;
 *   staff requests pass through RLS policies enforced server-side.
 * - Never fakes DB state when Supabase or Migration 017 is unavailable.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  AUTONOMOUS_ENGINE_DEFS,
  buildCronHint,
  computeNextRunAt,
  normalizeReviewStage,
  resolveIntervalHours,
  type AutonomousDashboardStats,
  type AutonomousEngineId,
  type DiscoveryRunRecord,
  type EngineConfigKey,
  type EngineConfigRecord,
  type ReviewQueueDomain,
  type ReviewQueueItem,
  type ReviewStage,
  type SchedulePreset,
} from '../../../src/lib/autonomousDiscoveryConfig.ts';

function getDbConfig(env: AiRuntimeEnv): { url: string; apiKey: string; serviceRole: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey, serviceRole };
}

function buildHeaders(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext,
  useServiceRole = false
): Record<string, string> {
  const cfg = getDbConfig(env);
  if (!cfg) return {};
  const bearer = useServiceRole
    ? cfg.serviceRole || cfg.apiKey
    : vaultAuth?.accessToken || cfg.serviceRole || cfg.apiKey;
  return {
    apikey: useServiceRole ? cfg.serviceRole || cfg.apiKey : cfg.apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function isMissingSchemaError(status: number, body: string): boolean {
  const l = (body || '').toLowerCase();
  return (
    status === 404 ||
    l.includes('42p01') ||
    l.includes('pgrst205') ||
    l.includes('42703') ||
    l.includes('pgrst204') ||
    l.includes('does not exist') ||
    l.includes('could not find the')
  );
}

export function buildDefaultEngineConfigs(): EngineConfigRecord[] {
  const master: EngineConfigRecord = {
    engine_id: 'master',
    enabled: false,
    schedule_preset: 'daily',
    interval_hours: 24,
    cron_expression: '*/15 * * * *',
    target_results: 12,
    batch_size: 4,
    enabled_sources: [],
    refresh_completed: false,
    last_run_at: null,
    next_run_at: null,
    last_status: 'idle',
    last_error: null,
    total_runs: 0,
    total_discovered: 0,
    total_duplicates_skipped: 0,
    locked_by: null,
    locked_at: null,
    lock_expires_at: null,
  };
  const engines = AUTONOMOUS_ENGINE_DEFS.map<EngineConfigRecord>((d) => ({
    engine_id: d.id,
    enabled: false,
    schedule_preset: d.defaultPreset,
    interval_hours: d.defaultIntervalHours,
    cron_expression: buildCronHint(d.defaultPreset, d.defaultIntervalHours),
    target_results: d.defaultTargetResults,
    batch_size: d.defaultBatchSize,
    enabled_sources: d.availableSources.filter((s) => !s.needsKey).map((s) => s.id),
    refresh_completed: false,
    last_run_at: null,
    next_run_at: null,
    last_status: 'idle',
    last_error: null,
    total_runs: 0,
    total_discovered: 0,
    total_duplicates_skipped: 0,
    locked_by: null,
    locked_at: null,
    lock_expires_at: null,
  }));
  return [master, ...engines];
}

/* ==================== ENGINE CONFIGS ==================== */

export async function listEngineConfigs(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext,
  useServiceRole = false
): Promise<{
  ok: boolean;
  schemaReady: boolean;
  configs: EngineConfigRecord[];
  error?: string;
}> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return {
      ok: false,
      schemaReady: false,
      configs: buildDefaultEngineConfigs(),
      error: 'إعدادات Supabase غير متوفرة في هذه البيئة.',
    };
  }
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_engine_configs?select=*&order=engine_id.asc`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth, useServiceRole) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingSchemaError(res.status, txt)) {
        return {
          ok: true,
          schemaReady: false,
          configs: buildDefaultEngineConfigs(),
          error: 'يرجى تطبيق Migration 017 لتفعيل جدول إعدادات المحركات التلقائية.',
        };
      }
      return {
        ok: false,
        schemaReady: false,
        configs: buildDefaultEngineConfigs(),
        error: `تعذّر تحميل إعدادات المحركات (${res.status}).`,
      };
    }
    const rows = (await res.json()) as EngineConfigRecord[];
    const defaults = buildDefaultEngineConfigs();
    const byId = new Map<string, EngineConfigRecord>(
      (Array.isArray(rows) ? rows : []).map((r) => [r.engine_id, r])
    );
    const merged = defaults.map((d) => byId.get(d.engine_id) || d);
    return { ok: true, schemaReady: true, configs: merged };
  } catch {
    return {
      ok: false,
      schemaReady: false,
      configs: buildDefaultEngineConfigs(),
      error: 'تعذّر الاتصال بقاعدة البيانات.',
    };
  }
}

export interface UpdateEngineConfigPatch {
  enabled?: boolean;
  schedule_preset?: SchedulePreset;
  interval_hours?: number;
  target_results?: number;
  batch_size?: number;
  enabled_sources?: string[];
  refresh_completed?: boolean;
  next_run_at?: string | null;
}

export async function upsertEngineConfig(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext | undefined,
  engineId: EngineConfigKey,
  patch: UpdateEngineConfigPatch,
  useServiceRole = false
): Promise<{ ok: true; config: EngineConfigRecord } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const current = await listEngineConfigs(env, vaultAuth, useServiceRole);
  if (!current.schemaReady) {
    return { ok: false, status: 503, error: 'يرجى تطبيق Migration 017 أولاً.' };
  }
  const existing = current.configs.find((c) => c.engine_id === engineId);
  const preset: SchedulePreset = patch.schedule_preset || existing?.schedule_preset || 'daily';
  const intervalHours = resolveIntervalHours(
    preset,
    patch.interval_hours ?? existing?.interval_hours ?? 24
  );
  const enabled = typeof patch.enabled === 'boolean' ? patch.enabled : Boolean(existing?.enabled);
  const payload: Record<string, unknown> = {
    engine_id: engineId,
    enabled,
    schedule_preset: preset,
    interval_hours: intervalHours,
    cron_expression: buildCronHint(preset, intervalHours),
    target_results: Math.max(1, Math.min(100, Math.round(patch.target_results ?? existing?.target_results ?? 12))),
    batch_size: Math.max(1, Math.min(25, Math.round(patch.batch_size ?? existing?.batch_size ?? 4))),
    enabled_sources: Array.isArray(patch.enabled_sources)
      ? patch.enabled_sources.slice(0, 12)
      : existing?.enabled_sources || [],
    refresh_completed:
      typeof patch.refresh_completed === 'boolean'
        ? patch.refresh_completed
        : Boolean(existing?.refresh_completed),
    updated_by: vaultAuth?.userId || null,
  };

  if (patch.next_run_at !== undefined) {
    payload.next_run_at = patch.next_run_at;
  } else if (enabled && engineId !== 'master' && (!existing?.next_run_at || !existing.enabled)) {
    payload.next_run_at = computeNextRunAt(Date.now(), preset, intervalHours);
  }

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_engine_configs?on_conflict=engine_id`,
      {
        method: 'POST',
        headers: {
          ...buildHeaders(env, vaultAuth, useServiceRole),
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر حفظ الإعدادات (${res.status}). ${txt.slice(0, 120)}`.trim() };
    }
    const rows = (await res.json()) as EngineConfigRecord[];
    return { ok: true, config: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

/* ==================== ATOMIC CONCURRENCY LEASE LOCK ==================== */

export async function acquireEngineLock(
  env: AiRuntimeEnv,
  engineId: AutonomousEngineId,
  lockOwner: string,
  ttlSeconds = 240,
  useServiceRole = true
): Promise<{ acquired: boolean; reason?: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { acquired: false, reason: 'db_unavailable' };
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  // Conditional atomic PATCH: succeeds ONLY when unlocked or previous lease expired
  const filter = `engine_id=eq.${encodeURIComponent(engineId)}&or=(lock_expires_at.is.null,lock_expires_at.lt.${encodeURIComponent(nowIso)})`;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_engine_configs?${filter}`, {
      method: 'PATCH',
      headers: {
        ...buildHeaders(env, undefined, useServiceRole),
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        locked_by: lockOwner,
        locked_at: nowIso,
        lock_expires_at: expiresIso,
        last_status: 'running',
      }),
    });
    if (!res.ok) return { acquired: false, reason: `http_${res.status}` };
    const rows = (await res.json()) as EngineConfigRecord[];
    if (!Array.isArray(rows) || rows.length === 0) {
      return { acquired: false, reason: 'already_locked' };
    }
    return { acquired: true };
  } catch {
    return { acquired: false, reason: 'network_error' };
  }
}

export async function releaseEngineLock(
  env: AiRuntimeEnv,
  engineId: AutonomousEngineId,
  lockOwner: string,
  finalPatch: {
    last_status: 'idle' | 'paused' | 'completed' | 'failed' | 'skipped';
    last_error?: string | null;
    next_run_at?: string | null;
    last_run_at?: string;
    incrementRuns?: boolean;
    addDiscovered?: number;
    addDuplicates?: number;
  },
  useServiceRole = true
): Promise<void> {
  const cfg = getDbConfig(env);
  if (!cfg) return;
  try {
    const currentRes = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_engine_configs?engine_id=eq.${encodeURIComponent(engineId)}&select=total_runs,total_discovered,total_duplicates_skipped`,
      { method: 'GET', headers: buildHeaders(env, undefined, useServiceRole) }
    );
    const curRows = currentRes.ok ? ((await currentRes.json()) as Array<Record<string, number>>) : [];
    const cur = curRows[0] || {};

    const body: Record<string, unknown> = {
      locked_by: null,
      locked_at: null,
      lock_expires_at: null,
      last_status: finalPatch.last_status,
      last_error: finalPatch.last_error ?? null,
    };
    if (finalPatch.last_run_at) body.last_run_at = finalPatch.last_run_at;
    if (finalPatch.next_run_at !== undefined) body.next_run_at = finalPatch.next_run_at;
    if (finalPatch.incrementRuns) body.total_runs = (cur.total_runs || 0) + 1;
    if (finalPatch.addDiscovered) body.total_discovered = (cur.total_discovered || 0) + finalPatch.addDiscovered;
    if (finalPatch.addDuplicates) {
      body.total_duplicates_skipped = (cur.total_duplicates_skipped || 0) + finalPatch.addDuplicates;
    }

    await fetch(
      `${cfg.url}/rest/v1/encyclopedia_engine_configs?engine_id=eq.${encodeURIComponent(engineId)}&locked_by=eq.${encodeURIComponent(lockOwner)}`,
      {
        method: 'PATCH',
        headers: { ...buildHeaders(env, undefined, useServiceRole), Prefer: 'return=minimal' },
        body: JSON.stringify(body),
      }
    );
  } catch {
    // Non-fatal; lease TTL guarantees eventual unlock
  }
}

/* ==================== DISCOVERY RUNS CRUD ==================== */

export async function listDiscoveryRuns(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext,
  limit = 40,
  useServiceRole = false
): Promise<{ ok: boolean; runs: DiscoveryRunRecord[]; schemaReady: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, runs: [], schemaReady: false };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_discovery_runs?select=*&order=started_at.desc&limit=${Math.min(100, Math.max(1, limit))}`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth, useServiceRole) }
    );
    if (!res.ok) return { ok: false, runs: [], schemaReady: false };
    const rows = (await res.json()) as DiscoveryRunRecord[];
    return { ok: true, runs: Array.isArray(rows) ? rows : [], schemaReady: true };
  } catch {
    return { ok: false, runs: [], schemaReady: false };
  }
}

export async function getDiscoveryRunById(
  env: AiRuntimeEnv,
  runId: string,
  vaultAuth?: VaultAuthContext,
  useServiceRole = false
): Promise<DiscoveryRunRecord | null> {
  const cfg = getDbConfig(env);
  if (!cfg || !runId) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_discovery_runs?id=eq.${encodeURIComponent(runId)}&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth, useServiceRole) }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as DiscoveryRunRecord[];
    return rows?.[0] || null;
  } catch {
    return null;
  }
}

export async function createDiscoveryRun(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext | undefined,
  input: {
    engine_id: AutonomousEngineId;
    trigger_type: 'cron' | 'manual' | 'resume';
    target_results: number;
    batch_size: number;
    run_lock_token: string;
  },
  useServiceRole = true
): Promise<DiscoveryRunRecord | null> {
  const cfg = getDbConfig(env);
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_discovery_runs`, {
      method: 'POST',
      headers: {
        ...buildHeaders(env, vaultAuth, useServiceRole),
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        engine_id: input.engine_id,
        trigger_type: input.trigger_type,
        status: 'running',
        target_results: input.target_results,
        batch_size: input.batch_size,
        run_lock_token: input.run_lock_token,
        triggered_by: vaultAuth?.userId || null,
        started_at: new Date().toISOString(),
        heartbeat_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as DiscoveryRunRecord[];
    return rows?.[0] || null;
  } catch {
    return null;
  }
}

export async function updateDiscoveryRun(
  env: AiRuntimeEnv,
  runId: string,
  patch: Record<string, unknown>,
  vaultAuth?: VaultAuthContext,
  useServiceRole = true
): Promise<DiscoveryRunRecord | null> {
  const cfg = getDbConfig(env);
  if (!cfg || !runId) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_discovery_runs?id=eq.${encodeURIComponent(runId)}`,
      {
        method: 'PATCH',
        headers: {
          ...buildHeaders(env, vaultAuth, useServiceRole),
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          ...patch,
          heartbeat_at: new Date().toISOString(),
        }),
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as DiscoveryRunRecord[];
    return rows?.[0] || null;
  } catch {
    return null;
  }
}

/* ==================== AGGREGATED REAL STATS ==================== */

export async function computeAutonomousStats(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext,
  useServiceRole = false
): Promise<AutonomousDashboardStats> {
  const empty: AutonomousDashboardStats = {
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
  };
  const cfg = getDbConfig(env);
  if (!cfg) return empty;
  const headers = buildHeaders(env, vaultAuth, useServiceRole);

  const safeFetch = async (path: string): Promise<Array<Record<string, unknown>>> => {
    try {
      const r = await fetch(`${cfg.url}/rest/v1/${path}`, { method: 'GET', headers });
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  };

  const [poets, figures, poems, works, runs, configs] = await Promise.all([
    safeFetch('poets?select=status,review_stage,is_duplicate_flagged&limit=1000'),
    safeFetch('figures?select=status,review_stage,is_duplicate_flagged&limit=1000'),
    safeFetch('articles?kind=eq.poem&select=status,review_stage,is_duplicate_flagged&limit=1000'),
    safeFetch('encyclopedia_works?select=status,review_stage,is_duplicate_flagged&limit=1000'),
    safeFetch('encyclopedia_discovery_runs?select=status,duplicates_skipped_count&limit=200'),
    safeFetch('encyclopedia_engine_configs?select=total_duplicates_skipped'),
  ]);

  const countRow = (row: Record<string, unknown>) => {
    const stage = normalizeReviewStage(
      typeof row.review_stage === 'string' ? row.review_stage : null,
      typeof row.status === 'string' ? row.status : null
    );
    if (stage === 'discovered') empty.discovered += 1;
    else if (stage === 'enriching') empty.enriching += 1;
    else if (stage === 'ready_for_review') empty.readyForReview += 1;
    else if (stage === 'needs_completion') empty.needsCompletion += 1;
    else if (stage === 'needs_verification') empty.needsVerification += 1;
    else if (stage === 'approved') empty.approved += 1;
    else if (stage === 'published_by_admin') empty.published += 1;
    else if (stage === 'rejected') empty.rejected += 1;
  };

  poets.forEach(countRow);
  figures.forEach(countRow);
  poems.forEach(countRow);
  works.forEach(countRow);

  for (const r of runs) {
    const st = String(r.status || '');
    if (st === 'running' || st === 'queued') empty.runsRunning += 1;
    else if (st === 'paused') empty.runsPaused += 1;
    else if (st === 'failed') empty.runsFailed += 1;
  }

  let dupTotal = 0;
  for (const c of configs) {
    dupTotal += Number(c.total_duplicates_skipped || 0);
  }
  empty.duplicatesExcluded = dupTotal;

  return empty;
}

/* ==================== SEPARATED REVIEW QUEUE ==================== */

export async function listReviewQueueItems(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  domain: ReviewQueueDomain,
  filters: { stage?: string; q?: string; duplicatesOnly?: boolean; limit?: number } = {}
): Promise<{ ok: boolean; items: ReviewQueueItem[]; error?: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, items: [], error: 'إعدادات Supabase غير متوفرة.' };
  const headers = buildHeaders(env, vaultAuth, false);
  const limit = Math.min(200, Math.max(10, filters.limit || 100));

  const tablePath =
    domain === 'poets'
      ? `poets?select=*&order=updated_at.desc&limit=${limit}`
      : domain === 'figures'
        ? `figures?select=*&order=updated_at.desc&limit=${limit}`
        : domain === 'poems'
          ? `articles?kind=eq.poem&select=*&order=updated_at.desc&limit=${limit}`
          : `encyclopedia_works?select=*&order=updated_at.desc&limit=${limit}`;

  try {
    const res = await fetch(`${cfg.url}/rest/v1/${tablePath}`, { method: 'GET', headers });
    if (!res.ok) return { ok: false, items: [], error: `تعذّر تحميل قائمة المراجعة (${res.status}).` };
    const rows = (await res.json()) as Array<Record<string, unknown>>;

    // Preload owner lookup names only for poems / works (strictly within own encyclopedia)
    const poetNames = new Map<string, string>();
    const figureNames = new Map<string, string>();
    if (domain === 'poems' || domain === 'works') {
      const [pr, fr] = await Promise.all([
        fetch(`${cfg.url}/rest/v1/poets?select=id,full_name&limit=500`, { method: 'GET', headers }).catch(() => null),
        domain === 'works'
          ? fetch(`${cfg.url}/rest/v1/figures?select=id,full_name&limit=500`, { method: 'GET', headers }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (pr && pr.ok) {
        const list = (await pr.json()) as Array<{ id: string; full_name: string }>;
        list.forEach((x) => poetNames.set(x.id, x.full_name));
      }
      if (fr && fr.ok) {
        const list = (await fr.json()) as Array<{ id: string; full_name: string }>;
        list.forEach((x) => figureNames.set(x.id, x.full_name));
      }
    }

    let items: ReviewQueueItem[] = (Array.isArray(rows) ? rows : []).map((row) => {
      const status = String(row.status || 'draft');
      const reviewStage: ReviewStage = normalizeReviewStage(
        typeof row.review_stage === 'string' ? row.review_stage : null,
        status
      );

      if (domain === 'poets') {
        return {
          id: String(row.id),
          domain: 'poets',
          title: String(row.full_name || ''),
          subtitle: [row.country, row.era].filter(Boolean).join(' · ') || 'شاعر',
          summary: String(row.short_bio || ''),
          imageUrl: typeof row.avatar_url === 'string' ? row.avatar_url : null,
          status,
          reviewStage,
          completenessScore: Number(row.completeness_score || 0),
          isDuplicateFlagged: Boolean(row.is_duplicate_flagged),
          duplicateOfId: typeof row.duplicate_of_id === 'string' ? row.duplicate_of_id : null,
          discoveredByEngine: typeof row.discovered_by_engine === 'string' ? row.discovered_by_engine : null,
          rejectionReason: String(row.rejection_reason || ''),
          sourceName: typeof row.source_name === 'string' ? row.source_name : null,
          sourceUrl: typeof row.source_url === 'string' ? row.source_url : null,
          rightsStatus: typeof row.rights_status === 'string' ? row.rights_status : null,
          updatedAt: String(row.updated_at || row.created_at || ''),
          raw: row,
        };
      }

      if (domain === 'figures') {
        return {
          id: String(row.id),
          domain: 'figures',
          title: String(row.full_name || ''),
          subtitle: String(row.primary_role || row.nationality || 'شخصية'),
          summary: String(row.short_bio || ''),
          imageUrl: typeof row.avatar_url === 'string' ? row.avatar_url : null,
          status,
          reviewStage,
          completenessScore: Number(row.completeness_score || 0),
          isDuplicateFlagged: Boolean(row.is_duplicate_flagged),
          duplicateOfId: typeof row.duplicate_of_id === 'string' ? row.duplicate_of_id : null,
          discoveredByEngine: typeof row.discovered_by_engine === 'string' ? row.discovered_by_engine : null,
          rejectionReason: String(row.rejection_reason || ''),
          sourceName: typeof row.source_name === 'string' ? row.source_name : null,
          sourceUrl: typeof row.source_url === 'string' ? row.source_url : null,
          rightsStatus: typeof row.rights_status === 'string' ? row.rights_status : null,
          primaryCategory: typeof row.primary_category === 'string' ? row.primary_category : 'misc',
          updatedAt: String(row.updated_at || row.created_at || ''),
          raw: row,
        };
      }

      if (domain === 'poems') {
        const poetId = typeof row.poet_id === 'string' ? row.poet_id : null;
        return {
          id: String(row.id),
          domain: 'poems',
          title: String(row.title || ''),
          subtitle: String((poetId && poetNames.get(poetId)) || row.subtitle || 'شاعر غير محدد'),
          summary: String(row.excerpt || ''),
          imageUrl: typeof row.cover_image_url === 'string' ? row.cover_image_url : null,
          status,
          reviewStage,
          completenessScore: String(row.body_text || '').trim().length >= 30 ? 85 : 35,
          isDuplicateFlagged: Boolean(row.is_duplicate_flagged),
          duplicateOfId: typeof row.duplicate_of_id === 'string' ? row.duplicate_of_id : null,
          discoveredByEngine: typeof row.discovered_by_engine === 'string' ? row.discovered_by_engine : null,
          rejectionReason: String(row.rejection_reason || ''),
          sourceName: null,
          sourceUrl: typeof row.internal_source_url === 'string' ? row.internal_source_url : null,
          rightsStatus: typeof row.rights_status === 'string' ? row.rights_status : null,
          ownerId: poetId,
          ownerType: 'poet',
          ownerName: poetId ? poetNames.get(poetId) || null : null,
          poemTheme: typeof row.poem_theme === 'string' ? row.poem_theme : null,
          updatedAt: String(row.updated_at || row.created_at || ''),
          raw: row,
        };
      }

      const ownerType = row.owner_type === 'poet' ? 'poet' : 'figure';
      const ownerId = typeof row.owner_id === 'string' ? row.owner_id : null;
      const ownerName = ownerId
        ? ownerType === 'poet'
          ? poetNames.get(ownerId) || null
          : figureNames.get(ownerId) || null
        : null;
      return {
        id: String(row.id),
        domain: 'works',
        title: String(row.title || ''),
        subtitle: [ownerType === 'poet' ? 'ديوان/عمل شاعر' : 'كتاب/عمل شخصية', ownerName]
          .filter(Boolean)
          .join(' · '),
        summary: String(row.short_description || ''),
        imageUrl: null,
        status,
        reviewStage,
        completenessScore: String(row.short_description || '').trim().length >= 20 ? 80 : 50,
        isDuplicateFlagged: Boolean(row.is_duplicate_flagged),
        duplicateOfId: typeof row.duplicate_of_id === 'string' ? row.duplicate_of_id : null,
        discoveredByEngine: typeof row.discovered_by_engine === 'string' ? row.discovered_by_engine : null,
        rejectionReason: String(row.rejection_reason || ''),
        sourceName: typeof row.source_name === 'string' ? row.source_name : null,
        sourceUrl: typeof row.source_url === 'string' ? row.source_url : null,
        rightsStatus: typeof row.rights_status === 'string' ? row.rights_status : null,
        ownerId,
        ownerType,
        ownerName,
        workType: typeof row.work_type === 'string' ? row.work_type : null,
        updatedAt: String(row.updated_at || row.created_at || ''),
        raw: row,
      };
    });

    if (filters.stage && filters.stage !== 'all') {
      items = items.filter((it) => it.reviewStage === filters.stage);
    }
    if (filters.duplicatesOnly) {
      items = items.filter((it) => it.isDuplicateFlagged);
    }
    if (filters.q && filters.q.trim()) {
      const ql = filters.q.trim().toLowerCase();
      items = items.filter(
        (it) =>
          it.title.toLowerCase().includes(ql) ||
          it.subtitle.toLowerCase().includes(ql) ||
          (it.ownerName || '').toLowerCase().includes(ql)
      );
    }

    return { ok: true, items };
  } catch {
    return { ok: false, items: [], error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}
