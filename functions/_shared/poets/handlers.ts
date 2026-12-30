/**
 * HTTP handlers for ALMASAHA's independent Poets Encyclopedia (`الشعراء`).
 *
 * Public endpoints (published poets & their published poems ONLY):
 *   - GET  /api/poets
 *   - GET  /api/poets/:slug
 *
 * Staff endpoints (verified via `verifyStaffRequest` — founder/admin/editor_in_chief/editor):
 *   - GET  /api/poets/status             (aldiwan live access probe)
 *   - POST /api/poets/search             (probe aldiwan + optional Wikipedia AR CC BY-SA search)
 *   - POST /api/poets/poems/preview      (structure & classify rights of pasted poem text)
 *   - GET/POST /api/poets/manage         (list all drafts/published / create poet)
 *   - PATCH/DELETE /api/poets/manage/:id (update / delete poet)
 *   - GET/POST /api/poets/batches        (list / create resumable import batch)
 *   - POST /api/poets/batches/:id/step   (advance batch by up to N items with dedup)
 */

import { verifyStaffRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import {
  buildPoemCandidateFromPaste,
  probeAldiwanAccess,
  searchWikipediaArabicPoets,
} from './aldiwan.ts';
import {
  createPoetBatch,
  createPoetRecord,
  deletePoetRecord,
  getAndUpdatePoetBatch,
  getPoetBatchById,
  getPublicPoetBySlug,
  listPoetBatches,
  listPublicPoets,
  listStaffPoets,
  updatePoetRecord,
  type CreatePoetInput,
} from './store.ts';
import {
  matchPoetDuplicate,
  normalizePoetName,
  slugifyPoetName,
  type PoetImportBatchLogEntry,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

/* ==================== PUBLIC ==================== */

export async function handlePublicPoetsListRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const url = new URL(request.url);
  const res = await listPublicPoets(env, {
    q: url.searchParams.get('q') || undefined,
    era: url.searchParams.get('era') || undefined,
    country: url.searchParams.get('country') || undefined,
    school: url.searchParams.get('school') || undefined,
    limit: Number(url.searchParams.get('limit') || 100),
  });
  if (!res.ok) return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, 503);
  return json({ ok: true, poets: res.poets, schemaReady: res.schemaReady });
}

export async function handlePublicPoetDetailRequest(
  _request: Request,
  env: AiRuntimeEnv,
  slug: string
): Promise<Response> {
  const res = await getPublicPoetBySlug(env, slug);
  if (!res.ok) {
    return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, res.status);
  }
  return json({ ok: true, poet: res.poet, poems: res.poems });
}

/* ==================== STAFF ==================== */

export async function handlePoetsSourceStatusRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const probe = await probeAldiwanAccess('/');
  return json({
    ok: true,
    aldiwan: probe,
    alternatives: [
      {
        id: 'wikipedia_ar',
        label: 'ويكيبيديا العربية (API رسمي)',
        license: 'CC BY-SA 4.0',
        status: 'available',
      },
      {
        id: 'manual_paste',
        label: 'الاستيراد باللصق النصي المنظّم',
        license: 'بمسؤولية التحقق التحريري والحقوقي',
        status: 'available',
      },
    ],
  });
}

export async function handlePoetsSearchRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJson<{ query?: string; source?: 'auto' | 'aldiwan' | 'wikipedia_ar' }>(request);
  const query = (body?.query || '').trim();
  if (!query) return json({ ok: false, error: 'يرجى إدخال اسم الشاعر للبحث.' }, 400);

  const source = body?.source || 'auto';
  const [aldiwanProbe, wikiRes] = await Promise.all([
    source === 'wikipedia_ar' ? Promise.resolve(null) : probeAldiwanAccess('/'),
    source === 'aldiwan' ? Promise.resolve({ ok: true, candidates: [] }) : searchWikipediaArabicPoets(query, 8),
  ]);

  // Also flag duplicates against existing DB records when DB is available
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const existingRes = await listStaffPoets(env, vaultAuth);
  const existingPoets = existingRes.ok ? existingRes.poets : [];

  const enrichedCandidates = (wikiRes.candidates || []).map((c) => {
    const dup = matchPoetDuplicate(c.fullName, existingPoets);
    return {
      ...c,
      duplicateMatch: dup.matched
        ? { exact: dup.exact, score: Number(dup.score.toFixed(2)), poet: dup.matched }
        : null,
    };
  });

  return json({
    ok: true,
    query,
    aldiwanProbe,
    candidates: enrichedCandidates,
    wikipediaError: wikiRes.ok ? undefined : ('error' in wikiRes ? wikiRes.error : undefined),
  });
}

export async function handlePoetsPoemPreviewRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJson<{
    title?: string;
    poetName?: string;
    rawText?: string;
    era?: string;
    meter?: string;
    theme?: string;
    sourceUrl?: string;
    deathYearGregorian?: number | null;
    explicitLicense?: 'public_domain' | 'open_licensed' | 'original' | 'permission_required';
  }>(request);

  if (!body?.rawText?.trim()) {
    return json({ ok: false, error: 'يرجى لصق نص القصيدة للمعاينة وتصنيف الحقوق.' }, 400);
  }

  const candidate = buildPoemCandidateFromPaste({
    title: body.title || 'قصيدة قيد المراجعة',
    poetName: body.poetName || 'شاعر غير محدد',
    rawText: body.rawText,
    era: body.era,
    meter: body.meter,
    theme: body.theme,
    sourceUrl: body.sourceUrl,
    deathYearGregorian: body.deathYearGregorian ?? null,
    explicitLicense: body.explicitLicense,
  });

  return json({ ok: true, candidate });
}

export async function handlePoetsManageListOrCreateRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const res = await listStaffPoets(env, vaultAuth);
    if (!res.ok) {
      return json(
        { ok: false, error: res.error, migrationRequired: res.migrationRequired },
        res.status
      );
    }
    return json({ ok: true, poets: res.poets });
  }

  if (request.method === 'POST') {
    const body = await readJson<CreatePoetInput & { forceDuplicate?: boolean }>(request);
    if (!body || !body.full_name?.trim()) {
      return json({ ok: false, error: 'الاسم الكامل للشاعر مطلوب.' }, 400);
    }

    // Check duplicates honestly before creating
    const existingRes = await listStaffPoets(env, vaultAuth);
    if (existingRes.ok && !body.forceDuplicate) {
      const dup = matchPoetDuplicate(body.full_name, existingRes.poets);
      if (dup.matched && (dup.exact || dup.score >= 0.85)) {
        return json(
          {
            ok: false,
            error: `تم رصد شاعر مشابه مسجّل مسبقاً: "${dup.matched.full_name}". تأكد من عدم التكرار قبل الإضافة.`,
            duplicateMatch: { exact: dup.exact, score: Number(dup.score.toFixed(2)), poet: dup.matched },
          },
          409
        );
      }
    }

    // Never allow auto-publishing unverified imported drafts silently
    const created = await createPoetRecord(env, vaultAuth, body);
    if (!created.ok) return json({ ok: false, error: created.error }, created.status);
    return json({ ok: true, poet: created.poet }, 201);
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handlePoetsManageItemRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'PATCH' || request.method === 'PUT') {
    const body = await readJson<Partial<CreatePoetInput>>(request);
    if (!body) return json({ ok: false, error: 'بيانات التحديث غير صالحة.' }, 400);
    const res = await updatePoetRecord(env, vaultAuth, id, body);
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true, poet: res.poet });
  }

  if (request.method === 'DELETE') {
    const res = await deletePoetRecord(env, vaultAuth, id);
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handlePoetsBatchesRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const res = await listPoetBatches(env, vaultAuth);
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true, batches: res.batches });
  }

  if (request.method === 'POST') {
    const body = await readJson<{
      query?: string;
      source?: string;
      items?: Array<Record<string, unknown>>;
    }>(request);
    const items = Array.isArray(body?.items) ? body.items.slice(0, 200) : [];
    if (items.length === 0) {
      return json({ ok: false, error: 'قائمة الشعراء للدفعة فارغة.' }, 400);
    }
    const res = await createPoetBatch(env, vaultAuth, {
      query: (body?.query || 'استيراد دفعة شعراء').slice(0, 120),
      source: (body?.source || 'manual_json').slice(0, 40),
      itemsQueue: items,
    });
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true, batch: res.batch }, 201);
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handlePoetsBatchStepRequest(
  request: Request,
  env: AiRuntimeEnv,
  batchId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ stepSize?: number; action?: 'step' | 'pause' }>(request);
  if (body?.action === 'pause') {
    const paused = await getAndUpdatePoetBatch(env, vaultAuth, batchId, { status: 'paused' });
    if (!paused.ok) return json({ ok: false, error: paused.error }, paused.status);
    return json({ ok: true, batch: paused.batch });
  }

  const batchRes = await getPoetBatchById(env, vaultAuth, batchId);
  if (!batchRes.ok) return json({ ok: false, error: batchRes.error }, batchRes.status);
  const batch = batchRes.batch;

  const existingRes = await listStaffPoets(env, vaultAuth);
  const existingPoets = existingRes.ok ? [...existingRes.poets] : [];

  const queue = Array.isArray(batch.items_queue) ? batch.items_queue : [];
  const log: PoetImportBatchLogEntry[] = Array.isArray(batch.items_log) ? [...batch.items_log] : [];
  const stepSize = Math.min(10, Math.max(1, Number(body?.stepSize || 5)));

  let cursor = Number(batch.cursor || 0);
  let processed = Number(batch.processed || 0);
  let succeeded = Number(batch.succeeded || 0);
  let skipped = Number(batch.skipped_duplicates || 0);
  let needsReview = Number(batch.needs_review || 0);
  let failed = Number(batch.failed || 0);

  const end = Math.min(queue.length, cursor + stepSize);
  for (; cursor < end; cursor++) {
    const raw = queue[cursor] as Record<string, unknown>;
    const fullName = String(raw.full_name || raw.fullName || raw.name || '').trim();
    const now = new Date().toISOString();

    if (!fullName) {
      failed += 1;
      processed += 1;
      log.unshift({ name: `عنصر #${cursor + 1}`, status: 'failed', reason: 'الاسم الكامل مفقود.', at: now });
      continue;
    }

    const dup = matchPoetDuplicate(fullName, existingPoets);
    if (dup.matched && (dup.exact || dup.score >= 0.85)) {
      skipped += 1;
      processed += 1;
      log.unshift({
        name: fullName,
        status: 'duplicate_skipped',
        reason: `مطابق للشاعر المسجّل: ${dup.matched.full_name}`,
        poetId: dup.matched.id,
        at: now,
      });
      continue;
    }

    const rightsStatus = String(raw.rights_status || raw.rightsStatus || 'needs_review') as RightsStatus;
    const slug = String(raw.slug || '').trim() || `${slugifyPoetName(fullName)}-${cursor + 1}`;
    const created = await createPoetRecord(env, vaultAuth, {
      full_name: fullName,
      slug,
      short_bio: String(raw.short_bio || raw.shortBio || ''),
      literary_biography: String(raw.literary_biography || raw.literaryBiography || ''),
      era: String(raw.era || 'غير محدد'),
      country: String(raw.country || 'غير محدد'),
      birth_info: String(raw.birth_info || raw.birthInfo || ''),
      death_info: String(raw.death_info || raw.deathInfo || ''),
      poetic_school: String(raw.poetic_school || raw.poeticSchool || ''),
      notable_works: Array.isArray(raw.notable_works) ? (raw.notable_works as string[]) : [],
      status: 'draft', // Always enter as draft for editorial review
      source_name: String(raw.source_name || raw.source || batch.source || 'batch_import'),
      source_url: typeof raw.source_url === 'string' ? raw.source_url : null,
      source_ref: typeof raw.source_ref === 'string' ? raw.source_ref : normalizePoetName(fullName),
      rights_status: rightsStatus,
      rights_note: typeof raw.rights_note === 'string' ? raw.rights_note : 'استيراد دفعة — بانتظار المراجعة التحريرية.',
      verified: false,
    });

    processed += 1;
    if (!created.ok) {
      failed += 1;
      log.unshift({ name: fullName, status: 'failed', reason: created.error, at: now });
    } else {
      existingPoets.push(created.poet);
      if (rightsStatus === 'needs_review' || rightsStatus === 'permission_required') {
        needsReview += 1;
        log.unshift({
          name: fullName,
          status: 'needs_review',
          reason: 'أُضيف كمسودة وتحتاج حقوقه/بياناته إلى مراجعة.',
          poetId: created.poet.id,
          at: now,
        });
      } else {
        succeeded += 1;
        log.unshift({
          name: fullName,
          status: 'imported',
          reason: 'أُضيف كمسودة في موسوعة الشعراء.',
          poetId: created.poet.id,
          at: now,
        });
      }
    }
  }

  const nextStatus = cursor >= queue.length ? 'completed' : 'running';
  const updated = await getAndUpdatePoetBatch(env, vaultAuth, batchId, {
    cursor,
    processed,
    succeeded,
    skipped_duplicates: skipped,
    needs_review: needsReview,
    failed,
    status: nextStatus,
    items_log: log.slice(0, 200),
  });
  if (!updated.ok) return json({ ok: false, error: updated.error }, updated.status);
  return json({ ok: true, batch: updated.batch });
}
