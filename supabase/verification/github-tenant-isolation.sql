-- Disposable database GitHub repository-level authorization, encrypted credentials,
-- active webhook deduplication, and fenced worker RPC verification.
-- Run ONLY against disposable local/CI Supabase databases. All rows are rolled back.
begin;
do $$
declare
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_org_a uuid := gen_random_uuid();
  v_conn_a uuid := gen_random_uuid();
  v_inst_a uuid := gen_random_uuid();
  v_repo_priv uuid := gen_random_uuid();
  v_repo_pub uuid := gen_random_uuid();
  v_cred jsonb;
  v_jobs jsonb;
  v_job_id uuid;
  v_ok boolean;
  v_cnt integer;
  v_res text;
begin
  -- 1. Privilege checks for 0016 & 0017 RPCs (service_role only).
  if has_function_privilege('anon', 'public.orbit_github_upsert_credential(uuid,uuid,text,text,text,timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_upsert_credential(uuid,uuid,text,text,text,timestamptz)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_upsert_credential(uuid,uuid,text,text,text,timestamptz)', 'EXECUTE') then
    raise exception 'orbit_github_upsert_credential privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_claim_sync_jobs(text,integer,integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_claim_sync_jobs(text,integer,integer)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_claim_sync_jobs(text,integer,integer)', 'EXECUTE') then
    raise exception 'orbit_github_claim_sync_jobs privilege regression';
  end if;

  -- 2. Seed isolated users, org, connection, installation, and repos.
  insert into auth.users (id, email) values
    (v_user_a, v_user_a::text || '@gh.local'),
    (v_user_b, v_user_b::text || '@gh.local');

  insert into public.organizations (id, name, slug, created_by)
  values (v_org_a, 'GH Org A', 'gh-a-' || replace(v_org_a::text, '-', ''), v_user_a);

  insert into public.organization_members (organization_id, user_id, role, status) values
    (v_org_a, v_user_a, 'OWNER', 'ACTIVE'),
    (v_org_a, v_user_b, 'MEMBER', 'ACTIVE');

  insert into public.github_connections (id, user_id, github_account_id, github_login, connection_status)
  values (v_conn_a, v_user_a, 100001, 'user-a-gh', 'CONNECTED');

  -- Encrypted credential ownership & revocation tests.
  v_cred := public.orbit_github_upsert_credential(
    v_user_a, v_conn_a, 'user_access_token_ref', 'k1',
    'v1:k1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAA',
    now() + interval '8 hours'
  );
  if (v_cred ->> 'status') <> 'ACTIVE' then
    raise exception 'Credential not stored as ACTIVE';
  end if;
  if public.orbit_github_get_active_credential(v_user_b, v_conn_a, 'user_access_token_ref') is not null then
    raise exception 'Cross-user credential lookup unexpectedly returned ciphertext';
  end if;

  insert into public.github_installations (id, github_installation_id, account_github_id, account_login, account_type, repository_selection, status)
  values (v_inst_a, 900001, 200001, 'gh-org-a', 'Organization', 'selected', 'ACTIVE');

  insert into public.github_installation_bindings (installation_id, connection_id, user_id, organization_id, status)
  values (v_inst_a, v_conn_a, v_user_a, v_org_a, 'ACTIVE');

  insert into public.github_repositories (id, github_repository_id, installation_id, owner_login, owner_type, name, full_name, visibility, html_url, connection_status) values
    (v_repo_priv, 300001, v_inst_a, 'gh-org-a', 'Organization', 'secret-app', 'gh-org-a/secret-app', 'private', 'https://github.com/gh-org-a/secret-app', 'ACTIVE'),
    (v_repo_pub, 300002, v_inst_a, 'gh-org-a', 'Organization', 'public-app', 'gh-org-a/public-app', 'public', 'https://github.com/gh-org-a/public-app', 'ACTIVE');

  insert into public.github_installation_repositories (installation_id, repository_id, access_status) values
    (v_inst_a, v_repo_priv, 'SELECTED'),
    (v_inst_a, v_repo_pub, 'SELECTED');

  insert into public.github_user_repository_access (user_id, repository_id, installation_id, status, expires_at)
  values (v_user_a, v_repo_priv, v_inst_a, 'ACTIVE', now() + interval '1 hour');

  -- User A sees BOTH repos; User B (org member without private repo grant) sees ONLY public repo.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.github_repositories where id in (v_repo_priv, v_repo_pub);
  if v_cnt <> 2 then raise exception 'User A expected 2 repos, got %', v_cnt; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.github_repositories where id = v_repo_priv;
  if v_cnt <> 0 then raise exception 'User B saw private repo without explicit grant'; end if;
  select count(*) into v_cnt from public.github_repositories where id = v_repo_pub;
  if v_cnt <> 1 then raise exception 'User B could not see authorized public repo'; end if;

  reset role;

  -- Revoking user_repository_access immediately removes private visibility.
  update public.github_user_repository_access set status = 'REVOKED' where user_id = v_user_a and repository_id = v_repo_priv;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.github_repositories where id = v_repo_priv;
  if v_cnt <> 0 then raise exception 'Revoked user still saw private repo'; end if;
  reset role;

  -- 3. Completed historical job must NOT block a future legitimate webhook enqueue.
  v_res := public.orbit_github_enqueue_webhook('del-1', 'push', null, 900001, 300002, 'BRANCH_REFRESH', 'key-repeat-1');
  if v_res <> 'inserted' then raise exception 'First webhook enqueue failed'; end if;
  v_jobs := public.orbit_github_claim_sync_jobs('worker-1', 10, 60);
  v_job_id := (v_jobs -> 0 ->> 'id')::uuid;
  -- Stale worker/attempt must be rejected.
  v_ok := public.orbit_github_complete_sync_job(v_job_id, 'wrong-worker', 1);
  if v_ok then raise exception 'Wrong worker completed job'; end if;
  v_ok := public.orbit_github_complete_sync_job(v_job_id, 'worker-1', 99);
  if v_ok then raise exception 'Stale attempt completed job'; end if;
  v_ok := public.orbit_github_complete_sync_job(v_job_id, 'worker-1', 1);
  if not v_ok then raise exception 'Valid worker failed to complete job'; end if;
  -- New delivery with same dedup key must insert cleanly now that previous job is COMPLETED.
  v_res := public.orbit_github_enqueue_webhook('del-2', 'push', null, 900001, 300002, 'BRANCH_REFRESH', 'key-repeat-1');
  if v_res <> 'inserted' then raise exception 'Historical COMPLETED job blocked new enqueue'; end if;
end;
$$;
rollback;
