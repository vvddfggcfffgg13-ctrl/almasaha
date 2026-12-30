/**
 * Founder-only HTTP handlers for ALMASAHA AI Editorial Production Studio.
 *
 * SECURITY & RELIABILITY:
 *   - EVERY route invokes `verifyFounderRequest(request, env)` before accessing data.
 *   - Request bodies are parsed safely (never throws `Unexpected end of JSON input`).
 *   - Responses are ALWAYS structured JSON with appropriate HTTP status codes.
 */

import { parseJsonSafely, redactSecretsForLog } from '../../../src/lib/safeJson.ts';
import { verifyFounderRequest } from '../ai/auth.ts';
import { checkTopicAgainstArchive } from './dedup.ts';
import {
  fetchMagazineArchiveDetailed,
  generateSingleBatchItem,
  handoffSingleStudioBatchItem,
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

async function readBody<T>(req: Request): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const raw = await req.text();
    if (!raw.trim()) {
      return { ok: false, error: 'لم تصل بيانات في الطلب. يرجى تعبئة الحقول المطلوبة.' };
    }
    const parsed = parseJsonSafely<T>(raw);
    if (!parsed.ok || parsed.data === null || typeof parsed.data !== 'object') {
      return { ok: false, error: parsed.error || 'صيغة بيانات الطلب غير صالحة.' };
    }
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, error: 'تعذّرت قراءة بيانات الطلب المرسلة.' };
  }
}

export async function handleEditorialStudioOverviewRequest(
  request: Request,
  env: StudioEnv,
  meta?: { schedulerRunning?: boolean }
): Promise<Response> {
  try {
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
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّر تحميل استوديو الإنتاج التحريري: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioConfigRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const va = { userId: auth.session.userId, accessToken: auth.session.token };

    if (request.method === 'GET') {
      const settings = await readStudioSettings(env, va);
      return json({ ok: true, settings });
    }
    if (request.method === 'PUT' || request.method === 'PATCH' || request.method === 'POST') {
      const parsed = await readBody<Partial<EditorialStudioSettings>>(request);
      if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
      const body = parsed.data;
      const current = await readStudioSettings(env, va);
      const next: EditorialStudioSettings = {
        ...current,
        ...body,
        publishPolicy: {
          ...current.publishPolicy,
          ...(body.publishPolicy || {}),
          // Enforce drafts-only safety in batch production
          autoPublishEnabled: false,
        },
      };
      await writeStudioSettings(env, next, va);
      return json({ ok: true, settings: next });
    }
    return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّر حفظ إعدادات الاستوديو: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioDuplicateCheckRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (request.method !== 'POST') return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);

    const parsed = await readBody<{ title?: string; summary?: string }>(request);
    if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
    const title = String(parsed.data.title || '').trim();
    const summary = String(parsed.data.summary || '').trim();
    if (!title) {
      return json({ ok: false, error: 'يرجى إدخال عنوان المقال المقترح للفحص.' }, 400);
    }

    const va = { userId: auth.session.userId, accessToken: auth.session.token };
    const [archiveInfo, settings] = await Promise.all([
      fetchMagazineArchiveDetailed(env, va),
      readStudioSettings(env, va),
    ]);

    const result = checkTopicAgainstArchive(
      { title, summary },
      archiveInfo.items,
      settings.publishPolicy.blockIfDuplicateScoreAbove,
      { archiveWarning: archiveInfo.archiveWarning }
    );

    return json({ ok: true, result });
  } catch (err) {
    return json(
      {
        ok: false,
        error: `فشل فحص التشابه الدلالي: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioBatchesRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const va = { userId: auth.session.userId, accessToken: auth.session.token };

    if (request.method === 'GET') {
      const batches = await readStudioBatches(env, va);
      return json({ ok: true, batches });
    }

    if (request.method === 'POST') {
      const parsed = await readBody<{
        requestText?: string;
        count?: number;
        domains?: EditorialStudioDomain[];
        minWordCount?: number;
      }>(request);
      if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
      const body = parsed.data;
      const requestText = String(body.requestText || '').trim();
      if (!requestText) {
        return json({ ok: false, error: 'يرجى كتابة وصف الدفعة التحريرية المطلوبة.' }, 400);
      }

      const rawCount = Number(body.count);
      const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(100, Math.round(rawCount))) : 5;
      const rawMinWords = Number(body.minWordCount);
      const minWordCount = Number.isFinite(rawMinWords)
        ? Math.max(400, Math.min(4000, Math.round(rawMinWords)))
        : 1000;

      const batch = await planEditorialBatch({
        env,
        vaultAuth: va,
        requestText,
        count,
        domains: Array.isArray(body.domains) ? body.domains : [],
        minWordCount,
        mode: 'instant',
        createdBy: auth.session.email || auth.session.userId,
      });
      return json({ ok: true, batch }, 201);
    }

    return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّر تخطيط أو تحميل الدفعات التحريرية: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioBatchRunRequest(
  request: Request,
  env: StudioEnv,
  batchId: string
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (request.method !== 'POST') return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);
    const va = { userId: auth.session.userId, accessToken: auth.session.token };

    const res = await runBatchProduction({ env, vaultAuth: va, batchId });
    if (!res.ok) {
      const status = res.code === 'not_found' ? 404 : res.code === 'locked' ? 409 : 500;
      return json({ ok: false, error: res.error || 'تعذّر تشغيل الدفعة.' }, status);
    }
    return json({ ok: true, batch: res.batch });
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّر تشغيل دفعة الإنتاج: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioBatchItemActionRequest(
  request: Request,
  env: StudioEnv,
  batchId: string,
  itemId: string
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (request.method !== 'POST') return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);
    const va = { userId: auth.session.userId, accessToken: auth.session.token };

    const parsed = await readBody<{
      action?: 'generate' | 'regenerate' | 'expand' | 'exclude' | 'restore' | 'set_image' | 'set_cover' | 'edit';
      imageUrl?: string;
      imageRightsStatus?: string;
      savedCoverUrl?: string;
      title?: string;
      summary?: string;
      existingTitle?: string;
      existingSummary?: string;
      existingBlocks?: Array<{
        block_type: 'paragraph' | 'heading' | 'quote' | 'list' | 'image';
        title?: string;
        text?: string;
        items?: string[];
        url?: string;
        alt?: string;
        caption?: string;
      }>;
      targetWordCount?: number;
    }>(request);
    if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
    const body = parsed.data;

    if (body.action === 'generate' || body.action === 'regenerate' || body.action === 'expand') {
      const batch = await generateSingleBatchItem({
        env,
        vaultAuth: va,
        batchId,
        itemId,
        regenerate: body.action === 'regenerate',
        expand: body.action === 'expand',
        existingTitle: body.existingTitle,
        existingSummary: body.existingSummary,
        existingBlocks: body.existingBlocks,
        targetWordCount: body.targetWordCount,
      });
      if (!batch) return json({ ok: false, error: 'الدفعة أو المادة غير موجودة.' }, 404);
      return json({ ok: true, batch });
    }

    const batches = await readStudioBatches(env, va);
    const batch = batches.find((b) => b.id === batchId);
    const item = batch?.items.find((i) => i.id === itemId);
    if (!batch || !item) return json({ ok: false, error: 'الدفعة أو المادة غير موجودة.' }, 404);

    if (body.action === 'exclude') {
      item.status = 'excluded';
      item.reviewStatus = 'excluded';
    } else if (body.action === 'restore') {
      item.status = item.wordCount > 0 ? 'ready_draft' : 'planned';
      item.reviewStatus = 'pending';
    } else if (body.action === 'set_image' && body.imageUrl) {
      item.imageUrl = body.imageUrl;
      item.imageRightsStatus = (body.imageRightsStatus as never) || 'external_licensed';
      item.imageNeedsAiGeneration = false;
      if (item.coverBlueprint) item.coverBlueprint.imageUrl = body.imageUrl;
    } else if (body.action === 'set_cover' && body.savedCoverUrl) {
      item.coverBlueprint = {
        ...(item.coverBlueprint || {
          title: item.title,
          subtitle: item.subtitle,
          categoryLabel: item.domain,
          templateHint: 'broadsheet_right',
        }),
        savedCoverUrl: body.savedCoverUrl,
      };
    } else if (body.action === 'edit') {
      if (typeof body.title === 'string' && body.title.trim()) item.title = body.title.trim().slice(0, 180);
      if (typeof body.summary === 'string') item.summary = body.summary.trim().slice(0, 420);
    } else {
      return json({ ok: false, error: 'إجراء غير مدعوم.' }, 400);
    }

    item.updatedAt = new Date().toISOString();
    batch.updatedAt = item.updatedAt;
    await writeStudioBatches(env, batches, va);

    if (
      (body.action === 'set_image' || body.action === 'set_cover' || body.action === 'edit') &&
      (item.handoffStatus === 'transferred' || item.handoffStatus === 'retry_pending') &&
      Array.isArray(item.blocks) &&
      item.blocks.length > 0
    ) {
      const syncRes = await handoffSingleStudioBatchItem({
        env,
        vaultAuth: va,
        batchId,
        itemId,
      });
      if (syncRes.batch) {
        return json({ ok: true, batch: syncRes.batch });
      }
    }

    return json({ ok: true, batch });
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّر تنفيذ الإجراء على المادة: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioSchedulesRequest(
  request: Request,
  env: StudioEnv
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const va = { userId: auth.session.userId, accessToken: auth.session.token };

    if (request.method === 'GET') {
      return json({ ok: true, schedules: await readStudioSchedules(env, va) });
    }

    if (request.method === 'POST') {
      const parsed = await readBody<Partial<EditorialStudioSchedule>>(request);
      if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
      const body = parsed.data;
      if (!body.name?.trim()) return json({ ok: false, error: 'يرجى تحديد اسم الجدول.' }, 400);
      const now = new Date().toISOString();
      const sched: EditorialStudioSchedule = {
        id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: body.name.trim().slice(0, 120),
        enabled: Boolean(body.enabled ?? false),
        cadence: body.cadence || 'daily',
        intervalMinutes: Math.max(15, Number(body.intervalMinutes || 60)),
        runHourBaghdad: Math.max(0, Math.min(23, Number(body.runHourBaghdad ?? 9))),
        countPerRun: Math.max(1, Math.min(50, Number(body.countPerRun || 5))),
        dailyCap: body.dailyCap === 0 ? 0 : Math.max(0, Math.min(500, Number(body.dailyCap ?? 0))),
        domains:
          Array.isArray(body.domains) && body.domains.length > 0
            ? body.domains
            : ['philosophy', 'culture', 'history'],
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
      const parsed = await readBody<Partial<EditorialStudioSchedule> & { id?: string }>(request);
      if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
      const body = parsed.data;
      if (!body.id) return json({ ok: false, error: 'معرّف الجدول مطلوب.' }, 400);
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

    return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّرت إدارة جداول الإنتاج: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}

export async function handleEditorialStudioItemHandoffRequest(
  request: Request,
  env: StudioEnv,
  batchId: string,
  itemId: string
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (request.method !== 'POST') return json({ ok: false, error: 'طريقة الطلب غير مدعومة.' }, 405);
    const va = { userId: auth.session.userId, accessToken: auth.session.token };

    const res = await handoffSingleStudioBatchItem({
      env,
      vaultAuth: va,
      batchId,
      itemId,
    });
    if (!res.batch) {
      return json({ ok: false, error: res.error || 'الدفعة أو المادة غير موجودة.' }, 404);
    }
    return json(
      {
        ok: res.ok,
        batch: res.batch,
        item: res.item,
        error: res.error,
      },
      res.ok ? 200 : 200
    );
  } catch (err) {
    return json(
      {
        ok: false,
        error: `تعذّر نقل المادة إلى المسودات الاعتيادية: ${redactSecretsForLog(
          err instanceof Error ? err.message : 'خطأ غير متوقع'
        )}`,
      },
      500
    );
  }
}
