/**
 * HTTP Handlers for ALMASAHA's Poetry Bot Integration API (`/api/bot/v1/*`).
 *
 * Endpoints:
 *   - GET  /api/bot/v1/health
 *   - POST /api/bot/v1/import/validate
 *   - POST /api/bot/v1/import
 *   - POST /api/bot/v1/media/upload
 *   - GET  /api/bot/v1/settings
 *   - PUT  /api/bot/v1/settings
 *
 * All routes are protected by `verifyBotRequest` (independent of browser sessions),
 * scoped strictly to poetry/poet records & image media, and auditable via `audit_logs`.
 */

import { botJson, logBotAuditEvent, verifyBotRequest, type BotRuntimeEnv } from './auth.ts';
import { normalizeForSearchComparison } from '../../../src/lib/poetsConfig.ts';
import {
  buildBotPoemSubtitle,
  classifyPoemAgainstExisting,
  classifyPoetAgainstExisting,
  parseAndValidateBotPayload,
  type BotPublishStatus,
  type BotRecordDisposition,
  type ExistingPoemRow,
  type ExistingPoetRow,
  type NormalizedBotPoem,
  type NormalizedBotPoet,
} from './schema.ts';

const BOT_SETTINGS_KEY = 'poetry_bot_settings';
const ALLOWED_MEDIA_BUCKETS = new Set(['article-images', 'article-covers', 'author-avatars']);
const MAX_JSON_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_BYTES_BY_BUCKET: Record<string, number> = {
  'author-avatars': 5 * 1024 * 1024,
  'article-images': 10 * 1024 * 1024,
  'article-covers': 10 * 1024 * 1024,
};

export interface PoetryBotSettings {
  batch_size: 10 | 20 | 30;
  live_streaming: boolean;
  auto_publish: boolean;
  default_status: BotPublishStatus;
  active_source: string;
  duplicate_policy: 'skip' | 'update';
}

const DEFAULT_BOT_SETTINGS: PoetryBotSettings = {
  batch_size: 10,
  live_streaming: false,
  auto_publish: false,
  default_status: 'draft',
  active_source: 'qafiyah',
  duplicate_policy: 'skip',
};

function getDbConfig(env: BotRuntimeEnv): { url: string; apiKey: string; bearer: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey, bearer: serviceRole || anonKey };
}

function dbHeaders(cfg: { apiKey: string; bearer: string }, extra: Record<string, string> = {}) {
  return {
    apikey: cfg.apiKey,
    Authorization: `Bearer ${cfg.bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra,
  };
}

function isMissingColumnError(status: number, text: string): boolean {
  const lower = (text || '').toLowerCase();
  return (
    status === 400 &&
    (lower.includes('42703') || lower.includes('pgrst204') || lower.includes('could not find the'))
  );
}

async function readBotSettings(env: BotRuntimeEnv): Promise<PoetryBotSettings> {
  const cfg = getDbConfig(env);
  if (!cfg) return { ...DEFAULT_BOT_SETTINGS };
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(BOT_SETTINGS_KEY)}&select=value&limit=1`,
      { method: 'GET', headers: dbHeaders(cfg) }
    );
    if (!res.ok) return { ...DEFAULT_BOT_SETTINGS };
    const rows = (await res.json()) as Array<{ value?: Record<string, unknown> }>;
    const v = rows?.[0]?.value;
    if (!v || typeof v !== 'object') return { ...DEFAULT_BOT_SETTINGS };
    return sanitizeBotSettings(v, DEFAULT_BOT_SETTINGS);
  } catch {
    return { ...DEFAULT_BOT_SETTINGS };
  }
}

function sanitizeBotSettings(
  input: Record<string, unknown>,
  base: PoetryBotSettings
): PoetryBotSettings {
  const rawBatch = Number(input.batch_size);
  const batch_size: 10 | 20 | 30 =
    rawBatch === 20 ? 20 : rawBatch === 30 ? 30 : rawBatch === 10 ? 10 : base.batch_size;
  const live_streaming =
    typeof input.live_streaming === 'boolean' ? input.live_streaming : base.live_streaming;
  const auto_publish =
    typeof input.auto_publish === 'boolean' ? input.auto_publish : base.auto_publish;
  const default_status: BotPublishStatus =
    input.default_status === 'published'
      ? 'published'
      : input.default_status === 'draft'
        ? 'draft'
        : base.default_status;
  const active_source =
    typeof input.active_source === 'string' && /^[a-z0-9_-]{2,48}$/i.test(input.active_source.trim())
      ? input.active_source.trim().toLowerCase()
      : base.active_source;
  const duplicate_policy: 'skip' | 'update' =
    input.duplicate_policy === 'update'
      ? 'update'
      : input.duplicate_policy === 'skip'
        ? 'skip'
        : base.duplicate_policy;

  return {
    batch_size,
    live_streaming,
    auto_publish,
    default_status,
    active_source,
    duplicate_policy,
  };
}

async function fetchExistingPoets(env: BotRuntimeEnv): Promise<ExistingPoetRow[]> {
  const cfg = getDbConfig(env);
  if (!cfg) return [];
  const res = await fetch(
    `${cfg.url}/rest/v1/poets?select=id,slug,full_name,normalized_name,era,country,birth_info,death_info,poetic_school,short_bio,literary_biography,avatar_url,status,source_name,source_ref,extra_info&limit=2000`,
    { method: 'GET', headers: dbHeaders(cfg) }
  );
  if (!res.ok) return [];
  const rows = (await res.json()) as ExistingPoetRow[];
  return Array.isArray(rows) ? rows : [];
}

async function fetchExistingPoems(env: BotRuntimeEnv): Promise<ExistingPoemRow[]> {
  const cfg = getDbConfig(env);
  if (!cfg) return [];
  const res = await fetch(
    `${cfg.url}/rest/v1/articles?kind=eq.poem&select=id,slug,title,poet_id,source_ref,body_text,subtitle,status,is_visible,published_at,poem_meter,poem_rhyme,poem_purpose&limit=5000`,
    { method: 'GET', headers: dbHeaders(cfg) }
  );
  if (!res.ok) return [];
  const rows = (await res.json()) as ExistingPoemRow[];
  return Array.isArray(rows) ? rows : [];
}

interface ExistingFigureRow {
  id: string;
  slug: string;
  full_name: string;
  normalized_name?: string;
}

async function fetchExistingFigures(env: BotRuntimeEnv): Promise<ExistingFigureRow[]> {
  const cfg = getDbConfig(env);
  if (!cfg) return [];
  const res = await fetch(
    `${cfg.url}/rest/v1/figures?select=id,slug,full_name,normalized_name&limit=2000`,
    { method: 'GET', headers: dbHeaders(cfg) }
  );
  if (!res.ok) return [];
  const rows = (await res.json()) as ExistingFigureRow[];
  return Array.isArray(rows) ? rows : [];
}

function findExactBotFigure(
  ref: { id?: string; slug?: string; name?: string } | null | undefined,
  existingFigures: ExistingFigureRow[]
): ExistingFigureRow | null {
  if (!ref || !existingFigures.length) return null;
  if (ref.id?.trim()) {
    const byId = existingFigures.find((f) => f.id === ref.id!.trim());
    if (byId) return byId;
  }
  if (ref.slug?.trim()) {
    const wantSlug = ref.slug.trim().toLowerCase();
    const bySlug = existingFigures.find((f) => f.slug.trim().toLowerCase() === wantSlug);
    if (bySlug) return bySlug;
  }
  if (ref.name?.trim()) {
    const wantNorm = normalizeForSearchComparison(ref.name);
    if (wantNorm) {
      const exact = existingFigures.filter((f) => {
        const fNorm = f.normalized_name
          ? normalizeForSearchComparison(f.normalized_name)
          : normalizeForSearchComparison(f.full_name);
        return fNorm === wantNorm;
      });
      if (exact.length === 1) return exact[0];
    }
  }
  return null;
}

async function fetchCategoryIdBySlug(
  env: BotRuntimeEnv
): Promise<Record<string, string>> {
  const cfg = getDbConfig(env);
  if (!cfg) return {};
  const res = await fetch(
    `${cfg.url}/rest/v1/categories?select=id,slug&slug=in.(poetry,iraqi-popular-poetry)`,
    { method: 'GET', headers: dbHeaders(cfg) }
  );
  if (!res.ok) return {};
  const rows = (await res.json()) as Array<{ id: string; slug: string }>;
  const map: Record<string, string> = {};
  for (const r of rows || []) map[r.slug] = r.id;
  return map;
}

async function readJsonBody(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const raw = await request.text();
  const byteLength = new TextEncoder().encode(raw).byteLength;
  if (byteLength > MAX_JSON_BYTES) {
    return {
      ok: false,
      response: botJson(
        {
          success: false,
          error: `حجم ملف JSON (${Math.round(byteLength / (1024 * 1024))}MB) يتجاوز الحد الأقصى المسموح.`,
          fixHint: 'قسّم القصائد على ملفين أصغر أو أزل الحقول غير الضرورية.',
        },
        413
      ),
    };
  }
  if (!raw.trim()) {
    return {
      ok: false,
      response: botJson({ success: false, error: 'محتوى الطلب فارغ.' }, 400),
    };
  }
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch (err) {
    return {
      ok: false,
      response: botJson(
        {
          success: false,
          error: `صيغة JSON غير صالحة: ${err instanceof Error ? err.message : 'خطأ تحليل'}`,
          fixHint: 'تحقّق من الفواصل وعلامات التنصيص داخل ملف JSON.',
        },
        400
      ),
    };
  }
}

/* ========================= 1. Health ========================= */

export async function handleBotHealthRequest(
  request: Request,
  env: BotRuntimeEnv
): Promise<Response> {
  if (request.method !== 'GET') {
    return botJson({ success: false, error: 'Method Not Allowed' }, 405);
  }
  const auth = await verifyBotRequest(request, env, { bucket: 'bot_health', maxRequests: 120 });
  if (!auth.ok) return auth.response;

  const cfg = getDbConfig(env);
  if (!cfg) {
    return botJson({
      success: false,
      connected: false,
      error: 'إعدادات قاعدة البيانات غير متوفرة على الخادم.',
    }, 503);
  }

  const checkTable = async (name: string) => {
    try {
      const r = await fetch(`${cfg.url}/rest/v1/${name}?select=id&limit=1`, {
        method: 'GET',
        headers: dbHeaders(cfg),
      });
      return r.ok;
    } catch {
      return false;
    }
  };

  const [poetsOk, articlesOk, mediaOk, settings] = await Promise.all([
    checkTable('poets'),
    checkTable('articles'),
    checkTable('media'),
    readBotSettings(env),
  ]);

  return botJson({
    success: true,
    connected: poetsOk && articlesOk,
    service: 'almasaha-poetry-bot-api',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    tables: {
      poets: poetsOk,
      articles: articlesOk,
      media: mediaOk,
    },
    settings,
  });
}

/* ========================= 2. Validate ========================= */

export async function handleBotImportValidateRequest(
  request: Request,
  env: BotRuntimeEnv
): Promise<Response> {
  if (request.method !== 'POST') {
    return botJson({ success: false, error: 'Method Not Allowed' }, 405);
  }
  const auth = await verifyBotRequest(request, env, { bucket: 'bot_validate', maxRequests: 40 });
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const settings = await readBotSettings(env);
  const rawBody = body.data;
  const payload =
    rawBody &&
    typeof rawBody === 'object' &&
    !Array.isArray(rawBody) &&
    'payload' in (rawBody as Record<string, unknown>)
      ? (rawBody as Record<string, unknown>).payload
      : rawBody;

  const parsed = await parseAndValidateBotPayload(payload, {
    defaultStatus: settings.default_status,
  });

  const [existingPoets, existingPoems] = parsed.collections.length
    ? await Promise.all([fetchExistingPoets(env), fetchExistingPoems(env)])
    : [[], []];

  const itemsReport: Array<{
    poet: string;
    slug: string;
    disposition: BotRecordDisposition;
    matchedId: string | null;
    reason: string;
    poems: Array<{
      title: string;
      slug: string;
      disposition: BotRecordDisposition;
      matchedId: string | null;
      reason: string;
    }>;
  }> = [];

  const counts = {
    newPoets: 0,
    existingPoets: 0,
    updatePoets: 0,
    newPoems: 0,
    existingPoems: 0,
    updatePoems: 0,
    conflictPoems: 0,
  };

  for (const col of parsed.collections) {
    const pCheck = classifyPoetAgainstExisting(col.poet, existingPoets);
    if (pCheck.disposition === 'new') counts.newPoets++;
    else if (pCheck.disposition === 'needs_update') counts.updatePoets++;
    else counts.existingPoets++;

    const poemChecks: Array<{
      title: string;
      slug: string;
      disposition: BotRecordDisposition;
      matchedId: string | null;
      reason: string;
    }> = [];

    for (const pm of col.poems) {
      const c = await classifyPoemAgainstExisting(pm, pCheck.matched?.id || null, existingPoems);
      if (c.disposition === 'new') counts.newPoems++;
      else if (c.disposition === 'needs_update') counts.updatePoems++;
      else if (c.disposition === 'conflict') counts.conflictPoems++;
      else counts.existingPoems++;

      poemChecks.push({
        title: pm.title,
        slug: pm.slug,
        disposition: c.disposition,
        matchedId: c.matched?.id || null,
        reason: c.reason,
      });
    }

    itemsReport.push({
      poet: col.poet.fullName,
      slug: col.poet.slug,
      disposition: pCheck.disposition,
      matchedId: pCheck.matched?.id || null,
      reason: pCheck.reason,
      poems: poemChecks,
    });
  }

  return botJson({
    success: parsed.ok,
    valid: parsed.ok,
    summary: {
      ...parsed.summary,
      ...counts,
    },
    errors: parsed.errors,
    warnings: parsed.warnings,
    duplicates: itemsReport.flatMap((it) => [
      ...(it.disposition !== 'new'
        ? [{ type: 'poet', name: it.poet, disposition: it.disposition, reason: it.reason }]
        : []),
      ...it.poems
        .filter((p) => p.disposition !== 'new')
        .map((p) => ({
          type: 'poem',
          poet: it.poet,
          title: p.title,
          disposition: p.disposition,
          reason: p.reason,
        })),
    ]),
    items: itemsReport,
  });
}

/* ========================= 3. Import (Upsert) ========================= */

async function insertOrUpdatePoet(params: {
  cfg: { url: string; apiKey: string; bearer: string };
  poet: NormalizedBotPoet;
  disposition: BotRecordDisposition;
  matched: ExistingPoetRow | null;
  effectiveStatus: BotPublishStatus;
  allowUpdate: boolean;
}): Promise<{
  action: 'added' | 'updated' | 'skipped';
  poetId: string | null;
  slug: string;
  createdNew: boolean;
}> {
  const { cfg, poet, disposition, matched, effectiveStatus, allowUpdate } = params;

  if (matched && disposition !== 'new') {
    if (!allowUpdate || disposition === 'existing') {
      return { action: 'skipped', poetId: matched.id, slug: matched.slug, createdNew: false };
    }
    const mergedExtra = { ...(matched.extra_info || {}), ...poet.extraInfo };
    const patch: Record<string, unknown> = {
      era: poet.era !== 'غير محدد' ? poet.era : matched.era,
      country: poet.country !== 'غير محدد' ? poet.country : matched.country,
      poetic_school: poet.poeticSchool || matched.poetic_school,
      birth_info: poet.birthYear || matched.birth_info,
      death_info: poet.deathYear || matched.death_info,
      short_bio: poet.shortBio || matched.short_bio,
      literary_biography: poet.literaryBiography || matched.literary_biography,
      extra_info: mergedExtra,
      ...(poet.notableWorks.length > 0 ? { notable_works: poet.notableWorks } : {}),
      ...(poet.media?.url ? { avatar_url: poet.media.url } : {}),
      status: effectiveStatus,
      rights_status: 'user_supplied',
    };
    const res = await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(matched.id)}`, {
      method: 'PATCH',
      headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`فشل تحديث الشاعر «${poet.fullName}» (${res.status}): ${txt.slice(0, 140)}`);
    }
    return { action: 'updated', poetId: matched.id, slug: matched.slug, createdNew: false };
  }

  // Insert new poet
  const insertBody: Record<string, unknown> = {
    slug: poet.slug,
    full_name: poet.fullName,
    english_name: poet.englishName,
    normalized_name: poet.normalizedName,
    short_bio: poet.shortBio,
    literary_biography: poet.literaryBiography,
    era: poet.era,
    country: poet.country,
    birth_info: poet.birthYear,
    death_info: poet.deathYear,
    poetic_school: poet.poeticSchool,
    notable_works: poet.notableWorks,
    extra_info: poet.extraInfo,
    avatar_url: poet.media?.url || null,
    status: effectiveStatus,
    source_name: poet.sourceName,
    source_ref: poet.sourceRef,
    rights_status: 'user_supplied',
    rights_note: 'مضاف عبر ربط بوت تيليجرام المعتمد.',
    verified: false,
  };

  let res = await fetch(`${cfg.url}/rest/v1/poets`, {
    method: 'POST',
    headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
    body: JSON.stringify(insertBody),
  });
  if (!res.ok && isMissingColumnError(res.status, await res.clone().text().catch(() => ''))) {
    delete insertBody.english_name;
    res = await fetch(`${cfg.url}/rest/v1/poets`, {
      method: 'POST',
      headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify(insertBody),
    });
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`فشل حفظ الشاعر «${poet.fullName}» (${res.status}): ${txt.slice(0, 140)}`);
  }
  const rows = (await res.json()) as Array<{ id: string; slug: string }>;
  return { action: 'added', poetId: rows[0]?.id || null, slug: rows[0]?.slug || poet.slug, createdNew: true };
}

async function insertOrUpdatePoem(params: {
  cfg: { url: string; apiKey: string; bearer: string };
  poet: NormalizedBotPoet;
  poetId: string | null;
  figureId?: string | null;
  poem: NormalizedBotPoem;
  disposition: BotRecordDisposition;
  matched: ExistingPoemRow | null;
  categoryId: string | null;
  effectiveStatus: BotPublishStatus;
  allowUpdate: boolean;
  allowConflictOverwrite: boolean;
}): Promise<{ action: 'added' | 'updated' | 'skipped' | 'conflict'; id: string | null }> {
  const {
    cfg,
    poet,
    poetId,
    figureId = null,
    poem,
    disposition,
    matched,
    categoryId,
    effectiveStatus,
    allowUpdate,
    allowConflictOverwrite,
  } = params;

  const isPublished = effectiveStatus === 'published';
  const subtitle = buildBotPoemSubtitle(poet, poem);
  const excerpt = poem.rawText
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .slice(0, 2)
    .join('\n')
    .slice(0, 240);

  if (matched && disposition !== 'new') {
    if (disposition === 'existing') {
      return { action: 'skipped', id: matched.id };
    }
    if (disposition === 'conflict' && (!allowUpdate || !allowConflictOverwrite)) {
      return { action: 'conflict', id: matched.id };
    }
    if (!allowUpdate) {
      return { action: 'skipped', id: matched.id };
    }

    const patch: Record<string, unknown> = {
      subtitle,
      excerpt,
      body_text: poem.rawText,
      poetry_type: poem.style,
      poem_meter: poem.meter || null,
      poem_rhyme: poem.rhyme || null,
      poem_purpose: poem.purpose || null,
      source_name: poem.sourceName || null,
      internal_source_url: poem.sourceUrl || null,
      poet_id: figureId ? null : poetId || matched.poet_id,
      ...(figureId ? { figure_id: figureId } : {}),
      status: effectiveStatus,
      is_visible: isPublished,
      published_at: isPublished ? matched.published_at || new Date().toISOString() : null,
      rights_status: 'user_supplied',
    };
    let res = await fetch(`${cfg.url}/rest/v1/articles?id=eq.${encodeURIComponent(matched.id)}`, {
      method: 'PATCH',
      headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isMissingColumnError(res.status, txt)) {
        for (const col of ['poem_meter', 'poem_rhyme', 'poem_purpose', 'source_name', 'internal_source_url', 'figure_id']) {
          if (txt.includes(col)) delete patch[col];
        }
        res = await fetch(`${cfg.url}/rest/v1/articles?id=eq.${encodeURIComponent(matched.id)}`, {
          method: 'PATCH',
          headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
          body: JSON.stringify(patch),
        });
      }
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`فشل تحديث القصيدة «${poem.title}» (${res.status}): ${txt.slice(0, 140)}`);
    }
    return { action: 'updated', id: matched.id };
  }

  const slug = matched
    ? `${poem.slug}-${Date.now().toString(36).slice(-4)}`
    : poem.slug;

  const insertBody: Record<string, unknown> = {
    slug,
    title: poem.title,
    subtitle,
    excerpt,
    body_text: poem.rawText,
    kind: 'poem',
    category_id: categoryId,
    poetry_type: poem.style,
    poem_meter: poem.meter || null,
    poem_rhyme: poem.rhyme || null,
    poem_purpose: poem.purpose || null,
    source_name: poem.sourceName || null,
    poet_id: figureId ? null : poetId,
    ...(figureId ? { figure_id: figureId } : {}),
    source_ref: poem.sourceRef,
    internal_source_url: poem.sourceUrl || null,
    rights_status: 'user_supplied',
    rights_note: [
      poem.sourceName ? `المصدر: ${poem.sourceName}` : 'مضاف عبر ربط بوت تيليجرام.',
      poem.fromKnowledge ? 'أصل النص: من المعرفة (fromKnowledge: true)' : '',
      poem.warning ? `تنبيه: ${poem.warning}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    status: effectiveStatus,
    is_visible: isPublished,
    published_at: isPublished ? new Date().toISOString() : null,
    allow_comments: true,
    is_featured: false,
    is_editors_pick: false,
    seo_title: `${poem.title} — ${poet.fullName}`,
    seo_description: excerpt,
  };

  let res = await fetch(`${cfg.url}/rest/v1/articles`, {
    method: 'POST',
    headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
    body: JSON.stringify(insertBody),
  });
  let retries = 0;
  const optionalCols = ['poem_meter', 'poem_rhyme', 'poem_purpose', 'source_name', 'internal_source_url', 'poet_id', 'figure_id', 'source_ref', 'rights_status', 'rights_note'];
  while (!res.ok && retries < 3) {
    const txt = await res.text().catch(() => '');
    if (!isMissingColumnError(res.status, txt)) {
      throw new Error(`فشل حفظ القصيدة «${poem.title}» (${res.status}): ${txt.slice(0, 140)}`);
    }
    retries++;
    let removed = false;
    for (const col of optionalCols) {
      if (txt.includes(col) && col in insertBody) {
        delete insertBody[col];
        removed = true;
      }
    }
    if (!removed) {
      throw new Error(`فشل حفظ القصيدة «${poem.title}» (${res.status}): ${txt.slice(0, 140)}`);
    }
    res = await fetch(`${cfg.url}/rest/v1/articles`, {
      method: 'POST',
      headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify(insertBody),
    });
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`فشل حفظ القصيدة «${poem.title}» (${res.status}): ${txt.slice(0, 140)}`);
  }
  const rows = (await res.json()) as Array<{ id: string }>;
  return { action: 'added', id: rows[0]?.id || null };
}

export async function handleBotImportRequest(
  request: Request,
  env: BotRuntimeEnv
): Promise<Response> {
  if (request.method !== 'POST') {
    return botJson({ success: false, error: 'Method Not Allowed' }, 405);
  }
  const auth = await verifyBotRequest(request, env, { bucket: 'bot_import', maxRequests: 20 });
  if (!auth.ok) return auth.response;

  const cfg = getDbConfig(env);
  if (!cfg) {
    return botJson({ success: false, error: 'إعدادات Supabase غير متوفرة على الخادم.' }, 503);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const wrapper = body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
  const payload = 'payload' in wrapper ? wrapper.payload : body.data;
  const options =
    wrapper.options && typeof wrapper.options === 'object'
      ? (wrapper.options as Record<string, unknown>)
      : {};

  const settings = await readBotSettings(env);
  const duplicatePolicy: 'skip' | 'update' =
    options.duplicatePolicy === 'update'
      ? 'update'
      : options.duplicatePolicy === 'skip'
        ? 'skip'
        : settings.duplicate_policy;
  const allowUpdate = duplicatePolicy === 'update' && options.allowUpdate === true;
  const allowConflictOverwrite = allowUpdate && options.allowConflictOverwrite === true;
  const confirmPublish = options.confirmPublish === true;
  const rollbackOnFailure = options.rollbackOnFailure !== false;

  const parsed = await parseAndValidateBotPayload(payload, {
    defaultStatus: settings.default_status,
  });

  if (!parsed.ok) {
    const firstErr = parsed.errors[0];
    return botJson(
      {
        success: false,
        error: firstErr?.message || 'فشل التحقق من بنية ملف الاستيراد.',
        field: firstErr?.field || null,
        path: firstErr?.path || null,
        fixHint: firstErr?.fixHint || 'تحقّق من وجود poet.name ومصفوفة poems صالحة.',
        errors: parsed.errors,
        warnings: parsed.warnings,
        summary: parsed.summary,
      },
      422
    );
  }

  const [existingPoets, existingPoems, existingFigures, categoryMap] = await Promise.all([
    fetchExistingPoets(env),
    fetchExistingPoems(env),
    fetchExistingFigures(env),
    fetchCategoryIdBySlug(env),
  ]);

  const startedAt = Date.now();
  const report = {
    poetsAdded: 0,
    poetsUpdated: 0,
    poetsSkipped: 0,
    poetsFailed: 0,
    poemsAdded: 0,
    poemsUpdated: 0,
    poemsSkipped: 0,
    poemsConflict: 0,
    poemsFailed: 0,
    rolledBackPoetIds: [] as string[],
    errors: [] as Array<{ path: string; label: string; message: string }>,
    durationMs: 0,
  };

  const results: Array<{
    poetName: string;
    poetId: string | null;
    poetSlug: string;
    poetAction: 'added' | 'updated' | 'skipped' | 'failed';
    status: BotPublishStatus;
    poems: Array<{ title: string; action: string; id: string | null }>;
  }> = [];

  for (const col of parsed.collections) {
    const canPublish = confirmPublish || settings.auto_publish;
    const effectivePoetStatus: BotPublishStatus =
      col.poet.requestedStatus === 'published' && canPublish ? 'published' : 'draft';

    const pCheck = classifyPoetAgainstExisting(col.poet, existingPoets);
    let poetOutcome: {
      action: 'added' | 'updated' | 'skipped';
      poetId: string | null;
      slug: string;
      createdNew: boolean;
    };

    try {
      poetOutcome = await insertOrUpdatePoet({
        cfg,
        poet: col.poet,
        disposition: pCheck.disposition,
        matched: pCheck.matched,
        effectiveStatus: effectivePoetStatus,
        allowUpdate,
      });
      if (poetOutcome.action === 'added') report.poetsAdded++;
      else if (poetOutcome.action === 'updated') report.poetsUpdated++;
      else report.poetsSkipped++;
    } catch (err) {
      report.poetsFailed++;
      const msg = err instanceof Error ? err.message : 'تعذّر حفظ الشاعر.';
      report.errors.push({ path: col.path, label: col.poet.fullName, message: msg });
      results.push({
        poetName: col.poet.fullName,
        poetId: null,
        poetSlug: col.poet.slug,
        poetAction: 'failed',
        status: effectivePoetStatus,
        poems: [],
      });
      continue;
    }

    const poemResults: Array<{ title: string; action: string; id: string | null }> = [];
    let collectionAddedOrUpdated = 0;
    let collectionFailed = 0;

    for (const pm of col.poems) {
      const effectivePoemStatus: BotPublishStatus =
        pm.requestedStatus === 'published' && canPublish ? 'published' : 'draft';
      try {
        const matchedFigure = findExactBotFigure(pm.figureRef, existingFigures);
        if (pm.figureRef && !matchedFigure) {
          const label = pm.figureRef.name || pm.figureRef.slug || pm.figureRef.id || 'شخصية غير محددة';
          report.errors.push({
            path: pm.path,
            label: `${pm.title} (شخصية غير موجودة)`,
            message: `الشخصية «${label}» غير موجودة في موسوعة الشخصيات — لم يتم إنشاؤها تلقائياً.`,
          });
        }
        const c = await classifyPoemAgainstExisting(pm, poetOutcome.poetId, existingPoems);
        const categoryId = categoryMap[pm.categorySlug] || categoryMap['poetry'] || null;
        const pmOut = await insertOrUpdatePoem({
          cfg,
          poet: col.poet,
          poetId: matchedFigure ? null : poetOutcome.poetId,
          figureId: matchedFigure?.id || null,
          poem: pm,
          disposition: c.disposition,
          matched: c.matched,
          categoryId,
          effectiveStatus: effectivePoemStatus,
          allowUpdate,
          allowConflictOverwrite,
        });
        if (pmOut.action === 'added') {
          report.poemsAdded++;
          collectionAddedOrUpdated++;
        } else if (pmOut.action === 'updated') {
          report.poemsUpdated++;
          collectionAddedOrUpdated++;
        } else if (pmOut.action === 'conflict') {
          report.poemsConflict++;
        } else {
          report.poemsSkipped++;
        }
        poemResults.push({ title: pm.title, action: pmOut.action, id: pmOut.id });
      } catch (err) {
        report.poemsFailed++;
        collectionFailed++;
        report.errors.push({
          path: pm.path,
          label: `${pm.title} (${col.poet.fullName})`,
          message: err instanceof Error ? err.message : 'تعذّر حفظ القصيدة.',
        });
        poemResults.push({ title: pm.title, action: 'failed', id: null });
      }
    }

    // Safe rollback: only delete a brand-new poet created in this call if ALL its poems failed
    if (
      rollbackOnFailure &&
      poetOutcome.createdNew &&
      poetOutcome.poetId &&
      col.poems.length > 0 &&
      collectionAddedOrUpdated === 0 &&
      collectionFailed === col.poems.length
    ) {
      try {
        await fetch(`${cfg.url}/rest/v1/poets?id=eq.${encodeURIComponent(poetOutcome.poetId)}`, {
          method: 'DELETE',
          headers: dbHeaders(cfg),
        });
        report.rolledBackPoetIds.push(poetOutcome.poetId);
        report.poetsAdded = Math.max(0, report.poetsAdded - 1);
      } catch {
        // Non-fatal rollback attempt
      }
    }

    results.push({
      poetName: col.poet.fullName,
      poetId: poetOutcome.poetId,
      poetSlug: poetOutcome.slug,
      poetAction: poetOutcome.action,
      status: effectivePoetStatus,
      poems: poemResults,
    });
  }

  report.durationMs = Date.now() - startedAt;

  await logBotAuditEvent(env, {
    action: 'bot_poetry_import',
    entityType: 'poetry_bot',
    details: {
      ip: auth.clientIp,
      duplicatePolicy,
      allowUpdate,
      confirmPublish,
      report: {
        poetsAdded: report.poetsAdded,
        poetsUpdated: report.poetsUpdated,
        poetsSkipped: report.poetsSkipped,
        poetsFailed: report.poetsFailed,
        poemsAdded: report.poemsAdded,
        poemsUpdated: report.poemsUpdated,
        poemsSkipped: report.poemsSkipped,
        poemsConflict: report.poemsConflict,
        poemsFailed: report.poemsFailed,
        durationMs: report.durationMs,
      },
    },
  });

  return botJson({
    success: report.poetsFailed === 0 && report.poemsFailed === 0,
    report,
    warnings: parsed.warnings,
    results,
  });
}

/* ========================= 4. Media Upload ========================= */

function detectImageMagicBytes(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  // AVIF: ....ftypavif / ftypavis / ftypmif1
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return { ext: 'avif', mime: 'image/avif' };
    }
  }
  return null;
}

export async function handleBotMediaUploadRequest(
  request: Request,
  env: BotRuntimeEnv
): Promise<Response> {
  if (request.method !== 'POST') {
    return botJson({ success: false, error: 'Method Not Allowed' }, 405);
  }
  const auth = await verifyBotRequest(request, env, { bucket: 'bot_media_upload', maxRequests: 20 });
  if (!auth.ok) return auth.response;

  const cfg = getDbConfig(env);
  if (!cfg) {
    return botJson({ success: false, error: 'إعدادات Supabase Storage غير متوفرة.' }, 503);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return botJson(
      { success: false, error: 'يجب إرسال الملف بصيغة multipart/form-data صالحة.' },
      400
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return botJson({ success: false, error: 'لم يتم إرفاق حقل file بالطلب.' }, 400);
  }

  const requestedBucket = String(formData.get('bucket') || 'article-images').trim();
  const bucket = ALLOWED_MEDIA_BUCKETS.has(requestedBucket) ? requestedBucket : 'article-images';
  const maxBytes = MAX_UPLOAD_BYTES_BY_BUCKET[bucket] || 10 * 1024 * 1024;
  const altText = String(formData.get('alt') || 'صورة شاعر').trim().slice(0, 200);
  const rawFolder = String(formData.get('folder') || 'poets-bot').trim().toLowerCase();
  const folder = rawFolder.replace(/[^a-z0-9_-]/g, '') || 'poets-bot';

  if (file.size <= 0 || file.size > maxBytes) {
    return botJson(
      {
        success: false,
        error: `حجم الصورة غير صالح أو يتجاوز الحد المسموح (${Math.round(maxBytes / (1024 * 1024))}MB).`,
      },
      413
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageMagicBytes(bytes);
  if (!detected) {
    return botJson(
      {
        success: false,
        error: 'نوع الملف غير مدعوم أو لا يطابق صورة صالحة (المسموح: JPEG, PNG, WebP, AVIF فقط).',
      },
      415
    );
  }

  const randId =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const storagePath = `${folder}/${randId}.${detected.ext}`;

  const uploadRes = await fetch(`${cfg.url}/storage/v1/object/${bucket}/${storagePath}`, {
    method: 'POST',
    headers: {
      apikey: cfg.apiKey,
      Authorization: `Bearer ${cfg.bearer}`,
      'Content-Type': detected.mime,
      'x-upsert': 'false',
    },
    body: new Blob([bytes], { type: detected.mime }),
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    return botJson(
      {
        success: false,
        error: `فشل رفع الصورة إلى التخزين (${uploadRes.status}). ${errText.slice(0, 140)}`.trim(),
      },
      502
    );
  }

  const publicUrl = `${cfg.url}/storage/v1/object/public/${bucket}/${storagePath}`;
  let mediaId: string | null = null;
  try {
    const metaRes = await fetch(`${cfg.url}/rest/v1/media`, {
      method: 'POST',
      headers: dbHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify({
        uploaded_by: null,
        bucket,
        storage_path: storagePath,
        public_url: publicUrl,
        file_name: `${randId}.${detected.ext}`,
        mime_type: detected.mime,
        size_bytes: bytes.length,
        alt_text: altText,
        folder,
      }),
    });
    if (metaRes.ok) {
      const rows = (await metaRes.json()) as Array<{ id?: string }>;
      mediaId = rows?.[0]?.id || null;
    }
  } catch {
    // Non-fatal metadata record failure
  }

  await logBotAuditEvent(env, {
    action: 'bot_media_upload',
    entityType: 'media',
    entityId: mediaId,
    details: { ip: auth.clientIp, bucket, storagePath, mimeType: detected.mime, sizeBytes: bytes.length },
  });

  return botJson({
    success: true,
    media: {
      mediaId: mediaId || storagePath,
      url: publicUrl,
      type: 'image',
      bucket,
      storagePath,
      mimeType: detected.mime,
      sizeBytes: bytes.length,
    },
  });
}

/* ========================= 5. Settings (Scoped) ========================= */

export async function handleBotSettingsRequest(
  request: Request,
  env: BotRuntimeEnv
): Promise<Response> {
  const auth = await verifyBotRequest(request, env, { bucket: 'bot_settings', maxRequests: 30 });
  if (!auth.ok) return auth.response;

  if (request.method === 'GET') {
    const settings = await readBotSettings(env);
    return botJson({ success: true, settings });
  }

  if (request.method === 'PUT') {
    const cfg = getDbConfig(env);
    if (!cfg) {
      return botJson({ success: false, error: 'إعدادات Supabase غير متوفرة.' }, 503);
    }
    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
      return botJson({ success: false, error: 'بيانات الإعدادات غير صالحة.' }, 400);
    }

    const current = await readBotSettings(env);
    const updated = sanitizeBotSettings(body.data as Record<string, unknown>, current);

    const res = await fetch(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
      method: 'POST',
      headers: dbHeaders(cfg, { Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify({
        key: BOT_SETTINGS_KEY,
        value: updated,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return botJson(
        { success: false, error: `تعذّر حفظ إعدادات البوت (${res.status}): ${txt.slice(0, 120)}` },
        502
      );
    }

    await logBotAuditEvent(env, {
      action: 'bot_settings_update',
      entityType: 'poetry_bot',
      details: { ip: auth.clientIp, settings: updated },
    });

    return botJson({ success: true, settings: updated });
  }

  return botJson({ success: false, error: 'Method Not Allowed' }, 405);
}
