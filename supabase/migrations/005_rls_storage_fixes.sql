-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 005: إصلاحات غير مدمرة لسياسات RLS والتخزين (بدون إنشاء أي جدول جديد)
-- ملاحظة: لا ينشئ هذا الملف أي جدول جديد ولا يحذف أي بيانات ولا يغيّر أسماء الأعمدة.
-- ============================================================================

-- 1) إصلاح سياسة تحديث الملف الشخصي للسماح بتغيير الاسم/الصورة دون تعارض مع قيود أخرى
drop policy if exists "Users can update own profile fields" on public.profiles;
create policy "Users can update own profile fields"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id and is_banned = false);

-- 2) السماح للأعضاء المسجلين بحفظ سجل صورهم الشخصية في جدول media فقط داخل حاوية author-avatars
drop policy if exists "Staff and contributors upload media metadata" on public.media;
create policy "Staff and contributors upload media metadata"
  on public.media for insert
  with check (
    public.is_staff()
    or (
      public.has_role(auth.uid(), array['contributor']::public.app_role[])
      and uploaded_by = auth.uid()
    )
    or (
      auth.uid() is not null
      and uploaded_by = auth.uid()
      and bucket = 'author-avatars'
    )
  );

-- 3) إصلاح سياسات تخزين الصور الشخصية (إضافة SELECT / DELETE لصاحب المجلد لنجاح upsert)
drop policy if exists "Users upload own avatar" on storage.objects;
create policy "Users upload own avatar"
  on storage.objects for insert
  with check (
    bucket_id = 'author-avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own avatar" on storage.objects;
create policy "Users update own avatar"
  on storage.objects for update
  using (
    bucket_id = 'author-avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'author-avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own avatar" on storage.objects;
create policy "Users delete own avatar"
  on storage.objects for delete
  using (
    bucket_id = 'author-avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 4) السماح للطاقم التحريري بتحديث واستبدال أغلفة المقالات وصور الوسائط داخل الحاويات الحالية
drop policy if exists "Staff and contributors update article media" on storage.objects;
create policy "Staff and contributors update article media"
  on storage.objects for update
  using (
    bucket_id in ('article-covers', 'article-images', 'podcast-covers', 'podcast-audio', 'video-covers', 'videos')
    and (
      public.is_staff()
      or public.has_role(auth.uid(), array['contributor']::public.app_role[])
    )
  );

-- 5) إصلاح تحديث وتعديل الكتّاب المساهمين لمسوداتهم وحماية بيانات المراجعة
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
    or public.has_role(auth.uid(), array['editor']::public.app_role[])
    or (created_by = auth.uid() and status in ('draft', 'in_review'))
  );

-- 6) ضمان إمكانية القراءة العامة للمحتوى المنشور والأقسام دون استدعاء is_staff للزوار غير المسجلين
drop policy if exists "Anyone can read active categories" on public.categories;
create policy "Anyone can read active categories"
  on public.categories for select
  using (is_active = true or (auth.uid() is not null and (public.is_staff() or public.is_admin())));

drop policy if exists "Public can read published visible articles" on public.articles;
create policy "Public can read published visible articles"
  on public.articles for select
  using (
    (status = 'published' and is_visible = true)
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
          (a.status = 'published' and a.is_visible = true)
          or (auth.uid() is not null and (public.is_staff() or a.created_by = auth.uid()))
        )
    )
  );

-- ضمان صلاحيات SELECT الأساسية لدور anon و authenticated على الجداول العامة
grant usage on schema public to anon, authenticated;
grant select on public.categories, public.authors, public.articles, public.article_blocks,
  public.tags, public.article_tags, public.site_settings, public.podcast_shows,
  public.podcast_episodes, public.videos, public.author_follows, public.article_reactions
  to anon, authenticated;

-- 7) إضافة فهارس آمنة لمنع تكرار الأقسام وتسريع القراءة (غير مدمرة)
create index if not exists idx_categories_display_order on public.categories (display_order asc, name_ar asc);
create index if not exists idx_authors_editorial_board on public.authors (is_editorial_board, display_name asc);

-- 8) التأكد من وجود حاويات التخزين الحالية دون حذف أي ملف
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('article-covers', 'article-covers', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('article-images', 'article-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('author-avatars', 'author-avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('podcast-covers', 'podcast-covers', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('podcast-audio',  'podcast-audio',  true, 104857600, array['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/x-m4a']),
  ('video-covers',   'video-covers',   true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('videos',         'videos',         true, 209715200, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 9) تحديث ذاكرة المخطط في PostgREST فوراً
notify pgrst, 'reload schema';
