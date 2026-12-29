"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Database, HardDrive, Lock, RefreshCw, Server, Shield } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

interface ReadinessPayload {
  status: "ready" | "degraded";
  version: string;
  schemaTarget: string;
  mode: string;
  checks: {
    auth: string;
    storage: string;
    publicRegistration: string;
    untrustedExecution: string;
  };
  timestamp: string;
}

interface AdminInfraPayload {
  release: string;
  schemaVersion: string;
  mode: string;
  capabilities: {
    publicRegistrationEnabled: boolean;
    untrustedExecutionEnabled: boolean;
    browserShellAllowed: boolean;
  };
  services: ReadonlyArray<{ name: string; readiness: string; version: string | null }>;
  queue: { pendingBuilds: number | null; oldestJobAgeSeconds: number | null };
  cache: { hitRatePercent: number | null; usedBytes: number | null; budgetBytes: number | null };
  backups: { lastBackupAgeSeconds: number | null; lastVerifiedRestoreAt: string | null };
  storageClasses: ReadonlyArray<{
    dataClass: string;
    logicalBytes: number;
    durable: boolean;
  }>;
  warnings: readonly string[];
  collectedAt: string;
}

type ViewState =
  | { kind: "loading" }
  | { kind: "offline"; message: string }
  | { kind: "degraded"; message: string; readiness: ReadinessPayload | null }
  | { kind: "unauthorized"; status: number; message: string; readiness: ReadinessPayload | null }
  | { kind: "error"; message: string; readiness: ReadinessPayload | null }
  | { kind: "ready"; data: AdminInfraPayload; readiness: ReadinessPayload | null };

function fmt(value: number | null | undefined, suffix = ""): string {
  if (value === null || value === undefined) return "unavailable";
  return `${value}${suffix}`;
}

async function fetchInfrastructureView(): Promise<ViewState> {
  let readiness: ReadinessPayload | null = null;
  try {
    const rRes = await fetch("/api/v1/health/ready", { cache: "no-store" });
    if (rRes.ok) {
      readiness = (await rRes.json()) as ReadinessPayload;
    }
  } catch {
    return {
      kind: "offline",
      message: "Unable to reach the Orbit control plane readiness probe.",
    };
  }

  if (readiness && readiness.checks.auth !== "ready") {
    return {
      kind: "degraded",
      message:
        "Cloud backend authentication is not configured on this instance. Local CLI and selfhost operator commands remain available.",
      readiness,
    };
  }

  try {
    const aRes = await fetch("/api/v1/admin/infrastructure", { cache: "no-store" });
    if (aRes.status === 503) {
      return {
        kind: "degraded",
        message:
          "Cloud backend authentication is not configured on this instance. Local CLI and selfhost operator commands remain available.",
        readiness,
      };
    }
    if (aRes.status === 401 || aRes.status === 403) {
      return {
        kind: "unauthorized",
        status: aRes.status,
        message:
          aRes.status === 401
            ? "Sign in as an enrolled instance operator to view host diagnostics."
            : "Instance operator access is required. Organization ownership does not grant host-level administration.",
        readiness,
      };
    }
    if (!aRes.ok) {
      return {
        kind: "error",
        message: `Infrastructure API returned HTTP ${aRes.status}.`,
        readiness,
      };
    }
    const envelope = (await aRes.json()) as { ok: boolean; data: AdminInfraPayload };
    return { kind: "ready", data: envelope.data, readiness };
  } catch {
    return {
      kind: "error",
      message: "Network failure while loading instance diagnostics.",
      readiness,
    };
  }
}

export function InfrastructureDashboard() {
  const [state, setState] = React.useState<ViewState>({ kind: "loading" });

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    setState(await fetchInfrastructureView());
  }, []);

  React.useEffect(() => {
    let active = true;
    void fetchInfrastructureView().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const readiness = "readiness" in state ? state.readiness : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Infrastructure Administration</h1>
            <Badge
              variant={
                state.kind === "ready"
                  ? "success"
                  : state.kind === "loading"
                    ? "neutral"
                    : "warning"
              }
            >
              {state.kind === "ready"
                ? "Operator Verified"
                : state.kind === "loading"
                  ? "Checking..."
                  : state.kind === "unauthorized"
                    ? "Restricted"
                    : state.kind === "degraded"
                      ? "Degraded / Local Only"
                      : state.kind === "offline"
                        ? "Offline"
                        : "Error"}
            </Badge>
          </div>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Read-only self-host diagnostics enforced server-side for instance operators. Restore,
            upgrade, and secret rotation remain strictly in the operator CLI.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void load()}
          disabled={state.kind === "loading"}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {readiness ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium text-[var(--orbit-fg-muted)]">
                <Server className="h-4 w-4" />
                Control Plane Mode
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-lg font-semibold">{readiness.mode}</div>
              <p className="text-xs text-[var(--orbit-fg-muted)]">v{readiness.version}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium text-[var(--orbit-fg-muted)]">
                <Database className="h-4 w-4" />
                Schema Target
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="truncate font-mono text-xs font-medium">{readiness.schemaTarget}</div>
              <p className="text-xs text-[var(--orbit-fg-muted)]">Auth: {readiness.checks.auth}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium text-[var(--orbit-fg-muted)]">
                <HardDrive className="h-4 w-4" />
                Artifact Storage
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-lg font-semibold">{readiness.checks.storage}</div>
              <p className="text-xs text-[var(--orbit-fg-muted)]">Zero private paths exposed</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium text-[var(--orbit-fg-muted)]">
                <Shield className="h-4 w-4" />
                Safety Defaults
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <div>Public signup: {readiness.checks.publicRegistration}</div>
              <div>Untrusted exec: {readiness.checks.untrustedExecution}</div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {state.kind === "loading" ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-[var(--orbit-fg-muted)]">
            Querying server-side readiness and operator authorization...
          </CardContent>
        </Card>
      ) : null}

      {state.kind === "offline" || state.kind === "error" || state.kind === "degraded" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              {state.kind === "offline"
                ? "Control Plane Offline"
                : state.kind === "degraded"
                  ? "Backend Not Configured"
                  : "Diagnostics Unavailable"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
            <p>{state.message}</p>
            <pre className="overflow-x-auto rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-3 font-mono text-xs text-[var(--orbit-fg)]">
              {`pnpm selfhost:init\npnpm selfhost:doctor\npnpm selfhost:status`}
            </pre>
            <div className="flex flex-wrap gap-3 text-xs">
              <Link href="/doc/self-host" className="underline hover:text-[var(--orbit-fg)]">
                Self-Host Quickstart
              </Link>
              <Link
                href="/doc/self-host/troubleshooting"
                className="underline hover:text-[var(--orbit-fg)]"
              >
                Troubleshooting
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {state.kind === "unauthorized" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4" />
              Operator Authorization Required (HTTP {state.status})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
            <p>{state.message}</p>
            <p className="text-xs">
              First-owner enrollment uses a single-use, expiring CLI token issued during{" "}
              <code className="font-mono">pnpm selfhost:up</code>. Public signups never become
              administrators automatically.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/login">
                <Button variant="secondary" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link href="/doc/self-host">
                <Button variant="ghost" size="sm">
                  Read self-host guide
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {state.kind === "ready" ? (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Build Queue</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <div>Pending builds: {fmt(state.data.queue.pendingBuilds)}</div>
                <div className="text-xs text-[var(--orbit-fg-muted)]">
                  Oldest job age: {fmt(state.data.queue.oldestJobAgeSeconds, "s")}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Cache Efficiency</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <div>Hit rate: {fmt(state.data.cache.hitRatePercent, "%")}</div>
                <div className="text-xs text-[var(--orbit-fg-muted)]">
                  Used: {fmt(state.data.cache.usedBytes, " B")} / Budget:{" "}
                  {fmt(state.data.cache.budgetBytes, " B")}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Backup & Recovery</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <div>Last backup age: {fmt(state.data.backups.lastBackupAgeSeconds, "s")}</div>
                <div className="text-xs text-[var(--orbit-fg-muted)]">
                  Last restore drill: {state.data.backups.lastVerifiedRestoreAt ?? "never"}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Service Readiness</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--orbit-border)] text-xs text-[var(--orbit-fg-muted)]">
                      <th className="py-2 pr-4 font-medium">Service</th>
                      <th className="py-2 pr-4 font-medium">Readiness</th>
                      <th className="py-2 font-medium">Version</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.services.map((svc) => (
                      <tr key={svc.name} className="border-b border-[var(--orbit-border)]/60">
                        <td className="py-2 pr-4 font-mono text-xs">{svc.name}</td>
                        <td className="py-2 pr-4">
                          <Badge variant={svc.readiness === "ready" ? "success" : "neutral"}>
                            {svc.readiness}
                          </Badge>
                        </td>
                        <td className="py-2 font-mono text-xs">{svc.version ?? "unavailable"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Storage Usage by Data Class</CardTitle>
            </CardHeader>
            <CardContent>
              {state.data.storageClasses.length === 0 ? (
                <p className="text-sm text-[var(--orbit-fg-muted)]">
                  No storage class snapshots recorded yet. Run{" "}
                  <code className="font-mono">pnpm selfhost:status</code> on the host to measure
                  allocated disk usage by class.
                </p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {state.data.storageClasses.map((sc) => (
                    <li
                      key={sc.dataClass}
                      className="flex items-center justify-between border-b border-[var(--orbit-border)]/60 pb-2"
                    >
                      <span className="font-mono text-xs">{sc.dataClass}</span>
                      <span>
                        {sc.logicalBytes} B ({sc.durable ? "durable" : "rebuildable"})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {state.data.warnings.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Operational Warnings & Boundaries</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--orbit-fg-muted)]">
                  {state.data.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-[var(--orbit-fg-muted)]">
                  Browser shell access: disabled. Last collected: {state.data.collectedAt}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
