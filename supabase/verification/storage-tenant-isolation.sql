-- Disposable database storage.objects tenant isolation verification.
-- Verifies user-assets, organization-assets, and account-exports policies across users/orgs.
-- Run ONLY against disposable local/CI Supabase databases. All rows are rolled back.
begin;
do $$
declare
  v_owner uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_outsider uuid := gen_random_uuid();
  v_org uuid := gen_random_uuid();
  v_cnt integer;
begin
  insert into auth.users (id, email) values
    (v_owner, v_owner::text || '@storage.local'),
    (v_member, v_member::text || '@storage.local'),
    (v_outsider, v_outsider::text || '@storage.local');

  insert into public.organizations (id, name, slug, created_by)
  values (v_org, 'Storage Org', 'stor-' || replace(v_org::text, '-', ''), v_owner);

  insert into public.organization_members (organization_id, user_id, role, status) values
    (v_org, v_owner, 'OWNER', 'ACTIVE'),
    (v_org, v_member, 'MEMBER', 'ACTIVE');

  -- All three buckets must exist and be private.
  select count(*) into v_cnt
  from storage.buckets
  where id in ('user-assets', 'organization-assets', 'account-exports')
    and public = false;
  if v_cnt <> 3 then
    raise exception 'Expected 3 private buckets, got %', v_cnt;
  end if;

  insert into storage.objects (bucket_id, name, owner) values
    ('user-assets', v_owner::text || '/avatar.png', v_owner),
    ('organization-assets', v_org::text || '/logo.png', v_owner),
    ('account-exports', v_owner::text || '/export.json', v_owner);

  -- Outsider cannot read any of owner's or org's objects.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_outsider::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from storage.objects where bucket_id = 'user-assets' and name like v_owner::text || '/%';
  if v_cnt <> 0 then raise exception 'Outsider read owner user-asset'; end if;
  select count(*) into v_cnt from storage.objects where bucket_id = 'organization-assets' and name like v_org::text || '/%';
  if v_cnt <> 0 then raise exception 'Outsider read org asset'; end if;
  select count(*) into v_cnt from storage.objects where bucket_id = 'account-exports' and name like v_owner::text || '/%';
  if v_cnt <> 0 then raise exception 'Outsider read owner export'; end if;

  -- Org MEMBER can read org asset but cannot write/delete org asset (OWNER/ADMIN only).
  perform set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from storage.objects where bucket_id = 'organization-assets' and name like v_org::text || '/%';
  if v_cnt <> 1 then raise exception 'Org member could not read org asset'; end if;
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('organization-assets', v_org::text || '/member-upload.png', v_member);
    raise exception 'Org MEMBER unexpectedly uploaded to organization-assets';
  exception when insufficient_privilege then
    null;
  end;

  -- Owner cannot insert directly into account-exports (server-only writes).
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner::text, 'role', 'authenticated')::text, true);
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('account-exports', v_owner::text || '/forged.json', v_owner);
    raise exception 'Authenticated user forged account-exports upload';
  exception when insufficient_privilege then
    null;
  end;

  -- Anonymous cannot read any storage objects.
  reset role;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into v_cnt from storage.objects;
  if v_cnt <> 0 then raise exception 'Anonymous user read storage objects'; end if;

  reset role;
end;
$$;
rollback;
