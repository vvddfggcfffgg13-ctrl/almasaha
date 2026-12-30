-- =============================================================================
-- ALMASAHA | Migration 014 — Unified Encyclopedia (Figures & Poets),
-- Unified Identity Linking, Smart Real-Image Metadata, & Resumable Bulk Jobs
-- =============================================================================
-- Strictly additive migration. Does NOT drop, rename, or mutate any existing
-- published content, poets, poems, categories (including `iraqi-arab-figures`),
-- or RLS policies.
-- =============================================================================

-- 1. Independent & Unified Figures Encyclopedia (`public.figures`)
create table if not exists public.figures (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  full_name text not null,
  english_name text not null default '',
  aliases jsonb not null default '[]'::jsonb,
  normalized_name text not null default '',

  -- Geographic/cultural scope: Iraqi, Arab, Global
  origin_scope text not null default 'iraqi'
    check (origin_scope in ('iraqi', 'arab', 'global')),
  -- Multi-category support across literature, poetry, philosophy, science, politics, history, arts, etc.
  categories jsonb not null default '[]'::jsonb,
  primary_role text not null default '',
  nationality text not null default '',
  birth_place text not null default '',
  birth_info text not null default '',
  death_info text not null default '',

  -- Encyclopedic biography sections
  short_bio text not null default '',
  biography text not null default '',
  early_life text not null default '',
  career text not null default '',
  milestones jsonb not null default '[]'::jsonb,
  achievements jsonb not null default '[]'::jsonb,
  awards jsonb not null default '[]'::jsonb,
  works jsonb not null default '[]'::jsonb,
  references_list jsonb not null default '[]'::jsonb,
  extra_info jsonb not null default '{}'::jsonb,

  -- Smart Real-Image Portrait Engine metadata
  avatar_url text,
  portrait_status text not null default 'not_found'
    check (portrait_status in ('existing', 'fetched', 'pending_verification', 'not_found', 'needs_review', 'unavailable_rights')),
  portrait_source_name text,
  portrait_source_url text,
  portrait_license text,
  portrait_library_id text,

  -- Unified identity link to `public.poets` (NO duplicate profile when a person is both poet & figure)
  poet_id uuid unique references public.poets(id) on delete set null,

  -- Editorial status, source provenance & rights
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'published', 'archived')),
  source_name text,
  source_url text,
  source_ref text,
  rights_status text not null default 'needs_review'
    check (rights_status in ('public_domain', 'open_licensed', 'needs_review', 'permission_required', 'original')),
  rights_note text,
  confidence_score numeric(4,2) not null default 0,
  verified boolean not null default false,
  needs_update boolean not null default false,
  last_synced_at timestamptz,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_figures_status_name on public.figures (status, full_name);
create index if not exists idx_figures_scope_status on public.figures (origin_scope, status);
create index if not exists idx_figures_normalized_name on public.figures (normalized_name);
create index if not exists idx_figures_categories_gin on public.figures using gin (categories);
create index if not exists idx_figures_source_ref on public.figures (source_ref) where source_ref is not null;
create index if not exists idx_figures_portrait_status on public.figures (portrait_status);

alter table public.figures enable row level security;

drop policy if exists "Public can view published figures" on public.figures;
create policy "Public can view published figures"
  on public.figures
  for select
  using (status = 'published');

drop policy if exists "Staff can manage all figures" on public.figures;
create policy "Staff can manage all figures"
  on public.figures
  for all
  using (auth.uid() is not null and public.is_staff())
  with check (auth.uid() is not null and public.is_staff());

grant select on public.figures to anon, authenticated;
grant insert, update, delete on public.figures to authenticated;

drop trigger if exists trg_figures_updated_at on public.figures;
create trigger trg_figures_updated_at
  before update on public.figures
  for each row
  execute function public.set_updated_at();

-- 2. Extend `public.poets` additively with unified portrait metadata & figure link
alter table public.poets
  add column if not exists english_name text not null default '',
  add column if not exists aliases jsonb not null default '[]'::jsonb,
  add column if not exists origin_scope text not null default 'arab'
    check (origin_scope in ('iraqi', 'arab', 'global')),
  add column if not exists awards jsonb not null default '[]'::jsonb,
  add column if not exists references_list jsonb not null default '[]'::jsonb,
  add column if not exists portrait_status text not null default 'not_found'
    check (portrait_status in ('existing', 'fetched', 'pending_verification', 'not_found', 'needs_review', 'unavailable_rights')),
  add column if not exists portrait_source_name text,
  add column if not exists portrait_source_url text,
  add column if not exists portrait_license text,
  add column if not exists portrait_library_id text,
  add column if not exists figure_id uuid unique references public.figures(id) on delete set null,
  add column if not exists needs_update boolean not null default false,
  add column if not exists last_synced_at timestamptz;

create index if not exists idx_poets_portrait_status on public.poets (portrait_status);
create index if not exists idx_poets_origin_scope on public.poets (origin_scope);

-- Backfill existing poets' portrait_status and Iraqi origin_scope honestly without altering avatar_url
update public.poets
set portrait_status = 'existing'
where avatar_url is not null
  and btrim(avatar_url) <> ''
  and portrait_status = 'not_found';

update public.poets
set origin_scope = 'iraqi'
where origin_scope = 'arab'
  and (country ilike '%عراق%' or country ilike '%iraq%');

-- 3. Extend `public.articles` additively with stable FK to `public.figures`
alter table public.articles
  add column if not exists figure_id uuid references public.figures(id) on delete set null;

create index if not exists idx_articles_figure_id on public.articles (figure_id) where figure_id is not null;

-- 4. Resumable Bulk Discovery, Import, Sync & Portrait Repair Jobs
create table if not exists public.encyclopedia_import_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null
    check (job_type in ('discover_import', 'sync_refresh', 'portrait_backfill', 'link_reconcile')),
  entity_type text not null
    check (entity_type in ('poet', 'figure', 'both')),
  origin_scope text not null default 'all'
    check (origin_scope in ('all', 'iraqi', 'arab', 'global')),
  category_filter text not null default 'all',
  query text not null default '',
  auto_fetch_portraits boolean not null default true,
  auto_publish_verified boolean not null default false,
  batch_size integer not null default 5,

  -- Counters
  discovered integer not null default 0,
  total integer not null default 0,
  processed integer not null default 0,
  imported integer not null default 0,
  updated integer not null default 0,
  skipped_duplicates integer not null default 0,
  needs_review integer not null default 0,
  images_fetched integer not null default 0,
  images_failed integer not null default 0,
  failed integer not null default 0,
  cursor integer not null default 0,

  status text not null default 'pending'
    check (status in ('pending', 'running', 'paused', 'completed', 'failed')),
  items_queue jsonb not null default '[]'::jsonb,
  items_log jsonb not null default '[]'::jsonb,
  error_items jsonb not null default '[]'::jsonb,

  -- Optional periodic discovery/sync scheduling metadata
  schedule_enabled boolean not null default false,
  interval_hours integer not null default 24,
  last_run_at timestamptz,
  next_run_at timestamptz,

  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_encyclopedia_jobs_status on public.encyclopedia_import_jobs (status, created_at desc);

alter table public.encyclopedia_import_jobs enable row level security;

drop policy if exists "Staff can manage encyclopedia import jobs" on public.encyclopedia_import_jobs;
create policy "Staff can manage encyclopedia import jobs"
  on public.encyclopedia_import_jobs
  for all
  using (auth.uid() is not null and public.is_staff())
  with check (auth.uid() is not null and public.is_staff());

grant select, insert, update, delete on public.encyclopedia_import_jobs to authenticated;

drop trigger if exists trg_encyclopedia_jobs_updated_at on public.encyclopedia_import_jobs;
create trigger trg_encyclopedia_jobs_updated_at
  before update on public.encyclopedia_import_jobs
  for each row
  execute function public.set_updated_at();

-- 5. Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
