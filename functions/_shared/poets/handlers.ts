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

import { verifyFounderRequest, verifyStaffRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import {
  buildPoemCandidateFromPaste,
  probeAldiwanAccess,
  searchWikipediaArabicPoets,
} from './aldiwan.ts';
import { searchRealPortraits } from '../encyclopedia/portraitEngine.ts';
import {
  createPoemBatch,
  createPoetBatch,
  createPoetRecord,
  deletePoetRecord,
  getAndUpdatePoetBatch,
  getPoemBatchById,
  getPoetBatchById,
  getPublicPoetBySlug,
  inspectPoetsSchema,
  listExistingPoemsForDedup,
  listPoemBatches,
  listPoetBatches,
  listPublicPoets,
  listStaffPoets,
  relinkUnlinkedPoemsToPoets,
  savePoemDraftToArticles,
  updatePoemBatch,
  updatePoetRecord,
  type CreatePoetInput,
} from './store.ts';
import {
  classifyPoemRights,
  detectDuplicatePoem,
  detectPoemAttributionMismatch,
  matchPoetDuplicate,
  normalizePoetName,
  parseImportedPoemText,
  slugifyPoetName,
  type PoemImportBatchLogEntry,
  type PoetImportBatchLogEntry,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';
import { evaluatePoemImportGate } from '../../../src/lib/poemVerification.ts';

function evaluatePoemImportCandidate(title: string, poetName: string, rawText: string): {
  blocked: boolean;
  reason: string | null;
} {
  const gate = evaluatePoemImportGate({
    title,
    poetName,
    bodyText: rawText,
    requireBody: true,
  });
  return {
    blocked: !gate.allowed,
    reason: gate.allowed ? null : gate.reasons.join(' · '),
  };
}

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
  return json({ ok: true, poet: res.poet, poems: res.poems, publishedWorks: res.publishedWorks });
}

/* ==================== STAFF ==================== */

export async function handlePoetsSourceStatusRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const [probe, schema] = await Promise.all([
    probeAldiwanAccess('/'),
    inspectPoetsSchema(env, vaultAuth),
  ]);
  return json({
    ok: true,
    aldiwan: probe,
    schema,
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

  const body = await readJson<{ query?: string; source?: 'aldiwan' | 'wikipedia_ar' | 'auto' }>(request);
  const query = (body?.query || '').trim();
  if (!query) return json({ ok: false, error: 'يرجى إدخال اسم الشاعر للبحث.' }, 400);

  // Strictly separate sources: NEVER silently mix Wikipedia results into an aldiwan search.
  const selectedSource = body?.source === 'aldiwan' ? 'aldiwan' : 'wikipedia_ar';
  const [aldiwanProbe, wikiRes] = await Promise.all([
    selectedSource === 'aldiwan' ? probeAldiwanAccess('/') : Promise.resolve(null),
    selectedSource === 'wikipedia_ar'
      ? searchWikipediaArabicPoets(query, 6)
      : Promise.resolve({ ok: true, candidates: [] }),
  ]);

  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const existingRes = await listStaffPoets(env, vaultAuth);
  const existingPoets = existingRes.ok ? existingRes.poets : [];

  const enrichedCandidates = await Promise.all(
    (wikiRes.candidates || []).map(async (c) => {
      const dup = matchPoetDuplicate(c.fullName, existingPoets);
      let portraitUrl: string | null = null;
      let portraitThumbUrl: string | null = null;
      let portraitSourceName: string | null = null;
      let portraitSourceUrl: string | null = null;
      let portraitLicense: string | null = null;
      let portraitStatus: 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights' = 'not_found';

      try {
        const pRes = await searchRealPortraits({
          name: c.fullName,
          englishName: c.englishName,
          role: 'شاعر',
          country: c.country,
          wikiArTitle: c.fullName,
          fastOnly: true,
          limit: 1,
          env: env as Record<string, string | undefined>,
        });
        if (pRes.bestCandidate) {
          portraitUrl = pRes.bestCandidate.url;
          portraitThumbUrl = pRes.bestCandidate.thumbUrl;
          portraitSourceName = pRes.bestCandidate.sourceName;
          portraitSourceUrl = pRes.bestCandidate.originalPageUrl || null;
          portraitLicense = pRes.bestCandidate.license;
          portraitStatus =
            pRes.portraitStatus === 'existing' || pRes.portraitStatus === 'fetched'
              ? 'pending_verification'
              : pRes.portraitStatus;
        }
      } catch {
        // Keep honest not_found fallback
      }

      return {
        ...c,
        portraitUrl,
        portraitThumbUrl,
        portraitSourceName,
        portraitSourceUrl,
        portraitLicense,
        portraitStatus,
        duplicateMatch: dup.matched
          ? { exact: dup.exact, score: Number(dup.score.toFixed(2)), poet: dup.matched }
          : null,
      };
    })
  );

  return json({
    ok: true,
    query,
    selectedSource,
    aldiwanProbe,
    candidates: enrichedCandidates,
    wikipediaError: wikiRes.ok ? undefined : ('error' in wikiRes ? wikiRes.error : undefined),
    noExactMatchMessage:
      selectedSource === 'wikipedia_ar' && enrichedCandidates.length === 0 && wikiRes.ok
        ? `لم يُعثر على نتيجة مطابقة تماماً للاسم «${query}» في ويكيبيديا العربية. تم استبعاد النتائج غير المطابقة منعاً للخطأ.`
        : selectedSource === 'aldiwan' && aldiwanProbe?.accessStatus === 'blocked_by_cloudflare'
        ? aldiwanProbe.messageAr
        : undefined,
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
    rightsStatus?: string | null;
    rights_status?: string | null;
    explicitLicense?: string | null;
  }>(request);

  if (!body?.rawText?.trim()) {
    return json({ ok: false, error: 'يرجى لصق نص القصيدة للمعاينة.' }, 400);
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
    rightsStatus: body.rightsStatus || body.rights_status || 'user_supplied',
    explicitLicense: body.explicitLicense || null,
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
    const [res, schema] = await Promise.all([
      listStaffPoets(env, vaultAuth),
      inspectPoetsSchema(env, vaultAuth),
    ]);
    if (!res.ok) {
      return json(
        { ok: false, error: res.error, migrationRequired: res.migrationRequired, schema },
        res.status
      );
    }
    return json({ ok: true, poets: res.poets, schema });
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

    const rightsStatus = String(raw.rights_status || raw.rightsStatus || 'user_supplied') as RightsStatus;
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
      rights_note: typeof raw.rights_note === 'string' ? raw.rights_note : 'استيراد دفعة — مضاف كمسودة.',
      verified: false,
    });

    processed += 1;
    if (!created.ok) {
      failed += 1;
      log.unshift({ name: fullName, status: 'failed', reason: created.error, at: now });
    } else {
      existingPoets.push(created.poet);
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

/* ==================== POEM BATCH IMPORT (SAVES DRAFTS TO public.articles) ==================== */

export async function handlePoemBatchesRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const res = await listPoemBatches(env, vaultAuth);
    if (!res.ok) {
      return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, res.status);
    }
    return json({ ok: true, batches: res.batches });
  }

  if (request.method === 'POST') {
    const body = await readJson<{
      query?: string;
      source?: string;
      batchSize?: number;
      filters?: Record<string, string>;
      items?: Array<Record<string, unknown>>;
    }>(request);
    const items = Array.isArray(body?.items) ? body.items.slice(0, 200) : [];
    if (items.length === 0) {
      return json({ ok: false, error: 'قائمة القصائد للدفعة فارغة.' }, 400);
    }
    const existingPoems = await listExistingPoemsForDedup(env, vaultAuth);
    const annotated = items.map((raw) => {
      const title = String(raw.title || '').trim();
      const poetName = String(raw.poetName || raw.poet_name || 'شاعر غير محدد').trim();
      // Preserve rawText verbatim (diacritics, line breaks, and Iraqi letters گ چ ژ پ)
      const rawText = String(raw.rawText ?? raw.bodyText ?? raw.body_text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const parsed = parseImportedPoemText(rawText);
      const incomingRights =
        (typeof raw.rightsStatus === 'string' && raw.rightsStatus) ||
        (typeof raw.rights_status === 'string' && raw.rights_status) ||
        null;
      const rights = classifyPoemRights({
        era: typeof raw.era === 'string' ? raw.era : undefined,
        deathYearGregorian: typeof raw.deathYearGregorian === 'number' ? raw.deathYearGregorian : null,
        rightsStatus: incomingRights,
        explicitLicense: typeof raw.explicitLicense === 'string' ? raw.explicitLicense : null,
      });
      const dup = detectDuplicatePoem(title, poetName, parsed.versesRaw || rawText, existingPoems);
      const mismatch = detectPoemAttributionMismatch(title, poetName, existingPoems);
      const importGuard = evaluatePoemImportCandidate(title, poetName, parsed.versesRaw || rawText);
      return {
        ...raw,
        title,
        poetName,
        rawText,
        rightsStatus: rights.status,
        rights_status: rights.status,
        rightsNote: (typeof raw.rightsNote === 'string' && raw.rightsNote) || (typeof raw.rights_note === 'string' && raw.rights_note) || rights.note,
        allowFullImport: !importGuard.blocked,
        blockedByGuard: importGuard.blocked,
        guardReason: importGuard.reason,
        duplicateDetected: dup.duplicate,
        duplicateReason: dup.reason || null,
        attributionMismatch: mismatch.mismatch,
        attributionMismatchReason: mismatch.reason || null,
      };
    });

    const res = await createPoemBatch(env, vaultAuth, {
      query: (body?.query || 'دفعة استيراد قصائد').slice(0, 140),
      source: (body?.source || 'manual_paste').slice(0, 40),
      batchSize: Number(body?.batchSize || 5),
      filters: body?.filters || {},
      itemsQueue: annotated,
    });
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true, batch: res.batch }, 201);
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handlePoemBatchStepRequest(
  request: Request,
  env: AiRuntimeEnv,
  batchId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ stepSize?: number; action?: 'step' | 'pause' | 'import_item'; itemIndex?: number }>(request);
  if (body?.action === 'pause') {
    const paused = await updatePoemBatch(env, vaultAuth, batchId, { status: 'paused' });
    if (!paused.ok) return json({ ok: false, error: paused.error }, paused.status);
    return json({ ok: true, batch: paused.batch });
  }

  const batchRes = await getPoemBatchById(env, vaultAuth, batchId);
  if (!batchRes.ok) return json({ ok: false, error: batchRes.error }, batchRes.status);
  const batch = batchRes.batch;

  const existingPoems = await listExistingPoemsForDedup(env, vaultAuth);
  const poetsRes = await listStaffPoets(env, vaultAuth);
  const knownPoets = poetsRes.ok ? poetsRes.poets : [];

  const queue = Array.isArray(batch.items_queue) ? batch.items_queue : [];
  const log: PoemImportBatchLogEntry[] = Array.isArray(batch.items_log) ? [...batch.items_log] : [];
  const stepSize = Math.min(20, Math.max(1, Number(body?.stepSize || batch.batch_size || 5)));

  let cursor = Number(batch.cursor || 0);
  let processed = Number(batch.processed || 0);
  let succeeded = Number(batch.succeeded || 0);
  let skippedDuplicates = Number(batch.skipped_duplicates || 0);
  let attributionWarnings = Number(batch.attribution_warnings || 0);
  const blockedRights = 0; // Rights gate disabled — always 0
  let failed = Number(batch.failed || 0);

  // Direct single-item "تحويل إلى مسودة" action inside any batch
  if (body?.action === 'import_item') {
    const itemIndex = Number(body.itemIndex);
    if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= queue.length) {
      return json({ ok: false, error: 'معرّف العنصر غير صالح داخل الدفعة.' }, 400);
    }
    const raw = queue[itemIndex] as Record<string, unknown>;
    const title = String(raw.title || '').trim();
    const poetName = String(raw.poetName || raw.poet_name || 'شاعر غير محدد').trim();
    const rawText = String(raw.rawText ?? raw.bodyText ?? raw.body_text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const now = new Date().toISOString();

    const parsed = parseImportedPoemText(rawText);
    const guardCheck = evaluatePoemImportCandidate(title, poetName, parsed.versesRaw || rawText);
    if (guardCheck.blocked) {
      return json({ ok: false, error: guardCheck.reason || 'مرفوض بفحص جودة الشعر ومنع المواد الدخيلة.' }, 422);
    }

    const dup = detectDuplicatePoem(title, poetName, parsed.versesRaw || rawText, existingPoems);
    if (dup.duplicate) {
      return json({ ok: false, error: dup.reason || 'قصيدة مكررة.' }, 409);
    }

    const incomingRights =
      (typeof raw.rightsStatus === 'string' && raw.rightsStatus) ||
      (typeof raw.rights_status === 'string' && raw.rights_status) ||
      null;
    const rights = classifyPoemRights({
      era: typeof raw.era === 'string' ? raw.era : undefined,
      deathYearGregorian: typeof raw.deathYearGregorian === 'number' ? raw.deathYearGregorian : null,
      rightsStatus: incomingRights,
      explicitLicense: typeof raw.explicitLicense === 'string' ? raw.explicitLicense : null,
    });

    const matchedPoet = matchPoetDuplicate(poetName, knownPoets);
    const poetId = matchedPoet.matched && (matchedPoet.exact || matchedPoet.score >= 0.85) ? matchedPoet.matched.id : null;

    const saved = await savePoemDraftToArticles(env, vaultAuth, {
      title,
      poetName,
      poetId,
      bodyText: rawText,
      era: typeof raw.era === 'string' ? raw.era : undefined,
      poemType: typeof raw.poemType === 'string' ? raw.poemType : undefined,
      meter: typeof raw.meter === 'string' && raw.meter.trim() ? raw.meter.trim() : undefined,
      rhyme: typeof raw.rhyme === 'string' && raw.rhyme.trim() ? raw.rhyme.trim() : undefined,
      purpose: typeof raw.purpose === 'string' && raw.purpose.trim() ? raw.purpose.trim() : undefined,
      theme: typeof raw.theme === 'string' ? raw.theme : undefined,
      sourceName: typeof raw.sourceName === 'string' ? raw.sourceName : typeof raw.source_name === 'string' ? raw.source_name : undefined,
      sourceRef: `poem-batch:${normalizePoetName(poetName)}:${normalizePoetName(title)}`.slice(0, 140),
      sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : typeof raw.source_url === 'string' ? raw.source_url : undefined,
      rightsStatus: rights.status,
      rightsOwner: typeof raw.rightsOwner === 'string' ? raw.rightsOwner : typeof raw.rights_owner === 'string' ? raw.rights_owner : undefined,
      rightsEvidenceUrl: typeof raw.rightsEvidenceUrl === 'string' ? raw.rightsEvidenceUrl : typeof raw.rights_evidence_url === 'string' ? raw.rights_evidence_url : undefined,
      rightsNote: (typeof raw.rightsNote === 'string' && raw.rightsNote) || (typeof raw.rights_note === 'string' && raw.rights_note) || rights.note,
    });

    if (!saved.ok) {
      return json({ ok: false, error: saved.error }, saved.status);
    }

    succeeded += 1;
    const filteredLog = log.filter((entry) => !(entry.title === title && entry.poetName === poetName && entry.status === 'blocked_rights'));
    filteredLog.unshift({
      title,
      poetName,
      status: 'imported',
      reason: 'حُفظت مباشرة كمسودة داخل محرر الشعر دون قيود حقوقية.',
      articleId: saved.article.id,
      at: now,
    });

    const updatedSingle = await updatePoemBatch(env, vaultAuth, batchId, {
      succeeded,
      blocked_rights: 0,
      items_log: filteredLog.slice(0, 200),
    });
    if (!updatedSingle.ok) return json({ ok: false, error: updatedSingle.error }, updatedSingle.status);
    return json({ ok: true, batch: { ...updatedSingle.batch, blocked_rights: 0 }, article: saved.article });
  }

  const end = Math.min(queue.length, cursor + stepSize);
  for (; cursor < end; cursor++) {
    const raw = queue[cursor] as Record<string, unknown>;
    const title = String(raw.title || '').trim();
    const poetName = String(raw.poetName || raw.poet_name || 'شاعر غير محدد').trim();
    // Preserve rawText verbatim (diacritics, line breaks, Iraqi letters گ چ ژ پ)
    const rawText = String(raw.rawText ?? raw.bodyText ?? raw.body_text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const now = new Date().toISOString();

    const parsed = parseImportedPoemText(rawText);
    const guardCheck = evaluatePoemImportCandidate(title, poetName, parsed.versesRaw || rawText);
    if (guardCheck.blocked) {
      failed += 1;
      processed += 1;
      log.unshift({
        title: title || `عنصر #${cursor + 1}`,
        poetName,
        status: 'failed',
        reason: guardCheck.reason || 'مرفوض بفحص جودة الشعر ومنع المواد الدخيلة.',
        at: now,
      });
      continue;
    }

    const incomingRights =
      (typeof raw.rightsStatus === 'string' && raw.rightsStatus) ||
      (typeof raw.rights_status === 'string' && raw.rights_status) ||
      null;
    const rights = classifyPoemRights({
      era: typeof raw.era === 'string' ? raw.era : undefined,
      deathYearGregorian: typeof raw.deathYearGregorian === 'number' ? raw.deathYearGregorian : null,
      rightsStatus: incomingRights,
      explicitLicense: typeof raw.explicitLicense === 'string' ? raw.explicitLicense : null,
    });

    const mismatch = detectPoemAttributionMismatch(title, poetName, existingPoems);
    if (mismatch.mismatch) {
      attributionWarnings += 1;
      processed += 1;
      log.unshift({ title, poetName, status: 'attribution_mismatch', reason: mismatch.reason || 'اختلاف نسب القصيدة يحتاج مراجعة يدوية.', at: now });
      continue;
    }

    const dup = detectDuplicatePoem(title, poetName, parsed.versesRaw || rawText, existingPoems);
    if (dup.duplicate) {
      skippedDuplicates += 1;
      processed += 1;
      log.unshift({ title, poetName, status: 'duplicate_skipped', reason: dup.reason || 'قصيدة مكررة.', at: now });
      continue;
    }

    // Optional link to matching poet inside independent public.poets table
    const matchedPoet = matchPoetDuplicate(poetName, knownPoets);
    const poetId = matchedPoet.matched && (matchedPoet.exact || matchedPoet.score >= 0.85) ? matchedPoet.matched.id : null;

    const saved = await savePoemDraftToArticles(env, vaultAuth, {
      title,
      poetName,
      poetId,
      bodyText: rawText,
      era: typeof raw.era === 'string' ? raw.era : undefined,
      poemType: typeof raw.poemType === 'string' ? raw.poemType : undefined,
      meter: typeof raw.meter === 'string' && raw.meter.trim() ? raw.meter.trim() : undefined, // Never guess missing meter!
      rhyme: typeof raw.rhyme === 'string' && raw.rhyme.trim() ? raw.rhyme.trim() : undefined,
      purpose: typeof raw.purpose === 'string' && raw.purpose.trim() ? raw.purpose.trim() : undefined,
      theme: typeof raw.theme === 'string' ? raw.theme : undefined,
      sourceName: typeof raw.sourceName === 'string' ? raw.sourceName : typeof raw.source_name === 'string' ? raw.source_name : undefined,
      sourceRef: `poem-batch:${normalizePoetName(poetName)}:${normalizePoetName(title)}`.slice(0, 140),
      sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : typeof raw.source_url === 'string' ? raw.source_url : undefined,
      rightsStatus: rights.status,
      rightsOwner: typeof raw.rightsOwner === 'string' ? raw.rightsOwner : typeof raw.rights_owner === 'string' ? raw.rights_owner : undefined,
      rightsEvidenceUrl: typeof raw.rightsEvidenceUrl === 'string' ? raw.rightsEvidenceUrl : typeof raw.rights_evidence_url === 'string' ? raw.rights_evidence_url : undefined,
      rightsNote: (typeof raw.rightsNote === 'string' && raw.rightsNote) || (typeof raw.rights_note === 'string' && raw.rights_note) || rights.note,
    });

    processed += 1;
    if (!saved.ok) {
      failed += 1;
      log.unshift({ title, poetName, status: 'failed', reason: saved.error, at: now });
    } else {
      succeeded += 1;
      existingPoems.push({ id: saved.article.id, title: saved.article.title, poet_name: poetName, body_text: rawText, slug: saved.article.slug });
      log.unshift({
        title,
        poetName,
        status: 'imported',
        reason: 'حُفظت كمسودة كاملة داخل قسم القصائد (public.articles) جاهزة للتحرير.',
        articleId: saved.article.id,
        at: now,
      });
    }
  }

  const nextStatus = cursor >= queue.length ? 'completed' : 'running';
  const updated = await updatePoemBatch(env, vaultAuth, batchId, {
    cursor,
    processed,
    succeeded,
    skipped_duplicates: skippedDuplicates,
    attribution_warnings: attributionWarnings,
    blocked_rights: blockedRights,
    failed,
    status: nextStatus,
    items_log: log.slice(0, 200),
  });
  if (!updated.ok) return json({ ok: false, error: updated.error }, updated.status);
  return json({ ok: true, batch: { ...updated.batch, blocked_rights: 0 } });
}

export async function handleRelinkPoemsRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const res = await relinkUnlinkedPoemsToPoets(env, vaultAuth);
  if (!res.ok) return json({ ok: false, error: res.error }, res.status);
  return json(res);
}
