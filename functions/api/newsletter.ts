interface Env {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
}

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

  if (typeof payload.website_hp === 'string' && payload.website_hp.trim().length > 0) {
    return json({ ok: true, status: 'accepted' }, 200);
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' }, 400);
  }

  // Use neutral RPC to prevent email enumeration
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/subscribe_newsletter_safe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
    },
    body: JSON.stringify({ target_email: email }),
  });

  if (!res.ok) {
    // Fallback to direct insert if migration 007 RPC is not yet applied
    await fetch(`${supabaseUrl}/rest/v1/newsletter_subscribers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ email, status: 'active' }),
    });
  }

  // Always return neutral confirmation so attackers cannot probe existing subscribers
  return json({ ok: true, status: 'accepted' }, 200);
}
