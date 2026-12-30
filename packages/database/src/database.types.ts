/**
 * MANUALLY AUTHORED SCHEMA CONTRACT — Phase 08.
 *
 * Notice: Local Supabase CLI / Docker were unavailable on the development host,
 * so these types were authored directly against supabase/migrations/0002..0014.
 * Replace this file by running `pnpm db:types` once local Supabase is running.
 *
 * Note: Row/Insert/Update types use `type` aliases (not `interface`) so they
 * satisfy @supabase/postgrest-js GenericTable (`Record<string, unknown>`).
 */
import type { MembershipStatus, OrbitRole, TokenScope } from "@orbit/auth";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type TableDef<
  Row extends Record<string, unknown>,
  Insert extends Record<string, unknown>,
  Update extends Record<string, unknown>,
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type ProfileRow = {
  id: string;
  username: string | null;
  display_name: string;
  avatar_path: string | null;
  bio: string | null;
  timezone: string;
  locale: string;
  account_status: "ACTIVE" | "DELETION_PENDING" | "SUSPENDED";
  created_at: string;
  updated_at: string;
};

export type UserPreferencesRow = {
  user_id: string;
  theme: "dark" | "light" | "system";
  byte_unit: "iec" | "si";
  compact_density: boolean;
  cloud_sync_enabled: boolean;
  email_security_alerts: boolean;
  email_product_updates: boolean;
  default_organization_id: string | null;
  revision: number;
  updated_at: string;
};

export type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  avatar_path: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type OrganizationMemberRow = {
  organization_id: string;
  user_id: string;
  role: OrbitRole;
  status: MembershipStatus;
  invited_by: string | null;
  joined_at: string;
  updated_at: string;
};

export type OrganizationInvitationRow = {
  id: string;
  organization_id: string;
  email: string;
  role: Exclude<OrbitRole, "OWNER">;
  token_hash: string;
  invited_by: string;
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expires_at: string;
  accepted_by: string | null;
  accepted_at: string | null;
  created_at: string;
};

export type TeamRow = {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type TeamMemberRow = {
  team_id: string;
  user_id: string;
  role: "MAINTAINER" | "MEMBER";
  added_at: string;
};

export type DeviceRow = {
  id: string;
  user_id: string;
  name: string;
  device_type: "desktop" | "cli" | "browser";
  platform: "windows" | "macos" | "linux" | "web";
  app_version: string;
  status: "ACTIVE" | "REVOKED";
  last_seen_at: string;
  revoked_at: string | null;
  created_at: string;
};

export type WorkspaceRow = {
  id: string;
  owner_user_id: string;
  organization_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  visibility: "private" | "organization";
  status: "DRAFT" | "PLANNED" | "ARCHIVED";
  created_at: string;
  updated_at: string;
};

export type WorkspaceMemberRow = {
  workspace_id: string;
  user_id: string;
  role: OrbitRole;
  added_at: string;
};

export type CloudProjectRow = {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  organization_id: string | null;
  name: string;
  repository_url: string | null;
  framework: string | null;
  package_manager: "npm" | "pnpm" | "yarn" | "bun" | "unknown";
  status: "REGISTERED" | "ARCHIVED";
  created_at: string;
  updated_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  organization_id: string | null;
  category: "security" | "organization" | "workspace" | "system";
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

export type NotificationPreferencesRow = {
  user_id: string;
  security_in_app: boolean;
  security_email: boolean;
  organization_in_app: boolean;
  organization_email: boolean;
  product_updates_email: boolean;
  updated_at: string;
};

export type AuditLogRow = {
  id: string;
  actor_user_id: string | null;
  organization_id: string | null;
  event_type: string;
  target_type: string;
  target_id: string | null;
  request_id: string | null;
  metadata: Json;
  created_at: string;
};

export type SyncPreferencesRow = {
  user_id: string;
  enabled: boolean;
  theme: "dark" | "light" | "system";
  byte_unit: "iec" | "si";
  compact_density: boolean;
  revision: number;
  last_device_id: string | null;
  updated_at: string;
};

export type AccountExportRequestRow = {
  id: string;
  user_id: string;
  status: "PENDING" | "PROCESSING" | "READY" | "FAILED" | "EXPIRED";
  format: "json";
  include_activity_logs: boolean;
  storage_path: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AccountDeletionRequestRow = {
  id: string;
  user_id: string;
  status: "REQUESTED" | "CANCELLED" | "PROCESSING" | "COMPLETED";
  reason: string | null;
  scheduled_for: string;
  created_at: string;
  updated_at: string;
};

export type UserConsentRow = {
  id: string;
  user_id: string;
  consent_type: "terms" | "privacy" | "cloud_sync" | "product_emails";
  version: string;
  granted: boolean;
  granted_at: string;
};

export type PersonalAccessTokenPublicRow = {
  id: string;
  user_id: string;
  name: string;
  token_prefix: string;
  scopes: TokenScope[];
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export type PrivatePersonalAccessTokenRow = PersonalAccessTokenPublicRow & {
  token_hash: string;
};

export type PrivateDeviceAuthorizationRow = {
  id: string;
  user_code_hash: string;
  device_code_hash: string;
  user_id: string | null;
  device_name: string;
  device_type: "desktop" | "cli";
  status: "PENDING" | "APPROVED" | "DENIED" | "EXPIRED" | "CONSUMED";
  expires_at: string;
  created_at: string;
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      profiles: TableDef<ProfileRow, Partial<ProfileRow> & { id: string }, Partial<ProfileRow>>;
      user_preferences: TableDef<
        UserPreferencesRow,
        Partial<UserPreferencesRow> & { user_id: string },
        Partial<UserPreferencesRow>
      >;
      organizations: TableDef<
        OrganizationRow,
        Pick<OrganizationRow, "name" | "slug" | "created_by"> & Partial<OrganizationRow>,
        Partial<OrganizationRow>
      >;
      organization_members: TableDef<
        OrganizationMemberRow,
        Pick<OrganizationMemberRow, "organization_id" | "user_id" | "role"> &
          Partial<OrganizationMemberRow>,
        Partial<OrganizationMemberRow>
      >;
      organization_invitations: TableDef<
        OrganizationInvitationRow,
        Pick<
          OrganizationInvitationRow,
          "organization_id" | "email" | "role" | "token_hash" | "invited_by" | "expires_at"
        > &
          Partial<OrganizationInvitationRow>,
        Partial<OrganizationInvitationRow>
      >;
      teams: TableDef<
        TeamRow,
        Pick<TeamRow, "organization_id" | "name" | "slug" | "created_by"> & Partial<TeamRow>,
        Partial<TeamRow>
      >;
      team_members: TableDef<
        TeamMemberRow,
        Pick<TeamMemberRow, "team_id" | "user_id"> & Partial<TeamMemberRow>,
        Partial<TeamMemberRow>
      >;
      devices: TableDef<
        DeviceRow,
        Pick<DeviceRow, "user_id" | "name" | "device_type" | "platform" | "app_version"> &
          Partial<DeviceRow>,
        Partial<DeviceRow>
      >;
      workspaces: TableDef<
        WorkspaceRow,
        Pick<WorkspaceRow, "owner_user_id" | "name" | "slug"> & Partial<WorkspaceRow>,
        Partial<WorkspaceRow>
      >;
      workspace_members: TableDef<
        WorkspaceMemberRow,
        Pick<WorkspaceMemberRow, "workspace_id" | "user_id" | "role">,
        Partial<WorkspaceMemberRow>
      >;
      cloud_projects: TableDef<
        CloudProjectRow,
        Pick<CloudProjectRow, "workspace_id" | "owner_user_id" | "name"> & Partial<CloudProjectRow>,
        Partial<CloudProjectRow>
      >;
      notifications: TableDef<
        NotificationRow,
        Pick<NotificationRow, "user_id" | "category" | "title" | "body"> & Partial<NotificationRow>,
        Partial<NotificationRow>
      >;
      notification_preferences: TableDef<
        NotificationPreferencesRow,
        Partial<NotificationPreferencesRow> & { user_id: string },
        Partial<NotificationPreferencesRow>
      >;
      audit_logs: TableDef<
        AuditLogRow,
        Pick<AuditLogRow, "event_type" | "target_type"> & Partial<AuditLogRow>,
        Record<string, never>
      >;
      sync_preferences: TableDef<
        SyncPreferencesRow,
        Partial<SyncPreferencesRow> & { user_id: string },
        Partial<SyncPreferencesRow>
      >;
      account_export_requests: TableDef<
        AccountExportRequestRow,
        Pick<AccountExportRequestRow, "user_id"> & Partial<AccountExportRequestRow>,
        Partial<AccountExportRequestRow>
      >;
      account_deletion_requests: TableDef<
        AccountDeletionRequestRow,
        Pick<AccountDeletionRequestRow, "user_id" | "scheduled_for"> &
          Partial<AccountDeletionRequestRow>,
        Partial<AccountDeletionRequestRow>
      >;
      user_consents: TableDef<
        UserConsentRow,
        Pick<UserConsentRow, "user_id" | "consent_type" | "version" | "granted"> &
          Partial<UserConsentRow>,
        Record<string, never>
      >;
    };
    Views: {
      personal_access_tokens_public: {
        Row: PersonalAccessTokenPublicRow;
        Relationships: [];
      };
    };
    Functions: {
      create_organization_with_owner: {
        Args: { p_name: string; p_slug: string; p_description?: string | null };
        Returns: OrganizationRow;
      };
      transfer_organization_ownership: {
        Args: { p_organization_id: string; p_new_owner_user_id: string };
        Returns: boolean;
      };
      accept_organization_invitation: {
        Args: { p_token_hash: string };
        Returns: OrganizationMemberRow;
      };
      am_i_instance_operator: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      am_i_platform_finance_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      orbit_github_create_state: {
        Args: {
          p_state_hash: string;
          p_user_id: string;
          p_session_id: string;
          p_operation: string;
          p_organization_id: string | null;
          p_return_to: string;
          p_expires_at: string;
        };
        Returns: undefined;
      };
      orbit_github_find_state: {
        Args: { p_state_hash: string; p_user_id: string; p_install: boolean };
        Returns: Json | null;
      };
      orbit_github_consume_state: {
        Args: {
          p_state_hash: string;
          p_user_id: string;
          p_install: boolean;
          p_consumed_at: string;
        };
        Returns: boolean;
      };
      orbit_github_enqueue_webhook: {
        Args: {
          p_delivery_id: string;
          p_event_name: string;
          p_action: string | null;
          p_installation_id: number | null;
          p_repository_id: number | null;
          p_job_type: string;
          p_dedup_key: string;
        };
        Returns: string;
      };
      orbit_create_personal_access_token: {
        Args: {
          p_user_id: string;
          p_name: string;
          p_token_prefix: string;
          p_token_hash: string;
          p_scopes: string[];
          p_expires_at: string;
        };
        Returns: Json;
      };
      orbit_revoke_personal_access_token: {
        Args: { p_user_id: string; p_token_id: string };
        Returns: Json | null;
      };
    };
    Enums: {
      orbit_role: OrbitRole;
      membership_status: MembershipStatus;
    };
    CompositeTypes: Record<string, never>;
  };
  orbit_private: {
    Tables: {
      personal_access_tokens: TableDef<
        PrivatePersonalAccessTokenRow,
        Pick<
          PrivatePersonalAccessTokenRow,
          "user_id" | "name" | "token_prefix" | "token_hash" | "scopes" | "expires_at"
        > &
          Partial<PrivatePersonalAccessTokenRow>,
        Partial<PrivatePersonalAccessTokenRow>
      >;
      device_authorizations: TableDef<
        PrivateDeviceAuthorizationRow,
        Pick<
          PrivateDeviceAuthorizationRow,
          "user_code_hash" | "device_code_hash" | "device_name" | "device_type" | "expires_at"
        > &
          Partial<PrivateDeviceAuthorizationRow>,
        Partial<PrivateDeviceAuthorizationRow>
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
