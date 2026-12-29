-- Orbit Phase 08 — Migration 0006: Private Supabase Storage Buckets & Policies
-- All buckets are private by default with strict size and MIME restrictions.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('user-assets', 'user-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('organization-assets', 'organization-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('account-exports', 'account-exports', false, 10485760, array['application/json', 'application/zip'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- user-assets: path prefix must equal authenticated user's UUID (<user_id>/...)
create policy user_assets_select on storage.objects for select to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- organization-assets: path prefix must equal organization UUID (<org_id>/...)
create policy org_assets_select on storage.objects for select to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and orbit_private.is_org_member(((storage.foldername(name))[1])::uuid, (select auth.uid()))
  );
create policy org_assets_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );
create policy org_assets_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );

-- account-exports: users may read only their own export archives; server-side writes use secret key.
create policy account_exports_select on storage.objects for select to authenticated
  using (bucket_id = 'account-exports' and (storage.foldername(name))[1] = (select auth.uid())::text);
