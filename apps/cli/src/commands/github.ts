import type { Command } from "commander";
import { describeGitHubConfigState, resolveGitHubAppEnv } from "@orbit/github";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import type { CliStreams } from "../presentation/terminal.js";

function readCliGitHubEnv() {
  return resolveGitHubAppEnv({
    GITHUB_APP_ID: process.env["GITHUB_APP_ID"],
    GITHUB_APP_SLUG: process.env["GITHUB_APP_SLUG"],
    GITHUB_APP_CLIENT_ID: process.env["GITHUB_APP_CLIENT_ID"],
    GITHUB_APP_CLIENT_SECRET: process.env["GITHUB_APP_CLIENT_SECRET"],
    GITHUB_APP_PRIVATE_KEY: process.env["GITHUB_APP_PRIVATE_KEY"],
    GITHUB_APP_WEBHOOK_SECRET: process.env["GITHUB_APP_WEBHOOK_SECRET"],
    GITHUB_API_VERSION: process.env["GITHUB_API_VERSION"],
  });
}

function reportUnavailable(
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  opts: { json?: boolean; quiet?: boolean },
  action: string,
): void {
  const env = readCliGitHubEnv();
  const payload = {
    action,
    ok: false,
    code: env.state === "CONFIGURED" ? "GITHUB_NOT_CONNECTED" : "GITHUB_NOT_CONFIGURED",
    githubState: env.state,
    readOnly: true,
    cloudExecutionEnabled: false,
    message:
      env.state === "CONFIGURED"
        ? "Sign in with Orbit Cloud and connect GitHub in the browser before running remote repository commands."
        : describeGitHubConfigState(env.state),
  };
  if (opts.json) {
    streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (!opts.quiet) {
    streams.stderr.write(`GitHub (${payload.code}): ${payload.message}\n`);
  }
  setExitCode(EXIT_CODES.FAILURE);
}

export function registerGitHubCommands(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const gh = program
    .command("github")
    .description("Optional read-only GitHub App integration (never required for local commands)");

  gh.command("status")
    .description("Show GitHub App configuration and connection status")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((opts: { json?: boolean; quiet?: boolean }) => {
      const env = readCliGitHubEnv();
      const payload = {
        githubState: env.state,
        apiVersion: env.apiVersion,
        connected: false,
        readOnly: true,
        permissions: ["metadata:read", "contents:read"],
        localFeaturesAvailable: true,
        message: describeGitHubConfigState(env.state),
      };
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return;
      }
      if (!opts.quiet) {
        streams.stdout.write(`Orbit GitHub Status: ${env.state}\n`);
        streams.stdout.write(`Connected: no (local CLI commands remain 100% offline-capable)\n`);
        streams.stdout.write(`Permissions: metadata:read, contents:read (read-only)\n`);
        streams.stdout.write(`${payload.message}\n`);
      }
    });

  gh.command("connect")
    .description("Show browser-assisted GitHub App connection instructions")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "connect");
    });

  gh.command("installations")
    .description("List authorized GitHub App installations")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "installations");
    });

  gh.command("repos")
    .description("List authorized repositories")
    .option("--organization <organization>", "Filter by organization")
    .option("--private", "Show private repositories only")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "repos");
    });

  gh.command("repo <ownerRepo>")
    .description("Inspect metadata for an authorized repository")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((_ownerRepo: string, opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "repo");
    });

  gh.command("branches <ownerRepo>")
    .description("List authorized branches for a repository")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((_ownerRepo: string, opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "branches");
    });

  gh.command("commits <ownerRepo>")
    .description("List recent commits for an authorized repository")
    .option("--branch <branch>", "Target branch")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((_ownerRepo: string, opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "commits");
    });

  gh.command("analyze <ownerRepo>")
    .description("Run static metadata-only dependency and framework analysis")
    .option("--branch <branch>", "Target branch")
    .option("--root <root>", "Project root within repository", ".")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((_ownerRepo: string, opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "analyze");
    });

  gh.command("import <ownerRepo>")
    .description("Import repository metadata into an Orbit workspace (metadata-only)")
    .option("--dry-run", "Preview import without persisting metadata")
    .option("--branch <branch>", "Target branch")
    .option("--workspace <workspace>", "Destination Orbit workspace ID")
    .option("--root <root>", "Project root within repository", ".")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((_ownerRepo: string, opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "import");
    });

  gh.command("sync <projectId>")
    .description("Trigger read-only metadata synchronization for an imported project")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((_projectId: string, opts: { json?: boolean; quiet?: boolean }) => {
      reportUnavailable(streams, setExitCode, opts, "sync");
    });

  gh.command("disconnect")
    .description("Disconnect Orbit from GitHub (does not uninstall the App on GitHub.com)")
    .option("--json", "Output JSON")
    .option("--quiet", "Suppress informational output")
    .action((opts: { json?: boolean; quiet?: boolean }) => {
      if (opts.json) {
        streams.stdout.write(
          `${JSON.stringify({ disconnected: true, activeSessionFound: false }, null, 2)}\n`,
        );
        return;
      }
      if (!opts.quiet) {
        streams.stdout.write("No active GitHub connection is stored locally on this machine.\n");
      }
    });
}
