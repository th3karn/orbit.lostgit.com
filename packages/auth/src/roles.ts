import { z } from "zod";

export const ORBIT_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const;
export type OrbitRole = (typeof ORBIT_ROLES)[number];
export const OrbitRoleSchema = z.enum(ORBIT_ROLES);

export const MEMBERSHIP_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];
export const MembershipStatusSchema = z.enum(MEMBERSHIP_STATUSES);

export const ORBIT_PERMISSIONS = [
  "organization:read",
  "organization:update",
  "organization:delete",
  "organization:transfer_ownership",
  "members:read",
  "members:invite",
  "members:update_role",
  "members:suspend",
  "members:remove",
  "teams:read",
  "teams:create",
  "teams:update",
  "teams:delete",
  "teams:manage_members",
  "workspaces:read",
  "workspaces:create",
  "workspaces:update",
  "workspaces:delete",
  "projects:read",
  "projects:create",
  "projects:update",
  "projects:delete",
  "audit:read",
  "settings:read",
  "settings:update",
  "billing:read",
  "billing:manage",
  "billing:invoices:read",
] as const;

export type OrbitPermission = (typeof ORBIT_PERMISSIONS)[number];

export const ROLE_PERMISSION_MATRIX: Readonly<Record<OrbitRole, readonly OrbitPermission[]>> = {
  OWNER: ORBIT_PERMISSIONS,
  ADMIN: [
    "organization:read",
    "organization:update",
    "members:read",
    "members:invite",
    "members:update_role",
    "members:suspend",
    "members:remove",
    "teams:read",
    "teams:create",
    "teams:update",
    "teams:delete",
    "teams:manage_members",
    "workspaces:read",
    "workspaces:create",
    "workspaces:update",
    "workspaces:delete",
    "projects:read",
    "projects:create",
    "projects:update",
    "projects:delete",
    "audit:read",
    "settings:read",
    "settings:update",
    "billing:read",
  ],
  MEMBER: [
    "organization:read",
    "members:read",
    "teams:read",
    "workspaces:read",
    "workspaces:create",
    "workspaces:update",
    "projects:read",
    "projects:create",
    "projects:update",
    "settings:read",
  ],
  VIEWER: [
    "organization:read",
    "members:read",
    "teams:read",
    "workspaces:read",
    "projects:read",
    "settings:read",
  ],
};

export interface AuthorizationSubject {
  readonly userId: string;
  readonly role: OrbitRole;
  readonly status: MembershipStatus;
  readonly mfaLevel?: "aal1" | "aal2";
}

export interface AuthorizationDecision {
  readonly allowed: boolean;
  readonly reason: string;
  readonly code: "OK" | "UNAUTHENTICATED" | "FORBIDDEN" | "MFA_REQUIRED";
}

export function roleHasPermission(role: OrbitRole, permission: OrbitPermission): boolean {
  return ROLE_PERMISSION_MATRIX[role].includes(permission);
}

const ROLE_RANK: Record<OrbitRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MEMBER: 2,
  VIEWER: 1,
};

export function compareRoles(a: OrbitRole, b: OrbitRole): number {
  return ROLE_RANK[a] - ROLE_RANK[b];
}

export function canAssignRole(actorRole: OrbitRole, targetRole: OrbitRole): boolean {
  if (actorRole === "OWNER") {
    return true;
  }
  if (actorRole === "ADMIN") {
    return targetRole !== "OWNER";
  }
  return false;
}

export function authorize(
  subject: AuthorizationSubject | null,
  permission: OrbitPermission,
  options?: { readonly requireMfa?: boolean },
): AuthorizationDecision {
  if (!subject || !subject.userId) {
    return {
      allowed: false,
      code: "UNAUTHENTICATED",
      reason: "Authentication is required to perform this action.",
    };
  }

  if (subject.status !== "ACTIVE") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason: "Membership is suspended and cannot perform organization actions.",
    };
  }

  if (options?.requireMfa && subject.mfaLevel !== "aal2") {
    return {
      allowed: false,
      code: "MFA_REQUIRED",
      reason: "Multi-factor authentication (AAL2) is required for this sensitive action.",
    };
  }

  if (!roleHasPermission(subject.role, permission)) {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason: `Role ${subject.role} does not have permission ${permission}.`,
    };
  }

  return {
    allowed: true,
    code: "OK",
    reason: "Authorized.",
  };
}

export function canRemoveOrDemoteMember(params: {
  readonly actorRole: OrbitRole;
  readonly targetCurrentRole: OrbitRole;
  readonly targetNewRole?: OrbitRole;
  readonly activeOwnerCount: number;
}): AuthorizationDecision {
  const { actorRole, targetCurrentRole, targetNewRole, activeOwnerCount } = params;

  if (actorRole !== "OWNER" && actorRole !== "ADMIN") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason: "Only organization owners or admins can modify memberships.",
    };
  }

  if (targetCurrentRole === "OWNER" && actorRole !== "OWNER") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason: "Admins cannot remove or demote an organization owner.",
    };
  }

  if (targetNewRole === "OWNER" && actorRole !== "OWNER") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason: "Only an existing owner can grant the OWNER role.",
    };
  }

  const removingOwner =
    targetCurrentRole === "OWNER" && (targetNewRole === undefined || targetNewRole !== "OWNER");

  if (removingOwner && activeOwnerCount <= 1) {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason:
        "Cannot remove or demote the sole active owner. Transfer ownership first or delete the organization.",
    };
  }

  return { allowed: true, code: "OK", reason: "Allowed." };
}
