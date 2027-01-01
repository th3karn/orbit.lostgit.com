-- Orbit Recovery Fix 05 — Migration 0016: Encrypted GitHub User Credentials & Session-Bound State RPCs
--
-- PURPOSE:
--   Adds durable encrypted credential storage inside orbit_private (AES-256-GCM AEAD envelopes
--   produced by packages/github/src/token-vault.ts) and server-only RPCs with strict ownership
--   validation, atomic rotation, refresh concurrency locking, and revocation.
--
--   Also adds session-bound _v2 authorization state RPCs while preserving 0013 signatures intact.
--
-- OPERATOR NOTE:
--   Requires ORBIT_TOKEN_ENCRYPTION_KEY in server-only runtime secrets before live GitHub App
--   connections can persist credentials. Does NOT affect Supabase GitHub OAuth login.

begin;

create table if not exists orbit_private.github_encrypted_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null references public.github_connections(id) on delete cascade,
  credential_kind text not null check (credential_kind in ('user_access_token_ref', 'user_refresh_token_ref')),
  envelope_version text not null default 'v1' check (envelope_version = 'v1'),
  key_id text not null check (key_id ~ '^[a-zA-Z0-9_-]{1,32}$'),
  ciphertext_envelope text not null check (char_length(ciphertext_envelope) between 40 and 8192),
  expires_at timestamptz,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REFRESHING', 'REVOKED', 'EXPIRED')),
  refresh_lock_until timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gh_enc_creds_conn_status
  on orbit_private.github_encrypted_credentials(connection_id, credential_kind, status);

create index if not exists idx_gh_enc_creds_user
  on orbit_private.github_encrypted_credentials(user_id, status);

-- Enforce exactly one active/refreshing credential per (connection_id, credential_kind).
create unique index if not exists idx_gh_enc_creds_one_active
  on orbit_private.github_encrypted_credentials(connection_id, credential_kind)
  where status in ('ACTIVE', 'REFRESHING');

create trigger trg_gh_enc_creds_updated_at
  before update on orbit_private.github_encrypted_credentials
  for each row execute function public.set_updated_at();

alter table orbit_private.github_encrypted_credentials enable row level security;
revoke all on table orbit_private.github_encrypted_credentials from public, anon, authenticated;

-- Atomically replaces the active encrypted credential envelope for (user, connection, kind).
create or replace function public.orbit_github_upsert_credential(
  p_user_id uuid,
  p_connection_id uuid,
  p_credential_kind text,
  p_key_id text,
  p_ciphertext_envelope text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_row orbit_private.github_encrypted_credentials;
begin
  if p_credential_kind not in ('user_access_token_ref', 'user_refresh_token_ref') then
    raise exception 'Invalid credential kind' using errcode = '22023';
  end if;

  if p_ciphertext_envelope not like 'v1:%' then
    raise exception 'Unsupported encrypted envelope version' using errcode = '22023';
  end if;

  select c.user_id into v_owner
  from public.github_connections c
  where c.id = p_connection_id
  for update;

  if v_owner is null or v_owner <> p_user_id then
    raise exception 'GitHub connection ownership verification failed' using errcode = '42501';
  end if;

  update orbit_private.github_encrypted_credentials
  set status = 'REVOKED',
      revoked_at = now(),
      refresh_lock_until = null
  where connection_id = p_connection_id
    and credential_kind = p_credential_kind
    and status in ('ACTIVE', 'REFRESHING');

  insert into orbit_private.github_encrypted_credentials (
    user_id, connection_id, credential_kind, envelope_version, key_id,
    ciphertext_envelope, expires_at, status
  )
  values (
    p_user_id, p_connection_id, p_credential_kind, 'v1', p_key_id,
    p_ciphertext_envelope, p_expires_at, 'ACTIVE'
  )
  returning * into v_row;

  insert into orbit_private.github_credential_references (
    connection_id, credential_kind, vault_secret_ref, expires_at
  )
  values (
    p_connection_id, p_credential_kind, 'enc:' || v_row.id::text, p_expires_at
  );

  return jsonb_build_object(
    'id', v_row.id,
    'connection_id', v_row.connection_id,
    'credential_kind', v_row.credential_kind,
    'key_id', v_row.key_id,
    'status', v_row.status,
    'expires_at', v_row.expires_at
  );
end;
$$;

-- Retrieves the active encrypted envelope strictly for the owning user and connection.
create or replace function public.orbit_github_get_active_credential(
  p_user_id uuid,
  p_connection_id uuid,
  p_credential_kind text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', ec.id,
    'user_id', ec.user_id,
    'connection_id', ec.connection_id,
    'credential_kind', ec.credential_kind,
    'envelope_version', ec.envelope_version,
    'key_id', ec.key_id,
    'ciphertext_envelope', ec.ciphertext_envelope,
    'expires_at', ec.expires_at,
    'status', ec.status,
    'refresh_lock_until', ec.refresh_lock_until
  )
  from orbit_private.github_encrypted_credentials ec
  join public.github_connections c on c.id = ec.connection_id
  where ec.user_id = p_user_id
    and c.user_id = p_user_id
    and ec.connection_id = p_connection_id
    and ec.credential_kind = p_credential_kind
    and ec.status in ('ACTIVE', 'REFRESHING')
  limit 1;
$$;

-- Acquires a short-lived refresh lock to prevent concurrent refresh-token rotation races.
create or replace function public.orbit_github_acquire_refresh_lock(
  p_user_id uuid,
  p_connection_id uuid,
  p_lease_seconds integer default 30
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lease integer := greatest(5, least(coalesce(p_lease_seconds, 30), 120));
begin
  update orbit_private.github_encrypted_credentials
  set status = 'REFRESHING',
      refresh_lock_until = now() + make_interval(secs => v_lease)
  where user_id = p_user_id
    and connection_id = p_connection_id
    and credential_kind = 'user_refresh_token_ref'
    and (
      status = 'ACTIVE'
      or (status = 'REFRESHING' and (refresh_lock_until is null or refresh_lock_until < now()))
    );
  return found;
end;
$$;

create or replace function public.orbit_github_release_refresh_lock(
  p_user_id uuid,
  p_connection_id uuid,
  p_new_status text default 'ACTIVE'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_new_status not in ('ACTIVE', 'REVOKED', 'EXPIRED') then
    raise exception 'Invalid lock release status' using errcode = '22023';
  end if;

  update orbit_private.github_encrypted_credentials
  set status = p_new_status,
      refresh_lock_until = null,
      revoked_at = case when p_new_status = 'REVOKED' then now() else revoked_at end
  where user_id = p_user_id
    and connection_id = p_connection_id
    and credential_kind = 'user_refresh_token_ref'
    and status = 'REFRESHING';
  return found;
end;
$$;

-- Revokes all active credentials for a user (optionally scoped to one connection).
create or replace function public.orbit_github_revoke_user_credentials(
  p_user_id uuid,
  p_connection_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update orbit_private.github_encrypted_credentials
  set status = 'REVOKED',
      revoked_at = now(),
      refresh_lock_until = null
  where user_id = p_user_id
    and (p_connection_id is null or connection_id = p_connection_id)
    and status in ('ACTIVE', 'REFRESHING');
  get diagnostics v_count = row_count;

  update orbit_private.github_credential_references r
  set revoked_at = now()
  from public.github_connections c
  where r.connection_id = c.id
    and c.user_id = p_user_id
    and (p_connection_id is null or c.id = p_connection_id)
    and r.revoked_at is null;

  return v_count;
end;
$$;

-- Session-enforcing _v2 authorization state RPCs (prevents cross-session OAuth state reuse).
create or replace function public.orbit_github_find_state_v2(
  p_state_hash text,
  p_user_id uuid,
  p_session_id text,
  p_install boolean
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'state_hash', s.state_hash,
    'user_id', s.user_id,
    'session_id', s.session_id,
    'operation', s.operation,
    'organization_id', s.organization_id,
    'return_to', s.return_to,
    'expires_at', s.expires_at,
    'consumed_at', s.consumed_at
  )
  from orbit_private.github_authorization_states s
  where s.state_hash = p_state_hash
    and s.user_id = p_user_id
    and s.session_id = p_session_id
    and (s.operation = 'install_app') = p_install;
$$;

create or replace function public.orbit_github_consume_state_v2(
  p_state_hash text,
  p_user_id uuid,
  p_session_id text,
  p_install boolean,
  p_consumed_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update orbit_private.github_authorization_states s
  set consumed_at = p_consumed_at
  where s.state_hash = p_state_hash
    and s.user_id = p_user_id
    and s.session_id = p_session_id
    and (s.operation = 'install_app') = p_install
    and s.consumed_at is null
    and s.expires_at > now();
  return found;
end;
$$;

-- Explicit least-privilege RPC grants: service_role only.
revoke all on function public.orbit_github_upsert_credential(uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_github_get_active_credential(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.orbit_github_acquire_refresh_lock(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.orbit_github_release_refresh_lock(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.orbit_github_revoke_user_credentials(uuid, uuid) from public, anon, authenticated;
revoke all on function public.orbit_github_find_state_v2(text, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.orbit_github_consume_state_v2(text, uuid, text, boolean, timestamptz) from public, anon, authenticated;

grant execute on function public.orbit_github_upsert_credential(uuid, uuid, text, text, text, timestamptz) to service_role;
grant execute on function public.orbit_github_get_active_credential(uuid, uuid, text) to service_role;
grant execute on function public.orbit_github_acquire_refresh_lock(uuid, uuid, integer) to service_role;
grant execute on function public.orbit_github_release_refresh_lock(uuid, uuid, text) to service_role;
grant execute on function public.orbit_github_revoke_user_credentials(uuid, uuid) to service_role;
grant execute on function public.orbit_github_find_state_v2(text, uuid, text, boolean) to service_role;
grant execute on function public.orbit_github_consume_state_v2(text, uuid, text, boolean, timestamptz) to service_role;

commit;
