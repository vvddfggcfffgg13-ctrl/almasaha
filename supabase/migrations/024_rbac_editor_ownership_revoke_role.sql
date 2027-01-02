-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 024:
--   1) تقييد صلاحيات المحررين (editor) والكتّاب (contributor) على منشوراتهم فقط
--      على مستوى قاعدة البيانات (Supabase RLS + Ownership Trigger)
--   2) حصر إدارة المصادر والمراجع ومفاتيح API والتكاملات والشارات وإدارة الأدوار
--      على المسؤول الأعلى (founder) فقط
--   3) إنشاء الدالة الآمنة revoke_user_role_and_verification لسحب الدور والتوثيق
--      وإلغاء الصلاحيات والجلسات فوراً مع تسجيل العملية في سجل الإدارة دون حذف
--      الحساب أو المنشورات
-- ملاحظة: هذا الترحيل غير مدمر ولا يحذف أي بيانات أو جداول أو منشورات.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) حماية ملكية المقالات والقصائد (articles) على مستوى Trigger و RLS
-- ----------------------------------------------------------------------------
create or replace function public.protect_article_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- السماح للاستدعاءات الخادومية الموثوقة فقط (service_role / postgres)
  if current_user in ('postgres', 'supabase_admin') and auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_admin(auth.uid()) then
      if new.created_by is distinct from auth.uid() then
        raise exception 'لا يمكن إنشاء منشور نيابةً عن مستخدم آخر.';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if not public.is_admin(auth.uid()) then
      -- منع تغيير مالك المنشور نهائياً لغير الإدارة العليا
      if new.created_by is distinct from old.created_by then
        raise exception 'لا تملك صلاحية تغيير مالك هذا المنشور.';
      end if;
      -- منع أي محرر أو كاتب من تعديل منشور لا يملكه
      if old.created_by is distinct from auth.uid() then
        raise exception 'لا يمكنك تعديل منشورات المستخدمين الآخرين.';
      end if;
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_article_ownership on public.articles;
create trigger trg_protect_article_ownership
  before insert or update on public.articles
  for each row execute function public.protect_article_ownership();

-- SELECT: المنشور العام المرئي أو من يملكه المستخدم أو الإدارة العليا فقط
drop policy if exists "Public can read published visible articles" on public.articles;
create policy "Public can read published visible articles"
  on public.articles for select
  using (
    (status = 'published' and is_visible = true)
    or (
      auth.uid() is not null
      and (public.is_admin() or created_by = auth.uid())
    )
  );

-- INSERT: يجب أن يكون created_by مطابقاً للمستخدم الحالي (إلا للإدارة العليا)
drop policy if exists "Staff and contributors can create drafts" on public.articles;
create policy "Staff and contributors can create drafts"
  on public.articles for insert
  with check (
    public.is_admin()
    or (
      public.has_role(auth.uid(), array['editor']::public.app_role[])
      and created_by = auth.uid()
    )
    or (
      public.has_role(auth.uid(), array['contributor']::public.app_role[])
      and created_by = auth.uid()
      and status in ('draft', 'in_review')
    )
  );

-- UPDATE: المحرر يعدّل منشوراته فقط (status <> 'archived' أو المسودات/المنشور الخاص به)
--         والكاتب يعدّل مسوداته/قيد المراجعة فقط، ولا يمكن لأي منهما تعديل منشورات غيره
drop policy if exists "Staff update articles or contributors update own drafts" on public.articles;
create policy "Staff update articles or contributors update own drafts"
  on public.articles for update
  using (
    public.is_admin()
    or (
      public.has_role(auth.uid(), array['editor']::public.app_role[])
      and created_by = auth.uid()
    )
    or (
      created_by = auth.uid()
      and status in ('draft', 'in_review')
    )
  )
  with check (
    public.is_admin()
    or (
      public.has_role(auth.uid(), array['editor']::public.app_role[])
      and created_by = auth.uid()
    )
    or (
      created_by = auth.uid()
      and status in ('draft', 'in_review')
    )
  );

-- DELETE: الإدارة العليا أو المحرر لمنشوراته الخاصة فقط (أو صاحب منشور الأعضاء)
drop policy if exists "Only admins can delete articles" on public.articles;
create policy "Admins or owner editors delete articles"
  on public.articles for delete
  using (
    public.is_admin()
    or (
      public.has_role(auth.uid(), array['editor']::public.app_role[])
      and created_by = auth.uid()
    )
    or (
      auth.uid() is not null
      and created_by = auth.uid()
      and coalesce(is_user_submitted, false) = true
    )
  );

-- ----------------------------------------------------------------------------
-- 2) تقييد article_blocks و article_tags لمنع المحرر من تعديل/حذف محتوى غيره
-- ----------------------------------------------------------------------------
drop policy if exists "Read blocks of accessible articles" on public.article_blocks;
create policy "Read blocks of accessible articles"
  on public.article_blocks for select
  using (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (
          (a.status = 'published' and a.is_visible = true)
          or (auth.uid() is not null and (public.is_admin() or a.created_by = auth.uid()))
        )
    )
  );

drop policy if exists "Manage blocks of editable articles" on public.article_blocks;
create policy "Manage blocks of editable articles"
  on public.article_blocks for all
  using (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (
          public.is_admin()
          or (
            public.has_role(auth.uid(), array['editor']::public.app_role[])
            and a.created_by = auth.uid()
          )
          or (
            a.created_by = auth.uid()
            and a.status in ('draft', 'in_review')
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (
          public.is_admin()
          or (
            public.has_role(auth.uid(), array['editor']::public.app_role[])
            and a.created_by = auth.uid()
          )
          or (
            a.created_by = auth.uid()
            and a.status in ('draft', 'in_review')
          )
        )
    )
  );

drop policy if exists "Staff manage article_tags" on public.article_tags;
create policy "Admins or owner editors manage article_tags"
  on public.article_tags for all
  using (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (
          public.is_admin()
          or (
            public.has_role(auth.uid(), array['editor']::public.app_role[])
            and a.created_by = auth.uid()
          )
          or (
            a.created_by = auth.uid()
            and a.status in ('draft', 'in_review')
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (
          public.is_admin()
          or (
            public.has_role(auth.uid(), array['editor']::public.app_role[])
            and a.created_by = auth.uid()
          )
          or (
            a.created_by = auth.uid()
            and a.status in ('draft', 'in_review')
          )
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 3) تشديد قراءة المنشورات الشخصية (member_posts) وروابط الدواوين (diwan_poems)
-- ----------------------------------------------------------------------------
do $$ begin
  if to_regclass('public.member_posts') is not null then
    drop policy if exists "Public or follower read member posts" on public.member_posts;
    create policy "Public or follower read member posts"
      on public.member_posts for select
      using (
        (
          privacy = 'public'
          and exists (
            select 1 from public.profiles p
            where p.id = member_posts.user_id and p.is_banned = false
          )
        )
        or (auth.uid() is not null and auth.uid() = user_id)
        or public.is_admin()
        or (
          privacy = 'followers'
          and auth.uid() is not null
          and exists (
            select 1 from public.profile_follows pf
            where pf.user_id = auth.uid()
              and pf.target_type = 'profile'
              and pf.target_id = member_posts.user_id
          )
        )
      );

    -- تأكيد سياسات التحديث والحذف: صاحب المنشور أو الإدارة العليا فقط
    drop policy if exists "Users update own personal posts" on public.member_posts;
    create policy "Users update own personal posts"
      on public.member_posts for update
      to authenticated
      using (auth.uid() = user_id or public.is_admin())
      with check (auth.uid() = user_id or public.is_admin());

    drop policy if exists "Users delete own personal posts" on public.member_posts;
    create policy "Users delete own personal posts"
      on public.member_posts for delete
      to authenticated
      using (auth.uid() = user_id or public.is_admin());
  end if;
end $$;

do $$ begin
  if to_regclass('public.diwan_poems') is not null then
    drop policy if exists "Public reads poems of published divans" on public.diwan_poems;
    create policy "Public reads poems of published divans"
      on public.diwan_poems for select
      using (
        exists (
          select 1 from public.encyclopedia_works w
          where w.id = diwan_poems.diwan_id
            and (w.status = 'published' or public.is_admin())
        )
        and exists (
          select 1 from public.articles a
          where a.id = diwan_poems.article_id
            and ((a.status = 'published' and a.is_visible = true) or public.is_admin() or a.created_by = auth.uid())
        )
      );

    drop policy if exists "Staff manage diwan poem links" on public.diwan_poems;
    create policy "Admins or owner editors manage diwan poem links"
      on public.diwan_poems for all
      to authenticated
      using (
        public.is_admin()
        or exists (
          select 1 from public.articles a
          where a.id = diwan_poems.article_id
            and a.created_by = auth.uid()
            and public.has_role(auth.uid(), array['editor']::public.app_role[])
        )
      )
      with check (
        public.is_admin()
        or exists (
          select 1 from public.articles a
          where a.id = diwan_poems.article_id
            and a.created_by = auth.uid()
            and public.has_role(auth.uid(), array['editor']::public.app_role[])
        )
      );
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4) حصر المصادر والمراجع ومفاتيح API والتوثيق وإعدادات النظام الحساسة بالمؤسس الأعلى
-- ----------------------------------------------------------------------------
create or replace function public.is_founder_exclusive_setting_key(p_key text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_key, '') in (
    'news_config',
    'news_items',
    'news_cover_templates',
    'news_ai_vault_v1',
    'news_queue_v1',
    'ai_vault_v1',
    'ai_config',
    'image_gen_settings_v1',
    'founder_media_library_v1',
    'editorial_studio_config_v1',
    'editorial_studio_batches_v1',
    'editorial_studio_schedules_v1',
    'manual_sources_v1',
    'poetry_sources_prefs_v1',
    'bot_settings_v1',
    'site_control_v1'
  )
  or coalesce(p_key, '') like 'ai_%'
  or coalesce(p_key, '') like 'news_%'
  or coalesce(p_key, '') like 'editorial_studio_%'
  or coalesce(p_key, '') like 'founder_media_%'
  or coalesce(p_key, '') like 'manual_sources%'
  or coalesce(p_key, '') like 'poetry_sources%'
  or coalesce(p_key, '') like 'bot_%';
$$;

create or replace function public.is_founder_exclusive_audit_entity(p_entity text, p_action text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_entity, '') in (
    'ai_vault',
    'ai_config',
    'ai_editor_job',
    'news_ai_vault',
    'news_queue',
    'news_config',
    'news_pipeline',
    'editorial_studio',
    'editorial_batch',
    'founder_media_library',
    'image_generation',
    'manual_sources',
    'poetry_sources',
    'user_roles',
    'verification_badges'
  )
  or coalesce(p_action, '') like 'ai_%'
  or coalesce(p_action, '') like 'news_%'
  or coalesce(p_action, '') like 'editorial_studio_%'
  or coalesce(p_action, '') in (
    'update_user_role',
    'revoke_role_and_verification'
  );
$$;

-- حصر تعديل وإدارة شارات التوثيق وسجلاتها بالمسؤول الأعلى فقط (مع بقاء القراءة العامة للشارات)
do $$ begin
  if to_regclass('public.verification_badges') is not null then
    drop policy if exists "Admins manage verification badges" on public.verification_badges;
    create policy "Founder manages verification badges"
      on public.verification_badges for all
      using (public.is_founder())
      with check (public.is_founder());
  end if;

  if to_regclass('public.verification_logs') is not null then
    drop policy if exists "Admins read verification logs" on public.verification_logs;
    create policy "Founder reads verification logs"
      on public.verification_logs for select
      using (public.is_founder());

    drop policy if exists "Admins insert verification logs" on public.verification_logs;
    create policy "Founder inserts verification logs"
      on public.verification_logs for insert
      with check (public.is_founder());
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5) الدالة الذرّية الآمنة: سحب الدور والتوثيق (للمسؤول الأعلى founder فقط)
--    - تزيل أي دور إداري/تحريري وتُعيد الحساب إلى قارئ (reader)
--    - تُلغي شارة التوثيق على الملف الشخصي وملفات الكاتب/الشاعر المرتبطة
--    - تُبطل الجلسات الفعالة للمستخدم (best-effort) لتطبيق السحب فوراً
--    - تسجّل العملية في audit_logs و verification_logs وترسل إشعاراً للمستخدم
--    - لا تحذف الحساب ولا تحذف أي منشورات
-- ----------------------------------------------------------------------------
create or replace function public.revoke_user_role_and_verification(
  target_user_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_prev_role public.app_role;
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_revoked_badges integer := 0;
  v_revoked_sessions integer := 0;
  v_author_rec record;
  v_poet_rec record;
  v_prev_badge text;
begin
  if v_actor is null then
    raise exception 'يجب تسجيل الدخول بحساب المسؤول الأعلى.' using errcode = '42501';
  end if;

  if not public.is_founder(v_actor) then
    raise exception 'صلاحية سحب الدور والتوثيق محصورة بالمسؤول الأعلى فقط.' using errcode = '42501';
  end if;

  if target_user_id is null then
    raise exception 'معرّف المستخدم غير صالح.';
  end if;

  if target_user_id = v_actor then
    raise exception 'لا يمكن سحب الدور أو التوثيق من حساب المسؤول الأعلى الشخصي.';
  end if;

  -- التأكد من وجود المستخدم
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'الحساب المطلوب غير موجود.';
  end if;

  -- قراءة الدور السابق وحماية حساب المؤسس
  select role into v_prev_role
  from public.user_roles
  where user_id = target_user_id
  limit 1;

  if v_prev_role = 'founder' then
    raise exception 'دور المؤسس محمي ولا يمكن سحبه من هذه العملية.';
  end if;

  -- 1) إعادة الدور في user_roles إلى reader فوراً
  insert into public.user_roles (user_id, role, assigned_by, updated_at)
  values (target_user_id, 'reader', v_actor, now())
  on conflict (user_id) do update
    set role = 'reader',
        assigned_by = v_actor,
        updated_at = now();

  -- 2) إلغاء شارة التوثيق على الملف الشخصي (profile)
  if to_regclass('public.verification_badges') is not null then
    select badge_type into v_prev_badge
    from public.verification_badges
    where target_type = 'profile' and target_id = target_user_id
    limit 1;

    insert into public.verification_badges (target_type, target_id, badge_type, note, granted_by, granted_at, updated_at)
    values ('profile', target_user_id, 'none', coalesce(v_clean_reason, 'سحب الدور والتوثيق'), v_actor, now(), now())
    on conflict (target_type, target_id) do update
      set badge_type = 'none',
          note = coalesce(v_clean_reason, 'سحب الدور والتوثيق'),
          granted_by = v_actor,
          updated_at = now();

    v_revoked_badges := v_revoked_badges + 1;

    if to_regclass('public.verification_logs') is not null then
      insert into public.verification_logs (target_type, target_id, previous_badge, new_badge, reason, actor_id)
      values ('profile', target_user_id, v_prev_badge, 'none', coalesce(v_clean_reason, 'سحب الدور والتوثيق'), v_actor);
    end if;
  end if;

  -- 3) إلغاء عضوية هيئة التحرير وشارة التوثيق لملفات الكاتب المرتبطة (دون حذف الملف أو المقالات)
  if to_regclass('public.authors') is not null then
    for v_author_rec in
      select id from public.authors where user_id = target_user_id
    loop
      update public.authors
      set is_editorial_board = false
      where id = v_author_rec.id;

      if to_regclass('public.verification_badges') is not null then
        select badge_type into v_prev_badge
        from public.verification_badges
        where target_type = 'author' and target_id = v_author_rec.id
        limit 1;

        insert into public.verification_badges (target_type, target_id, badge_type, note, granted_by, granted_at, updated_at)
        values ('author', v_author_rec.id, 'none', coalesce(v_clean_reason, 'سحب الدور والتوثيق'), v_actor, now(), now())
        on conflict (target_type, target_id) do update
          set badge_type = 'none',
              note = coalesce(v_clean_reason, 'سحب الدور والتوثيق'),
              granted_by = v_actor,
              updated_at = now();

        v_revoked_badges := v_revoked_badges + 1;

        if to_regclass('public.verification_logs') is not null then
          insert into public.verification_logs (target_type, target_id, previous_badge, new_badge, reason, actor_id)
          values ('author', v_author_rec.id, v_prev_badge, 'none', coalesce(v_clean_reason, 'سحب الدور والتوثيق'), v_actor);
        end if;
      end if;
    end loop;
  end if;

  -- 4) إلغاء التوثيق لملفات الشاعر المملوكة لهذا المستخدم (دون حذف الملف أو القصائد)
  if to_regclass('public.poets') is not null then
    for v_poet_rec in
      select id from public.poets where owner_user_id = target_user_id
    loop
      update public.poets
      set verified = false
      where id = v_poet_rec.id;

      if to_regclass('public.verification_badges') is not null then
        select badge_type into v_prev_badge
        from public.verification_badges
        where target_type = 'poet' and target_id = v_poet_rec.id
        limit 1;

        insert into public.verification_badges (target_type, target_id, badge_type, note, granted_by, granted_at, updated_at)
        values ('poet', v_poet_rec.id, 'none', coalesce(v_clean_reason, 'سحب الدور والتوثيق'), v_actor, now(), now())
        on conflict (target_type, target_id) do update
          set badge_type = 'none',
              note = coalesce(v_clean_reason, 'سحب الدور والتوثيق'),
              granted_by = v_actor,
              updated_at = now();

        v_revoked_badges := v_revoked_badges + 1;

        if to_regclass('public.verification_logs') is not null then
          insert into public.verification_logs (target_type, target_id, previous_badge, new_badge, reason, actor_id)
          values ('poet', v_poet_rec.id, v_prev_badge, 'none', coalesce(v_clean_reason, 'سحب الدور والتوثيق'), v_actor);
        end if;
      end if;
    end loop;
  end if;

  -- 5) إنهاء جلسات المستخدم النشطة فوراً (best-effort داخل كتلة آمنة)
  begin
    delete from auth.sessions where user_id = target_user_id;
    get diagnostics v_revoked_sessions = row_count;
  exception when others then
    v_revoked_sessions := 0;
  end;

  -- 6) تسجيل العملية في سجل التدقيق الإداري
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    v_actor,
    'revoke_role_and_verification',
    'user_roles',
    target_user_id::text,
    jsonb_build_object(
      'from_role', coalesce(v_prev_role::text, 'reader'),
      'to_role', 'reader',
      'revoked_badges', v_revoked_badges,
      'revoked_sessions', v_revoked_sessions,
      'reason', v_clean_reason,
      'posts_preserved', true
    )
  );

  -- 7) إشعار المستخدم بتحديث حالة حسابه
  if to_regclass('public.notifications') is not null then
    insert into public.notifications (user_id, type, title, body, link_url)
    values (
      target_user_id,
      'role_revoked',
      'تحديث صلاحيات حسابك',
      'تم سحب الدور التحريري أو الإداري وشارة التوثيق من حسابك، وأُعيد الحساب إلى عضو قارئ مع بقاء منشوراتك وبياناتك محفوظة.',
      '/profile'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'user_id', target_user_id,
    'from_role', coalesce(v_prev_role::text, 'reader'),
    'to_role', 'reader',
    'revoked_badges', v_revoked_badges,
    'revoked_sessions', v_revoked_sessions
  );
end;
$$;

revoke all on function public.revoke_user_role_and_verification(uuid, text) from public, anon;
grant execute on function public.revoke_user_role_and_verification(uuid, text) to authenticated;

notify pgrst, 'reload schema';
