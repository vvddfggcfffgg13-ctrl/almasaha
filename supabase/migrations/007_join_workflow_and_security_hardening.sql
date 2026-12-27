-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 007: تطوير نظام الانضمام والعمل التطوعي + الإصلاحات الأمنية الثمانية
-- طبيعة الملف: تراكمية وغير مدمرة بالكامل (لا تحذف أو تغيّر أي جدول أو بيانات قائمة)
-- تحذير: راجع هذا الملف جيداً قبل تنفيذه يدوياً على Supabase الحية.
-- ============================================================================

-- ============================================================================
-- القسم (أ): تطوير جدول submissions ليدعم مسارات (كاتب / محرر / متطوع)
-- ملاحظة: نعيد استخدام الجدول الحالي public.submissions دون إنشاء جدول مكرر.
-- ============================================================================

-- 1) توسيع نوع submission_status بقيم جديدة بشكل آمن وتراكمي
alter type public.submission_status add value if not exists 'needs_info';
alter type public.submission_status add value if not exists 'archived';

-- 2) إضافة أعمدة اختيارية/بقيم افتراضية آمنة لا تؤثر على الطلبات القديمة
alter table public.submissions
  add column if not exists application_type text not null default 'writer',
  add column if not exists phone text not null default '',
  add column if not exists experience text not null default '',
  add column if not exists skills text not null default '',
  add column if not exists availability text not null default '',
  add column if not exists message_to_editors text not null default '',
  add column if not exists volunteer_ack boolean not null default false,
  add column if not exists publishing_policy_ack boolean not null default false,
  add column if not exists volunteer_role_status text not null default 'none',
  add column if not exists linked_author_id uuid references public.authors(id) on delete set null;

-- جعل الحقول الخاصة بالكاتب قابلة لأن تكون فارغة لنماذج المحرر/المتطوع
alter table public.submissions
  alter column bio set default '',
  alter column writing_samples set default '';

-- قيود تحقق آمنة (NOT VALID لتجنّب فشل الهجرة مع أي بيانات قديمة موجودة مسبقاً)
do $$ begin
  alter table public.submissions
    add constraint chk_submissions_app_type
    check (application_type in ('writer', 'editor', 'volunteer')) not valid;
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.submissions
    add constraint chk_submissions_vol_status
    check (volunteer_role_status in ('none', 'active', 'inactive')) not valid;
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.submissions
    add constraint chk_submissions_lengths
    check (
      char_length(full_name) between 2 and 120
      and char_length(email) <= 254
      and char_length(phone) <= 40
      and char_length(specialty) <= 160
      and char_length(bio) <= 4000
      and char_length(experience) <= 4000
      and char_length(skills) <= 3000
      and char_length(availability) <= 200
      and char_length(writing_samples) <= 12000
      and char_length(portfolio_links) <= 2000
      and char_length(message_to_editors) <= 4000
    ) not valid;
exception when duplicate_object then null; end $$;

create index if not exists idx_submissions_type_status_created
  on public.submissions (application_type, status, created_at desc);

create index if not exists idx_submissions_email_lower
  on public.submissions (lower(email));

-- ============================================================================
-- القسم (ب): الإصلاح الأمني #7 — تشديد دوال فحص الصلاحيات SECURITY DEFINER
-- تبقى التوقيعات متطابقة تماماً حتى لا تتعطل أي سياسة RLS قائمة،
-- مع منع الزوار والمستخدمين العاديين من استعلام أدوار/حالة مستخدمين آخرين.
-- ============================================================================

create or replace function public.has_role(target_user uuid, allowed_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when target_user is null then false
      when auth.uid() is not null
        and target_user is distinct from auth.uid()
        and current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated')
        and not exists (
          select 1 from public.user_roles ur_admin
          where ur_admin.user_id = auth.uid()
            and ur_admin.role in ('founder', 'editor_in_chief')
        ) then false
      when auth.uid() is null
        and current_setting('request.jwt.claim.role', true) = 'anon' then false
      else exists (
        select 1
        from public.user_roles ur
        where ur.user_id = target_user
          and ur.role = any(allowed_roles)
      )
    end;
$$;

create or replace function public.is_founder(target_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(target_user, array['founder']::public.app_role[]);
$$;

create or replace function public.is_admin(target_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(target_user, array['founder', 'editor_in_chief']::public.app_role[]);
$$;

create or replace function public.is_staff(target_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(target_user, array['founder', 'editor_in_chief', 'editor']::public.app_role[]);
$$;

create or replace function public.is_user_active(target_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when target_user is null then false
      when target_user is distinct from auth.uid()
        and current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated')
        and not exists (
          select 1 from public.user_roles ur_admin
          where ur_admin.user_id = auth.uid()
            and ur_admin.role in ('founder', 'editor_in_chief')
        ) then false
      else exists (
        select 1 from public.profiles p
        where p.id = target_user
          and p.is_banned = false
          and p.is_restricted = false
      )
    end;
$$;

-- ============================================================================
-- القسم (ج): الإصلاح الأمني #1 — حماية حقول profiles الإدارية والتقييد/الحظر
-- ============================================================================

drop policy if exists "Users can update own profile fields" on public.profiles;
create policy "Users can update own profile fields"
  on public.profiles for update
  using (auth.uid() = id and is_banned = false)
  with check (auth.uid() = id and is_banned = false);

create or replace function public.protect_profile_moderation_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- السماح للإدارة (founder / editor_in_chief) أو المهام الداخلية الموثوقة
  if current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated')
     and not public.is_admin() then
    if new.id is distinct from old.id then
      raise exception 'لا يمكن تغيير معرّف الحساب.';
    end if;
    if new.is_restricted is distinct from old.is_restricted then
      raise exception 'لا يملك المستخدم صلاحية تعديل حالة التقييد.';
    end if;
    if new.is_banned is distinct from old.is_banned then
      raise exception 'لا يملك المستخدم صلاحية تعديل حالة الحظر.';
    end if;
    if new.created_at is distinct from old.created_at then
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_moderation on public.profiles;
create trigger trg_protect_profile_moderation
  before update on public.profiles
  for each row execute function public.protect_profile_moderation_fields();

-- ============================================================================
-- القسم (د): الإصلاح الأمني #2 — حماية أعمدة authors الحساسة
-- يُسمح للكاتب المرتبط بتعديل نبذته وروابطه الشخصية فقط.
-- ============================================================================

create or replace function public.protect_author_editorial_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated')
     and not public.is_admin() then
    if new.is_editorial_board is distinct from old.is_editorial_board then
      raise exception 'لا تملك صلاحية تعديل عضوية هيئة التحرير.';
    end if;
    if new.is_featured is distinct from old.is_featured then
      raise exception 'لا تملك صلاحية تعديل حالة تمييز الكاتب.';
    end if;
    if new.is_poet is distinct from old.is_poet then
      raise exception 'لا تملك صلاحية تعديل تصنيف الشاعر.';
    end if;
    if new.title is distinct from old.title then
      raise exception 'لا تملك صلاحية تعديل الصفة التحريرية للكاتب.';
    end if;
    if new.display_name is distinct from old.display_name then
      raise exception 'تعديل الاسم الظاهر للكاتب يتم عبر الإدارة فقط.';
    end if;
    if new.slug is distinct from old.slug then
      raise exception 'تعديل المعرّف (slug) يتم عبر الإدارة فقط.';
    end if;
    if new.user_id is distinct from old.user_id then
      raise exception 'تعديل ربط الحساب يتم عبر الإدارة فقط.';
    end if;
    -- حماية ترتيب هيئة التحرير داخل social_links
    if (coalesce(new.social_links, '{}'::jsonb) -> 'editorial_order')
       is distinct from (coalesce(old.social_links, '{}'::jsonb) -> 'editorial_order') then
      raise exception 'لا تملك صلاحية تعديل ترتيب هيئة التحرير.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_author_editorial_fields on public.authors;
create trigger trg_protect_author_editorial_fields
  before update on public.authors
  for each row execute function public.protect_author_editorial_fields();

-- ============================================================================
-- القسم (هـ): الإصلاح الأمني #3 — حماية الحقول الإشرافية في comments
-- يُسمح لصاحب التعليق بتعديل نص تعليقه (body) فقط.
-- ============================================================================

create or replace function public.protect_comment_moderation_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated')
     and not public.is_staff() then
    if new.is_pinned is distinct from old.is_pinned then
      raise exception 'لا تملك صلاحية تثبيت التعليقات أو إلغاء تثبيتها.';
    end if;
    if new.is_hidden is distinct from old.is_hidden then
      raise exception 'لا تملك صلاحية إخفاء التعليقات أو إظهارها.';
    end if;
    if new.article_id is distinct from old.article_id then
      raise exception 'لا يمكن نقل التعليق إلى مقال آخر.';
    end if;
    if new.parent_id is distinct from old.parent_id then
      raise exception 'لا يمكن تعديل تسلسل الرد على التعليق.';
    end if;
    if new.user_id is distinct from old.user_id then
      raise exception 'لا يمكن تغيير صاحب التعليق.';
    end if;
    if new.body is distinct from old.body then
      new.is_edited := true;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_comment_moderation on public.comments;
create trigger trg_protect_comment_moderation
  before update on public.comments
  for each row execute function public.protect_comment_moderation_fields();

-- ============================================================================
-- القسم (و): الإصلاح الأمني #4 — حماية حقول articles الحساسة للمساهمين والمحررين
-- ============================================================================

create or replace function public.protect_article_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_client boolean := current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated');
  internal_view_bump boolean := current_setting('app.internal_view_bump', true) = 'on';
  allowed_author_match boolean;
begin
  -- السماح بتحديث عدّاد المشاهدات حصراً عبر دالة record_article_view
  if internal_view_bump then
    return new;
  end if;

  if not is_client then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- منع تمرير views_count مصطنع عند الإنشاء لأي دور عميل
    new.views_count := 0;

    if not public.is_staff() then
      -- كاتب مساهم: فرض المسودة/المراجعة وحماية جميع الحقول الإدارية
      if new.status not in ('draft', 'in_review') then
        raise exception 'لا يملك الكاتب المساهم صلاحية النشر أو الأرشفة المباشرة.';
      end if;
      new.is_featured := false;
      new.is_editors_pick := false;
      new.is_visible := false;
      new.published_at := null;
      new.scheduled_at := null;
      new.created_by := auth.uid();

      -- منع انتحال مؤلف آخر: إما null أو ملف الكاتب المرتبط بحسابه
      if new.author_id is not null then
        select exists (
          select 1 from public.authors a
          where a.id = new.author_id and a.user_id = auth.uid()
        ) into allowed_author_match;
        if not allowed_author_match then
          raise exception 'لا يمكنك نسبة المادة إلى كاتب غير مرتبط بحسابك.';
        end if;
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    -- منع تعديل views_count مباشرة من العميل حتى للمحررين والكتّاب
    if new.views_count is distinct from old.views_count and not public.is_founder() then
      new.views_count := old.views_count;
    end if;

    if not public.is_staff() then
      -- كاتب مساهم: يُسمح بتعديل محتوى مسوداته فقط دون الحقول الإدارية
      if new.status not in ('draft', 'in_review') then
        raise exception 'لا يملك الكاتب المساهم صلاحية نشر أو أرشفة المقال.';
      end if;
      if new.is_featured is distinct from old.is_featured then
        raise exception 'لا تملك صلاحية تعديل حالة تمييز المقال.';
      end if;
      if new.is_editors_pick is distinct from old.is_editors_pick then
        raise exception 'لا تملك صلاحية تعديل مختارات التحرير.';
      end if;
      if new.is_visible is distinct from old.is_visible then
        raise exception 'لا تملك صلاحية تعديل حالة ظهور المقال.';
      end if;
      if new.published_at is distinct from old.published_at then
        raise exception 'لا تملك صلاحية تعديل تاريخ النشر.';
      end if;
      if new.scheduled_at is distinct from old.scheduled_at then
        raise exception 'لا تملك صلاحية تعديل جدولة النشر.';
      end if;
      if new.created_by is distinct from old.created_by then
        raise exception 'لا يمكن تغيير منشئ المقال.';
      end if;
      if new.author_id is distinct from old.author_id then
        if new.author_id is not null then
          select exists (
            select 1 from public.authors a
            where a.id = new.author_id and a.user_id = auth.uid()
          ) into allowed_author_match;
          if not allowed_author_match then
            raise exception 'لا يمكنك نسبة المادة إلى كاتب غير مرتبط بحسابك.';
          end if;
        end if;
      end if;
    elsif not public.is_admin() then
      -- دور editor: منع الأرشفة المباشرة أو التلاعب بسجل archived
      if old.status = 'archived' or new.status = 'archived' then
        raise exception 'أرشفة المقالات أو تعديل المؤرشف يقتصر على رئيس التحرير أو المؤسس.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_article_sensitive_fields on public.articles;
create trigger trg_protect_article_sensitive_fields
  before insert or update on public.articles
  for each row execute function public.protect_article_sensitive_fields();

-- تحديث سياسة UPDATE لـ articles لمنع editor من وضع status='archived'
drop policy if exists "Staff update articles or contributors update own drafts" on public.articles;
create policy "Staff update articles or contributors update own drafts"
  on public.articles for update
  using (
    public.is_admin()
    or (public.has_role(auth.uid(), array['editor']::public.app_role[]) and status <> 'archived')
    or (created_by = auth.uid() and status in ('draft', 'in_review'))
  )
  with check (
    public.is_admin()
    or (public.has_role(auth.uid(), array['editor']::public.app_role[]) and status <> 'archived')
    or (created_by = auth.uid() and status in ('draft', 'in_review'))
  );

-- ============================================================================
-- القسم (ز): الإصلاح الأمني #5 — حجب المقالات المجدولة مستقبلاً على مستوى قاعدة البيانات
-- ============================================================================

drop policy if exists "Public can read published visible articles" on public.articles;
create policy "Public can read published visible articles"
  on public.articles for select
  using (
    (
      status = 'published'
      and is_visible = true
      and (scheduled_at is null or scheduled_at <= now())
    )
    or (auth.uid() is not null and (public.is_staff() or created_by = auth.uid()))
  );

drop policy if exists "Read blocks of accessible articles" on public.article_blocks;
create policy "Read blocks of accessible articles"
  on public.article_blocks for select
  using (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (
          (
            a.status = 'published'
            and a.is_visible = true
            and (a.scheduled_at is null or a.scheduled_at <= now())
          )
          or (auth.uid() is not null and (public.is_staff() or a.created_by = auth.uid()))
        )
    )
  );

drop policy if exists "Read visible comments on published articles" on public.comments;
create policy "Read visible comments on published articles"
  on public.comments for select
  using (
    (
      is_hidden = false
      and exists (
        select 1 from public.articles a
        where a.id = article_id
          and a.status = 'published'
          and a.is_visible = true
          and (a.scheduled_at is null or a.scheduled_at <= now())
      )
    )
    or (auth.uid() is not null and (public.is_staff() or user_id = auth.uid()))
  );

-- ============================================================================
-- القسم (ح): الإصلاح الأمني #6 — حماية article_views وعدّاد المشاهدات
-- يحافظ على جميع أعداد المشاهدات الحالية ولا يصفّرها.
-- ============================================================================

drop policy if exists "Insert via RPC allowed" on public.article_views;
-- عدم وجود سياسة INSERT يعني رفض الإدراج المباشر عبر PostgREST للجميع،
-- ويبقى التسجيل حصراً عبر دالة record_article_view (SECURITY DEFINER).
revoke insert, update, delete on public.article_views from anon, authenticated;

create or replace function public.record_article_view(target_article_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_uid uuid := auth.uid();
  recent_dup boolean := false;
  anon_burst integer := 0;
begin
  if target_article_id is null then
    return;
  end if;

  -- التأكد من كون المقال منشوراً ومسموحاً بعرضه (بما يشمل شرط الجدولة الزمنية)
  if not exists (
    select 1 from public.articles
    where id = target_article_id
      and status = 'published'
      and is_visible = true
      and (scheduled_at is null or scheduled_at <= now())
  ) then
    return;
  end if;

  if current_uid is not null then
    -- منع تكرار احتساب مشاهدة نفس العضو خلال ساعة واحدة لنفس المقال
    select exists (
      select 1 from public.article_views
      where article_id = target_article_id
        and viewer_id = current_uid
        and viewed_at > now() - interval '1 hour'
    ) into recent_dup;
    if recent_dup then
      return;
    end if;
  else
    -- حد أمان خفيف ضد إغراق المشاهدات المجهولة على المقال نفسه (20 خلال 10 ثوانٍ)
    select count(*) into anon_burst
    from public.article_views
    where article_id = target_article_id
      and viewer_id is null
      and viewed_at > now() - interval '10 seconds';
    if anon_burst >= 20 then
      return;
    end if;
  end if;

  insert into public.article_views (article_id, viewer_id)
  values (target_article_id, current_uid);

  perform set_config('app.internal_view_bump', 'on', true);
  update public.articles
  set views_count = views_count + 1
  where id = target_article_id;
end;
$$;

-- ============================================================================
-- القسم (ط): الإصلاح الأمني #8 — مكافحة الإغراق وحماية الخصوصية
-- في submissions و newsletter_subscribers
-- ============================================================================

drop policy if exists "Anyone can submit writer application" on public.submissions;
create policy "Anyone can submit writer application"
  on public.submissions for insert
  with check (
    status = 'pending'
    and volunteer_ack = true
    and volunteer_role_status = 'none'
    and linked_author_id is null
    and internal_note = ''
    and reviewed_by is null
    and reviewed_at is null
    and (applicant_user_id is null or applicant_user_id = auth.uid())
  );

create or replace function public.enforce_submission_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_same_email integer;
  recent_same_user integer;
begin
  -- تنظيف المدخلات
  new.full_name := trim(new.full_name);
  new.email := lower(trim(new.email));
  new.phone := trim(coalesce(new.phone, ''));
  new.specialty := trim(coalesce(new.specialty, ''));
  new.bio := trim(coalesce(new.bio, ''));
  new.experience := trim(coalesce(new.experience, ''));
  new.skills := trim(coalesce(new.skills, ''));
  new.availability := trim(coalesce(new.availability, ''));
  new.writing_samples := trim(coalesce(new.writing_samples, ''));
  new.portfolio_links := trim(coalesce(new.portfolio_links, ''));
  new.message_to_editors := trim(coalesce(new.message_to_editors, ''));

  if new.volunteer_ack is distinct from true then
    raise exception 'يجب الإقرار بطبيعة المشاركة التطوعية قبل إرسال الطلب.';
  end if;

  -- فرض عدم تعديل الحقول الإدارية عند الإدراج العام
  if current_setting('request.jwt.claim.role', true) in ('anon', 'authenticated')
     and not public.is_admin() then
    new.status := 'pending';
    new.internal_note := '';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.volunteer_role_status := 'none';
    new.linked_author_id := null;
  end if;

  -- منع الإغراق: حد أقصى طلب واحد بنفس البريد خلال 10 دقائق
  select count(*) into recent_same_email
  from public.submissions
  where lower(email) = new.email
    and created_at > now() - interval '10 minutes';
  if recent_same_email > 0 then
    raise exception 'تم استلام طلب مرتبط بهذا البريد مؤخراً. يرجى الانتظار قبل إعادة الإرسال.';
  end if;

  -- حد أقصى 3 طلبات خلال 24 ساعة لنفس الحساب المسجل
  if new.applicant_user_id is not null then
    select count(*) into recent_same_user
    from public.submissions
    where applicant_user_id = new.applicant_user_id
      and created_at > now() - interval '24 hours';
    if recent_same_user >= 3 then
      raise exception 'تجاوزت الحد المسموح للطلبات اليومية. يرجى المحاولة غداً.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_submission_guard on public.submissions;
create trigger trg_submission_guard
  before insert on public.submissions
  for each row execute function public.enforce_submission_guard();

-- تدقيق تلقائي لتغييرات حالة طلبات الانضمام في audit_logs (بدون كشف ملاحظات داخلية)
create or replace function public.audit_submission_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from new.status
     or old.volunteer_role_status is distinct from new.volunteer_role_status
     or old.linked_author_id is distinct from new.linked_author_id then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (
      auth.uid(),
      'submission_status_changed',
      'submissions',
      new.id::text,
      jsonb_build_object(
        'application_type', new.application_type,
        'from_status', old.status,
        'to_status', new.status,
        'volunteer_role_status', new.volunteer_role_status
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_audit_submission_change on public.submissions;
create trigger trg_audit_submission_change
  after update on public.submissions
  for each row execute function public.audit_submission_status_change();

-- حماية النشرة البريدية: إدراج محايد يمنع كشف هل البريد مشترك مسبقاً (No Email Enumeration)
create or replace function public.subscribe_newsletter_safe(target_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned text := lower(trim(coalesce(target_email, '')));
begin
  if char_length(cleaned) > 254 or cleaned !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'يرجى إدخال بريد إلكتروني صحيح.';
  end if;

  insert into public.newsletter_subscribers (email, status)
  values (cleaned, 'active')
  on conflict (email) do nothing;

  -- إرجاع نفس النتيجة المحايدة سواء كان البريد جديداً أو مشتركاً مسبقاً
  return 'accepted';
end;
$$;

-- ============================================================================
-- القسم (ي): دوال إدارية آمنة لربط الطلبات المقبولة بحسابات المستخدمين
-- جميعها محصورة بصلاحية public.is_admin() ولا تمنح editor تلقائياً إطلاقاً.
-- ============================================================================

-- 1) البحث الآمن عن حساب موجود بالبريد للمسؤول فقط (لا يُعرض للعامة)
create or replace function public.lookup_profile_by_email(target_email text)
returns table (
  user_id uuid,
  full_name text,
  current_role public.app_role
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  cleaned text := lower(trim(coalesce(target_email, '')));
begin
  if not public.is_admin() then
    raise exception 'هذا الإجراء مخصص لإدارة المجلة فقط.';
  end if;
  if cleaned = '' then
    return;
  end if;

  return query
  select
    u.id as user_id,
    coalesce(p.full_name, '') as full_name,
    coalesce(ur.role, 'reader'::public.app_role) as current_role
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.user_roles ur on ur.user_id = u.id
  where lower(u.email) = cleaned
  limit 1;
end;
$$;

-- 2) ربط طلب كاتب مقبول بحسابه، ومنح دور contributor فقط عند وجود حساب،
--    وإنشاء ملف كاتب غير مكرر عند الحاجة (دون نشر أي مقالات تلقائياً).
create or replace function public.grant_writer_from_submission(
  target_submission_id uuid,
  create_author_profile boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  sub_row public.submissions%rowtype;
  matched_uid uuid;
  existing_role public.app_role;
  existing_author_id uuid;
  new_slug text;
  role_granted boolean := false;
  author_created boolean := false;
begin
  if not public.is_admin() then
    raise exception 'هذا الإجراء مخصص للمؤسس أو رئيس التحرير فقط.';
  end if;

  select * into sub_row
  from public.submissions
  where id = target_submission_id;

  if not found then
    raise exception 'لم يُعثر على الطلب المحدد.';
  end if;
  if sub_row.application_type <> 'writer' then
    raise exception 'هذه الدالة مخصصة لطلبات الكتّاب فقط. صلاحية المحرر تُمنح بقرار مستقل من المؤسس.';
  end if;
  if sub_row.status <> 'approved' then
    raise exception 'يجب قبول الطلب أولاً قبل ربط الحساب ومنح دور كاتب مساهم.';
  end if;

  -- البحث عن الحساب عبر applicant_user_id أو البريد الإلكتروني
  matched_uid := sub_row.applicant_user_id;
  if matched_uid is null then
    select u.id into matched_uid
    from auth.users u
    where lower(u.email) = lower(sub_row.email)
    limit 1;
  end if;

  if matched_uid is null then
    return jsonb_build_object(
      'account_found', false,
      'role_granted', false,
      'author_created', false,
      'message', 'لا يوجد حساب مسجّل بهذا البريد بعد. اطلب من المتقدم إنشاء حساب أولاً دون كلمة مرور افتراضية.'
    );
  end if;

  -- ربط الطلب بالحساب
  update public.submissions
  set applicant_user_id = matched_uid
  where id = sub_row.id and applicant_user_id is distinct from matched_uid;

  -- ترقية الدور إلى contributor فقط إذا كان reader (لا تُمسّ أدوار founder / editor_in_chief / editor)
  select ur.role into existing_role
  from public.user_roles ur
  where ur.user_id = matched_uid;

  if existing_role is null or existing_role = 'reader' then
    insert into public.user_roles (user_id, role, assigned_by)
    values (matched_uid, 'contributor', auth.uid())
    on conflict (user_id) do update
      set role = 'contributor', assigned_by = auth.uid(), updated_at = now()
      where public.user_roles.role = 'reader';
    role_granted := true;
  end if;

  -- إنشاء ملف كاتب مرتبط بالحساب دون تكرار
  if create_author_profile then
    select a.id into existing_author_id
    from public.authors a
    where a.user_id = matched_uid
    limit 1;

    if existing_author_id is null then
      new_slug := 'writer-' || substr(replace(matched_uid::text, '-', ''), 1, 10);
      if exists (select 1 from public.authors where slug = new_slug) then
        new_slug := new_slug || '-' || substr(md5(random()::text), 1, 4);
      end if;

      insert into public.authors (
        user_id, slug, display_name, title, bio, is_poet, is_editorial_board, is_featured
      ) values (
        matched_uid,
        new_slug,
        sub_row.full_name,
        coalesce(nullif(sub_row.specialty, ''), 'كاتب مساهم'),
        left(coalesce(sub_row.bio, ''), 1500),
        (sub_row.specialty ilike '%شعر%'),
        false,
        false
      )
      returning id into existing_author_id;
      author_created := true;
    end if;

    update public.submissions
    set linked_author_id = existing_author_id
    where id = sub_row.id;
  end if;

  -- إشعار داخلي آمن لصاحب الحساب (دون أي ملاحظات داخلية لهيئة التحرير)
  insert into public.notifications (user_id, type, title, body, link_url)
  values (
    matched_uid,
    'editorial_notice',
    'تم تفعيل مساهمتك ككاتب في المساحة',
    'تم قبول طلب انضمامك وتفعيل صلاحية الكاتب المساهم لحسابك. يمكنك الآن إعداد مسوداتك وإرسالها للمراجعة التحريرية.',
    '/admin'
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    'grant_writer_from_submission',
    'submissions',
    sub_row.id::text,
    jsonb_build_object(
      'user_id', matched_uid,
      'role_granted', role_granted,
      'author_id', existing_author_id,
      'author_created', author_created
    )
  );

  return jsonb_build_object(
    'account_found', true,
    'user_id', matched_uid,
    'role_granted', role_granted,
    'author_id', existing_author_id,
    'author_created', author_created
  );
end;
$$;

-- تحديث ذاكرة المخطط في PostgREST فوراً
notify pgrst, 'reload schema';
