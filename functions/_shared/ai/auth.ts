import type { AiRuntimeEnv } from './types.ts';

export interface VerifiedFounderSession {
  userId: string;
  email: string;
  role: 'founder';
  /** Server-only verified JWT for RLS-scoped Supabase vault/settings calls. Never expose or log. */
  token: string;
}

export interface AuthCheckResult {
  ok: true;
  session: VerifiedFounderSession;
}

export interface AuthCheckFailure {
  ok: false;
  status: number;
  error: string;
}

export async function verifyFounderRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<AuthCheckResult | AuthCheckFailure> {
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !anonKey) {
    return {
      ok: false,
      status: 503,
      error: 'إعدادات قاعدة البيانات والمصادقة (Supabase) غير متوفرة على الخادم.',
    };
  }

  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'يتطلب هذا الإجراء تسجيل الدخول بحساب المؤسس الأعلى.',
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length < 20) {
    return {
      ok: false,
      status: 401,
      error: 'رمز الجلسة غير صالح.',
    };
  }

  // 1. Verify JWT with Supabase Auth (with explicit timeout so UI never hangs)
  let userRes: Response;
  const userCtrl = new AbortController();
  const userTimer = setTimeout(() => userCtrl.abort(), 10_000);
  try {
    userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: userCtrl.signal,
    });
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      error: isTimeout
        ? 'انتهت مهلة الاتصال بخادم المصادقة (Supabase) للتحقق من الجلسة.'
        : 'تعذّر الاتصال بخادم المصادقة للتحقق من الجلسة.',
    };
  } finally {
    clearTimeout(userTimer);
  }

  if (!userRes.ok) {
    return {
      ok: false,
      status: 401,
      error: 'انتهت صلاحية الجلسة أو أنها غير صالحة. يرجى تسجيل الدخول مجدداً.',
    };
  }

  const authUser = (await userRes.json()) as { id?: string; email?: string };
  if (!authUser?.id) {
    return {
      ok: false,
      status: 401,
      error: 'تعذّر التحقق من هوية الحساب.',
    };
  }

  // 2. Verify exact role strictly from public.user_roles using the caller's JWT (RLS enforced)
  let roleRes: Response;
  const roleCtrl = new AbortController();
  const roleTimer = setTimeout(() => roleCtrl.abort(), 10_000);
  try {
    roleRes = await fetch(
      `${supabaseUrl}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(
        authUser.id
      )}&select=role&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: roleCtrl.signal,
      }
    );
  } catch (err) {
    const isTimeout = (err as { name?: string })?.name === 'AbortError';
    return {
      ok: false,
      status: 503,
      error: isTimeout
        ? 'انتهت مهلة التحقق من صلاحيات الحساب من قاعدة البيانات.'
        : 'تعذّر التحقق من صلاحيات الحساب من قاعدة البيانات.',
    };
  } finally {
    clearTimeout(roleTimer);
  }

  if (!roleRes.ok) {
    return {
      ok: false,
      status: 403,
      error: 'تعذّر قراءة دور المستخدم للتحقق من صلاحية المؤسس الأعلى.',
    };
  }

  const rows = (await roleRes.json()) as Array<{ role?: string }>;
  const resolvedRole = Array.isArray(rows) ? rows[0]?.role : undefined;

  if (resolvedRole !== 'founder') {
    return {
      ok: false,
      status: 403,
      error: 'هذه الأداة مخصصة حصراً لحساب المؤسس الأعلى فقط.',
    };
  }

  return {
    ok: true,
    session: {
      userId: authUser.id,
      email: authUser.email ?? '',
      role: 'founder',
      token,
    },
  };
}

export interface VerifiedStaffSession {
  userId: string;
  email: string;
  role: 'founder' | 'admin' | 'editor_in_chief' | 'editor';
  token: string;
}

const ALLOWED_STAFF_ROLES = new Set(['founder', 'admin', 'editor_in_chief', 'editor']);

export async function verifyStaffRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<{ ok: true; session: VerifiedStaffSession } | AuthCheckFailure> {
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !anonKey) {
    return {
      ok: false,
      status: 503,
      error: 'إعدادات قاعدة البيانات والمصادقة (Supabase) غير متوفرة على الخادم.',
    };
  }

  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'يتطلب هذا الإجراء تسجيل الدخول بحساب من طاقم التحرير.',
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length < 20) {
    return { ok: false, status: 401, error: 'رمز الجلسة غير صالح.' };
  }

  let userRes: Response;
  try {
    userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    });
  } catch {
    return { ok: false, status: 503, error: 'تعذّر الاتصال بخادم المصادقة.' };
  }
  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'انتهت صلاحية الجلسة أو أنها غير صالحة.' };
  }
  const authUser = (await userRes.json()) as { id?: string; email?: string };
  if (!authUser?.id) return { ok: false, status: 401, error: 'تعذّر التحقق من هوية الحساب.' };

  let roleRes: Response;
  try {
    roleRes = await fetch(
      `${supabaseUrl}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(authUser.id)}&select=role`,
      {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      }
    );
  } catch {
    return { ok: false, status: 503, error: 'تعذّر التحقق من صلاحيات الحساب.' };
  }
  if (!roleRes.ok) {
    return { ok: false, status: 403, error: 'تعذّر قراءة دور المستخدم.' };
  }

  const rows = (await roleRes.json()) as Array<{ role?: string }>;
  const matched = Array.isArray(rows)
    ? rows.map((r) => String(r.role || '')).find((r) => ALLOWED_STAFF_ROLES.has(r))
    : undefined;

  if (!matched) {
    return {
      ok: false,
      status: 403,
      error: 'هذا الإجراء مخصص لطاقم التحرير والإدارة فقط.',
    };
  }

  return {
    ok: true,
    session: {
      userId: authUser.id,
      email: authUser.email ?? '',
      role: matched as VerifiedStaffSession['role'],
      token,
    },
  };
}
