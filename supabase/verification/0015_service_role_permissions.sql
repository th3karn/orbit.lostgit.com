-- Verification suite for Migration 0015: Exact least-privilege service_role grants.
-- Safe to run against disposable local/CI Supabase databases. Rolled back automatically.
begin;
do $$
declare
  v_rw_tables text[] := array[
    'github_connections',
    'github_installations',
    'github_installation_bindings',
    'github_repositories',
    'github_installation_repositories',
    'github_repository_branches',
    'github_repository_imports',
    'github_repository_analysis',
    'github_repository_dependencies',
    'github_sync_runs'
  ];
  v_append_tables text[] := array[
    'audit_logs',
    'github_integration_events'
  ];
  v_tbl text;
begin
  -- Verify append-only tables allow SELECT + INSERT to service_role and block anon.
  foreach v_tbl in array v_append_tables loop
    if not has_table_privilege('service_role', format('public.%I', v_tbl), 'SELECT')
       or not has_table_privilege('service_role', format('public.%I', v_tbl), 'INSERT') then
      raise exception 'service_role missing SELECT/INSERT on public.%', v_tbl;
    end if;
    if has_table_privilege('anon', format('public.%I', v_tbl), 'SELECT')
       or has_table_privilege('anon', format('public.%I', v_tbl), 'INSERT') then
      raise exception 'anon unexpectedly granted access on public.%', v_tbl;
    end if;
  end loop;

  -- Verify GitHub integration tables allow SELECT + INSERT + UPDATE to service_role and block anon.
  foreach v_tbl in array v_rw_tables loop
    if not has_table_privilege('service_role', format('public.%I', v_tbl), 'SELECT')
       or not has_table_privilege('service_role', format('public.%I', v_tbl), 'INSERT')
       or not has_table_privilege('service_role', format('public.%I', v_tbl), 'UPDATE') then
      raise exception 'service_role missing SELECT/INSERT/UPDATE on public.%', v_tbl;
    end if;
    if has_table_privilege('anon', format('public.%I', v_tbl), 'SELECT')
       or has_table_privilege('anon', format('public.%I', v_tbl), 'INSERT')
       or has_table_privilege('anon', format('public.%I', v_tbl), 'UPDATE') then
      raise exception 'anon unexpectedly granted access on public.%', v_tbl;
    end if;
  end loop;

  -- Ensure orbit_private remains completely inaccessible to anon/authenticated.
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'orbit_private'
      and c.relkind = 'r'
      and (
        has_table_privilege('anon', c.oid, 'SELECT')
        or has_table_privilege('authenticated', c.oid, 'SELECT')
      )
  ) then
    raise exception 'Unexpected client table grant detected inside orbit_private';
  end if;
end;
$$;
rollback;
