/**
 * Founder-only HTTP handlers for ALMASAHA AI Editorial Production Studio.
 *
 * SECURITY:
 *   EVERY route invokes `verifyFounderRequest(request, env)` before reading or
 *   mutating any studio data, batches, schedules, or settings.
 */

import { verifyFounderRequest } from '../ai/auth.ts';
import { checkTopicAgainstArchive } from './dedup.ts';
import {
  fetchMagazineArchiveForDedup,
  generateSingleBatchItem,
  isEditorialStudioLocked,
  planEditorialBatch,
  readStudioBatches,
  readStudioSchedules,
  readStudioSettings,
  runBatchProduction,
  writeStudioBatches,
  writeStudioSchedules,
  writeStudioSettings,
  type StudioEnv,
} from './studio.ts';
import type {
  EditorialStudioDomain,
  EditorialStudioSchedule,
  EditorialStudioSettings,
} from '../../../src/lib/mediaStudioTypes.ts';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readBody<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export async function handleEditorialStudioOverviewRequest(
  request: Request,
  env: StudioEnv,
  meta?: { schedulerRunning?: boolean }
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };

  const [settings, batches, schedules] = await Promise.all([
    readStudioSettings(env, va),
    readStudioBatches(env, va),
    readStudioSchedules(env, va),
  ]);

  return json({
    ok: true,
    settings,
    batches,
    schedules,
    locked: isEditorialStudioLocked(),
    schedulerRunning: Boolean(meta?.schedulerRunning),
  });
}

export async function handleEditorialStudioConfigRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const settings = await readStudioSettings(env, va);
    return json({ ok: true, settings });
  }
  if (request.method === 'PUT' || request.method === 'PATCH' || request.method === 'POST') {
    const body = await readBody<Partial<EditorialStudioSettings>>(request);
    if (!body) return json({ ok: false, error: 'إعدادات غير صالحة.' }, 400);
    const current = await readStudioSettings(env, va);
    const next: EditorialStudioSettings = {
      ...current,
      ...body,
      publishPolicy: {
        ...current.publishPolicy,
        ...(body.publishPolicy || {}),
        autoPublishEnabled: Boolean(
          body.publishPolicy?.autoPublishEnabled ?? current.publishPolicy.autoPublishEnabled
        ),
      },
    };
    await writeStudioSettings(env, next, va);
    return json({ ok: true, settings: next });
  }
  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleEditorialStudioDuplicateCheckRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readBody<{ title?: string; summary?: string }>(request);
  if (!body?.title?.trim()) return json({ ok: false, error: 'يرجى إدخال العنوان للفحص.' }, 400);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };
  const [archive, settings] = await Promise.all([
    fetchMagazineArchiveForDedup(env, va),
    readStudioSettings(env, va),
  ]);
  const result = checkTopicAgainstArchive(
    { title: body.title.trim(), summary: body.summary || '' },
    archive,
    settings.publishPolicy.blockIfDuplicateScoreAbove
  );
  return json({ ok: true, result });
}

export async function handleEditorialStudioBatchesRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const batches = await readStudioBatches(env, va);
    return json({ ok: true, batches });
  }

  if (request.method === 'POST') {
    const body = await readBody<{
      requestText?: string;
      count?: number;
      domains?: EditorialStudioDomain[];
      minWordCount?: number;
    }>(request);
    if (!body?.requestText?.trim()) {
      return json({ ok: false, error: 'يرجى كتابة وصف الدفعة التحريرية المطلوبة.' }, 400);
    }
    const batch = await planEditorialBatch({
      env,
      vaultAuth: va,
      requestText: body.requestText.trim(),
      count: body.count ?? 5,
      domains: Array.isArray(body.domains) ? body.domains : [],
      minWordCount: body.minWordCount ?? 1000,
      mode: 'instant',
      createdBy: auth.session.email || auth.session.userId,
    });
    return json({ ok: true, batch }, 201);
  }
  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleEditorialStudioBatchRunRequest(
  request: Request,
  env: StudioEnv,
  batchId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };

  const res = await runBatchProduction({ env, vaultAuth: va, batchId });
  return json(res, res.ok ? 200 : 409);
}

export async function handleEditorialStudioBatchItemActionRequest(
  request: Request,
  env: StudioEnv,
  batchId: string,
  itemId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readBody<{
    action?: 'generate' | 'regenerate' | 'exclude' | 'restore' | 'set_image' | 'set_cover' | 'edit';
    imageUrl?: string;
    imageRightsStatus?: string;
    savedCoverUrl?: string;
    title?: string;
    summary?: string;
  }>(request);

  if (body?.action === 'generate' || body?.action === 'regenerate') {
    const batch = await generateSingleBatchItem({
      env,
      vaultAuth: va,
      batchId,
      itemId,
      regenerate: body.action === 'regenerate',
    });
    if (!batch) return json({ ok: false, error: 'الدفعة أو المادة غير موجودة.' }, 404);
    return json({ ok: true, batch });
  }

  const batches = await readStudioBatches(env, va);
  const batch = batches.find((b) => b.id === batchId);
  const item = batch?.items.find((i) => i.id === itemId);
  if (!batch || !item) return json({ ok: false, error: 'الدفعة أو المادة غير موجودة.' }, 404);

  if (body?.action === 'exclude') {
    item.status = 'excluded';
    item.reviewStatus = 'excluded';
  } else if (body?.action === 'restore') {
    item.status = item.wordCount > 0 ? 'ready_draft' : 'planned';
    item.reviewStatus = 'pending';
  } else if (body?.action === 'set_image' && body.imageUrl) {
    item.imageUrl = body.imageUrl;
    item.imageRightsStatus = (body.imageRightsStatus as never) || 'external_licensed';
    item.imageNeedsAiGeneration = false;
    if (item.coverBlueprint) item.coverBlueprint.imageUrl = body.imageUrl;
  } else if (body?.action === 'set_cover' && body.savedCoverUrl) {
    item.coverBlueprint = {
      ...(item.coverBlueprint || {
        title: item.title,
        subtitle: item.subtitle,
        categoryLabel: item.domain,
        templateHint: 'broadsheet_right',
      }),
      savedCoverUrl: body.savedCoverUrl,
    };
  } else if (body?.action === 'edit') {
    if (typeof body.title === 'string' && body.title.trim()) item.title = body.title.trim().slice(0, 180);
    if (typeof body.summary === 'string') item.summary = body.summary.trim().slice(0, 420);
  } else {
    return json({ ok: false, error: 'إجراء غير مدعوم.' }, 400);
  }

  item.updatedAt = new Date().toISOString();
  batch.updatedAt = item.updatedAt;
  await writeStudioBatches(env, batches, va);
  return json({ ok: true, batch });
}

export async function handleEditorialStudioSchedulesRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const va = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    return json({ ok: true, schedules: await readStudioSchedules(env, va) });
  }

  if (request.method === 'POST') {
    const body = await readBody<Partial<EditorialStudioSchedule>>(request);
    if (!body?.name?.trim()) return json({ ok: false, error: 'يرجى تحديد اسم الجدول.' }, 400);
    const now = new Date().toISOString();
    const sched: EditorialStudioSchedule = {
      id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: body.name.trim().slice(0, 120),
      enabled: Boolean(body.enabled ?? false),
      cadence: body.cadence || 'daily',
      intervalMinutes: Math.max(15, Number(body.intervalMinutes || 60)),
      runHourBaghdad: Math.max(0, Math.min(23, Number(body.runHourBaghdad ?? 9))),
      countPerRun: Math.max(1, Math.min(15, Number(body.countPerRun || 3))),
      dailyCap: Math.max(1, Math.min(25, Number(body.dailyCap || 10))),
      domains: Array.isArray(body.domains) && body.domains.length > 0 ? body.domains : ['philosophy', 'culture', 'history'],
      minWordCount: Math.max(400, Number(body.minWordCount || 1000)),
      promptTemplate: String(body.promptTemplate || body.name).slice(0, 400),
      lastRunAt: null,
      lastRunStatus: 'never',
      lastRunSummary: null,
      totalProduced: 0,
      errors: [],
      createdAt: now,
      updatedAt: now,
    };
    const existing = await readStudioSchedules(env, va);
    await writeStudioSchedules(env, [sched, ...existing], va);
    return json({ ok: true, schedule: sched }, 201);
  }

  if (request.method === 'PATCH' || request.method === 'PUT') {
    const body = await readBody<Partial<EditorialStudioSchedule> & { id?: string }>(request);
    if (!body?.id) return json({ ok: false, error: 'معرّف الجدول مطلوب.' }, 400);
    const existing = await readStudioSchedules(env, va);
    const idx = existing.findIndex((s) => s.id === body.id);
    if (idx === -1) return json({ ok: false, error: 'الجدول غير موجود.' }, 404);
    existing[idx] = { ...existing[idx], ...body, updatedAt: new Date().toISOString() };
    await writeStudioSchedules(env, existing, va);
    return json({ ok: true, schedule: existing[idx] });
  }

  if (request.method === 'DELETE') {
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    const existing = await readStudioSchedules(env, va);
    const next = existing.filter((s) => s.id !== id);
    await writeStudioSchedules(env, next, va);
    return json({ ok: true });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}
