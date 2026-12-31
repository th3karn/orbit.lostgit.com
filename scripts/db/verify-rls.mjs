#!/usr/bin/env node
/**
 * Real disposable PostgreSQL / Supabase RLS & security verification runner.
 * NEVER treats missing prerequisites as PASS — exits non-zero (code 2) honestly when BLOCKED.
 *
 * Usage:
 *   ORBIT_DISPOSABLE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres node ./scripts/db/verify-rls.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const scripts = [
  path.join(repoRoot, "supabase", "verification", "0013_github_private_rpc.sql"),
  path.join(repoRoot, "supabase", "verification", "0014_security_hardening.sql"),
];

const allowNonLoopback = process.argv.includes("--allow-staging-disposable");
const dbUrl = process.env.ORBIT_DISPOSABLE_DB_URL?.trim() || process.env.LOCAL_DB_URL?.trim() || "";

const psqlCheck = spawnSync("psql", ["--version"], { encoding: "utf8", shell: false });
if (psqlCheck.error || psqlCheck.status !== 0) {
  console.error(
    "BLOCKED: `psql` is not installed on this host. Install PostgreSQL client + Docker/Supabase CLI to run live RLS verification.",
  );
  console.error(
    "Read-only production inspection script: supabase/verification/production-readonly-audit.sql",
  );
  process.exit(2);
}

if (!dbUrl) {
  console.error(
    "BLOCKED: Set ORBIT_DISPOSABLE_DB_URL (or LOCAL_DB_URL) pointing to a disposable local/staging PostgreSQL database.",
  );
  console.error("Do NOT point this script at your production Supabase database.");
  process.exit(2);
}

let parsed;
try {
  parsed = new URL(dbUrl);
} catch {
  console.error("ERROR: ORBIT_DISPOSABLE_DB_URL is not a valid URL.");
  process.exit(1);
}

const isLoopback = ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname);
if (!isLoopback && !allowNonLoopback) {
  console.error(
    `REFUSED: Host "${parsed.hostname}" is not loopback. Pass --allow-staging-disposable only for an isolated disposable staging DB.`,
  );
  process.exit(1);
}

for (const script of scripts) {
  console.log(`Running ${path.relative(repoRoot, script)} ...`);
  const res = spawnSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-f", script], {
    stdio: "inherit",
    shell: false,
  });
  if (res.status !== 0) {
    console.error(`FAILED: ${path.relative(repoRoot, script)} exited with code ${res.status}`);
    process.exit(res.status ?? 1);
  }
}

console.log("PASS: All disposable PostgreSQL RLS & security verification scripts passed.");
