-- =============================================================================
-- ALMASAHA | Migration 017 — Autonomous Discovery Scheduler, Durable Run
-- Checkpoints, Explicit 8-Stage Review Workflow & Hard Zero-Auto-Publish Guard
-- =============================================================================
-- Strictly additive & non-destructive. Reuses existing `public.poets`,
-- `public.figures`, `public.encyclopedia_works`, `public.articles`,
-- `public.encyclopedia_discovery_state`, and `public.encyclopedia_import_jobs`.
-- Does NOT drop, rename, overwrite, or delete any existing rows or published
-- items. Does NOT touch Newsroom tables, `NEWS_LOCK`, or Poets/Figures separation.
-- =============================================================================

-- 1. Review workflow columns on `public.poets`, `public.figures`, `public.encyclopedia_works`
--    8 explicit stages:
--      discovered | enriching | ready_for_review | needs_completion |
--      needs_verification | approved | published_by_admin | rejected

alter table public.poets
  add column if not exists review_stage text not null default 'needs_completion',
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists published_by uuid references auth.users(id) on delete set null,
  add column if not exists published_at timestamptz,
  add column if not exists rejection_reason text not null default '',
  add column if not exists is_duplicate_flagged boolean not null default false,
  add column if not exists duplicate_of_id uuid,
  add column if not exists discovered_by_engine text;

alter table public.figures
  add column if not exists review_stage text not null default 'needs_completion',
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists published_by uuid references auth.users(id) on delete set null,
  add column if not exists published_at timestamptz,
  add column if not exists rejection_reason text not null default '',
  add column if not exists is_duplicate_flagged boolean not null default false,
  add column if not exists duplicate_of_id uuid,
  add column if not exists discovered_by_engine text;

alter table public.encyclopedia_works
  add column if not exists review_stage text not null default 'needs_completion',
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists published_by uuid references auth.users(id) on delete set null,
  add column if not exists published_at timestamptz,
  add column if not exists rejection_reason text not null default '',
  add column if not exists is_duplicate_flagged boolean not null default false,
  add column if not exists duplicate_of_id uuid,
  add column if not exists discovered_by_engine text;

-- Poems in `public.articles` (additive columns — existing articles untouched)
alter table public.articles
  add column if not exists review_stage text,
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists rejection_reason text not null default '',
  add column if not exists is_duplicate_flagged boolean not null default false,
  add column if not exists duplicate_of_id uuid,
  add column if not exists discovered_by_engine text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_poets_review_stage') then
    alter table public.poets add constraint chk_poets_review_stage check (
      review_stage in (
        'discovered', 'enriching', 'ready_for_review', 'needs_completion',
        'needs_verification', 'approved', 'published_by_admin', 'rejected'
      )
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_figures_review_stage') then
    alter table public.figures add constraint chk_figures_review_stage check (
      review_stage in (
        'discovered', 'enriching', 'ready_for_review', 'needs_completion',
        'needs_verification', 'approved', 'published_by_admin', 'rejected'
      )
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_works_review_stage') then
    alter table public.encyclopedia_works add constraint chk_works_review_stage check (
      review_stage in (
        'discovered', 'enriching', 'ready_for_review', 'needs_completion',
        'needs_verification', 'approved', 'published_by_admin', 'rejected'
      )
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_articles_review_stage') then
    alter table public.articles add constraint chk_articles_review_stage check (
      review_stage is null or review_stage in (
        'discovered', 'enriching', 'ready_for_review', 'needs_completion',
        'needs_verification', 'approved', 'published_by_admin', 'rejected'
      )
    );
  end if;
end $$;

-- Safe backfill preserving every existing published item
update public.poets
set review_stage = case
  when status = 'published' then 'published_by_admin'
  when status = 'in_review' then 'ready_for_review'
  when status = 'archived' then 'rejected'
  else 'needs_completion'
end
where review_stage = 'needs_completion' and status <> 'draft';

update public.figures
set review_stage = case
  when status = 'published' then 'published_by_admin'
  when status = 'in_review' then 'ready_for_review'
  when status = 'archived' then 'rejected'
  else 'needs_completion'
end
where review_stage = 'needs_completion' and status <> 'draft';

update public.encyclopedia_works
set review_stage = case
  when status = 'published' then 'published_by_admin'
  when status = 'in_review' then 'ready_for_review'
  when status = 'archived' then 'rejected'
  else 'needs_completion'
end
where review_stage = 'needs_completion' and status <> 'draft';

update public.articles
set review_stage = case
  when status = 'published' then 'published_by_admin'
  when status = 'in_review' then 'ready_for_review'
  when status = 'archived' then 'rejected'
  else 'needs_completion'
end
where kind = 'poem' and review_stage is null;

create index if not exists idx_poets_review_stage on public.poets (review_stage, updated_at desc);
create index if not exists idx_figures_review_stage on public.figures (review_stage, updated_at desc);
create index if not exists idx_works_review_stage on public.encyclopedia_works (owner_type, review_stage, updated_at desc);
create index if not exists idx_articles_poem_review_stage on public.articles (review_stage, updated_at desc) where kind = 'poem';

-- 2. Database-level Hard Zero-Auto-Publish Guard
--    Any row tagged as coming from an automated discovery engine cannot be
--    inserted directly with status='published' unless an explicit admin approval
--    timestamp (`approved_at`) and reviewer (`approved_by` / `published_by`) are set.
create or replace function public.enforce_discovery_no_auto_publish()
returns trigger
language plpgsql
as $$
begin
  if new.discovered_by_engine is not null
     and new.status = 'published'
     and (new.approved_at is null or new.review_stage not in ('approved', 'published_by_admin'))
  then
    new.status := 'in_review';
    if new.review_stage = 'published_by_admin' then
      new.review_stage := 'ready_for_review';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_poets_no_auto_publish on public.poets;
create trigger trg_poets_no_auto_publish
  before insert or update on public.poets
  for each row execute function public.enforce_discovery_no_auto_publish();

drop trigger if exists trg_figures_no_auto_publish on public.figures;
create trigger trg_figures_no_auto_publish
  before insert or update on public.figures
  for each row execute function public.enforce_discovery_no_auto_publish();

drop trigger if exists trg_works_no_auto_publish on public.encyclopedia_works;
create trigger trg_works_no_auto_publish
  before insert or update on public.encyclopedia_works
  for each row execute function public.enforce_discovery_no_auto_publish();

-- 3. Engine Schedules & Master Switch Configuration Table
create table if not exists public.encyclopedia_engine_configs (
  engine_id text primary key check (engine_id in (
    'master',
    'poets_discovery',
    'figures_discovery',
    'poems_discovery',
    'diwans_books_discovery',
    'works_discovery',
    'profile_enrichment_images'
  )),
  enabled boolean not null default false,
  schedule_preset text not null default 'daily'
    check (schedule_preset in ('daily', 'every_n_days', 'weekly', 'custom')),
  interval_hours integer not null default 24
    check (interval_hours >= 1 and interval_hours <= 720),
  cron_expression text not null default '0 3 * * *',
  target_results integer not null default 12
    check (target_results >= 1 and target_results <= 100),
  batch_size integer not null default 4
    check (batch_size >= 1 and batch_size <= 25),
  enabled_sources text[] not null default '{}',
  refresh_completed boolean not null default false,

  -- Scheduling & concurrency lease lock (prevents duplicate overlapping runs)
  last_run_at timestamptz,
  next_run_at timestamptz,
  last_status text not null default 'idle'
    check (last_status in ('idle', 'running', 'paused', 'completed', 'failed', 'skipped')),
  last_error text,
  total_runs integer not null default 0,
  total_discovered integer not null default 0,
  total_duplicates_skipped integer not null default 0,

  locked_by text,
  locked_at timestamptz,
  lock_expires_at timestamptz,

  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.encyclopedia_engine_configs enable row level security;

drop policy if exists "Staff can view engine configs" on public.encyclopedia_engine_configs;
create policy "Staff can view engine configs"
  on public.encyclopedia_engine_configs
  for select
  using (auth.uid() is not null and public.is_staff());

drop policy if exists "Admins can manage engine configs" on public.encyclopedia_engine_configs;
create policy "Admins can manage engine configs"
  on public.encyclopedia_engine_configs
  for all
  using (auth.uid() is not null and public.is_admin_or_founder())
  with check (auth.uid() is not null and public.is_admin_or_founder());

grant select, insert, update, delete on public.encyclopedia_engine_configs to authenticated;

drop trigger if exists trg_encyclopedia_engine_configs_updated_at on public.encyclopedia_engine_configs;
create trigger trg_encyclopedia_engine_configs_updated_at
  before update on public.encyclopedia_engine_configs
  for each row execute function public.set_updated_at();

-- Seed master + 6 independent engines safely (all disabled by default until admin enables them)
insert into public.encyclopedia_engine_configs (
  engine_id, enabled, schedule_preset, interval_hours, cron_expression,
  target_results, batch_size, enabled_sources, refresh_completed
) values
  ('master', false, 'daily', 24, '*/15 * * * *', 12, 4, '{}', false),
  ('poets_discovery', false, 'daily', 24, '0 2 * * *', 10, 4, array['wikidata','wikipedia_ar','wikipedia_en','wikisource_ar'], false),
  ('figures_discovery', false, 'daily', 24, '0 3 * * *', 12, 4, array['wikidata','wikipedia_ar','wikipedia_en'], false),
  ('poems_discovery', false, 'daily', 24, '0 4 * * *', 12, 4, array['wikisource_ar','poetrydb','internet_archive'], false),
  ('diwans_books_discovery', false, 'every_n_days', 48, '0 5 */2 * *', 12, 4, array['wikidata','openlibrary','internet_archive'], false),
  ('works_discovery', false, 'every_n_days', 72, '0 6 */3 * *', 12, 4, array['wikidata','openlibrary','internet_archive'], false),
  ('profile_enrichment_images', false, 'daily', 24, '30 3 * * *', 10, 3, array['wikidata','wikipedia_ar','wikipedia_en','wikimedia_commons'], false)
on conflict (engine_id) do nothing;

-- 4. Durable Autonomous Discovery Run Log & Resume Checkpoint Table
create table if not exists public.encyclopedia_discovery_runs (
  id uuid primary key default gen_random_uuid(),
  engine_id text not null references public.encyclopedia_engine_configs(engine_id) on delete cascade,
  trigger_type text not null default 'cron'
    check (trigger_type in ('cron', 'manual', 'resume')),
  status text not null default 'running'
    check (status in ('queued', 'running', 'paused', 'completed', 'failed', 'cancelled')),
  target_results integer not null default 10,
  batch_size integer not null default 4,
  cursor integer not null default 0,

  -- Counters
  discovered_count integer not null default 0,
  enriching_count integer not null default 0,
  ready_for_review_count integer not null default 0,
  needs_verification_count integer not null default 0,
  duplicates_skipped_count integer not null default 0,
  images_attached_count integer not null default 0,
  failed_count integer not null default 0,

  -- Resume queue & diagnostics (internal staff-only)
  pending_queue jsonb not null default '[]'::jsonb,
  error_log jsonb not null default '[]'::jsonb,
  summary_note text not null default '',
  error_message text,
  run_lock_token text,

  started_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  completed_at timestamptz,
  triggered_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_enc_runs_engine_status
  on public.encyclopedia_discovery_runs (engine_id, status, started_at desc);

create index if not exists idx_enc_runs_status_created
  on public.encyclopedia_discovery_runs (status, created_at desc);

alter table public.encyclopedia_discovery_runs enable row level security;

drop policy if exists "Staff can view discovery runs" on public.encyclopedia_discovery_runs;
create policy "Staff can view discovery runs"
  on public.encyclopedia_discovery_runs
  for select
  using (auth.uid() is not null and public.is_staff());

drop policy if exists "Staff can manage discovery runs" on public.encyclopedia_discovery_runs;
create policy "Staff can manage discovery runs"
  on public.encyclopedia_discovery_runs
  for all
  using (auth.uid() is not null and public.is_staff())
  with check (auth.uid() is not null and public.is_staff());

grant select, insert, update, delete on public.encyclopedia_discovery_runs to authenticated;

drop trigger if exists trg_enc_runs_updated_at on public.encyclopedia_discovery_runs;
create trigger trg_enc_runs_updated_at
  before update on public.encyclopedia_discovery_runs
  for each row execute function public.set_updated_at();

-- 5. Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
