-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 004: حاويات التخزين (Supabase Storage Buckets) وسياسات الأمان
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('article-covers', 'article-covers', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('article-images', 'article-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('author-avatars', 'author-avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('podcast-covers', 'podcast-covers', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('podcast-audio',  'podcast-audio',  true, 104857600, array['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/x-m4a']),
  ('video-covers',   'video-covers',   true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('videos',         'videos',         true, 209715200, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- قراءة عامة للمحتوى المنشور فقط في حاويات الوسائط العامة
create policy "Public read access for editorial media"
  on storage.objects for select
  using (bucket_id in (
    'article-covers', 'article-images', 'author-avatars',
    'podcast-covers', 'podcast-audio', 'video-covers', 'videos'
  ));

-- رفع صور المستخدم الشخصية في مجلد حسابه فقط
create policy "Users upload own avatar"
  on storage.objects for insert
  with check (
    bucket_id = 'author-avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users update own avatar"
  on storage.objects for update
  using (
    bucket_id = 'author-avatars'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- رفع وسائط المجلة للطاقم التحريري والكتّاب المساهمين
create policy "Staff and contributors upload article media"
  on storage.objects for insert
  with check (
    bucket_id in ('article-covers', 'article-images')
    and (
      public.is_staff()
      or public.has_role(auth.uid(), array['contributor']::public.app_role[])
    )
  );

create policy "Staff upload audio and video media"
  on storage.objects for insert
  with check (
    bucket_id in ('podcast-covers', 'podcast-audio', 'video-covers', 'videos')
    and public.is_staff()
  );

-- حذف الوسائط محصور بالمدراء والمؤسس
create policy "Admins delete editorial media"
  on storage.objects for delete
  using (
    public.is_admin()
    and bucket_id in (
      'article-covers', 'article-images', 'author-avatars',
      'podcast-covers', 'podcast-audio', 'video-covers', 'videos'
    )
  );
