-- =============================================================================
-- ALMASAHA — SQL MIGRATION PROPOSAL (DO NOT EXECUTE WITHOUT EXPLICIT APPROVAL)
-- File: supabase/proposals/011_writer_workflow_and_poet_name_proposal.sql
--
-- Purpose:
--   1. Reconcile repository migration history (007 & 008) with the CONFIRMED
--      live Supabase RPC signature:
--        public.grant_writer_from_submission(target_submission_id uuid) -> uuid
--      (Migrations 007 and 008 defined a 2-arg signature returning jsonb, which
--       caused PGRST202 until the client was aligned to 1 argument.)
--   2. Optionally add a dedicated nullable `poet_name` column on `public.articles`
--      so external / historical poets (e.g. مظفر النواب، بدر شاكر السياب) can be
--      stored in a first-class column instead of inside `articles.subtitle`.
--      (Until approved, the application stores manual poet names safely inside
--       `articles.subtitle` as `الشاعر: <name>` with zero DB schema changes.)
--   3. Keep `authors` strictly separated from manual poem attribution, and ensure
--      `authors(user_id)` uniqueness prevents duplicate author profiles on retries.
--
-- Status: PROPOSAL ONLY — NOT EXECUTED AGAINST LIVE SUPABASE.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- SECTION A: Dedicated nullable `poet_name` column on `public.articles`
-- (Safe additive change; existing rows remain NULL and keep working via subtitle.)
-- -----------------------------------------------------------------------------
alter table public.articles
  add column if not exists poet_name text;

comment on column public.articles.poet_name is
  'Optional free-text poet attribution for poems (external/historical/manual poets without a linked authors account). Separate from author_id.';

-- Optional backfill from existing structured poem subtitles (`الشاعر: <name>`)
-- Run only if you want existing manual poet names copied into the new column:
/*
update public.articles
set poet_name = btrim(
  substring(subtitle from 'الشاعر:\s*([^·]+)')
)
where kind = 'poem'
  and poet_name is null
  and subtitle like '%الشاعر:%'
  and btrim(coalesce(substring(subtitle from 'الشاعر:\s*([^·]+)'), '')) <> '';
*/

-- -----------------------------------------------------------------------------
-- SECTION B: Reconcile `grant_writer_from_submission` permissions & uniqueness
-- -----------------------------------------------------------------------------
-- Confirmed live finding:
--   public.grant_writer_from_submission(target_submission_id uuid) returns uuid
--   SECURITY DEFINER, search_path = public, auth, pg_temp
--   Checks public.is_admin(), FOR UPDATE lock on submission, requires approved
--   status and application_type = 'writer', matches registered user by email,
--   checks applicant_user_id consistency, grants 'contributor' without overwriting
--   higher roles, inserts/reuses author via ON CONFLICT (user_id), links
--   applicant_user_id & linked_author_id back to submissions.
--
-- Note: Verify in live DB whether a 2-arg overload still exists before dropping.
-- Read-only inspection query (safe to run manually in SQL Editor):
/*
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_args,
  pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'grant_writer_from_submission';
*/

-- Ensure execute grant targets the confirmed 1-argument live signature:
revoke all on function public.grant_writer_from_submission(uuid) from public;
grant execute on function public.grant_writer_from_submission(uuid) to authenticated;

-- Optional: atomic check index verifying authors.user_id uniqueness (if not already present)
-- Run read-only inspection first before creating any index:
/*
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'authors';
*/

-- Refresh PostgREST schema cache after any approved DDL change:
notify pgrst, 'reload schema';

-- -----------------------------------------------------------------------------
-- SECTION C: Minimal update to `public.handle_new_user()` for signup username
-- (Supports email-confirmation signups where `profiles.username` cannot be
--  written by the client until the user verifies their email.)
--
-- Existing constraint confirmed in 001_schema.sql:
--   username text unique check (
--     username is null or (char_length(username) between 3 and 32 and username ~ '^[a-zA-Z0-9_.-]+$')
--   )
--
-- Behavior:
--   - Reads `new.raw_user_meta_data ->> 'username'`, trims & lowercases it.
--   - Accepts it ONLY if length is 3..32, matches `^[a-zA-Z0-9_.-]+$`, and is
--     not already taken in `public.profiles`.
--   - Falls back cleanly to NULL on missing, invalid, or colliding values so
--     user registration is never blocked by a username conflict or Google OAuth.
-- -----------------------------------------------------------------------------
/*
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_name text;
  candidate_username text;
begin
  base_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'member'), '@', 1)
  );

  candidate_username := lower(nullif(trim(new.raw_user_meta_data ->> 'username'), ''));
  if candidate_username is not null then
    if char_length(candidate_username) < 3
       or char_length(candidate_username) > 32
       or candidate_username !~ '^[a-zA-Z0-9_.-]+$'
       or exists (select 1 from public.profiles p where lower(p.username) = candidate_username) then
      candidate_username := null;
    end if;
  end if;

  begin
    insert into public.profiles (id, full_name, username, avatar_url)
    values (
      new.id,
      base_name,
      candidate_username,
      new.raw_user_meta_data ->> 'avatar_url'
    )
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, full_name, username, avatar_url)
    values (
      new.id,
      base_name,
      null,
      new.raw_user_meta_data ->> 'avatar_url'
    )
    on conflict (id) do nothing;
  end;

  insert into public.user_roles (user_id, role)
  values (new.id, 'reader')
  on conflict (user_id) do nothing;

  insert into public.reading_lists (user_id, name, description)
  values (new.id, 'قائمة القراءة', 'القائمة الافتراضية للمواد المحفوظة للقراءة لاحقاً')
  on conflict do nothing;

  return new;
end;
$$;
*/

