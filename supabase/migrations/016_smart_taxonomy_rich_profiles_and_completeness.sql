-- =============================================================================
-- ALMASAHA | Migration 016 — Smart 11-Category Taxonomy, Rich Encyclopedic
-- Profiles, Structured Timelines, Poem Themes, & Completeness Tracking
-- =============================================================================
-- Strictly additive & non-destructive. Reuses existing `public.figures`,
-- `public.poets`, `public.encyclopedia_works`, and `public.articles`.
-- Does NOT drop, rename, or overwrite any existing rows or published statuses.
-- Does NOT re-introduce any cross-linking between poets and figures.
-- =============================================================================

-- 1. Extend `public.figures` with smart taxonomy & rich 25-field profile columns
alter table public.figures
  add column if not exists original_name text not null default '',
  add column if not exists primary_category text not null default 'misc',
  add column if not exists subcategories text[] not null default '{}',
  add column if not exists classification_status text not null default 'needs_review',
  add column if not exists classification_reason text not null default '',
  add column if not exists identity_reviewed boolean not null default false,
  add column if not exists death_place text not null default '',
  add column if not exists education text not null default '',
  add column if not exists positions jsonb not null default '[]'::jsonb,
  add column if not exists ideas_theories text[] not null default '{}',
  add column if not exists notable_events text[] not null default '{}',
  add column if not exists timeline jsonb not null default '[]'::jsonb,
  add column if not exists completeness_score integer not null default 0,
  add column if not exists missing_fields text[] not null default '{}',
  add column if not exists last_enriched_at timestamptz;

-- Safe check constraints (added only if absent)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_figures_classification_status'
  ) then
    alter table public.figures
      add constraint chk_figures_classification_status
      check (classification_status in ('verified', 'needs_review', 'misc_fallback'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'chk_figures_completeness_range'
  ) then
    alter table public.figures
      add constraint chk_figures_completeness_range
      check (completeness_score >= 0 and completeness_score <= 100);
  end if;
end $$;

create index if not exists idx_figures_primary_category_status
  on public.figures (primary_category, status);

create index if not exists idx_figures_subcategories_gin
  on public.figures using gin (subcategories);

create index if not exists idx_figures_completeness_status
  on public.figures (status, completeness_score);

-- Backfill `primary_category` safely from existing `categories[1]` (excluding poetry)
update public.figures
set primary_category = case
  when 'politics' = any(categories) or 'leadership' = any(categories) then 'politics'
  when 'literature' = any(categories) then 'literature'
  when 'philosophy' = any(categories) then 'philosophy'
  when 'science' = any(categories) then 'science'
  when 'history' = any(categories) or 'historian' = any(categories) then 'history'
  when 'arts' = any(categories) or 'cinema' = any(categories) then 'arts'
  when 'journalism' = any(categories) then 'media'
  when 'culture' = any(categories) then 'arts'
  else 'misc'
end
where primary_category = 'misc'
  and array_length(categories, 1) > 0;

-- 2. Extend `public.poets` with rich literary profile & completeness columns
alter table public.poets
  add column if not exists literary_name text not null default '',
  add column if not exists birth_place text not null default '',
  add column if not exists death_place text not null default '',
  add column if not exists early_life text not null default '',
  add column if not exists education text not null default '',
  add column if not exists social_literary_life text not null default '',
  add column if not exists poetic_beginnings text not null default '',
  add column if not exists development_stages text not null default '',
  add column if not exists style_characteristics text not null default '',
  add column if not exists themes_covered text[] not null default '{}',
  add column if not exists literary_status text not null default '',
  add column if not exists era_context text not null default '',
  add column if not exists milestones text[] not null default '{}',
  add column if not exists timeline jsonb not null default '[]'::jsonb,
  add column if not exists identity_reviewed boolean not null default false,
  add column if not exists completeness_score integer not null default 0,
  add column if not exists missing_fields text[] not null default '{}',
  add column if not exists last_enriched_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_poets_completeness_range'
  ) then
    alter table public.poets
      add constraint chk_poets_completeness_range
      check (completeness_score >= 0 and completeness_score <= 100);
  end if;
end $$;

create index if not exists idx_poets_completeness_status
  on public.poets (status, completeness_score);

-- 3. Extend `public.encyclopedia_works` with availability & theme metadata
alter table public.encyclopedia_works
  add column if not exists availability_status text not null default 'metadata_only',
  add column if not exists themes text[] not null default '{}',
  add column if not exists details_extended text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_works_availability_status'
  ) then
    alter table public.encyclopedia_works
      add constraint chk_works_availability_status
      check (availability_status in ('full_text_available', 'excerpt_only', 'metadata_only', 'needs_review'));
  end if;
end $$;

-- 4. Extend `public.articles` (poems) with optional diwan/collection link & theme
alter table public.articles
  add column if not exists poem_theme text,
  add column if not exists poem_style text,
  add column if not exists diwan_work_id uuid references public.encyclopedia_works(id) on delete set null;

create index if not exists idx_articles_poem_theme
  on public.articles (poem_theme)
  where kind = 'poem' and poem_theme is not null;

create index if not exists idx_articles_diwan_work_id
  on public.articles (diwan_work_id)
  where kind = 'poem' and diwan_work_id is not null;

-- 5. Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
