-- 012_founder_exclusive_systems.sql
-- Hardens database-level Row Level Security (RLS) so that all AI, Newsroom,
-- Global Media Library, and Editorial Production Studio settings/logs are
-- strictly exclusive to public.is_founder() while preserving existing
-- magazine permissions for editor_in_chief, editor, contributor, and readers.

-- 1. Tighten site_settings policies:
--    - Founder-exclusive keys (AI vaults, Newsroom internals, Editorial Studio,
--      Founder media library, image generation config) are readable & writable
--      ONLY by public.is_founder().
--    - Existing magazine keys (general, seo, pages, social, contact,
--      homepage_media, site_control, etc.) keep their exact previous access.

drop policy if exists "site_settings_select_all" on public.site_settings;
drop policy if exists "site_settings_write_admin" on public.site_settings;
drop policy if exists "site_settings_select_scoped" on public.site_settings;
drop policy if exists "site_settings_write_scoped" on public.site_settings;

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
    'editorial_studio_schedules_v1'
  )
  or coalesce(p_key, '') like 'ai_%'
  or coalesce(p_key, '') like 'news_%'
  or coalesce(p_key, '') like 'editorial_studio_%'
  or coalesce(p_key, '') like 'founder_media_%';
$$;

create policy "site_settings_select_scoped"
  on public.site_settings for select
  using (
    (not public.is_founder_exclusive_setting_key(key))
    or public.is_founder()
  );

create policy "site_settings_write_scoped"
  on public.site_settings for all
  using (
    (public.is_founder_exclusive_setting_key(key) and public.is_founder())
    or ((not public.is_founder_exclusive_setting_key(key)) and public.is_admin())
  )
  with check (
    (public.is_founder_exclusive_setting_key(key) and public.is_founder())
    or ((not public.is_founder_exclusive_setting_key(key)) and public.is_admin())
  );

-- 2. Tighten audit_logs visibility for founder-exclusive encrypted vaults & studio logs:
--    - Regular admins (editor_in_chief) keep viewing all magazine audit logs.
--    - Only public.is_founder() can view/modify AI vault, newsroom, media studio,
--      or editorial production audit records.

drop policy if exists "audit_logs_select_admin" on public.audit_logs;
drop policy if exists "audit_logs_select_scoped" on public.audit_logs;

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
    'image_generation'
  )
  or coalesce(p_action, '') like 'ai_%'
  or coalesce(p_action, '') like 'news_%'
  or coalesce(p_action, '') like 'editorial_studio_%';
$$;

create policy "audit_logs_select_scoped"
  on public.audit_logs for select
  using (
    (public.is_founder_exclusive_audit_entity(entity_type, action) and public.is_founder())
    or ((not public.is_founder_exclusive_audit_entity(entity_type, action)) and public.is_admin())
  );

-- 3. Explicit defense-in-depth note:
--    user_roles write policies already require public.is_founder() in 003_rls_policies.sql
--    preventing self-escalation by any editor, editor_in_chief, contributor, or reader.
