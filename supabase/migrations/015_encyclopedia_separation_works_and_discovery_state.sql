-- =============================================================================
-- ALMASAHA | Migration 015 — Strict Separation of Poets & Figures,
-- Independent Works Table, Discovery Checked-State Ledger, & DB Dedup Guards
-- =============================================================================
-- Strictly additive & reversible. Does NOT drop, rename, or delete any existing
-- tables, rows, published articles, poems, poets, figures, or legacy link
-- columns (`poets.figure_id`, `figures.poet_id` remain untouched in DB solely
-- to protect historical records, though application code no longer cross-links).
--
-- Rollback guide (if ever needed):
--   drop table if exists public.encyclopedia_discovery_state;
--   drop table if exists public.encyclopedia_works;
--   drop index if exists public.idx_figures_source_ref_unique;
--   drop index if exists public.idx_articles_poet_norm_title_unique;
-- =============================================================================

-- 1. Independent Works & Publications Table (`public.encyclopedia_works`)
--    Strictly separates poet works (diwans/collections/literary works) from
--    figure works (books/novels/studies/artworks/achievements/historical works)
--    via an explicit CHECK constraint ensuring mutually exclusive ownership.
create table if not exists public.encyclopedia_works (
  id uuid primary key default gen_random_uuid(),
  owner_type text not null check (owner_type in ('poet', 'figure')),
  owner_id uuid not null,
  poet_id uuid references public.poets(id) on delete cascade,
  figure_id uuid references public.figures(id) on delete cascade,

  title text not null,
  normalized_title text not null,
  work_type text not null default 'book'
    check (work_type in (
      'diwan',
      'poetry_collection',
      'book',
      'novel',
      'study',
      'essay',
      'literary_collection',
      'artwork',
      'achievement',
      'historical_work',
      'other'
    )),
  year_info text not null default '',
  short_description text not null default '',
  language text not null default 'ar',

  -- Internal provenance & rights ONLY (never exposed on public UI responses)
  external_ref text,
  source_name text,
  source_url text,
  rights_status text not null default 'needs_review'
    check (rights_status in ('public_domain', 'open_licensed', 'needs_review', 'permission_required', 'original')),
  rights_note text,

  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'published', 'archived')),
  verified boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint chk_encyclopedia_works_owner_exclusive check (
    (owner_type = 'poet' and poet_id is not null and figure_id is null and owner_id = poet_id)
    or
    (owner_type = 'figure' and figure_id is not null and poet_id is null and owner_id = figure_id)
  )
);

-- DB-level deduplication: prevent duplicate works for the same owner
create unique index if not exists idx_encyclopedia_works_owner_norm_title_unique
  on public.encyclopedia_works (owner_type, owner_id, normalized_title);

create unique index if not exists idx_encyclopedia_works_owner_external_ref_unique
  on public.encyclopedia_works (owner_type, owner_id, external_ref)
  where external_ref is not null;

create index if not exists idx_encyclopedia_works_owner_status
  on public.encyclopedia_works (owner_type, owner_id, status);

create index if not exists idx_encyclopedia_works_type_status
  on public.encyclopedia_works (owner_type, work_type, status);

alter table public.encyclopedia_works enable row level security;

drop policy if exists "Public can view published encyclopedia works" on public.encyclopedia_works;
create policy "Public can view published encyclopedia works"
  on public.encyclopedia_works
  for select
  using (status = 'published');

drop policy if exists "Staff can manage all encyclopedia works" on public.encyclopedia_works;
create policy "Staff can manage all encyclopedia works"
  on public.encyclopedia_works
  for all
  using (auth.uid() is not null and public.is_staff())
  with check (auth.uid() is not null and public.is_staff());

grant select on public.encyclopedia_works to anon, authenticated;
grant insert, update, delete on public.encyclopedia_works to authenticated;

drop trigger if exists trg_encyclopedia_works_updated_at on public.encyclopedia_works;
create trigger trg_encyclopedia_works_updated_at
  before update on public.encyclopedia_works
  for each row
  execute function public.set_updated_at();

-- 2. Discovery State Ledger (`public.encyclopedia_discovery_state`)
--    Tracks every checked candidate across the 4 independent domains so
--    periodic discovery skips already-published records, resumes drafts,
--    and retries ONLY failed/missing items.
create table if not exists public.encyclopedia_discovery_state (
  id uuid primary key default gen_random_uuid(),
  domain text not null check (domain in ('poets', 'figures', 'poems', 'works')),
  item_key text not null,
  external_ref text,
  display_title text not null default '',
  state text not null default 'not_found'
    check (state in ('published', 'draft', 'needs_review', 'failed', 'not_found')),
  owner_id uuid,
  last_source text,
  last_error text,
  attempts integer not null default 1,
  last_checked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint uq_discovery_state_domain_key unique (domain, item_key)
);

create index if not exists idx_discovery_state_domain_state
  on public.encyclopedia_discovery_state (domain, state, last_checked_at desc);

create index if not exists idx_discovery_state_external_ref
  on public.encyclopedia_discovery_state (domain, external_ref)
  where external_ref is not null;

alter table public.encyclopedia_discovery_state enable row level security;

drop policy if exists "Staff can manage discovery state" on public.encyclopedia_discovery_state;
create policy "Staff can manage discovery state"
  on public.encyclopedia_discovery_state
  for all
  using (auth.uid() is not null and public.is_staff())
  with check (auth.uid() is not null and public.is_staff());

grant select, insert, update, delete on public.encyclopedia_discovery_state to authenticated;

drop trigger if exists trg_discovery_state_updated_at on public.encyclopedia_discovery_state;
create trigger trg_discovery_state_updated_at
  before update on public.encyclopedia_discovery_state
  for each row
  execute function public.set_updated_at();

-- 3. Strengthen DB-level deduplication on `public.figures` and `public.articles` (poems)
create unique index if not exists idx_figures_source_ref_unique
  on public.figures (source_ref)
  where source_ref is not null;

-- Optional normalized title column on `public.articles` for fast, reliable poem dedup
alter table public.articles
  add column if not exists normalized_title text;

update public.articles
set normalized_title = lower(regexp_replace(btrim(title), '\s+', ' ', 'g'))
where kind = 'poem'
  and normalized_title is null
  and title is not null;

create index if not exists idx_articles_poet_norm_title_lookup
  on public.articles (poet_id, normalized_title)
  where kind = 'poem' and poet_id is not null and normalized_title is not null;

-- 4. Allow `encyclopedia_import_jobs` to track separate domains cleanly
alter table public.encyclopedia_import_jobs
  drop constraint if exists encyclopedia_import_jobs_job_type_check;

alter table public.encyclopedia_import_jobs
  add constraint encyclopedia_import_jobs_job_type_check
  check (job_type in (
    'discover_import',
    'sync_refresh',
    'portrait_backfill',
    'link_reconcile',
    'poems_discover',
    'works_discover'
  ));

alter table public.encyclopedia_import_jobs
  drop constraint if exists encyclopedia_import_jobs_entity_type_check;

alter table public.encyclopedia_import_jobs
  add constraint encyclopedia_import_jobs_entity_type_check
  check (entity_type in ('poet', 'figure', 'poem', 'poet_work', 'figure_work', 'both'));

-- 5. Backfill discovery state ledger for ALREADY-PUBLISHED poets & figures so
--    periodic discovery skips them immediately on day one.
insert into public.encyclopedia_discovery_state (domain, item_key, external_ref, display_title, state, owner_id, last_checked_at)
select
  'poets',
  coalesce(nullif(btrim(normalized_name), ''), lower(regexp_replace(btrim(full_name), '\s+', ' ', 'g'))),
  source_ref,
  full_name,
  case
    when status = 'published' then 'published'
    when status = 'in_review' then 'needs_review'
    else 'draft'
  end,
  id,
  now()
from public.poets
where full_name is not null and btrim(full_name) <> ''
on conflict (domain, item_key) do nothing;

insert into public.encyclopedia_discovery_state (domain, item_key, external_ref, display_title, state, owner_id, last_checked_at)
select
  'figures',
  coalesce(nullif(btrim(normalized_name), ''), lower(regexp_replace(btrim(full_name), '\s+', ' ', 'g'))),
  source_ref,
  full_name,
  case
    when status = 'published' then 'published'
    when status = 'in_review' then 'needs_review'
    else 'draft'
  end,
  id,
  now()
from public.figures
where full_name is not null and btrim(full_name) <> ''
on conflict (domain, item_key) do nothing;

-- 6. Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
