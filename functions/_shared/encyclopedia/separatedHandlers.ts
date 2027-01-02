/**
 * Strictly-separated HTTP handlers for ALMASAHA's restructured encyclopedias:
 *   - Poets Encyclopedia (poets, poems, poet works, poet jobs, poet stats)
 *   - Figures Encyclopedia (non-poet figures, figure works, figure jobs, figure stats)
 *   - Internal Multi-Source Connector Health Status (staff-only)
 *
 * Security:
 *   - ALL endpoints here enforce `verifyStaffRequest` strictly server-side.
 *   - ZERO poet <-> figure cross-linking.
 *   - Figures endpoints HARD-REJECT pure poet candidates.
 *   - Source names/URLs are returned ONLY inside authenticated admin APIs.
 */

import { verifyFounderRequest, verifyStaffRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import {
  buildPoemDedupKey,
  buildWorkDedupKey,
  isPrimarilyPoetCandidate,
  normalizeEncyclopediaKey,
  type DiscoveredPoemCandidate,
  type PoetOriginScope,
  type PoetPeriodFilter,
  type PoetStyleFilter,
  type WorkOwnerType,
  type WorkType,
} from '../../../src/lib/encyclopediaConfig.ts';
import type { FigureCategoryId, FigureOriginScope } from '../../../src/lib/figuresConfig.ts';
import { slugifyPoetName, type PoetStatus, type RightsStatus } from '../../../src/lib/poetsConfig.ts';
import { findVerifiedPoetMatch } from '../../../src/lib/poemVerification.ts';
import {
  POETRY_SOURCES_REGISTRY,
  getPoetrySourcesSummary,
} from '../../../src/lib/poetrySourcesRegistry.ts';
import { createPoetRecord, listStaffPoets, updatePoetRecord } from '../poets/store.ts';
import {
  createEncyclopediaJob,
  createFigureRecord,
  getEncyclopediaJobById,
  listEncyclopediaJobs,
  listStaffFigures,
  updateEncyclopediaJob,
  updateFigureRecord,
} from './store.ts';
import { discoverPoetsOnly, type DiscoveredPoetCandidate } from './poetsDiscovery.ts';
import { discoverFiguresOnly, type DiscoveredFigureCandidate, type NonPoetCategoryId } from './figuresDiscovery.ts';
import {
  probeMultiSourceHealth,
  searchPoemsMultiSource,
  searchWorksMultiSource,
  type MultiSourceEnv,
} from './multiSource.ts';
import { autoAttachPortraitForEntity, checkPortraitHealth } from './portraitEngine.ts';
import {
  buildEnabledSourceIdsSet,
  probeAllPoetrySources,
  readPoetrySourcesPrefs,
  sanitizePoetrySourcesPrefs,
  writePoetrySourcesPrefs,
} from './poetrySourcesStore.ts';
import { searchPoetUnified } from './poetUnifiedSearch.ts';
import {
  computeFiguresOnlyStats,
  computePoetsOnlyStats,
  createWorkRecord,
  deleteWorkRecord,
  importDiscoveredPoemToArticles,
  listStaffWorks,
  loadDiscoverySkipSets,
  updateWorkRecord,
  upsertDiscoveryState,
  type CreateWorkInput,
} from './worksStore.ts';

type CombinedEnv = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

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

/* ==================== INTERNAL SOURCES HEALTH ==================== */

export async function handleSourcesStatusRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const connectors = await probeMultiSourceHealth(env);
  return json({ ok: true, connectors, checkedAt: new Date().toISOString() });
}

/* ==================== UNIFIED POETRY SOURCES REGISTRY & PROBE ==================== */

export async function handlePoetrySourcesRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const { prefs, backend } = await readPoetrySourcesPrefs(env, vaultAuth);
    return json({
      ok: true,
      sources: POETRY_SOURCES_REGISTRY,
      prefs,
      backend,
      summary: getPoetrySourcesSummary(),
    });
  }

  if (request.method === 'PUT' || request.method === 'PATCH' || request.method === 'POST') {
    const body = await readJson<{ prefs?: Record<string, unknown> }>(request);
    if (!body?.prefs) {
      return json({ ok: false, error: 'بيانات إعدادات المصادر مطلوبة.' }, 400);
    }
    const existing = await readPoetrySourcesPrefs(env, vaultAuth);
    const { prefs: sanitized, errors } = sanitizePoetrySourcesPrefs({
      ...existing.prefs,
      ...body.prefs,
    });
    if (errors.length > 0 && Object.keys(sanitized).length === 0) {
      return json({ ok: false, error: errors.join(' · ') }, 400);
    }
    const saved = await writePoetrySourcesPrefs(env, vaultAuth, sanitized);
    if (!saved.ok) {
      return json({ ok: false, error: saved.error || 'تعذّر حفظ الإعدادات.', prefs: sanitized }, 502);
    }
    return json({
      ok: true,
      prefs: sanitized,
      backend: saved.backend,
      warnings: errors,
      summary: getPoetrySourcesSummary(),
    });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handlePoetrySourcesProbeRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ sourceIds?: string[] }>(request);
  const { prefs } = await readPoetrySourcesPrefs(env, vaultAuth);
  const results = await probeAllPoetrySources(prefs, Array.isArray(body?.sourceIds) ? body!.sourceIds : undefined);
  return json({ ok: true, results, checkedAt: new Date().toISOString() });
}

/* ==================== UNIFIED POET SEARCH & COMPARISON ==================== */

export async function handlePoetsUnifiedSearchRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ query?: string; includePortraits?: boolean }>(request);
  const query = (body?.query || '').trim();
  if (!query || query.length < 2) {
    return json({ ok: false, error: 'يرجى إدخال اسم الشاعر (حرفين على الأقل).' }, 400);
  }

  const { prefs } = await readPoetrySourcesPrefs(env, vaultAuth);
  const enabledSourceIds = buildEnabledSourceIdsSet(prefs);
  const [searchRes, poetsRes] = await Promise.all([
    searchPoetUnified({
      query,
      enabledSourceIds,
      prefs,
      includePortraits: body?.includePortraits !== false,
      env,
    }),
    listStaffPoets(env, vaultAuth),
  ]);

  // Check duplicate/existing poet match for safe merge vs new draft
  let existingMatch: { id: string; full_name: string; slug: string; status: string } | null = null;
  let ambiguousMatches: Array<{ id: string; full_name: string; slug: string }> = [];
  if (poetsRes.ok && searchRes.merged) {
    const matched = findVerifiedPoetMatch(searchRes.merged.fullName, poetsRes.poets);
    if (matched.match) {
      existingMatch = {
        id: matched.match.id,
        full_name: matched.match.full_name,
        slug: matched.match.slug,
        status: matched.match.status,
      };
    } else if (matched.ambiguous.length > 0) {
      ambiguousMatches = matched.ambiguous.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        slug: p.slug,
      }));
    }
  }

  return json({ ...searchRes, existingMatch, ambiguousMatches });
}

/* ==================== POETS-ONLY STATS ==================== */

export async function handlePoetsStatsRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const stats = await computePoetsOnlyStats(env, vaultAuth);
  return json({ ok: true, stats });
}

/* ==================== FIGURES-ONLY STATS ==================== */

export async function handleFiguresStatsRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };
  const stats = await computeFiguresOnlyStats(env, vaultAuth);
  return json({ ok: true, stats });
}

/* ==================== POETS-ONLY DISCOVERY ==================== */

export async function handlePoetsDiscoverRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    originScope?: PoetOriginScope;
    period?: PoetPeriodFilter;
    poetryStyle?: PoetStyleFilter;
    query?: string;
    limit?: number;
    offset?: number;
  }>(request);

  const originScope: PoetOriginScope =
    body?.originScope === 'arab' || body?.originScope === 'global' ? body.originScope : 'iraqi';

  const [poetsRes, skipSets] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    loadDiscoverySkipSets(env, vaultAuth, 'poets'),
  ]);

  const existingPoetsMap = new Map<string, { status: string; fullName: string }>();
  const skipExternalRefs = new Set(skipSets.skipExternalRefs);
  if (poetsRes.ok) {
    for (const p of poetsRes.poets) {
      const k = normalizeEncyclopediaKey(p.full_name);
      if (k) existingPoetsMap.set(k, { status: p.status, fullName: p.full_name });
      if (p.source_ref && p.status === 'published') skipExternalRefs.add(p.source_ref);
    }
  }

  const res = await discoverPoetsOnly({
    originScope,
    period: body?.period || 'all',
    poetryStyle: body?.poetryStyle || 'all',
    query: body?.query,
    limit: Number(body?.limit || 15),
    offset: Number(body?.offset || 0),
    skipNormalizedNames: skipSets.skipKeys,
    skipExternalRefs,
    existingPoetsMap,
  });

  return json({
    ok: res.ok,
    candidates: res.candidates,
    skippedPublished: res.skippedPublished,
    skippedDuplicates: res.skippedDuplicates,
    connectors: res.connectors,
  });
}

/* ==================== POETS-ONLY POEMS DISCOVERY & IMPORT ==================== */

export async function handlePoetsPoemsDiscoverRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    poetId?: string;
    poetName?: string;
    englishName?: string;
    poemTitle?: string;
    poetryStyle?: 'all' | 'fusha' | 'popular_iraqi' | 'global';
    allowPublicDomainFullText?: boolean;
    limit?: number;
  }>(request);

  const poetName = (body?.poetName || '').trim();
  const poemTitle = (body?.poemTitle || '').trim();
  if (!poetName && !body?.englishName?.trim() && !poemTitle) {
    return json({ ok: false, error: 'يرجى إدخال اسم الشاعر أو عنوان القصيدة للبحث.' }, 400);
  }

  const [{ prefs }, poetsRes] = await Promise.all([
    readPoetrySourcesPrefs(env, vaultAuth),
    listStaffPoets(env, vaultAuth),
  ]);
  const enabledSourceIds = buildEnabledSourceIdsSet(prefs);

  const res = await searchPoemsMultiSource({
    poetName,
    englishName: body?.englishName,
    poemTitle,
    poetryStyle: body?.poetryStyle || 'all',
    allowPublicDomainFullText: body?.allowPublicDomainFullText !== false,
    limit: Number(body?.limit || 12),
    enabledSourceIds,
  });

  // Annotate duplicates against discovery ledger & match existing poets automatically
  const sk = await loadDiscoverySkipSets(env, vaultAuth, 'poems');
  const skipKeys = sk.skipKeys;
  const skipRefs = sk.skipExternalRefs;
  const staffPoets = poetsRes.ok ? poetsRes.poets : [];

  const annotated = res.poems.map((p) => {
    const poetLookup = !body?.poetId && p.poetName && staffPoets.length > 0
      ? findVerifiedPoetMatch(p.poetName, staffPoets)
      : { match: null, ambiguous: [] as typeof staffPoets };
    const effectivePoetId = body?.poetId || poetLookup.match?.id || null;
    const dedupKey = effectivePoetId ? buildPoemDedupKey(effectivePoetId, p.title) : '';
    const isDup = Boolean(
      (dedupKey && skipKeys.has(dedupKey)) || (p.externalRef && skipRefs.has(p.externalRef))
    );
    return {
      ...p,
      poetId: effectivePoetId,
      matchedPoetId: effectivePoetId,
      matchedPoetName: body?.poetId ? (poetName || null) : (poetLookup.match?.full_name || null),
      ambiguousPoets: poetLookup.ambiguous.map((a) => ({ id: a.id, full_name: a.full_name })),
      duplicate: isDup,
      duplicateReason: isDup ? 'منشورة أو مسجّلة مسبقاً لنفس الشاعر' : undefined,
    };
  });

  return json({ ok: true, poems: annotated, connectors: res.connectors, enabledSourceCount: enabledSourceIds.size });
}

export async function handlePoetsPoemsImportRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    poetId?: string | null;
    poetName?: string;
    candidate?: DiscoveredPoemCandidate;
    allowMetadataDraft?: boolean;
  }>(request);

  const poetName = (body?.poetName || body?.candidate?.poetName || '').trim();
  if (!body?.candidate?.title?.trim()) {
    return json({ ok: false, error: 'عنوان القصيدة وبياناتها مطلوبة قبل الاستيراد.' }, 400);
  }

  const res = await importDiscoveredPoemToArticles(env, vaultAuth, {
    poetId: body?.poetId ? body.poetId.trim() : null,
    poetName: poetName || 'غير محدد',
    candidate: body.candidate,
    allowMetadataDraft: body?.allowMetadataDraft !== false,
  });

  if (!res.ok) {
    return json({ ok: false, error: res.error, duplicate: res.duplicate }, res.statusCode);
  }
  return json({ ok: true, status: res.status, article: res.article, needsPoetLinking: res.needsPoetLinking }, 201);
}

/* ==================== FIGURES-ONLY DISCOVERY, SEARCH & IMPORT ==================== */

export async function handleFiguresDiscoverRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    originScope?: FigureOriginScope;
    category?: FigureCategoryId | 'all';
    query?: string;
    limit?: number;
    offset?: number;
  }>(request);

  const originScope: FigureOriginScope =
    body?.originScope === 'arab' || body?.originScope === 'global' ? body.originScope : 'iraqi';
  const rawCategory = body?.category && body.category !== 'poetry' ? body.category : 'all';

  const [figsRes, poetsRes, skipSets] = await Promise.all([
    listStaffFigures(env, vaultAuth),
    listStaffPoets(env, vaultAuth),
    loadDiscoverySkipSets(env, vaultAuth, 'figures'),
  ]);

  const existingFiguresMap = new Map<string, { status: string; fullName: string }>();
  const skipExternalRefs = new Set(skipSets.skipExternalRefs);
  if (figsRes.ok) {
    for (const f of figsRes.figures) {
      const k = normalizeEncyclopediaKey(f.full_name);
      if (k) existingFiguresMap.set(k, { status: f.status, fullName: f.full_name });
      if (f.source_ref && f.status === 'published') skipExternalRefs.add(f.source_ref);
    }
  }

  // Strictly block anyone already stored in public.poets from appearing in Figures discovery
  const excludePoetNormalizedNames = new Set<string>();
  if (poetsRes.ok) {
    for (const p of poetsRes.poets) {
      const k = normalizeEncyclopediaKey(p.full_name);
      if (k) excludePoetNormalizedNames.add(k);
    }
  }

  const res = await discoverFiguresOnly({
    originScope,
    category: rawCategory as NonPoetCategoryId | 'all',
    query: body?.query,
    limit: Number(body?.limit || 15),
    offset: Number(body?.offset || 0),
    skipNormalizedNames: skipSets.skipKeys,
    skipExternalRefs,
    excludePoetNormalizedNames,
    existingFiguresMap,
  });

  return json({
    ok: res.ok,
    candidates: res.candidates,
    skippedPublished: res.skippedPublished,
    skippedPoets: res.skippedPoets,
    skippedDuplicates: res.skippedDuplicates,
    connectors: res.connectors,
  });
}

export async function handleFiguresSearchRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ query?: string; originScope?: FigureOriginScope; limit?: number }>(request);
  const query = (body?.query || '').trim();
  if (!query) return json({ ok: false, error: 'يرجى إدخال اسم الشخصية للبحث.' }, 400);

  const [figsRes, poetsRes, skipSets] = await Promise.all([
    listStaffFigures(env, vaultAuth),
    listStaffPoets(env, vaultAuth),
    loadDiscoverySkipSets(env, vaultAuth, 'figures'),
  ]);

  const existingFiguresMap = new Map<string, { status: string; fullName: string }>();
  if (figsRes.ok) {
    for (const f of figsRes.figures) {
      const k = normalizeEncyclopediaKey(f.full_name);
      if (k) existingFiguresMap.set(k, { status: f.status, fullName: f.full_name });
    }
  }
  const excludePoetNormalizedNames = new Set<string>();
  if (poetsRes.ok) {
    for (const p of poetsRes.poets) {
      const k = normalizeEncyclopediaKey(p.full_name);
      if (k) excludePoetNormalizedNames.add(k);
    }
  }

  const res = await discoverFiguresOnly({
    originScope: body?.originScope || 'global',
    query,
    limit: Number(body?.limit || 8),
    skipNormalizedNames: skipSets.skipKeys,
    excludePoetNormalizedNames,
    existingFiguresMap,
  });

  return json({
    ok: res.ok,
    query,
    candidates: res.candidates,
    skippedPublished: res.skippedPublished,
    skippedPoets: res.skippedPoets,
    skippedDuplicates: res.skippedDuplicates,
    connectors: res.connectors,
  });
}

export async function handleFiguresImportOneRequest(
  request: Request,
  env: CombinedEnv
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    candidate?: DiscoveredFigureCandidate;
    fetchPortrait?: boolean;
    publishIfVerified?: boolean;
  }>(request);

  const c = body?.candidate;
  if (!c || !c.fullName?.trim()) return json({ ok: false, error: 'بيانات الشخصية غير مكتملة.' }, 400);

  // HARD SEPARATION GUARD: reject pure poets from entering Figures encyclopedia
  if (isPrimarilyPoetCandidate(`${c.primaryRole || ''} ${c.shortBio || ''}`)) {
    return json(
      { ok: false, error: 'هذا المرشّح مصنّف كشاعر بالدرجة الأولى. يرجى استيراده عبر قسم موسوعة الشعراء فقط.' },
      422
    );
  }

  // Strict duplicate check against Figures table ONLY (no cross-linking to poets)
  const existingFigs = await listStaffFigures(env, vaultAuth);
  if (existingFigs.ok) {
    const norm = normalizeEncyclopediaKey(c.fullName);
    const dup = existingFigs.figures.find(
      (f) => normalizeEncyclopediaKey(f.full_name) === norm || (c.sourceRef && f.source_ref === c.sourceRef)
    );
    if (dup) {
      return json({ ok: false, error: `الشخصية «${dup.full_name}» مسجّلة مسبقاً في موسوعة الشخصيات.` }, 409);
    }
  }

  let avatarUrl: string | null = null;
  let portraitStatus: 'existing' | 'fetched' | 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights' = 'not_found';
  let portraitSourceName: string | null = null;
  let portraitSourceUrl: string | null = null;
  let portraitLicense: string | null = null;
  let portraitLibraryId: string | null = null;

  if (body?.fetchPortrait !== false) {
    const pRes = await autoAttachPortraitForEntity({
      name: c.fullName,
      englishName: c.englishName,
      role: c.primaryRole,
      country: c.nationality,
      subjectType: 'figure',
      env,
      vaultAuth,
    });
    avatarUrl = pRes.portraitUrl;
    portraitStatus = pRes.portraitStatus;
    portraitSourceName = pRes.portraitSourceName;
    portraitSourceUrl = pRes.portraitSourceUrl;
    portraitLicense = pRes.portraitLicense;
    portraitLibraryId = pRes.portraitLibraryId;
  }

  const canAutoPublish = Boolean(
    body?.publishIfVerified && c.confidenceScore >= 85 && c.rightsStatus === 'open_licensed'
  );
  const categories = (c.categories || []).filter((cat) => cat !== ('poetry' as unknown as NonPoetCategoryId));

  const created = await createFigureRecord(env, vaultAuth, {
    full_name: c.fullName,
    english_name: c.englishName,
    aliases: c.aliases,
    slug: `${c.normalizedName ? c.normalizedName.replace(/\s+/g, '-') : 'figure'}-${Date.now().toString(36).slice(-4)}`,
    origin_scope: c.originScope,
    categories: categories.length > 0 ? categories : ['other'],
    primary_role: c.primaryRole,
    nationality: c.nationality,
    birth_place: c.birthPlace,
    birth_info: c.birthInfo,
    death_info: c.deathInfo,
    short_bio: c.shortBio,
    biography: c.biography,
    avatar_url: avatarUrl,
    portrait_status: portraitStatus,
    portrait_source_name: portraitSourceName,
    portrait_source_url: portraitSourceUrl,
    portrait_license: portraitLicense,
    portrait_library_id: portraitLibraryId,
    poet_id: null, // STRICT SEPARATION — never cross-link
    status: canAutoPublish ? 'published' : 'draft',
    source_name: c.sourceName,
    source_url: c.sourceUrl || null,
    source_ref: c.sourceRef,
    rights_status: c.rightsStatus,
    rights_note: c.rightsNote,
    confidence_score: c.confidenceScore,
    verified: canAutoPublish,
    last_synced_at: new Date().toISOString(),
  });

  if (!created.ok) return json({ ok: false, error: created.error }, created.status);

  await upsertDiscoveryState(env, vaultAuth, {
    domain: 'figures',
    item_key: normalizeEncyclopediaKey(c.fullName),
    external_ref: c.sourceRef || null,
    display_title: c.fullName,
    state: canAutoPublish ? 'published' : 'draft',
    owner_id: created.figure.id,
    last_source: c.sourceName,
  });

  return json({ ok: true, figure: created.figure, portraitStatus }, 201);
}

/* ==================== INDEPENDENT WORKS (POET OR FIGURE) ==================== */

export function makeWorksListOrCreateHandler(ownerType: WorkOwnerType) {
  return async function handler(request: Request, env: CombinedEnv): Promise<Response> {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

    if (request.method === 'GET') {
      const url = new URL(request.url);
      const ownerId = url.searchParams.get('ownerId') || undefined;
      const res = await listStaffWorks(env, vaultAuth, ownerType, ownerId);
      if (!res.ok) return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, res.status);
      return json({ ok: true, works: res.works, schemaReady: res.schemaReady });
    }

    if (request.method === 'POST') {
      const body = await readJson<Omit<CreateWorkInput, 'owner_type'>>(request);
      if (!body?.owner_id?.trim() || !body?.title?.trim()) {
        return json({ ok: false, error: 'معرّف المالك وعنوان العمل مطلوبان.' }, 400);
      }
      const res = await createWorkRecord(env, vaultAuth, {
        ...body,
        owner_type: ownerType,
      });
      if (!res.ok) return json({ ok: false, error: res.error, duplicate: res.duplicate }, res.status);

      await upsertDiscoveryState(env, vaultAuth, {
        domain: 'works',
        item_key: buildWorkDedupKey(ownerType, body.owner_id, body.title),
        external_ref: body.external_ref || null,
        display_title: body.title,
        state: body.status === 'published' ? 'published' : body.status === 'in_review' ? 'needs_review' : 'draft',
        owner_id: body.owner_id,
        last_source: body.source_name || 'manual',
      });
      return json({ ok: true, work: res.work }, 201);
    }

    return json({ ok: false, error: 'Method not allowed' }, 405);
  };
}

export function makeWorkItemHandler(ownerType: WorkOwnerType) {
  return async function handler(request: Request, env: CombinedEnv, id: string): Promise<Response> {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

    if (request.method === 'PATCH' || request.method === 'PUT') {
      const body = await readJson<Partial<CreateWorkInput>>(request);
      if (!body) return json({ ok: false, error: 'بيانات التحديث غير صالحة.' }, 400);
      const res = await updateWorkRecord(env, vaultAuth, ownerType, id, body);
      if (!res.ok) return json({ ok: false, error: res.error }, res.status);
      return json({ ok: true, work: res.work });
    }

    if (request.method === 'DELETE') {
      const res = await deleteWorkRecord(env, vaultAuth, ownerType, id);
      if (!res.ok) return json({ ok: false, error: res.error }, res.status);
      return json({ ok: true });
    }

    return json({ ok: false, error: 'Method not allowed' }, 405);
  };
}

export function makeWorksDiscoverHandler(ownerType: WorkOwnerType) {
  return async function handler(request: Request, env: CombinedEnv): Promise<Response> {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
    const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

    const body = await readJson<{
      ownerId?: string;
      ownerName?: string;
      englishName?: string;
      limit?: number;
    }>(request);

    if (!body?.ownerName?.trim() && !body?.englishName?.trim()) {
      return json({ ok: false, error: 'يرجى إدخال اسم الشاعر أو الشخصية للبحث عن الأعمال.' }, 400);
    }

    const { prefs } = await readPoetrySourcesPrefs(env, vaultAuth);
    const enabledSourceIds = ownerType === 'poet' ? buildEnabledSourceIdsSet(prefs) : undefined;

    const res = await searchWorksMultiSource({
      ownerName: body.ownerName || '',
      englishName: body.englishName,
      ownerType,
      limit: Number(body.limit || 16),
      env,
      enabledSourceIds,
    });

    const existingSet = new Set<string>();
    const existingRefSet = new Set<string>();
    if (body.ownerId) {
      const exRes = await listStaffWorks(env, vaultAuth, ownerType, body.ownerId);
      if (exRes.ok) {
        for (const w of exRes.works) {
          existingSet.add(w.normalized_title);
          if (w.external_ref) existingRefSet.add(w.external_ref);
        }
      }
    }

    const works = res.works.map((w) => {
      const isDup = existingSet.has(w.normalizedTitle) || Boolean(w.externalRef && existingRefSet.has(w.externalRef));
      return {
        ...w,
        duplicate: isDup,
        duplicateReason: isDup ? 'مسجّل مسبقاً لنفس الملف' : undefined,
      };
    });

    return json({ ok: true, ownerType, works, connectors: res.connectors });
  };
}

/* ==================== INDEPENDENT JOBS (POETS VS FIGURES) ==================== */

export function makeDomainJobsHandler(domain: 'poets' | 'figures') {
  const allowedEntities =
    domain === 'poets' ? new Set(['poet', 'poem', 'poet_work']) : new Set(['figure', 'figure_work']);

  return async function handler(request: Request, env: CombinedEnv): Promise<Response> {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

    if (request.method === 'GET') {
      const res = await listEncyclopediaJobs(env, vaultAuth);
      if (!res.ok) return json({ ok: false, error: res.error, migrationRequired: res.migrationRequired }, res.status);
      const filtered = res.jobs.filter((j) => allowedEntities.has(j.entity_type));
      return json({ ok: true, jobs: filtered });
    }

    if (request.method === 'POST') {
      const body = await readJson<{
        jobType?: 'discover_import' | 'portrait_backfill' | 'poems_discover' | 'works_discover';
        originScope?: 'all' | FigureOriginScope;
        categoryFilter?: string;
        period?: PoetPeriodFilter;
        poetryStyle?: PoetStyleFilter;
        query?: string;
        autoFetchPortraits?: boolean;
        autoPublishVerified?: boolean;
        batchSize?: number;
        discoverLimit?: number;
        items?: Array<Record<string, unknown>>;
      }>(request);

      const jobType = body?.jobType || 'discover_import';
      const scope: FigureOriginScope =
        body?.originScope === 'arab' || body?.originScope === 'global' ? body.originScope : 'iraqi';
      let queue: Array<Record<string, unknown>> = Array.isArray(body?.items) ? body!.items.slice(0, 200) : [];

      if (queue.length === 0 && jobType === 'discover_import') {
        if (domain === 'poets') {
          const [poetsRes, skipSets] = await Promise.all([
            listStaffPoets(env, vaultAuth),
            loadDiscoverySkipSets(env, vaultAuth, 'poets'),
          ]);
          const existingPoetsMap = new Map<string, { status: string; fullName: string }>();
          if (poetsRes.ok) {
            for (const p of poetsRes.poets) {
              const k = normalizeEncyclopediaKey(p.full_name);
              if (k) existingPoetsMap.set(k, { status: p.status, fullName: p.full_name });
            }
          }
          const disc = await discoverPoetsOnly({
            originScope: scope,
            period: body?.period || 'all',
            poetryStyle: body?.poetryStyle || 'all',
            query: body?.query,
            limit: Math.max(5, Math.min(30, Number(body?.discoverLimit || 15))),
            skipNormalizedNames: skipSets.skipKeys,
            skipExternalRefs: skipSets.skipExternalRefs,
            existingPoetsMap,
          });
          if (disc.candidates.length === 0) {
            return json({
              ok: false,
              error: `لا توجد عناصر جديدة لإضافتها (تم تخطي ${disc.skippedPublished} منشور مسبقاً).`,
            }, 422);
          }
          queue = disc.candidates as unknown as Array<Record<string, unknown>>;
        } else {
          const [figsRes, poetsRes, skipSets] = await Promise.all([
            listStaffFigures(env, vaultAuth),
            listStaffPoets(env, vaultAuth),
            loadDiscoverySkipSets(env, vaultAuth, 'figures'),
          ]);
          const existingFiguresMap = new Map<string, { status: string; fullName: string }>();
          if (figsRes.ok) {
            for (const f of figsRes.figures) {
              const k = normalizeEncyclopediaKey(f.full_name);
              if (k) existingFiguresMap.set(k, { status: f.status, fullName: f.full_name });
            }
          }
          const excludePoetNormalizedNames = new Set<string>();
          if (poetsRes.ok) {
            for (const p of poetsRes.poets) {
              const k = normalizeEncyclopediaKey(p.full_name);
              if (k) excludePoetNormalizedNames.add(k);
            }
          }
          const disc = await discoverFiguresOnly({
            originScope: scope,
            category: (body?.categoryFilter && body.categoryFilter !== 'poetry' ? body.categoryFilter : 'all') as NonPoetCategoryId | 'all',
            query: body?.query,
            limit: Math.max(5, Math.min(30, Number(body?.discoverLimit || 15))),
            skipNormalizedNames: skipSets.skipKeys,
            skipExternalRefs: skipSets.skipExternalRefs,
            excludePoetNormalizedNames,
            existingFiguresMap,
          });
          if (disc.candidates.length === 0) {
            return json({
              ok: false,
              error: `لا توجد شخصيات جديدة (تم تخطي ${disc.skippedPublished} منشورة و${disc.skippedPoets} شاعر مستبعد).`,
            }, 422);
          }
          queue = disc.candidates as unknown as Array<Record<string, unknown>>;
        }
      } else if (queue.length === 0 && jobType === 'portrait_backfill') {
        if (domain === 'poets') {
          const poetsRes = await listStaffPoets(env, vaultAuth);
          if (poetsRes.ok) {
            queue = poetsRes.poets.map((p) => ({
              mode: !p.avatar_url ? 'portrait_repair' : 'portrait_check',
              id: p.id,
              fullName: p.full_name,
              englishName: p.english_name,
              role: 'شاعر',
              country: p.country,
              currentUrl: p.avatar_url,
            }));
          }
        } else {
          const figsRes = await listStaffFigures(env, vaultAuth);
          if (figsRes.ok) {
            queue = figsRes.figures.map((f) => ({
              mode: !f.avatar_url ? 'portrait_repair' : 'portrait_check',
              id: f.id,
              fullName: f.full_name,
              englishName: f.english_name,
              role: f.primary_role,
              country: f.nationality,
              currentUrl: f.avatar_url,
            }));
          }
        }
      }

      const entityType = domain === 'poets' ? 'poet' : 'figure';
      const created = await createEncyclopediaJob(env, vaultAuth, {
        job_type: jobType === 'discover_import' || jobType === 'portrait_backfill' ? jobType : 'discover_import',
        entity_type: entityType,
        origin_scope: scope,
        category_filter: body?.categoryFilter || 'all',
        query: body?.query || `${domain}:${jobType}:${scope}`,
        auto_fetch_portraits: body?.autoFetchPortraits !== false,
        auto_publish_verified: Boolean(body?.autoPublishVerified),
        batch_size: Number(body?.batchSize || 4),
        items_queue: queue,
      });
      if (!created.ok) return json({ ok: false, error: created.error }, created.status);
      return json({ ok: true, job: created.job }, 201);
    }

    return json({ ok: false, error: 'Method not allowed' }, 405);
  };
}

export function makeDomainJobStepHandler(domain: 'poets' | 'figures') {
  return async function handler(request: Request, env: CombinedEnv, jobId: string): Promise<Response> {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
    const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

    const body = await readJson<{ action?: 'step' | 'pause' | 'resume' | 'retry_failed'; stepSize?: number }>(request);
    if (body?.action === 'pause') {
      const paused = await updateEncyclopediaJob(env, vaultAuth, jobId, { status: 'paused' });
      if (!paused.ok) return json({ ok: false, error: paused.error }, paused.status);
      return json({ ok: true, job: paused.job });
    }

    const jobRes = await getEncyclopediaJobById(env, vaultAuth, jobId);
    if (!jobRes.ok) return json({ ok: false, error: jobRes.error }, jobRes.status);
    const job = jobRes.job;

    if (body?.action === 'retry_failed') {
      const retry = Array.isArray(job.error_items) ? job.error_items : [];
      if (retry.length === 0) return json({ ok: true, job, message: 'لا توجد عناصر فاشلة.' });
      const nextQueue = [...job.items_queue, ...retry];
      const up = await updateEncyclopediaJob(env, vaultAuth, jobId, {
        items_queue: nextQueue,
        total: nextQueue.length,
        error_items: [],
        status: 'pending',
      });
      if (!up.ok) return json({ ok: false, error: up.error }, up.status);
      return json({ ok: true, job: up.job });
    }

    const queue = Array.isArray(job.items_queue) ? job.items_queue : [];
    const log = Array.isArray(job.items_log) ? [...job.items_log] : [];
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

    const end = Math.min(queue.length, cursor + stepSize);
    for (; cursor < end; cursor++) {
      const raw = queue[cursor] as Record<string, unknown>;
      const now = new Date().toISOString();

      if (job.job_type === 'portrait_backfill') {
        const id = String(raw.id || '');
        const fullName = String(raw.fullName || '');
        const currentUrl = typeof raw.currentUrl === 'string' ? raw.currentUrl : '';
        processed += 1;
        if (!id || !fullName) {
          failed += 1;
          continue;
        }
        // Protect healthy existing portraits from being overwritten
        if (currentUrl) {
          const h = await checkPortraitHealth(currentUrl);
          if (h.healthy) {
            skipped += 1;
            log.unshift({ name: fullName, entityType: domain === 'poets' ? 'poet' : 'figure', status: 'duplicate_skipped', reason: 'الصورة الحالية سليمة — لم تُستبدل.', recordId: id, at: now });
            continue;
          }
        }
        const pRes = await autoAttachPortraitForEntity({
          name: fullName,
          englishName: typeof raw.englishName === 'string' ? raw.englishName : undefined,
          role: typeof raw.role === 'string' ? raw.role : undefined,
          country: typeof raw.country === 'string' ? raw.country : undefined,
          subjectType: domain === 'poets' ? 'poet' : 'figure',
          subjectId: id,
          env,
          vaultAuth,
        });
        if (pRes.ok && pRes.portraitUrl) {
          if (domain === 'poets') {
            await updatePoetRecord(env, vaultAuth, id, {
              avatar_url: pRes.portraitUrl,
              portrait_status: pRes.portraitStatus,
              portrait_source_name: pRes.portraitSourceName,
              portrait_source_url: pRes.portraitSourceUrl,
              portrait_license: pRes.portraitLicense,
              portrait_library_id: pRes.portraitLibraryId,
            });
          } else {
            await updateFigureRecord(env, vaultAuth, id, {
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
          log.unshift({ name: fullName, entityType: domain === 'poets' ? 'poet' : 'figure', status: 'portrait_fetched', reason: pRes.messageAr, recordId: id, portraitStatus: pRes.portraitStatus, at: now });
        } else {
          imagesFailed += 1;
          log.unshift({ name: fullName, entityType: domain === 'poets' ? 'poet' : 'figure', status: 'portrait_failed', reason: pRes.messageAr, recordId: id, portraitStatus: pRes.portraitStatus, at: now });
        }
        continue;
      }

      processed += 1;
      if (domain === 'poets') {
        const c = raw as unknown as DiscoveredPoetCandidate;
        if (!c.fullName?.trim()) {
          failed += 1;
          continue;
        }
        let avatarUrl: string | null = null;
        let portraitStatus: 'existing' | 'fetched' | 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights' = 'not_found';
        let portraitSourceName: string | null = null;
        let portraitSourceUrl: string | null = null;
        let portraitLicense: string | null = null;
        let portraitLibraryId: string | null = null;
        if (job.auto_fetch_portraits) {
          const pRes = await autoAttachPortraitForEntity({
            name: c.fullName,
            englishName: c.englishName,
            role: 'شاعر',
            country: c.country,
            subjectType: 'poet',
            env,
            vaultAuth,
          });
          if (pRes.ok && pRes.portraitUrl) {
            avatarUrl = pRes.portraitUrl;
            portraitStatus = pRes.portraitStatus;
            portraitSourceName = pRes.portraitSourceName;
            portraitSourceUrl = pRes.portraitSourceUrl;
            portraitLicense = pRes.portraitLicense;
            portraitLibraryId = pRes.portraitLibraryId;
            imagesFetched += 1;
          } else {
            imagesFailed += 1;
            portraitStatus = pRes.portraitStatus;
          }
        }
        const status: PoetStatus = job.auto_publish_verified && (c.rightsStatus === 'public_domain' || c.rightsStatus === 'open_licensed') ? 'published' : 'draft';
        const created = await createPoetRecord(env, vaultAuth, {
          full_name: c.fullName,
          english_name: c.englishName,
          slug: `${slugifyPoetName(c.fullName)}-${Date.now().toString(36).slice(-4)}-${cursor}`,
          short_bio: c.shortBio,
          literary_biography: c.literaryBiography,
          era: c.era || 'غير محدد',
          country: c.country || 'غير محدد',
          birth_info: c.birthInfo,
          death_info: c.deathInfo,
          poetic_school: c.poeticSchool || '',
          notable_works: c.notableWorks || [],
          avatar_url: avatarUrl,
          origin_scope: c.originScope,
          figure_id: null, // STRICT SEPARATION
          portrait_status: portraitStatus,
          portrait_source_name: portraitSourceName,
          portrait_source_url: portraitSourceUrl,
          portrait_license: portraitLicense,
          portrait_library_id: portraitLibraryId,
          status,
          source_name: c.sourceName,
          source_url: c.sourceUrl || null,
          source_ref: c.sourceRef,
          rights_status: c.rightsStatus,
          rights_note: c.rightsNote,
          verified: status === 'published',
          last_synced_at: now,
        });
        if (!created.ok) {
          if (created.status === 409) {
            skipped += 1;
            log.unshift({ name: c.fullName, entityType: 'poet', status: 'duplicate_skipped', reason: 'مسجّل مسبقاً', at: now });
          } else {
            failed += 1;
            errorItems.push(raw);
            log.unshift({ name: c.fullName, entityType: 'poet', status: 'failed', reason: created.error, at: now });
          }
        } else {
          imported += 1;
          await upsertDiscoveryState(env, vaultAuth, {
            domain: 'poets',
            item_key: normalizeEncyclopediaKey(c.fullName),
            external_ref: c.sourceRef || null,
            display_title: c.fullName,
            state: status === 'published' ? 'published' : 'draft',
            owner_id: created.poet.id,
            last_source: c.sourceName,
          });
          log.unshift({ name: c.fullName, entityType: 'poet', status: 'imported', reason: status === 'published' ? 'نُشر في موسوعة الشعراء' : 'أُضيف كمسودة في موسوعة الشعراء', recordId: created.poet.id, portraitStatus, at: now });
        }
      } else {
        const c = raw as unknown as DiscoveredFigureCandidate;
        if (!c.fullName?.trim() || isPrimarilyPoetCandidate(`${c.primaryRole || ''} ${c.shortBio || ''}`)) {
          skipped += 1;
          log.unshift({ name: c.fullName || 'غير معروف', entityType: 'figure', status: 'duplicate_skipped', reason: 'مُستبعد لأن الهوية الأساسية شاعر أو غير مكتملة', at: now });
          continue;
        }
        let avatarUrl: string | null = null;
        let portraitStatus: 'existing' | 'fetched' | 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights' = 'not_found';
        let portraitSourceName: string | null = null;
        let portraitSourceUrl: string | null = null;
        let portraitLicense: string | null = null;
        let portraitLibraryId: string | null = null;
        if (job.auto_fetch_portraits) {
          const pRes = await autoAttachPortraitForEntity({
            name: c.fullName,
            englishName: c.englishName,
            role: c.primaryRole,
            country: c.nationality,
            subjectType: 'figure',
            env,
            vaultAuth,
          });
          if (pRes.ok && pRes.portraitUrl) {
            avatarUrl = pRes.portraitUrl;
            portraitStatus = pRes.portraitStatus;
            portraitSourceName = pRes.portraitSourceName;
            portraitSourceUrl = pRes.portraitSourceUrl;
            portraitLicense = pRes.portraitLicense;
            portraitLibraryId = pRes.portraitLibraryId;
            imagesFetched += 1;
          } else {
            imagesFailed += 1;
            portraitStatus = pRes.portraitStatus;
          }
        }
        const status: PoetStatus = job.auto_publish_verified && c.confidenceScore >= 85 && c.rightsStatus === 'open_licensed' ? 'published' : 'draft';
        const created = await createFigureRecord(env, vaultAuth, {
          full_name: c.fullName,
          english_name: c.englishName,
          aliases: c.aliases,
          slug: `${(c.normalizedName || 'figure').replace(/\s+/g, '-')}-${Date.now().toString(36).slice(-4)}-${cursor}`,
          origin_scope: c.originScope,
          categories: (c.categories || []).filter((cat) => cat !== ('poetry' as unknown as NonPoetCategoryId)),
          primary_role: c.primaryRole,
          nationality: c.nationality,
          birth_place: c.birthPlace,
          birth_info: c.birthInfo,
          death_info: c.deathInfo,
          short_bio: c.shortBio,
          biography: c.biography,
          avatar_url: avatarUrl,
          portrait_status: portraitStatus,
          portrait_source_name: portraitSourceName,
          portrait_source_url: portraitSourceUrl,
          portrait_license: portraitLicense,
          portrait_library_id: portraitLibraryId,
          poet_id: null, // STRICT SEPARATION
          status,
          source_name: c.sourceName,
          source_url: c.sourceUrl || null,
          source_ref: c.sourceRef,
          rights_status: c.rightsStatus,
          rights_note: c.rightsNote,
          confidence_score: c.confidenceScore,
          verified: status === 'published',
          last_synced_at: now,
        });
        if (!created.ok) {
          if (created.status === 409) {
            skipped += 1;
            log.unshift({ name: c.fullName, entityType: 'figure', status: 'duplicate_skipped', reason: 'مسجّلة مسبقاً', at: now });
          } else {
            failed += 1;
            errorItems.push(raw);
            log.unshift({ name: c.fullName, entityType: 'figure', status: 'failed', reason: created.error, at: now });
          }
        } else {
          imported += 1;
          if (portraitStatus !== 'fetched' && portraitStatus !== 'existing') needsReview += 1;
          await upsertDiscoveryState(env, vaultAuth, {
            domain: 'figures',
            item_key: normalizeEncyclopediaKey(c.fullName),
            external_ref: c.sourceRef || null,
            display_title: c.fullName,
            state: status === 'published' ? 'published' : 'draft',
            owner_id: created.figure.id,
            last_source: c.sourceName,
          });
          log.unshift({ name: c.fullName, entityType: 'figure', status: 'imported', reason: status === 'published' ? 'نُشرت في موسوعة الشخصيات' : 'أُضيفت كمسودة في موسوعة الشخصيات', recordId: created.figure.id, portraitStatus, at: now });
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
  };
}

// Ready-to-mount concrete handlers
export const handlePoetsWorksListOrCreateRequest = makeWorksListOrCreateHandler('poet');
export const handlePoetsWorkItemRequest = makeWorkItemHandler('poet');
export const handlePoetsWorksDiscoverRequest = makeWorksDiscoverHandler('poet');
export const handlePoetsJobsRequest = makeDomainJobsHandler('poets');
export const handlePoetsJobStepRequest = makeDomainJobStepHandler('poets');

export const handleFiguresWorksListOrCreateRequest = makeWorksListOrCreateHandler('figure');
export const handleFiguresWorkItemRequest = makeWorkItemHandler('figure');
export const handleFiguresWorksDiscoverRequest = makeWorksDiscoverHandler('figure');
export const handleFiguresJobsRequest = makeDomainJobsHandler('figures');
export const handleFiguresJobStepRequest = makeDomainJobStepHandler('figures');
