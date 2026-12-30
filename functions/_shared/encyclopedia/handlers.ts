/**
 * HTTP handlers for ALMASAHA's unified Figures Encyclopedia (`الشخصيات`),
 * bulk auto-discovery/import, manual smart search, unified poet <-> figure
 * identity linking, and Smart Real-Image Portrait Engine.
 *
 * Security:
 *   - Public endpoints return `status = 'published'` records ONLY.
 *   - All admin/staff mutation, discovery, import, job, and portrait endpoints
 *     enforce `verifyStaffRequest` strictly server-side.
 *   - Portrait imports reuse SSRF-guarded, magic-byte-verified Supabase Storage
 *     uploads with SHA-256 deduplication.
 */

import { verifyStaffRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import {
  createPoetRecord,
  listStaffPoets,
  updatePoetRecord,
} from '../poets/store.ts';
import {
  matchUnifiedPerson,
  slugifyFigureName,
  type DiscoveredEncyclopediaCandidate,
  type EncyclopediaJobLogEntry,
  type EncyclopediaJobType,
  type FigureCategoryId,
  type FigureOriginScope,
  type PortraitCandidate,
} from '../../../src/lib/figuresConfig.ts';
import { slugifyPoetName } from '../../../src/lib/poetsConfig.ts';
import { discoverEncyclopediaCandidates, searchEncyclopediaByName } from './discovery.ts';
import {
  autoAttachPortraitForEntity,
  checkPortraitHealth,
  fetchAndPersistPortrait,
  searchRealPortraits,
} from './portraitEngine.ts';
import {
  computeEncyclopediaStats,
  createEncyclopediaJob,
  createFigureRecord,
  deleteFigureRecord,
  getEncyclopediaJobById,
  getPublicFigureBySlug,
  inspectEncyclopediaSchema,
  listEncyclopediaJobs,
  listPublicFigures,
  listStaffFigures,
  reconcileUnifiedPoetFigureLinks,
  updateEncyclopediaJob,
  updateFigureRecord,
  type CreateFigureInput,
} from './store.ts';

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

/* ==================== PUBLIC FIGURES ==================== */

export async function handlePublicFiguresListRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const url = new URL(request.url);
  const res = await listPublicFigures(env, {
    q: url.searchParams.get('q') || undefined,
    scope: url.searchParams.get('scope') || undefined,
    category: url.searchParams.get('category') || undefined,
    country: url.searchParams.get('country') || undefined,
    period: url.searchParams.get('period') || undefined,
    sort: url.searchParams.get('sort') === 'recent' ? 'recent' : 'alpha',
    limit: Number(url.searchParams.get('limit') || 120),
  });
  if (!res.ok) return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, 503);
  return json({ ok: true, figures: res.figures, schemaReady: res.schemaReady });
}

export async function handlePublicFigureDetailRequest(
  _request: Request,
  env: AiRuntimeEnv,
  slug: string
): Promise<Response> {
  const res = await getPublicFigureBySlug(env, slug);
  if (!res.ok) {
    return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, res.status);
  }
  return json({
    ok: true,
    figure: res.figure,
    articles: res.articles,
    poems: res.poems,
    linkedPoet: res.linkedPoet,
  });
}

/* ==================== STAFF STATS & CRUD ==================== */

export async function handleEncyclopediaStatsRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const [stats, schema] = await Promise.all([
    computeEncyclopediaStats(env, vaultAuth),
    inspectEncyclopediaSchema(env, vaultAuth),
  ]);
  return json({ ok: true, stats, schema });
}

export async function handleFiguresManageListOrCreateRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const [res, schema] = await Promise.all([
      listStaffFigures(env, vaultAuth),
      inspectEncyclopediaSchema(env, vaultAuth),
    ]);
    if (!res.ok) {
      return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired, schema }, res.status);
    }
    return json({ ok: true, figures: res.figures, schema });
  }

  if (request.method === 'POST') {
    const body = await readJson<CreateFigureInput & { forceDuplicate?: boolean }>(request);
    if (!body || !body.full_name?.trim()) {
      return json({ ok: false, error: 'الاسم الكامل للشخصية مطلوب.' }, 400);
    }

    const existingRes = await listStaffFigures(env, vaultAuth);
    if (existingRes.ok && !body.forceDuplicate) {
      const dup = matchUnifiedPerson(
        {
          fullName: body.full_name,
          englishName: body.english_name,
          aliases: body.aliases,
          birthInfo: body.birth_info,
          deathInfo: body.death_info,
        },
        existingRes.figures
      );
      if (dup.matched && (dup.exact || dup.score >= 0.88)) {
        return json(
          {
            ok: false,
            error: `تم رصد شخصية مشابهة مسجّلة مسبقاً: «${dup.matched.full_name}». تأكد من عدم التكرار قبل الإضافة.`,
            duplicateMatch: { exact: dup.exact, score: dup.score, figure: dup.matched },
          },
          409
        );
      }
    }

    // Check if this figure already matches a poet profile to avoid duplicating identity
    let linkedPoetId = body.poet_id || null;
    if (!linkedPoetId) {
      const poetsRes = await listStaffPoets(env, vaultAuth);
      if (poetsRes.ok) {
        const pMatch = matchUnifiedPerson(
          {
            fullName: body.full_name,
            englishName: body.english_name,
            aliases: body.aliases,
            birthInfo: body.birth_info,
            deathInfo: body.death_info,
          },
          poetsRes.poets.map((p) => ({
            id: p.id,
            full_name: p.full_name,
            english_name: p.english_name,
            aliases: p.aliases,
            birth_info: p.birth_info,
            death_info: p.death_info,
            slug: p.slug,
          }))
        );
        if (pMatch.matched && (pMatch.exact || pMatch.score >= 0.9)) {
          linkedPoetId = pMatch.matched.id;
        }
      }
    }

    const created = await createFigureRecord(env, vaultAuth, {
      ...body,
      poet_id: linkedPoetId,
    });
    if (!created.ok) return json({ ok: false, error: created.error }, created.status);

    if (linkedPoetId) {
      await updatePoetRecord(env, vaultAuth, linkedPoetId, {
        figure_id: created.figure.id,
      }).catch(() => null);
    }

    return json({ ok: true, figure: created.figure, linkedToExistingPoet: Boolean(linkedPoetId) }, 201);
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleFiguresManageItemRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'PATCH' || request.method === 'PUT') {
    const body = await readJson<Partial<CreateFigureInput>>(request);
    if (!body) return json({ ok: false, error: 'بيانات التحديث غير صالحة.' }, 400);
    const res = await updateFigureRecord(env, vaultAuth, id, body);
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true, figure: res.figure });
  }

  if (request.method === 'DELETE') {
    const res = await deleteFigureRecord(env, vaultAuth, id);
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

/* ==================== DISCOVERY & SMART SEARCH ==================== */

export async function handleEncyclopediaDiscoverRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJson<{
    entityType?: 'poet' | 'figure';
    originScope?: FigureOriginScope;
    category?: FigureCategoryId | 'all';
    limit?: number;
    offset?: number;
  }>(request);

  const entityType = body?.entityType === 'poet' ? 'poet' : 'figure';
  const originScope: FigureOriginScope =
    body?.originScope === 'arab' || body?.originScope === 'global' ? body.originScope : 'iraqi';

  const disc = await discoverEncyclopediaCandidates({
    entityType,
    originScope,
    category: body?.category || 'all',
    limit: Number(body?.limit || 20),
    offset: Number(body?.offset || 0),
  });

  // Annotate duplicates honestly if Supabase is accessible
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const [poetsRes, figsRes] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    listStaffFigures(env, vaultAuth),
  ]);
  const existingPoets = poetsRes.ok ? poetsRes.poets : [];
  const existingFigures = figsRes.ok ? figsRes.figures : [];

  const annotated = disc.candidates.map((c) => {
    const figMatch = matchUnifiedPerson(c, existingFigures);
    if (figMatch.matched) {
      return {
        ...c,
        duplicateMatch: {
          exact: figMatch.exact,
          score: figMatch.score,
          entityType: 'figure' as const,
          id: figMatch.matched.id,
          fullName: figMatch.matched.full_name,
          slug: figMatch.matched.slug,
        },
      };
    }
    const poetMatch = matchUnifiedPerson(
      c,
      existingPoets.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        english_name: p.english_name,
        aliases: p.aliases,
        birth_info: p.birth_info,
        death_info: p.death_info,
        slug: p.slug,
      }))
    );
    if (poetMatch.matched) {
      return {
        ...c,
        duplicateMatch: {
          exact: poetMatch.exact,
          score: poetMatch.score,
          entityType: 'poet' as const,
          id: poetMatch.matched.id,
          fullName: poetMatch.matched.full_name,
          slug: poetMatch.matched.slug,
        },
      };
    }
    return c;
  });

  return json({
    ok: disc.ok,
    sourceUsed: disc.sourceUsed,
    candidates: annotated,
    warnings: disc.warnings,
  });
}

export async function handleEncyclopediaSearchRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJson<{
    query?: string;
    entityType?: 'poet' | 'figure';
    limit?: number;
    withPortraits?: boolean;
  }>(request);

  const query = (body?.query || '').trim();
  if (!query) return json({ ok: false, error: 'يرجى إدخال اسم الشاعر أو الشخصية.' }, 400);

  const entityType = body?.entityType === 'poet' ? 'poet' : 'figure';
  const res = await searchEncyclopediaByName({
    query,
    entityType,
    limit: Number(body?.limit || 6),
    withPortraits: body?.withPortraits !== false,
    env,
  });

  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const [poetsRes, figsRes] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    listStaffFigures(env, vaultAuth),
  ]);
  const existingPoets = poetsRes.ok ? poetsRes.poets : [];
  const existingFigures = figsRes.ok ? figsRes.figures : [];

  const annotated = res.candidates.map((c) => {
    const fm = matchUnifiedPerson(c, existingFigures);
    if (fm.matched) {
      return {
        ...c,
        duplicateMatch: { exact: fm.exact, score: fm.score, entityType: 'figure' as const, id: fm.matched.id, fullName: fm.matched.full_name, slug: fm.matched.slug },
      };
    }
    const pm = matchUnifiedPerson(c, existingPoets.map((p) => ({ id: p.id, full_name: p.full_name, english_name: p.english_name, aliases: p.aliases, birth_info: p.birth_info, death_info: p.death_info, slug: p.slug })));
    if (pm.matched) {
      return {
        ...c,
        duplicateMatch: { exact: pm.exact, score: pm.score, entityType: 'poet' as const, id: pm.matched.id, fullName: pm.matched.full_name, slug: pm.matched.slug },
      };
    }
    return c;
  });

  return json({ ok: res.ok, query, entityType, candidates: annotated, warnings: res.warnings });
}

export async function handleEncyclopediaImportOneRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    candidate?: DiscoveredEncyclopediaCandidate;
    fetchPortrait?: boolean;
    publishIfVerified?: boolean;
  }>(request);

  const c = body?.candidate;
  if (!c || !c.fullName?.trim()) {
    return json({ ok: false, error: 'بيانات المرشّح للاستيراد غير مكتملة.' }, 400);
  }

  // Only auto-publish if explicitly requested AND confidence + rights criteria are met
  const canAutoPublish = Boolean(
    body?.publishIfVerified &&
      c.confidenceScore >= 85 &&
      (c.rightsStatus === 'public_domain' || c.rightsStatus === 'open_licensed')
  );
  const targetStatus = canAutoPublish ? 'published' : 'draft';

  // Persist portrait if requested & candidate has an eligible open portrait
  let portraitUrl: string | null = null;
  let portraitStatus = c.portraitStatus || 'not_found';
  let portraitSourceName: string | null = null;
  let portraitSourceUrl: string | null = null;
  let portraitLicense: string | null = null;
  let portraitLibraryId: string | null = null;
  let portraitMessage = '';

  if (body?.fetchPortrait !== false) {
    const pRes = c.portraitCandidate
      ? await fetchAndPersistPortrait({
          candidate: c.portraitCandidate,
          subjectType: c.entityType,
          subjectName: c.fullName,
          env,
          vaultAuth,
        })
      : await autoAttachPortraitForEntity({
          name: c.fullName,
          englishName: c.englishName,
          role: c.primaryRole,
          country: c.nationality,
          subjectType: c.entityType,
          env,
          vaultAuth,
        });
    portraitUrl = pRes.portraitUrl;
    portraitStatus = pRes.portraitStatus;
    portraitSourceName = pRes.portraitSourceName;
    portraitSourceUrl = pRes.portraitSourceUrl;
    portraitLicense = pRes.portraitLicense;
    portraitLibraryId = pRes.portraitLibraryId;
    portraitMessage = pRes.messageAr;
  }

  if (c.entityType === 'poet') {
    const created = await createPoetRecord(env, vaultAuth, {
      full_name: c.fullName,
      english_name: c.englishName,
      slug: `${slugifyPoetName(c.fullName)}-${Date.now().toString(36).slice(-4)}`,
      short_bio: c.shortBio,
      literary_biography: c.biography,
      era: c.era || 'غير محدد',
      country: c.nationality || 'غير محدد',
      birth_info: c.birthInfo,
      death_info: c.deathInfo,
      poetic_school: c.poeticSchool || '',
      notable_works: (c.works || []).map((w) => w.title),
      extra_info: {
        ...(c.wikidataId ? { wikidataId: c.wikidataId } : {}),
        ...(c.aliases?.length ? { aliases: c.aliases.join('، ') } : {}),
        portraitStatus,
      },
      avatar_url: portraitUrl,
      origin_scope: c.originScope,
      portrait_status: portraitStatus,
      portrait_source_name: portraitSourceName,
      portrait_source_url: portraitSourceUrl,
      portrait_license: portraitLicense,
      portrait_library_id: portraitLibraryId,
      last_synced_at: new Date().toISOString(),
      status: targetStatus,
      source_name: c.sourceLabel,
      source_url: c.sourceUrl || null,
      source_ref: c.sourceRef,
      rights_status: c.rightsStatus,
      rights_note: c.rightsNote,
      verified: canAutoPublish,
    });
    if (!created.ok) return json({ ok: false, error: created.error, portraitMessage }, created.status);

    // Also link if matching figure exists
    await reconcileUnifiedPoetFigureLinks(env, vaultAuth).catch(() => null);
    return json({ ok: true, entityType: 'poet', record: created.poet, portraitStatus, portraitMessage }, 201);
  }

  // Create Figure (auto-links to existing poet if matched!)
  const poetsRes = await listStaffPoets(env, vaultAuth);
  let matchedPoetId: string | null = null;
  if (poetsRes.ok) {
    const pm = matchUnifiedPerson(
      c,
      poetsRes.poets.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        english_name: p.english_name,
        aliases: p.aliases,
        birth_info: p.birth_info,
        death_info: p.death_info,
        slug: p.slug,
      }))
    );
    if (pm.matched && (pm.exact || pm.score >= 0.9)) matchedPoetId = pm.matched.id;
  }

  const created = await createFigureRecord(env, vaultAuth, {
    full_name: c.fullName,
    english_name: c.englishName,
    aliases: c.aliases,
    slug: `${slugifyFigureName(c.fullName)}-${Date.now().toString(36).slice(-4)}`,
    origin_scope: c.originScope,
    categories: c.categories,
    primary_role: c.primaryRole,
    nationality: c.nationality,
    birth_place: c.birthPlace,
    birth_info: c.birthInfo,
    death_info: c.deathInfo,
    short_bio: c.shortBio,
    biography: c.biography,
    works: c.works,
    awards: c.awards,
    references_list: c.references,
    avatar_url: portraitUrl,
    portrait_status: portraitStatus,
    portrait_source_name: portraitSourceName,
    portrait_source_url: portraitSourceUrl,
    portrait_license: portraitLicense,
    portrait_library_id: portraitLibraryId,
    poet_id: matchedPoetId,
    status: targetStatus,
    source_name: c.sourceLabel,
    source_url: c.sourceUrl || null,
    source_ref: c.sourceRef,
    rights_status: c.rightsStatus,
    rights_note: c.rightsNote,
    confidence_score: c.confidenceScore,
    verified: canAutoPublish,
    last_synced_at: new Date().toISOString(),
  });
  if (!created.ok) return json({ ok: false, error: created.error, portraitMessage }, created.status);

  if (matchedPoetId) {
    await updatePoetRecord(env, vaultAuth, matchedPoetId, {
      figure_id: created.figure.id,
    }).catch(() => null);
  }

  return json({ ok: true, entityType: 'figure', record: created.figure, portraitStatus, portraitMessage, linkedToExistingPoet: Boolean(matchedPoetId) }, 201);
}

/* ==================== SMART PORTRAIT ENGINE ENDPOINTS ==================== */

export async function handlePortraitSearchRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJson<{
    name?: string;
    englishName?: string;
    role?: string;
    country?: string;
    excludeUrls?: string[];
    limit?: number;
  }>(request);

  if (!body?.name?.trim() && !body?.englishName?.trim()) {
    return json({ ok: false, error: 'يرجى إدخال الاسم للبحث عن صورة حقيقية.' }, 400);
  }

  const res = await searchRealPortraits({
    name: body.name || '',
    englishName: body.englishName,
    role: body.role,
    country: body.country,
    excludeUrls: body.excludeUrls,
    limit: Number(body.limit || 8),
    env,
  });

  return json(res);
}

export async function handlePortraitImportRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    candidate?: PortraitCandidate;
    subjectType?: 'poet' | 'figure';
    subjectId?: string;
    subjectName?: string;
    attachToRecord?: boolean;
  }>(request);

  if (!body?.candidate || !body.subjectName?.trim()) {
    return json({ ok: false, error: 'بيانات الصورة والاسم مطلوبة.' }, 400);
  }

  const subjectType = body.subjectType === 'poet' ? 'poet' : 'figure';
  const res = await fetchAndPersistPortrait({
    candidate: body.candidate,
    subjectType,
    subjectId: body.subjectId,
    subjectName: body.subjectName,
    env,
    vaultAuth,
  });

  // Persist link onto the target profile if requested and saved cleanly
  if (body.attachToRecord && body.subjectId && res.ok && res.portraitUrl) {
    if (subjectType === 'figure') {
      await updateFigureRecord(env, vaultAuth, body.subjectId, {
        avatar_url: res.portraitUrl,
        portrait_status: res.portraitStatus,
        portrait_source_name: res.portraitSourceName,
        portrait_source_url: res.portraitSourceUrl,
        portrait_license: res.portraitLicense,
        portrait_library_id: res.portraitLibraryId,
      }).catch(() => null);
    } else {
      await updatePoetRecord(env, vaultAuth, body.subjectId, {
        avatar_url: res.portraitUrl,
        portrait_status: res.portraitStatus,
        portrait_source_name: res.portraitSourceName,
        portrait_source_url: res.portraitSourceUrl,
        portrait_license: res.portraitLicense,
        portrait_library_id: res.portraitLibraryId,
      }).catch(() => null);
    }
  }

  return json(res, res.ok ? 200 : 422);
}

/* ==================== RESUMABLE BULK JOBS ==================== */

export async function handleEncyclopediaJobsRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const res = await listEncyclopediaJobs(env, vaultAuth);
    if (!res.ok) return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, res.status);
    return json({ ok: true, jobs: res.jobs });
  }

  if (request.method === 'POST') {
    const body = await readJson<{
      jobType?: EncyclopediaJobType;
      entityType?: 'poet' | 'figure' | 'both';
      originScope?: 'all' | FigureOriginScope;
      categoryFilter?: string;
      query?: string;
      autoFetchPortraits?: boolean;
      autoPublishVerified?: boolean;
      batchSize?: number;
      items?: Array<Record<string, unknown>>;
      discoverLimit?: number;
      scheduleEnabled?: boolean;
      intervalHours?: number;
    }>(request);

    const jobType: EncyclopediaJobType = body?.jobType || 'discover_import';
    const entityType = body?.entityType || 'figure';
    const originScope = body?.originScope || 'iraqi';
    let queue: Array<Record<string, unknown>> = Array.isArray(body?.items) ? body!.items.slice(0, 200) : [];

    // Populate queue automatically according to job type when not explicitly passed
    if (queue.length === 0 && jobType === 'discover_import') {
      const disc = await discoverEncyclopediaCandidates({
        entityType: entityType === 'poet' ? 'poet' : 'figure',
        originScope: originScope === 'all' ? 'iraqi' : originScope,
        category: (body?.categoryFilter as FigureCategoryId | 'all') || 'all',
        limit: Math.max(5, Math.min(40, Number(body?.discoverLimit || 20))),
      });
      if (!disc.ok || disc.candidates.length === 0) {
        return json({ ok: false, error: disc.warnings[0] || 'لم يُعثر على عناصر جديدة للاستيراد.' }, 422);
      }
      queue = disc.candidates as unknown as Array<Record<string, unknown>>;
    } else if (queue.length === 0 && jobType === 'portrait_backfill') {
      const [poetsRes, figsRes] = await Promise.all([
        entityType === 'figure' ? Promise.resolve({ ok: true as const, poets: [] }) : listStaffPoets(env, vaultAuth),
        entityType === 'poet' ? Promise.resolve({ ok: true as const, figures: [] }) : listStaffFigures(env, vaultAuth),
      ]);
      const targets: Array<Record<string, unknown>> = [];
      if (figsRes.ok) {
        for (const f of figsRes.figures) {
          if (!f.avatar_url || f.portrait_status === 'not_found' || f.portrait_status === 'needs_review') {
            targets.push({
              mode: 'portrait_repair',
              entityType: 'figure',
              id: f.id,
              fullName: f.full_name,
              englishName: f.english_name,
              role: f.primary_role,
              country: f.nationality,
              currentUrl: f.avatar_url,
            });
          } else {
            // Queue existing portraits for broken-link check too
            targets.push({
              mode: 'portrait_check',
              entityType: 'figure',
              id: f.id,
              fullName: f.full_name,
              englishName: f.english_name,
              role: f.primary_role,
              country: f.nationality,
              currentUrl: f.avatar_url,
            });
          }
        }
      }
      if (poetsRes.ok) {
        for (const p of poetsRes.poets) {
          targets.push({
            mode: !p.avatar_url ? 'portrait_repair' : 'portrait_check',
            entityType: 'poet',
            id: p.id,
            fullName: p.full_name,
            englishName: p.english_name,
            role: 'شاعر',
            country: p.country,
            currentUrl: p.avatar_url,
          });
        }
      }
      queue = targets.slice(0, 200);
    } else if (queue.length === 0 && jobType === 'link_reconcile') {
      const rec = await reconcileUnifiedPoetFigureLinks(env, vaultAuth);
      return json({ ok: rec.ok, reconcile: rec });
    }

    const created = await createEncyclopediaJob(env, vaultAuth, {
      job_type: jobType,
      entity_type: entityType,
      origin_scope: originScope,
      category_filter: body?.categoryFilter || 'all',
      query: body?.query || `${jobType}:${entityType}:${originScope}`,
      auto_fetch_portraits: body?.autoFetchPortraits !== false,
      auto_publish_verified: Boolean(body?.autoPublishVerified),
      batch_size: Number(body?.batchSize || 4),
      items_queue: queue,
      schedule_enabled: body?.scheduleEnabled,
      interval_hours: body?.intervalHours,
    });
    if (!created.ok) return json({ ok: false, error: created.error }, created.status);
    return json({ ok: true, job: created.job }, 201);
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleEncyclopediaJobStepRequest(
  request: Request,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv,
  jobId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    action?: 'step' | 'pause' | 'resume' | 'retry_failed';
    stepSize?: number;
  }>(request);

  if (body?.action === 'pause') {
    const res = await updateEncyclopediaJob(env, vaultAuth, jobId, { status: 'paused' });
    if (!res.ok) return json({ ok: false, error: res.error }, res.status);
    return json({ ok: true, job: res.job });
  }

  const jobRes = await getEncyclopediaJobById(env, vaultAuth, jobId);
  if (!jobRes.ok) return json({ ok: false, error: jobRes.error }, jobRes.status);
  const job = jobRes.job;

  if (body?.action === 'retry_failed') {
    const retryItems = Array.isArray(job.error_items) ? job.error_items : [];
    if (retryItems.length === 0) {
      return json({ ok: true, job, message: 'لا توجد عناصر فاشلة لإعادة معالجتها.' });
    }
    const nextQueue = [...job.items_queue, ...retryItems];
    const updated = await updateEncyclopediaJob(env, vaultAuth, jobId, {
      items_queue: nextQueue,
      total: nextQueue.length,
      error_items: [],
      status: 'pending',
    });
    if (!updated.ok) return json({ ok: false, error: updated.error }, updated.status);
    return json({ ok: true, job: updated.job });
  }

  const queue = Array.isArray(job.items_queue) ? job.items_queue : [];
  const log: EncyclopediaJobLogEntry[] = Array.isArray(job.items_log) ? [...job.items_log] : [];
  const errorItems: Array<Record<string, unknown>> = Array.isArray(job.error_items) ? [...job.error_items] : [];
  const stepSize = Math.max(1, Math.min(8, Number(body?.stepSize || job.batch_size || 4)));

  let cursor = Number(job.cursor || 0);
  let processed = Number(job.processed || 0);
  let imported = Number(job.imported || 0);
  let updatedCount = Number(job.updated || 0);
  let skipped = Number(job.skipped_duplicates || 0);
  let needsReview = Number(job.needs_review || 0);
  let imagesFetched = Number(job.images_fetched || 0);
  let imagesFailed = Number(job.images_failed || 0);
  let failed = Number(job.failed || 0);

  const [poetsRes, figsRes] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    listStaffFigures(env, vaultAuth),
  ]);
  const existingPoets = poetsRes.ok ? [...poetsRes.poets] : [];
  const existingFigures = figsRes.ok ? [...figsRes.figures] : [];

  const end = Math.min(queue.length, cursor + stepSize);
  for (; cursor < end; cursor++) {
    const raw = queue[cursor] as Record<string, unknown>;
    const now = new Date().toISOString();

    if (job.job_type === 'portrait_backfill') {
      const entityType = raw.entityType === 'poet' ? 'poet' : 'figure';
      const id = String(raw.id || '');
      const fullName = String(raw.fullName || '');
      const currentUrl = typeof raw.currentUrl === 'string' ? raw.currentUrl : '';
      const mode = String(raw.mode || 'portrait_repair');

      processed += 1;
      if (!id || !fullName) {
        failed += 1;
        continue;
      }

      // If checking an existing portrait, skip re-downloading when URL is healthy
      if (mode === 'portrait_check' && currentUrl) {
        const health = await checkPortraitHealth(currentUrl);
        if (health.healthy) {
          skipped += 1;
          log.unshift({
            name: fullName,
            entityType,
            status: 'duplicate_skipped',
            reason: 'الصورة الحالية صالحة وتعمل بشكل سليم — لم تتم إعادة معالجتها.',
            recordId: id,
            at: now,
          });
          continue;
        }
      }

      const pRes = await autoAttachPortraitForEntity({
        name: fullName,
        englishName: typeof raw.englishName === 'string' ? raw.englishName : undefined,
        role: typeof raw.role === 'string' ? raw.role : undefined,
        country: typeof raw.country === 'string' ? raw.country : undefined,
        subjectType: entityType,
        subjectId: id,
        env,
        vaultAuth,
      });

      if (pRes.ok && pRes.portraitUrl) {
        if (entityType === 'figure') {
          await updateFigureRecord(env, vaultAuth, id, {
            avatar_url: pRes.portraitUrl,
            portrait_status: pRes.portraitStatus,
            portrait_source_name: pRes.portraitSourceName,
            portrait_source_url: pRes.portraitSourceUrl,
            portrait_license: pRes.portraitLicense,
            portrait_library_id: pRes.portraitLibraryId,
          });
        } else {
          await updatePoetRecord(env, vaultAuth, id, {
            avatar_url: pRes.portraitUrl,
            portrait_status: pRes.portraitStatus,
            portrait_source_name: pRes.portraitSourceName,
            portrait_source_url: pRes.portraitSourceUrl,
            portrait_license: pRes.portraitLicense,
            portrait_library_id: pRes.portraitLibraryId,
          });
        }
        imagesFetched += 1;
        updatedCount += 1;
        log.unshift({ name: fullName, entityType, status: 'portrait_fetched', reason: pRes.messageAr, recordId: id, portraitStatus: pRes.portraitStatus, at: now });
      } else {
        imagesFailed += 1;
        if (entityType === 'figure') {
          await updateFigureRecord(env, vaultAuth, id, {
            portrait_status: pRes.portraitStatus,
            portrait_source_name: pRes.portraitSourceName,
            portrait_source_url: pRes.portraitSourceUrl,
            portrait_license: pRes.portraitLicense,
          });
        } else {
          await updatePoetRecord(env, vaultAuth, id, {
            portrait_status: pRes.portraitStatus,
            portrait_source_name: pRes.portraitSourceName,
            portrait_source_url: pRes.portraitSourceUrl,
            portrait_license: pRes.portraitLicense,
          }).catch(() => null);
        }
        log.unshift({ name: fullName, entityType, status: 'portrait_failed', reason: pRes.messageAr, recordId: id, portraitStatus: pRes.portraitStatus, at: now });
      }
      continue;
    }

    // Standard discover_import step
    const c = raw as unknown as DiscoveredEncyclopediaCandidate;
    const fullName = String(c.fullName || '').trim();
    const entityType = c.entityType === 'poet' ? 'poet' : 'figure';
    processed += 1;

    if (!fullName) {
      failed += 1;
      errorItems.push(raw);
      continue;
    }

    // Deduplicate against BOTH existing figures and poets
    const figDup = matchUnifiedPerson(c, existingFigures);
    if (entityType === 'figure' && figDup.matched && (figDup.exact || figDup.score >= 0.88)) {
      skipped += 1;
      log.unshift({
        name: fullName,
        entityType: 'figure',
        status: 'duplicate_skipped',
        reason: `موجود مسبقاً: «${figDup.matched.full_name}»`,
        recordId: figDup.matched.id,
        at: now,
      });
      continue;
    }

    const poetDup = matchUnifiedPerson(
      c,
      existingPoets.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        english_name: p.english_name,
        aliases: p.aliases,
        birth_info: p.birth_info,
        death_info: p.death_info,
        slug: p.slug,
      }))
    );
    if (entityType === 'poet' && poetDup.matched && (poetDup.exact || poetDup.score >= 0.88)) {
      skipped += 1;
      log.unshift({
        name: fullName,
        entityType: 'poet',
        status: 'duplicate_skipped',
        reason: `موجود مسبقاً: «${poetDup.matched.full_name}»`,
        recordId: poetDup.matched.id,
        at: now,
      });
      continue;
    }

    // Auto-fetch portrait when enabled
    let portraitUrl: string | null = null;
    let portraitStatus = c.portraitStatus || 'not_found';
    let portraitSourceName: string | null = null;
    let portraitSourceUrl: string | null = null;
    let portraitLicense: string | null = null;
    let portraitLibraryId: string | null = null;

    if (job.auto_fetch_portraits) {
      const pRes = await autoAttachPortraitForEntity({
        name: fullName,
        englishName: c.englishName,
        role: c.primaryRole,
        country: c.nationality,
        subjectType: entityType,
        env,
        vaultAuth,
      });
      if (pRes.ok && pRes.portraitUrl) {
        portraitUrl = pRes.portraitUrl;
        portraitStatus = pRes.portraitStatus;
        portraitSourceName = pRes.portraitSourceName;
        portraitSourceUrl = pRes.portraitSourceUrl;
        portraitLicense = pRes.portraitLicense;
        portraitLibraryId = pRes.portraitLibraryId;
        imagesFetched += 1;
      } else {
        portraitStatus = pRes.portraitStatus;
        imagesFailed += 1;
      }
    }

    const canAutoPublish = Boolean(
      job.auto_publish_verified &&
        (c.confidenceScore || 0) >= 85 &&
        (c.rightsStatus === 'public_domain' || c.rightsStatus === 'open_licensed')
    );

    if (entityType === 'poet') {
      const created = await createPoetRecord(env, vaultAuth, {
        full_name: fullName,
        english_name: c.englishName,
        slug: `${slugifyPoetName(fullName)}-${Date.now().toString(36).slice(-4)}-${cursor}`,
        short_bio: c.shortBio,
        literary_biography: c.biography,
        era: c.era || 'غير محدد',
        country: c.nationality || 'غير محدد',
        birth_info: c.birthInfo,
        death_info: c.deathInfo,
        poetic_school: c.poeticSchool || '',
        notable_works: (c.works || []).map((w) => w.title),
        avatar_url: portraitUrl,
        origin_scope: c.originScope,
        portrait_status: portraitStatus,
        portrait_source_name: portraitSourceName,
        portrait_source_url: portraitSourceUrl,
        portrait_license: portraitLicense,
        portrait_library_id: portraitLibraryId,
        last_synced_at: now,
        status: canAutoPublish ? 'published' : 'draft',
        source_name: c.sourceLabel,
        source_url: c.sourceUrl || null,
        source_ref: c.sourceRef,
        rights_status: c.rightsStatus,
        rights_note: c.rightsNote,
        verified: canAutoPublish,
      });
      if (!created.ok) {
        failed += 1;
        errorItems.push(raw);
        log.unshift({ name: fullName, entityType: 'poet', status: 'failed', reason: created.error, at: now });
      } else {
        existingPoets.push(created.poet);
        if (c.rightsStatus === 'needs_review' || c.rightsStatus === 'permission_required') {
          needsReview += 1;
        }
        imported += 1;
        log.unshift({
          name: fullName,
          entityType: 'poet',
          status: 'imported',
          reason: canAutoPublish ? 'تم الاستيراد والنشر التلقائي بعد استيفاء شروط الثقة والحقوق.' : 'أُضيف كمسودة في موسوعة الشعراء.',
          recordId: created.poet.id,
          portraitStatus,
          at: now,
        });
      }
    } else {
      const created = await createFigureRecord(env, vaultAuth, {
        full_name: fullName,
        english_name: c.englishName,
        aliases: c.aliases,
        slug: `${slugifyFigureName(fullName)}-${Date.now().toString(36).slice(-4)}-${cursor}`,
        origin_scope: c.originScope,
        categories: c.categories,
        primary_role: c.primaryRole,
        nationality: c.nationality,
        birth_place: c.birthPlace,
        birth_info: c.birthInfo,
        death_info: c.deathInfo,
        short_bio: c.shortBio,
        biography: c.biography,
        works: c.works,
        awards: c.awards,
        references_list: c.references,
        avatar_url: portraitUrl,
        portrait_status: portraitStatus,
        portrait_source_name: portraitSourceName,
        portrait_source_url: portraitSourceUrl,
        portrait_license: portraitLicense,
        portrait_library_id: portraitLibraryId,
        poet_id: poetDup.matched && (poetDup.exact || poetDup.score >= 0.9) ? poetDup.matched.id : null,
        status: canAutoPublish ? 'published' : 'draft',
        source_name: c.sourceLabel,
        source_url: c.sourceUrl || null,
        source_ref: c.sourceRef,
        rights_status: c.rightsStatus,
        rights_note: c.rightsNote,
        confidence_score: c.confidenceScore,
        verified: canAutoPublish,
        last_synced_at: now,
      });
      if (!created.ok) {
        failed += 1;
        errorItems.push(raw);
        log.unshift({ name: fullName, entityType: 'figure', status: 'failed', reason: created.error, at: now });
      } else {
        const linkedPoetIdForFig = poetDup.matched && (poetDup.exact || poetDup.score >= 0.9) ? poetDup.matched.id : null;
        if (linkedPoetIdForFig) {
          await updatePoetRecord(env, vaultAuth, linkedPoetIdForFig, {
            figure_id: created.figure.id,
          }).catch(() => null);
        }
        existingFigures.push(created.figure);
        if (portraitStatus !== 'fetched' && portraitStatus !== 'existing') {
          needsReview += 1;
        }
        imported += 1;
        log.unshift({
          name: fullName,
          entityType: 'figure',
          status: 'imported',
          reason: canAutoPublish ? 'تم الاستيراد والنشر التلقائي بعد استيفاء شروط الثقة والحقوق.' : 'أُضيف كمسودة في موسوعة الشخصيات.',
          recordId: created.figure.id,
          portraitStatus,
          at: now,
        });
      }
    }
  }

  const nextStatus = cursor >= queue.length ? 'completed' : 'running';
  const saved = await updateEncyclopediaJob(env, vaultAuth, jobId, {
    cursor,
    processed,
    imported,
    updated: updatedCount,
    skipped_duplicates: skipped,
    needs_review: needsReview,
    images_fetched: imagesFetched,
    images_failed: imagesFailed,
    failed,
    status: nextStatus,
    items_log: log.slice(0, 200),
    error_items: errorItems.slice(0, 200),
    last_run_at: new Date().toISOString(),
  });
  if (!saved.ok) return json({ ok: false, error: saved.error }, saved.status);
  return json({ ok: true, job: saved.job });
}

export async function handleEncyclopediaReconcileRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const res = await reconcileUnifiedPoetFigureLinks(env, vaultAuth);
  if (!res.ok) return json({ ok: false, error: res.error }, 503);
  return json(res);
}
