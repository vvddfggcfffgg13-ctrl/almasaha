-- ============================================================================
-- 010_submission_emails_and_role_protection.sql
-- مجلة المساحة | ALMASAHA
--
-- 1. جدول سجل المراسلات البريدية التلقائية لطلبات الانضمام (public.submission_email_logs)
-- 2. إعداد قابل للضبط لسلوك البريد عند أرشفة الطلب (public.site_settings, key = 'email')
-- 3. حماية إضافية على مستوى قاعدة البيانات لدور المؤسس (founder) ومنع إزالته أو نقله
--    عبر الواجهة العادية، ودالة RPC آمنة لتغيير الأدوار (set_user_role_safe).
--
-- مبادئ السلامة:
-- - إضافة فقط (Additive) وقابلة لإعادة التنفيذ (Idempotent).
-- - لا تُعدّل الهجرات 001 إلى 009، ولا تحذف أو تعيد تسمية أي جدول أو عمود أو بيانات.
-- - لا تُضعف سياسات RLS الحالية.
-- - تبقى الأدوار الخمسة كما هي: founder, editor_in_chief, editor, contributor, reader.
-- - لا تُخزّن أي مفاتيح API أو أسرار بريد داخل قاعدة البيانات.
-- ============================================================================

-- 1) جدول سجل مراسلات طلبات الانضمام
create table if not exists public.submission_email_logs (
  id                  uuid primary key default gen_random_uuid(),
  submission_id       uuid not null references public.submissions(id) on delete cascade,
  recipient_email     text not null,
  event_type          text not null check (event_type in ('under_review', 'needs_info', 'approved', 'rejected', 'archived')),
  previous_status     text,
  new_status          text not null check (new_status in ('under_review', 'needs_info', 'approved', 'rejected', 'archived')),
  subject             text not null,
  provider            text not null default 'resend',
  provider_message_id text,
  status              text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  error_message       text,
  editor_note         text,
  attempt_count       integer not null default 0 check (attempt_count >= 0),
  triggered_by        uuid references public.profiles(id) on delete set null,
  sent_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- منع تكرار البريد لنفس الطلب ونفس الحالة الجديدة
  constraint submission_email_logs_unique_event unique (submission_id, new_status)
);

-- فهارس للأداء عند عرض حالة البريد لكل طلب وسجل المراسلات
create index if not exists idx_submission_email_logs_sub_created
  on public.submission_email_logs (submission_id, created_at desc);

create index if not exists idx_submission_email_logs_status_created
  on public.submission_email_logs (status, created_at desc);

-- تحديث updated_at تلقائياً عند وجود دالة public.handle_updated_at من الهجرة 002
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'handle_updated_at'
  ) then
    drop trigger if exists trg_submission_email_logs_updated_at on public.submission_email_logs;
    create trigger trg_submission_email_logs_updated_at
      before update on public.submission_email_logs
      for each row execute function public.handle_updated_at();
  end if;
end $$;

-- 2) تفعيل RLS وصلاحيات صارمة على submission_email_logs
alter table public.submission_email_logs enable row level security;

-- القراءة للمؤسس ورئيس التحرير فقط (service_role تتجاوز RLS تلقائياً في Edge Function)
drop policy if exists "Admins read submission email logs" on public.submission_email_logs;
create policy "Admins read submission email logs"
  on public.submission_email_logs
  for select
  using (public.is_admin());

-- لا تُمنح صلاحية INSERT / UPDATE / DELETE للمستخدمين أو الزوار من الواجهة الأمامية
-- حتى لا يمكن تزوير حالة البريد (sent/failed)؛ الكتابة تتم حصرياً عبر Edge Function بمفتاح service_role
revoke all on public.submission_email_logs from public, anon;
revoke insert, update, delete on public.submission_email_logs from authenticated;
grant select on public.submission_email_logs to authenticated;

-- 3) إعداد افتراضي قابل للضبط: عدم إرسال بريد تلقائي عند الأرشفة إلا عند تفعيله صراحةً
-- ملاحظة: يحتوي هذا المفتاح على قيمة منطقية فقط (دون أي مفاتيح API أو بيانات خاصة)
insert into public.site_settings (key, value)
values ('email', '{"send_email_on_archive": false}'::jsonb)
on conflict (key) do nothing;

-- 4) حماية إضافية لدور المؤسس (founder) على مستوى قاعدة البيانات
create or replace function public.protect_founder_role_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_founders_count integer := 0;
begin
  -- السماح بالتدخل الإداري المباشر من SQL Editor / service_role فقط خارج سياق jwt المتصفح
  if v_jwt_role not in ('anon', 'authenticated') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' and old.role = 'founder' then
    raise exception 'لا يمكن حذف دور المؤسس عبر هذه الواجهة. تتطلب إزالة التأسيس إجراءً مستقلاً ومصرّحاً به.';
  end if;

  if tg_op = 'UPDATE' then
    if old.role = 'founder' and new.role <> 'founder' then
      select count(*) into v_founders_count
      from public.user_roles
      where role = 'founder';

      if v_founders_count <= 1 then
        raise exception 'لا يمكن إزالة دور المؤسس الوحيد في النظام.';
      end if;
      raise exception 'لا يمكن تغيير دور المؤسس أو نقل ملكية التأسيس من هذه الشاشة.';
    end if;

    if old.role <> 'founder' and new.role = 'founder' then
      raise exception 'لا يمكن منح دور المؤسس من هذه الشاشة. يتطلب ذلك إجراءً مستقلاً ومصرّحاً به.';
    end if;
  end if;

  if tg_op = 'INSERT' and new.role = 'founder' then
    -- يبقى bootstrap_first_founder (منفذ عبر security definer خارج jwt العادي/أو عند عدم وجود مؤسس)
    if exists (select 1 from public.user_roles where role = 'founder') then
      raise exception 'لا يمكن منح دور المؤسس من هذه الشاشة. يتطلب ذلك إجراءً مستقلاً ومصرّحاً به.';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.protect_founder_role_integrity() from public, anon, authenticated;

drop trigger if exists trg_protect_founder_role on public.user_roles;
create trigger trg_protect_founder_role
  before insert or update or delete on public.user_roles
  for each row execute function public.protect_founder_role_integrity();

-- 5) دالة RPC آمنة ومستقلة لتغيير دور مستخدم (للمؤسس فقط — لا تمسّ submissions ولا ترسل بريد انضمام)
create or replace function public.set_user_role_safe(
  target_user_id uuid,
  new_role public.app_role
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_old_role public.app_role;
begin
  if v_actor_id is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if not public.is_founder(v_actor_id) then
    raise exception 'تغيير أدوار المستخدمين يقتصر على حساب المؤسس فقط.';
  end if;

  if target_user_id is null then
    raise exception 'معرّف المستخدم غير صالح.';
  end if;

  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'لم يُعثر على حساب المستخدم المطلوب.';
  end if;

  if target_user_id = v_actor_id then
    raise exception 'لا يمكنك تغيير دور حسابك الشخصي من هذه الشاشة.';
  end if;

  select ur.role into v_old_role
  from public.user_roles ur
  where ur.user_id = target_user_id;

  if v_old_role = 'founder' then
    raise exception 'لا يمكن إزالة دور المؤسس أو تغييره من هذه الشاشة.';
  end if;

  if new_role = 'founder' then
    raise exception 'لا يمكن منح دور المؤسس أو نقل ملكية التأسيس من هذه الشاشة.';
  end if;

  insert into public.user_roles (user_id, role, assigned_by)
  values (target_user_id, new_role, v_actor_id)
  on conflict (user_id) do update
    set role = excluded.role,
        assigned_by = excluded.assigned_by,
        updated_at = now();

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    v_actor_id,
    'update_user_role',
    'user_roles',
    target_user_id::text,
    jsonb_build_object(
      'from_role', coalesce(v_old_role::text, 'reader'),
      'to_role', new_role::text
    )
  );

  return jsonb_build_object(
    'ok', true,
    'user_id', target_user_id,
    'from_role', coalesce(v_old_role::text, 'reader'),
    'to_role', new_role::text
  );
end;
$$;

revoke all on function public.set_user_role_safe(uuid, public.app_role) from public, anon;
grant execute on function public.set_user_role_safe(uuid, public.app_role) to authenticated;

-- تحديث ذاكرة المخطط في PostgREST
notify pgrst, 'reload schema';

-- ============================================================================
-- استعلامات تحقق اختيارية (للتشغيل اليدوي بعد التنفيذ):
-- 1) select table_name from information_schema.tables where table_schema='public' and table_name='submission_email_logs';
-- 2) select key, value from public.site_settings where key='email';
-- 3) select tgname from pg_trigger where tgrelid='public.user_roles'::regclass and tgname='trg_protect_founder_role';
-- ============================================================================
