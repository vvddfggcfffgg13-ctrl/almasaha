-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 025: تطوير نظام المرئيات (الأقسام المستقلة + التحكم بالصفحة الرئيسية + SEO)
-- ملاحظة: هذا الترحيل غير مدمر ويعيد استخدام جدول public.videos الحالي بالكامل.
-- ============================================================================

-- 1) جدول أقسام المرئيات المستقل (منفصل تماماً عن public.categories)
create table if not exists public.video_sections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null check (char_length(trim(name_ar)) >= 1),
  name_en text default '',
  description text default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_video_sections_order
  on public.video_sections (display_order asc, created_at asc);

-- تفعيل RLS على أقسام المرئيات
alter table public.video_sections enable row level security;

drop policy if exists "Anyone can view active video sections" on public.video_sections;
create policy "Anyone can view active video sections"
  on public.video_sections for select
  using (is_active = true or public.is_staff());

drop policy if exists "Staff manage video sections" on public.video_sections;
create policy "Staff manage video sections"
  on public.video_sections for all
  using (public.is_staff())
  with check (public.is_staff());

-- أقسام استرشادية أولية (قابلة للتعديل والحذف والإضافة بحرية من لوحة الإدارة)
insert into public.video_sections (slug, name_ar, name_en, description, display_order, is_active)
values
  ('history', 'التاريخ', 'History', 'وثائقيات ومواد تاريخية مصورة', 1, true),
  ('civilizations', 'الحضارات', 'Civilizations', 'قراءات بصرية في الحضارات الإنسانية القديمة والحديثة', 2, true),
  ('philosophy', 'الفلسفة', 'Philosophy', 'محاضرات وحوارات فكرية وفلسفية', 3, true),
  ('literature', 'الأدب', 'Literature', 'أمسيات ولقاءات أدبية وشعرية مصورة', 4, true),
  ('science', 'العلوم', 'Science', 'مواد علمية ومعرفية مبسطة', 5, true),
  ('society', 'المجتمع', 'Society', 'قضايا المجتمع والإنسان والمدينة', 6, true),
  ('nature', 'الطبيعة', 'Nature', 'أفلام وتقارير عن الطبيعة والبيئة', 7, true),
  ('documentary-cinema', 'السينما الوثائقية', 'Documentary Cinema', 'الأفلام الوثائقية والتقارير البصرية الخاصة', 8, true)
on conflict (slug) do nothing;

-- 2) توسيع جدول public.videos الحالي دون المساس بأي أعمدة قائمة
alter table public.videos
  add column if not exists title_en text default '',
  add column if not exists video_section_id uuid references public.video_sections(id) on delete set null,
  add column if not exists production_year integer check (production_year is null or (production_year >= 1900 and production_year <= 2100)),
  add column if not exists status text not null default 'draft' check (status in ('draft', 'in_review', 'published', 'archived')),
  add column if not exists show_on_homepage boolean not null default true,
  add column if not exists is_featured_home boolean not null default false,
  add column if not exists home_sort_order integer not null default 0,
  add column if not exists home_cover_url text,
  add column if not exists seo_title_ar text default '',
  add column if not exists seo_title_en text default '',
  add column if not exists seo_description text default '',
  add column if not exists seo_keywords text default '',
  add column if not exists cover_alt text default '',
  add column if not exists cover_caption text default '',
  add column if not exists source_name text default '',
  add column if not exists source_url text default '';

-- مزامنة الحالات القديمة مع العمود الجديد status لمرة واحدة
update public.videos
set status = case when is_published then 'published' else 'draft' end
where status = 'draft' and is_published = true;

-- Trigger لمزامنة status و is_published تلقائياً والحفاظ على updated_at
create or replace function public.sync_video_publish_status()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();

  if tg_op = 'INSERT' then
    if new.status = 'published' then
      new.is_published := true;
    elsif new.is_published = true and new.status = 'draft' then
      new.status := 'published';
    else
      new.is_published := false;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      new.is_published := (new.status = 'published');
    elsif new.is_published is distinct from old.is_published then
      new.status := case when new.is_published then 'published' else 'draft' end;
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_video_publish_status on public.videos;
create trigger trg_sync_video_publish_status
  before insert or update on public.videos
  for each row execute function public.sync_video_publish_status();

-- 3) تحديث سياسة القراءة العامة للفيديوهات لضمان عدم ظهور المسودات/قيد المراجعة/المؤرشفة للزوار
drop policy if exists "Anyone can view published videos" on public.videos;
create policy "Anyone can view published videos"
  on public.videos for select
  using (
    (is_published = true and status = 'published')
    or public.is_staff()
  );

-- 4) فهارس أداء المرئيات والصفحة الرئيسية
create index if not exists idx_videos_status_published_at
  on public.videos (status, published_at desc);

create index if not exists idx_videos_home_display
  on public.videos (show_on_homepage, is_featured_home desc, home_sort_order asc, published_at desc)
  where is_published = true and status = 'published';

create index if not exists idx_videos_video_section
  on public.videos (video_section_id, published_at desc);

-- 5) إعدادات عرض المرئيات في الصفحة الرئيسية ضمن site_settings
insert into public.site_settings (key, value)
values (
  'homepage_videos_config',
  jsonb_build_object('enabled', true, 'limit', 8)
)
on conflict (key) do nothing;

-- تحديث كاش PostgREST فوراً
notify pgrst, 'reload schema';
