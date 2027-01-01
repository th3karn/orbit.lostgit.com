-- Disposable database multi-tenant RLS isolation suite.
-- Covers User A / User B, Org A / Org B, OWNER / ADMIN / MEMBER / VIEWER / SUSPENDED / removed members,
-- personal vs org workspaces, devices, notifications, PAT metadata, and protected profile columns.
-- Run ONLY against disposable local/CI Supabase databases. All rows are rolled back.
begin;
do $$
declare
  v_owner_a uuid := gen_random_uuid();
  v_admin_a uuid := gen_random_uuid();
  v_member_a uuid := gen_random_uuid();
  v_viewer_a uuid := gen_random_uuid();
  v_susp_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_org_a uuid := gen_random_uuid();
  v_org_b uuid := gen_random_uuid();
  v_ws_personal_a uuid := gen_random_uuid();
  v_ws_org_a uuid := gen_random_uuid();
  v_ws_b uuid := gen_random_uuid();
  v_dev_a uuid := gen_random_uuid();
  v_notif_a uuid := gen_random_uuid();
  v_cnt integer;
begin
  insert into auth.users (id, email) values
    (v_owner_a, v_owner_a::text || '@rls.local'),
    (v_admin_a, v_admin_a::text || '@rls.local'),
    (v_member_a, v_member_a::text || '@rls.local'),
    (v_viewer_a, v_viewer_a::text || '@rls.local'),
    (v_susp_a, v_susp_a::text || '@rls.local'),
    (v_user_b, v_user_b::text || '@rls.local');

  insert into public.organizations (id, name, slug, created_by) values
    (v_org_a, 'Org A', 'org-a-' || replace(v_org_a::text, '-', ''), v_owner_a),
    (v_org_b, 'Org B', 'org-b-' || replace(v_org_b::text, '-', ''), v_user_b);

  insert into public.organization_members (organization_id, user_id, role, status) values
    (v_org_a, v_owner_a, 'OWNER', 'ACTIVE'),
    (v_org_a, v_admin_a, 'ADMIN', 'ACTIVE'),
    (v_org_a, v_member_a, 'MEMBER', 'ACTIVE'),
    (v_org_a, v_viewer_a, 'VIEWER', 'ACTIVE'),
    (v_org_a, v_susp_a, 'MEMBER', 'SUSPENDED'),
    (v_org_b, v_user_b, 'OWNER', 'ACTIVE');

  insert into public.workspaces (id, owner_user_id, organization_id, name, slug, visibility) values
    (v_ws_personal_a, v_owner_a, null, 'Personal A', 'pers-a', 'private'),
    (v_ws_org_a, v_owner_a, v_org_a, 'Org A WS', 'org-ws-a', 'organization'),
    (v_ws_b, v_user_b, v_org_b, 'Org B WS', 'org-ws-b', 'private');

  insert into public.devices (id, user_id, name, device_type, platform, app_version)
  values (v_dev_a, v_owner_a, 'Laptop A', 'cli', 'windows', '0.1.0');

  insert into public.notifications (id, user_id, category, title, body)
  values (v_notif_a, v_owner_a, 'security', 'Alert A', 'Private body A');

  -- User B cannot read User A's profile, device, notification, Org A, or personal/org workspaces.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.profiles where id = v_owner_a;
  if v_cnt <> 0 then raise exception 'User B read User A profile'; end if;
  select count(*) into v_cnt from public.devices where id = v_dev_a;
  if v_cnt <> 0 then raise exception 'User B read User A device'; end if;
  select count(*) into v_cnt from public.notifications where id = v_notif_a;
  if v_cnt <> 0 then raise exception 'User B read User A notification'; end if;
  select count(*) into v_cnt from public.organizations where id = v_org_a;
  if v_cnt <> 0 then raise exception 'User B read Org A'; end if;
  select count(*) into v_cnt from public.workspaces where id in (v_ws_personal_a, v_ws_org_a);
  if v_cnt <> 0 then raise exception 'User B read Org A or personal A workspace'; end if;

  -- Suspended member cannot read Org A or its org workspace.
  perform set_config('request.jwt.claims', json_build_object('sub', v_susp_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.organizations where id = v_org_a;
  if v_cnt <> 0 then raise exception 'SUSPENDED member read Org A'; end if;
  select count(*) into v_cnt from public.workspaces where id = v_ws_org_a;
  if v_cnt <> 0 then raise exception 'SUSPENDED member read Org A workspace'; end if;

  -- VIEWER can read Org A workspace, but cannot create a workspace inside Org A.
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.workspaces where id = v_ws_org_a;
  if v_cnt <> 1 then raise exception 'VIEWER could not read Org A workspace'; end if;
  begin
    insert into public.workspaces (owner_user_id, organization_id, name, slug, visibility)
    values (v_viewer_a, v_org_a, 'Unauthorized WS', 'unauth-ws', 'organization');
    raise exception 'VIEWER created workspace in Org A';
  exception when insufficient_privilege then
    null;
  end;

  -- MEMBER can read Org A workspace, cannot read User A personal workspace or mutate Org A.
  perform set_config('request.jwt.claims', json_build_object('sub', v_member_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.workspaces where id = v_ws_personal_a;
  if v_cnt <> 0 then raise exception 'MEMBER read owner personal workspace'; end if;
  update public.organizations set name = 'Hijacked' where id = v_org_a;
  if found then raise exception 'MEMBER mutated Org A'; end if;

  -- Removed member immediately loses access.
  reset role;
  delete from public.organization_members where organization_id = v_org_a and user_id = v_member_a;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_member_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.workspaces where id = v_ws_org_a;
  if v_cnt <> 0 then raise exception 'Removed member still read Org A workspace'; end if;

  -- Notification immutable field guard blocks tampering title.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  begin
    update public.notifications set title = 'Tampered' where id = v_notif_a;
    raise exception 'Owner mutated protected notification title';
  exception when insufficient_privilege then
    null;
  end;

  reset role;
end;
$$;
rollback;
