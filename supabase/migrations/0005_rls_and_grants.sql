-- Orbit Phase 08 — Migration 0005: Row Level Security, Atomic RPCs, and Explicit Grants

-- Security-definer membership helpers (locked search_path, fully qualified objects).
create or replace function orbit_private.is_org_member(p_org_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = p_user_id
      and m.status = 'ACTIVE'
  );
$$;

create or replace function orbit_private.has_org_role(p_org_id uuid, p_user_id uuid, p_roles public.orbit_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = p_user_id
      and m.status = 'ACTIVE'
      and m.role = any(p_roles)
  );
$$;

revoke execute on function orbit_private.is_org_member(uuid, uuid) from public, anon;
revoke execute on function orbit_private.has_org_role(uuid, uuid, public.orbit_role[]) from public, anon;
grant usage on schema orbit_private to authenticated;
grant execute on function orbit_private.is_org_member(uuid, uuid) to authenticated;
grant execute on function orbit_private.has_org_role(uuid, uuid, public.orbit_role[]) to authenticated;

-- Atomic organization creation assigning caller as OWNER.
create or replace function public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_description text default null
)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_org public.organizations;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.organizations (name, slug, description, created_by)
  values (trim(p_name), lower(trim(p_slug)), p_description, v_uid)
  returning * into v_org;

  insert into public.organization_members (organization_id, user_id, role, status, invited_by)
  values (v_org.id, v_uid, 'OWNER', 'ACTIVE', v_uid);

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id)
  values (v_uid, v_org.id, 'organization.created', 'organization', v_org.id::text);

  return v_org;
end;
$$;

revoke execute on function public.create_organization_with_owner(text, text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text, text) to authenticated;

-- Atomic ownership transfer requiring caller to be an ACTIVE OWNER.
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

revoke execute on function public.transfer_organization_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid, uuid) to authenticated;

-- Atomic invitation acceptance checking hash, expiry, and matching authenticated email.
create or replace function public.accept_organization_invitation(p_token_hash text)
returns public.organization_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.organization_invitations;
  v_member public.organization_members;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select lower(email) into v_email from auth.users where id = v_uid;

  select * into v_inv
  from public.organization_invitations
  where token_hash = p_token_hash
    and status = 'PENDING'
  for update;

  if not found then
    raise exception 'Invitation not found or already used';
  end if;

  if v_inv.expires_at <= now() then
    update public.organization_invitations set status = 'EXPIRED' where id = v_inv.id;
    raise exception 'Invitation has expired';
  end if;

  if lower(v_inv.email) <> v_email then
    raise exception 'Invitation email does not match the signed-in account';
  end if;

  insert into public.organization_members (organization_id, user_id, role, status, invited_by)
  values (v_inv.organization_id, v_uid, v_inv.role, 'ACTIVE', v_inv.invited_by)
  on conflict (organization_id, user_id) do update
    set status = 'ACTIVE', role = excluded.role
  returning * into v_member;

  update public.organization_invitations
  set status = 'ACCEPTED', accepted_by = v_uid, accepted_at = now()
  where id = v_inv.id;

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id)
  values (v_uid, v_inv.organization_id, 'organization.invitation_accepted', 'invitation', v_inv.id::text);

  return v_member;
end;
$$;

revoke execute on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.accept_organization_invitation(text) to authenticated;

-- Enable RLS on ALL application tables (including private schema).
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.sync_preferences enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.devices enable row level security;
alter table orbit_private.device_authorizations enable row level security;
alter table orbit_private.personal_access_tokens enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.cloud_projects enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.account_export_requests enable row level security;
alter table public.account_deletion_requests enable row level security;
alter table public.user_consents enable row level security;

-- Explicit minimal grants (no blanket ALL to anon/public).
revoke all on all tables in schema public from anon;
revoke all on all tables in schema orbit_private from public, anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_preferences to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;
grant select, insert, update on public.sync_preferences to authenticated;
grant select, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;
grant select, insert, update on public.organization_invitations to authenticated;
grant select, insert, update, delete on public.teams to authenticated;
grant select, insert, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.devices to authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;
grant select, insert, update, delete on public.cloud_projects to authenticated;
grant select, update on public.notifications to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert on public.account_export_requests to authenticated;
grant select, insert, update on public.account_deletion_requests to authenticated;
grant select, insert on public.user_consents to authenticated;
grant select on public.personal_access_tokens_public to authenticated;
-- Column-scoped grant omits token_hash so security_invoker view can never leak secret digests.
grant select (id, user_id, name, token_prefix, scopes, expires_at, last_used_at, revoked_at, created_at)
  on orbit_private.personal_access_tokens to authenticated;
create policy pats_select_self_metadata on orbit_private.personal_access_tokens
  for select to authenticated using (user_id = (select auth.uid()));

-- User-owned tables
create policy profiles_select_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_insert_self on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy user_prefs_all_self on public.user_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notif_prefs_all_self on public.notification_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sync_prefs_all_self on public.sync_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy devices_all_self on public.devices for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_select_self on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_self on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy exports_select_self on public.account_export_requests for select to authenticated using (user_id = (select auth.uid()));
create policy exports_insert_self on public.account_export_requests for insert to authenticated with check (user_id = (select auth.uid()));
create policy deletions_select_self on public.account_deletion_requests for select to authenticated using (user_id = (select auth.uid()));
create policy deletions_insert_self on public.account_deletion_requests for insert to authenticated with check (user_id = (select auth.uid()));
create policy deletions_update_self on public.account_deletion_requests for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and status in ('REQUESTED', 'CANCELLED'));
create policy consents_select_self on public.user_consents for select to authenticated using (user_id = (select auth.uid()));
create policy consents_insert_self on public.user_consents for insert to authenticated with check (user_id = (select auth.uid()));

-- Organizations & memberships
create policy orgs_select_member on public.organizations for select to authenticated using (orbit_private.is_org_member(id, (select auth.uid())));
create policy orgs_update_admin on public.organizations for update to authenticated using (orbit_private.has_org_role(id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));
create policy orgs_delete_owner on public.organizations for delete to authenticated using (orbit_private.has_org_role(id, (select auth.uid()), array['OWNER']::public.orbit_role[]));

create policy org_members_select on public.organization_members for select to authenticated using (orbit_private.is_org_member(organization_id, (select auth.uid())));
create policy org_members_insert_admin on public.organization_members for insert to authenticated with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and (role <> 'OWNER' or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])));
create policy org_members_update_admin on public.organization_members for update to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and (role <> 'OWNER' or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])));
create policy org_members_delete_admin_or_self on public.organization_members for delete to authenticated using (user_id = (select auth.uid()) or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));

create policy org_invites_select_admin on public.organization_invitations for select to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));
create policy org_invites_insert_admin on public.organization_invitations for insert to authenticated with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and invited_by = (select auth.uid()));
create policy org_invites_update_admin on public.organization_invitations for update to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));

-- Teams
create policy teams_select_member on public.teams for select to authenticated using (orbit_private.is_org_member(organization_id, (select auth.uid())));
create policy teams_write_admin on public.teams for insert to authenticated with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and created_by = (select auth.uid()));
create policy teams_update_admin on public.teams for update to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));
create policy teams_delete_admin on public.teams for delete to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));

create policy team_members_select on public.team_members for select to authenticated using (exists (select 1 from public.teams t where t.id = team_id and orbit_private.is_org_member(t.organization_id, (select auth.uid()))));
create policy team_members_insert on public.team_members for insert to authenticated with check (exists (select 1 from public.teams t where t.id = team_id and orbit_private.has_org_role(t.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])));
create policy team_members_delete on public.team_members for delete to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.teams t where t.id = team_id and orbit_private.has_org_role(t.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])));

-- Workspaces & cloud projects
create policy workspaces_select on public.workspaces for select to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and visibility = 'organization' and orbit_private.is_org_member(organization_id, (select auth.uid())))
  or exists (select 1 from public.workspace_members wm where wm.workspace_id = id and wm.user_id = (select auth.uid()))
);
create policy workspaces_insert on public.workspaces for insert to authenticated with check (
  owner_user_id = (select auth.uid())
  and (organization_id is null or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN','MEMBER']::public.orbit_role[]))
);
create policy workspaces_update on public.workspaces for update to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
) with check (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);
create policy workspaces_delete on public.workspaces for delete to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);

create policy workspace_members_select on public.workspace_members for select to authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.workspaces w where w.id = workspace_id and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.is_org_member(w.organization_id, (select auth.uid())))))
);
create policy workspace_members_manage on public.workspace_members for all to authenticated using (
  exists (select 1 from public.workspaces w where w.id = workspace_id and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.has_org_role(w.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))))
) with check (
  exists (select 1 from public.workspaces w where w.id = workspace_id and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.has_org_role(w.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))))
);

create policy cloud_projects_select on public.cloud_projects for select to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.is_org_member(organization_id, (select auth.uid())))
);
create policy cloud_projects_insert on public.cloud_projects for insert to authenticated with check (
  owner_user_id = (select auth.uid())
  and exists (
    select 1 from public.workspaces w
    where w.id = workspace_id
      and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.has_org_role(w.organization_id, (select auth.uid()), array['OWNER','ADMIN','MEMBER']::public.orbit_role[])))
  )
);
create policy cloud_projects_update on public.cloud_projects for update to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);
create policy cloud_projects_delete on public.cloud_projects for delete to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);

-- Audit logs: append-only from server/RPC; users read own events, org admins/owners read org events.
create policy audit_logs_select on public.audit_logs for select to authenticated using (
  actor_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);
