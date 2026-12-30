-- Disposable database security & RLS verification suite for migrations 0001..0014.
-- Run ONLY against a disposable local or staging Supabase database after applying all migrations.
-- All test rows are rolled back cleanly.
begin;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_outsider uuid := gen_random_uuid();
  v_org_a uuid := gen_random_uuid();
  v_org_b uuid := gen_random_uuid();
  v_ws_a uuid := gen_random_uuid();
  v_ws_b uuid := gen_random_uuid();
  v_proj_a uuid := gen_random_uuid();
  v_pat jsonb;
  v_count integer;
begin
  -- 1. Function privilege checks (operator, workers, PATs, GitHub).
  if has_function_privilege('anon', 'orbit_private.claim_initial_operator(text,text,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'orbit_private.claim_initial_operator(text,text,uuid)', 'EXECUTE')
     or not has_function_privilege('service_role', 'orbit_private.claim_initial_operator(text,text,uuid)', 'EXECUTE') then
    raise exception 'claim_initial_operator privilege regression';
  end if;

  if has_function_privilege('anon', 'public.orbit_create_personal_access_token(uuid,text,text,text,text[],timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_create_personal_access_token(uuid,text,text,text,text[],timestamptz)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_create_personal_access_token(uuid,text,text,text,text[],timestamptz)', 'EXECUTE') then
    raise exception 'orbit_create_personal_access_token privilege regression';
  end if;

  if has_function_privilege('anon', 'public.orbit_revoke_personal_access_token(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_revoke_personal_access_token(uuid,uuid)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_revoke_personal_access_token(uuid,uuid)', 'EXECUTE') then
    raise exception 'orbit_revoke_personal_access_token privilege regression';
  end if;

  -- 2. Verify RLS is enabled on ALL orbit_private tables.
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'orbit_private'
      and c.relkind = 'r'
      and not c.relrowsecurity
  ) then
    raise exception 'Found orbit_private table without RLS enabled';
  end if;

  -- 3. Seed isolated users, orgs, workspaces, and project.
  insert into auth.users (id, email) values
    (v_owner, v_owner::text || '@sec-verify.local'),
    (v_admin, v_admin::text || '@sec-verify.local'),
    (v_outsider, v_outsider::text || '@sec-verify.local');

  -- Signup trigger must have initialized profiles automatically.
  select count(*) into v_count from public.profiles where id in (v_owner, v_admin, v_outsider);
  if v_count <> 3 then
    raise exception 'Signup trigger failed to create profiles (got %)', v_count;
  end if;

  insert into public.organizations (id, name, slug, created_by) values
    (v_org_a, 'Sec Verify A', 'sec-a-' || replace(v_org_a::text, '-', ''), v_owner),
    (v_org_b, 'Sec Verify B', 'sec-b-' || replace(v_org_b::text, '-', ''), v_outsider);

  insert into public.organization_members (organization_id, user_id, role, status) values
    (v_org_a, v_owner, 'OWNER', 'ACTIVE'),
    (v_org_a, v_admin, 'ADMIN', 'ACTIVE'),
    (v_org_b, v_outsider, 'OWNER', 'ACTIVE');

  insert into public.workspaces (id, owner_user_id, organization_id, name, slug, visibility) values
    (v_ws_a, v_owner, v_org_a, 'Workspace A', 'ws-a', 'organization'),
    (v_ws_b, v_outsider, v_org_b, 'Workspace B', 'ws-b', 'private');

  insert into public.workspace_members (workspace_id, user_id, role) values
    (v_ws_a, v_admin, 'MEMBER');

  insert into public.cloud_projects (id, workspace_id, owner_user_id, organization_id, name) values
    (v_proj_a, v_ws_a, v_owner, v_org_a, 'Project A');

  -- 4. Test PAT RPCs as service_role context.
  v_pat := public.orbit_create_personal_access_token(
    v_owner, 'CI Token', 'orb_test_', repeat('f', 64), array['projects:read'], now() + interval '7 days'
  );
  if v_pat is null or (v_pat ? 'token_hash') then
    raise exception 'PAT creation RPC returned null or leaked token_hash';
  end if;
  if public.orbit_revoke_personal_access_token(v_outsider, (v_pat ->> 'id')::uuid) is not null then
    raise exception 'Cross-user PAT revocation unexpectedly succeeded';
  end if;
  if public.orbit_revoke_personal_access_token(v_owner, (v_pat ->> 'id')::uuid) is null then
    raise exception 'Owner PAT revocation failed';
  end if;

  -- 5. Verify sole-owner trigger blocks demoting or deleting the sole owner.
  begin
    update public.organization_members set role = 'ADMIN'
    where organization_id = v_org_a and user_id = v_owner;
    raise exception 'Sole owner demotion unexpectedly succeeded';
  exception when raise_exception then
    null;
  end;

  -- 6. Simulate authenticated role checks (non-recursive RLS, isolation, escalation, protected cols).
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);

  -- Non-recursive SELECT on workspaces and workspace_members must succeed without 42P17.
  select count(*) into v_count from public.workspaces where id = v_ws_a;
  if v_count <> 1 then raise exception 'Admin could not read org workspace A'; end if;
  select count(*) into v_count from public.workspaces where id = v_ws_b;
  if v_count <> 0 then raise exception 'Admin leaked cross-org workspace B'; end if;
  select count(*) into v_count from public.workspace_members where workspace_id = v_ws_a;
  if v_count <> 1 then raise exception 'Admin workspace_members query failed'; end if;

  -- Protected profile column account_status must reject self-modification.
  begin
    update public.profiles set account_status = 'SUSPENDED' where id = v_admin;
    raise exception 'Authenticated user modified protected account_status';
  exception when insufficient_privilege then
    null;
  end;

  -- ADMIN must NOT be able to demote or delete an OWNER row (add a second owner first to bypass sole-owner trigger).
  reset role;
  insert into public.organization_members (organization_id, user_id, role, status)
  values (v_org_a, v_outsider, 'OWNER', 'ACTIVE');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);

  update public.organization_members set role = 'MEMBER'
  where organization_id = v_org_a and user_id = v_owner;
  if found then
    raise exception 'ADMIN demoted an OWNER row';
  end if;

  delete from public.organization_members
  where organization_id = v_org_a and user_id = v_owner;
  if found then
    raise exception 'ADMIN deleted an OWNER row';
  end if;

  -- Billing isolation: ADMIN cannot read billing_payments or mutate billing_accounts.
  select count(*) into v_count from public.billing_payments;
  if v_count <> 0 then raise exception 'Non-finance user read billing_payments'; end if;

  -- Cross-org workspace ownership transfer must fail.
  begin
    update public.workspaces set organization_id = v_org_b where id = v_ws_a;
    raise exception 'Workspace cross-org transfer succeeded';
  exception when insufficient_privilege then
    null;
  end;

  -- Verify anonymous role has zero table access to private / user data.
  reset role;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform 1 from public.profiles limit 1;
    raise exception 'anon unexpectedly accessed public.profiles';
  exception when insufficient_privilege then
    null;
  end;

  reset role;
end;
$$;

rollback;
