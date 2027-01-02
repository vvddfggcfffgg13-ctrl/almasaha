import type { AiRuntimeEnv } from './ai/types.ts';
import { verifyStaffRequest } from './ai/auth.ts';
import { validateSafeExternalUrl } from './urlSafety.ts';

export type QuoteType =
  | 'single_verse'
  | 'short_verses'
  | 'poem_excerpt'
  | 'literary_quote'
  | 'figure_saying'
  | 'selected_text';

export type VerificationBadgeType =
  | 'none'
  | 'poet_classical'
  | 'poet_iraqi'
  | 'writer_editor'
  | 'editorial_board'
  | 'figure_verified'
  | 'founder_dev';

export type FollowTargetType = 'poet' | 'figure' | 'author' | 'profile';
export type BadgeTargetType = 'poet' | 'figure' | 'author' | 'profile';
export type CorrectionTargetType = 'article' | 'poem' | 'poet' | 'figure' | 'author' | 'quote';

const VALID_QUOTE_TYPES = new Set<QuoteType>([
  'single_verse',
  'short_verses',
  'poem_excerpt',
  'literary_quote',
  'figure_saying',
  'selected_text',
]);

const VALID_BADGE_TYPES = new Set<VerificationBadgeType>([
  'none',
  'poet_classical',
  'poet_iraqi',
  'writer_editor',
  'editorial_board',
  'figure_verified',
  'founder_dev',
]);

const VALID_FOLLOW_TARGETS = new Set<FollowTargetType>(['poet', 'figure', 'author', 'profile']);
const VALID_BADGE_TARGETS = new Set<BadgeTargetType>(['poet', 'figure', 'author', 'profile']);
const VALID_CORRECTION_TARGETS = new Set<CorrectionTargetType>([
  'article',
  'poem',
  'poet',
  'figure',
  'author',
  'quote',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getSupabaseConfig(env: AiRuntimeEnv): {
  url: string;
  anonKey: string;
  serviceKey: string;
} | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || (!anonKey && !serviceKey)) return null;
  return { url, anonKey: anonKey || serviceKey, serviceKey };
}

function restHeaders(apiKey: string, bearer?: string, prefer?: string): Record<string, string> {
  const h: Record<string, string> = {
    apikey: apiKey,
    Authorization: `Bearer ${bearer || apiKey}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (prefer) h.Prefer = prefer;
  return h;
}

function isMissingTableError(status: number, bodyText: string): boolean {
  if (status === 404) return true;
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('pgrst205') ||
    lower.includes('42p01') ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist')
  );
}

function sanitizeOptionalUrl(raw: unknown): { ok: boolean; value: string | null; error?: string } {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) return { ok: true, value: null };
  try {
    validateSafeExternalUrl(str);
    return { ok: true, value: str.slice(0, 1000) };
  } catch (err) {
    return {
      ok: false,
      value: null,
      error: err instanceof Error ? err.message : 'الرابط غير صالح أو غير آمن.',
    };
  }
}

function isAdminRole(role?: string | null): boolean {
  return role === 'admin' || role === 'founder' || role === 'super_admin';
}

function isUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_RE.test(val.trim());
}

async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function verifyAnyUserRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<{ ok: true; userId: string; email: string; token: string } | { ok: false; status: number; error: string }> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) {
    return { ok: false, status: 503, error: 'إعدادات Supabase غير متوفرة على الخادم.' };
  }
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'يتطلب هذا الإجراء تسجيل الدخول أولاً.' };
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length < 20) {
    return { ok: false, status: 401, error: 'رمز الجلسة غير صالح.' };
  }
  const res = await fetch(`${cfg.url}/auth/v1/user`, {
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    return { ok: false, status: 401, error: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.' };
  }
  const user = (await res.json()) as { id?: string; email?: string };
  if (!user?.id) return { ok: false, status: 401, error: 'تعذّر التحقق من هوية الحساب.' };
  return { ok: true, userId: user.id, email: user.email || '', token };
}

async function readOfficialSiteEmail(env: AiRuntimeEnv): Promise<string | null> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return null;
  const key = cfg.serviceKey || cfg.anonKey;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/site_settings?key=eq.general&select=value&limit=1`,
      { headers: restHeaders(key) }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ value?: { contact_email?: string } }>;
    const email = rows?.[0]?.value?.contact_email?.trim();
    return email && email.includes('@') ? email : null;
  } catch {
    return null;
  }
}

async function tryNotifyAdminsInDb(
  env: AiRuntimeEnv,
  title: string,
  body: string,
  link: string
): Promise<void> {
  const cfg = getSupabaseConfig(env);
  if (!cfg?.serviceKey) return;
  try {
    const rolesRes = await fetch(
      `${cfg.url}/rest/v1/user_roles?role=in.(founder,admin,editor)&select=user_id`,
      { headers: restHeaders(cfg.serviceKey) }
    );
    if (!rolesRes.ok) return;
    const roles = (await rolesRes.json()) as Array<{ user_id?: string }>;
    const userIds = Array.from(new Set(roles.map((r) => r.user_id).filter(Boolean))) as string[];
    if (userIds.length === 0) return;

    const rows = userIds.map((uid) => ({
      user_id: uid,
      type: 'editorial_notice',
      title,
      body,
      link_url: link,
      is_read: false,
    }));
    await fetch(`${cfg.url}/rest/v1/notifications`, {
      method: 'POST',
      headers: restHeaders(cfg.serviceKey, undefined, 'return=minimal'),
      body: JSON.stringify(rows),
    });
  } catch {
    // Non-blocking notification
  }
}

async function trySendCorrectionEmail(
  env: AiRuntimeEnv,
  toEmail: string,
  subject: string,
  textBody: string
): Promise<boolean> {
  const resendKey = (env as Record<string, string | undefined>).RESEND_API_KEY?.trim();
  const fromEmail =
    (env as Record<string, string | undefined>).OFFICIAL_FROM_EMAIL?.trim() ||
    'onboarding@resend.dev';
  if (!resendKey || !toEmail) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject,
        text: textBody,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const MIGRATION_NOTICE =
  'يتطلب تفعيل هذه الميزة تشغيل ملف الترقية supabase/migrations/019_editorial_platform_upgrade.sql في قاعدة البيانات.';

/* ============================================================================
 * 1. QUOTES & SELECTED VERSES
 * ============================================================================ */

export async function handleQuotesListRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: true, schemaReady: false, items: [], error: 'Supabase غير مُعد.' }, 200);

  const url = new URL(request.url);
  const includeAll = url.searchParams.get('includeAll') === 'true';
  const ownerType = url.searchParams.get('ownerType');
  const poetId = url.searchParams.get('poetId');
  const figureId = url.searchParams.get('figureId');
  const authorId = url.searchParams.get('authorId');
  const featured = url.searchParams.get('featured');
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 30)));

  let bearer: string | undefined;
  let apiKey = cfg.anonKey;
  if (includeAll) {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    bearer = auth.session.token;
    apiKey = cfg.serviceKey || cfg.anonKey;
  } else if (cfg.serviceKey) {
    apiKey = cfg.serviceKey;
  }

  const params = new URLSearchParams();
  params.set(
    'select',
    'id,quote_type,body,owner_type,poet_id,figure_id,author_id,owner_name_cache,source_title,source_url,context_note,status,is_featured,published_at,created_at,updated_at'
  );
  if (!includeAll) params.set('status', 'eq.published');
  if (ownerType && VALID_FOLLOW_TARGETS.has(ownerType as FollowTargetType)) {
    params.set('owner_type', `eq.${ownerType}`);
  }
  if (poetId && isUuid(poetId)) params.set('poet_id', `eq.${poetId}`);
  if (figureId && isUuid(figureId)) params.set('figure_id', `eq.${figureId}`);
  if (authorId && isUuid(authorId)) params.set('author_id', `eq.${authorId}`);
  if (featured === 'true') params.set('is_featured', 'eq.true');
  params.set('order', 'published_at.desc,created_at.desc');
  params.set('limit', String(limit));

  const res = await fetch(`${cfg.url}/rest/v1/quotes?${params.toString()}`, {
    headers: restHeaders(apiKey, bearer),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) {
      return json({ ok: true, schemaReady: false, items: [], message: MIGRATION_NOTICE });
    }
    return json({ ok: false, error: 'تعذّر جلب الاقتباسات والمختارات.' }, 502);
  }
  const items = await res.json();
  return json({ ok: true, schemaReady: true, items: Array.isArray(items) ? items : [] });
}

export async function handleQuoteCreateRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return json({ ok: false, error: 'البيانات المرسلة غير صالحة.' }, 400);

  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (text.length < 3 || text.length > 5000) {
    return json({ ok: false, error: 'نص الاقتباس مطلوب (بين 3 و5000 حرف).' }, 400);
  }

  const quoteType = VALID_QUOTE_TYPES.has(body.quote_type as QuoteType)
    ? (body.quote_type as QuoteType)
    : 'literary_quote';
  const ownerType = VALID_FOLLOW_TARGETS.has(body.owner_type as FollowTargetType)
    ? (body.owner_type as FollowTargetType)
    : 'poet';

  const sourceUrlCheck = sanitizeOptionalUrl(body.source_url);
  if (!sourceUrlCheck.ok) return json({ ok: false, error: sourceUrlCheck.error }, 400);

  const status =
    typeof body.status === 'string' && ['draft', 'in_review', 'published', 'archived'].includes(body.status)
      ? body.status
      : 'published';

  const payload = {
    quote_type: quoteType,
    body: text,
    owner_type: ownerType,
    poet_id: isUuid(body.poet_id) ? body.poet_id : null,
    figure_id: isUuid(body.figure_id) ? body.figure_id : null,
    author_id: isUuid(body.author_id) ? body.author_id : null,
    owner_name_cache: typeof body.owner_name_cache === 'string' ? body.owner_name_cache.trim().slice(0, 180) : null,
    source_title: typeof body.source_title === 'string' ? body.source_title.trim().slice(0, 260) : null,
    source_url: sourceUrlCheck.value,
    context_note: typeof body.context_note === 'string' ? body.context_note.trim().slice(0, 600) : null,
    status,
    is_featured: Boolean(body.is_featured),
    created_by: auth.session.userId,
    published_at: status === 'published' ? new Date().toISOString() : null,
  };

  const res = await fetch(`${cfg.url}/rest/v1/quotes`, {
    method: 'POST',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token, 'return=representation'),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
    return json({ ok: false, error: 'تعذّر حفظ الاقتباس.' }, 502);
  }
  const rows = (await res.json()) as unknown[];
  return json({ ok: true, item: rows?.[0] || null }, 201);
}

export async function handleQuoteUpdateRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  if (!isUuid(id)) return json({ ok: false, error: 'معرّف الاقتباس غير صالح.' }, 400);
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return json({ ok: false, error: 'البيانات المرسلة غير صالحة.' }, 400);

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.body === 'string') {
    const t = body.body.trim();
    if (t.length < 3 || t.length > 5000) return json({ ok: false, error: 'نص الاقتباس غير صالح.' }, 400);
    patch.body = t;
  }
  if (body.quote_type && VALID_QUOTE_TYPES.has(body.quote_type as QuoteType)) patch.quote_type = body.quote_type;
  if (body.owner_type && VALID_FOLLOW_TARGETS.has(body.owner_type as FollowTargetType)) patch.owner_type = body.owner_type;
  if ('poet_id' in body) patch.poet_id = isUuid(body.poet_id) ? body.poet_id : null;
  if ('figure_id' in body) patch.figure_id = isUuid(body.figure_id) ? body.figure_id : null;
  if ('author_id' in body) patch.author_id = isUuid(body.author_id) ? body.author_id : null;
  if ('owner_name_cache' in body) {
    patch.owner_name_cache = typeof body.owner_name_cache === 'string' ? body.owner_name_cache.trim().slice(0, 180) : null;
  }
  if ('source_title' in body) {
    patch.source_title = typeof body.source_title === 'string' ? body.source_title.trim().slice(0, 260) : null;
  }
  if ('source_url' in body) {
    const check = sanitizeOptionalUrl(body.source_url);
    if (!check.ok) return json({ ok: false, error: check.error }, 400);
    patch.source_url = check.value;
  }
  if ('context_note' in body) {
    patch.context_note = typeof body.context_note === 'string' ? body.context_note.trim().slice(0, 600) : null;
  }
  if (typeof body.is_featured === 'boolean') patch.is_featured = body.is_featured;
  if (typeof body.status === 'string' && ['draft', 'in_review', 'published', 'archived'].includes(body.status)) {
    patch.status = body.status;
    if (body.status === 'published') patch.published_at = new Date().toISOString();
  }

  const res = await fetch(`${cfg.url}/rest/v1/quotes?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token, 'return=representation'),
    body: JSON.stringify(patch),
  });
  if (!res.ok) return json({ ok: false, error: 'تعذّر تحديث الاقتباس.' }, 502);
  const rows = (await res.json()) as unknown[];
  return json({ ok: true, item: rows?.[0] || null });
}

export async function handleQuoteDeleteRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  if (!isUuid(id)) return json({ ok: false, error: 'معرّف الاقتباس غير صالح.' }, 400);
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'حذف الاقتباسات متاح للمدير أو المؤسس فقط.' }, 403);
  }
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const res = await fetch(`${cfg.url}/rest/v1/quotes?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token),
  });
  if (!res.ok) return json({ ok: false, error: 'تعذّر حذف الاقتباس.' }, 502);
  return json({ ok: true });
}

/* ============================================================================
 * 2. PROFILE FOLLOWS (POETS / FIGURES / AUTHORS)
 * ============================================================================ */

export async function handleFollowSummaryRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: true, schemaReady: false, counts: {}, following: [] });

  const url = new URL(request.url);
  const targetType = url.searchParams.get('targetType') as FollowTargetType;
  const idsRaw = (url.searchParams.get('ids') || '').split(',').map((s) => s.trim()).filter(isUuid);

  if (!VALID_FOLLOW_TARGETS.has(targetType)) {
    return json({ ok: false, error: 'نوع الملف غير صالح.' }, 400);
  }

  const counts: Record<string, number> = {};
  if (idsRaw.length > 0) {
    const rpcRes = await fetch(`${cfg.url}/rest/v1/rpc/get_profile_follower_counts`, {
      method: 'POST',
      headers: restHeaders(cfg.serviceKey || cfg.anonKey),
      body: JSON.stringify({ p_target_type: targetType, p_target_ids: idsRaw }),
    });
    if (!rpcRes.ok) {
      const txt = await rpcRes.text();
      if (isMissingTableError(rpcRes.status, txt)) {
        return json({ ok: true, schemaReady: false, counts: {}, following: [], message: MIGRATION_NOTICE });
      }
    } else {
      const rows = (await rpcRes.json()) as Array<{ target_id: string; follower_count: number }>;
      for (const r of rows || []) {
        counts[r.target_id] = Number(r.follower_count) || 0;
      }
    }
  }

  let following: string[] = [];
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const userAuth = await verifyAnyUserRequest(request, env);
    if (userAuth.ok) {
      const meRes = await fetch(
        `${cfg.url}/rest/v1/profile_follows?user_id=eq.${encodeURIComponent(userAuth.userId)}&target_type=eq.${targetType}&select=target_id`,
        { headers: restHeaders(cfg.anonKey, userAuth.token) }
      );
      if (meRes.ok) {
        const rows = (await meRes.json()) as Array<{ target_id: string }>;
        following = (rows || []).map((r) => r.target_id);
      }
    }
  }

  return json({ ok: true, schemaReady: true, counts, following });
}

export async function handleMyFollowsRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const userAuth = await verifyAnyUserRequest(request, env);
  if (!userAuth.ok) return json({ ok: false, error: userAuth.error }, userAuth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: true, schemaReady: false, items: [] });

  const res = await fetch(
    `${cfg.url}/rest/v1/profile_follows?user_id=eq.${encodeURIComponent(userAuth.userId)}&select=id,target_type,target_id,created_at&order=created_at.desc`,
    { headers: restHeaders(cfg.anonKey, userAuth.token) }
  );
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: true, schemaReady: false, items: [], message: MIGRATION_NOTICE });
    return json({ ok: false, error: 'تعذّر جلب قائمة المتابعة.' }, 502);
  }
  const items = await res.json();
  return json({ ok: true, schemaReady: true, items: Array.isArray(items) ? items : [] });
}

async function countFollowersFallback(
  cfg: { url: string; anonKey: string; serviceKey: string },
  targetType: FollowTargetType,
  targetId: string,
  bearer?: string
): Promise<number> {
  const rpcRes = await fetch(`${cfg.url}/rest/v1/rpc/get_profile_follower_counts`, {
    method: 'POST',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey),
    body: JSON.stringify({ p_target_type: targetType, p_target_ids: [targetId] }),
  });
  if (rpcRes.ok) {
    const rows = (await rpcRes.json()) as Array<{ follower_count: number }>;
    return Number(rows?.[0]?.follower_count) || 0;
  }
  // Safe exact-count fallback via Content-Range header
  const headRes = await fetch(
    `${cfg.url}/rest/v1/profile_follows?target_type=eq.${targetType}&target_id=eq.${encodeURIComponent(targetId)}&select=id`,
    {
      method: 'HEAD',
      headers: {
        ...restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : bearer),
        Prefer: 'count=exact',
      },
    }
  );
  const range = headRes.headers.get('content-range') || '';
  const totalPart = range.split('/')[1];
  const parsed = Number(totalPart);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export async function handleFollowCreateRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const userAuth = await verifyAnyUserRequest(request, env);
  if (!userAuth.ok) return json({ ok: false, error: userAuth.error }, userAuth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<{ targetType?: string; targetId?: string }>(request);
  const targetType = body?.targetType as FollowTargetType;
  const targetId = body?.targetId || '';

  if (!VALID_FOLLOW_TARGETS.has(targetType) || !isUuid(targetId)) {
    return json({ ok: false, error: 'معرّف أو نوع الملف غير صالح.' }, 400);
  }
  if (targetType === 'profile' && targetId === userAuth.userId) {
    return json({ ok: false, error: 'لا يمكنك متابعة حسابك الشخصي.' }, 400);
  }

  const insRes = await fetch(`${cfg.url}/rest/v1/profile_follows`, {
    method: 'POST',
    headers: restHeaders(cfg.anonKey, userAuth.token, 'return=minimal'),
    body: JSON.stringify({
      user_id: userAuth.userId,
      target_type: targetType,
      target_id: targetId,
    }),
  });
  if (!insRes.ok) {
    const insTxt = await insRes.text();
    if (isMissingTableError(insRes.status, insTxt)) {
      return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
    }
    if (insRes.status !== 409 && !insTxt.includes('23505')) {
      return json({ ok: false, error: 'تعذّر تسجيل المتابعة حالياً، يرجى المحاولة لاحقاً.' }, 502);
    }
  }

  const followerCount = await countFollowersFallback(cfg, targetType, targetId, userAuth.token);
  return json({ ok: true, following: true, followerCount });
}

export async function handleFollowDeleteRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const userAuth = await verifyAnyUserRequest(request, env);
  if (!userAuth.ok) return json({ ok: false, error: userAuth.error }, userAuth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const url = new URL(request.url);
  const body = await readJson<{ targetType?: string; targetId?: string }>(request);
  const targetType = (body?.targetType || url.searchParams.get('targetType') || '') as FollowTargetType;
  const targetId = body?.targetId || url.searchParams.get('targetId') || '';

  if (!VALID_FOLLOW_TARGETS.has(targetType) || !isUuid(targetId)) {
    return json({ ok: false, error: 'معرّف أو نوع الملف غير صالح.' }, 400);
  }

  const delRes = await fetch(
    `${cfg.url}/rest/v1/profile_follows?user_id=eq.${encodeURIComponent(userAuth.userId)}&target_type=eq.${targetType}&target_id=eq.${encodeURIComponent(targetId)}`,
    { method: 'DELETE', headers: restHeaders(cfg.anonKey, userAuth.token) }
  );
  if (!delRes.ok) {
    const txt = await delRes.text();
    if (isMissingTableError(delRes.status, txt)) {
      return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
    }
    return json({ ok: false, error: 'تعذّر إلغاء المتابعة حالياً، يرجى المحاولة مرة أخرى.' }, 502);
  }

  const followerCount = await countFollowersFallback(cfg, targetType, targetId, userAuth.token);
  return json({ ok: true, following: false, followerCount });
}

export async function handleFollowToggleRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const userAuth = await verifyAnyUserRequest(request, env);
  if (!userAuth.ok) return json({ ok: false, error: userAuth.error }, userAuth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<{ targetType?: string; targetId?: string }>(request);
  const targetType = body?.targetType as FollowTargetType;
  const targetId = body?.targetId || '';

  if (!VALID_FOLLOW_TARGETS.has(targetType) || !isUuid(targetId)) {
    return json({ ok: false, error: 'معرّف أو نوع الحساب غير صالح.' }, 400);
  }
  if (targetType === 'profile' && targetId === userAuth.userId) {
    return json({ ok: false, error: 'لا يمكنك متابعة حسابك الشخصي.' }, 400);
  }

  const checkRes = await fetch(
    `${cfg.url}/rest/v1/profile_follows?user_id=eq.${encodeURIComponent(userAuth.userId)}&target_type=eq.${targetType}&target_id=eq.${encodeURIComponent(targetId)}&select=id&limit=1`,
    { headers: restHeaders(cfg.anonKey, userAuth.token) }
  );
  if (!checkRes.ok) {
    const txt = await checkRes.text();
    if (isMissingTableError(checkRes.status, txt)) return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
    return json({ ok: false, error: 'تعذّر التحقق من حالة المتابعة.' }, 502);
  }
  const existing = (await checkRes.json()) as Array<{ id: string }>;
  let following = false;

  if (Array.isArray(existing) && existing.length > 0) {
    const delRes = await fetch(
      `${cfg.url}/rest/v1/profile_follows?id=eq.${encodeURIComponent(existing[0].id)}`,
      { method: 'DELETE', headers: restHeaders(cfg.anonKey, userAuth.token) }
    );
    if (!delRes.ok) {
      return json({ ok: false, error: 'تعذّر إلغاء المتابعة حالياً، يرجى المحاولة مرة أخرى.' }, 502);
    }
    following = false;
  } else {
    const insRes = await fetch(`${cfg.url}/rest/v1/profile_follows`, {
      method: 'POST',
      headers: restHeaders(cfg.anonKey, userAuth.token, 'return=minimal'),
      body: JSON.stringify({
        user_id: userAuth.userId,
        target_type: targetType,
        target_id: targetId,
      }),
    });
    if (!insRes.ok) {
      const insTxt = await insRes.text();
      if (insRes.status === 409 || insTxt.includes('23505')) {
        following = true;
      } else if (isMissingTableError(insRes.status, insTxt)) {
        return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
      } else {
        return json({ ok: false, error: 'تعذّر تسجيل المتابعة حالياً، يرجى المحاولة لاحقاً.' }, 502);
      }
    } else {
      following = true;
    }
  }

  // Notifications are handled safely & deduplicated by DB trigger trg_notify_profile_follow (Migration 020/021).
  const followerCount = await countFollowersFallback(cfg, targetType, targetId, userAuth.token);
  return json({ ok: true, following, followerCount });
}

/* ============================================================================
 * 2b. POET APPLICATION APPROVAL / REJECTION (ADMIN / FOUNDER ONLY)
 * ============================================================================ */

function normalizeArabicSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(0, 64) || `poet-${Date.now().toString(36)}`;
}

export async function handlePoetApplicationReviewRequest(
  request: Request,
  env: AiRuntimeEnv,
  submissionId: string
): Promise<Response> {
  if (!isUuid(submissionId)) {
    return json({ ok: false, error: 'معرّف الطلب غير صالح.' }, 400);
  }
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'مراجعة طلبات الشعراء متاحة للمؤسس أو رئيس التحرير فقط.' }, 403);
  }

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<{ decision?: 'approved' | 'rejected'; note?: string }>(request);
  const decision = body?.decision;
  if (decision !== 'approved' && decision !== 'rejected') {
    return json({ ok: false, error: 'قرار المراجعة غير صالح.' }, 400);
  }
  const reviewerNote = typeof body?.note === 'string' ? body.note.trim().slice(0, 1000) : '';

  const apiKey = cfg.serviceKey || cfg.anonKey;
  const bearer = cfg.serviceKey ? undefined : auth.session.token;

  const subRes = await fetch(
    `${cfg.url}/rest/v1/submissions?id=eq.${encodeURIComponent(submissionId)}&select=*&limit=1`,
    { headers: restHeaders(apiKey, bearer) }
  );
  if (!subRes.ok) {
    return json({ ok: false, error: 'تعذّر قراءة بيانات الطلب.' }, 502);
  }
  const subRows = (await subRes.json()) as Array<Record<string, unknown>>;
  const sub = subRows?.[0];
  if (!sub) {
    return json({ ok: false, error: 'لم يُعثر على الطلب المحدد.' }, 404);
  }
  if (sub.application_type !== 'poet') {
    return json({ ok: false, error: 'هذا الإجراء مخصص لطلبات الشعراء فقط.' }, 400);
  }

  const applicantUserId = typeof sub.applicant_user_id === 'string' ? sub.applicant_user_id : null;
  const meta = (sub.application_meta && typeof sub.application_meta === 'object'
    ? sub.application_meta
    : {}) as Record<string, unknown>;

  if (decision === 'rejected') {
    const updRes = await fetch(`${cfg.url}/rest/v1/submissions?id=eq.${encodeURIComponent(submissionId)}`, {
      method: 'PATCH',
      headers: restHeaders(apiKey, bearer, 'return=representation'),
      body: JSON.stringify({
        status: 'rejected',
        internal_note: reviewerNote || (sub.internal_note ?? ''),
        reviewed_by: auth.session.userId,
        reviewed_at: new Date().toISOString(),
      }),
    });
    if (!updRes.ok) return json({ ok: false, error: 'تعذّر تحديث حالة الطلب.' }, 502);

    if (applicantUserId) {
      await fetch(`${cfg.url}/rest/v1/notifications`, {
        method: 'POST',
        headers: restHeaders(apiKey, bearer, 'return=minimal'),
        body: JSON.stringify({
          user_id: applicantUserId,
          type: 'poet_application_rejected',
          title: 'تحديث حول طلب الانضمام كشاعر',
          body: reviewerNote
            ? `نأسف لعدم قبول طلبك حالياً. ملاحظة الإدارة: ${reviewerNote}`
            : 'نأسف لعدم قبول طلب الانضمام كشاعر في الوقت الحالي. يمكنك تحديث ملفك وإعادة التقديم لاحقاً.',
          link_url: '/join',
          is_read: false,
        }),
      }).catch(() => {});
    }
    return json({ ok: true, status: 'rejected', linkedPoetId: null });
  }

  // Approve: create or reuse linked poet profile
  let linkedPoetId = typeof sub.linked_poet_id === 'string' ? sub.linked_poet_id : null;
  const displayName = String(meta.literary_name || sub.full_name || '').trim();
  const poetryTrack = String(meta.poetry_track || 'classical') === 'iraqi' ? 'iraqi' : 'classical';
  const badgeType: VerificationBadgeType = poetryTrack === 'iraqi' ? 'poet_iraqi' : 'poet_classical';

  if (!linkedPoetId && applicantUserId) {
    const existingRes = await fetch(
      `${cfg.url}/rest/v1/poets?owner_user_id=eq.${encodeURIComponent(applicantUserId)}&select=id&limit=1`,
      { headers: restHeaders(apiKey, bearer) }
    );
    if (existingRes.ok) {
      const exRows = (await existingRes.json()) as Array<{ id: string }>;
      if (exRows?.[0]?.id) linkedPoetId = exRows[0].id;
    }
  }

  if (!linkedPoetId) {
    const baseSlug = normalizeArabicSlug(String(meta.username || displayName));
    const uniqueSlug = `${baseSlug}-${submissionId.slice(0, 6)}`;
    const normalizedName = displayName.toLowerCase().replace(/\s+/g, ' ').trim();
    const avatarCheck = sanitizeOptionalUrl(meta.avatar_url);
    const poetPayload = {
      slug: uniqueSlug,
      full_name: displayName || 'شاعر المساحة',
      normalized_name: normalizedName || uniqueSlug,
      short_bio: String(sub.bio || '').trim().slice(0, 600),
      literary_biography: String(meta.literary_bio || sub.experience || sub.bio || '').trim().slice(0, 6000),
      era: 'معاصر',
      country: String(meta.country || 'غير محدد').trim().slice(0, 100),
      birth_info: String(meta.birth_year || '').trim().slice(0, 60),
      poetic_school: poetryTrack === 'iraqi' ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح',
      avatar_url: avatarCheck.ok ? avatarCheck.value : null,
      status: 'published',
      verified: true,
      owner_user_id: applicantUserId,
      extra_info: {
        poetry_track: poetryTrack,
        poetic_experience: String(meta.poetic_experience || '').trim().slice(0, 2000),
        approved_from_submission: submissionId,
      },
      created_by: auth.session.userId,
    };

    const createRes = await fetch(`${cfg.url}/rest/v1/poets`, {
      method: 'POST',
      headers: restHeaders(apiKey, bearer, 'return=representation'),
      body: JSON.stringify(poetPayload),
    });
    if (!createRes.ok) {
      const txt = await createRes.text();
      if (isMissingTableError(createRes.status, txt)) {
        return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
      }
      return json({ ok: false, error: 'تعذّر إنشاء ملف الشاعر في الموسوعة. تأكد من تطبيق التحديث (021).' }, 502);
    }
    const createdRows = (await createRes.json()) as Array<{ id: string }>;
    linkedPoetId = createdRows?.[0]?.id || null;
  }

  if (linkedPoetId) {
    await fetch(`${cfg.url}/rest/v1/verification_badges`, {
      method: 'POST',
      headers: {
        ...restHeaders(apiKey, bearer, 'resolution=merge-duplicates,return=minimal'),
      },
      body: JSON.stringify({
        target_type: 'poet',
        target_id: linkedPoetId,
        badge_type: badgeType,
        note: 'توثيق شاعر معتمد عبر طلب الانضمام',
      }),
    }).catch(() => {});
  }

  const patchRes = await fetch(`${cfg.url}/rest/v1/submissions?id=eq.${encodeURIComponent(submissionId)}`, {
    method: 'PATCH',
    headers: restHeaders(apiKey, bearer, 'return=representation'),
    body: JSON.stringify({
      status: 'approved',
      linked_poet_id: linkedPoetId,
      internal_note: reviewerNote || (sub.internal_note ?? ''),
      reviewed_by: auth.session.userId,
      reviewed_at: new Date().toISOString(),
    }),
  });
  if (!patchRes.ok) {
    return json({ ok: false, error: 'تعذّر تحديث حالة الطلب بعد إنشاء ملف الشاعر.' }, 502);
  }

  if (applicantUserId) {
    await fetch(`${cfg.url}/rest/v1/notifications`, {
      method: 'POST',
      headers: restHeaders(apiKey, bearer, 'return=minimal'),
      body: JSON.stringify({
        user_id: applicantUserId,
        type: 'poet_application_approved',
        title: 'تمت الموافقة على انضمامك كشاعر معتمد',
        body: reviewerNote
          ? `مبارك! تم إنشاء ملفك في موسوعة الشعراء وتفعيله بشارة التوثيق. ملاحظة الإدارة: ${reviewerNote}`
          : 'مبارك! تمت الموافقة على طلبك، وأصبح لك ملف موثّق في موسوعة الشعراء.',
        link_url: '/poets',
        is_read: false,
      }),
    }).catch(() => {});
  }

  return json({ ok: true, status: 'approved', linkedPoetId, badgeType });
}

/* ============================================================================
 * 3. VERIFICATION BADGES & AUDIT LOG
 * ============================================================================ */

export async function handleVerificationListRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: true, schemaReady: false, items: [] });

  const url = new URL(request.url);
  const targetType = url.searchParams.get('targetType');
  const idsRaw = (url.searchParams.get('ids') || '').split(',').map((s) => s.trim()).filter(isUuid);

  const params = new URLSearchParams();
  params.set('select', 'id,target_type,target_id,badge_type,note,granted_at,updated_at');
  if (targetType && VALID_BADGE_TARGETS.has(targetType as BadgeTargetType)) {
    params.set('target_type', `eq.${targetType}`);
  }
  if (idsRaw.length > 0) {
    params.set('target_id', `in.(${idsRaw.join(',')})`);
  }
  params.set('limit', '500');

  const res = await fetch(`${cfg.url}/rest/v1/verification_badges?${params.toString()}`, {
    headers: restHeaders(cfg.serviceKey || cfg.anonKey),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: true, schemaReady: false, items: [], message: MIGRATION_NOTICE });
    return json({ ok: false, error: 'تعذّر جلب شارات التوثيق.' }, 502);
  }
  const items = await res.json();
  return json({ ok: true, schemaReady: true, items: Array.isArray(items) ? items : [] });
}

export async function handleVerificationSetRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'منح أو تعديل شارات التوثيق متاح للمدير أو المؤسس فقط.' }, 403);
  }

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<{
    targetType?: string;
    targetId?: string;
    badgeType?: string;
    note?: string;
  }>(request);

  const targetType = body?.targetType as BadgeTargetType;
  const targetId = body?.targetId || '';
  const badgeType = body?.badgeType as VerificationBadgeType;

  if (!VALID_BADGE_TARGETS.has(targetType) || !isUuid(targetId) || !VALID_BADGE_TYPES.has(badgeType)) {
    return json({ ok: false, error: 'بيانات الشارة غير صالحة.' }, 400);
  }

  const apiKey = cfg.serviceKey || cfg.anonKey;
  const bearer = cfg.serviceKey ? undefined : auth.session.token;

  // Fetch previous badge for audit trail
  let previousBadge: string | null = null;
  const prevRes = await fetch(
    `${cfg.url}/rest/v1/verification_badges?target_type=eq.${targetType}&target_id=eq.${encodeURIComponent(targetId)}&select=badge_type&limit=1`,
    { headers: restHeaders(apiKey, bearer) }
  );
  if (!prevRes.ok) {
    const txt = await prevRes.text();
    if (isMissingTableError(prevRes.status, txt)) return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
  } else {
    const rows = (await prevRes.json()) as Array<{ badge_type: string }>;
    previousBadge = rows?.[0]?.badge_type || null;
  }

  const upsertRes = await fetch(`${cfg.url}/rest/v1/verification_badges?on_conflict=target_type,target_id`, {
    method: 'POST',
    headers: restHeaders(apiKey, bearer, 'resolution=merge-duplicates,return=representation'),
    body: JSON.stringify({
      target_type: targetType,
      target_id: targetId,
      badge_type: badgeType,
      note: typeof body?.note === 'string' ? body.note.trim().slice(0, 400) : null,
      granted_by: auth.session.userId,
      granted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  });
  if (!upsertRes.ok) {
    return json({ ok: false, error: 'تعذّر تحديث شارة التوثيق.' }, 502);
  }
  const savedRows = (await upsertRes.json()) as unknown[];

  // Audit log (best effort if table exists)
  await fetch(`${cfg.url}/rest/v1/verification_logs`, {
    method: 'POST',
    headers: restHeaders(apiKey, bearer, 'return=minimal'),
    body: JSON.stringify({
      target_type: targetType,
      target_id: targetId,
      previous_badge: previousBadge,
      new_badge: badgeType,
      reason: typeof body?.note === 'string' ? body.note.trim().slice(0, 400) : null,
      actor_id: auth.session.userId,
    }),
  }).catch(() => {});

  return json({ ok: true, item: savedRows?.[0] || null });
}

/* ============================================================================
 * 4. READER CORRECTION SUGGESTIONS
 * ============================================================================ */

export async function handleCorrectionSubmitRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return json({ ok: false, error: 'البيانات المرسلة غير صالحة.' }, 400);

  const targetType = body.target_type as CorrectionTargetType;
  const targetId = typeof body.target_id === 'string' ? body.target_id.trim() : '';
  const fieldName = typeof body.field_name === 'string' ? body.field_name.trim().slice(0, 120) : '';
  const suggestedText = typeof body.suggested_text === 'string' ? body.suggested_text.trim().slice(0, 6000) : '';
  const currentText = typeof body.current_text === 'string' ? body.current_text.trim().slice(0, 6000) : null;
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1500) : null;
  const submitterName = typeof body.submitter_name === 'string' ? body.submitter_name.trim().slice(0, 120) : null;
  const submitterEmail = typeof body.submitter_email === 'string' ? body.submitter_email.trim().slice(0, 180) : null;
  const targetTitle = typeof body.target_title === 'string' ? body.target_title.trim().slice(0, 260) : null;
  const targetSlug = typeof body.target_slug === 'string' ? body.target_slug.trim().slice(0, 260) : null;

  if (!VALID_CORRECTION_TARGETS.has(targetType) || !isUuid(targetId)) {
    return json({ ok: false, error: 'المرجع المراد تصحيحه غير صالح.' }, 400);
  }
  if (!fieldName) return json({ ok: false, error: 'يرجى تحديد الحقل المراد تصحيحه.' }, 400);
  if (suggestedText.length < 2) return json({ ok: false, error: 'يرجى كتابة النص المقترح الصحيح.' }, 400);
  if (submitterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitterEmail)) {
    return json({ ok: false, error: 'البريد الإلكتروني غير صالح.' }, 400);
  }

  const srcUrl = sanitizeOptionalUrl(body.source_url);
  if (!srcUrl.ok) return json({ ok: false, error: srcUrl.error }, 400);

  let submittedBy: string | null = null;
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const userAuth = await verifyAnyUserRequest(request, env);
    if (userAuth.ok) submittedBy = userAuth.userId;
  }

  const payload = {
    target_type: targetType,
    target_id: targetId,
    target_title: targetTitle,
    target_slug: targetSlug,
    field_name: fieldName,
    current_text: currentText,
    suggested_text: suggestedText,
    reason,
    source_url: srcUrl.value,
    submitter_name: submitterName,
    submitter_email: submitterEmail,
    submitted_by: submittedBy,
    status: 'pending',
  };

  const res = await fetch(`${cfg.url}/rest/v1/correction_suggestions`, {
    method: 'POST',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, undefined, 'return=representation'),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
    return json({ ok: false, error: 'تعذّر إرسال اقتراح التصحيح حالياً.' }, 502);
  }
  const rows = (await res.json()) as Array<{ id: string }>;
  const created = rows?.[0] || null;

  // Notify admins inside DB (non-blocking)
  await tryNotifyAdminsInDb(
    env,
    'اقتراح تصحيح جديد من قارئ',
    `الحقل: ${fieldName}${targetTitle ? ` — ${targetTitle}` : ''}`,
    '/admin?tab=corrections'
  );

  // Send to official site email if mail provider key exists on server
  const officialEmail = await readOfficialSiteEmail(env);
  let emailSent = false;
  if (officialEmail && created?.id) {
    const emailBody = [
      `تم استلام اقتراح تصحيح جديد في مجلة المساحة:`,
      `النوع: ${targetType}`,
      `العنوان: ${targetTitle || '-'}`,
      `الحقل: ${fieldName}`,
      `النص الحالي: ${currentText || '-'}`,
      `النص المقترح: ${suggestedText}`,
      `السبب: ${reason || '-'}`,
      `المصدر: ${srcUrl.value || '-'}`,
      `المرسل: ${submitterName || 'زائر'} ${submitterEmail ? `(${submitterEmail})` : ''}`,
      ``,
      `يُراجع الطلب من لوحة التحرير ولا يتم تعديل أي محتوى منشور تلقائياً.`,
    ].join('\n');
    emailSent = await trySendCorrectionEmail(
      env,
      officialEmail,
      `اقتراح تصحيح جديد: ${targetTitle || fieldName}`,
      emailBody
    );
    if (emailSent && cfg.serviceKey) {
      await fetch(`${cfg.url}/rest/v1/correction_suggestions?id=eq.${encodeURIComponent(created.id)}`, {
        method: 'PATCH',
        headers: restHeaders(cfg.serviceKey, undefined, 'return=minimal'),
        body: JSON.stringify({ email_sent: true }),
      }).catch(() => {});
    }
  }

  return json(
    {
      ok: true,
      id: created?.id || null,
      emailSent,
      message: 'تم إرسال اقتراح التصحيح للمراجعة بنجاح. لن يتغير المحتوى المنشور إلا بعد اعتماد هيئة التحرير.',
    },
    201
  );
}

export async function handleCorrectionsListRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: true, schemaReady: false, items: [] });

  const url = new URL(request.url);
  const status = url.searchParams.get('status');
  const params = new URLSearchParams();
  params.set('select', '*');
  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    params.set('status', `eq.${status}`);
  }
  params.set('order', 'created_at.desc');
  params.set('limit', '150');

  const res = await fetch(`${cfg.url}/rest/v1/correction_suggestions?${params.toString()}`, {
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: true, schemaReady: false, items: [], message: MIGRATION_NOTICE });
    return json({ ok: false, error: 'تعذّر جلب طلبات التصحيح.' }, 502);
  }
  const items = await res.json();
  return json({ ok: true, schemaReady: true, items: Array.isArray(items) ? items : [] });
}

function mapCorrectionFieldToColumn(
  targetType: CorrectionTargetType,
  fieldName: string
): { table: string; column: string } | null {
  const f = fieldName.trim();
  if (targetType === 'article' || targetType === 'poem') {
    if (f.includes('عنوان')) return { table: 'articles', column: 'title' };
    if (f.includes('مصادر') || f.includes('مراجع')) return { table: 'articles', column: 'source_name' };
    if (f.includes('نبذة') || f.includes('ملخص')) return { table: 'articles', column: 'excerpt' };
  }
  if (targetType === 'poet') {
    if (f.includes('اسم الشاعر') || f.includes('الاسم')) return { table: 'poets', column: 'full_name' };
    if (f.includes('السيرة')) return { table: 'poets', column: 'biography' };
    if (f.includes('الميلاد') || f.includes('الوفاة')) return { table: 'poets', column: 'life_dates_label' };
  }
  if (targetType === 'figure') {
    if (f.includes('الاسم')) return { table: 'figures', column: 'full_name' };
    if (f.includes('السيرة')) return { table: 'figures', column: 'biography' };
    if (f.includes('الميلاد') || f.includes('الوفاة')) return { table: 'figures', column: 'life_dates_label' };
  }
  if (targetType === 'author') {
    if (f.includes('الاسم')) return { table: 'authors', column: 'display_name' };
    if (f.includes('السيرة') || f.includes('نبذة')) return { table: 'authors', column: 'bio' };
  }
  if (targetType === 'quote') {
    return { table: 'quotes', column: 'body' };
  }
  return null;
}

export async function handleCorrectionReviewRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  if (!isUuid(id)) return json({ ok: false, error: 'معرّف الطلب غير صالح.' }, 400);
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<{
    decision?: 'approved' | 'rejected';
    reviewerNote?: string;
    applyToTarget?: boolean;
  }>(request);

  if (body?.decision !== 'approved' && body?.decision !== 'rejected') {
    return json({ ok: false, error: 'قرار المراجعة غير صالح.' }, 400);
  }

  const apiKey = cfg.serviceKey || cfg.anonKey;
  const bearer = cfg.serviceKey ? undefined : auth.session.token;

  const getRes = await fetch(
    `${cfg.url}/rest/v1/correction_suggestions?id=eq.${encodeURIComponent(id)}&limit=1`,
    { headers: restHeaders(apiKey, bearer) }
  );
  if (!getRes.ok) return json({ ok: false, error: 'تعذّر قراءة الطلب.' }, 502);
  const rows = (await getRes.json()) as Array<Record<string, unknown>>;
  const item = rows?.[0];
  if (!item) return json({ ok: false, error: 'طلب التصحيح غير موجود.' }, 404);

  let applied = false;
  let applyNotice: string | null = null;

  if (body.decision === 'approved' && body.applyToTarget !== false) {
    const mapped = mapCorrectionFieldToColumn(
      item.target_type as CorrectionTargetType,
      String(item.field_name || '')
    );
    if (mapped && isUuid(item.target_id)) {
      const targetPatch = { [mapped.column]: String(item.suggested_text || '') };
      const patchTargetRes = await fetch(
        `${cfg.url}/rest/v1/${mapped.table}?id=eq.${encodeURIComponent(String(item.target_id))}`,
        {
          method: 'PATCH',
          headers: restHeaders(apiKey, bearer, 'return=minimal'),
          body: JSON.stringify(targetPatch),
        }
      );
      if (patchTargetRes.ok) {
        applied = true;
      } else {
        applyNotice = 'تم اعتماد الطلب لكن تعذّر التعديل التلقائي على السجل؛ يمكنك تطبيقه يدوياً من المحرر.';
      }
    } else {
      applyNotice = 'تم اعتماد الطلب. يرجى تطبيق تعديل الأبيات أو الكتل النصية المركّبة من داخل محرر المحتوى.';
    }
  }

  const nowIso = new Date().toISOString();
  const patchRes = await fetch(
    `${cfg.url}/rest/v1/correction_suggestions?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: restHeaders(apiKey, bearer, 'return=representation'),
      body: JSON.stringify({
        status: body.decision,
        reviewed_by: auth.session.userId,
        reviewed_at: nowIso,
        reviewer_note: typeof body.reviewerNote === 'string' ? body.reviewerNote.trim().slice(0, 800) : null,
        applied_at: applied ? nowIso : null,
        updated_at: nowIso,
      }),
    }
  );
  if (!patchRes.ok) return json({ ok: false, error: 'تعذّر حفظ قرار المراجعة.' }, 502);
  const updated = (await patchRes.json()) as unknown[];

  return json({ ok: true, item: updated?.[0] || null, applied, notice: applyNotice });
}

/* ============================================================================
 * 5. CURATED MEDIA POSTS (PHOTOS + VIDEOS, ORDERING & ENTITY LINKING)
 * ============================================================================ */

export async function handleMediaPostsListRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: true, schemaReady: false, items: [] });

  const url = new URL(request.url);
  const includeAll = url.searchParams.get('includeAll') === 'true';
  const articleId = url.searchParams.get('articleId');
  const poetId = url.searchParams.get('poetId');
  const figureId = url.searchParams.get('figureId');
  const authorId = url.searchParams.get('authorId');
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 40)));

  let bearer: string | undefined;
  let apiKey = cfg.serviceKey || cfg.anonKey;
  if (includeAll) {
    const auth = await verifyStaffRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    bearer = cfg.serviceKey ? undefined : auth.session.token;
  }

  const params = new URLSearchParams();
  params.set('select', '*');
  if (!includeAll) params.set('status', 'eq.published');
  if (articleId && isUuid(articleId)) params.set('article_id', `eq.${articleId}`);
  if (poetId && isUuid(poetId)) params.set('poet_id', `eq.${poetId}`);
  if (figureId && isUuid(figureId)) params.set('figure_id', `eq.${figureId}`);
  if (authorId && isUuid(authorId)) params.set('author_id', `eq.${authorId}`);
  params.set('order', 'display_order.asc,published_at.desc');
  params.set('limit', String(limit));

  const res = await fetch(`${cfg.url}/rest/v1/media_posts?${params.toString()}`, {
    headers: restHeaders(apiKey, bearer),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: true, schemaReady: false, items: [], message: MIGRATION_NOTICE });
    return json({ ok: false, error: 'تعذّر جلب منشورات الوسائط.' }, 502);
  }
  const items = await res.json();
  return json({ ok: true, schemaReady: true, items: Array.isArray(items) ? items : [] });
}

export async function handleMediaPostCreateRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return json({ ok: false, error: 'البيانات المرسلة غير صالحة.' }, 400);

  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 220) : '';
  if (!title) return json({ ok: false, error: 'عنوان المنشور مطلوب.' }, 400);

  const mediaUrlCheck = sanitizeOptionalUrl(body.media_url);
  if (!mediaUrlCheck.ok || !mediaUrlCheck.value) {
    return json({ ok: false, error: mediaUrlCheck.error || 'رابط الصورة أو الفيديو مطلوب.' }, 400);
  }
  const thumbCheck = sanitizeOptionalUrl(body.thumbnail_url);
  if (!thumbCheck.ok) return json({ ok: false, error: thumbCheck.error }, 400);

  const VALID_MEDIA_TYPES = new Set(['image', 'video', 'audio', 'document']);
  const mediaType =
    typeof body.media_type === 'string' && VALID_MEDIA_TYPES.has(body.media_type)
      ? body.media_type
      : 'image';

  const basePayload: Record<string, unknown> = {
    title,
    caption: typeof body.caption === 'string' ? body.caption.trim().slice(0, 1200) : null,
    media_type: mediaType,
    media_url: mediaUrlCheck.value,
    thumbnail_url: thumbCheck.value,
    alt_text: typeof body.alt_text === 'string' ? body.alt_text.trim().slice(0, 300) : null,
    source_credit: typeof body.source_credit === 'string' ? body.source_credit.trim().slice(0, 260) : null,
    display_order: Number.isFinite(Number(body.display_order)) ? Math.floor(Number(body.display_order)) : 0,
    article_id: isUuid(body.article_id) ? body.article_id : null,
    poet_id: isUuid(body.poet_id) ? body.poet_id : null,
    figure_id: isUuid(body.figure_id) ? body.figure_id : null,
    author_id: isUuid(body.author_id) ? body.author_id : null,
    status: typeof body.status === 'string' && ['draft', 'published', 'archived'].includes(body.status) ? body.status : 'published',
    is_featured: Boolean(body.is_featured),
    created_by: auth.session.userId,
    published_at: new Date().toISOString(),
  };

  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    media_subtype: typeof body.media_subtype === 'string' ? body.media_subtype.trim().slice(0, 80) || null : null,
    creator_credit: typeof body.creator_credit === 'string' ? body.creator_credit.trim().slice(0, 220) || null : null,
    media_date: typeof body.media_date === 'string' ? body.media_date.trim().slice(0, 80) || null : null,
  };

  let res = await fetch(`${cfg.url}/rest/v1/media_posts`, {
    method: 'POST',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token, 'return=representation'),
    body: JSON.stringify(extendedPayload),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (isMissingTableError(res.status, txt)) return json({ ok: false, schemaReady: false, error: MIGRATION_NOTICE }, 503);
    // Graceful retry with base schema if migration 022 columns aren't applied yet
    if (txt.includes('media_subtype') || txt.includes('creator_credit') || txt.includes('media_date')) {
      res = await fetch(`${cfg.url}/rest/v1/media_posts`, {
        method: 'POST',
        headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token, 'return=representation'),
        body: JSON.stringify(basePayload),
      });
      if (!res.ok) return json({ ok: false, error: 'تعذّر حفظ منشور الوسائط. تأكد من تطبيق التحديث (022) لدعم الصوت والوثائق.' }, 502);
    } else {
      return json({ ok: false, error: 'تعذّر حفظ منشور الوسائط.' }, 502);
    }
  }
  const rows = (await res.json()) as unknown[];
  return json({ ok: true, item: rows?.[0] || null }, 201);
}

export async function handleMediaPostUpdateRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  if (!isUuid(id)) return json({ ok: false, error: 'معرّف المنشور غير صالح.' }, 400);
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return json({ ok: false, error: 'البيانات المرسلة غير صالحة.' }, 400);

  const VALID_MEDIA_TYPES = new Set(['image', 'video', 'audio', 'document']);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 220);
  if ('caption' in body) patch.caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 1200) : null;
  if (typeof body.media_type === 'string' && VALID_MEDIA_TYPES.has(body.media_type)) patch.media_type = body.media_type;
  if ('media_url' in body) {
    const check = sanitizeOptionalUrl(body.media_url);
    if (!check.ok || !check.value) return json({ ok: false, error: check.error || 'رابط الوسائط غير صالح.' }, 400);
    patch.media_url = check.value;
  }
  if ('thumbnail_url' in body) {
    const check = sanitizeOptionalUrl(body.thumbnail_url);
    if (!check.ok) return json({ ok: false, error: check.error }, 400);
    patch.thumbnail_url = check.value;
  }
  if ('alt_text' in body) patch.alt_text = typeof body.alt_text === 'string' ? body.alt_text.trim().slice(0, 300) : null;
  if ('source_credit' in body) patch.source_credit = typeof body.source_credit === 'string' ? body.source_credit.trim().slice(0, 260) : null;
  if ('media_subtype' in body) patch.media_subtype = typeof body.media_subtype === 'string' ? body.media_subtype.trim().slice(0, 80) || null : null;
  if ('creator_credit' in body) patch.creator_credit = typeof body.creator_credit === 'string' ? body.creator_credit.trim().slice(0, 220) || null : null;
  if ('media_date' in body) patch.media_date = typeof body.media_date === 'string' ? body.media_date.trim().slice(0, 80) || null : null;
  if (Number.isFinite(Number(body.display_order))) patch.display_order = Math.floor(Number(body.display_order));
  if ('article_id' in body) patch.article_id = isUuid(body.article_id) ? body.article_id : null;
  if ('poet_id' in body) patch.poet_id = isUuid(body.poet_id) ? body.poet_id : null;
  if ('figure_id' in body) patch.figure_id = isUuid(body.figure_id) ? body.figure_id : null;
  if ('author_id' in body) patch.author_id = isUuid(body.author_id) ? body.author_id : null;
  if (typeof body.is_featured === 'boolean') patch.is_featured = body.is_featured;
  if (typeof body.status === 'string' && ['draft', 'published', 'archived'].includes(body.status)) {
    patch.status = body.status;
  }

  let res = await fetch(`${cfg.url}/rest/v1/media_posts?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token, 'return=representation'),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const txt = await res.text();
    if (txt.includes('media_subtype') || txt.includes('creator_credit') || txt.includes('media_date')) {
      const { media_subtype: _a, creator_credit: _b, media_date: _c, ...fallbackPatch } = patch;
      res = await fetch(`${cfg.url}/rest/v1/media_posts?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token, 'return=representation'),
        body: JSON.stringify(fallbackPatch),
      });
      if (!res.ok) return json({ ok: false, error: 'تعذّر تحديث منشور الوسائط.' }, 502);
    } else {
      return json({ ok: false, error: 'تعذّر تحديث منشور الوسائط.' }, 502);
    }
  }
  const rows = (await res.json()) as unknown[];
  return json({ ok: true, item: rows?.[0] || null });
}

export async function handleMediaPostDeleteRequest(
  request: Request,
  env: AiRuntimeEnv,
  id: string
): Promise<Response> {
  if (!isUuid(id)) return json({ ok: false, error: 'معرّف المنشور غير صالح.' }, 400);
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!isAdminRole(auth.session.role)) {
    return json({ ok: false, error: 'حذف منشورات الوسائط متاح للمدير أو المؤسس فقط.' }, 403);
  }
  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const res = await fetch(`${cfg.url}/rest/v1/media_posts?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: restHeaders(cfg.serviceKey || cfg.anonKey, cfg.serviceKey ? undefined : auth.session.token),
  });
  if (!res.ok) return json({ ok: false, error: 'تعذّر حذف المنشور.' }, 502);
  return json({ ok: true });
}

export async function handleMediaPostsReorderRequest(request: Request, env: AiRuntimeEnv): Promise<Response> {
  const auth = await verifyStaffRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const cfg = getSupabaseConfig(env);
  if (!cfg) return json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة.' }, 503);

  const body = await readJson<{ orderedIds?: string[] }>(request);
  const ids = Array.isArray(body?.orderedIds) ? body!.orderedIds.filter(isUuid) : [];
  if (ids.length === 0) return json({ ok: false, error: 'قائمة الترتيب فارغة.' }, 400);

  const apiKey = cfg.serviceKey || cfg.anonKey;
  const bearer = cfg.serviceKey ? undefined : auth.session.token;

  for (let i = 0; i < ids.length; i += 1) {
    await fetch(`${cfg.url}/rest/v1/media_posts?id=eq.${encodeURIComponent(ids[i])}`, {
      method: 'PATCH',
      headers: restHeaders(apiKey, bearer, 'return=minimal'),
      body: JSON.stringify({ display_order: i, updated_at: new Date().toISOString() }),
    });
  }

  return json({ ok: true, count: ids.length });
}
