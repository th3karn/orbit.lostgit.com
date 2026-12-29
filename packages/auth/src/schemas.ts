import { z } from "zod";
import { OrbitRoleSchema } from "./roles.js";

export const TOKEN_SCOPES = [
  "profile:read",
  "organizations:read",
  "workspaces:read",
  "workspaces:write",
  "projects:read",
  "projects:write",
  "devices:read",
  "devices:write",
  "preferences:read",
  "preferences:write",
  "notifications:read",
  "activity:read",
] as const;

export type TokenScope = (typeof TOKEN_SCOPES)[number];
export const TokenScopeSchema = z.enum(TOKEN_SCOPES);

export const SlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must contain lowercase letters, numbers, and hyphens");

export const EmailSchema = z.string().trim().toLowerCase().email().max(254);

export const PasswordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128, "Password must be at most 128 characters");

export const LoginInputSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, "Password is required").max(128),
  next: z.string().optional(),
});

export const SignupInputSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  displayName: z.string().trim().min(1).max(80),
  acceptTerms: z.literal(true, {
    message: "You must acknowledge the privacy notice and terms of use.",
  }),
});

export const ForgotPasswordInputSchema = z.object({
  email: EmailSchema,
});

export const ResetPasswordInputSchema = z
  .object({
    password: PasswordSchema,
    confirmPassword: PasswordSchema,
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const ProfileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(39)
      .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/)
      .optional(),
    bio: z.string().trim().max(300).nullable().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    locale: z.string().trim().min(2).max(16).optional(),
  })
  .strict();

export const UserPreferencesUpdateSchema = z
  .object({
    theme: z.enum(["dark", "light", "system"]).optional(),
    byteUnit: z.enum(["iec", "si"]).optional(),
    compactDensity: z.boolean().optional(),
    cloudSyncEnabled: z.boolean().optional(),
    emailSecurityAlerts: z.boolean().optional(),
    emailProductUpdates: z.boolean().optional(),
    defaultOrganizationId: z.string().uuid().nullable().optional(),
    expectedRevision: z.number().int().min(0).optional(),
  })
  .strict();

export const CreateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    slug: SlugSchema,
    description: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export const UpdateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    slug: SlugSchema.optional(),
    description: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export const InviteMemberSchema = z
  .object({
    email: EmailSchema,
    role: OrbitRoleSchema.refine((r) => r !== "OWNER", {
      message: "Cannot invite directly as OWNER. Transfer ownership explicitly after joining.",
    }),
  })
  .strict();

export const UpdateMemberRoleSchema = z
  .object({
    role: OrbitRoleSchema.optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  })
  .strict();

export const CreateTeamSchema = z
  .object({
    organizationId: z.string().uuid(),
    name: z.string().trim().min(2).max(80),
    slug: SlugSchema,
    description: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export const RegisterDeviceSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    deviceType: z.enum(["desktop", "cli", "browser"]),
    platform: z.enum(["windows", "macos", "linux", "web"]),
    appVersion: z.string().trim().min(1).max(32),
  })
  .strict();

export const CreatePersonalAccessTokenSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    scopes: z.array(TokenScopeSchema).min(1).max(TOKEN_SCOPES.length),
    expiresInDays: z.number().int().min(1).max(365),
  })
  .strict();

export const CreateWorkspaceSchema = z
  .object({
    organizationId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(80),
    slug: SlugSchema,
    description: z.string().trim().max(400).nullable().optional(),
    visibility: z.enum(["private", "organization"]).default("private"),
  })
  .strict();

export const CreateCloudProjectSchema = z
  .object({
    workspaceId: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    repositoryUrl: z.string().url().max(300).nullable().optional(),
    framework: z.string().trim().max(40).nullable().optional(),
    packageManager: z.enum(["npm", "pnpm", "yarn", "bun", "unknown"]).default("unknown"),
  })
  .strict();

export const AccountExportRequestSchema = z
  .object({
    format: z.enum(["json"]).default("json"),
    includeActivityLogs: z.boolean().default(true),
  })
  .strict();

export const AccountDeletionRequestSchema = z
  .object({
    confirmationPhrase: z.literal("DELETE MY ORBIT ACCOUNT"),
    reason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const SAFE_REDIRECT_PREFIXES = ["/app", "/auth", "/doc", "/download", "/pricing"] as const;

export function sanitizeRedirectPath(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (/^\/[a-zA-Z]+:/.test(trimmed) || trimmed.includes("\n") || trimmed.includes("\r")) {
    return fallback;
  }
  const allowed = SAFE_REDIRECT_PREFIXES.some(
    (prefix) =>
      trimmed === prefix || trimmed.startsWith(`${prefix}/`) || trimmed.startsWith(`${prefix}?`),
  );
  return allowed ? trimmed : fallback;
}
