-- Orbit Production Read-Only Database Audit (0001..0014)
-- SAFE FOR PRODUCTION: Contains ONLY read-only SELECT statements. Zero writes, zero DDL, zero locks.
-- Paste into Supabase SQL Editor and compare output against docs/recovery/PHASE-03-REPORT.md.

-- 1. All tables in public & orbit_private + RLS status (expect relrowsecurity = true on ALL)
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'orbit_private')
  and c.relkind = 'r'
order by n.nspname, c.relname;

-- 2. Views (expect personal_access_tokens_public with security_invoker=true)
select
  table_schema,
  table_name,
  (select array_to_string(c.reloptions, ',')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = v.table_schema and c.relname = v.table_name) as reloptions
from information_schema.views v
where table_schema in ('public', 'orbit_private')
order by table_schema, table_name;

-- 3. Enums (expect orbit_role and membership_status)
select
  n.nspname as schema_name,
  t.typname as enum_name,
  array_agg(e.enumlabel order by e.enumsortorder) as labels
from pg_type t
join pg_namespace n on n.oid = t.typnamespace
join pg_enum e on e.enumtypid = t.oid
where n.nspname = 'public'
group by n.nspname, t.typname
order by t.typname;

-- 4. Key indexes (incl. personal GitHub binding dedup index from 0014)
select schemaname, tablename, indexname
from pg_indexes
where schemaname in ('public', 'orbit_private')
  and indexname in (
    'idx_gh_bindings_personal_unique',
    'idx_gh_jobs_active_dedup',
    'idx_workspaces_owner_slug',
    'idx_workspaces_org_slug',
    'idx_billing_customer_unique'
  )
order by schemaname, tablename, indexname;

-- 5. Key security & lifecycle triggers
select
  event_object_schema as schema_name,
  event_object_table as table_name,
  trigger_name,
  action_timing,
  string_agg(event_manipulation, ',' order by event_manipulation) as events
from information_schema.triggers
where (event_object_schema = 'auth' and event_object_table = 'users' and trigger_name = 'on_auth_user_created')
   or trigger_name in (
     'trg_prevent_sole_owner_removal',
     'trg_guard_profile_protected_columns',
     'trg_guard_notification_update',
     'trg_guard_org_invitation_update',
     'trg_guard_workspace_ownership',
     'trg_guard_cloud_project_ownership'
   )
group by event_object_schema, event_object_table, trigger_name, action_timing
order by schema_name, table_name, trigger_name;

-- 6. Storage buckets (expect all three private: public = false)
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by id;

-- 7. Security policies on workspaces, workspace_members, organization_members, profiles, storage.objects
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in (
    'profiles', 'organization_members', 'workspaces', 'workspace_members',
    'cloud_projects', 'billing_accounts', 'organization_subscriptions', 'account_export_requests'
  ))
  or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

-- 8. SECURITY DEFINER functions: confirm search_path="" AND exact execute privileges
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as args,
  p.prosecdef as security_definer,
  coalesce(array_to_string(p.proconfig, ', '), 'MISSING') as proconfig,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'orbit_private')
  and p.prosecdef = true
order by n.nspname, p.proname;

-- 9. Supabase migration history check (likely empty after manual SQL Editor run)
select to_regclass('supabase_migrations.schema_migrations') as migration_history_table;
-- If non-NULL, run separately:
-- select version, name from supabase_migrations.schema_migrations order by version;

-- 10. auth.users backfill completeness counts (no PII exposed)
select
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.user_preferences) as user_preferences,
  (select count(*) from public.notification_preferences) as notification_preferences,
  (select count(*) from public.sync_preferences) as sync_preferences;

-- 11. Per-user missing-record consistency check (no emails, no PII)
select
  count(*) as total_auth_users,
  count(*) filter (where p.id is null) as missing_profiles,
  count(*) filter (where up.user_id is null) as missing_user_preferences,
  count(*) filter (where np.user_id is null) as missing_notification_preferences,
  count(*) filter (where sp.user_id is null) as missing_sync_preferences
from auth.users u
left join public.profiles p on p.id = u.id
left join public.user_preferences up on up.user_id = u.id
left join public.notification_preferences np on np.user_id = u.id
left join public.sync_preferences sp on sp.user_id = u.id;

-- 12. Schema privileges check: confirm anon/authenticated have NO table/function grants in orbit_private
select
  n.nspname as schema_name,
  c.relname as object_name,
  c.relkind as object_kind,
  has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
  has_table_privilege('authenticated', c.oid, 'SELECT') as auth_select
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'orbit_private'
  and c.relkind in ('r', 'v', 'm', 'p')
  and (
    has_table_privilege('anon', c.oid, 'SELECT')
    or has_table_privilege('authenticated', c.oid, 'SELECT')
    or has_table_privilege('anon', c.oid, 'INSERT')
    or has_table_privilege('authenticated', c.oid, 'INSERT')
  )
order by c.relname;

-- 13. GitHub sync queue health summary (no payloads, no secrets)
select
  state,
  count(*) as job_count,
  count(*) filter (where state in ('CLAIMED', 'RUNNING') and lease_expires_at < now()) as expired_leases,
  min(run_after) as oldest_run_after
from orbit_private.github_sync_jobs
group by state
order by state;

-- 14. Check whether core GitHub tables and webhook delivery log exist and are RLS-protected
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  (select count(*) from information_schema.columns col
   where col.table_schema = n.nspname and col.table_name = c.relname) as column_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname like 'github_%')
   or (n.nspname = 'orbit_private' and c.relname like 'github_%')
order by n.nspname, c.relname;

-- 15. Verify orbit_private.claim_github_sync_jobs execute privileges (expected Gap check)
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as args,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'orbit_private'
  and p.proname = 'claim_github_sync_jobs';
