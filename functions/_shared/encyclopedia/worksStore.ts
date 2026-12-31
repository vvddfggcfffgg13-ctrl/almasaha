/**
 * Supabase PostgREST persistence layer for ALMASAHA's restructured,
 * strictly-separated Poets & Figures encyclopedias:
 *   - Independent Works (`public.encyclopedia_works`)
 *   - Discovery Checked-State Ledger (`public.encyclopedia_discovery_state`)
 *   - Strict-dedup Poem Import into `public.articles`
 *   - Independent Poets-only & Figures-only statistics
 *
 * Security & Integrity:
 *   - Public reads return `status = 'published'` ONLY and strip provenance/source fields.
 *   - Staff mutations enforce caller JWT (RLS `auth.uid() is not null and public.is_staff()`).
 *   - Gracefully handles databases where Migration 015 hasn't yet been applied.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  buildPoemDedupKey,
  normalizeEncyclopediaKey,
  stripPublicWorkFields,
  type DiscoveredPoemCandidate,
  type DiscoveryDomain,
  type DiscoveryItemState,
  type EncyclopediaWorkRecord,
  type FiguresOnlyStats,
  type PoetsOnlyStats,
  type WorkOwnerType,
  type WorkType,
} from '../../../src/lib/encyclopediaConfig.ts';
import { inferOriginScope, type FigureRecord } from '../../../src/lib/figuresConfig.ts';
import { arePoemTextsDuplicate, evaluatePoemImportGate } from '../../../src/lib/poemVerification.ts';
import {
  isRestrictedFullTextRights,
  normalizeRightsStatus,
  slugifyPoetName,
  type PoetRecord,
  type PoetStatus,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';
import { listStaffPoets } from '../poets/store.ts';
import { listStaffFigures } from './store.ts';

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

function isMissingColumnError(status: number, bodyText: string): boolean {
  const lower = (bodyText || '').toLowerCase();
  return (
    status === 400 &&
    (lower.includes('42703') || lower.includes('pgrst204') || lower.includes('could not find the'))
  );
}

/* ==================== PUBLIC WORKS (ZERO SOURCES) ==================== */

export async function listPublicWorksForOwner(
  env: AiRuntimeEnv,
  ownerType: WorkOwnerType,
  ownerId: string
): Promise<Array<Record<string, unknown>>> {
  const cfg = getDbConfig(env);
  if (!cfg || !ownerId) return [];

  const params = new URLSearchParams();
  params.set(
    'select',
    'id,owner_type,owner_id,title,normalized_title,work_type,year_info,short_description,language,status,verified,created_at,updated_at'
  );
  params.set('owner_type', `eq.${ownerType}`);
  params.set('owner_id', `eq.${ownerId}`);
  params.set('status', 'eq.published');
  params.set('order', 'year_info.asc,title.asc');
  params.set('limit', '100');

  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_works?${params.toString()}`, {
      method: 'GET',
      headers: buildHeaders(env),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as EncyclopediaWorkRecord[];
    if (!Array.isArray(rows)) return [];
    return rows.map((w) => stripPublicWorkFields(w as unknown as Record<string, unknown>));
  } catch {
    return [];
  }
}

/* ==================== STAFF WORKS CRUD ==================== */

export async function listStaffWorks(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  ownerType: WorkOwnerType,
  ownerId?: string
): Promise<{ ok: true; works: EncyclopediaWorkRecord[]; schemaReady: boolean } | { ok: false; status: number; error: string; migrationRequired?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: false, status: 503, migrationRequired: true, error: 'إعدادات Supabase غير متوفرة في هذه البيئة.' };
  }

  const params = new URLSearchParams();
  params.set('select', '*');
  params.set('owner_type', `eq.${ownerType}`);
  if (ownerId) params.set('owner_id', `eq.${ownerId}`);
  params.set('order', 'updated_at.desc');
  params.set('limit', '300');

  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_works?${params.toString()}`, {
      method: 'GET',
      headers: buildHeaders(env, vaultAuth),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return {
          ok: false,
          status: 503,
          migrationRequired: true,
          error: 'جدول الأعمال المستقل public.encyclopedia_works غير موجود بعد. يرجى تطبيق Migration 015.',
        };
      }
      return { ok: false, status: res.status, error: `تعذّر تحميل الأعمال (${res.status}).` };
    }
    const rows = (await res.json()) as EncyclopediaWorkRecord[];
    return { ok: true, works: Array.isArray(rows) ? rows : [], schemaReady: true };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export interface CreateWorkInput {
  owner_type: WorkOwnerType;
  owner_id: string;
  title: string;
  work_type?: WorkType;
  year_info?: string;
  short_description?: string;
  language?: string;
  external_ref?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  status?: PoetStatus;
  verified?: boolean;
}

export async function createWorkRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: CreateWorkInput
): Promise<{ ok: true; work: EncyclopediaWorkRecord } | { ok: false; status: number; error: string; duplicate?: boolean }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const title = (input.title || '').trim();
  if (!title) return { ok: false, status: 400, error: 'عنوان العمل مطلوب.' };
  if (!input.owner_id?.trim()) return { ok: false, status: 400, error: 'معرّف المالك (شاعر أو شخصية) مطلوب.' };

  const ownerType: WorkOwnerType = input.owner_type === 'poet' ? 'poet' : 'figure';
  const ownerId = input.owner_id.trim();
  const normalizedTitle = normalizeEncyclopediaKey(title);
  if (!normalizedTitle) return { ok: false, status: 400, error: 'عنوان العمل غير صالح.' };

  // Enforce mutually exclusive ownership matching Migration 015 CHECK constraint
  const payload: Record<string, unknown> = {
    owner_type: ownerType,
    owner_id: ownerId,
    poet_id: ownerType === 'poet' ? ownerId : null,
    figure_id: ownerType === 'figure' ? ownerId : null,
    title,
    normalized_title: normalizedTitle,
    work_type: input.work_type || (ownerType === 'poet' ? 'diwan' : 'book'),
    year_info: (input.year_info || '').trim().slice(0, 60),
    short_description: (input.short_description || '').trim().slice(0, 1000),
    language: (input.language || 'ar').trim().slice(0, 20),
    external_ref: input.external_ref || null,
    source_name: input.source_name || null,
    source_url: input.source_url || null,
    rights_status: input.rights_status || 'needs_review',
    rights_note: input.rights_note || null,
    status: input.status || 'draft',
    verified: Boolean(input.verified),
    created_by: vaultAuth.userId,
  };

  try {
    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_works`, {
      method: 'POST',
      headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingTableError(res.status, txt)) {
        return { ok: false, status: 503, error: 'جدول public.encyclopedia_works غير مهيّأ بعد. طبّق Migration 015.' };
      }
      if (res.status === 409) {
        return { ok: false, status: 409, duplicate: true, error: 'هذا العمل مسجّل مسبقاً لنفس الملف (منع تكرار).' };
      }
      return { ok: false, status: res.status, error: `تعذّر حفظ العمل (${res.status}). ${txt.slice(0, 140)}`.trim() };
    }
    const rows = (await res.json()) as EncyclopediaWorkRecord[];
    return { ok: true, work: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function updateWorkRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  ownerType: WorkOwnerType,
  id: string,
  patch: Partial<CreateWorkInput>
): Promise<{ ok: true; work: EncyclopediaWorkRecord } | { ok: false; status: number; error: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const safe: Record<string, unknown> = {};
  if (typeof patch.title === 'string' && patch.title.trim()) {
    safe.title = patch.title.trim();
    safe.normalized_title = normalizeEncyclopediaKey(patch.title);
  }
  const fields: Array<keyof CreateWorkInput> = [
    'work_type',
    'year_info',
    'short_description',
    'language',
    'external_ref',
    'source_name',
    'source_url',
    'rights_status',
    'rights_note',
    'status',
    'verified',
  ];
  for (const f of fields) {
    if (patch[f] !== undefined) safe[f] = patch[f];
  }

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_works?id=eq.${encodeURIComponent(id)}&owner_type=eq.${encodeURIComponent(ownerType)}`,
      {
        method: 'PATCH',
        headers: { ...buildHeaders(env, vaultAuth), Prefer: 'return=representation' },
        body: JSON.stringify(safe),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: `تعذّر تحديث العمل (${res.status}). ${txt.slice(0, 120)}`.trim() };
    }
    const rows = (await res.json()) as EncyclopediaWorkRecord[];
    if (!rows[0]) return { ok: false, status: 404, error: 'العمل غير موجود ضمن هذا القسم.' };
    return { ok: true, work: rows[0] };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

export async function deleteWorkRecord(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  ownerType: WorkOwnerType,
  id: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة.' };

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/encyclopedia_works?id=eq.${encodeURIComponent(id)}&owner_type=eq.${encodeURIComponent(ownerType)}`,
      { method: 'DELETE', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) return { ok: false, status: res.status, error: `تعذّر حذف العمل (${res.status}).` };
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

/* ==================== DISCOVERY CHECKED-STATE LEDGER ==================== */

export async function loadDiscoverySkipSets(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  domain: DiscoveryDomain
): Promise<{
  skipKeys: Set<string>;
  skipExternalRefs: Set<string>;
  ledgerReady: boolean;
}> {
  const skipKeys = new Set<string>();
  const skipExternalRefs = new Set<string>();
  const cfg = getDbConfig(env);
  if (!cfg) return { skipKeys, skipExternalRefs, ledgerReady: false };

  try {
    const params = new URLSearchParams();
    params.set('select', 'item_key,external_ref,state');
    params.set('domain', `eq.${domain}`);
    params.set('state', 'in.(published,draft,needs_review)');
    params.set('limit', '1000');

    const res = await fetch(`${cfg.url}/rest/v1/encyclopedia_discovery_state?${params.toString()}`, {
      method: 'GET',
      headers: buildHeaders(env, vaultAuth),
    });
    if (!res.ok) return { skipKeys, skipExternalRefs, ledgerReady: false };
    const rows = (await res.json()) as Array<{ item_key: string; external_ref?: string | null; state: string }>;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r.item_key && r.state === 'published') skipKeys.add(r.item_key);
      if (r.external_ref && r.state === 'published') skipExternalRefs.add(r.external_ref);
    }
    return { skipKeys, skipExternalRefs, ledgerReady: true };
  } catch {
    return { skipKeys, skipExternalRefs, ledgerReady: false };
  }
}

export async function upsertDiscoveryState(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  entry: {
    domain: DiscoveryDomain;
    item_key: string;
    external_ref?: string | null;
    display_title: string;
    state: DiscoveryItemState;
    owner_id?: string | null;
    last_source?: string | null;
    last_error?: string | null;
  }
): Promise<void> {
  const cfg = getDbConfig(env);
  if (!cfg || !entry.item_key) return;
  try {
    await fetch(`${cfg.url}/rest/v1/encyclopedia_discovery_state?on_conflict=domain,item_key`, {
      method: 'POST',
      headers: {
        ...buildHeaders(env, vaultAuth),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        domain: entry.domain,
        item_key: entry.item_key.slice(0, 300),
        external_ref: entry.external_ref || null,
        display_title: (entry.display_title || '').slice(0, 300),
        state: entry.state,
        owner_id: entry.owner_id || null,
        last_source: entry.last_source || null,
        last_error: entry.last_error ? entry.last_error.slice(0, 400) : null,
        last_checked_at: new Date().toISOString(),
      }),
    });
  } catch {
    // Non-fatal if Migration 015 hasn't yet been applied
  }
}

/* ==================== STRICT-DEDUP POEM IMPORT ==================== */

export async function importDiscoveredPoemToArticles(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  input: {
    poetId?: string | null;
    poetName: string;
    candidate: DiscoveredPoemCandidate;
    allowMetadataDraft?: boolean;
  }
): Promise<
  | { ok: true; status: 'draft' | 'in_review'; article: { id: string; slug: string; title: string }; needsPoetLinking?: boolean }
  | { ok: false; statusCode: number; duplicate?: boolean; error: string }
> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ok: false, statusCode: 503, error: 'إعدادات Supabase غير متوفرة.' };

  const c = input.candidate;
  const title = (c.title || '').trim();
  const poetId = (input.poetId || '').trim() || null;
  if (!title) return { ok: false, statusCode: 400, error: 'عنوان القصيدة مطلوب.' };

  const hasRealFullText = Boolean(c.hasFullText && c.fullText && c.fullText.trim().length >= 30);
  const allowMetaDraft = input.allowMetadataDraft !== false;
  const normalizedRights = normalizeRightsStatus(c.rightsStatus);
  const isRestrictedOrUnknown = isRestrictedFullTextRights(normalizedRights);

  // HARD ZERO-MIXING GATE: still reject dictionaries, books, studies, PDFs, theses, and attribution mismatches!
  // Only relax `requireBody` when saving a metadata-only / restricted-rights draft card intentionally.
  if (c.attributionMismatch) {
    return {
      ok: false,
      statusCode: 422,
      error: 'رُفض الاستيراد: اسم الشاعر في المصدر لا يطابق الشاعر المحدد.',
    };
  }
  const gate = evaluatePoemImportGate({
    title,
    poetName: input.poetName || c.poetName || 'غير محدد',
    bodyText: c.fullText || '',
    metaText: c.excerpt || '',
    requireBody: hasRealFullText || !allowMetaDraft,
  });
  // Allow metadata-only drafts even if poetName wasn't linked yet, while STILL blocking contamination & non-poems
  const nonPoetReasons = gate.reasons.filter((r) => !r.includes('اسم الشاعر غير محدد'));
  if (!gate.allowed && (poetId || nonPoetReasons.length > 0)) {
    const fatal = nonPoetReasons.length > 0 ? nonPoetReasons : gate.reasons;
    return {
      ok: false,
      statusCode: 422,
      error: `رُفض الاستيراد لمنع خلط المحتوى: ${fatal.join(' · ')}`,
    };
  }

  const normalizedTitle = normalizeEncyclopediaKey(title);
  const headers = buildHeaders(env, vaultAuth);

  // Strict DB duplicate check against existing poems (title, source_ref, AND normalized verse body)
  try {
    const queryFilter = poetId
      ? `kind=eq.poem&poet_id=eq.${encodeURIComponent(poetId)}`
      : `kind=eq.poem&normalized_title=eq.${encodeURIComponent(normalizedTitle)}`;
    const checkRes = await fetch(
      `${cfg.url}/rest/v1/articles?${queryFilter}&select=id,title,source_ref,body_text,subtitle&limit=300`,
      { method: 'GET', headers }
    );
    if (checkRes.ok) {
      const existing = (await checkRes.json()) as Array<{
        id: string;
        title: string;
        source_ref?: string | null;
        body_text?: string | null;
        subtitle?: string | null;
      }>;
      for (const ex of Array.isArray(existing) ? existing : []) {
        const sameTitle = normalizeEncyclopediaKey(ex.title) === normalizedTitle;
        const sameRef = Boolean(c.externalRef && ex.source_ref && ex.source_ref === c.externalRef);
        const sameVerses = Boolean(
          hasRealFullText && c.fullText && ex.body_text && arePoemTextsDuplicate(c.fullText, ex.body_text)
        );
        if (sameTitle || sameRef || sameVerses) {
          const reason = sameVerses
            ? `نص الأبيات مكرر مع القصيدة المسجّلة «${ex.title}» (حتى وإن اختلف العنوان).`
            : `القصيدة «${ex.title}» مسجّلة مسبقاً (منع تكرار).`;
          return {
            ok: false,
            statusCode: 409,
            duplicate: true,
            error: reason,
          };
        }
      }
    }
  } catch {
    // Proceed to insert
  }

  // Never fabricate verses or auto-publish. Restricted/unknown/unmatched items go safely to `in_review` or `draft`.
  const uncertainAttribution = Boolean(
    !poetId ||
      c.attributionMismatch ||
      c.attributionConfidence === 'low' ||
      c.suggestedStatus === 'in_review' ||
      isRestrictedOrUnknown
  );
  const targetStatus: 'draft' | 'in_review' =
    hasRealFullText && !uncertainAttribution ? 'draft' : 'in_review';
  // Preserve exact line breaks and hemistich formatting; withhold restricted full text if policy requires
  const bodyText = hasRealFullText ? c.fullText!.replace(/\r\n/g, '\n').trim() : '';
  const excerpt = hasRealFullText
    ? bodyText.split('\n').slice(0, 2).join(' / ').slice(0, 240)
    : (c.excerpt || '').slice(0, 240);

  const extraNotes: string[] = [];
  if (!poetId) extraNotes.push('تحتاج ربطاً يدوياً بملف شاعر في الموسوعة.');
  if (isRestrictedOrUnknown) extraNotes.push('حالة الحقوق غير مكتملة — يُسمح بالحفظ كمسودة ويُمنع نشر النص الكامل حتى التحقق.');
  if (Array.isArray(c.verificationReasons) && c.verificationReasons.length > 0) {
    extraNotes.push(`أسباب المراجعة: ${c.verificationReasons.join(' · ')}`);
  }

  const slug = `${slugifyPoetName(title)}-${Date.now().toString(36).slice(-5)}`;
  const payload: Record<string, unknown> = {
    title,
    normalized_title: normalizedTitle,
    slug,
    subtitle: (input.poetName || c.poetName || '').trim() || null,
    excerpt,
    body_text: bodyText,
    kind: 'poem',
    status: targetStatus,
    is_visible: false,
    poetry_type: c.poemType && c.poemType !== 'غير محدد' ? c.poemType : null,
    poem_meter: c.poemMeter || null,
    poem_rhyme: c.poemRhyme || null,
    poem_purpose: c.poemPurpose || c.poemTheme || null,
    source_name: c.sourceName || c.sourceId || null,
    poet_id: poetId,
    source_ref: c.externalRef || null,
    rights_status: normalizedRights,
    rights_owner: c.rightsOwner || null,
    rights_evidence_url: c.rightsEvidenceUrl || null,
    rights_note: [
      c.rightsNote ||
        (hasRealFullText
          ? 'نص مستورد كمسودة — يُراجع تحريرياً قبل النشر.'
          : 'حُفظت البيانات الوصفية ورابط المصدر كمسودة دون اختلاق أبيات.'),
      ...extraNotes,
    ]
      .filter(Boolean)
      .join(' · '),
    internal_source_url: c.sourceUrl || null,
    created_by: vaultAuth.userId,
  };

  const optionalCols = [
    'normalized_title',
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
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    let retries = 0;
    while (!res.ok && retries < 3) {
      const txt = await res.text().catch(() => '');
      if (isMissingColumnError(res.status, txt)) {
        retries += 1;
        let removed = false;
        for (const col of optionalCols) {
          if (txt.includes(col) && col in payload) {
            delete payload[col];
            removed = true;
          }
        }
        if (!removed) return { ok: false, statusCode: res.status, error: `تعذّر حفظ القصيدة (${res.status}). ${txt.slice(0, 140)}`.trim() };
        res = await fetch(`${cfg.url}/rest/v1/articles`, {
          method: 'POST',
          headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify(payload),
        });
      } else {
        return { ok: false, statusCode: res.status, error: `تعذّر حفظ القصيدة (${res.status}). ${txt.slice(0, 140)}`.trim() };
      }
    }
    if (!res.ok) {
      const txt2 = await res.text().catch(() => '');
      return { ok: false, statusCode: res.status, error: `تعذّر حفظ القصيدة (${res.status}). ${txt2.slice(0, 140)}`.trim() };
    }
    const rows = (await res.json()) as Array<{ id: string; slug: string; title: string }>;
    const article = rows[0];
    await upsertDiscoveryState(env, vaultAuth, {
      domain: 'poems',
      item_key: buildPoemDedupKey(poetId || input.poetName || 'unlinked', title),
      external_ref: c.externalRef || null,
      display_title: title,
      state: hasRealFullText && !isRestrictedOrUnknown && poetId ? 'draft' : 'needs_review',
      owner_id: poetId,
      last_source: c.sourceName || c.sourceId,
    });
    return { ok: true, status: targetStatus, article, needsPoetLinking: !poetId };
  } catch {
    return { ok: false, statusCode: 502, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  }
}

/* ==================== INDEPENDENT STATS (ZERO CROSS-LINKING) ==================== */

export async function computePoetsOnlyStats(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<PoetsOnlyStats> {
  const empty: PoetsOnlyStats = {
    schemaReady: false,
    worksSchemaReady: false,
    totalPoets: 0,
    iraqiPoets: 0,
    arabPoets: 0,
    globalPoets: 0,
    publishedPoets: 0,
    draftPoets: 0,
    reviewPoets: 0,
    poemsTotal: 0,
    poemsReview: 0,
    poetWorksTotal: 0,
    missingImages: 0,
    imagesNeedingReview: 0,
    duplicatesDetected: 0,
    failedJobs: 0,
  };
  const cfg = getDbConfig(env);
  if (!cfg) return empty;
  const headers = buildHeaders(env, vaultAuth);

  const [poetsRes, worksRes, poemsRes, jobsRes] = await Promise.all([
    listStaffPoets(env, vaultAuth),
    listStaffWorks(env, vaultAuth, 'poet'),
    fetch(`${cfg.url}/rest/v1/articles?kind=eq.poem&select=id,status`, { method: 'GET', headers }).catch(() => null),
    fetch(`${cfg.url}/rest/v1/encyclopedia_import_jobs?entity_type=in.(poet,poem,poet_work)&status=eq.failed&select=id`, { method: 'GET', headers }).catch(() => null),
  ]);

  const poets: PoetRecord[] = poetsRes.ok ? poetsRes.poets : [];
  let iraqiPoets = 0;
  let arabPoets = 0;
  let globalPoets = 0;
  let publishedPoets = 0;
  let draftPoets = 0;
  let reviewPoets = 0;
  let missingImages = 0;
  let imagesNeedingReview = 0;
  const seen = new Set<string>();
  let duplicatesDetected = 0;

  for (const p of poets) {
    const scope = p.origin_scope || inferOriginScope(`${p.country || ''} ${p.short_bio || ''}`);
    if (scope === 'iraqi') iraqiPoets += 1;
    else if (scope === 'arab') arabPoets += 1;
    else globalPoets += 1;

    if (p.status === 'published') publishedPoets += 1;
    else if (p.status === 'draft') draftPoets += 1;
    else if (p.status === 'in_review') reviewPoets += 1;

    if (!p.avatar_url) missingImages += 1;
    if (p.portrait_status === 'pending_verification' || p.portrait_status === 'needs_review') {
      imagesNeedingReview += 1;
    }

    const key = normalizeEncyclopediaKey(p.full_name);
    if (key && seen.has(key)) duplicatesDetected += 1;
    seen.add(key);
  }

  let poemsTotal = 0;
  let poemsReview = 0;
  if (poemsRes && poemsRes.ok) {
    const rows = (await poemsRes.json()) as Array<{ id: string; status: string }>;
    if (Array.isArray(rows)) {
      poemsTotal = rows.length;
      poemsReview = rows.filter((r) => r.status === 'in_review' || r.status === 'draft').length;
    }
  }

  let failedJobs = 0;
  if (jobsRes && jobsRes.ok) {
    const jRows = (await jobsRes.json()) as Array<{ id: string }>;
    failedJobs = Array.isArray(jRows) ? jRows.length : 0;
  }

  return {
    schemaReady: poetsRes.ok,
    worksSchemaReady: worksRes.ok,
    totalPoets: poets.length,
    iraqiPoets,
    arabPoets,
    globalPoets,
    publishedPoets,
    draftPoets,
    reviewPoets,
    poemsTotal,
    poemsReview,
    poetWorksTotal: worksRes.ok ? worksRes.works.length : 0,
    missingImages,
    imagesNeedingReview,
    duplicatesDetected,
    failedJobs,
  };
}

export async function computeFiguresOnlyStats(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext
): Promise<FiguresOnlyStats> {
  const empty: FiguresOnlyStats = {
    schemaReady: false,
    worksSchemaReady: false,
    totalFigures: 0,
    iraqiFigures: 0,
    arabFigures: 0,
    globalFigures: 0,
    publishedFigures: 0,
    draftFigures: 0,
    reviewFigures: 0,
    figureWorksTotal: 0,
    missingImages: 0,
    imagesNeedingReview: 0,
    duplicatesDetected: 0,
    failedJobs: 0,
  };
  const cfg = getDbConfig(env);
  if (!cfg) return empty;
  const headers = buildHeaders(env, vaultAuth);

  const [figsRes, worksRes, jobsRes] = await Promise.all([
    listStaffFigures(env, vaultAuth),
    listStaffWorks(env, vaultAuth, 'figure'),
    fetch(`${cfg.url}/rest/v1/encyclopedia_import_jobs?entity_type=in.(figure,figure_work)&status=eq.failed&select=id`, { method: 'GET', headers }).catch(() => null),
  ]);

  const figures: FigureRecord[] = figsRes.ok ? figsRes.figures : [];
  let iraqiFigures = 0;
  let arabFigures = 0;
  let globalFigures = 0;
  let publishedFigures = 0;
  let draftFigures = 0;
  let reviewFigures = 0;
  let missingImages = 0;
  let imagesNeedingReview = 0;
  const seen = new Set<string>();
  let duplicatesDetected = 0;

  for (const f of figures) {
    if (f.origin_scope === 'iraqi') iraqiFigures += 1;
    else if (f.origin_scope === 'arab') arabFigures += 1;
    else globalFigures += 1;

    if (f.status === 'published') publishedFigures += 1;
    else if (f.status === 'draft') draftFigures += 1;
    else if (f.status === 'in_review') reviewFigures += 1;

    if (!f.avatar_url) missingImages += 1;
    if (f.portrait_status === 'pending_verification' || f.portrait_status === 'needs_review') {
      imagesNeedingReview += 1;
    }

    const key = normalizeEncyclopediaKey(f.full_name);
    if (key && seen.has(key)) duplicatesDetected += 1;
    seen.add(key);
  }

  let failedJobs = 0;
  if (jobsRes && jobsRes.ok) {
    const jRows = (await jobsRes.json()) as Array<{ id: string }>;
    failedJobs = Array.isArray(jRows) ? jRows.length : 0;
  }

  return {
    schemaReady: figsRes.ok,
    worksSchemaReady: worksRes.ok,
    totalFigures: figures.length,
    iraqiFigures,
    arabFigures,
    globalFigures,
    publishedFigures,
    draftFigures,
    reviewFigures,
    figureWorksTotal: worksRes.ok ? worksRes.works.length : 0,
    missingImages,
    imagesNeedingReview,
    duplicatesDetected,
    failedJobs,
  };
}
