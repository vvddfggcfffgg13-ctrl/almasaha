-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 001: المخطط الكامل لقاعدة البيانات (28 جدولاً)
-- المؤسس والمطور: مصطفى ناظم
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- الأنواع المخصصة (Enums)
do $$ begin
  create type public.app_role as enum (
    'founder',          -- المؤسس / المدير الأعلى (تحكم كامل)
    'editor_in_chief',  -- رئيس التحرير
    'editor',           -- المحرر
    'contributor',      -- الكاتب المساهم
    'reader'            -- القارئ / العضو
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.article_status as enum (
    'draft',
    'in_review',
    'published',
    'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.content_kind as enum (
    'article',
    'poem',
    'dialogue',
    'investigation',
    'dossier'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.reaction_type as enum (
    'like',       -- أعجبني
    'inspiring',  -- ملهم
    'surprising', -- مدهش
    'disagree'    -- أختلف
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.submission_status as enum (
    'pending',
    'under_review',
    'approved',
    'rejected'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum (
    'open',
    'reviewed',
    'resolved',
    'dismissed'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_target_type as enum (
    'comment',
    'user',
    'article'
  );
exception when duplicate_object then null; end $$;

-- 1. profiles — الملفات الشخصية للأعضاء
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or (char_length(username) between 3 and 32 and username ~ '^[a-zA-Z0-9_.-]+$')),
  full_name text not null default '',
  avatar_url text,
  bio text default '',
  is_restricted boolean not null default false,
  is_banned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. user_roles — جدول الصلاحيات المنفصل (لا يمكن للمستخدم تعديل دوره ذاتياً)
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role public.app_role not null default 'reader',
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. categories — أقسام المجلة (قابلة للإدارة الكاملة)
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name_ar text not null,
  name_en text default '',
  description text default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. authors — الكتّاب والشعراء
create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  display_name text not null,
  title text default 'كاتب مساهم',
  bio text default '',
  literary_biography text default '',
  avatar_url text,
  is_poet boolean not null default false,
  is_editorial_board boolean not null default false,
  is_featured boolean not null default false,
  website_url text,
  social_links jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. articles — المقالات والقصائد والحوارات والملفات
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  subtitle text default '',
  excerpt text default '',
  cover_image_url text,
  cover_caption text default '',
  author_id uuid references public.authors(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  kind public.content_kind not null default 'article',
  poetry_type text, -- عمودي، تفعيلة، نثر (للشعر)
  body_text text default '', -- نص مختصر/كامل للقصائد أو الفهرسة
  status public.article_status not null default 'draft',
  is_featured boolean not null default false,
  is_editors_pick boolean not null default false,
  is_visible boolean not null default true,
  allow_comments boolean not null default true,
  reading_time_minutes integer not null default 5 check (reading_time_minutes > 0),
  published_at timestamptz,
  scheduled_at timestamptz,
  views_count integer not null default 0 check (views_count >= 0),
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. article_blocks — كتل المحتوى لمحرر المقالات RTL الاحترافي
create table if not exists public.article_blocks (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  block_order integer not null default 0,
  block_type text not null check (block_type in (
    'paragraph', 'heading2', 'heading3', 'quote', 'image',
    'list', 'divider', 'audio', 'video', 'poem_stanza', 'callout'
  )),
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. tags — الوسوم والتصنيفات
create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  created_at timestamptz not null default now()
);

-- 8. article_tags — ربط المقالات بالوسوم
create table if not exists public.article_tags (
  article_id uuid not null references public.articles(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key (article_id, tag_id)
);

-- 9. submissions — طلبات الانضمام إلى كتّاب المساحة
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  applicant_user_id uuid references public.profiles(id) on delete set null,
  full_name text not null,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  specialty text not null,
  bio text not null,
  writing_samples text not null,
  portfolio_links text default '',
  status public.submission_status not null default 'pending',
  internal_note text default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. editorial_reviews — سجل المراجعات التحريرية للمقالات
create table if not exists public.editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  reviewer_id uuid references public.profiles(id) on delete set null,
  decision text not null check (decision in ('approved', 'changes_requested', 'rejected')),
  note text default '',
  created_at timestamptz not null default now()
);

-- 11. comments — التعليقات والردود
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 2 and 2000),
  is_pinned boolean not null default false,
  is_hidden boolean not null default false,
  is_edited boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. comment_reports — بلاغات التعليقات والمستخدمين والمواد
create table if not exists public.comment_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_type public.report_target_type not null default 'comment',
  comment_id uuid references public.comments(id) on delete cascade,
  reported_user_id uuid references public.profiles(id) on delete cascade,
  reported_article_id uuid references public.articles(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 3 and 1000),
  status public.report_status not null default 'open',
  admin_note text default '',
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 13. article_reactions — التفاعلات (تفاعل واحد لكل مستخدم على المقال)
create table if not exists public.article_reactions (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction public.reaction_type not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (article_id, user_id)
);

-- 14. bookmarks — المواد المحفوظة في مكتبتي
create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  note text default '',
  created_at timestamptz not null default now(),
  unique (user_id, article_id)
);

-- 15. reading_lists — قوائم القراءة الخاصة
create table if not exists public.reading_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 16. reading_list_items — عناصر قوائم القراءة
create table if not exists public.reading_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.reading_lists(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (list_id, article_id)
);

-- 17. author_follows — متابعة الكتّاب والشعراء
create table if not exists public.author_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.authors(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, author_id)
);

-- 18. podcast_shows — البرامج الصوتية
create table if not exists public.podcast_shows (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text default '',
  host_name text not null,
  cover_image_url text,
  category_id uuid references public.categories(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 19. podcast_episodes — حلقات البودكاست
create table if not exists public.podcast_episodes (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.podcast_shows(id) on delete cascade,
  slug text not null unique,
  title text not null,
  description text default '',
  audio_url text not null,
  cover_image_url text,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  episode_number integer,
  published_at timestamptz not null default now(),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 20. podcast_follows — متابعة البرامج الصوتية
create table if not exists public.podcast_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  show_id uuid not null references public.podcast_shows(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, show_id)
);

-- 21. saved_episodes — الحلقات المحفوظة للاستماع لاحقاً
create table if not exists public.saved_episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
  playback_position_seconds integer not null default 0 check (playback_position_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, episode_id)
);

-- 22. media — مكتبة الوسائط (صور، صوتيات، فيديو)
create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid references public.profiles(id) on delete set null,
  bucket text not null,
  storage_path text not null unique,
  public_url text,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  alt_text text default '',
  folder text default 'general',
  created_at timestamptz not null default now()
);

-- 23. videos — الفيديو والمواد المرئية
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text default '',
  cover_image_url text,
  video_url text not null,
  embed_provider text check (embed_provider in ('storage', 'youtube', 'vimeo', 'direct')),
  category_id uuid references public.categories(id) on delete set null,
  duration_seconds integer default 0 check (duration_seconds >= 0),
  published_at timestamptz not null default now(),
  is_published boolean not null default true,
  views_count integer not null default 0 check (views_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 24. notifications — مركز الإشعارات للأعضاء
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'comment_reply', 'article_approved', 'article_rejected',
    'followed_author_post', 'editorial_notice', 'system'
  )),
  title text not null,
  body text default '',
  link_url text default '/',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 25. newsletter_subscribers — مشتركو النشرة البريدية
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status text not null default 'active' check (status in ('active', 'unsubscribed')),
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);

-- 26. article_views — إحصائيات القراءة والمشاهدات
create table if not exists public.article_views (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  viewer_id uuid references public.profiles(id) on delete set null,
  viewed_at timestamptz not null default now()
);

-- 27. site_settings — إعدادات المجلة والصفحة الرئيسية و SEO
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 28. audit_logs — سجل العمليات الإدارية الحساسة
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- الفهارس لتحسين الأداء والبحث العربي
-- ============================================================================
create index if not exists idx_articles_status_published on public.articles (status, published_at desc);
create index if not exists idx_articles_category on public.articles (category_id);
create index if not exists idx_articles_author on public.articles (author_id);
create index if not exists idx_articles_kind on public.articles (kind);
create index if not exists idx_articles_featured on public.articles (is_featured, is_editors_pick);
create index if not exists idx_articles_title_trgm on public.articles using gin (title gin_trgm_ops);
create index if not exists idx_authors_name_trgm on public.authors using gin (display_name gin_trgm_ops);
create index if not exists idx_article_blocks_article on public.article_blocks (article_id, block_order);
create index if not exists idx_comments_article on public.comments (article_id, created_at desc);
create index if not exists idx_comments_parent on public.comments (parent_id);
create index if not exists idx_reactions_article on public.article_reactions (article_id);
create index if not exists idx_bookmarks_user on public.bookmarks (user_id, created_at desc);
create index if not exists idx_author_follows_author on public.author_follows (author_id);
create index if not exists idx_author_follows_user on public.author_follows (user_id);
create index if not exists idx_notifications_user_unread on public.notifications (user_id, is_read, created_at desc);
create index if not exists idx_podcast_episodes_show on public.podcast_episodes (show_id, published_at desc);
create index if not exists idx_videos_category on public.videos (category_id, published_at desc);
create index if not exists idx_article_views_article on public.article_views (article_id, viewed_at desc);
create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);
create index if not exists idx_submissions_status on public.submissions (status, created_at desc);
