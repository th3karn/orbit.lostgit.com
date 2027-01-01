import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CreateOrganizationSchema,
  CreatePersonalAccessTokenSchema,
  LoginInputSchema,
  SignupInputSchema,
  authorize,
  canAssignRole,
  canRemoveOrDemoteMember,
  evaluateTokenRecord,
  extractTokenPrefix,
  isTokenFormatValid,
  mergePreferenceSync,
  resolvePublicSupabaseEnv,
  resolveServerSupabaseEnv,
  sanitizeRedirectPath,
} from "../src/index.js";

describe("@orbit/auth RBAC & authorization", () => {
  it("enforces OWNER/ADMIN/MEMBER/VIEWER permissions and suspended denial", () => {
    expect(
      authorize({ userId: "u1", role: "OWNER", status: "ACTIVE" }, "organization:delete").allowed,
    ).toBe(true);
    expect(
      authorize({ userId: "u1", role: "ADMIN", status: "ACTIVE" }, "organization:delete").allowed,
    ).toBe(false);
    expect(
      authorize({ userId: "u1", role: "ADMIN", status: "ACTIVE" }, "members:invite").allowed,
    ).toBe(true);
    expect(
      authorize({ userId: "u1", role: "MEMBER", status: "ACTIVE" }, "workspaces:create").allowed,
    ).toBe(true);
    expect(
      authorize({ userId: "u1", role: "VIEWER", status: "ACTIVE" }, "workspaces:create").allowed,
    ).toBe(false);
    expect(
      authorize({ userId: "u1", role: "OWNER", status: "SUSPENDED" }, "organization:read").allowed,
    ).toBe(false);
    expect(authorize(null, "organization:read").code).toBe("UNAUTHENTICATED");
  });

  it("enforces AAL2 MFA when required for sensitive operations", () => {
    expect(
      authorize(
        { userId: "u1", role: "OWNER", status: "ACTIVE", mfaLevel: "aal1" },
        "organization:transfer_ownership",
        { requireMfa: true },
      ).code,
    ).toBe("MFA_REQUIRED");
    expect(
      authorize(
        { userId: "u1", role: "OWNER", status: "ACTIVE", mfaLevel: "aal2" },
        "organization:transfer_ownership",
        { requireMfa: true },
      ).allowed,
    ).toBe(true);
  });

  it("prevents sole active owner removal or demotion and admin-on-owner changes", () => {
    expect(canAssignRole("OWNER", "OWNER")).toBe(true);
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("ADMIN", "MEMBER")).toBe(true);
    expect(canAssignRole("MEMBER", "VIEWER")).toBe(false);

    expect(
      canRemoveOrDemoteMember({
        actorRole: "OWNER",
        targetCurrentRole: "OWNER",
        targetNewRole: "ADMIN",
        activeOwnerCount: 1,
      }).allowed,
    ).toBe(false);

    expect(
      canRemoveOrDemoteMember({
        actorRole: "OWNER",
        targetCurrentRole: "OWNER",
        targetNewRole: "ADMIN",
        activeOwnerCount: 2,
      }).allowed,
    ).toBe(true);

    expect(
      canRemoveOrDemoteMember({
        actorRole: "ADMIN",
        targetCurrentRole: "OWNER",
        activeOwnerCount: 2,
      }).allowed,
    ).toBe(false);
  });
});

describe("@orbit/auth env resolution & secret protection", () => {
  it("distinguishes LOCAL_ONLY, CLOUD_NOT_CONFIGURED, CLOUD_CONFIGURED, and MISCONFIGURED", () => {
    expect(resolvePublicSupabaseEnv({ ORBIT_LOCAL_ONLY: "true" }).state).toBe("LOCAL_ONLY");
    expect(resolvePublicSupabaseEnv({}).state).toBe("CLOUD_NOT_CONFIGURED");
    expect(
      resolvePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      }).state,
    ).toBe("MISCONFIGURED");
    expect(
      resolvePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key",
      }).state,
    ).toBe("CLOUD_CONFIGURED");
  });

  it("refuses secret/service-role keys in NEXT_PUBLIC_* variables", () => {
    expect(
      resolvePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_should_never_be_public",
      }).state,
    ).toBe("MISCONFIGURED");

    expect(
      resolveServerSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ok",
        NEXT_PUBLIC_SUPABASE_SECRET_KEY: "sb_secret_oops",
      }).state,
    ).toBe("MISCONFIGURED");
  });
});

describe("@orbit/auth schemas, redirect safety, PAT evaluation & sync conflicts", () => {
  it("validates auth and resource schemas cleanly", () => {
    expect(LoginInputSchema.safeParse({ email: "dev@orbit.test", password: "x" }).success).toBe(
      true,
    );
    expect(
      SignupInputSchema.safeParse({
        email: "dev@orbit.test",
        password: "short",
        displayName: "Dev",
        acceptTerms: true,
      }).success,
    ).toBe(false);
    expect(
      CreateOrganizationSchema.safeParse({ name: "LostGit", slug: "lostgit-labs" }).success,
    ).toBe(true);
    expect(
      CreatePersonalAccessTokenSchema.safeParse({
        name: "Laptop CLI",
        scopes: ["profile:read"],
        expiresInDays: 30,
      }).success,
    ).toBe(true);
  });

  it("blocks open redirects and only permits safe internal prefixes", () => {
    expect(sanitizeRedirectPath("https://evil.example")).toBe("/app");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/app");
    expect(sanitizeRedirectPath("/\\evil")).toBe("/app");
    expect(sanitizeRedirectPath("/app/settings/security")).toBe("/app/settings/security");
    expect(sanitizeRedirectPath("/auth/device?code=abc")).toBe("/auth/device?code=abc");
  });

  it("evaluates personal access token format, revocation, expiry, and scopes", () => {
    const sampleToken = "orb_pat_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
    expect(isTokenFormatValid(sampleToken)).toBe(true);
    expect(extractTokenPrefix(sampleToken)).toBe("orb_pat_ABCDEFGH");

    const base = {
      id: "t1",
      userId: "u1",
      prefix: "orb_pat_ABCDEFGH",
      tokenHash: "a".repeat(64),
      scopes: ["profile:read"] as const,
      expiresAt: "2030-01-01T00:00:00.000Z",
      revokedAt: null,
    };

    expect(
      evaluateTokenRecord({
        record: base,
        presentedHashHex: "a".repeat(64),
        requiredScope: "profile:read",
        now: new Date("2026-01-01T00:00:00.000Z"),
      }).valid,
    ).toBe(true);

    expect(
      evaluateTokenRecord({
        record: base,
        presentedHashHex: "a".repeat(64),
        requiredScope: "workspaces:write",
        now: new Date("2026-01-01T00:00:00.000Z"),
      }).code,
    ).toBe("FORBIDDEN");

    expect(
      evaluateTokenRecord({
        record: { ...base, revokedAt: "2026-01-01T00:00:00.000Z" },
        presentedHashHex: "a".repeat(64),
      }).code,
    ).toBe("TOKEN_REVOKED");

    expect(
      evaluateTokenRecord({
        record: { ...base, expiresAt: "2025-01-01T00:00:00.000Z" },
        presentedHashHex: "a".repeat(64),
        now: new Date("2026-01-01T00:00:00.000Z"),
      }).code,
    ).toBe("SESSION_EXPIRED");
  });

  it("detects concurrent preference sync conflicts without silent overwrites", () => {
    const local = {
      theme: "light" as const,
      byteUnit: "iec" as const,
      compactDensity: false,
      revision: 1,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const remote = {
      theme: "dark" as const,
      byteUnit: "iec" as const,
      compactDensity: true,
      revision: 2,
      updatedAt: "2026-01-02T00:00:00.000Z",
    };

    expect(
      mergePreferenceSync({
        syncEnabled: false,
        local,
        remote,
        expectedRemoteRevision: 1,
      }).status,
    ).toBe("SKIPPED_DISABLED");

    const conflict = mergePreferenceSync({
      syncEnabled: true,
      local,
      remote,
      expectedRemoteRevision: 1,
    });
    expect(conflict.status).toBe("CONFLICT");
    expect(conflict.conflictFields).toEqual(["theme", "compactDensity"]);

    const applied = mergePreferenceSync({
      syncEnabled: true,
      local,
      remote,
      expectedRemoteRevision: 2,
    });
    expect(applied.status).toBe("APPLIED");
    expect(applied.resolved.revision).toBe(3);
  });
});

/**
 * Removes SQL line (`--`) and block (`/* ... *\/`, nested-safe) comments while preserving
 * single-quoted string literals and dollar-quoted blocks (`$$...$$` / `$tag$...$tag$`).
 */
function stripSqlComments(sql: string): string {
  let out = "";
  let i = 0;
  let blockDepth = 0;
  let inSingleQuote = false;
  let dollarTag: string | null = null;

  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1] ?? "";

    if (blockDepth > 0) {
      if (ch === "/" && next === "*") {
        blockDepth++;
        i += 2;
      } else if (ch === "*" && next === "/") {
        blockDepth--;
        i += 2;
      } else {
        if (ch === "\n") out += "\n";
        i++;
      }
      continue;
    }

    if (dollarTag !== null) {
      if (sql.startsWith(dollarTag, i)) {
        out += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
      } else {
        out += ch;
        i++;
      }
      continue;
    }

    if (inSingleQuote) {
      out += ch;
      if (ch === "'" && next === "'") {
        out += next;
        i += 2;
      } else if (ch === "'") {
        inSingleQuote = false;
        i++;
      } else {
        i++;
      }
      continue;
    }

    if (ch === "-" && next === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      blockDepth = 1;
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "$") {
      const tagMatch = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
      if (tagMatch) {
        dollarTag = tagMatch[0];
        out += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }

    out += ch;
    i++;
  }

  return out;
}

function validateOrderedMigrations(files: readonly string[]): {
  ok: boolean;
  reason?: string;
} {
  const seen = new Set<number>();
  let expected = 1;
  for (const file of files) {
    const m = /^(\d{4})_[a-z0-9_]+\.sql$/.exec(file);
    if (!m) return { ok: false, reason: `Non-numbered migration file: ${file}` };
    const num = Number.parseInt(m[1]!, 10);
    if (seen.has(num)) return { ok: false, reason: `Duplicate migration version: ${m[1]}` };
    if (num !== expected) return { ok: false, reason: `Out-of-order migration: ${file}` };
    seen.add(num);
    expected++;
  }
  return { ok: true };
}

function extractFunctionHeaders(executableSql: string): string[] {
  const headers: string[] = [];
  const fnRe = /\bcreate\s+(?:or\s+replace\s+)?function\b/gi;
  let match: RegExpExecArray | null;
  while ((match = fnRe.exec(executableSql)) !== null) {
    const start = match.index;
    const asMatch = /\bas\s+\$[A-Za-z_]*\$/i.exec(executableSql.slice(start));
    if (asMatch) {
      headers.push(executableSql.slice(start, start + asMatch.index));
    }
  }
  return headers;
}

describe("Supabase migration static policy checks", () => {
  it("verifies ordered migrations 0001-0018 enable RLS, lock SECURITY DEFINER search_path, and omit hardcoded secrets", () => {
    const migrationsDir = fileURLToPath(new URL("../../../supabase/migrations", import.meta.url));
    const files = fs.readdirSync(migrationsDir).sort();
    expect(files).toEqual([
      "0001_phase1_boundary.sql",
      "0002_core_schemas_and_profiles.sql",
      "0003_organizations_and_teams.sql",
      "0004_devices_workspaces_and_governance.sql",
      "0005_rls_and_grants.sql",
      "0006_storage_buckets_and_policies.sql",
      "0007_github_integration.sql",
      "0008_cloud_workspace_infrastructure.sql",
      "0009_orbit_studio.sql",
      "0010_remote_builds_and_caching.sql",
      "0011_self_host_and_operations.sql",
      "0012_monetization_billing_and_metering.sql",
      "0013_github_private_rpc.sql",
      "0014_security_hardening_and_rls_fixes.sql",
      "0015_service_role_table_grants.sql",
      "0016_github_encrypted_credentials.sql",
      "0017_github_repository_authorization.sql",
      "0018_github_anonymous_privilege_hardening.sql",
    ]);
    expect(validateOrderedMigrations(files)).toEqual({ ok: true });

    const rawAllSql = files
      .map((file) => fs.readFileSync(path.join(migrationsDir, file), "utf8"))
      .join("\n");
    const execSql = stripSqlComments(rawAllSql);

    expect(execSql.toLowerCase()).toContain("enable row level security");
    expect(execSql.toLowerCase()).toContain("revoke all on all tables in schema public from anon");
    expect(execSql.toLowerCase()).toContain("public = false");
    expect(execSql.toLowerCase()).toContain("security_invoker = true");
    expect(rawAllSql).not.toMatch(/sb_secret_[A-Za-z0-9]+/);
    expect(rawAllSql).not.toMatch(/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/);

    // Every executable SECURITY DEFINER function header must explicitly set search_path = ''
    const definerHeaders = extractFunctionHeaders(execSql).filter((h) =>
      /\bsecurity\s+definer\b/i.test(h),
    );
    expect(definerHeaders.length).toBeGreaterThanOrEqual(15);
    for (const header of definerHeaders) {
      expect(header.toLowerCase(), `Missing set search_path = '' in:\n${header}`).toMatch(
        /set\s+search_path\s*=\s*''/,
      );
    }
  });

  it("distinguishes SQL comments from executable SQL and catches duplicate/unnumbered migrations", () => {
    const sample = `
      -- security definer should be ignored in line comments
      /* nested /* security definer */ comment */
      create or replace function public.ok_fn()
      returns boolean language sql security definer set search_path = '' as $$ select true; $$;
      create or replace function public.bad_fn()
      returns boolean language sql security definer as $$ select false; $$;
    `;
    const exec = stripSqlComments(sample);
    expect(exec).not.toContain("ignored in line comments");
    expect(exec).not.toContain("nested");
    const definers = extractFunctionHeaders(exec).filter((h) => /\bsecurity\s+definer\b/i.test(h));
    expect(definers).toHaveLength(2);
    expect(definers[0]).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(definers[1]).not.toMatch(/set\s+search_path\s*=\s*''/i);

    expect(
      validateOrderedMigrations([
        "0001_a.sql",
        "0002_b.sql",
        "Orbit-Complete-Database-0001-0014.sql",
      ]).ok,
    ).toBe(false);
    expect(validateOrderedMigrations(["0001_a.sql", "0001_dup.sql"]).ok).toBe(false);
    expect(validateOrderedMigrations(["0001_a.sql", "0003_gap.sql"]).ok).toBe(false);
  });
});
