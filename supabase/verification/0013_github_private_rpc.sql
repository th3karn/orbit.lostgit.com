-- Run against a disposable local Supabase database after applying migrations.
-- All test rows are rolled back.
begin;
do $$
declare
  v_delivery text := 'orbit-rpc-test-' || gen_random_uuid()::text;
  v_key text := 'push:none:none:' || v_delivery;
  v_bad_delivery text := 'orbit-rpc-invalid-' || gen_random_uuid()::text;
  v_user_id uuid := gen_random_uuid();
  v_other_user_id uuid := gen_random_uuid();
  v_state_hash text := repeat('a', 64);
  v_expired_hash text := repeat('b', 64);
  v_install_hash text := repeat('c', 64);
  v_org_id uuid := gen_random_uuid();
  v_result text;
begin
  -- 1. Privilege checks for ALL four RPCs: only service_role may execute.
  if has_function_privilege('anon', 'public.orbit_github_create_state(text,uuid,text,text,uuid,text,timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_create_state(text,uuid,text,text,uuid,text,timestamptz)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_create_state(text,uuid,text,text,uuid,text,timestamptz)', 'EXECUTE') then
    raise exception 'create_state RPC privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_find_state(text,uuid,boolean)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_find_state(text,uuid,boolean)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_find_state(text,uuid,boolean)', 'EXECUTE') then
    raise exception 'find_state RPC privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_consume_state(text,uuid,boolean,timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_consume_state(text,uuid,boolean,timestamptz)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_consume_state(text,uuid,boolean,timestamptz)', 'EXECUTE') then
    raise exception 'consume_state RPC privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_enqueue_webhook(text,text,text,bigint,bigint,text,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_enqueue_webhook(text,text,text,bigint,bigint,text,text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_enqueue_webhook(text,text,text,bigint,bigint,text,text)', 'EXECUTE') then
    raise exception 'enqueue_webhook RPC privilege regression';
  end if;

  -- 2. Webhook persistence, deduplication, invalid job rejection, and rollback.
  v_result := public.orbit_github_enqueue_webhook(v_delivery, 'push', null, null, null, 'BRANCH_REFRESH', v_key);
  if v_result <> 'inserted' then raise exception 'First delivery not enqueued'; end if;
  v_result := public.orbit_github_enqueue_webhook(v_delivery, 'push', null, null, null, 'BRANCH_REFRESH', v_key);
  if v_result <> 'duplicate' then raise exception 'Duplicate delivery accepted as new'; end if;
  if (select count(*) from orbit_private.github_sync_jobs where dedup_key = v_key) <> 1 then
    raise exception 'Expected exactly one job';
  end if;

  begin
    perform public.orbit_github_enqueue_webhook(v_bad_delivery, 'push', null, null, null, 'INVALID_JOB', v_bad_delivery);
    raise exception 'Invalid job unexpectedly accepted';
  exception when check_violation then
    null;
  end;
  if exists (select 1 from orbit_private.github_webhook_deliveries where delivery_id = v_bad_delivery) then
    raise exception 'Failed enqueue left a delivery behind';
  end if;

  -- 3. OAuth state lifecycle: cross-tenant org rejection, operation separation, expiry, replay.
  insert into auth.users (id, email) values (v_user_id, v_user_id::text || '@orbit-verify.local');
  insert into auth.users (id, email) values (v_other_user_id, v_other_user_id::text || '@orbit-verify.local');
  insert into public.organizations (id, name, slug, created_by)
  values (v_org_id, 'Orbit Verify Org', 'orbit-verify-' || replace(v_org_id::text, '-', ''), v_user_id);

  begin
    perform public.orbit_github_create_state(
      repeat('d', 64), v_other_user_id, 'sess-cross', 'connect_account', v_org_id, '/app/github', now() + interval '10 minutes'
    );
    raise exception 'Cross-tenant org state unexpectedly accepted';
  exception when insufficient_privilege then
    null;
  end;

  perform public.orbit_github_create_state(
    v_state_hash, v_user_id, 'sess-ok', 'connect_account', null, '/app/github', now() + interval '10 minutes'
  );
  perform public.orbit_github_create_state(
    v_install_hash, v_user_id, 'sess-inst', 'install_app', null, '/app/github/installations', now() + interval '10 minutes'
  );
  perform public.orbit_github_create_state(
    v_expired_hash, v_user_id, 'sess-exp', 'connect_account', null, '/app/github', now() - interval '1 minute'
  );

  -- Cross-user and cross-operation lookups must return null / false.
  if public.orbit_github_find_state(v_state_hash, v_other_user_id, false) is not null then
    raise exception 'Cross-user state lookup unexpectedly returned a row';
  end if;
  if public.orbit_github_find_state(v_state_hash, v_user_id, true) is not null then
    raise exception 'Account connect state unexpectedly matched install_app lookup';
  end if;
  if public.orbit_github_consume_state(v_install_hash, v_user_id, false, now()) then
    raise exception 'install_app state unexpectedly consumed as account connect';
  end if;
  if public.orbit_github_consume_state(v_expired_hash, v_user_id, false, now()) then
    raise exception 'Expired state unexpectedly consumed';
  end if;

  -- Single-use consume succeeds once, replay fails.
  if not public.orbit_github_consume_state(v_state_hash, v_user_id, false, now()) then
    raise exception 'Valid state failed to consume';
  end if;
  if public.orbit_github_consume_state(v_state_hash, v_user_id, false, now()) then
    raise exception 'Replayed state unexpectedly consumed';
  end if;
end;
$$;
rollback;
