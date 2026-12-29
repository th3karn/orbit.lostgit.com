export interface GitHubPermissionSpec {
  readonly permission: string;
  readonly access: "read";
  readonly requiredFor: string;
  readonly apiOperations: readonly string[];
  readonly optional: boolean;
  readonly unavailableBehavior: string;
}

/**
 * Least-privilege GitHub App permissions for Phase 09 (STRICTLY read-only).
 */
export const PHASE9_GITHUB_APP_PERMISSIONS: readonly GitHubPermissionSpec[] = [
  {
    permission: "metadata",
    access: "read",
    requiredFor: "Repository discovery, branch listing, commit metadata, and installation checks",
    apiOperations: [
      "GET /user/installations",
      "GET /user/installations/{installation_id}/repositories",
      "GET /repos/{owner}/{repo}",
      "GET /repos/{owner}/{repo}/branches",
      "GET /repos/{owner}/{repo}/commits",
    ],
    optional: false,
    unavailableBehavior: "Repository integration cannot operate without read-only metadata access.",
  },
  {
    permission: "contents",
    access: "read",
    requiredFor:
      "Read-only file explorer, package.json / lockfile analysis, monorepo detection, and runtime detection",
    apiOperations: [
      "GET /repos/{owner}/{repo}/git/trees/{tree_sha}",
      "GET /repos/{owner}/{repo}/contents/{path}",
    ],
    optional: false,
    unavailableBehavior:
      "Discovery works, but file previews, framework detection, and dependency intelligence return ANALYSIS_PARTIAL.",
  },
] as const;

export const PHASE9_WEBHOOK_EVENTS = [
  "installation",
  "installation_repositories",
  "repository",
  "push",
  "github_app_authorization",
] as const;

export type Phase9WebhookEvent = (typeof PHASE9_WEBHOOK_EVENTS)[number];

export const PHASE9_WEBHOOK_EVENT_SET = new Set<string>(PHASE9_WEBHOOK_EVENTS);

export interface PrivateRepositoryAccessInput {
  readonly orbitUserId: string | null;
  readonly hasActiveOrbitMembership: boolean;
  readonly githubConnectionStatus: string;
  readonly installationStatus: string;
  readonly installationRepositorySelected: boolean;
  readonly githubUserHasRepoAccess: boolean;
  readonly repositoryConnectionStatus: string;
}

export interface PrivateRepositoryAccessDecision {
  readonly allowed: boolean;
  readonly reason: string;
  readonly code:
    | "OK"
    | "UNAUTHENTICATED"
    | "FORBIDDEN"
    | "GITHUB_NOT_CONNECTED"
    | "REAUTHORIZATION_REQUIRED"
    | "INSTALLATION_SUSPENDED"
    | "INSTALLATION_REVOKED"
    | "REPOSITORY_ACCESS_DENIED";
}

/**
 * Evaluates EVERY required authorization gate for private repository access.
 * Installation-wide access NEVER automatically grants access to an Orbit user.
 */
export function evaluatePrivateRepositoryAccess(
  input: PrivateRepositoryAccessInput,
): PrivateRepositoryAccessDecision {
  if (!input.orbitUserId) {
    return { allowed: false, code: "UNAUTHENTICATED", reason: "Orbit authentication is required." };
  }
  if (!input.hasActiveOrbitMembership) {
    return {
      allowed: false,
      code: "FORBIDDEN",
      reason: "Active Orbit tenant membership is required.",
    };
  }
  if (input.githubConnectionStatus === "REAUTHORIZATION_REQUIRED") {
    return {
      allowed: false,
      code: "REAUTHORIZATION_REQUIRED",
      reason: "GitHub account authorization must be refreshed.",
    };
  }
  if (input.githubConnectionStatus !== "CONNECTED") {
    return {
      allowed: false,
      code: "GITHUB_NOT_CONNECTED",
      reason: "An active connected GitHub account is required.",
    };
  }
  if (input.installationStatus === "SUSPENDED") {
    return {
      allowed: false,
      code: "INSTALLATION_SUSPENDED",
      reason: "The GitHub App installation is currently suspended.",
    };
  }
  if (input.installationStatus !== "ACTIVE") {
    return {
      allowed: false,
      code: "INSTALLATION_REVOKED",
      reason: "The GitHub App installation is not active.",
    };
  }
  if (!input.installationRepositorySelected || !input.githubUserHasRepoAccess) {
    return {
      allowed: false,
      code: "REPOSITORY_ACCESS_DENIED",
      reason:
        "Repository is not authorized for both the installation and the signed-in GitHub user.",
    };
  }
  if (input.repositoryConnectionStatus !== "ACTIVE") {
    return {
      allowed: false,
      code: "REPOSITORY_ACCESS_DENIED",
      reason: "Repository connection in Orbit is inactive or revoked.",
    };
  }
  return { allowed: true, code: "OK", reason: "Authorized." };
}
