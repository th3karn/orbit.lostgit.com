import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const migrationsDir = path.join(repoRoot, "supabase", "migrations");
const setupSqlPath = path.join(
  repoRoot,
  "supabase",
  "setup",
  "Orbit-Complete-Database-0001-0014.sql",
);
const configTomlPath = path.join(repoRoot, "supabase", "config.toml");

function readMigrations(): Array<{ name: string; content: string }> {
  return fs
    .readdirSync(migrationsDir)
    .sort()
    .map((name) => ({
      name,
      content: fs.readFileSync(path.join(migrationsDir, name), "utf8"),
    }));
}

/**
 * Strips SQL `--` and nested `/* ... *\/` comments while keeping single-quoted
 * and dollar-quoted (`$$...$$` / `$tag$...$tag$`) literals intact.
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

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function extractFunctionHeaders(executableSql: string): Array<{ name: string; header: string }> {
  const headers: Array<{ name: string; header: string }> = [];
  const fnRe = /\bcreate\s+(?:or\s+replace\s+)?function\s+([\w.]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = fnRe.exec(executableSql)) !== null) {
    const start = match.index;
    const asMatch = /\bas\s+\$[A-Za-z_]*\$/i.exec(executableSql.slice(start));
    if (asMatch) {
      headers.push({
        name: match[1]!,
        header: executableSql.slice(start, start + asMatch.index),
      });
    }
  }
  return headers;
}

function findOrderingIssue(files: readonly string[]): string | null {
  const seen = new Set<number>();
  let expected = 1;
  for (const file of files) {
    const m = /^(\d{4})_[a-z0-9_]+\.sql$/.exec(file);
    if (!m) return `Unexpected non-numbered file in migrations/: ${file}`;
    const version = Number.parseInt(m[1]!, 10);
    if (seen.has(version)) return `Duplicate migration version prefix: ${m[1]}`;
    if (version !== expected) {
      return `Expected migration ${String(expected).padStart(4, "0")} but found ${file}`;
    }
    seen.add(version);
    expected++;
  }
  return null;
}

describe("Supabase migration static security & integrity audit (0001..0018)", () => {
  const migrations = readMigrations();
  const combinedRaw = migrations.map((m) => `-- ${m.name}\n${m.content}`).join("\n\n");
  const combinedExec = migrations.map((m) => stripSqlComments(m.content)).join("\n\n");

  it("contains exactly numbered contiguous migrations 0001..0018 and keeps combined SQL in supabase/setup", () => {
    const files = migrations.map((m) => m.name);
    expect(findOrderingIssue(files)).toBeNull();
    expect(files.length).toBe(18);
    expect(files[0]).toBe("0001_phase1_boundary.sql");
    expect(files.at(-1)).toBe("0018_github_anonymous_privilege_hardening.sql");
    expect(fs.existsSync(path.join(migrationsDir, "Orbit-Complete-Database-0001-0014.sql"))).toBe(
      false,
    );
    expect(fs.existsSync(setupSqlPath)).toBe(true);
  });

  it("keeps orbit_private outside PostgREST exposed schemas in config.toml", () => {
    const toml = fs.readFileSync(configTomlPath, "utf8");
    const match = /schemas\s*=\s*\[([^\]]+)\]/.exec(toml);
    expect(match, "Missing schemas array in supabase/config.toml").not.toBeNull();
    expect(match?.[1]).not.toContain("orbit_private");
  });

  it("has zero direct .schema('orbit_private') PostgREST calls in apps/web/src", () => {
    const webSrc = path.join(repoRoot, "apps", "web", "src");
    const hits = collectTsFiles(webSrc).filter((file) =>
      /\.schema\(\s*["']orbit_private["']/.test(fs.readFileSync(file, "utf8")),
    );
    expect(hits).toEqual([]);
  });

  it("defines set search_path = '' on every executable SECURITY DEFINER function", () => {
    const definers = extractFunctionHeaders(combinedExec).filter((f) =>
      /\bsecurity\s+definer\b/i.test(f.header),
    );
    expect(definers.length).toBeGreaterThanOrEqual(15);
    for (const fn of definers) {
      expect(fn.header, `Missing set search_path = '' on ${fn.name}`).toMatch(
        /set\s+search_path\s*=\s*''/i,
      );
    }
  });

  it("ignores SQL comments while still rejecting missing search_path, duplicates, and non-numbered files", () => {
    const commented = stripSqlComments(`
      -- DROP TABLE public.profiles;
      /* TRUNCATE public.workspaces; SECURITY DEFINER */
      create or replace function public.demo() returns void language sql as $fn$ select 1; $fn$;
    `);
    expect(commented).not.toMatch(/\bdrop\s+table\b/i);
    expect(commented).not.toMatch(/\btruncate\b/i);
    expect(commented).not.toMatch(/\bsecurity\s+definer\b/i);
    expect(extractFunctionHeaders(commented)).toHaveLength(1);

    expect(findOrderingIssue(["0001_a.sql", "0001_b.sql"])).toContain("Duplicate");
    expect(findOrderingIssue(["0001_a.sql", "combined.sql"])).toContain("non-numbered");
    expect(findOrderingIssue(["0001_a.sql", "0003_c.sql"])).toContain("0002");
  });

  it("enables RLS on every table created inside orbit_private", () => {
    const tableRegex = /create\s+table\s+if\s+not\s+exists\s+(orbit_private\.[\w]+)/gi;
    const tables = [
      ...new Set([...combinedExec.matchAll(tableRegex)].map((m) => m[1]!.toLowerCase())),
    ];
    expect(tables.length).toBeGreaterThanOrEqual(10);
    for (const tbl of tables) {
      const pattern = new RegExp(
        `alter\\s+table\\s+${tbl.replace(".", "\\.")}\\s+enable\\s+row\\s+level\\s+security`,
        "i",
      );
      expect(combinedExec, `Missing ENABLE ROW LEVEL SECURITY for ${tbl}`).toMatch(pattern);
    }
  });

  it("contains zero destructive executable table drops, truncates, RLS disables, or secrets", () => {
    expect(combinedExec).not.toMatch(/\bdrop\s+table\b/i);
    expect(combinedExec).not.toMatch(/\btruncate\s+(?:table\s+)?[\w.]+/i);
    expect(combinedExec).not.toMatch(/\bdisable\s+row\s+level\s+security\b/i);
    expect(combinedRaw).not.toMatch(/sb_secret_[A-Za-z0-9]+/);
    expect(combinedRaw).not.toMatch(/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/);
  });

  it("enforces hardened 0014 invariants: non-recursive RLS, protected columns, locked owner/operator RPCs, and backfill", () => {
    const m14 = stripSqlComments(migrations.find((m) => m.name.startsWith("0014_"))?.content ?? "");
    expect(m14).toContain("orbit_private.is_workspace_member");
    expect(m14).toContain("orbit_private.user_can_manage_workspace");
    expect(m14).toContain("orbit_private.guard_profile_protected_columns");
    expect(m14).toContain("orbit_private.guard_notification_update");
    expect(m14).toContain("orbit_private.guard_workspace_ownership");
    expect(m14).toContain("orbit_private.guard_cloud_project_ownership");
    expect(m14).toContain("from public.organizations where id = old.organization_id for update");
    expect(m14).toContain(
      "revoke all on function orbit_private.claim_initial_operator(text, text, uuid) from public, anon, authenticated;",
    );
    expect(m14).toContain(
      "grant execute on function orbit_private.claim_initial_operator(text, text, uuid) to service_role;",
    );
    expect(m14).toContain(
      "revoke all on function public.orbit_create_personal_access_token(uuid, text, text, text, text[], timestamptz) from public, anon, authenticated;",
    );
    expect(m14).toContain("insert into public.profiles (id, display_name, account_status)");
    expect(m14).toContain("from auth.users u");
    expect(m14).toContain("idx_gh_bindings_personal_unique");
    expect(m14).toContain("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  });

  it("enforces Fix 04.2 + Fix 05 invariants across 0015, 0016, and 0017", () => {
    const m15 = stripSqlComments(migrations.find((m) => m.name.startsWith("0015_"))?.content ?? "");
    expect(m15).toContain("grant select, insert on table public.audit_logs to service_role;");
    expect(m15).toContain(
      "grant select, insert, update on table public.github_connections to service_role;",
    );
    expect(m15).not.toMatch(/\bgrant\s+all\b/i);
    expect(m15).not.toMatch(/\bdelete\b/i);
    expect(m15).not.toMatch(/\bto\s+anon\b/i);

    const m16 = stripSqlComments(migrations.find((m) => m.name.startsWith("0016_"))?.content ?? "");
    expect(m16).toContain("orbit_private.github_encrypted_credentials");
    expect(m16).toContain("orbit_github_upsert_credential");
    expect(m16).toContain("orbit_github_find_state_v2");
    expect(m16).toContain("orbit_github_consume_state_v2");

    const m17 = stripSqlComments(migrations.find((m) => m.name.startsWith("0017_"))?.content ?? "");
    expect(m17).toContain("public.github_user_repository_access");
    expect(m17).toContain("orbit_private.user_can_read_gh_repository");
    expect(m17).toContain("orbit_github_claim_sync_jobs");
    expect(m17).toContain("orbit_github_complete_sync_job");
    expect(m17).toContain("orbit_github_fail_sync_job");
    expect(m17).toContain("state in ('QUEUED', 'CLAIMED', 'RUNNING', 'RETRY_SCHEDULED')");

    const m18 = stripSqlComments(migrations.find((m) => m.name.startsWith("0018_"))?.content ?? "");
    expect(m18).toContain(
      "revoke all on table public.github_integration_events from public, anon;",
    );
    expect(m18).toContain("revoke all on table public.github_connections from public, anon;");
    expect(m18).toContain("revoke all on table public.github_repositories from public, anon;");
    expect(m18).toContain("revoke all on table public.audit_logs from public, anon;");
    expect(m18).toContain(
      "alter default privileges in schema public revoke all on tables from public, anon;",
    );
    expect(m18).not.toMatch(/\bgrant\s+all\b/i);
    expect(m18).not.toMatch(/\bdelete\b/i);
  });
});
