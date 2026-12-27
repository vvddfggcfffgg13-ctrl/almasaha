interface Env {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

const VALID_TYPES = new Set(['writer', 'editor', 'volunteer']);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

async function verifyTurnstile(secret: string, token: string, ip: string | null): Promise<boolean> {
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set('remoteip', ip);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return Boolean(data.success);
}

export async function onRequestPost(context: { request: Request; env: Env }) {
  const { request, env } = context;

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '';
  if (!supabaseUrl || !anonKey) {
    return json({ error: 'إعدادات قاعدة البيانات غير متوفرة على الخادم.' }, 503);
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'صيغة الطلب غير صالحة.' }, 400);
  }

  // Honeypot field for simple automated bots
  if (clean(payload.website_hp, 200).length > 0) {
    return json({ ok: true }, 200);
  }

  if (env.TURNSTILE_SECRET_KEY) {
    const token = clean(payload.turnstileToken, 4096);
    const ip = request.headers.get('CF-Connecting-IP');
    const valid = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, token, ip);
    if (!valid) {
      return json({ error: 'تعذّر التحقق الأمني (CAPTCHA). أعد المحاولة.' }, 400);
    }
  }

  const application_type = clean(payload.applicationType, 20);
  const full_name = clean(payload.fullName, 120);
  const email = clean(payload.email, 254).toLowerCase();
  const phone = clean(payload.phone, 40);
  const specialty = clean(payload.specialty, 160);
  const bio = clean(payload.bio, 4000);
  const experience = clean(payload.experience, 4000);
  const skills = clean(payload.skills, 3000);
  const availability = clean(payload.availability, 200);
  const writing_samples = clean(payload.writingSamples, 12000);
  const portfolio_links = clean(payload.portfolioLinks, 2000);
  const message_to_editors = clean(payload.messageToEditors, 4000);
  const volunteer_ack = payload.volunteerAck === true;
  const publishing_policy_ack = payload.publishingPolicyAck === true;

  if (!VALID_TYPES.has(application_type)) {
    return json({ error: 'مسار الانضمام غير صالح.' }, 400);
  }
  if (full_name.length < 2) {
    return json({ error: 'يرجى إدخال الاسم الكامل.' }, 400);
  }
  if (!EMAIL_RE.test(email)) {
    return json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' }, 400);
  }
  if (!specialty) {
    return json({ error: 'يرجى اختيار التخصص أو المجال.' }, 400);
  }
  if (!volunteer_ack) {
    return json({ error: 'يجب الإقرار بطبيعة المشاركة التطوعية قبل الإرسال.' }, 400);
  }
  if (application_type === 'writer' && !publishing_policy_ack) {
    return json({ error: 'يجب الموافقة على سياسة النشر قبل إرسال طلب الكاتب.' }, 400);
  }

  const dbPayload = {
    application_type,
    applicant_user_id: null,
    full_name,
    email,
    phone,
    specialty,
    bio,
    experience,
    skills,
    availability,
    writing_samples,
    portfolio_links,
    message_to_editors,
    volunteer_ack: true,
    publishing_policy_ack,
    status: 'pending',
    internal_note: '',
    volunteer_role_status: 'none',
  };

  const authHeader = request.headers.get('Authorization');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: anonKey,
    Authorization: authHeader?.startsWith('Bearer ') ? authHeader : `Bearer ${anonKey}`,
    Prefer: 'return=minimal',
  };

  // Only forward applicant_user_id when request is authenticated with Supabase JWT
  const safeBody =
    authHeader?.startsWith('Bearer ') && typeof payload.applicantUserId === 'string'
      ? { ...dbPayload, applicant_user_id: payload.applicantUserId }
      : dbPayload;

  const res = await fetch(`${supabaseUrl}/rest/v1/submissions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(safeBody),
  });

  if (!res.ok) {
    const errText = await res.text();
    let msg = 'تعذّر حفظ الطلب حالياً. حاول لاحقاً.';
    try {
      const parsed = JSON.parse(errText) as { message?: string };
      if (parsed.message) msg = parsed.message;
    } catch {
      // Keep neutral error message
    }
    return json({ error: msg }, 400);
  }

  return json({ ok: true }, 201);
}
