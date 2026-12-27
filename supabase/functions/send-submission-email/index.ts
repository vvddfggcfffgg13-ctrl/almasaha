// Supabase Edge Function: send-submission-email
// مجلة المساحة | ALMASAHA
//
// ترسل رسائل البريد الإلكتروني التلقائية لطلبات الانضمام من جهة خادمية آمنة عبر Resend.
// - تتحقق من JWT للمستخدم ومن كونه founder أو editor_in_chief.
// - تقرأ بيانات المتقدم من جدول submissions مباشرةً (لا تثق بالبريد المرسل من العميل).
// - تمنع التكرار لكل (submission_id, new_status) ولا تعيد إرسال الرسائل الناجحة.
// - تفصل تماماً بين internal_note السرية ورسالة المتقدم الاختيارية.
// - تقرأ RESEND_API_KEY و SUPABASE_SERVICE_ROLE_KEY من Deno.env فقط.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { buildSubmissionEmail, type EmailSubmissionStatus } from './templates.ts';

const ALLOWED_STATUSES: readonly EmailSubmissionStatus[] = [
  'under_review',
  'needs_info',
  'approved',
  'rejected',
  'archived',
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function resolveCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const isAllowed =
    configured.includes(origin) ||
    origin === 'https://almasaha.pages.dev' ||
    /^https:\/\/[a-z0-9-]+\.almasaha\.pages\.dev$/i.test(origin) ||
    origin === 'http://localhost:3000' ||
    origin === 'http://localhost:5173';

  return {
    ...(isAllowed && origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function normalizeStatus(raw: unknown): EmailSubmissionStatus | null {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'in_review') return 'under_review';
  return (ALLOWED_STATUSES as readonly string[]).includes(val)
    ? (val as EmailSubmissionStatus)
    : null;
}

function sanitizeProviderError(raw: unknown): string {
  const msg = String(raw ?? '').trim();
  if (!msg) return 'تعذّر إرسال البريد عبر مزود الخدمة.';
  return msg.replace(/re_[a-zA-Z0-9_]+/g, '[redacted]').slice(0, 300);
}

Deno.serve(async (req: Request) => {
  const corsHeaders = resolveCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'الطريقة غير مسموح بها.' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const resendApiKey = (Deno.env.get('RESEND_API_KEY') ?? '').trim();
  const emailFrom =
    (Deno.env.get('EMAIL_FROM') ?? '').trim() ||
    'مجلة المساحة | ALMASAHA <onboarding@resend.dev>';
  const emailReplyTo = (Deno.env.get('EMAIL_REPLY_TO') ?? '').trim() || 'fdm42143@gmail.com';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { ok: false, error: 'إعدادات خادم Supabase غير مكتملة داخل الدالة.' },
      500,
      corsHeaders
    );
  }

  // 1) التحقق من هوية المرسِل عبر JWT
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return jsonResponse({ ok: false, error: 'يجب تسجيل الدخول لتنفيذ هذا الإجراء.' }, 401, corsHeaders);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return jsonResponse({ ok: false, error: 'جلسة المستخدم غير صالحة أو منتهية.' }, 401, corsHeaders);
  }

  const actorId = userData.user.id;

  // 2) التحقق من أن المستخدم يملك صلاحية founder أو editor_in_chief
  const { data: roleRow, error: roleErr } = await supabaseAdmin
    .from('user_roles')
    .select('role')
    .eq('user_id', actorId)
    .maybeSingle();

  if (roleErr || !roleRow || !['founder', 'editor_in_chief'].includes(String(roleRow.role))) {
    return jsonResponse(
      { ok: false, error: 'إرسال مراسلات طلبات الانضمام يقتصر على المؤسس أو رئيس التحرير.' },
      403,
      corsHeaders
    );
  }

  // 3) قراءة والتحقق من المدخلات
  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'صيغة الطلب غير صالحة.' }, 400, corsHeaders);
  }

  const submissionId = String(payload.submissionId ?? '').trim();
  const newStatus = normalizeStatus(payload.newStatus);
  const previousStatus = payload.previousStatus ? String(payload.previousStatus).trim() : null;
  const isRetry = Boolean(payload.isRetry);
  const rawMessage = typeof payload.applicantMessage === 'string' ? payload.applicantMessage.trim() : '';
  const applicantMessage = rawMessage.slice(0, 2000);

  if (!UUID_REGEX.test(submissionId)) {
    return jsonResponse({ ok: false, error: 'معرّف الطلب غير صالح.' }, 400, corsHeaders);
  }
  if (!newStatus) {
    return jsonResponse(
      { ok: false, skipped: true, reason: 'unsupported_status', error: 'الحالة لا تستدعي إرسال بريد.' },
      200,
      corsHeaders
    );
  }

  // عدم الإرسال عند عدم تغيّر الحالة (إلا في إعادة المحاولة الصريحة لرسالة فاشلة)
  if (!isRetry && previousStatus && previousStatus === newStatus) {
    return jsonResponse(
      { ok: true, skipped: true, reason: 'status_unchanged' },
      200,
      corsHeaders
    );
  }

  // 4) قراءة الطلب الفعلي من قاعدة البيانات (مصدر موثوق وحيد للبريد والاسم والمسار)
  const { data: sub, error: subErr } = await supabaseAdmin
    .from('submissions')
    .select('id, full_name, email, specialty, application_type, status')
    .eq('id', submissionId)
    .maybeSingle();

  if (subErr || !sub) {
    return jsonResponse({ ok: false, error: 'لم يُعثر على طلب الانضمام.' }, 404, corsHeaders);
  }

  const recipientEmail = String(sub.email ?? '').trim().toLowerCase();
  if (!recipientEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipientEmail)) {
    return jsonResponse({ ok: false, error: 'البريد الإلكتروني للمتقدم غير صالح.' }, 400, corsHeaders);
  }

  // 5) احترام إعداد البريد عند الأرشفة
  if (newStatus === 'archived' && !isRetry) {
    const { data: emailSetting } = await supabaseAdmin
      .from('site_settings')
      .select('value')
      .eq('key', 'email')
      .maybeSingle();
    const enabled = Boolean(
      (emailSetting?.value as Record<string, unknown> | null)?.send_email_on_archive
    );
    if (!enabled) {
      return jsonResponse(
        { ok: true, skipped: true, reason: 'archive_email_disabled' },
        200,
        corsHeaders
      );
    }
  }

  // 6) فحص التكرار قبل إنشاء سجل الإرسال
  const { data: existingLog, error: existingErr } = await supabaseAdmin
    .from('submission_email_logs')
    .select('*')
    .eq('submission_id', submissionId)
    .eq('new_status', newStatus)
    .maybeSingle();

  if (existingErr) {
    return jsonResponse(
      { ok: false, error: 'تعذّر قراءة سجل المراسلات. تأكد من تطبيق الهجرة 010.' },
      500,
      corsHeaders
    );
  }

  if (existingLog && existingLog.status === 'sent') {
    return jsonResponse(
      { ok: true, skipped: true, reason: 'already_sent', status: 'sent', log: existingLog },
      200,
      corsHeaders
    );
  }

  // استخدام الملاحظة المحفوظة عند إعادة المحاولة إذا لم يُرسل نص جديد
  const effectiveMessage =
    applicantMessage ||
    (isRetry && typeof existingLog?.editor_note === 'string' ? existingLog.editor_note : '');

  const template = buildSubmissionEmail({
    status: newStatus,
    applicationType: String(sub.application_type ?? 'writer'),
    fullName: String(sub.full_name ?? ''),
    specialty: String(sub.specialty ?? ''),
    applicantMessage: effectiveMessage,
  });

  // 7) تسجيل/تحديث المحاولة بحالة pending
  let logRow: Record<string, unknown>;
  if (existingLog) {
    const { data: updated, error: updErr } = await supabaseAdmin
      .from('submission_email_logs')
      .update({
        status: 'pending',
        subject: template.subject,
        editor_note: effectiveMessage || null,
        attempt_count: Number(existingLog.attempt_count ?? 0) + 1,
        error_message: null,
        triggered_by: actorId,
      })
      .eq('id', existingLog.id)
      .select('*')
      .single();
    if (updErr || !updated) {
      return jsonResponse({ ok: false, error: 'تعذّر تحديث سجل المراسلات.' }, 500, corsHeaders);
    }
    logRow = updated;
  } else {
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from('submission_email_logs')
      .insert({
        submission_id: submissionId,
        recipient_email: recipientEmail,
        event_type: newStatus,
        previous_status: previousStatus,
        new_status: newStatus,
        subject: template.subject,
        provider: 'resend',
        status: 'pending',
        editor_note: effectiveMessage || null,
        attempt_count: 1,
        triggered_by: actorId,
      })
      .select('*')
      .single();
    if (insErr || !inserted) {
      // حماية من سباق الطلبات المزدوجة
      if (insErr?.code === '23505') {
        const { data: dup } = await supabaseAdmin
          .from('submission_email_logs')
          .select('*')
          .eq('submission_id', submissionId)
          .eq('new_status', newStatus)
          .maybeSingle();
        return jsonResponse(
          { ok: true, skipped: true, reason: 'duplicate_prevented', status: dup?.status, log: dup },
          200,
          corsHeaders
        );
      }
      return jsonResponse({ ok: false, error: 'تعذّر إنشاء سجل المراسلات.' }, 500, corsHeaders);
    }
    logRow = inserted;
  }

  // 8) التحقق من توفر مفتاح مزود البريد (Resend)
  if (!resendApiKey) {
    const errorMsg =
      'لم يتم ضبط مفتاح خدمة البريد (RESEND_API_KEY) ضمن أسرار Supabase Edge Functions بعد.';
    const { data: failedRow } = await supabaseAdmin
      .from('submission_email_logs')
      .update({ status: 'failed', error_message: errorMsg })
      .eq('id', logRow.id)
      .select('*')
      .single();

    return jsonResponse(
      { ok: false, status: 'failed', error: errorMsg, log: failedRow ?? logRow },
      503,
      corsHeaders
    );
  }

  // 9) الإرسال الفعلي عبر Resend REST API
  try {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [recipientEmail],
        reply_to: emailReplyTo,
        subject: template.subject,
        html: template.html,
        text: template.text,
      }),
    });

    const resendData = (await resendRes.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!resendRes.ok || !resendData.id) {
      const errorMsg = sanitizeProviderError(
        resendData.message || resendData.name || `HTTP ${resendRes.status}`
      );
      const { data: failedRow } = await supabaseAdmin
        .from('submission_email_logs')
        .update({ status: 'failed', error_message: errorMsg })
        .eq('id', logRow.id)
        .select('*')
        .single();

      return jsonResponse(
        { ok: false, status: 'failed', error: errorMsg, log: failedRow ?? logRow },
        502,
        corsHeaders
      );
    }

    const { data: sentRow } = await supabaseAdmin
      .from('submission_email_logs')
      .update({
        status: 'sent',
        provider_message_id: resendData.id,
        sent_at: new Date().toISOString(),
        error_message: null,
      })
      .eq('id', logRow.id)
      .select('*')
      .single();

    return jsonResponse(
      { ok: true, status: 'sent', log: sentRow ?? logRow },
      200,
      corsHeaders
    );
  } catch (err) {
    const errorMsg = sanitizeProviderError(
      err instanceof Error ? err.message : 'تعذّر الاتصال بمزود البريد الإلكتروني.'
    );
    const { data: failedRow } = await supabaseAdmin
      .from('submission_email_logs')
      .update({ status: 'failed', error_message: errorMsg })
      .eq('id', logRow.id)
      .select('*')
      .single();

    return jsonResponse(
      { ok: false, status: 'failed', error: errorMsg, log: failedRow ?? logRow },
      502,
      corsHeaders
    );
  }
});
