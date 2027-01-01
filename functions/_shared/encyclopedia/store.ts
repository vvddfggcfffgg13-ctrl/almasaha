/**
 * Supabase PostgREST persistence layer for ALMASAHA's unified Figures
 * Encyclopedia (`public.figures`), unified poet <-> figure identity linking,
 * resumable bulk jobs (`public.encyclopedia_import_jobs`), and dashboard stats.
 *
 * SECURITY & INTEGRITY:
 *   - Public reads return `status = 'published'` ONLY.
 *   - Staff mutations pass caller's verified JWT (RLS `public.is_staff()`).
 *   - Never invents fake DB records; returns honest `migrationRequired` diagnostics
 *     when Supabase isn't configured or migration 014 isn't applied.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  inferOriginScope,
  matchUnifiedPerson,
  normalizeFigureName,
  slugifyFigureName,
  type EncyclopediaImportJob,
  type EncyclopediaJobType,
  type EncyclopediaStats,
  type FigureCategoryId,
  type FigureOriginScope,
  type FigureRecord,
  type FigureReference,
  type FigureWorkItem,
  type PortraitStatus,
} from '../../../src/lib/figuresConfig.ts';
import { stripPublicFigureFields, stripPublicWorkFields } from '../../../src/lib/encyclopediaConfig.ts';
import type { PoetRecord, PoetStatus, RightsStatus } from '../../../src/lib/poetsConfig.ts';
import { listStaffPoets } from '../poets/store.ts';

function getDbConfig(env: AiRuntimeEnv): { url: string; apiKey: string; serviceRole: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey, serviceRole };
}

function buildHeaders(env: AiRuntimeEnv, vaultAuth?: VaultAuthContext): Record<string, string> {
  const cfg = getDbConfig(env);
  if (!cfg) return {};
  const bearer = vaultAuth?.accessToken || cfg.apiKey;
  return {
    apikey: cfg.apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function isMissingTableError(status: number, bodyText: string): boolean {
  const lower = (bodyText || '').toLowerCase();
  return (
    status === 404 ||
    lower.includes('42p01') ||
    lower.includes('pgrst205') ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist')
  );
}

export interface EncyclopediaSchemaDiagnostics {
  configured: boolean;
  ready: boolean;
  missingTables: string[];
  migrationFile: string;
  messageAr: string;
}

export async function inspectEncyclopediaSchema(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext
): Promise<EncyclopediaSchemaDiagnostics> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return {
      configured: false,
      ready: false,
      missingTables: ['public.figures', 'public.encyclopedia_import_jobs'],
      migrationFile: 'supabase/migrations/014_unified_encyclopedia_figures_and_portraits.sql',
      messageAr: 'متغيرات اتصال Supabase غير مضبوطة في هذه البيئة.',
    };
  }

  const headers = buildHeaders(env, vaultAuth);
  const missingTables: string[] = [];

  await Promise.all(
    [
      { path: 'figures?select=id&limit=1', label: 'public.figures' },
      { path: 'encyclopedia_import_jobs?select=id&limit=1', label: 'public.encyclopedia_import_jobs' },
    ].map(async ({ path, label }) => {
      try {
        const res = await fetch(`${cfg.url}/rest/v1/${path}`, { method: 'GET', headers });
        if (res.ok) return;
        const txt = await res.text().catch(() => '');
        if (isMissingTableError(res.status, txt)) missingTables.push(label);
      } catch {
        missingTables.push(label);
      }
    })
  );

  const ready = missingTables.length === 0;
  return {
    configured: true,
    ready,
    missingTables,
    migrationFile: 'supabase/migrations/014_unified_encyclopedia_figures_and_portraits.sql',
    messageAr: ready
      ? 'مخطط موسوعة الشخصيات والمزامنة الجماعية مكتمل وجاهز في Supabase.'
      : `مخطط قاعدة البيانات يحتاج تطبيق Migration 014. الجداول المفقودة: ${missingTables.join('، ')}.`,
  };
}

export interface LinkedArticleSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  kind: string;
  published_at: string | null;
  cover_image_url: string | null;
}

export interface LinkedPoemSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  poetry_type: string | null;
  published_at: string | null;
  cover_image_url: string | null;
  source_name?: string | null;
  source_ref?: string | null;
  internal_source_url?: string | null;
}

export async function listPublicFigures(
  env: AiRuntimeEnv,
  filters: {
    id?: string;
    q?: string;
    scope?: string;
    category?: string;
    country?: string;
    period?: string;
    sort?: 'alpha' | 'recent';
    limit?: number;
  } = {}
): Promise<{ ok: true; figures: FigureRecord[]; schemaReady: boolean } | { ok: false; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: true, figures: [], schemaReady: false };
  }

  const params = new URLSearchParams();
  params.set(
    'select',
    'id,slug,full_name,english_name,aliases,normalized_name,origin_scope,categories,primary_role,nationality,birth_place,birth_info,death_info,short_bio,avatar_url,portrait_status,status,verified,created_at,updated_at'
  );
  params.set('status', 'eq.published');
  params.set('order', filters.sort === 'recent' ? 'updated_at.desc' : 'full_name.asc');
  params.set('limit', String(Math.min(200, Math.max(1, filters.limit || 120))));

  if (filters.id && filters.id.trim()) {
    params.set('id', `eq.${filters.id.trim()}`);
  }
  if (filters.scope && ['iraqi', 'arab', 'global'].includes(filters.scope)) {
    params.set('origin_scope', `eq.${filters.scope}`);
  }
  if (filters.category && filters.category !== 'all') {
    params.set('categories', `cs.${JSON.stringify([filters.category])}`);
  }
  if (filters.country && filters.country !== 'all') {
    params.set('nationality', `eq.${filters.country}`);
  }
  if (filters.q && filters.q.trim()) {
    const q = normalizeFigureName(filters.q);
    if (q) params.set('normalized_name', `ilike.*${q}*`);
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/figures?${params.toString()}`, {
      method: 'GET',
      headers: buildHeaders(env),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          migrationRequired: true,
          error: 'جدول موسوعة الشخصيات غير مهيّأ بعد في Supabase. يرجى تطبيق Migration 014.',
        };
      }
      return { ok: false, error: `تعذّر تحميل موسوعة الشخصيات (${res.status}).` };
    }
    let figures = (await res.json()) as FigureRecord[];
    if (!Array.isArray(figures)) figures = [];

    if (filters.period && filters.period !== 'all') {
      const p = filters.period.trim();
      figures = figures.filter((f) => {
        const txt = `${f.birth_info || ''} ${f.death_info || ''}`;
        if (p === 'classical') return /\b([1-9][0-9]{2}|1[0-7][0-9]{2})\b/.test(txt);
        if (p === 'modern') return /\b(18[0-9]{2}|19[0-7][0-9])\b/.test(txt);
        if (p === 'contemporary') return /\b(19[89][0-9]|20[0-2][0-9])\b/.test(txt);
        return true;
      });
    }

    const cleanFigures = figures.map((f) => stripPublicFigureFields(f as unknown as Record<string, unknown>) as unknown as FigureRecord);
    return { ok: true, figures: cleanFigures, schemaReady: true };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بقاعدة البيانات لتحميل الشخصيات.' };
  }
}

export async function getPublicFigureBySlug(
  env: AiRuntimeEnv,
  slug: string
): Promise<
  | {
      ok: true;
      figure: FigureRecord;
      articles: LinkedArticleSummary[];
      poems: LinkedPoemSummary[];
      publishedWorks: Array<Record<string, unknown>>;
    }
  | { ok: false; status: number; error: string; migrationRequired?: boolean }
> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: false, status: 503, error: 'قاعدة البيانات (Supabase) غير متوفرة في هذه البيئة.' };
  }
  const safeSlug = decodeURIComponent(slug || '').trim();
  if (!safeSlug) return { ok: false, status: 400, error: 'معرّف الشخصية غير صالح.' };

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/figures?slug=eq.${encodeURIComponent(safeSlug)}&status=eq.published&select=id,slug,full_name,english_name,aliases,normalized_name,origin_scope,categories,primary_role,nationality,birth_place,birth_info,death_info,short_bio,biography,early_life,career,milestones,achievements,awards,works,extra_info,avatar_url,portrait_status,status,verified,created_at,updated_at&limit=1`,
      { method: 'GET', headers: buildHeaders(env) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          status: 503,
          migrationRequired: true,
          error: 'جدول موسوعة الشخصيات غير مهيّأ بعد (Migration 014).',
        };
      }
      return { ok: false, status: 502, error: `تعذّر قراءة ملف الشخصية (${res.status}).` };
    }
    const rows = (await res.json()) as FigureRecord[];
    const figure = rows?.[0];
    if (!figure) return { ok: false, status: 404, error: 'الشخصية غير موجودة أو لم تُنشر بعد.' };

    let articles: LinkedArticleSummary[] = [];
    let poems: LinkedPoemSummary[] = [];
    let publishedWorks: Array<Record<string, unknown>> = [];

    await Promise.all([
      (async () => {
        try {
          const artRes = await fetch(
            `${cfg.url}/rest/v1/articles?figure_id=eq.${encodeURIComponent(figure.id)}&status=eq.published&is_visible=eq.true&kind=neq.poem&select=id,slug,title,subtitle,excerpt,kind,published_at,cover_image_url&order=published_at.desc.nullslast&limit=50`,
            { method: 'GET', headers: buildHeaders(env) }
          );
          if (artRes.ok) {
            const rowsArt = (await artRes.json()) as LinkedArticleSummary[];
            articles = Array.isArray(rowsArt) ? rowsArt : [];
          }
        } catch {
          articles = [];
        }
      })(),
      (async () => {
        try {
          const fullUrl = `${cfg.url}/rest/v1/articles?figure_id=eq.${encodeURIComponent(figure.id)}&status=eq.published&is_visible=eq.true&kind=eq.poem&select=id,slug,title,subtitle,excerpt,poetry_type,published_at,cover_image_url,source_name,source_ref,internal_source_url&order=published_at.desc.nullslast&limit=100`;
          let poemRes = await fetch(fullUrl, { method: 'GET', headers: buildHeaders(env) });
          if (!poemRes.ok) {
            // Fallback cleanly when optional source_name / internal_source_url columns aren't migrated yet
            poemRes = await fetch(
              `${cfg.url}/rest/v1/articles?figure_id=eq.${encodeURIComponent(figure.id)}&status=eq.published&is_visible=eq.true&kind=eq.poem&select=id,slug,title,subtitle,excerpt,poetry_type,published_at,cover_image_url,source_ref&order=published_at.desc.nullslast&limit=100`,
              { method: 'GET', headers: buildHeaders(env) }
            );
          }
          if (poemRes.ok) {
            const rowsPoem = (await poemRes.json()) as LinkedPoemSummary[];
            poems = Array.isArray(rowsPoem) ? rowsPoem : [];
          }
        } catch {
          poems = [];
        }
      })(),
      (async () => {
        try {
          const wRes = await fetch(
            `${cfg.url}/rest/v1/encyclopedia_works?owner_type=eq.figure&owner_id=eq.${encodeURIComponent(figure.id)}&status=eq.published&select=id,owner_type,owner_id,title,normalized_title,work_type,year_info,short_description,language,status,verified,created_at,updated_at&order=year_info.asc,title.asc&limit=100`,
            { method: 'GET', headers: buildHeaders(env) }
          );
          if (wRes.ok) {
            const wRows = (await wRes.json()) as Array<Record<string, unknown>>;
            publishedWorks = Array.isArray(wRows) ? wRows.map((w) => stripPublicWorkFields(w)) : [];
          }
        } catch {
          publishedWorks = [];
        }
      })(),
    ]);

    const cleanFigure = stripPublicFigureFields(figure as unknown as Record<string, unknown>) as unknown as FigureRecord;
    return { ok: true, figure: cleanFigure, articles, poems, publishedWorks };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function listStaffFigures(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<{ ok: true; figures: FigureRecord[] } | { ok: false; status: number; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: false, status: 503, migrationRequired: true, error: 'إعدادات Supabase غير متوفرة في هذه البيئة المحلية.' };
  }
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/figures?select=*&order=updated_at.desc&limit=500`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          status: 503,
          migrationRequired: true,
          error: 'جدول public.figures غير موجود بعد. طبّق supabase/migrations/014_unified_encyclopedia_figures_and_portraits.sql أولاً.',
        };
      }
      return { ok: false, status: res.status, error: `تعذّر تحميل سجل الشخصيات (${res.status}).` };
    }
    const figures = (await res.json()) as FigureRecord[];
    return { ok: true, figures: Array.isArray(figures) ? figures : [] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export interface CreateFigureInput {
  full_name: string;
  english_name?: string;
  aliases?: string[];
  slug?: string;
  origin_scope?: FigureOriginScope;
  categories?: FigureCategoryId[];
  primary_role?: string;
  nationality?: string;
  birth_place?: string;
  birth_info?: string;
  death_info?: string;
  short_bio?: string;
  biography?: string;
  early_life?: string;
  career?: string;
  milestones?: string[];
  achievements?: string[];
  awards?: string[];
  works?: FigureWorkItem[];
  references_list?: FigureReference[];
  extra_info?: Record<string, string>;
  avatar_url?: string | null;
  portrait_status?: PortraitStatus;
  portrait_source_name?: string | null;
  portrait_source_url?: string | null;
  portrait_license?: string | null;
  portrait_library_id?: string | null;
  poet_id?: string | null;
  status?: PoetStatus;
  source_name?: string | null;
  source_url?: string | null;
  source_ref?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  confidence_score?: number;
  verified?: boolean;
  needs_update?: boolean;
  last_synced_at?: string | null;
}

export async function createFigureRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: CreateFigureInput
): Promise<{ ok: true; figure: FigureRecord } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة في هذه البيئة.' };

  const fullName = (input.full_name || '').trim();
  if (!fullName) return { ok: false, status: 400, error: 'الاسم الكامل للشخصية مطلوب.' };

  const slug = (input.slug || '').trim() || slugifyFigureName(fullName);
  const nationality = (input.nationality || '').trim();
  const originScope = input.origin_scope || inferOriginScope(`${nationality} ${input.birth_place || ''} ${input.short_bio || ''}`);

  const payload: Record<string, unknown> = {
    slug,
    full_name: fullName,
    english_name: (input.english_name || '').trim(),
    aliases: Array.isArray(input.aliases) ? input.aliases : [],
    normalized_name: normalizeFigureName(fullName),
    origin_scope: originScope,
    categories: Array.isArray(input.categories) && input.categories.length > 0 ? input.categories : ['other'],
    primary_role: (input.primary_role || '').trim(),
    nationality,
    birth_place: (input.birth_place || '').trim(),
    birth_info: (input.birth_info || '').trim(),
    death_info: (input.death_info || '').trim(),
    short_bio: (input.short_bio || '').trim(),
    biography: (input.biography || '').trim(),
    early_life: (input.early_life || '').trim(),
    career: (input.career || '').trim(),
    milestones: Array.isArray(input.milestones) ? input.milestones : [],
    achievements: Array.isArray(input.achievements) ? input.achievements : [],
    awards: Array.isArray(input.awards) ? input.awards : [],
    works: Array.isArray(input.works) ? input.works : [],
    references_list: Array.isArray(input.references_list) ? input.references_list : [],
    extra_info: input.extra_info && typeof input.extra_info === 'object' ? input.extra_info : {},
    avatar_url: input.avatar_url || null,
    portrait_status: input.portrait_status || (input.avatar_url ? 'existing' : 'not_found'),
    portrait_source_name: input.portrait_source_name || null,
    portrait_source_url: input.portrait_source_url || null,
    portrait_license: input.portrait_license || null,
    portrait_library_id: input.portrait_library_id || null,
    poet_id: input.poet_id || null,
    status: input.status || 'draft',
    source_name: input.source_name || null,
    source_url: input.source_url || null,
    source_ref: input.source_ref || null,
    rights_status: input.rights_status || 'needs_review',
    rights_note: input.rights_note || null,
    confidence_score: Number(input.confidence_score ?? 0),
    verified: Boolean(input.verified),
    needs_update: Boolean(input.needs_update),
    last_synced_at: input.last_synced_at || null,
    created_by: vaultAuth.userId,
  };

  try {
    const res = await fetch(`${cfg.url}/rest/v1/figures`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return { ok: false, status: 503, error: 'جدول public.figures غير مهيّأ بعد. طبّق Migration 014.' };
      }
      if (res.status === 409) {
        return { ok: false, status: 409, error: 'توجد شخصية مسجّلة مسبقاً بنفس المعرّف (slug) أو نفس الربط.' };
      }
      return { ok: false, status: res.status, error: `تعذّر حفظ الشخصية (${res.status}). ${txt.slice(0, 140)}`.trim() };
    }
    const rows = (await res.json()) as FigureRecord[];
    return { ok: true, figure: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function updateFigureRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  id: string,
  patch: Partial<CreateFigureInput>
): Promise<{ ok: true; figure: FigureRecord } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const safe: Record<string, unknown> = {};
  if (typeof patch.full_name === 'string' && patch.full_name.trim()) {
    safe.full_name = patch.full_name.trim();
    safe.normalized_name = normalizeFigureName(patch.full_name);
  }
  const fields: Array<keyof CreateFigureInput> = [
    'slug', 'english_name', 'aliases', 'origin_scope', 'categories', 'primary_role',
    'nationality', 'birth_place', 'birth_info', 'death_info', 'short_bio', 'biography',
    'early_life', 'career', 'milestones', 'achievements', 'awards', 'works',
    'references_list', 'extra_info', 'avatar_url', 'portrait_status', 'portrait_source_name',
    'portrait_source_url', 'portrait_license', 'portrait_library_id', 'poet_id',
    'status', 'source_name', 'source_url', 'source_ref', 'rights_status', 'rights_note',
    'confidence_score', 'verified', 'needs_update', 'last_synced_at',
  ];
  for (const f of fields) {
    if (patch[f] !== undefined) safe[f] = patch[f];
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/figures?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(safe),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر تحديث ملف الشخصية (${res.status}). ${txt.slice(0, 120)}`.trim() };
    }
    const rows = (await res.json()) as FigureRecord[];
    if (!rows[0]) return { ok: false, status: 404, error: 'ملف الشخصية غير موجود.' };
    return { ok: true, figure: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function deleteFigureRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  id: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/figures?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: buildHeaders(env, vaultAuth),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر حذف الشخصية (${res.status}).` };
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

/**
 * Reconciles unified identity links between `public.poets` and `public.figures`
 * WITHOUT creating duplicates or merging distinct people with conflicting dates.
 * Also syncs missing portraits between linked poet <-> figure records.
 */
export async function reconcileUnifiedPoetFigureLinks(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<{
  ok: boolean;
  linked: number;
  portraitsSynced: number;
  conflictsSkipped: number;
  pairs: Array<{ poetId: string; poetName: string; figureId: string; figureName: string }>;
  error?: string;
}> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, linked: 0, portraitsSynced: 0, conflictsSkipped: 0, pairs: [], error: 'إعدادات Supabase غير متوفرة.' };

  const [poetsRes, figsRes] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    listStaffFigures(env, vaultAuth),
  ]);
  if (!poetsRes.ok) return { ok: false, linked: 0, portraitsSynced: 0, conflictsSkipped: 0, pairs: [], error: poetsRes.error };
  if (!figsRes.ok) return { ok: false, linked: 0, portraitsSynced: 0, conflictsSkipped: 0, pairs: [], error: figsRes.error };

  const poets = poetsRes.poets;
  const figures = figsRes.figures;
  const headers = buildHeaders(env, vaultAuth);

  let linked = 0;
  let portraitsSynced = 0;
  let conflictsSkipped = 0;
  const pairs: Array<{ poetId: string; poetName: string; figureId: string; figureName: string }> = [];

  for (const fig of figures) {
    // Already linked: sync missing avatar between unified records
    if (fig.poet_id) {
      const poet = poets.find((p) => p.id === fig.poet_id);
      if (poet) {
        if (!fig.avatar_url && poet.avatar_url) {
          await updateFigureRecord(env, vaultAuth, fig.id, {
            avatar_url: poet.avatar_url,
            portrait_status: poet.portrait_status || 'existing',
            portrait_source_name: poet.portrait_source_name,
            portrait_source_url: poet.portrait_source_url,
            portrait_license: poet.portrait_license,
          });
          portraitsSynced += 1;
        } else if (!poet.avatar_url && fig.avatar_url) {
          await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(poet.id)}`, {
            method: 'PATCH',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({
              avatar_url: fig.avatar_url,
              portrait_status: fig.portrait_status || 'existing',
              portrait_source_name: fig.portrait_source_name,
              portrait_source_url: fig.portrait_source_url,
              portrait_license: fig.portrait_license,
            }),
          }).catch(() => null);
          portraitsSynced += 1;
        }
      }
      continue;
    }

    const match = matchUnifiedPerson(
      {
        fullName: fig.full_name,
        englishName: fig.english_name,
        aliases: fig.aliases,
        birthInfo: fig.birth_info,
        deathInfo: fig.death_info,
      },
      poets.filter((p) => !p.figure_id).map((p) => ({
        id: p.id,
        full_name: p.full_name,
        english_name: p.english_name,
        aliases: p.aliases,
        birth_info: p.birth_info,
        death_info: p.death_info,
        slug: p.slug,
      }))
    );

    if (match.conflictReason) {
      conflictsSkipped += 1;
      continue;
    }

    if (match.matched && (match.exact || match.score >= 0.9)) {
      const targetPoet = poets.find((p) => p.id === match.matched!.id);
      if (!targetPoet) continue;

      const figPatch: Partial<CreateFigureInput> = { poet_id: targetPoet.id };
      if (!fig.avatar_url && targetPoet.avatar_url) {
        figPatch.avatar_url = targetPoet.avatar_url;
        figPatch.portrait_status = targetPoet.portrait_status || 'existing';
        portraitsSynced += 1;
      }

      const upFig = await updateFigureRecord(env, vaultAuth, fig.id, figPatch);
      if (upFig.ok) {
        await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(targetPoet.id)}`, {
          method: 'PATCH',
          headers: { ...headers, Prefer: 'return=minimal' },
          body: JSON.stringify({
            figure_id: fig.id,
            ...(!targetPoet.avatar_url && fig.avatar_url ? { avatar_url: fig.avatar_url, portrait_status: fig.portrait_status || 'existing' } : {}),
          }),
        }).catch(() => null);
        targetPoet.figure_id = fig.id;
        linked += 1;
        pairs.push({
          poetId: targetPoet.id,
          poetName: targetPoet.full_name,
          figureId: fig.id,
          figureName: fig.full_name,
        });
      }
    }
  }

  return { ok: true, linked, portraitsSynced, conflictsSkipped, pairs: pairs.slice(0, 50) };
}

/* ==================== RESUMABLE BULK JOBS ==================== */

export async function listEncyclopediaJobs(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<{ ok: true; jobs: EncyclopediaImportJob[] } | { ok: false; status: number; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, migrationRequired: true, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_import_jobs?select=*&order=created_at.desc&limit=30`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return { ok: false, status: 503, migrationRequired: true, error: 'جدول مهام الاستيراد غير مهيّأ بعد (Migration 014).' };
      }
      return { ok: false, status: res.status, error: `تعذّر تحميل مهام الاستيراد (${res.status}).` };
    }
    const jobs = (await res.json()) as EncyclopediaImportJob[];
    return { ok: true, jobs: Array.isArray(jobs) ? jobs : [] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function createEncyclopediaJob(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: {
    job_type: EncyclopediaJobType;
    entity_type: 'poet' | 'figure' | 'both';
    origin_scope: 'all' | FigureOriginScope;
    category_filter?: string;
    query?: string;
    auto_fetch_portraits?: boolean;
    auto_publish_verified?: boolean;
    batch_size?: number;
    items_queue: Array<Record<string, unknown>>;
    schedule_enabled?: boolean;
    interval_hours?: number;
  }
): Promise<{ ok: true; job: EncyclopediaImportJob } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const intervalHours = Math.max(1, Math.min(720, Number(input.interval_hours || 24)));
    const nextRun = input.schedule_enabled
      ? new Date(Date.now() + intervalHours * 3600_000).toISOString()
      : null;

    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_import_jobs`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify({
        job_type: input.job_type,
        entity_type: input.entity_type,
        origin_scope: input.origin_scope,
        category_filter: input.category_filter || 'all',
        query: (input.query || '').slice(0, 160),
        auto_fetch_portraits: input.auto_fetch_portraits !== false,
        auto_publish_verified: Boolean(input.auto_publish_verified),
        batch_size: Math.max(1, Math.min(15, Number(input.batch_size || 5))),
        discovered: input.items_queue.length,
        total: input.items_queue.length,
        processed: 0,
        imported: 0,
        updated: 0,
        skipped_duplicates: 0,
        needs_review: 0,
        images_fetched: 0,
        images_failed: 0,
        failed: 0,
        cursor: 0,
        status: input.items_queue.length > 0 ? 'pending' : 'completed',
        items_queue: input.items_queue,
        items_log: [],
        error_items: [],
        schedule_enabled: Boolean(input.schedule_enabled),
        interval_hours: intervalHours,
        next_run_at: nextRun,
        created_by: vaultAuth.userId,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر إنشاء مهمة الاستيراد (${res.status}). ${txt.slice(0, 120)}`.trim() };
    }
    const rows = (await res.json()) as EncyclopediaImportJob[];
    return { ok: true, job: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function getEncyclopediaJobById(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  id: string
): Promise<{ ok: true; job: EncyclopediaImportJob } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_import_jobs?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر قراءة المهمة (${res.status}).` };
    const rows = (await res.json()) as EncyclopediaImportJob[];
    if (!rows[0]) return { ok: false, status: 404, error: 'المهمة غير موجودة.' };
    return { ok: true, job: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function updateEncyclopediaJob(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  id: string,
  patch: Partial<EncyclopediaImportJob>
): Promise<{ ok: true; job: EncyclopediaImportJob } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_import_jobs?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر تحديث المهمة (${res.status}).` };
    const rows = (await res.json()) as EncyclopediaImportJob[];
    if (!rows[0]) return { ok: false, status: 404, error: 'المهمة غير موجودة.' };
    return { ok: true, job: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

/* ==================== UNIFIED ENCYCLOPEDIA STATS ==================== */

export async function computeEncyclopediaStats(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<EncyclopediaStats> {
  const cfg = getDbConfig(env);
  const empty: EncyclopediaStats = {
    schemaReady: false,
    totalPoets: 0,
    totalFigures: 0,
    iraqiCount: 0,
    arabCount: 0,
    globalCount: 0,
    publishedCount: 0,
    draftCount: 0,
    pendingReviewCount: 0,
    duplicatesDetected: 0,
    missingImagesCount: 0,
    imagesNeedingVerificationCount: 0,
    needsUpdateCount: 0,
    importedPoemsCount: 0,
    worksCount: 0,
    linkedUnifiedProfilesCount: 0,
  };
  if (!cfg) return empty;

  const headers = buildHeaders(env, vaultAuth);
  const [poetsRes, figsRes, poemsCountRes] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    listStaffFigures(env, vaultAuth),
    fetch(`${cfg.url}/rest/v1/articles?kind=eq.poem&select=id,source_ref`, { method: 'GET', headers }).catch(() => null),
  ]);

  const poets: PoetRecord[] = poetsRes.ok ? poetsRes.poets : [];
  const figures: FigureRecord[] = figsRes.ok ? figsRes.figures : [];
  let importedPoemsCount = 0;
  if (poemsCountRes && poemsCountRes.ok) {
    const pRows = (await poemsCountRes.json()) as Array<{ id: string; source_ref?: string | null }>;
    importedPoemsCount = Array.isArray(pRows) ? pRows.length : 0;
  }

  // Deduplicate unified count when counting scopes/statuses
  const linkedPoetIds = new Set(figures.map((f) => f.poet_id).filter(Boolean) as string[]);
  const unlinkedPoets = poets.filter((p) => !linkedPoetIds.has(p.id));

  let iraqiCount = 0;
  let arabCount = 0;
  let globalCount = 0;
  let publishedCount = 0;
  let draftCount = 0;
  let pendingReviewCount = 0;
  let missingImagesCount = 0;
  let imagesNeedingVerificationCount = 0;
  let needsUpdateCount = 0;
  let worksCount = 0;

  for (const f of figures) {
    if (f.origin_scope === 'iraqi') iraqiCount += 1;
    else if (f.origin_scope === 'arab') arabCount += 1;
    else globalCount += 1;

    if (f.status === 'published') publishedCount += 1;
    else if (f.status === 'draft') draftCount += 1;
    else if (f.status === 'in_review') pendingReviewCount += 1;

    if (!f.avatar_url) missingImagesCount += 1;
    if (f.portrait_status === 'pending_verification' || f.portrait_status === 'needs_review') {
      imagesNeedingVerificationCount += 1;
    }
    if (f.needs_update) needsUpdateCount += 1;
    if (Array.isArray(f.works)) worksCount += f.works.length;
  }

  for (const p of unlinkedPoets) {
    const scope = p.origin_scope || inferOriginScope(p.country);
    if (scope === 'iraqi') iraqiCount += 1;
    else if (scope === 'arab') arabCount += 1;
    else globalCount += 1;

    if (p.status === 'published') publishedCount += 1;
    else if (p.status === 'draft') draftCount += 1;
    else if (p.status === 'in_review') pendingReviewCount += 1;

    if (!p.avatar_url) missingImagesCount += 1;
    if (p.portrait_status === 'pending_verification' || p.portrait_status === 'needs_review') {
      imagesNeedingVerificationCount += 1;
    }
    if (p.needs_update) needsUpdateCount += 1;
    if (Array.isArray(p.notable_works)) worksCount += p.notable_works.length;
  }

  // Detect potential duplicate normalized names inside each table
  const seenFigNames = new Set<string>();
  let duplicatesDetected = 0;
  for (const f of figures) {
    const n = f.normalized_name || normalizeFigureName(f.full_name);
    if (n && seenFigNames.has(n)) duplicatesDetected += 1;
    seenFigNames.add(n);
  }
  const seenPoetNames = new Set<string>();
  for (const p of poets) {
    const n = p.normalized_name || normalizeFigureName(p.full_name);
    if (n && seenPoetNames.has(n)) duplicatesDetected += 1;
    seenPoetNames.add(n);
  }

  return {
    schemaReady: figsRes.ok && poetsRes.ok,
    totalPoets: poets.length,
    totalFigures: figures.length,
    iraqiCount,
    arabCount,
    globalCount,
    publishedCount,
    draftCount,
    pendingReviewCount,
    duplicatesDetected,
    missingImagesCount,
    imagesNeedingVerificationCount,
    needsUpdateCount,
    importedPoemsCount,
    worksCount,
    linkedUnifiedProfilesCount: linkedPoetIds.size,
  };
}
