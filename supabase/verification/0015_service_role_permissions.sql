-- Verification suite for Migrations 0015 & 0018:
-- Exact least-privilege service_role grants + zero anon/PUBLIC privileges on audit_logs and GitHub tables.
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
    'github_sync_runs',
    'github_user_repository_access'
  ];
  v_append_tables text[] := array[
    'audit_logs',
    'github_integration_events'
  ];
  v_all_privs text[] := array[
    'SELECT',
    'INSERT',
    'UPDATE',
    'DELETE',
    'TRUNCATE',
    'REFERENCES',
    'TRIGGER'
  ];
  v_tbl text;
  v_priv text;
  v_rls boolean;
begin
  -- Verify append-only tables allow SELECT + INSERT to service_role, SELECT to authenticated,
  -- RLS enabled, and ZERO privileges to anon or PUBLIC.
  foreach v_tbl in array v_append_tables loop
    select c.relrowsecurity into v_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = v_tbl;

    if v_rls is distinct from true then
      raise exception 'RLS is not enabled on public.%', v_tbl;
    end if;

    if not has_table_privilege('service_role', format('public.%I', v_tbl), 'SELECT')
       or not has_table_privilege('service_role', format('public.%I', v_tbl), 'INSERT') then
      raise exception 'service_role missing SELECT/INSERT on public.%', v_tbl;
    end if;

    if not has_table_privilege('authenticated', format('public.%I', v_tbl), 'SELECT') then
      raise exception 'authenticated missing SELECT on public.%', v_tbl;
    end if;

    foreach v_priv in array v_all_privs loop
      if has_table_privilege('anon', format('public.%I', v_tbl), v_priv) then
        raise exception 'anon unexpectedly granted % on public.%', v_priv, v_tbl;
      end if;
    end loop;

    if exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
      where n.nspname = 'public'
        and c.relname = v_tbl
        and a.grantee = 0
    ) then
      raise exception 'PUBLIC unexpectedly granted table privilege on public.%', v_tbl;
    end if;
  end loop;

  -- Verify GitHub integration tables allow SELECT + INSERT + UPDATE to service_role,
  -- SELECT to authenticated, RLS enabled, and ZERO privileges to anon or PUBLIC.
  foreach v_tbl in array v_rw_tables loop
    select c.relrowsecurity into v_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = v_tbl;

    if v_rls is distinct from true then
      raise exception 'RLS is not enabled on public.%', v_tbl;
    end if;

    if not has_table_privilege('service_role', format('public.%I', v_tbl), 'SELECT')
       or not has_table_privilege('service_role', format('public.%I', v_tbl), 'INSERT')
       or not has_table_privilege('service_role', format('public.%I', v_tbl), 'UPDATE') then
      raise exception 'service_role missing SELECT/INSERT/UPDATE on public.%', v_tbl;
    end if;

    if not has_table_privilege('authenticated', format('public.%I', v_tbl), 'SELECT') then
      raise exception 'authenticated missing SELECT on public.%', v_tbl;
    end if;

    foreach v_priv in array v_all_privs loop
      if has_table_privilege('anon', format('public.%I', v_tbl), v_priv) then
        raise exception 'anon unexpectedly granted % on public.%', v_priv, v_tbl;
      end if;
    end loop;

    if exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
      where n.nspname = 'public'
        and c.relname = v_tbl
        and a.grantee = 0
    ) then
      raise exception 'PUBLIC unexpectedly granted table privilege on public.%', v_tbl;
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
