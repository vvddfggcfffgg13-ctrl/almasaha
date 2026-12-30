/**
 * HTTP handlers for ALMASAHA's Smart Taxonomy, Standalone Work Pages,
 * Multi-Stage Non-Destructive Enrichment, and Editorial Review Workflows.
 *
 * Strictly preserves:
 * - Complete separation of Poets & Figures (ZERO cross-linking).
 * - Public GET endpoints return published items ONLY and strip ALL sources/provenance.
 * - All staff mutation/enrichment endpoints enforce `verifyStaffRequest`.
 * - Non-destructive merges NEVER downgrade `published` to `draft`.
 */

import { verifyStaffRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import { FIGURE_MAIN_TAXONOMY, getMainCategoryDef } from '../../../src/lib/figuresTaxonomy.ts';
import {
  computeFigureCompleteness,
  computePoetCompleteness,
  mergePositionEntries,
  mergeTextField,
  mergeTimelineEntries,
  mergeUniqueStringArray,
} from '../../../src/lib/profileCompleteness.ts';
import {
  stripPublicWorkFields,
  type EncyclopediaWorkRecord,
  type FieldDiffItem,
  type WorkOwnerType,
} from '../../../src/lib/encyclopediaConfig.ts';
import type { MultiSourceEnv } from './multiSource.ts';
import { enrichFigureProfile, enrichPoetProfile, type EnrichMode } from './profileEnrichment.ts';
import { listPublicFigures, listStaffFigures, updateFigureRecord } from './store.ts';
import { listPublicPoets, listStaffPoets, updatePoetRecord } from '../poets/store.ts';
import { createWorkRecord, importDiscoveredPoemToArticles, listStaffWorks } from './worksStore.ts';

type CombinedEnv = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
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

/**
 * Compares existing record values with newly discovered real source values.
 * Existing non-empty curated values that meaningfully differ are flagged as `conflict`
 * for editorial review instead of being silently overwritten.
 */
function computeFieldDiffs(
  existing: Record<string, unknown>,
  incomingMap: Array<{ field: string; label: string; incoming: unknown; minConflictLen?: number }>
): {
  fieldDiffs: FieldDiffItem[];
  updatedFieldsCount: number;
  unchangedFieldsCount: number;
  conflictsCount: number;
} {
  const fieldDiffs: FieldDiffItem[] = [];
  let updatedFieldsCount = 0;
  let unchangedFieldsCount = 0;
  let conflictsCount = 0;

  for (const entry of incomingMap) {
    const oldVal = typeof existing[entry.field] === 'string' ? (existing[entry.field] as string).trim() : '';
    const newVal = typeof entry.incoming === 'string' ? entry.incoming.trim() : '';
    if (!newVal) continue;
    if (!oldVal) {
      fieldDiffs.push({
        field: entry.field,
        label: entry.label,
        oldValue: '',
        newValue: newVal.slice(0, 600),
        status: 'added',
      });
      updatedFieldsCount += 1;
      continue;
    }
    const normOld = oldVal.toLowerCase().replace(/\s+/g, ' ');
    const normNew = newVal.toLowerCase().replace(/\s+/g, ' ');
    if (normOld === normNew || normOld.includes(normNew)) {
      unchangedFieldsCount += 1;
      continue;
    }
    if (oldVal.length < 50 && newVal.length >= oldVal.length + 40) {
      fieldDiffs.push({
        field: entry.field,
        label: entry.label,
        oldValue: oldVal.slice(0, 600),
        newValue: newVal.slice(0, 600),
        status: 'added',
      });
      updatedFieldsCount += 1;
      continue;
    }
    const minLen = entry.minConflictLen ?? 4;
    if (newVal.length >= minLen) {
      fieldDiffs.push({
        field: entry.field,
        label: entry.label,
        oldValue: oldVal.slice(0, 600),
        newValue: newVal.slice(0, 600),
        status: 'conflict',
      });
      conflictsCount += 1;
    }
  }

  return { fieldDiffs, updatedFieldsCount, unchangedFieldsCount, conflictsCount };
}

/* ==================== 1. PUBLIC TAXONOMY + COUNTS ==================== */

export async function handleFiguresTaxonomyRequest(
  _request: Request,
  env: CombinedEnv
): Promise<Response> {
  const pub = await listPublicFigures(env, { limit: 300 });
  const figures = pub.ok ? pub.figures : [];

  const mainCounts: Record<string, number> = {};
  const subCounts: Record<string, number> = {};

  for (const f of figures) {
    const rec = f as unknown as Record<string, unknown>;
    const main = (typeof rec.primary_category === 'string' && rec.primary_category) || (() => {
      const cats = Array.isArray(rec.categories) ? (rec.categories as string[]) : [];
      if (cats.includes('politics') || cats.includes('leadership')) return 'politics';
      if (cats.includes('literature')) return 'literature';
      if (cats.includes('philosophy')) return 'philosophy';
      if (cats.includes('science')) return 'science';
      if (cats.includes('history') || cats.includes('historian')) return 'history';
      if (cats.includes('arts') || cats.includes('cinema') || cats.includes('culture')) return 'arts';
      if (cats.includes('journalism')) return 'media';
      return 'misc';
    })();
    mainCounts[main] = (mainCounts[main] || 0) + 1;
    const subs = Array.isArray(rec.subcategories) ? (rec.subcategories as string[]) : [];
    for (const s of subs) {
      subCounts[s] = (subCounts[s] || 0) + 1;
    }
  }

  return json({
    ok: true,
    categories: FIGURE_MAIN_TAXONOMY.map((cat) => ({
      id: cat.id,
      label: cat.label,
      shortLabel: cat.shortLabel,
      description: cat.description,
      profileLayout: cat.profileLayout,
      count: mainCounts[cat.id] || 0,
      subcategories: cat.subcategories.map((s) => ({
        id: s.id,
        label: s.label,
        count: subCounts[s.id] || 0,
      })),
    })),
    totalPublished: figures.length,
  });
}

/* ==================== 2. PUBLIC STANDALONE WORK DETAIL ==================== */

export async function handlePublicWorkDetailRequest(
  _request: Request,
  env: CombinedEnv,
  ownerTypeParam: string,
  workId: string
): Promise<Response> {
  const ownerType: WorkOwnerType | null =
    ownerTypeParam === 'figure' || ownerTypeParam === 'poet' ? ownerTypeParam : null;
  if (!ownerType || !workId.trim()) {
    return json({ ok: false, error: 'الطلب غير صالح.' }, 400);
  }

  const cfg = getDbConfig(env);
  if (!cfg) {
    return json({ ok: false, error: 'قاعدة البيانات غير متوفرة حالياً.' }, 503);
  }

  const params = new URLSearchParams({
    select: 'id,owner_type,owner_id,title,work_type,year_info,short_description,language,status,verified,created_at,updated_at',
    id: `eq.${workId.trim()}`,
    owner_type: `eq.${ownerType}`,
    status: 'eq.published',
    limit: '1',
  });

  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_works?${params.toString()}`, {
      method: 'GET',
      headers: { apikey: cfg.apiKey, Authorization: `Bearer ${cfg.apiKey}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      return json({ ok: false, error: 'ملف العمل غير متاح.' }, res.status === 404 ? 404 : 500);
    }
    const rows = (await res.json()) as EncyclopediaWorkRecord[];
    const work = rows?.[0];
    if (!work) return json({ ok: false, error: 'لم يُعثر على العمل المنشور.' }, 404);

    // Fetch minimal owner identity strictly within the same encyclopedia
    let owner: { id: string; slug: string; full_name: string; avatar_url: string | null } | null = null;
    if (ownerType === 'figure') {
      const fList = await listPublicFigures(env, { limit: 300 });
      const found = fList.ok ? fList.figures.find((x) => String(x.id) === String(work.owner_id)) : undefined;
      if (found) {
        owner = {
          id: String(found.id),
          slug: String(found.slug),
          full_name: String(found.full_name),
          avatar_url: typeof found.avatar_url === 'string' ? found.avatar_url : null,
        };
      }
    } else {
      const pList = await listPublicPoets(env, { limit: 300 });
      const found = pList.ok ? pList.poets.find((x) => String(x.id) === String(work.owner_id)) : undefined;
      if (found) {
        owner = {
          id: String(found.id),
          slug: String(found.slug),
          full_name: String(found.full_name),
          avatar_url: typeof found.avatar_url === 'string' ? found.avatar_url : null,
        };
      }
    }

    return json({
      ok: true,
      ownerType,
      work: stripPublicWorkFields(work as unknown as Record<string, unknown>),
      owner,
    });
  } catch {
    return json({ ok: false, error: 'تعذّر تحميل تفاصيل العمل.' }, 502);
  }
}

/* ==================== 3. STAFF TARGETED FIGURE ENRICHMENT ==================== */

export async function handleEnrichFigureRequest(
  request: Request,
  env: CombinedEnv,
  figureId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ mode?: EnrichMode; importWorks?: boolean }>(request);
  const mode: EnrichMode = body?.mode || 'missing_only';

  const figsRes = await listStaffFigures(env, vaultAuth);
  if (!figsRes.ok) return json({ ok: false, error: figsRes.error }, figsRes.status);
  const existing = figsRes.figures.find((f) => f.id === figureId);
  if (!existing) return json({ ok: false, error: 'الشخصية غير موجودة.' }, 404);

  const enriched = await enrichFigureProfile({
    fullName: existing.full_name,
    englishName: existing.english_name,
    knownSourceRef: existing.source_ref,
    mode,
    env,
    existingRecord: existing as unknown as Record<string, unknown>,
  });

  if (enriched.rejectedAsPrimaryPoet) {
    return json({
      ok: false,
      rejectedAsPrimaryPoet: true,
      error: 'رُصد أن الشخصية صفتها الأساسية شاعر؛ تم إيقاف الدمج لحماية فصل الموسوعتين.',
      warnings: enriched.warnings,
    }, 422);
  }

  // Optionally save newly discovered works into independent `encyclopedia_works`
  let worksSaved = 0;
  if (body?.importWorks !== false && enriched.discoveredWorks.length > 0 && (mode === 'full' || mode === 'missing_only' || mode === 'works')) {
    for (const w of enriched.discoveredWorks.slice(0, 12)) {
      const wr = await createWorkRecord(env, vaultAuth, {
        owner_type: 'figure',
        owner_id: existing.id,
        title: w.title,
        work_type: w.workType,
        year_info: w.yearInfo,
        short_description: w.shortDescription,
        language: w.language,
        external_ref: w.externalRef || null,
        source_name: w.sourceName,
        source_url: w.sourceUrl || null,
        rights_status: w.rightsStatus,
        rights_note: w.rightsNote,
        status: 'draft',
      });
      if (wr.ok) worksSaved += 1;
    }
  }

  // Load saved works count for honest completeness
  const worksRes = await listStaffWorks(env, vaultAuth, 'figure', existing.id);
  const savedWorksCount = worksRes.ok ? worksRes.works.length : 0;

  const existingRec = existing as unknown as Record<string, unknown>;
  const mergedPatch: Record<string, unknown> = {
    english_name: mergeTextField(existing.english_name, enriched.englishName),
    aliases: mergeUniqueStringArray(existing.aliases, enriched.aliases, 15),
    birth_info: mergeTextField(existing.birth_info, enriched.birthInfo, 2),
    birth_place: mergeTextField(existing.birth_place, enriched.birthPlace, 2),
    death_info: mergeTextField(existing.death_info, enriched.deathInfo, 2),
    nationality: mergeTextField(existing.nationality, enriched.nationality, 2),
    primary_role: mergeTextField(existing.primary_role, enriched.primaryRole, 5),
    short_bio: mergeTextField(existing.short_bio, enriched.shortBio, 20),
    biography: mergeTextField(existing.biography, enriched.biography, 40),
    early_life: mergeTextField(existing.early_life, enriched.earlyLife, 30),
    career: mergeTextField(existing.career, enriched.career, 30),
    milestones: mergeUniqueStringArray(existing.milestones, enriched.milestones, 20),
    achievements: mergeUniqueStringArray(existing.achievements, enriched.achievements, 20),
    awards: mergeUniqueStringArray(existing.awards, enriched.awards, 20),
    // Never overwrite published status!
    status: existing.status,
    last_synced_at: new Date().toISOString(),
  };

  // Optional Migration 016 fields
  const extendedFields: Record<string, unknown> = {
    original_name: mergeTextField(existingRec.original_name, enriched.originalName, 2),
    death_place: mergeTextField(existingRec.death_place, enriched.deathPlace, 2),
    education: mergeTextField(existingRec.education, enriched.education, 5),
    positions: mergePositionEntries(existingRec.positions, enriched.positions),
    ideas_theories: mergeUniqueStringArray(existingRec.ideas_theories, enriched.ideasTheories, 15),
    notable_events: mergeUniqueStringArray(existingRec.notable_events, enriched.notableEvents, 15),
    timeline: mergeTimelineEntries(existingRec.timeline, enriched.timeline),
    last_enriched_at: new Date().toISOString(),
  };

  if (mode === 'full' || mode === 'classification' || !existingRec.primary_category || existingRec.primary_category === 'misc') {
    extendedFields.primary_category = enriched.classification.primaryCategory;
    extendedFields.subcategories = mergeUniqueStringArray(existingRec.subcategories, enriched.classification.subcategories, 10);
    extendedFields.classification_status = enriched.classification.classificationStatus;
    extendedFields.classification_reason = enriched.classification.classificationReason;
    mergedPatch.categories = enriched.classification.legacyCategories;
  }

  const finalScore = computeFigureCompleteness(
    { ...existingRec, ...mergedPatch, ...extendedFields },
    savedWorksCount
  );
  extendedFields.completeness_score = finalScore.score;
  extendedFields.missing_fields = finalScore.missingFields;

  // Attempt save with Migration 016 columns first; fall back cleanly to base columns if Migration 016 isn't applied yet
  let upd = await updateFigureRecord(env, vaultAuth, existing.id, { ...mergedPatch, ...extendedFields });
  let schema016Applied = true;
  if (!upd.ok && upd.status === 400) {
    schema016Applied = false;
    upd = await updateFigureRecord(env, vaultAuth, existing.id, mergedPatch);
  }

  if (!upd.ok) {
    return json({ ok: false, error: upd.error }, upd.status);
  }

  const diffs = computeFieldDiffs(existingRec, [
    { field: 'english_name', label: 'الاسم الإنجليزي', incoming: enriched.englishName },
    { field: 'birth_info', label: 'تاريخ الميلاد', incoming: enriched.birthInfo, minConflictLen: 3 },
    { field: 'birth_place', label: 'مكان الميلاد', incoming: enriched.birthPlace },
    { field: 'death_info', label: 'تاريخ الوفاة', incoming: enriched.deathInfo, minConflictLen: 3 },
    { field: 'death_place', label: 'مكان الوفاة', incoming: enriched.deathPlace },
    { field: 'nationality', label: 'الجنسية', incoming: enriched.nationality },
    { field: 'primary_role', label: 'التخصص والمهنة', incoming: enriched.primaryRole },
    { field: 'short_bio', label: 'النبذة التعريفية', incoming: enriched.shortBio, minConflictLen: 20 },
    { field: 'biography', label: 'السيرة الموسوعية', incoming: enriched.biography, minConflictLen: 40 },
    { field: 'early_life', label: 'النشأة والطفولة', incoming: enriched.earlyLife, minConflictLen: 30 },
    { field: 'education', label: 'التعليم والدراسة', incoming: enriched.education, minConflictLen: 10 },
    { field: 'career', label: 'المسيرة المهنية', incoming: enriched.career, minConflictLen: 30 },
  ]);

  return json({
    ok: true,
    figure: upd.figure,
    worksSaved,
    completeness: finalScore,
    classification: enriched.classification,
    connectors: enriched.connectors,
    schema016Applied,
    warnings: enriched.warnings,
    ...diffs,
  });
}

/* ==================== 4. STAFF TARGETED POET ENRICHMENT ==================== */

export async function handleEnrichPoetRequest(
  request: Request,
  env: CombinedEnv,
  poetId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ mode?: EnrichMode; importWorks?: boolean; importPoems?: boolean }>(request);
  const mode: EnrichMode = body?.mode || 'missing_only';

  const poetsRes = await listStaffPoets(env, vaultAuth);
  if (!poetsRes.ok) return json({ ok: false, error: poetsRes.error }, poetsRes.status);
  const existing = poetsRes.poets.find((p) => p.id === poetId);
  if (!existing) return json({ ok: false, error: 'الشاعر غير موجود.' }, 404);

  const enriched = await enrichPoetProfile({
    fullName: existing.full_name,
    englishName: existing.english_name,
    knownSourceRef: existing.source_ref,
    poetryStyle: existing.origin_scope === 'global' ? 'global' : 'all',
    mode,
    env,
    existingRecord: existing as unknown as Record<string, unknown>,
  });

  let worksSaved = 0;
  if (body?.importWorks !== false && enriched.discoveredWorks.length > 0 && (mode === 'full' || mode === 'missing_only' || mode === 'works')) {
    for (const w of enriched.discoveredWorks.slice(0, 12)) {
      const wr = await createWorkRecord(env, vaultAuth, {
        owner_type: 'poet',
        owner_id: existing.id,
        title: w.title,
        work_type: w.workType,
        year_info: w.yearInfo,
        short_description: w.shortDescription,
        language: w.language,
        external_ref: w.externalRef || null,
        source_name: w.sourceName,
        source_url: w.sourceUrl || null,
        rights_status: w.rightsStatus,
        rights_note: w.rightsNote,
        status: 'draft',
      });
      if (wr.ok) worksSaved += 1;
    }
  }

  let poemsSaved = 0;
  if (body?.importPoems !== false && enriched.discoveredPoems.length > 0 && (mode === 'full' || mode === 'missing_only' || mode === 'poems')) {
    for (const p of enriched.discoveredPoems.slice(0, 8)) {
      const pr = await importDiscoveredPoemToArticles(env, vaultAuth, {
        poetId: existing.id,
        poetName: existing.full_name,
        candidate: p,
      });
      if (pr.ok) poemsSaved += 1;
    }
  }

  const worksRes = await listStaffWorks(env, vaultAuth, 'poet', existing.id);
  const savedWorksCount = worksRes.ok ? worksRes.works.length : 0;

  const existingRec = existing as unknown as Record<string, unknown>;
  const basePatch: Record<string, unknown> = {
    short_bio: mergeTextField(existing.short_bio, enriched.shortBio, 20),
    literary_biography: mergeTextField(existing.literary_biography, enriched.literaryBiography, 40),
    country: existing.country && existing.country !== 'غير محدد' ? existing.country : enriched.country || existing.country,
    birth_info: mergeTextField(existing.birth_info, enriched.birthInfo, 2),
    death_info: mergeTextField(existing.death_info, enriched.deathInfo, 2),
    aliases: mergeUniqueStringArray(existing.aliases, enriched.aliases, 15),
    awards: mergeUniqueStringArray(existing.awards, enriched.awards, 20),
    notable_works: mergeUniqueStringArray(existing.notable_works, enriched.discoveredWorks.map((w) => w.title), 25),
    // Never overwrite published status!
    status: existing.status,
  };

  const extendedFields: Record<string, unknown> = {
    literary_name: mergeTextField(existingRec.literary_name, enriched.literaryName, 2),
    birth_place: mergeTextField(existingRec.birth_place, enriched.birthPlace, 2),
    death_place: mergeTextField(existingRec.death_place, enriched.deathPlace, 2),
    early_life: mergeTextField(existingRec.early_life, enriched.earlyLife, 30),
    education: mergeTextField(existingRec.education, enriched.education, 5),
    social_literary_life: mergeTextField(existingRec.social_literary_life, enriched.socialLiteraryLife, 30),
    poetic_beginnings: mergeTextField(existingRec.poetic_beginnings, enriched.poeticBeginnings, 30),
    development_stages: mergeTextField(existingRec.development_stages, enriched.developmentStages, 30),
    style_characteristics: mergeTextField(existingRec.style_characteristics, enriched.styleCharacteristics, 30),
    themes_covered: mergeUniqueStringArray(existingRec.themes_covered, enriched.themesCovered, 16),
    era_context: mergeTextField(existingRec.era_context, enriched.eraContext, 30),
    milestones: mergeUniqueStringArray(existingRec.milestones, enriched.milestones, 20),
    timeline: mergeTimelineEntries(existingRec.timeline, enriched.timeline),
    last_enriched_at: new Date().toISOString(),
  };

  const finalScore = computePoetCompleteness(
    { ...existingRec, ...basePatch, ...extendedFields },
    savedWorksCount,
    (existing.published_poems_count || 0) + poemsSaved
  );
  extendedFields.completeness_score = finalScore.score;
  extendedFields.missing_fields = finalScore.missingFields;

  let upd = await updatePoetRecord(env, vaultAuth, existing.id, { ...basePatch, ...extendedFields });
  let schema016Applied = true;
  if (!upd.ok && upd.status === 400) {
    schema016Applied = false;
    upd = await updatePoetRecord(env, vaultAuth, existing.id, basePatch);
  }

  if (!upd.ok) return json({ ok: false, error: upd.error }, upd.status);

  const diffs = computeFieldDiffs(existingRec, [
    { field: 'country', label: 'البلد / الجنسية', incoming: enriched.country },
    { field: 'birth_info', label: 'تاريخ الميلاد', incoming: enriched.birthInfo, minConflictLen: 3 },
    { field: 'birth_place', label: 'مكان الميلاد', incoming: enriched.birthPlace },
    { field: 'death_info', label: 'تاريخ الوفاة', incoming: enriched.deathInfo, minConflictLen: 3 },
    { field: 'death_place', label: 'مكان الوفاة', incoming: enriched.deathPlace },
    { field: 'short_bio', label: 'النبذة التعريفية', incoming: enriched.shortBio, minConflictLen: 20 },
    { field: 'literary_biography', label: 'السيرة الأدبية', incoming: enriched.literaryBiography, minConflictLen: 40 },
    { field: 'early_life', label: 'النشأة والطفولة', incoming: enriched.earlyLife, minConflictLen: 30 },
    { field: 'education', label: 'التعليم والدراسة', incoming: enriched.education, minConflictLen: 10 },
    { field: 'poetic_beginnings', label: 'بداية التجربة الشعرية', incoming: enriched.poeticBeginnings, minConflictLen: 25 },
    { field: 'style_characteristics', label: 'الأسلوب والخصائص', incoming: enriched.styleCharacteristics, minConflictLen: 30 },
  ]);

  return json({
    ok: true,
    poet: upd.poet,
    worksSaved,
    poemsSaved,
    completeness: finalScore,
    connectors: enriched.connectors,
    schema016Applied,
    warnings: enriched.warnings,
    ...diffs,
  });
}

/* ==================== 5. STAFF CLASSIFICATION & IDENTITY REVIEW ==================== */

export async function handleReviewFigureRequest(
  request: Request,
  env: CombinedEnv,
  figureId: string
): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'PATCH') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{
    primary_category?: string;
    subcategories?: string[];
    classification_status?: 'verified' | 'needs_review' | 'misc_fallback';
    identity_reviewed?: boolean;
    approvePublish?: boolean;
  }>(request);

  if (!body) return json({ ok: false, error: 'بيانات المراجعة غير صالحة.' }, 400);

  const patch: Record<string, unknown> = {};
  if (body.primary_category) {
    const def = getMainCategoryDef(body.primary_category);
    patch.primary_category = def.id;
  }
  if (Array.isArray(body.subcategories)) patch.subcategories = body.subcategories;
  if (body.classification_status) patch.classification_status = body.classification_status;
  if (typeof body.identity_reviewed === 'boolean') patch.identity_reviewed = body.identity_reviewed;
  if (body.approvePublish === true) {
    patch.status = 'published';
    patch.verified = true;
    patch.identity_reviewed = true;
  }

  const upd = await updateFigureRecord(env, vaultAuth, figureId, patch);
  if (!upd.ok) return json({ ok: false, error: upd.error }, upd.status);
  return json({ ok: true, figure: upd.figure });
}
