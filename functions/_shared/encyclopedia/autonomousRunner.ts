/**
 * Autonomous Multi-Engine Discovery & Research Runner for ALMASAHA.
 *
 * CRITICAL INVARIANT — ZERO AUTO-PUBLISH:
 * - There is NO code path in this module that ever sets `status = 'published'`
 *   or `review_stage = 'published_by_admin'`.
 * - Every newly discovered poet, figure, poem, diwan, book, or work enters
 *   the Review Queue with status `draft` or `in_review` and an honest
 *   `review_stage` (`discovered` -> `enriching` -> `ready_for_review` /
 *   `needs_completion` / `needs_verification`).
 * - Poets & Figures remain strictly separated across every engine.
 * - Uses atomic DB lease locks & durable checkpoints so cron ticks can run
 *   safely without duplicates and resume paused/interrupted jobs.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  computeNextRunAt,
  findPossibleDuplicate,
  type AutonomousEngineId,
  type EngineConfigRecord,
  type ReviewStage,
} from '../../../src/lib/autonomousDiscoveryConfig.ts';
import { normalizeEncyclopediaKey, type PoetOriginScope, type WorkType } from '../../../src/lib/encyclopediaConfig.ts';
import { inferOriginScope, type FigureOriginScope } from '../../../src/lib/figuresConfig.ts';
import { slugifyPoetName } from '../../../src/lib/poetsConfig.ts';
import { evaluatePoemImportGate } from '../../../src/lib/poemVerification.ts';
import {
  computeFigureCompleteness,
  computePoetCompleteness,
  mergePositionEntries,
  mergeTextField,
  mergeTimelineEntries,
  mergeUniqueStringArray,
} from '../../../src/lib/profileCompleteness.ts';
import { discoverPoetsOnly } from './poetsDiscovery.ts';
import { discoverFiguresOnly } from './figuresDiscovery.ts';
import {
  searchPoemsMultiSource,
  searchWorksMultiSource,
  type MultiSourceEnv,
} from './multiSource.ts';
import { enrichFigureProfile, enrichPoetProfile } from './profileEnrichment.ts';
import { autoAttachPortraitForEntity } from './portraitEngine.ts';
import {
  acquireEngineLock,
  createDiscoveryRun,
  getDiscoveryRunById,
  listEngineConfigs,
  releaseEngineLock,
  updateDiscoveryRun,
} from './autonomousStore.ts';

type CombinedEnv = AiRuntimeEnv & GlobalMediaRuntimeEnv & MultiSourceEnv;

export interface EngineExecutionResult {
  ok: boolean;
  engineId: AutonomousEngineId;
  runId: string | null;
  skipped?: boolean;
  skipReason?: string;
  discoveredCount: number;
  readyForReviewCount: number;
  needsVerificationCount: number;
  duplicatesSkippedCount: number;
  imagesAttachedCount: number;
  failedCount: number;
  summaryNote: string;
  errors: Array<{ at: string; item?: string; error: string }>;
  dryRunItems?: Array<{
    domain: 'poets' | 'figures' | 'poems' | 'works';
    title: string;
    status: 'draft' | 'in_review';
    reviewStage: ReviewStage;
    duplicateFlagged?: boolean;
    reason?: string;
  }>;
}

function getDbConfig(env: AiRuntimeEnv): { url: string; apiKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !apiKey) return null;
  return { url, apiKey };
}

function makeServiceHeaders(env: AiRuntimeEnv): Record<string, string> {
  const cfg = getDbConfig(env);
  if (!cfg) return {};
  return {
    apikey: cfg.apiKey,
    Authorization: `Bearer ${cfg.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

/** Strict rotation scopes so repeated runs cover Iraqi, Arab & Global domains. */
const POET_SCOPES: PoetOriginScope[] = ['iraqi', 'arab', 'global'];
const FIGURE_SCOPES: FigureOriginScope[] = ['iraqi', 'arab', 'global'];

async function safeGetRows(env: AiRuntimeEnv, path: string): Promise<Array<Record<string, unknown>>> {
  const cfg = getDbConfig(env);
  if (!cfg) return [];
  try {
    const r = await fetch(`${cfg.url}/rest/v1/${path}`, {
      method: 'GET',
      headers: makeServiceHeaders(env),
    });
    if (!r.ok) return [];
    const d = await r.json();
    return Array.isArray(d) ? d : [];
  } catch {
    return [];
  }
}

async function safeInsert(
  env: AiRuntimeEnv,
  table: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; row?: Record<string, unknown>; error?: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'db_unavailable' };
  // HARD SAFETY GUARD: refuse to ever insert status='published' from autonomous runner
  if (payload.status === 'published') {
    payload = { ...payload, status: 'in_review' };
  }
  if (payload.review_stage === 'published_by_admin') {
    payload = { ...payload, review_stage: 'ready_for_review' };
  }
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${table}`, {
      method: 'POST',
      headers: { ...makeServiceHeaders(env), Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt.slice(0, 180) };
    }
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return { ok: true, status: res.status, row: rows?.[0] };
  } catch (err) {
    return { ok: false, status: 502, error: err instanceof Error ? err.message : 'network_error' };
  }
}

async function safePatch(
  env: AiRuntimeEnv,
  table: string,
  id: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const cfg = getDbConfig(env);
  if (!cfg || !id) return false;
  // HARD SAFETY GUARD: never mutate status to 'published'
  if (payload.status === 'published') {
    payload = { ...payload, status: 'in_review' };
  }
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { ...makeServiceHeaders(env), Prefer: 'return=minimal' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Dry-run capable core executor (allows live verification against external sources
 * without requiring local Supabase credentials, while proving zero auto-publish).
 */
export async function executeEngineBatch(params: {
  env: CombinedEnv;
  engineId: AutonomousEngineId;
  config: EngineConfigRecord;
  triggerType: 'cron' | 'manual' | 'resume';
  vaultAuth?: VaultAuthContext;
  resumeRunId?: string;
  dryRun?: boolean;
}): Promise<EngineExecutionResult> {
  const { env, engineId, config, triggerType, vaultAuth, resumeRunId, dryRun = false } = params;
  const errors: Array<{ at: string; item?: string; error: string }> = [];
  const dryRunItems: NonNullable<EngineExecutionResult['dryRunItems']> = [];

  const result: EngineExecutionResult = {
    ok: true,
    engineId,
    runId: null,
    discoveredCount: 0,
    readyForReviewCount: 0,
    needsVerificationCount: 0,
    duplicatesSkippedCount: 0,
    imagesAttachedCount: 0,
    failedCount: 0,
    summaryNote: '',
    errors,
    ...(dryRun ? { dryRunItems } : {}),
  };

  const lockOwner = `${engineId}-${triggerType}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  let runId: string | null = resumeRunId || null;
  let lockAcquired = false;

  try {
    if (!dryRun) {
      const lock = await acquireEngineLock(env, engineId, lockOwner, 240, true);
      if (!lock.acquired) {
        return {
          ...result,
          ok: true,
          skipped: true,
          skipReason: lock.reason === 'already_locked'
            ? 'المهمة قيد التنفيذ حالياً من عملية أخرى (تم منع التكرار).'
            : `تعذّر حجز القفل (${lock.reason}).`,
          summaryNote: 'تخطي آمن لمنع التداخل والتكرار.',
        };
      }
      lockAcquired = true;

      if (resumeRunId) {
        const existingRun = await getDiscoveryRunById(env, resumeRunId, undefined, true);
        if (!existingRun || existingRun.status === 'cancelled' || existingRun.status === 'completed') {
          return {
            ...result,
            skipped: true,
            skipReason: 'هذه المهمة مكتملة أو ملغاة بالفعل.',
          };
        }
        await updateDiscoveryRun(env, resumeRunId, { status: 'running', run_lock_token: lockOwner });
        runId = resumeRunId;
      } else {
        const created = await createDiscoveryRun(
          env,
          vaultAuth,
          {
            engine_id: engineId,
            trigger_type: triggerType,
            target_results: config.target_results,
            batch_size: config.batch_size,
            run_lock_token: lockOwner,
          },
          true
        );
        runId = created?.id || null;
      }
      result.runId = runId;
    }

    const batchSize = Math.max(1, Math.min(12, config.batch_size || 4));
    const target = Math.max(1, Math.min(30, config.target_results || 10));
    const rotationIdx = (config.total_runs || 0) % 3;

    /* -------------------- 1. POETS DISCOVERY -------------------- */
    if (engineId === 'poets_discovery') {
      const existingPoets = dryRun
        ? []
        : await safeGetRows(env, 'poets?select=id,full_name,normalized_name,source_ref,status&limit=1000');
      const skipNames = new Set<string>(
        existingPoets.map((p) => normalizeEncyclopediaKey(String(p.normalized_name || p.full_name || ''))).filter(Boolean)
      );
      const skipRefs = new Set<string>(
        existingPoets.map((p) => String(p.source_ref || '')).filter(Boolean)
      );
      const scope = POET_SCOPES[rotationIdx];
      const disc = await discoverPoetsOnly({
        originScope: scope,
        limit: Math.min(target, batchSize * 2),
        offset: (config.total_runs || 0) * batchSize,
        skipNormalizedNames: config.refresh_completed ? undefined : skipNames,
        skipExternalRefs: config.refresh_completed ? undefined : skipRefs,
      });

      for (const c of (disc.candidates || []).slice(0, batchSize)) {
        const dup = findPossibleDuplicate(
          c.fullName,
          existingPoets.map((r) => ({ id: String(r.id), full_name: String(r.full_name || '') })),
          (r) => r.full_name
        );
        if (dup.exact && !config.refresh_completed) {
          result.duplicatesSkippedCount += 1;
          continue;
        }
        const stage: ReviewStage = dup.uncertain
          ? 'needs_verification'
          : c.shortBio.length >= 60
            ? 'ready_for_review'
            : 'needs_completion';

        if (dryRun) {
          result.discoveredCount += 1;
          if (stage === 'ready_for_review') result.readyForReviewCount += 1;
          if (stage === 'needs_verification') result.needsVerificationCount += 1;
          dryRunItems.push({
            domain: 'poets',
            title: c.fullName,
            status: 'in_review',
            reviewStage: stage,
            duplicateFlagged: Boolean(dup.uncertain),
          });
          continue;
        }

        const inserted = await safeInsert(env, 'poets', {
          full_name: c.fullName,
          normalized_name: c.normalizedName || normalizeEncyclopediaKey(c.fullName),
          english_name: c.englishName || '',
          slug: `${slugifyPoetName(c.fullName)}-${Date.now().toString(36).slice(-4)}`,
          aliases: c.aliases || [],
          origin_scope: c.originScope || scope,
          era: c.era || 'غير محدد',
          country: c.country || 'غير محدد',
          birth_info: c.birthInfo || '',
          death_info: c.deathInfo || '',
          poetic_school: c.poeticSchool || '',
          short_bio: c.shortBio || '',
          literary_biography: c.literaryBiography || c.shortBio || '',
          notable_works: c.notableWorks || [],
          source_name: c.sourceName,
          source_url: c.sourceUrl || null,
          source_ref: c.sourceRef || null,
          rights_status: c.rightsStatus || 'needs_review',
          rights_note: c.rightsNote || 'جُلب تلقائياً — يتطلب موافقة المدير قبل النشر.',
          status: 'in_review', // NEVER published
          review_stage: stage,
          is_duplicate_flagged: Boolean(dup.uncertain),
          duplicate_of_id: dup.uncertain ? dup.uncertain.id : null,
          discovered_by_engine: engineId,
        });
        if (inserted.ok) {
          result.discoveredCount += 1;
          if (stage === 'ready_for_review') result.readyForReviewCount += 1;
          if (stage === 'needs_verification') result.needsVerificationCount += 1;
          // Attempt real portrait attachment safely (never publishes)
          if (inserted.row?.id) {
            try {
              const p = await autoAttachPortraitForEntity({
                env,
                vaultAuth: vaultAuth || { userId: 'system-cron', accessToken: '' },
                subjectType: 'poet',
                subjectId: String(inserted.row.id),
                name: c.fullName,
                englishName: c.englishName,
                country: c.country,
              });
              if (p.ok && p.portraitUrl) result.imagesAttachedCount += 1;
            } catch {
              // Non-fatal
            }
          }
        } else if (inserted.status === 409) {
          result.duplicatesSkippedCount += 1;
        } else {
          result.failedCount += 1;
          errors.push({ at: new Date().toISOString(), item: c.fullName, error: inserted.error || `HTTP ${inserted.status}` });
        }
      }
      result.summaryNote = `تم فحص نطاق (${scope}): ${result.discoveredCount} شاعر جديد في قائمة المراجعة، ${result.duplicatesSkippedCount} مكرر مستبعد.`;
    }

    /* -------------------- 2. FIGURES DISCOVERY (NO POETS!) -------------------- */
    else if (engineId === 'figures_discovery') {
      const existingFigures = dryRun
        ? []
        : await safeGetRows(env, 'figures?select=id,full_name,normalized_name,source_ref,status&limit=1000');
      const existingPoets = dryRun
        ? []
        : await safeGetRows(env, 'poets?select=normalized_name,full_name&limit=1000');

      const skipNames = new Set<string>(
        existingFigures.map((f) => normalizeEncyclopediaKey(String(f.normalized_name || f.full_name || ''))).filter(Boolean)
      );
      const skipRefs = new Set<string>(
        existingFigures.map((f) => String(f.source_ref || '')).filter(Boolean)
      );
      const excludePoets = new Set<string>(
        existingPoets.map((p) => normalizeEncyclopediaKey(String(p.normalized_name || p.full_name || ''))).filter(Boolean)
      );
      const scope = FIGURE_SCOPES[rotationIdx];
      const disc = await discoverFiguresOnly({
        originScope: scope,
        category: 'all',
        limit: Math.min(target, batchSize * 2),
        offset: (config.total_runs || 0) * batchSize,
        skipNormalizedNames: config.refresh_completed ? undefined : skipNames,
        skipExternalRefs: config.refresh_completed ? undefined : skipRefs,
        excludePoetNormalizedNames: excludePoets,
      });

      for (const c of (disc.candidates || []).slice(0, batchSize)) {
        const dup = findPossibleDuplicate(
          c.fullName,
          existingFigures.map((r) => ({ id: String(r.id), full_name: String(r.full_name || '') })),
          (r) => r.full_name
        );
        if (dup.exact && !config.refresh_completed) {
          result.duplicatesSkippedCount += 1;
          continue;
        }
        const stage: ReviewStage = dup.uncertain
          ? 'needs_verification'
          : c.shortBio.length >= 60 && c.primaryRole
            ? 'ready_for_review'
            : 'needs_completion';

        if (dryRun) {
          result.discoveredCount += 1;
          if (stage === 'ready_for_review') result.readyForReviewCount += 1;
          if (stage === 'needs_verification') result.needsVerificationCount += 1;
          dryRunItems.push({
            domain: 'figures',
            title: c.fullName,
            status: 'in_review',
            reviewStage: stage,
            duplicateFlagged: Boolean(dup.uncertain),
          });
          continue;
        }

        const inserted = await safeInsert(env, 'figures', {
          full_name: c.fullName,
          normalized_name: c.normalizedName || normalizeEncyclopediaKey(c.fullName),
          english_name: c.englishName || '',
          slug: `${slugifyPoetName(c.fullName)}-${Date.now().toString(36).slice(-4)}`,
          aliases: c.aliases || [],
          origin_scope: c.originScope || scope,
          categories: c.categories || [],
          primary_role: c.primaryRole || '',
          nationality: c.nationality || '',
          birth_place: c.birthPlace || '',
          birth_info: c.birthInfo || '',
          death_info: c.deathInfo || '',
          short_bio: c.shortBio || '',
          biography: c.biography || c.shortBio || '',
          source_name: c.sourceName,
          source_url: c.sourceUrl || null,
          source_ref: c.sourceRef || null,
          rights_status: c.rightsStatus || 'needs_review',
          rights_note: c.rightsNote || 'جُلب تلقائياً — يتطلب موافقة المدير قبل النشر.',
          status: 'in_review', // NEVER published
          review_stage: stage,
          is_duplicate_flagged: Boolean(dup.uncertain),
          duplicate_of_id: dup.uncertain ? dup.uncertain.id : null,
          discovered_by_engine: engineId,
        });
        if (inserted.ok) {
          result.discoveredCount += 1;
          if (stage === 'ready_for_review') result.readyForReviewCount += 1;
          if (stage === 'needs_verification') result.needsVerificationCount += 1;
          if (inserted.row?.id) {
            try {
              const p = await autoAttachPortraitForEntity({
                env,
                vaultAuth: vaultAuth || { userId: 'system-cron', accessToken: '' },
                subjectType: 'figure',
                subjectId: String(inserted.row.id),
                name: c.fullName,
                englishName: c.englishName,
                role: c.primaryRole,
                country: c.nationality,
              });
              if (p.ok && p.portraitUrl) result.imagesAttachedCount += 1;
            } catch {
              // Non-fatal
            }
          }
        } else if (inserted.status === 409) {
          result.duplicatesSkippedCount += 1;
        } else {
          result.failedCount += 1;
          errors.push({ at: new Date().toISOString(), item: c.fullName, error: inserted.error || `HTTP ${inserted.status}` });
        }
      }
      result.summaryNote = `تم فحص الشخصيات (${scope}): ${result.discoveredCount} شخصية جديدة في المراجعة، ${result.duplicatesSkippedCount} مكرر مستبعد.`;
    }

    /* -------------------- 3. POEMS DISCOVERY -------------------- */
    else if (engineId === 'poems_discovery') {
      const poets = dryRun
        ? [{ id: 'dry-shakespeare', full_name: 'William Shakespeare', english_name: 'William Shakespeare', origin_scope: 'global' }]
        : await safeGetRows(env, 'poets?select=id,full_name,english_name,origin_scope&order=updated_at.asc&limit=40');

      const targets = poets.slice(0, Math.min(2, batchSize));
      for (const poet of targets) {
        const poetId = String(poet.id);
        const poetName = String(poet.full_name || '');
        const existingPoems = dryRun
          ? []
          : await safeGetRows(env, `articles?kind=eq.poem&poet_id=eq.${encodeURIComponent(poetId)}&select=id,title,source_ref&limit=200`);

        const style = poet.origin_scope === 'global' ? 'global' : 'fusha';
        const res = await searchPoemsMultiSource({
          poetName,
          englishName: typeof poet.english_name === 'string' ? poet.english_name : undefined,
          poetryStyle: style,
          limit: batchSize,
        });

        for (const poem of (res.poems || []).slice(0, batchSize)) {
          const dup = findPossibleDuplicate(
            poem.title,
            existingPoems.map((r) => ({ id: String(r.id), title: String(r.title || '') })),
            (r) => r.title
          );
          if (dup.exact && !config.refresh_completed) {
            result.duplicatesSkippedCount += 1;
            continue;
          }
          const hasText = Boolean(poem.hasFullText && poem.fullText && poem.fullText.trim().length >= 24);
          const gate = evaluatePoemImportGate({
            title: poem.title,
            poetName: poem.poetName || poetName,
            bodyText: poem.fullText || '',
            metaText: poem.excerpt || '',
            requireBody: true,
          });
          // HARD REJECT: never save dictionaries, books, PDFs, studies, mismatched attribution, or textless stubs
          if (!gate.allowed || poem.attributionMismatch || !hasText) {
            result.failedCount += 1;
            errors.push({
              at: new Date().toISOString(),
              item: poem.title,
              error: poem.attributionMismatch
                ? 'تم الرفض: نسبة القصيدة لا تطابق الشاعر.'
                : !hasText
                  ? 'تم الرفض: لا يتوفر نص شعري كامل موثّق.'
                  : gate.reasons.join(' · '),
            });
            continue;
          }
          const stage: ReviewStage = dup.uncertain || !poem.attributionVerified ? 'needs_verification' : 'ready_for_review';

          if (dryRun) {
            result.discoveredCount += 1;
            if (stage === 'ready_for_review') result.readyForReviewCount += 1;
            else result.needsVerificationCount += 1;
            dryRunItems.push({
              domain: 'poems',
              title: `${poem.title} — ${poetName}`,
              status: 'in_review',
              reviewStage: stage,
              duplicateFlagged: Boolean(dup.uncertain),
            });
            continue;
          }

          const inserted = await safeInsert(env, 'articles', {
            title: poem.title,
            normalized_title: normalizeEncyclopediaKey(poem.title),
            slug: `${slugifyPoetName(poem.title)}-${Date.now().toString(36).slice(-5)}`,
            subtitle: poetName,
            excerpt: hasText ? poem.fullText!.trim().split('\n').slice(0, 2).join(' / ').slice(0, 240) : (poem.excerpt || '').slice(0, 240),
            body_text: hasText ? poem.fullText!.trim() : '',
            kind: 'poem',
            status: 'in_review', // NEVER published
            is_visible: false,
            poet_id: poetId,
            poem_theme: poem.poemTheme || null,
            source_ref: poem.externalRef || null,
            rights_status: hasText ? poem.rightsStatus : 'needs_review',
            rights_note: poem.rightsNote || 'جُلبت تلقائياً — تُراجع نسبتها وحقوقها قبل موافقة المدير.',
            internal_source_url: poem.sourceUrl || null,
            review_stage: stage,
            is_duplicate_flagged: Boolean(dup.uncertain),
            duplicate_of_id: dup.uncertain ? dup.uncertain.id : null,
            discovered_by_engine: engineId,
          });
          if (inserted.ok) {
            result.discoveredCount += 1;
            if (stage === 'ready_for_review') result.readyForReviewCount += 1;
            else result.needsVerificationCount += 1;
          } else if (inserted.status === 409) {
            result.duplicatesSkippedCount += 1;
          } else {
            result.failedCount += 1;
            errors.push({ at: new Date().toISOString(), item: poem.title, error: inserted.error || `HTTP ${inserted.status}` });
          }
        }
      }
      result.summaryNote = `فُحصت قصائد ${targets.length} شاعر: ${result.discoveredCount} قصيدة جديدة للمراجعة، ${result.duplicatesSkippedCount} مكرر مستبعد.`;
    }

    /* -------------------- 4 & 5. DIWANS, BOOKS & WORKS DISCOVERY -------------------- */
    else if (engineId === 'diwans_books_discovery' || engineId === 'works_discovery') {
      const ownerType: 'poet' | 'figure' =
        engineId === 'diwans_books_discovery' && rotationIdx % 2 === 0 ? 'poet' : 'figure';
      const table = ownerType === 'poet' ? 'poets' : 'figures';
      const owners = dryRun
        ? ownerType === 'poet'
          ? [{ id: 'dry-poet', full_name: 'William Shakespeare', english_name: 'William Shakespeare' }]
          : [{ id: 'dry-fig', full_name: 'علي الوردي', english_name: 'Ali Al-Wardi' }]
        : await safeGetRows(env, `${table}?select=id,full_name,english_name&order=updated_at.asc&limit=30`);

      for (const owner of owners.slice(0, Math.min(2, batchSize))) {
        const ownerId = String(owner.id);
        const ownerName = String(owner.full_name || '');
        const existingWorks = dryRun
          ? []
          : await safeGetRows(env, `encyclopedia_works?owner_type=eq.${ownerType}&owner_id=eq.${encodeURIComponent(ownerId)}&select=id,title&limit=100`);

        const wr = await searchWorksMultiSource({
          ownerType,
          ownerName,
          englishName: typeof owner.english_name === 'string' ? owner.english_name : undefined,
          limit: batchSize,
          env,
        });

        for (const w of (wr.works || []).slice(0, batchSize)) {
          const dup = findPossibleDuplicate(
            w.title,
            existingWorks.map((r) => ({ id: String(r.id), title: String(r.title || '') })),
            (r) => r.title
          );
          if (dup.exact && !config.refresh_completed) {
            result.duplicatesSkippedCount += 1;
            continue;
          }
          const stage: ReviewStage = dup.uncertain ? 'needs_verification' : 'ready_for_review';

          if (dryRun) {
            result.discoveredCount += 1;
            if (stage === 'ready_for_review') result.readyForReviewCount += 1;
            else result.needsVerificationCount += 1;
            dryRunItems.push({
              domain: 'works',
              title: `${w.title} (${ownerName})`,
              status: 'in_review',
              reviewStage: stage,
              duplicateFlagged: Boolean(dup.uncertain),
            });
            continue;
          }

          const inserted = await safeInsert(env, 'encyclopedia_works', {
            owner_type: ownerType,
            owner_id: ownerId,
            poet_id: ownerType === 'poet' ? ownerId : null,
            figure_id: ownerType === 'figure' ? ownerId : null,
            title: w.title,
            normalized_title: normalizeEncyclopediaKey(w.title),
            work_type: (w.workType || (ownerType === 'poet' ? 'diwan' : 'book')) as WorkType,
            year_info: w.yearInfo || '',
            short_description: w.shortDescription || '',
            language: w.language || 'ar',
            external_ref: w.externalRef || null,
            source_name: w.sourceName,
            source_url: w.sourceUrl || null,
            rights_status: w.rightsStatus || 'needs_review',
            rights_note: w.rightsNote || 'جُلب تلقائياً — يتطلب موافقة المدير قبل النشر.',
            status: 'in_review', // NEVER published
            review_stage: stage,
            is_duplicate_flagged: Boolean(dup.uncertain),
            duplicate_of_id: dup.uncertain ? dup.uncertain.id : null,
            discovered_by_engine: engineId,
          });
          if (inserted.ok) {
            result.discoveredCount += 1;
            if (stage === 'ready_for_review') result.readyForReviewCount += 1;
            else result.needsVerificationCount += 1;
          } else if (inserted.status === 409) {
            result.duplicatesSkippedCount += 1;
          } else {
            result.failedCount += 1;
            errors.push({ at: new Date().toISOString(), item: w.title, error: inserted.error || `HTTP ${inserted.status}` });
          }
        }
      }
      result.summaryNote = `فُحصت أعمال (${ownerType === 'poet' ? 'الشعراء' : 'الشخصيات'}): ${result.discoveredCount} عمل جديد للمراجعة، ${result.duplicatesSkippedCount} مكرر مستبعد.`;
    }

    /* -------------------- 6. PROFILE ENRICHMENT & PORTRAITS -------------------- */
    else if (engineId === 'profile_enrichment_images') {
      const enrichFigures = rotationIdx % 2 === 0;
      if (dryRun) {
        const sample = await enrichFigureProfile({ fullName: 'علي الوردي', mode: 'missing_only', env });
        result.discoveredCount = 1;
        result.readyForReviewCount = sample.completeness.isComplete ? 1 : 0;
        dryRunItems.push({
          domain: 'figures',
          title: `${sample.fullName} (اكتمال ${sample.completeness.score}%)`,
          status: 'in_review',
          reviewStage: sample.completeness.score >= 70 ? 'ready_for_review' : 'needs_completion',
        });
        result.summaryNote = `فحص استكمال تجريبي: ${sample.fullName} (${sample.completeness.score}%).`;
      } else if (enrichFigures) {
        const figs = await safeGetRows(
          env,
          `figures?select=*&completeness_score=lt.80&order=last_enriched_at.asc.nullsfirst&limit=${batchSize}`
        );
        for (const f of figs) {
          const enriched = await enrichFigureProfile({
            fullName: String(f.full_name || ''),
            englishName: String(f.english_name || ''),
            knownSourceRef: typeof f.source_ref === 'string' ? f.source_ref : null,
            mode: 'missing_only',
            env,
            existingRecord: f,
          });
          if (enriched.rejectedAsPrimaryPoet) {
            result.needsVerificationCount += 1;
            await safePatch(env, 'figures', String(f.id), { review_stage: 'needs_verification' });
            continue;
          }
          const score = computeFigureCompleteness({ ...f, short_bio: mergeTextField(f.short_bio, enriched.shortBio, 20) }, 0);
          await safePatch(env, 'figures', String(f.id), {
            short_bio: mergeTextField(f.short_bio, enriched.shortBio, 20),
            biography: mergeTextField(f.biography, enriched.biography, 40),
            birth_info: mergeTextField(f.birth_info, enriched.birthInfo, 2),
            death_info: mergeTextField(f.death_info, enriched.deathInfo, 2),
            birth_place: mergeTextField(f.birth_place, enriched.birthPlace, 2),
            positions: mergePositionEntries(f.positions, enriched.positions),
            timeline: mergeTimelineEntries(f.timeline, enriched.timeline),
            ideas_theories: mergeUniqueStringArray(f.ideas_theories, enriched.ideasTheories, 15),
            completeness_score: score.score,
            missing_fields: score.missingFields,
            last_enriched_at: new Date().toISOString(),
            // NEVER alter status of published items!
            ...(f.status !== 'published'
              ? { review_stage: score.score >= 70 ? 'ready_for_review' : 'needs_completion' }
              : {}),
          });
          if (!f.avatar_url) {
            const p = await autoAttachPortraitForEntity({
              env,
              vaultAuth: vaultAuth || { userId: 'system-cron', accessToken: '' },
              subjectType: 'figure',
              subjectId: String(f.id),
              name: String(f.full_name || ''),
              englishName: String(f.english_name || ''),
              role: String(f.primary_role || ''),
              country: String(f.nationality || ''),
            });
            if (p.ok && p.portraitUrl) result.imagesAttachedCount += 1;
          }
          result.discoveredCount += 1;
        }
        result.summaryNote = `استُكملت ${figs.length} شخصية غير مكتملة (${result.imagesAttachedCount} صورة جديدة).`;
      } else {
        const poets = await safeGetRows(
          env,
          `poets?select=*&completeness_score=lt.80&order=last_enriched_at.asc.nullsfirst&limit=${batchSize}`
        );
        for (const pt of poets) {
          const enriched = await enrichPoetProfile({
            fullName: String(pt.full_name || ''),
            englishName: String(pt.english_name || ''),
            mode: 'missing_only',
            env,
            existingRecord: pt,
          });
          const score = computePoetCompleteness(
            { ...pt, short_bio: mergeTextField(pt.short_bio, enriched.shortBio, 20) },
            0,
            Number(pt.published_poems_count || 0)
          );
          await safePatch(env, 'poets', String(pt.id), {
            short_bio: mergeTextField(pt.short_bio, enriched.shortBio, 20),
            literary_biography: mergeTextField(pt.literary_biography, enriched.literaryBiography, 40),
            timeline: mergeTimelineEntries(pt.timeline, enriched.timeline),
            completeness_score: score.score,
            missing_fields: score.missingFields,
            last_enriched_at: new Date().toISOString(),
            ...(pt.status !== 'published'
              ? { review_stage: score.score >= 70 ? 'ready_for_review' : 'needs_completion' }
              : {}),
          });
          result.discoveredCount += 1;
        }
        result.summaryNote = `استُكمل ${poets.length} شاعر غير مكتمل.`;
      }
    }

    if (!dryRun && runId) {
      await updateDiscoveryRun(env, runId, {
        status: result.failedCount > 0 && result.discoveredCount === 0 ? 'failed' : 'completed',
        discovered_count: result.discoveredCount,
        ready_for_review_count: result.readyForReviewCount,
        needs_verification_count: result.needsVerificationCount,
        duplicates_skipped_count: result.duplicatesSkippedCount,
        images_attached_count: result.imagesAttachedCount,
        failed_count: result.failedCount,
        error_log: errors,
        summary_note: result.summaryNote,
        completed_at: new Date().toISOString(),
      });
    }

    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unexpected_runner_error';
    errors.push({ at: new Date().toISOString(), error: msg });
    if (!dryRun && runId) {
      await updateDiscoveryRun(env, runId, {
        status: 'failed',
        error_message: msg,
        error_log: errors,
        failed_count: result.failedCount + 1,
        completed_at: new Date().toISOString(),
      });
    }
    return { ...result, ok: false, failedCount: result.failedCount + 1, summaryNote: msg };
  } finally {
    if (!dryRun && lockAcquired) {
      const nextRunAt = computeNextRunAt(Date.now(), config.schedule_preset, config.interval_hours);
      await releaseEngineLock(env, engineId, lockOwner, {
        last_status: result.ok ? 'completed' : 'failed',
        last_error: errors[0]?.error || null,
        last_run_at: new Date().toISOString(),
        next_run_at: nextRunAt,
        incrementRuns: true,
        addDiscovered: result.discoveredCount,
        addDuplicates: result.duplicatesSkippedCount,
      });
    }
  }
}

/**
 * Cron scheduler entry point: inspects master switch & all 6 engines,
 * runs due enabled engines sequentially within bounded batch limits.
 */
export async function runAutonomousCronTick(env: CombinedEnv): Promise<{
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  ran: EngineExecutionResult[];
}> {
  const cfgRes = await listEngineConfigs(env, undefined, true);
  if (!cfgRes.ok || !cfgRes.schemaReady) {
    return {
      ok: false,
      skipped: true,
      reason: cfgRes.error || 'قاعدة البيانات غير مهيّأة بعد (Migration 017).',
      ran: [],
    };
  }

  const master = cfgRes.configs.find((c) => c.engine_id === 'master');
  if (!master?.enabled) {
    return { ok: true, skipped: true, reason: 'المفتاح الرئيسي لمحركات الاكتشاف متوقف حالياً.', ran: [] };
  }

  const nowMs = Date.now();
  const ran: EngineExecutionResult[] = [];
  for (const cfg of cfgRes.configs) {
    if (cfg.engine_id === 'master') continue;
    if (!cfg.enabled) continue;
    const dueMs = cfg.next_run_at ? Date.parse(cfg.next_run_at) : 0;
    if (Number.isFinite(dueMs) && dueMs > nowMs) continue;

    // Run one due engine per tick for predictable latency on Cloudflare Cron
    const res = await executeEngineBatch({
      env,
      engineId: cfg.engine_id,
      config: cfg,
      triggerType: 'cron',
    });
    ran.push(res);
    break;
  }

  return { ok: true, ran };
}
