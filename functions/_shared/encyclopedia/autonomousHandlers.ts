/**
 * HTTP handlers for ALMASAHA's Autonomous Discovery Center & Explicit Manual
 * Publish Approval Workflow.
 *
 * Security & Integrity:
 * - Staff auth enforced on all overview/queue/run-control endpoints.
 * - Admin/Founder role enforced on master switch, engine scheduling, and publishing.
 * - Constant-time `x-cron-secret` verification on `/api/encyclopedia/autonomous/cron`.
 * - HARD BULK-PUBLISH GUARD: refuses to publish any item unless its `review_stage`
 *   is explicitly `'approved'` (set previously by an admin).
 */

import { verifyStaffRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import {
  AUTONOMOUS_ENGINE_MAP,
  canBulkPublishStage,
  type AutonomousEngineId,
  type EngineConfigKey,
  type ReviewQueueDomain,
  type SchedulePreset,
} from '../../../src/lib/autonomousDiscoveryConfig.ts';
import type { MultiSourceEnv } from './multiSource.ts';
import {
  computeAutonomousStats,
  getDiscoveryRunById,
  listDiscoveryRuns,
  listEngineConfigs,
  listReviewQueueItems,
  updateDiscoveryRun,
  upsertEngineConfig,
} from './autonomousStore.ts';
import { executeEngineBatch, runAutonomousCronTick } from './autonomousRunner.ts';

type CombinedEnv = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv & {
  ENCYCLOPEDIA_CRON_SECRET?: string;
  NEWS_CRON_SECRET?: string;
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isAdminRole(role?: string | null): boolean {
  return role === 'admin' || role === 'founder' || role === 'super_admin';
}

function getDbConfig(env: AiRuntimeEnv): { url: string; apiKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !apiKey) return null;
  return { url, apiKey };
}

async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

/* ==================== 1. OVERVIEW (CONFIGS + STATS + RUNS) ==================== */

export async function handleAutonomousOverviewRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const [configsRes, runsRes, stats] = await Promise.all([
    listEngineConfigs(env, vaultAuth, false),
    listDiscoveryRuns(env, vaultAuth, 35, false),
    computeAutonomousStats(env, vaultAuth, false),
  ]);

  return json({
    ok: true,
    schemaReady: configsRes.schemaReady,
    migrationRequired: !configsRes.schemaReady,
    migrationMessage: configsRes.error || null,
    configs: configsRes.configs,
    runs: runsRes.runs,
    stats,
    cronConfigured: Boolean((env.ENCYCLOPEDIA_CRON_SECRET || env.NEWS_CRON_SECRET || '').trim()),
    userRole: auth.session.role,
  });
}

/* ==================== 2. MASTER SWITCH ==================== */

export async function handleAutonomousMasterToggleRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'التحكم بالمفتاح الرئيسي متاح للمدير أو المؤسس فقط.' }, 403);
  }
  const body = await readJson<{ enabled?: boolean }>(request);
  if (typeof body?.enabled !== 'boolean') {
    return json({ ok: false, error: 'قيمة التشغيل غير صالحة.' }, 400);
  }
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const upd = await upsertEngineConfig(env, vaultAuth, 'master', { enabled: body.enabled }, false);
  if (!upd.ok) return json({ ok: false, error: upd.error }, upd.status);
  return json({ ok: true, config: upd.config });
}

/* ==================== 3. UPDATE INDIVIDUAL ENGINE CONFIG ==================== */

export async function handleAutonomousEngineUpdateRequest(
  request: Request,
  env: CombinedEnv,
  engineIdParam: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'تعديل إعدادات المحركات متاح للمدير أو المؤسس فقط.' }, 403);
  }
  if (!(engineIdParam in AUTONOMOUS_ENGINE_MAP) && engineIdParam !== 'master') {
    return json({ ok: false, error: 'معرّف المحرك غير معروف.' }, 404);
  }
  const body = await readJson<{
    enabled?: boolean;
    schedule_preset?: SchedulePreset;
    interval_hours?: number;
    target_results?: number;
    batch_size?: number;
    enabled_sources?: string[];
    refresh_completed?: boolean;
  }>(request);
  if (!body) return json({ ok: false, error: 'بيانات الإعدادات غير صالحة.' }, 400);

  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const upd = await upsertEngineConfig(env, vaultAuth, engineIdParam as EngineConfigKey, body, false);
  if (!upd.ok) return json({ ok: false, error: upd.error }, upd.status);
  return json({ ok: true, config: upd.config });
}

/* ==================== 4. RUN ENGINE NOW (MANUAL TRIGGER) ==================== */

export async function handleAutonomousEngineRunRequest(
  request: Request,
  env: CombinedEnv,
  engineIdParam: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!(engineIdParam in AUTONOMOUS_ENGINE_MAP)) {
    return json({ ok: false, error: 'معرّف المحرك غير معروف.' }, 404);
  }
  const engineId = engineIdParam as AutonomousEngineId;
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const cfgRes = await listEngineConfigs(env, vaultAuth, false);
  if (!cfgRes.schemaReady) {
    return json({ ok: false, error: 'يرجى تطبيق Migration 017 أولاً لتشغيل المهام وحفظ سجلها.' }, 503);
  }
  const config = cfgRes.configs.find((c) => c.engine_id === engineId);
  if (!config) return json({ ok: false, error: 'إعدادات المحرك غير متوفرة.' }, 404);

  const runResult = await executeEngineBatch({
    env,
    engineId,
    config,
    triggerType: 'manual',
    vaultAuth,
  });

  return json({ ok: runResult.ok, result: runResult }, runResult.ok ? 200 : 500);
}

/* ==================== 5. PAUSE / RESUME / CANCEL RUN ==================== */

export async function handleAutonomousRunControlRequest(
  request: Request,
  env: CombinedEnv,
  runId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const body = await readJson<{ action?: 'pause' | 'resume' | 'cancel' }>(request);
  const action = body?.action;
  if (!action || !['pause', 'resume', 'cancel'].includes(action)) {
    return json({ ok: false, error: 'إجراء التحكم غير صالح.' }, 400);
  }
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const run = await getDiscoveryRunById(env, runId, vaultAuth, false);
  if (!run) return json({ ok: false, error: 'المهمة غير موجودة.' }, 404);

  if (action === 'pause') {
    const updated = await updateDiscoveryRun(env, runId, { status: 'paused' }, vaultAuth, false);
    return json({ ok: true, run: updated });
  }
  if (action === 'cancel') {
    const updated = await updateDiscoveryRun(
      env,
      runId,
      { status: 'cancelled', completed_at: new Date().toISOString() },
      vaultAuth,
      false
    );
    return json({ ok: true, run: updated });
  }

  // Resume paused/interrupted run from saved checkpoint
  const cfgRes = await listEngineConfigs(env, vaultAuth, false);
  const config = cfgRes.configs.find((c) => c.engine_id === run.engine_id);
  if (!config) return json({ ok: false, error: 'إعدادات المحرك غير متوفرة.' }, 404);
  const res = await executeEngineBatch({
    env,
    engineId: run.engine_id,
    config,
    triggerType: 'resume',
    vaultAuth,
    resumeRunId: runId,
  });
  return json({ ok: res.ok, result: res });
}

/* ==================== 6. SEPARATED REVIEW QUEUE ==================== */

export async function handleAutonomousReviewQueueRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const url = new URL(request.url);
  const domainParam = url.searchParams.get('domain') || 'poets';
  const domain: ReviewQueueDomain =
    domainParam === 'figures' || domainParam === 'poems' || domainParam === 'works'
      ? domainParam
      : 'poets';

  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const res = await listReviewQueueItems(env, vaultAuth, domain, {
    stage: url.searchParams.get('stage') || 'all',
    q: url.searchParams.get('q') || '',
    duplicatesOnly: url.searchParams.get('duplicatesOnly') === 'true',
  });
  if (!res.ok) return json({ ok: false, error: res.error }, 503);
  return json({ ok: true, domain, items: res.items });
}

/* ==================== 7. MANUAL REVIEW / APPROVAL / PUBLISH ACTIONS ==================== */

export async function handleAutonomousReviewActionRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const body = await readJson<{
    domain?: ReviewQueueDomain;
    action?: 'approve' | 'reject' | 'draft' | 'publish' | 'bulk_publish' | 'update_item';
    id?: string;
    ids?: string[];
    rejectionReason?: string;
    updates?: Record<string, unknown>;
  }>(request);

  if (!body?.domain || !body?.action) {
    return json({ ok: false, error: 'بيانات الإجراء غير مكتملة.' }, 400);
  }
  const table =
    body.domain === 'poets'
      ? 'poets'
      : body.domain === 'figures'
        ? 'figures'
        : body.domain === 'poems'
          ? 'articles'
          : 'encyclopedia_works';

  const cfg = getDbConfig(env);
  if (!cfg) return json({ ok: false, error: 'قاعدة البيانات غير متوفرة.' }, 503);
  const headers = {
    apikey: cfg.apiKey,
    Authorization: `Bearer ${auth.session.token || cfg.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Prefer: 'return=representation',
  };

  // Explicit publish & bulk publish strictly require admin/founder
  if ((body.action === 'publish' || body.action === 'bulk_publish' || body.action === 'approve') && !isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'الموافقة النهائية والنشر متاحان للمدير أو المؤسس فقط.' }, 403);
  }

  const nowIso = new Date().toISOString();

  /* BULK PUBLISH — STRICTLY APPROVED ITEMS ONLY */
  if (body.action === 'bulk_publish') {
    const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean).slice(0, 100) : [];
    if (ids.length === 0) return json({ ok: false, error: 'لم يتم تحديد أي عناصر.' }, 400);

    const idFilter = `(${ids.map((x) => encodeURIComponent(x)).join(',')})`;
    const checkRes = await fetch(`${cfg.url}/rest/v1/${table}?id=in.${idFilter}&select=id,review_stage,status`, {
      method: 'GET',
      headers,
    });
    if (!checkRes.ok) return json({ ok: false, error: 'تعذّر التحقق من حالة العناصر المحددة.' }, checkRes.status);
    const rows = (await checkRes.json()) as Array<{ id: string; review_stage?: string; status?: string }>;

    const approvedIds: string[] = [];
    const blockedIds: string[] = [];
    for (const r of rows) {
      if (canBulkPublishStage(r.review_stage)) approvedIds.push(r.id);
      else blockedIds.push(r.id);
    }

    if (approvedIds.length === 0) {
      return json(
        {
          ok: false,
          error: 'يُمنع النشر الجماعي لعناصر لم تتم الموافقة عليها صراحةً بعد. اعتمد العناصر أولاً («موافق عليه للنشر»).',
          blockedCount: blockedIds.length,
        },
        400
      );
    }

    const approvedFilter = `(${approvedIds.map((x) => encodeURIComponent(x)).join(',')})`;
    const patchBody: Record<string, unknown> = {
      status: 'published',
      review_stage: 'published_by_admin',
      published_at: nowIso,
      ...(body.domain === 'poems'
        ? { is_visible: true }
        : { published_by: auth.session.userId, verified: true }),
    };

    const pubRes = await fetch(`${cfg.url}/rest/v1/${table}?id=in.${approvedFilter}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patchBody),
    });
    if (!pubRes.ok) return json({ ok: false, error: `تعذّر النشر الجماعي (${pubRes.status}).` }, pubRes.status);
    return json({
      ok: true,
      publishedCount: approvedIds.length,
      blockedUnapprovedCount: blockedIds.length,
    });
  }

  /* SINGLE ITEM ACTIONS */
  const id = (body.id || '').trim();
  if (!id) return json({ ok: false, error: 'معرّف العنصر مطلوب.' }, 400);

  let patch: Record<string, unknown> = {};
  if (body.action === 'approve') {
    patch = {
      review_stage: 'approved',
      approved_by: auth.session.userId,
      approved_at: nowIso,
      status: 'in_review',
    };
  } else if (body.action === 'reject') {
    patch = {
      review_stage: 'rejected',
      status: 'archived',
      rejection_reason: (body.rejectionReason || '').trim().slice(0, 400),
      ...(body.domain === 'poems' ? { is_visible: false } : {}),
    };
  } else if (body.action === 'draft') {
    patch = {
      review_stage: 'needs_completion',
      status: 'draft',
      ...(body.domain === 'poems' ? { is_visible: false } : {}),
    };
  } else if (body.action === 'publish') {
    patch = {
      status: 'published',
      review_stage: 'published_by_admin',
      approved_by: auth.session.userId,
      approved_at: nowIso,
      published_at: nowIso,
      ...(body.domain === 'poems'
        ? { is_visible: true }
        : { published_by: auth.session.userId, verified: true }),
    };
  } else if (body.action === 'update_item' && body.updates && typeof body.updates === 'object') {
    const allowed: Record<string, string[]> = {
      poets: ['full_name', 'short_bio', 'literary_biography', 'country', 'era', 'poetic_school', 'avatar_url'],
      figures: ['full_name', 'short_bio', 'biography', 'primary_role', 'nationality', 'primary_category', 'subcategories', 'avatar_url'],
      poems: ['title', 'body_text', 'excerpt', 'poet_id', 'poem_theme', 'subtitle'],
      works: ['title', 'short_description', 'work_type', 'year_info', 'language'],
    };
    const allowList = allowed[body.domain] || [];
    for (const key of allowList) {
      if (key in body.updates) patch[key] = body.updates[key];
    }
    if (Object.keys(patch).length === 0) {
      return json({ ok: false, error: 'لا توجد حقول صالحة للتعديل.' }, 400);
    }
  }

  const res = await fetch(`${cfg.url}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return json({ ok: false, error: `تعذّر تنفيذ الإجراء (${res.status}). ${txt.slice(0, 120)}`.trim() }, res.status);
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return json({ ok: true, item: rows?.[0] || null });
}

/* ==================== 8. CLOUDFLARE CRON TRIGGER ENDPOINT ==================== */

export async function handleAutonomousCronRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const expected = (env.ENCYCLOPEDIA_CRON_SECRET || env.NEWS_CRON_SECRET || '').trim();
  const provided = (
    request.headers.get('x-cron-secret') ||
    (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  ).trim();

  if (!expected || !provided || !constantTimeEquals(provided, expected)) {
    return json({ ok: false, error: 'Unauthorized autonomous cron trigger.' }, 401);
  }

  const outcome = await runAutonomousCronTick(env);
  return json(outcome, outcome.ok ? 200 : 503);
}
