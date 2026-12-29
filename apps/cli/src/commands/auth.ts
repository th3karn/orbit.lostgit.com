import type { Command } from "commander";
import { describeCloudState, resolvePublicSupabaseEnv } from "@orbit/auth";
import type { CliStreams } from "../presentation/terminal.js";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";

function readCliCloudEnv() {
  return resolvePublicSupabaseEnv({
    NEXT_PUBLIC_SITE_URL: process.env["ORBIT_CLOUD_URL"] ?? process.env["NEXT_PUBLIC_SITE_URL"],
    NEXT_PUBLIC_SUPABASE_URL:
      process.env["ORBIT_SUPABASE_URL"] ?? process.env["NEXT_PUBLIC_SUPABASE_URL"],
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env["ORBIT_SUPABASE_PUBLISHABLE_KEY"] ??
      process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
    ORBIT_LOCAL_ONLY: process.env["ORBIT_LOCAL_ONLY"],
  });
}

export function registerAuthCommands(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const auth = program
    .command("auth")
    .description("Optional Orbit Cloud account commands (never required for local usage)");

  auth
    .command("status")
    .description("Show local-first authentication and cloud configuration status")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      const env = readCliCloudEnv();
      const payload = {
        mode: env.state === "CLOUD_CONFIGURED" ? "cloud-configured-signed-out" : "local-only",
        cloudState: env.state,
        authenticated: false,
        credentialStore: "none-configured",
        localFeaturesAvailable: true,
        message: describeCloudState(env.state),
      };
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return;
      }
      streams.stdout.write(`Orbit Auth Status: ${payload.cloudState}\n`);
      streams.stdout.write(`Signed in: no (local CLI commands remain 100% available offline)\n`);
      streams.stdout.write(
        `Credential store: none configured (Orbit never stores plaintext tokens)\n`,
      );
      streams.stdout.write(`${payload.message}\n`);
    });

  auth
    .command("login")
    .description("Start optional browser-assisted sign-in (requires configured cloud backend)")
    .action(() => {
      const env = readCliCloudEnv();
      if (env.state !== "CLOUD_CONFIGURED") {
        streams.stderr.write(
          `Cloud login is unavailable (${env.state}). ${describeCloudState(env.state)}\n` +
            `All local Orbit commands work without signing in.\n`,
        );
        setExitCode(EXIT_CODES.FAILURE);
        return;
      }
      streams.stdout.write(
        `Browser-assisted device login boundary is ready at ${env.siteUrl}/auth/device.\n` +
          `Note: OS keychain persistence is not yet enabled in this release; tokens are never saved in plaintext.\n`,
      );
    });

  auth
    .command("logout")
    .description("Clear any active cloud session (no-op in local-only mode)")
    .action(() => {
      streams.stdout.write("No active cloud session stored on this machine.\n");
    });

  program
    .command("whoami")
    .description("Print the active Orbit Cloud account, or local-only status")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      const env = readCliCloudEnv();
      const payload = {
        authenticated: false,
        mode: "local-only",
        cloudState: env.state,
        message: "Not signed in. Orbit CLI operates locally without an account.",
      };
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return;
      }
      streams.stdout.write(`${payload.message}\n`);
    });

  const sync = program
    .command("sync")
    .description("Optional opt-in preference synchronization status (disabled by default)");

  sync
    .command("status")
    .description("Inspect opt-in cloud preference sync state")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      const env = readCliCloudEnv();
      const payload = {
        syncEnabled: false,
        cloudState: env.state,
        authenticated: false,
        message:
          "Cloud preference sync is disabled by default and requires an authenticated account.",
      };
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return;
      }
      streams.stdout.write(`Cloud Preference Sync: disabled\n`);
      streams.stdout.write(`Cloud State: ${env.state}\n`);
      streams.stdout.write(`${payload.message}\n`);
    });
}
