-- Orbit Security Hardening — Migration 0014 (Additive Corrective Migration)
-- Preserves existing migration history (0001..0013) without destructive rewrites.
-- Safe and idempotent on both fresh installs (0001..0014) and upgrades from 0001..0013.
-- Keeps orbit_private strictly outside publicly exposed PostgREST schemas.

begin;

-- ============================================================================
-- 1. Idempotent backfill & hardened signup trigger (DB-09)
-- ============================================================================
create or replace function orbit_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_display text;
  v_display text;
begin
  v_raw_display := coalesce(
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), ''),
    'Orbit Developer'
  );
  v_display := left(v_raw_display, 80);
  if char_length(v_display) < 1 then
    v_display := 'Orbit Developer';
  end if;

  insert into public.profiles (id, display_name, account_status)
  values (new.id, v_display, 'ACTIVE')
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.sync_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function orbit_private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function orbit_private.handle_new_user();

-- Backfill any pre-existing auth.users rows safely (idempotent).
insert into public.profiles (id, display_name, account_status)
select
  u.id,
  left(coalesce(
    nullif(trim(coalesce(u.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(split_part(coalesce(u.email, ''), '@', 1)), ''),
    'Orbit Developer'
  ), 80),
  'ACTIVE'
from auth.users u
on conflict (id) do nothing;

insert into public.user_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

insert into public.notification_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

insert into public.sync_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

-- ============================================================================
-- 2. Non-recursive workspace authorization helpers (DB-01)
-- Breaks the circular RLS dependency between public.workspaces and
-- public.workspace_members (eliminates PostgreSQL 42P17 infinite recursion).
-- ============================================================================
create or replace function orbit_private.is_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = p_user_id
  );
$$;

create or replace function orbit_private.user_can_read_workspace(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (
          w.organization_id is not null
          and w.visibility = 'organization'
          and orbit_private.is_org_member(w.organization_id, p_user_id)
        )
        or orbit_private.is_workspace_member(w.id, p_user_id)
      )
  );
$$;

create or replace function orbit_private.user_can_manage_workspace(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (
          w.organization_id is not null
          and orbit_private.has_org_role(
            w.organization_id,
            p_user_id,
            array['OWNER', 'ADMIN']::public.orbit_role[]
          )
        )
      )
  );
$$;

create or replace function orbit_private.user_can_view_workspace_roster(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (
          w.organization_id is not null
          and orbit_private.is_org_member(w.organization_id, p_user_id)
        )
      )
  );
$$;

revoke all on function orbit_private.is_workspace_member(uuid, uuid) from public, anon;
revoke all on function orbit_private.user_can_read_workspace(uuid, uuid) from public, anon;
revoke all on function orbit_private.user_can_manage_workspace(uuid, uuid) from public, anon;
revoke all on function orbit_private.user_can_view_workspace_roster(uuid, uuid) from public, anon;
grant execute on function orbit_private.is_workspace_member(uuid, uuid) to authenticated, service_role;
grant execute on function orbit_private.user_can_read_workspace(uuid, uuid) to authenticated, service_role;
grant execute on function orbit_private.user_can_manage_workspace(uuid, uuid) to authenticated, service_role;
grant execute on function orbit_private.user_can_view_workspace_roster(uuid, uuid) to authenticated, service_role;

drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces for select to authenticated using (
  owner_user_id = (select auth.uid())
  or (
    organization_id is not null
    and visibility = 'organization'
    and orbit_private.is_org_member(organization_id, (select auth.uid()))
  )
  or orbit_private.is_workspace_member(id, (select auth.uid()))
);

drop policy if exists workspace_members_select on public.workspace_members;
create policy workspace_members_select on public.workspace_members for select to authenticated using (
  user_id = (select auth.uid())
  or orbit_private.user_can_view_workspace_roster(workspace_id, (select auth.uid()))
);

drop policy if exists workspace_members_manage on public.workspace_members;
create policy workspace_members_manage on public.workspace_members for all to authenticated using (
  orbit_private.user_can_manage_workspace(workspace_id, (select auth.uid()))
) with check (
  orbit_private.user_can_manage_workspace(workspace_id, (select auth.uid()))
);

-- ============================================================================
-- 3. Protected column guards: profiles, notifications, exports, invitations (DB-02, DB-10, DB-13)
-- ============================================================================
create or replace function orbit_private.guard_profile_protected_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Enforce safe defaults & block direct client modification of account_status / identity / timestamps.
  if auth.role() in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.account_status <> 'ACTIVE' then
        raise exception 'Cannot set account_status directly on insert' using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.id <> old.id
         or new.account_status <> old.account_status
         or new.created_at <> old.created_at then
        raise exception 'Protected profile columns cannot be modified by the user' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_profile_protected_columns() from public, anon, authenticated;

drop trigger if exists trg_guard_profile_protected_columns on public.profiles;
create trigger trg_guard_profile_protected_columns
  before insert or update on public.profiles
  for each row execute function orbit_private.guard_profile_protected_columns();

create or replace function orbit_private.guard_notification_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if new.id <> old.id
       or new.user_id <> old.user_id
       or new.organization_id is distinct from old.organization_id
       or new.category <> old.category
       or new.title <> old.title
       or new.body <> old.body
       or new.created_at <> old.created_at then
      raise exception 'Only read_at may be updated on notifications' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_notification_update() from public, anon, authenticated;

drop trigger if exists trg_guard_notification_update on public.notifications;
create trigger trg_guard_notification_update
  before update on public.notifications
  for each row execute function orbit_private.guard_notification_update();

drop policy if exists exports_insert_self on public.account_export_requests;
create policy exports_insert_self on public.account_export_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'PENDING'
    and storage_path is null
    and expires_at is null
  );

create or replace function orbit_private.guard_org_invitation_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if new.id <> old.id
       or new.organization_id <> old.organization_id
       or new.email <> old.email
       or new.role <> old.role
       or new.token_hash <> old.token_hash
       or new.invited_by <> old.invited_by
       or new.accepted_by is distinct from old.accepted_by
       or new.accepted_at is distinct from old.accepted_at
       or new.status not in ('PENDING', 'REVOKED', 'EXPIRED') then
      raise exception 'Protected invitation columns cannot be modified directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_org_invitation_update() from public, anon, authenticated;

drop trigger if exists trg_guard_org_invitation_update on public.organization_invitations;
create trigger trg_guard_org_invitation_update
  before update on public.organization_invitations
  for each row execute function orbit_private.guard_org_invitation_update();

-- ============================================================================
-- 4. Organization owner protection & race-safe sole-owner locking (DB-04, DB-05)
-- ============================================================================
create or replace function orbit_private.prevent_sole_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_remaining_owners integer;
  v_org_exists boolean;
begin
  if (old.role = 'OWNER' and old.status = 'ACTIVE') and
     (tg_op = 'DELETE' or new.role <> 'OWNER' or new.status <> 'ACTIVE') then
    -- Lock the parent organization row to serialize concurrent demote/delete calls (prevents TOCTOU).
    select exists (
      select 1 from public.organizations where id = old.organization_id for update
    ) into v_org_exists;

    if not v_org_exists then
      return case when tg_op = 'DELETE' then old else new end;
    end if;

    select count(*) into v_remaining_owners
    from public.organization_members
    where organization_id = old.organization_id
      and role = 'OWNER'
      and status = 'ACTIVE'
      and user_id <> old.user_id;

    if v_remaining_owners = 0 then
      raise exception 'Cannot remove, suspend, or demote the sole active organization owner.';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.prevent_sole_owner_removal() from public, anon, authenticated;

create or replace function public.transfer_organization_ownership(
  p_organization_id uuid,
  p_new_owner_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Lock organization row to serialize concurrent ownership transfers.
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found';
  end if;

  if not orbit_private.has_org_role(p_organization_id, v_uid, array['OWNER']::public.orbit_role[]) then
    raise exception 'Only an active owner may transfer ownership';
  end if;

  if not orbit_private.is_org_member(p_organization_id, p_new_owner_user_id) then
    raise exception 'Target user must be an active member of the organization';
  end if;

  update public.organization_members
  set role = 'OWNER'
  where organization_id = p_organization_id and user_id = p_new_owner_user_id;

  update public.organization_members
  set role = 'ADMIN'
  where organization_id = p_organization_id and user_id = v_uid and user_id <> p_new_owner_user_id;

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id, metadata)
  values (
    v_uid,
    p_organization_id,
    'organization.ownership_transferred',
    'organization',
    p_organization_id::text,
    jsonb_build_object('newOwnerUserId', p_new_owner_user_id)
  );

  return true;
end;
$$;

revoke all on function public.transfer_organization_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid, uuid) to authenticated, service_role;

-- Prevent ADMINs from updating or deleting OWNER rows (only OWNER may manage OWNER rows).
drop policy if exists org_members_update_admin on public.organization_members;
create policy org_members_update_admin on public.organization_members for update to authenticated
  using (
    orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
    or (
      role <> 'OWNER'
      and orbit_private.has_org_role(organization_id, (select auth.uid()), array['ADMIN']::public.orbit_role[])
    )
  )
  with check (
    orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
    or (
      role <> 'OWNER'
      and orbit_private.has_org_role(organization_id, (select auth.uid()), array['ADMIN']::public.orbit_role[])
    )
  );

drop policy if exists org_members_delete_admin_or_self on public.organization_members;
create policy org_members_delete_admin_or_self on public.organization_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
    or (
      role <> 'OWNER'
      and orbit_private.has_org_role(organization_id, (select auth.uid()), array['ADMIN']::public.orbit_role[])
    )
  );

-- ============================================================================
-- 5. Workspace & cloud project cross-tenant transfer protection (DB-06)
-- ============================================================================
create or replace function orbit_private.guard_workspace_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if new.owner_user_id <> old.owner_user_id then
      raise exception 'Workspace owner_user_id cannot be reassigned directly' using errcode = '42501';
    end if;
    if new.organization_id is distinct from old.organization_id then
      raise exception 'Workspace organization_id cannot be transferred directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_workspace_ownership() from public, anon, authenticated;

drop trigger if exists trg_guard_workspace_ownership on public.workspaces;
create trigger trg_guard_workspace_ownership
  before update on public.workspaces
  for each row execute function orbit_private.guard_workspace_ownership();

create or replace function orbit_private.guard_cloud_project_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws_org_id uuid;
begin
  select w.organization_id into v_ws_org_id
  from public.workspaces w
  where w.id = new.workspace_id;

  if new.organization_id is distinct from v_ws_org_id then
    raise exception 'Project organization_id must match parent workspace organization_id' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and auth.role() in ('authenticated', 'anon') then
    if new.owner_user_id <> old.owner_user_id
       or new.workspace_id <> old.workspace_id
       or new.organization_id is distinct from old.organization_id then
      raise exception 'Project ownership and workspace binding cannot be transferred directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_cloud_project_ownership() from public, anon, authenticated;

drop trigger if exists trg_guard_cloud_project_ownership on public.cloud_projects;
create trigger trg_guard_cloud_project_ownership
  before insert or update on public.cloud_projects
  for each row execute function orbit_private.guard_cloud_project_ownership();

drop policy if exists cloud_projects_update on public.cloud_projects;
create policy cloud_projects_update on public.cloud_projects for update to authenticated
  using (
    owner_user_id = (select auth.uid())
    or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
  )
  with check (
    owner_user_id = (select auth.uid())
    or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
  );

-- ============================================================================
-- 6. Operator enrollment & privileged function grant hardening (DB-03, DB-07, DB-12)
-- ============================================================================
alter table orbit_private.instance_state enable row level security;
alter table orbit_private.instance_operators enable row level security;
alter table orbit_private.operator_enrollment_tokens enable row level security;

revoke all on function orbit_private.claim_initial_operator(text, text, uuid) from public, anon, authenticated;
grant execute on function orbit_private.claim_initial_operator(text, text, uuid) to service_role;

revoke all on function orbit_private.is_instance_operator(uuid) from public, anon;
grant execute on function orbit_private.is_instance_operator(uuid) to authenticated, service_role;

revoke all on function orbit_private.claim_github_sync_jobs(text, integer, integer) from public, anon, authenticated;
grant execute on function orbit_private.claim_github_sync_jobs(text, integer, integer) to service_role;

revoke all on function orbit_private.claim_workspace_jobs(text, integer, integer) from public, anon, authenticated;
grant execute on function orbit_private.claim_workspace_jobs(text, integer, integer) to service_role;

revoke all on function orbit_private.claim_build_requests(text, integer) from public, anon, authenticated;
grant execute on function orbit_private.claim_build_requests(text, integer) to service_role;

revoke all on function public.create_organization_with_owner(text, text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text, text) to authenticated, service_role;

revoke all on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.accept_organization_invitation(text) to authenticated, service_role;

revoke all on function public.am_i_instance_operator() from public, anon;
grant execute on function public.am_i_instance_operator() to authenticated, service_role;

revoke all on function public.am_i_platform_finance_admin() from public, anon;
grant execute on function public.am_i_platform_finance_admin() to authenticated, service_role;

-- ============================================================================
-- 7. Billing private-table RLS & owner-scoped reads (DB-08)
-- ============================================================================
alter table orbit_private.platform_finance_admins enable row level security;
alter table orbit_private.payment_webhook_inbox enable row level security;

revoke all on orbit_private.platform_finance_admins from public, anon, authenticated;
revoke all on orbit_private.payment_webhook_inbox from public, anon, authenticated;

drop policy if exists billing_accounts_owner_select on public.billing_accounts;
create policy billing_accounts_owner_select on public.billing_accounts
  for select to authenticated
  using (
    public.am_i_platform_finance_admin()
    or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
  );

drop policy if exists org_subscriptions_owner_select on public.organization_subscriptions;
create policy org_subscriptions_owner_select on public.organization_subscriptions
  for select to authenticated
  using (
    public.am_i_platform_finance_admin()
    or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
  );

-- ============================================================================
-- 8. Personal Access Token service_role-only RPCs (DB-11)
-- Eliminates the remaining direct PostgREST access to orbit_private from /api/v1/tokens.
-- ============================================================================
create or replace function public.orbit_create_personal_access_token(
  p_user_id uuid,
  p_name text,
  p_token_prefix text,
  p_token_hash text,
  p_scopes text[],
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row orbit_private.personal_access_tokens;
begin
  if p_expires_at <= now() then
    raise exception 'Token expiry must be in the future' using errcode = '22023';
  end if;

  insert into orbit_private.personal_access_tokens (
    user_id, name, token_prefix, token_hash, scopes, expires_at
  )
  values (
    p_user_id, p_name, p_token_prefix, p_token_hash, p_scopes, p_expires_at
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'token_prefix', v_row.token_prefix,
    'scopes', v_row.scopes,
    'expires_at', v_row.expires_at,
    'created_at', v_row.created_at
  );
end;
$$;

create or replace function public.orbit_revoke_personal_access_token(
  p_user_id uuid,
  p_token_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row orbit_private.personal_access_tokens;
begin
  update orbit_private.personal_access_tokens
  set revoked_at = now()
  where id = p_token_id
    and user_id = p_user_id
  returning * into v_row;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'token_prefix', v_row.token_prefix,
    'revoked_at', v_row.revoked_at
  );
end;
$$;

revoke all on function public.orbit_create_personal_access_token(uuid, text, text, text, text[], timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_revoke_personal_access_token(uuid, uuid) from public, anon, authenticated;
grant execute on function public.orbit_create_personal_access_token(uuid, text, text, text, text[], timestamptz) to service_role;
grant execute on function public.orbit_revoke_personal_access_token(uuid, uuid) to service_role;

-- ============================================================================
-- 9. Personal GitHub binding dedup index (DB-14) & strict UUID storage regex (DB-15)
-- ============================================================================
create unique index if not exists idx_gh_bindings_personal_unique
  on public.github_installation_bindings (installation_id, user_id)
  where organization_id is null;

drop policy if exists org_assets_select on storage.objects;
create policy org_assets_select on storage.objects for select to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and orbit_private.is_org_member(((storage.foldername(name))[1])::uuid, (select auth.uid()))
  );

drop policy if exists org_assets_write on storage.objects;
create policy org_assets_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );

drop policy if exists org_assets_delete on storage.objects;
create policy org_assets_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );

commit;
