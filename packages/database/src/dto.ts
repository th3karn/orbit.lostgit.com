import type {
  CloudProjectRow,
  DeviceRow,
  NotificationRow,
  OrganizationRow,
  ProfileRow,
  TeamRow,
  UserPreferencesRow,
  WorkspaceRow,
} from "./database.types.js";

export interface ProfileDTO {
  readonly id: string;
  readonly username: string | null;
  readonly displayName: string;
  readonly avatarPath: string | null;
  readonly bio: string | null;
  readonly timezone: string;
  readonly locale: string;
  readonly accountStatus: ProfileRow["account_status"];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserPreferencesDTO {
  readonly theme: UserPreferencesRow["theme"];
  readonly byteUnit: UserPreferencesRow["byte_unit"];
  readonly compactDensity: boolean;
  readonly cloudSyncEnabled: boolean;
  readonly emailSecurityAlerts: boolean;
  readonly emailProductUpdates: boolean;
  readonly defaultOrganizationId: string | null;
  readonly revision: number;
  readonly updatedAt: string;
}

export interface OrganizationDTO {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TeamDTO {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly createdAt: string;
}

export interface DeviceDTO {
  readonly id: string;
  readonly name: string;
  readonly deviceType: DeviceRow["device_type"];
  readonly platform: DeviceRow["platform"];
  readonly appVersion: string;
  readonly status: DeviceRow["status"];
  readonly lastSeenAt: string;
  readonly revokedAt: string | null;
}

export interface WorkspaceDTO {
  readonly id: string;
  readonly organizationId: string | null;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly visibility: WorkspaceRow["visibility"];
  readonly status: WorkspaceRow["status"];
  readonly createdAt: string;
}

export interface CloudProjectDTO {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
  readonly repositoryUrl: string | null;
  readonly framework: string | null;
  readonly packageManager: CloudProjectRow["package_manager"];
  readonly status: CloudProjectRow["status"];
  readonly createdAt: string;
}

export interface NotificationDTO {
  readonly id: string;
  readonly category: NotificationRow["category"];
  readonly title: string;
  readonly body: string;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export function toProfileDTO(row: ProfileRow): ProfileDTO {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarPath: row.avatar_path,
    bio: row.bio,
    timezone: row.timezone,
    locale: row.locale,
    accountStatus: row.account_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toUserPreferencesDTO(row: UserPreferencesRow): UserPreferencesDTO {
  return {
    theme: row.theme,
    byteUnit: row.byte_unit,
    compactDensity: row.compact_density,
    cloudSyncEnabled: row.cloud_sync_enabled,
    emailSecurityAlerts: row.email_security_alerts,
    emailProductUpdates: row.email_product_updates,
    defaultOrganizationId: row.default_organization_id,
    revision: row.revision,
    updatedAt: row.updated_at,
  };
}

export function toOrganizationDTO(row: OrganizationRow): OrganizationDTO {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toTeamDTO(row: TeamRow): TeamDTO {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    createdAt: row.created_at,
  };
}

export function toDeviceDTO(row: DeviceRow): DeviceDTO {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.device_type,
    platform: row.platform,
    appVersion: row.app_version,
    status: row.status,
    lastSeenAt: row.last_seen_at,
    revokedAt: row.revoked_at,
  };
}

export function toWorkspaceDTO(row: WorkspaceRow): WorkspaceDTO {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    visibility: row.visibility,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function toCloudProjectDTO(row: CloudProjectRow): CloudProjectDTO {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    repositoryUrl: row.repository_url,
    framework: row.framework,
    packageManager: row.package_manager,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    body: row.body,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}
