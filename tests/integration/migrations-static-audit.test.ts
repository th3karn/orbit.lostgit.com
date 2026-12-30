import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const migrationsDir = path.join(repoRoot, "supabase", "migrations");
const configTomlPath = path.join(repoRoot, "supabase", "config.toml");

function readMigrations(): Array<{ name: string; content: string }> {
  return fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((name) => ({
      name,
      content: fs.readFileSync(path.join(migrationsDir, name), "utf8"),
    }));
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

describe("Supabase migration static security & integrity audit (0001..0014)", () => {
  const migrations = readMigrations();
  const combined = migrations.map((m) => `-- ${m.name}\n${m.content}`).join("\n\n");

  it("has sequentially unique migration prefixes with zero duplicates", () => {
    const prefixes = migrations.map((m) => m.name.slice(0, 4));
    expect(new Set(prefixes).size).toBe(prefixes.length);
    expect(prefixes[0]).toBe("0001");
    expect(prefixes.at(-1)).toBe("0014");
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

  it("defines set search_path = '' on every SECURITY DEFINER function", () => {
    const fnRegex = /create\s+or\s+replace\s+function\s+([\w.]+)\s*\([^)]*\)[\s\S]*?as\s+\$\$/gi;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = fnRegex.exec(combined)) !== null) {
      if (/security\s+definer/i.test(match[0])) {
        count++;
        expect(match[0], `Missing set search_path = '' on ${match[1]}`).toMatch(
          /set\s+search_path\s*=\s*''/i,
        );
      }
    }
    expect(count).toBeGreaterThanOrEqual(15);
  });

  it("enables RLS on every table created inside orbit_private", () => {
    const tableRegex = /create\s+table\s+if\s+not\s+exists\s+(orbit_private\.[\w]+)/gi;
    const tables = [...new Set([...combined.matchAll(tableRegex)].map((m) => m[1]!.toLowerCase()))];
    expect(tables.length).toBeGreaterThanOrEqual(10);
    for (const tbl of tables) {
      const pattern = new RegExp(
        `alter\\s+table\\s+${tbl.replace(".", "\\.")}\\s+enable\\s+row\\s+level\\s+security`,
        "i",
      );
      expect(combined, `Missing ENABLE ROW LEVEL SECURITY for ${tbl}`).toMatch(pattern);
    }
  });

  it("contains zero destructive table drops, truncates, or RLS disables", () => {
    expect(combined).not.toMatch(/drop\s+table\b/i);
    expect(combined).not.toMatch(/\btruncate\s+(?:table\s+)?[\w.]+/i);
    expect(combined).not.toMatch(/disable\s+row\s+level\s+security/i);
  });

  it("enforces hardened 0014 invariants: non-recursive RLS, protected columns, locked owner/operator RPCs, and backfill", () => {
    const m14 = migrations.find((m) => m.name.startsWith("0014_"))?.content ?? "";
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
});
