-- ============================================================================
-- 009_new_submission_admin_notifications.sql
-- مجلة المساحة | ALMASAHA
--
-- إشعارات الإدارة (المؤسس / رئيس التحرير) عند وصول طلب انضمام جديد.
--
-- مبادئ السلامة:
-- 1. إضافة آمنة وقابلة لإعادة التنفيذ (Idempotent) دون تعديل أو حذف أي جدول أو عمود أو بيانات.
-- 2. لا تُعدّل الهجرات 001 إلى 008، ولا تُضعف سياسات RLS.
-- 3. تستخدم جدول public.notifications الموجود فعلياً ونوع 'editorial_notice' المسموح به في قيد CHECK.
-- 4. تمنع تكرار الإشعار لنفس الطلب ولنفس المدير عبر التحقق من link_url.
-- 5. تحترم خصوصية المتقدم: لا تضع البريد الإلكتروني أو الهاتف أو النبذة أو العينات داخل نص الإشعار.
-- 6. تعمل بأمان بعد تطبيق 007 و 008 (وتستخدم to_jsonb(new) لقراءة application_type بأمان).
-- ============================================================================

create or replace function public.notify_admins_on_new_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app_type    text;
  v_track_label text;
  v_name        text;
  v_specialty   text;
  v_title       text;
  v_body        text;
  v_link        text;
begin
  -- قراءة آمنة لحقل application_type حتى لو طُبّقت الهجرة قبل 007
  v_app_type := lower(coalesce(nullif(btrim(to_jsonb(new) ->> 'application_type'), ''), 'writer'));

  v_track_label := case v_app_type
    when 'writer'    then 'كاتب'
    when 'editor'    then 'محرر'
    when 'volunteer' then 'متطوع'
    else 'مشارك'
  end;

  -- خصوصية المتقدم: عرض الاسم المختصر والتخصص فقط دون أي بيانات تواصل أو نصوص طويلة
  v_name      := left(coalesce(nullif(btrim(new.full_name), ''), 'متقدم'), 80);
  v_specialty := left(coalesce(nullif(btrim(new.specialty), ''), ''), 80);

  v_title := format('طلب انضمام جديد (%s)', v_track_label);
  v_body  := case
    when v_specialty <> '' then format('وصل طلب جديد من «%s» في مجال: %s.', v_name, v_specialty)
    else format('وصل طلب جديد من «%s».', v_name)
  end;

  -- رابط مباشر يفتح تبويب طلبات الانضمام ويُحدد الطلب نفسه في لوحة الإدارة
  v_link := '/admin?tab=submissions&submission=' || new.id::text;

  -- إشعار المؤسس ورئيس التحرير فقط، مع منع التكرار لنفس الطلب
  insert into public.notifications (user_id, type, title, body, link_url)
  select distinct
    ur.user_id,
    'editorial_notice',
    v_title,
    v_body,
    v_link
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.role in ('founder', 'editor_in_chief')
    and not exists (
      select 1
      from public.notifications n
      where n.user_id = ur.user_id
        and n.link_url = v_link
    );

  return new;
end;
$$;

-- منع استدعاء دالة المشغّل مباشرة عبر RPC من المستخدمين أو الزوار
revoke all on function public.notify_admins_on_new_submission() from public, anon, authenticated;

-- ربط المشغّل بجدول public.submissions عند الإدراج فقط
do $$
begin
  if to_regclass('public.submissions') is not null then
    drop trigger if exists trg_notify_new_submission on public.submissions;
    create trigger trg_notify_new_submission
      after insert on public.submissions
      for each row
      execute function public.notify_admins_on_new_submission();
  end if;
end $$;

-- تحديث ذاكرة المخطط في PostgREST
notify pgrst, 'reload schema';

-- ============================================================================
-- استعلامات تحقق اختيارية (للتشغيل اليدوي في Supabase SQL Editor بعد التنفيذ):
--
-- 1) التأكد من وجود المشغّل:
--    select tgname, tgenabled from pg_trigger
--    where tgrelid = 'public.submissions'::regclass and tgname = 'trg_notify_new_submission';
--
-- 2) التأكد من وجود مستلمين بدور founder أو editor_in_chief:
--    select user_id, role from public.user_roles where role in ('founder', 'editor_in_chief');
--
-- 3) فحص آخر الإشعارات الناتجة عن طلبات الانضمام (دون كشف بيانات تواصل):
--    select user_id, type, title, body, link_url, is_read, created_at
--    from public.notifications
--    where link_url like '/admin?tab=submissions&submission=%'
--    order by created_at desc
--    limit 10;
-- ============================================================================
