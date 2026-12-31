/**
 * Supabase PostgREST persistence layer for ALMASAHA's independent Poets
 * Encyclopedia (`public.poets` and `public.poet_import_batches`).
 *
 * Strictly respects RLS:
 * - Public reads return `status = 'published'` only.
 * - Staff mutations pass the caller's verified JWT (or server service role
 *   where explicitly authorized by `verifyStaffRequest`).
 * - Never weakens RLS and returns honest Arabic errors if migration 013 has
 *   not yet been applied in the target Supabase database.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import { stripPublicPoetFields, stripPublicWorkFields } from '../../../src/lib/encyclopediaConfig.ts';
import {
  normalizePoetName,
  scorePoetNameMatch,
  slugifyPoetName,
  type ExistingPoemRef,
  type PoemImportBatch,
  type PoetImportBatch,
  type PoetRecord,
  type PoetStatus,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';

function getDbConfig(env: AiRuntimeEnv): { url: string; apiKey: string; serviceRole: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey, serviceRole };
}

function buildHeaders(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext,
  useServiceRole = false
): Record<string, string> {
  const cfg = getDbConfig(env);
  if (!cfg) return {};
  const bearer = (useServiceRole && cfg.serviceRole) ? cfg.serviceRole : (vaultAuth?.accessToken || cfg.apiKey);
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

function isMissingColumnError(status: number, bodyText: string): boolean {
  const lower = (bodyText || '').toLowerCase();
  return (
    status === 400 &&
    (lower.includes('42703') || lower.includes('pgrst204') || lower.includes('could not find the'))
  );
}

export interface PoetsSchemaDiagnostics {
  configured: boolean;
  ready: boolean;
  missingTables: string[];
  missingColumns: string[];
  messageAr: string;
  migrationFile: string;
}

export async function inspectPoetsSchema(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext
): Promise<PoetsSchemaDiagnostics> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return {
      configured: false,
      ready: false,
      missingTables: ['public.poets', 'public.poet_import_batches', 'public.poem_import_batches'],
      missingColumns: ['public.poets.english_name', 'public.articles.poet_id'],
      messageAr: 'متغيرات اتصال Supabase غير مضبوطة في هذه البيئة.',
      migrationFile: 'supabase/migrations/013_poets_encyclopedia.sql',
    };
  }

  const headers = buildHeaders(env, vaultAuth);
  const missingTables: string[] = [];
  const missingColumns: string[] = [];

  const check = async (path: string, tableLabel: string, colLabel?: string) => {
    try {
      const res = await fetch(`${cfg.url}/rest/v1/${path}`, { method: 'GET', headers });
      if (res.ok) return;
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        missingTables.push(tableLabel);
      } else if (colLabel && isMissingColumnError(res.status, txt)) {
        missingColumns.push(colLabel);
      }
    } catch {
      missingTables.push(tableLabel);
    }
  };

  await Promise.all([
    check('poets?select=id&limit=1', 'public.poets'),
    check('poets?select=english_name&limit=1', 'public.poets', 'public.poets.english_name'),
    check('poet_import_batches?select=id&limit=1', 'public.poet_import_batches'),
    check('poem_import_batches?select=id&limit=1', 'public.poem_import_batches'),
    check('articles?select=poet_id,source_ref,rights_status&limit=1', 'public.articles', 'public.articles.poet_id'),
  ]);

  const uniqueTables = Array.from(new Set(missingTables));
  const uniqueCols = Array.from(new Set(missingColumns)).filter((c) => {
    const tbl = c.split('.').slice(0, 2).join('.');
    return !uniqueTables.includes(tbl);
  });
  const ready = uniqueTables.length === 0 && uniqueCols.length === 0;
  return {
    configured: true,
    ready,
    missingTables: uniqueTables,
    missingColumns: uniqueCols,
    migrationFile: 'supabase/migrations/013_poets_encyclopedia.sql',
    messageAr: ready
      ? 'مخطط موسوعة الشعراء واستيراد القصائد مكتمل وجاهز في Supabase.'
      : `مخطط قاعدة البيانات غير مكتمل. الجداول المفقودة: ${uniqueTables.length ? uniqueTables.join('، ') : 'لا يوجد'}${
          uniqueCols.length ? ` · الأعمدة المفقودة: ${uniqueCols.join('، ')}` : ''
        }. نفّذ ملف supabase/migrations/013_poets_encyclopedia.sql في Supabase SQL Editor.`,
  };
}

export interface PublishedPoemsSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  poetry_type: string | null;
  published_at: string | null;
  cover_image_url: string | null;
}

export async function listPublicPoets(
  env: AiRuntimeEnv,
  filters: { q?: string; era?: string; country?: string; school?: string; limit?: number } = {}
): Promise<{ ok: true; poets: PoetRecord[]; schemaReady: boolean } | { ok: false; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return {
      ok: true,
      poets: [],
      schemaReady: false,
    };
  }

  const params = new URLSearchParams();
  params.set('select', 'id,slug,full_name,normalized_name,short_bio,era,country,birth_info,death_info,poetic_school,notable_works,avatar_url,status,verified,created_at,updated_at');
  params.set('status', 'eq.published');
  params.set('order', 'full_name.asc');
  params.set('limit', String(Math.min(200, Math.max(1, filters.limit || 100))));

  if (filters.era && filters.era !== 'all') params.set('era', `eq.${filters.era}`);
  if (filters.country && filters.country !== 'all') params.set('country', `eq.${filters.country}`);
  if (filters.school && filters.school !== 'all') params.set('poetic_school', `eq.${filters.school}`);
  if (filters.q && filters.q.trim()) {
    const q = normalizePoetName(filters.q);
    if (q) params.set('normalized_name', `ilike.*${q}*`);
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/poets?${params.toString()}`, {
      method: 'GET',
      headers: buildHeaders(env),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          migrationRequired: true,
          error: 'جدول موسوعة الشعراء غير مهيّأ بعد في Supabase. يرجى تطبيق Migration 013.',
        };
      }
      return { ok: false, error: `تعذّر تحميل موسوعة الشعراء (${res.status}).` };
    }
    const rows = (await res.json()) as PoetRecord[];
    const cleanPoets = (Array.isArray(rows) ? rows : []).map(
      (p) => stripPublicPoetFields(p as unknown as Record<string, unknown>) as unknown as PoetRecord
    );
    return { ok: true, poets: cleanPoets, schemaReady: true };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بقاعدة البيانات لتحميل الشعراء.' };
  }
}

export async function getPublicPoetBySlug(
  env: AiRuntimeEnv,
  slug: string
): Promise<
  | { ok: true; poet: PoetRecord; poems: PublishedPoemsSummary[]; publishedWorks: Array<Record<string, unknown>> }
  | { ok: false; status: number; error: string; migrationRequired?: boolean }
> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      error: 'قاعدة البيانات (Supabase) غير متوفرة في هذه البيئة.',
    };
  }

  const safeSlug = decodeURIComponent(slug || '').trim();
  if (!safeSlug) return { ok: false, status: 400, error: 'معرّف الشاعر غير صالح.' };

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/poets?slug=eq.${encodeURIComponent(safeSlug)}&status=eq.published&select=id,slug,full_name,normalized_name,short_bio,literary_biography,era,country,birth_info,death_info,poetic_school,notable_works,extra_info,avatar_url,status,verified,created_at,updated_at&limit=1`,
      { method: 'GET', headers: buildHeaders(env) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          status: 503,
          migrationRequired: true,
          error: 'جدول موسوعة الشعراء غير مهيّأ بعد (Migration 013).',
        };
      }
      return { ok: false, status: 502, error: `تعذّر قراءة ملف الشاعر (${res.status}).` };
    }
    const rows = (await res.json()) as PoetRecord[];
    const poet = rows?.[0];
    if (!poet) return { ok: false, status: 404, error: 'الشاعر غير موجود أو لم يُنشر بعد.' };

    // Fetch ONLY published poems and published poet works (strictly no figure cross-link)
    let poems: PublishedPoemsSummary[] = [];
    let publishedWorks: Array<Record<string, unknown>> = [];
    await Promise.all([
      (async () => {
        try {
          const poemsRes = await fetch(
            `${cfg.url}/rest/v1/articles?poet_id=eq.${encodeURIComponent(poet.id)}&kind=eq.poem&status=eq.published&is_visible=eq.true&select=id,slug,title,subtitle,excerpt,poetry_type,published_at,cover_image_url&order=published_at.desc.nullslast&limit=100`,
            { method: 'GET', headers: buildHeaders(env) }
          );
          if (poemsRes.ok) {
            const rowsPoems = (await poemsRes.json()) as PublishedPoemsSummary[];
            poems = Array.isArray(rowsPoems) ? rowsPoems : [];
          }
        } catch {
          poems = [];
        }
      })(),
      (async () => {
        try {
          const wRes = await fetch(
            `${cfg.url}/rest/v1/encyclopedia_works?owner_type=eq.poet&owner_id=eq.${encodeURIComponent(poet.id)}&status=eq.published&select=id,owner_type,owner_id,title,normalized_title,work_type,year_info,short_description,language,status,verified,created_at,updated_at&order=year_info.asc,title.asc&limit=100`,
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

    const cleanPoet = stripPublicPoetFields(poet as unknown as Record<string, unknown>) as unknown as PoetRecord;
    return { ok: true, poet: cleanPoet, poems, publishedWorks };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function listStaffPoets(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<{ ok: true; poets: PoetRecord[] } | { ok: false; status: number; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      migrationRequired: true,
      error: 'إعدادات Supabase غير متوفرة في هذه البيئة المحلية.',
    };
  }
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/poets?select=*&order=updated_at.desc&limit=500`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          status: 503,
          migrationRequired: true,
          error: 'جدول public.poets غير موجود بعد. طبّق supabase/migrations/013_poets_encyclopedia.sql أولاً.',
        };
      }
      return { ok: false, status: res.status, error: `تعذّر تحميل سجل الشعراء (${res.status}).` };
    }
    const poets = (await res.json()) as PoetRecord[];
    return { ok: true, poets: Array.isArray(poets) ? poets : [] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export interface CreatePoetInput {
  full_name: string;
  english_name?: string;
  slug?: string;
  short_bio?: string;
  literary_biography?: string;
  era?: string;
  country?: string;
  birth_info?: string;
  death_info?: string;
  poetic_school?: string;
  notable_works?: string[];
  extra_info?: Record<string, string>;
  avatar_url?: string | null;
  status?: PoetStatus;
  source_name?: string | null;
  source_url?: string | null;
  source_ref?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  verified?: boolean;
  // Optional Migration 014 fields (gracefully stripped if running on 013-only DB)
  origin_scope?: 'iraqi' | 'arab' | 'global';
  figure_id?: string | null;
  portrait_status?: 'existing' | 'fetched' | 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights';
  portrait_source_name?: string | null;
  portrait_source_url?: string | null;
  portrait_license?: string | null;
  portrait_library_id?: string | null;
  last_synced_at?: string | null;
}

const MIGRATION_014_POET_COLUMNS = [
  'origin_scope',
  'figure_id',
  'portrait_status',
  'portrait_source_name',
  'portrait_source_url',
  'portrait_license',
  'portrait_library_id',
  'last_synced_at',
] as const;

export async function createPoetRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: CreatePoetInput
): Promise<{ ok: true; poet: PoetRecord } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة في هذه البيئة.' };
  }
  const fullName = (input.full_name || '').trim();
  if (!fullName) return { ok: false, status: 400, error: 'الاسم الكامل للشاعر مطلوب.' };

  const slug = (input.slug || '').trim() || slugifyPoetName(fullName);
  const englishName = (input.english_name || '').trim();
  const extraInfo = {
    ...(input.extra_info && typeof input.extra_info === 'object' ? input.extra_info : {}),
    ...(englishName ? { englishName } : {}),
  };
  const payload: Record<string, unknown> = {
    slug,
    full_name: fullName,
    english_name: englishName,
    normalized_name: normalizePoetName(fullName),
    short_bio: (input.short_bio || '').trim(),
    literary_biography: (input.literary_biography || '').trim(),
    era: (input.era || 'غير محدد').trim(),
    country: (input.country || 'غير محدد').trim(),
    birth_info: (input.birth_info || '').trim(),
    death_info: (input.death_info || '').trim(),
    poetic_school: (input.poetic_school || '').trim(),
    notable_works: Array.isArray(input.notable_works) ? input.notable_works : [],
    extra_info: extraInfo,
    avatar_url: input.avatar_url || null,
    status: input.status || 'draft',
    source_name: input.source_name || null,
    source_url: input.source_url || null,
    source_ref: input.source_ref || null,
    rights_status: input.rights_status || 'user_supplied',
    rights_note: input.rights_note || null,
    verified: Boolean(input.verified),
    created_by: vaultAuth.userId,
    ...(input.origin_scope ? { origin_scope: input.origin_scope } : {}),
    ...(input.figure_id !== undefined ? { figure_id: input.figure_id } : {}),
    ...(input.portrait_status ? { portrait_status: input.portrait_status } : {}),
    ...(input.portrait_source_name !== undefined ? { portrait_source_name: input.portrait_source_name } : {}),
    ...(input.portrait_source_url !== undefined ? { portrait_source_url: input.portrait_source_url } : {}),
    ...(input.portrait_license !== undefined ? { portrait_license: input.portrait_license } : {}),
    ...(input.portrait_library_id !== undefined ? { portrait_library_id: input.portrait_library_id } : {}),
    ...(input.last_synced_at !== undefined ? { last_synced_at: input.last_synced_at } : {}),
  };

  try {
    let res = await fetch(`${cfg.url}/rest/v1/poets`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      // Graceful fallback if optional columns (Migration 014 or english_name) are missing on older schema
      if (isMissingColumnError(res.status, txt)) {
        if (txt.includes('english_name')) delete payload.english_name;
        for (const col of MIGRATION_014_POET_COLUMNS) {
          if (col in payload) delete payload[col];
        }
        res = await fetch(`${cfg.url}/rest/v1/poets`, {
          method: 'POST',
          headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
          body: JSON.stringify(payload),
        });
      } else {
        if (isMissingTableError(res.status, txt)) {
          return { ok: false, status: 503, error: 'جدول public.poets غير مهيّأ بعد. طبّق supabase/migrations/013_poets_encyclopedia.sql في Supabase SQL Editor.' };
        }
        if (res.status === 409) {
          return { ok: false, status: 409, error: 'يوجد شاعر مسجّل مسبقاً بنفس المعرّف (slug) أو نفس المرجع.' };
        }
        return { ok: false, status: res.status, error: `تعذّر حفظ الشاعر (${res.status}). ${txt.slice(0, 140)}`.trim() };
      }
    }
    if (!res.ok) {
      const txt2 = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt2)) {
        return { ok: false, status: 503, error: 'طبّق Migration 013 أولاً لإنشاء جدول الشعراء.' };
      }
      if (res.status === 409) {
        return { ok: false, status: 409, error: 'يوجد شاعر مسجّل مسبقاً بنفس المعرّف (slug) أو نفس المرجع.' };
      }
      return { ok: false, status: res.status, error: `تعذّر حفظ الشاعر (${res.status}). ${txt2.slice(0, 140)}`.trim() };
    }
    const rows = (await res.json()) as PoetRecord[];
    return { ok: true, poet: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function updatePoetRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  id: string,
  patch: Partial<CreatePoetInput>
): Promise<{ ok: true; poet: PoetRecord } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const safe: Record<string, unknown> = {};
  if (typeof patch.full_name === 'string' && patch.full_name.trim()) {
    safe.full_name = patch.full_name.trim();
    safe.normalized_name = normalizePoetName(patch.full_name);
  }
  const fields: Array<keyof CreatePoetInput> = [
    'slug',
    'english_name',
    'short_bio',
    'literary_biography',
    'era',
    'country',
    'birth_info',
    'death_info',
    'poetic_school',
    'notable_works',
    'extra_info',
    'avatar_url',
    'status',
    'source_name',
    'source_url',
    'source_ref',
    'rights_status',
    'rights_note',
    'verified',
    ...MIGRATION_014_POET_COLUMNS,
  ];
  for (const f of fields) {
    if (patch[f] !== undefined) safe[f] = patch[f];
  }

  try {
    let res = await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(safe),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingColumnError(res.status, txt)) {
        let stripped = false;
        for (const col of MIGRATION_014_POET_COLUMNS) {
          if (col in safe) {
            delete safe[col];
            stripped = true;
          }
        }
        if (stripped) {
          res = await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
            body: JSON.stringify(safe),
          });
        }
      }
      if (!res.ok) {
        const txtErr = await res.text().catch(() => txt);
        return { ok: false, status: res.status, error: `تعذّر تحديث ملف الشاعر (${res.status}). ${txtErr.slice(0, 120)}`.trim() };
      }
    }
    const rows = (await res.json()) as PoetRecord[];
    if (!rows[0]) return { ok: false, status: 404, error: 'ملف الشاعر غير موجود.' };
    return { ok: true, poet: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function deletePoetRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  id: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: buildHeaders(env, vaultAuth),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر حذف الشاعر (${res.status}).` };
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function listPoetBatches(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<{ ok: true; batches: PoetImportBatch[] } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/poet_import_batches?select=*&order=created_at.desc&limit=25`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return { ok: false, status: 503, error: 'طبّق Migration 013 لإنشاء جدول دفعات الاستيراد.' };
      }
      return { ok: false, status: res.status, error: `تعذّر تحميل دفعات الاستيراد (${res.status}).` };
    }
    const batches = (await res.json()) as PoetImportBatch[];
    return { ok: true, batches: Array.isArray(batches) ? batches : [] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function createPoetBatch(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: { query: string; source: string; itemsQueue: Array<Record<string, unknown>> }
): Promise<{ ok: true; batch: PoetImportBatch } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/poet_import_batches`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify({
        query: input.query,
        source: input.source,
        total: input.itemsQueue.length,
        processed: 0,
        succeeded: 0,
        skipped_duplicates: 0,
        needs_review: 0,
        failed: 0,
        cursor: 0,
        status: input.itemsQueue.length > 0 ? 'pending' : 'completed',
        items_queue: input.itemsQueue,
        items_log: [],
        created_by: vaultAuth.userId,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر إنشاء دفعة الاستيراد (${res.status}). ${txt.slice(0, 120)}`.trim() };
    }
    const rows = (await res.json()) as PoetImportBatch[];
    return { ok: true, batch: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function getAndUpdatePoetBatch(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  batchId: string,
  patch: Partial<PoetImportBatch>
): Promise<{ ok: true; batch: PoetImportBatch } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/poet_import_batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر تحديث الدفعة (${res.status}).` };
    const rows = (await res.json()) as PoetImportBatch[];
    if (!rows[0]) return { ok: false, status: 404, error: 'الدفعة غير موجودة.' };
    return { ok: true, batch: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function getPoetBatchById(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  batchId: string
): Promise<{ ok: true; batch: PoetImportBatch } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/poet_import_batches?id=eq.${encodeURIComponent(batchId)}&select=*&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر قراءة الدفعة (${res.status}).` };
    const rows = (await res.json()) as PoetImportBatch[];
    if (!rows[0]) return { ok: false, status: 404, error: 'الدفعة غير موجودة.' };
    return { ok: true, batch: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

/* ==================== POEM IMPORT BATCHES (SAVES DRAFTS TO public.articles) ==================== */

export async function listExistingPoemsForDedup(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<ExistingPoemRef[]> {
  const cfg = getDbConfig(env);
  if (!cfg) return [];
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/articles?kind=eq.poem&select=id,title,slug,body_text,subtitle&order=created_at.desc&limit=400`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      id: string;
      title: string;
      slug?: string;
      body_text?: string | null;
      subtitle?: string | null;
    }>;
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      poet_name: r.subtitle?.split('—')[0]?.trim() || null,
      body_text: r.body_text ?? null,
    }));
  } catch {
    return [];
  }
}

export async function listPoemBatches(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<{ ok: true; batches: PoemImportBatch[] } | { ok: false; status: number; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, migrationRequired: true, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/poem_import_batches?select=*&order=created_at.desc&limit=30`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return { ok: false, status: 503, migrationRequired: true, error: 'جدول public.poem_import_batches غير موجود بعد. طبّق Migration 013.' };
      }
      return { ok: false, status: res.status, error: `تعذّر تحميل دفعات استيراد القصائد (${res.status}).` };
    }
    const batches = (await res.json()) as PoemImportBatch[];
    const normalized = Array.isArray(batches)
      ? batches.map((b) => ({
          ...b,
          blocked_rights: 0,
        }))
      : [];
    return { ok: true, batches: normalized };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function createPoemBatch(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: {
    query: string;
    source: string;
    batchSize: number;
    filters?: Record<string, string>;
    itemsQueue: Array<Record<string, unknown>>;
  }
): Promise<{ ok: true; batch: PoemImportBatch } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/poem_import_batches`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify({
        query: input.query,
        source: input.source,
        batch_size: Math.min(20, Math.max(1, input.batchSize || 5)),
        total: input.itemsQueue.length,
        processed: 0,
        succeeded: 0,
        skipped_duplicates: 0,
        attribution_warnings: 0,
        blocked_rights: 0,
        failed: 0,
        cursor: 0,
        status: input.itemsQueue.length > 0 ? 'pending' : 'completed',
        filters: input.filters || {},
        items_queue: input.itemsQueue,
        items_log: [],
        created_by: vaultAuth.userId,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر إنشاء دفعة القصائد (${res.status}). ${txt.slice(0, 120)}`.trim() };
    }
    const rows = (await res.json()) as PoemImportBatch[];
    return { ok: true, batch: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function getPoemBatchById(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  batchId: string
): Promise<{ ok: true; batch: PoemImportBatch } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/poem_import_batches?id=eq.${encodeURIComponent(batchId)}&select=*&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر قراءة دفعة القصائد (${res.status}).` };
    const rows = (await res.json()) as PoemImportBatch[];
    if (!rows[0]) return { ok: false, status: 404, error: 'دفعة القصائد غير موجودة.' };
    return { ok: true, batch: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function updatePoemBatch(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  batchId: string,
  patch: Partial<PoemImportBatch>
): Promise<{ ok: true; batch: PoemImportBatch } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/poem_import_batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر تحديث دفعة القصائد (${res.status}).` };
    const rows = (await res.json()) as PoemImportBatch[];
    if (!rows[0]) return { ok: false, status: 404, error: 'دفعة القصائد غير موجودة.' };
    return { ok: true, batch: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function savePoemDraftToArticles(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  poem: {
    title: string;
    poetName: string;
    poetId?: string | null;
    bodyText: string;
    era?: string;
    poemType?: string;
    meter?: string;
    rhyme?: string;
    purpose?: string;
    theme?: string;
    sourceName?: string;
    sourceRef?: string;
    sourceUrl?: string;
    rightsStatus?: RightsStatus;
    rightsOwner?: string;
    rightsEvidenceUrl?: string;
    rightsNote?: string;
  }
): Promise<{ ok: true; article: { id: string; slug: string; title: string } } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const slug = `${slugifyPoetName(poem.title)}-${Date.now().toString(36).slice(-5)}`;
  const metaParts = [
    poem.poetName.trim(),
    poem.era && poem.era !== 'غير محدد' ? poem.era : '',
    poem.theme && poem.theme !== 'غير محدد' ? poem.theme : '',
    poem.meter?.trim() ? `بحر ${poem.meter.trim()}` : '',
  ].filter(Boolean);
  const metaSubtitle = metaParts.join(' — ');
  // Preserve diacritics, line breaks, and Iraqi letters (گ چ ژ پ) verbatim
  const fullBody = (poem.bodyText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const payload: Record<string, unknown> = {
    title: poem.title.trim(),
    slug,
    subtitle: metaSubtitle || poem.poetName,
    excerpt: fullBody.split('\n').filter((l) => l.trim()).slice(0, 2).join(' / ').slice(0, 240),
    body_text: fullBody,
    kind: 'poem',
    status: 'draft',
    is_visible: false,
    poetry_type: poem.poemType && poem.poemType !== 'غير محدد' ? poem.poemType : null,
    poem_meter: poem.meter?.trim() || null,
    poem_rhyme: poem.rhyme?.trim() || null,
    poem_purpose: poem.purpose?.trim() || (poem.theme && poem.theme !== 'غير محدد' ? poem.theme : null),
    source_name: poem.sourceName?.trim() || null,
    poet_id: poem.poetId || null,
    source_ref: poem.sourceRef || null,
    rights_status: poem.rightsStatus || 'user_supplied',
    rights_owner: poem.rightsOwner?.trim() || null,
    rights_evidence_url: poem.rightsEvidenceUrl?.trim() || null,
    rights_note: poem.rightsNote || 'مقدّم من المستخدم — محفوظة كمسودة كاملة.',
    internal_source_url: poem.sourceUrl || null,
    created_by: vaultAuth.userId,
  };

  const optionalCols = [
    'poet_id',
    'source_ref',
    'rights_status',
    'rights_owner',
    'rights_evidence_url',
    'rights_note',
    'internal_source_url',
    'poetry_type',
    'poem_meter',
    'poem_rhyme',
    'poem_purpose',
    'source_name',
  ];

  try {
    let res = await fetch(`${cfg.url}/rest/v1/articles`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    let retries = 0;
    while (!res.ok && retries < 3) {
      const txt = await res.text().catch(() => '');
      // Graceful fallback when optional migration 013/018 columns aren't applied yet on public.articles
      if (isMissingColumnError(res.status, txt)) {
        retries += 1;
        let removed = false;
        for (const col of optionalCols) {
          if (txt.includes(col) && col in payload) {
            delete payload[col];
            removed = true;
          }
        }
        if (!removed) {
          return { ok: false, status: res.status, error: `تعذّر حفظ مسودة القصيدة (${res.status}). ${txt.slice(0, 140)}`.trim() };
        }
        res = await fetch(`${cfg.url}/rest/v1/articles`, {
          method: 'POST',
          headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
          body: JSON.stringify(payload),
        });
      } else {
        return { ok: false, status: res.status, error: `تعذّر حفظ مسودة القصيدة (${res.status}). ${txt.slice(0, 140)}`.trim() };
      }
    }
    if (!res.ok) {
      const txt2 = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر حفظ مسودة القصيدة (${res.status}). ${txt2.slice(0, 140)}`.trim() };
    }
    const rows = (await res.json()) as Array<{ id: string; slug: string; title: string }>;
    return { ok: true, article: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function relinkUnlinkedPoemsToPoets(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<
  | {
      ok: true;
      scanned: number;
      linked: number;
      ambiguous: number;
      unmatched: number;
      links: Array<{ articleId: string; title: string; poetId: string; poetName: string }>;
    }
  | { ok: false; status: number; error: string }
> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };
  const headers = buildHeaders(env, vaultAuth);

  try {
    const [poetsRes, poemsRes] = await Promise.all([
      fetch(`${cfg.url}/rest/v1/poets?select=id,full_name,normalized_name,extra_info&limit=1000`, {
        method: 'GET',
        headers,
      }),
      fetch(
        `${cfg.url}/rest/v1/articles?kind=eq.poem&poet_id=is.null&select=id,title,subtitle,poet_id&limit=500`,
        { method: 'GET', headers }
      ),
    ]);

    if (!poetsRes.ok) {
      const txt = await poetsRes.text().catch(() => '');
      return {
        ok: false,
        status: poetsRes.status,
        error: isMissingTableError(poetsRes.status, txt)
          ? 'جدول موسوعة الشعراء غير مهيّأ بعد (Migration 013).'
          : `تعذّر قراءة قائمة الشعراء (${poetsRes.status}).`,
      };
    }
    if (!poemsRes.ok) {
      const txt = await poemsRes.text().catch(() => '');
      return {
        ok: false,
        status: poemsRes.status,
        error: isMissingColumnError(poemsRes.status, txt)
          ? 'عمود public.articles.poet_id غير مهيّأ بعد (شغّل Migration 013).'
          : `تعذّر قراءة القصائد غير المرتبطة (${poemsRes.status}).`,
      };
    }

    const poets = (await poetsRes.json()) as Array<{
      id: string;
      full_name: string;
      normalized_name?: string;
      extra_info?: Record<string, unknown> | null;
    }>;
    const poems = (await poemsRes.json()) as Array<{
      id: string;
      title: string;
      subtitle?: string | null;
    }>;

    let linked = 0;
    let ambiguous = 0;
    let unmatched = 0;
    const links: Array<{ articleId: string; title: string; poetId: string; poetName: string }> = [];

    for (const poem of poems) {
      const rawSub = (poem.subtitle || '').trim();
      const extractedPoet = rawSub.split(/[—–|·]/)[0]?.replace(/^(?:الشاعر|للشاعر|كلمات)\s*:\s*/i, '').trim() || '';
      if (!extractedPoet || extractedPoet.length < 3) {
        unmatched += 1;
        continue;
      }

      // Strict exact/variant matching — never link on weak single-token similarity
      const matches = poets.filter((p) => {
        if (scorePoetNameMatch(extractedPoet, p.full_name).accepted) return true;
        const aliases = p.extra_info?.aliases;
        if (Array.isArray(aliases)) {
          return aliases.some((a) => typeof a === 'string' && scorePoetNameMatch(extractedPoet, a).accepted);
        }
        return false;
      });

      if (matches.length === 1) {
        const target = matches[0];
        const patchRes = await fetch(
          `${cfg.url}/rest/v1/articles?id=eq.${encodeURIComponent(poem.id)}`,
          {
            method: 'PATCH',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({ poet_id: target.id }),
          }
        );
        if (patchRes.ok) {
          linked += 1;
          links.push({ articleId: poem.id, title: poem.title, poetId: target.id, poetName: target.full_name });
        } else {
          unmatched += 1;
        }
      } else if (matches.length > 1) {
        ambiguous += 1;
      } else {
        unmatched += 1;
      }
    }

    return { ok: true, scanned: poems.length, linked, ambiguous, unmatched, links: links.slice(0, 50) };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات أثناء فحص الربط.' };
  }
}
