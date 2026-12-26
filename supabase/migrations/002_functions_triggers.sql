-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 002: الدوال الأمنية، Triggers، التهيئة الآمنة للمؤسس، والإشعارات
-- ============================================================================

-- دالة تحديث updated_at تلقائياً
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- تطبيق trigger updated_at على الجداول القابلة للتعديل
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'user_roles', 'categories', 'authors', 'articles',
    'article_blocks', 'submissions', 'comments', 'comment_reports',
    'article_reactions', 'reading_lists', 'podcast_shows', 'podcast_episodes',
    'saved_episodes', 'videos', 'site_settings'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      tbl, tbl
    );
  end loop;
end $$;

-- دوال فحص الأدوار الأمنية (SECURITY DEFINER لمنع تجاوز RLS أو الحلقات اللانهائية)
create or replace function public.has_role(target_user uuid, allowed_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = target_user
      and ur.role = any(allowed_roles)
  );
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
  select exists (
    select 1 from public.profiles p
    where p.id = target_user and p.is_banned = false and p.is_restricted = false
  );
$$;

-- إنشاء ملف شخصي ودور قارئ وقائمة قراءة افتراضية عند تسجيل أي مستخدم جديد
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_name text;
begin
  base_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'member'), '@', 1)
  );

  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    base_name,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  -- كل مستخدم جديد يبدأ بدور reader فقط (لا صلاحيات إدارية تلقائياً)
  insert into public.user_roles (user_id, role)
  values (new.id, 'reader')
  on conflict (user_id) do nothing;

  insert into public.reading_lists (user_id, name, description)
  values (new.id, 'قائمة القراءة', 'القائمة الافتراضية للمواد المحفوظة للقراءة لاحقاً')
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- آلية التهيئة الآمنة لأول مدير أعلى / مؤسس (تقفل نفسها تلقائياً بعد أول تفعيل)
-- ============================================================================
create or replace function public.bootstrap_first_founder()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_uid uuid := auth.uid();
  founder_exists boolean;
begin
  if current_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً لتفعيل حساب المؤسس.';
  end if;

  -- قفل معاملاتي لمنع سباق الصلاحيات
  perform pg_advisory_xact_lock(984512026);

  select exists (
    select 1 from public.user_roles where role = 'founder'
  ) into founder_exists;

  if founder_exists then
    raise exception 'تم تعيين حساب المؤسس مسبقاً، وهذه الآلية مغلقة لأسباب أمنية.';
  end if;

  insert into public.user_roles (user_id, role, assigned_by)
  values (current_uid, 'founder', current_uid)
  on conflict (user_id) do update
    set role = 'founder', assigned_by = current_uid, updated_at = now();

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    current_uid,
    'bootstrap_first_founder',
    'user_roles',
    current_uid::text,
    jsonb_build_object('note', 'تعيين أول مؤسس ومدير أعلى للمجلة')
  );

  return true;
end;
$$;

-- دالة آمنة لمعرفة ما إذا كان حساب المؤسس قد تم إعداده بعد
create or replace function public.has_founder_account()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where role = 'founder');
$$;

-- حماية من الرسائل المزعجة والتكرار في التعليقات
create or replace function public.enforce_comment_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_count integer;
  dup_count integer;
begin
  if not public.is_user_active(new.user_id) then
    raise exception 'حسابك مقيد حالياً ولا يمكنه إضافة تعليقات.';
  end if;

  select count(*) into recent_count
  from public.comments
  where user_id = new.user_id
    and created_at > now() - interval '10 seconds';

  if recent_count > 0 then
    raise exception 'يرجى الانتظار بضع ثوانٍ قبل إرسال تعليق جديد.';
  end if;

  select count(*) into dup_count
  from public.comments
  where user_id = new.user_id
    and lower(trim(body)) = lower(trim(new.body))
    and created_at > now() - interval '5 minutes';

  if dup_count > 0 then
    raise exception 'تم اكتشاف تعليق مكرر، يرجى كتابة محتوى جديد.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_comment_rate_limit on public.comments;
create trigger trg_comment_rate_limit
  before insert on public.comments
  for each row execute function public.enforce_comment_rate_limit();

-- إشعار عند الرد على تعليق
create or replace function public.notify_on_comment_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_author uuid;
  article_slug text;
  article_title text;
begin
  if new.parent_id is not null then
    select c.user_id into parent_author
    from public.comments c
    where c.id = new.parent_id;

    if parent_author is not null and parent_author <> new.user_id then
      select a.slug, a.title into article_slug, article_title
      from public.articles a
      where a.id = new.article_id;

      insert into public.notifications (user_id, type, title, body, link_url)
      values (
        parent_author,
        'comment_reply',
        'رد جديد على تعليقك',
        format('أُضيف رد جديد على تعليقك في: %s', coalesce(article_title, 'المقال')),
        format('/article/%s#comments', coalesce(article_slug, ''))
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_comment_reply on public.comments;
create trigger trg_notify_comment_reply
  after insert on public.comments
  for each row execute function public.notify_on_comment_reply();

-- إشعار متابعي الكاتب وعنوان صاحب المقال عند النشر
create or replace function public.notify_on_article_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    if new.status = 'published' then
      -- إشعار الكاتب
      if new.created_by is not null then
        insert into public.notifications (user_id, type, title, body, link_url)
        values (
          new.created_by,
          'article_approved',
          'تم نشر مادتك في المساحة',
          format('تمت الموافقة على نشر «%s» وهي متاحة الآن للقراء.', new.title),
          format('/article/%s', new.slug)
        );
      end if;

      -- إشعار متابعي الكاتب
      if new.author_id is not null then
        insert into public.notifications (user_id, type, title, body, link_url)
        select
          af.user_id,
          'followed_author_post',
          'مادة جديدة لكاتب تتابعه',
          format('نشر كاتب تتابعه مادة جديدة بعنوان: «%s»', new.title),
          format('/article/%s', new.slug)
        from public.author_follows af
        where af.author_id = new.author_id
          and af.user_id is distinct from new.created_by;
      end if;
    elsif new.status = 'draft' and old.status = 'in_review' and new.created_by is not null then
      insert into public.notifications (user_id, type, title, body, link_url)
      values (
        new.created_by,
        'article_rejected',
        'تحديث حول مادتك المرسلة',
        format('أُعيدت المادة «%s» إلى المسودات للمراجعة أو التعديل.', new.title),
        '/admin'
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_article_status on public.articles;
create trigger trg_notify_article_status
  after update of status on public.articles
  for each row execute function public.notify_on_article_status_change();

-- تسجيل قراءة مقال بشكل آمن مع زيادة العداد
create or replace function public.record_article_view(target_article_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.articles
    where id = target_article_id and status = 'published' and is_visible = true
  ) then
    insert into public.article_views (article_id, viewer_id)
    values (target_article_id, auth.uid());

    update public.articles
    set views_count = views_count + 1
    where id = target_article_id;
  end if;
end;
$$;

-- دالة إلغاء الاشتراك في النشرة البريدية عبر رمز آمن
create or replace function public.unsubscribe_newsletter(target_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_rows integer;
begin
  update public.newsletter_subscribers
  set status = 'unsubscribed', unsubscribed_at = now()
  where unsubscribe_token = target_token and status = 'active';
  get diagnostics updated_rows = row_count;
  return updated_rows > 0;
end;
$$;
