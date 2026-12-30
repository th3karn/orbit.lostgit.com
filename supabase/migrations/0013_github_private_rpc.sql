-- Server-only entry points for PostgREST. Keep orbit_private outside exposed schemas.
-- Each enqueue call commits its delivery and job together or rolls back both.
begin;

create or replace function public.orbit_github_create_state(
  p_state_hash text, p_user_id uuid, p_session_id text, p_operation text,
  p_organization_id uuid, p_return_to text, p_expires_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_organization_id is not null
     and not orbit_private.is_org_member(p_organization_id, p_user_id) then
    raise exception 'Organization membership required' using errcode = '42501';
  end if;
  insert into orbit_private.github_authorization_states
    (state_hash, user_id, session_id, operation, organization_id, return_to, expires_at)
  values
    (p_state_hash, p_user_id, p_session_id, p_operation, p_organization_id, p_return_to, p_expires_at);
end;
$$;

create or replace function public.orbit_github_find_state(
  p_state_hash text, p_user_id uuid, p_install boolean
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state_hash', s.state_hash, 'user_id', s.user_id, 'operation', s.operation,
    'organization_id', s.organization_id, 'return_to', s.return_to,
    'expires_at', s.expires_at, 'consumed_at', s.consumed_at
  )
  from orbit_private.github_authorization_states s
  where s.state_hash = p_state_hash and s.user_id = p_user_id
    and (s.operation = 'install_app') = p_install;
$$;

create or replace function public.orbit_github_consume_state(
  p_state_hash text, p_user_id uuid, p_install boolean, p_consumed_at timestamptz
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update orbit_private.github_authorization_states s
  set consumed_at = p_consumed_at
  where s.state_hash = p_state_hash and s.user_id = p_user_id
    and (s.operation = 'install_app') = p_install
    and s.consumed_at is null and s.expires_at > now();
  return found;
end;
$$;

create or replace function public.orbit_github_enqueue_webhook(
  p_delivery_id text, p_event_name text, p_action text, p_installation_id bigint,
  p_repository_id bigint, p_job_type text, p_dedup_key text
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_delivery_status text;
  v_job_inserted boolean := false;
begin
  insert into orbit_private.github_webhook_deliveries
    (delivery_id, event_name, action, github_installation_id, github_repository_id, signature_verified, status)
  values
    (p_delivery_id, p_event_name, p_action, p_installation_id, p_repository_id, true, 'RECEIVED')
  on conflict (delivery_id) do nothing;

  -- Serialize retries for the same delivery, including partially persisted legacy deliveries.
  select d.status into strict v_delivery_status
  from orbit_private.github_webhook_deliveries d
  where d.delivery_id = p_delivery_id
  for update;

  if v_delivery_status = 'QUEUED' then
    return 'duplicate';
  end if;

  if not exists (select 1 from orbit_private.github_sync_jobs j where j.dedup_key = p_dedup_key) then
    insert into orbit_private.github_sync_jobs (job_type, dedup_key, state, payload)
    values (
      p_job_type, p_dedup_key, 'QUEUED',
      jsonb_build_object('delivery_id', p_delivery_id, 'event_name', p_event_name,
        'action', p_action, 'github_installation_id', p_installation_id,
        'github_repository_id', p_repository_id)
    );
    v_job_inserted := true;
  end if;

  update orbit_private.github_webhook_deliveries
  set status = 'QUEUED' where delivery_id = p_delivery_id;
  return case when v_job_inserted then 'inserted' else 'duplicate' end;
end;
$$;

revoke all on function public.orbit_github_create_state(text, uuid, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_github_find_state(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.orbit_github_consume_state(text, uuid, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_github_enqueue_webhook(text, text, text, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.orbit_github_create_state(text, uuid, text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.orbit_github_find_state(text, uuid, boolean) to service_role;
grant execute on function public.orbit_github_consume_state(text, uuid, boolean, timestamptz) to service_role;
grant execute on function public.orbit_github_enqueue_webhook(text, text, text, bigint, bigint, text, text) to service_role;

commit;
