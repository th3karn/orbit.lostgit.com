"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

export interface InstallationLatestSync {
  readonly status: string;
  readonly warnings: readonly string[];
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
}

export interface InstallationListItem {
  readonly id: string;
  readonly githubInstallationId: string;
  readonly accountLogin: string;
  readonly accountType: string;
  readonly repositorySelection: string;
  readonly status: string;
  readonly lastSyncedAt: string | null;
  readonly latestSync: InstallationLatestSync | null;
}

export interface SyncActionFeedback {
  readonly installationId: string;
  readonly status: string;
  readonly discoveredCount?: number | undefined;
  readonly persistedCount?: number | undefined;
  readonly failedCount?: number | undefined;
  readonly incomplete?: boolean | undefined;
  readonly continuationQueued?: boolean | undefined;
  readonly message: string;
  readonly tone: "success" | "warning" | "error";
  readonly requestId?: string | null | undefined;
}

export interface GitHubInstallationsClientProps {
  readonly configured: boolean;
  readonly connectionStatus: string | null;
  readonly loadError: string | null;
  readonly installations: readonly InstallationListItem[];
  readonly setupParams: {
    readonly status?: string | undefined;
    readonly syncStatus?: string | undefined;
    readonly installationId?: string | undefined;
    readonly discovered?: string | undefined;
    readonly persisted?: string | undefined;
    readonly failed?: string | undefined;
    readonly incomplete?: string | undefined;
    readonly retryQueued?: string | undefined;
    readonly requestId?: string | undefined;
  };
}

function getSyncBadgeVariant(status: string): "success" | "warning" | "error" | "neutral" {
  if (status === "COMPLETED" || status === "SYNC_COMPLETED") return "success";
  if (
    status === "COMPLETED_WITH_WARNINGS" ||
    status === "SYNC_PARTIAL" ||
    status === "SYNC_QUEUED" ||
    status === "RATE_LIMITED" ||
    status === "RUNNING"
  ) {
    return "warning";
  }
  if (
    status === "FAILED" ||
    status === "SYNC_FAILED" ||
    status === "REAUTHORIZATION_REQUIRED" ||
    status === "ACCESS_REVOKED"
  ) {
    return "error";
  }
  return "neutral";
}

function formatSyncBanner(params: GitHubInstallationsClientProps["setupParams"]): {
  readonly title: string;
  readonly description: string;
  readonly tone: "success" | "warning" | "error" | "neutral";
} | null {
  if (!params.status) return null;

  if (params.status === "verified") {
    const sync = params.syncStatus ?? "UNKNOWN";
    const counts =
      params.discovered !== undefined
        ? ` Discovered: ${params.discovered}, persisted: ${params.persisted ?? "0"}, failed: ${params.failed ?? "0"}.`
        : "";
    const queuedNote =
      params.retryQueued === "1" ? " A background retry/continuation job is queued." : "";

    if (sync === "SYNC_COMPLETED") {
      return {
        title: "Installation verified & repositories synchronized",
        description: `Your GitHub App installation is verified.${counts}`,
        tone: "success",
      };
    }
    if (sync === "SYNC_PARTIAL") {
      return {
        title: "Installation verified — repository sync partially completed",
        description: `Your installation remains verified, but not all repositories finished synchronizing.${counts}${queuedNote}`,
        tone: "warning",
      };
    }
    if (sync === "RATE_LIMITED") {
      return {
        title: "Installation verified — GitHub rate limit reached",
        description: `Your installation remains verified. Repository discovery paused due to GitHub rate limits.${queuedNote} You do not need to reinstall the App.`,
        tone: "warning",
      };
    }
    if (sync === "REAUTHORIZATION_REQUIRED" || sync === "ACCESS_REVOKED") {
      return {
        title: "Installation verified — reauthorization required",
        description:
          "Your installation was verified, but Orbit could not read repositories with the current authorization. Reconnect your GitHub account to continue.",
        tone: "error",
      };
    }
    if (sync === "SYNC_FAILED") {
      return {
        title: "Installation verified — repository synchronization failed",
        description: `Your installation remains verified, but initial repository discovery failed.${counts}${queuedNote} Use Retry Sync below; reinstallation is not required.`,
        tone: "error",
      };
    }
    return {
      title: "Installation verified",
      description: `GitHub App installation verified (status: ${sync}).`,
      tone: "neutral",
    };
  }

  const map: Record<string, { title: string; description: string; tone: "warning" | "error" }> = {
    approval_pending: {
      title: "Organization approval pending",
      description:
        "An organization administrator must approve the Orbit GitHub App installation request on GitHub.",
      tone: "warning",
    },
    reauthorization_required: {
      title: "Reauthorization required",
      description: "Reconnect your GitHub account to authorize or refresh repository access.",
      tone: "error",
    },
    invalid_state: {
      title: "Invalid authorization state",
      description: "Start the GitHub App installation flow again from Orbit.",
      tone: "error",
    },
    installation_not_verified: {
      title: "Installation ownership could not be verified",
      description:
        "Orbit could not confirm that your authenticated GitHub account owns or can manage this installation.",
      tone: "error",
    },
    persistence_failed: {
      title: "Unable to save installation",
      description: "A database error prevented saving the verified installation. Please retry.",
      tone: "error",
    },
    persistence_unavailable: {
      title: "Database service unavailable",
      description: "Orbit cannot reach its database right now. Please try again shortly.",
      tone: "error",
    },
    not_configured: {
      title: "GitHub App not configured",
      description: "Server-side GitHub App credentials are not configured in this environment.",
      tone: "warning",
    },
  };

  return (
    map[params.status] ?? {
      title: `Setup status: ${params.status}`,
      description: "Review your GitHub connection and installation permissions below.",
      tone: "warning",
    }
  );
}

function formatUtc(iso: string | null): string {
  if (!iso) return "Never";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Unavailable";
  return `${new Date(parsed).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export function GitHubInstallationsClient(props: GitHubInstallationsClientProps) {
  const [items, setItems] = useState<readonly InstallationListItem[]>(props.installations);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<SyncActionFeedback | null>(null);
  const banner = formatSyncBanner(props.setupParams);

  const handleRetrySync = async (installationId: string) => {
    // Prevent duplicate concurrent sync requests from repeated clicks.
    if (syncingId) return;
    setSyncingId(installationId);
    setFeedback(null);

    try {
      const resp = await fetch(`/api/v1/github/installations/${installationId}/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startPage: 1, maxPages: 5 }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        requestId?: string;
        data?: {
          status?: string;
          discoveredCount?: number;
          persistedCount?: number;
          failedCount?: number;
          incomplete?: boolean;
          continuationQueued?: boolean;
          error?: string | null;
          failureCategories?: string[];
        };
        error?: {
          code?: string;
          message?: string;
          requestId?: string;
          details?: {
            status?: string;
            discoveredCount?: number;
            persistedCount?: number;
            failedCount?: number;
            incomplete?: boolean;
            continuationQueued?: boolean;
            failureCategories?: string[];
          };
        };
      } | null;

      if (!json) {
        setFeedback({
          installationId,
          status: "SYNC_FAILED",
          tone: "error",
          message: "Received an unreadable response while retrying synchronization.",
        });
        return;
      }

      const payload = json.ok ? json.data : json.error?.details;
      const status =
        payload?.status ?? (json.ok ? "SYNC_COMPLETED" : (json.error?.code ?? "SYNC_FAILED"));
      const tone: "success" | "warning" | "error" =
        status === "SYNC_COMPLETED"
          ? "success"
          : status === "SYNC_PARTIAL" || status === "RATE_LIMITED"
            ? "warning"
            : "error";

      const nowIso = new Date().toISOString();
      const dbStatus =
        status === "SYNC_COMPLETED"
          ? "COMPLETED"
          : status === "SYNC_PARTIAL"
            ? "COMPLETED_WITH_WARNINGS"
            : "FAILED";
      setItems((prev) =>
        prev.map((item) =>
          item.id === installationId
            ? {
                ...item,
                lastSyncedAt:
                  status === "SYNC_COMPLETED" || status === "SYNC_PARTIAL"
                    ? nowIso
                    : item.lastSyncedAt,
                latestSync: {
                  status: dbStatus,
                  warnings: payload?.failureCategories ?? [],
                  startedAt: nowIso,
                  finishedAt: nowIso,
                },
              }
            : item,
        ),
      );

      setFeedback({
        installationId,
        status,
        discoveredCount: payload?.discoveredCount,
        persistedCount: payload?.persistedCount,
        failedCount: payload?.failedCount,
        incomplete: payload?.incomplete,
        continuationQueued: payload?.continuationQueued,
        tone,
        requestId: json.requestId ?? json.error?.requestId ?? null,
        message:
          json.ok && status === "SYNC_COMPLETED"
            ? `Synchronization completed: ${payload?.persistedCount ?? 0} of ${payload?.discoveredCount ?? 0} repositories persisted.`
            : ((json.ok ? json.data?.error : null) ??
              json.error?.message ??
              `Synchronization ended with status ${status}.`),
      });
    } catch {
      setFeedback({
        installationId,
        status: "SYNC_FAILED",
        tone: "error",
        message: "Network error while contacting Orbit API. Please retry.",
      });
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {banner ? (
        <div
          role="status"
          className={`rounded-md border p-3.5 text-sm ${
            banner.tone === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-[var(--orbit-fg)]"
              : banner.tone === "error"
                ? "border-red-500/40 bg-red-500/10 text-[var(--orbit-fg)]"
                : banner.tone === "warning"
                  ? "border-amber-500/40 bg-amber-500/10 text-[var(--orbit-fg)]"
                  : "border-[var(--orbit-border)] bg-[var(--orbit-elevated)] text-[var(--orbit-fg)]"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            )}
            <div className="space-y-1">
              <p className="font-medium">{banner.title}</p>
              <p className="text-xs text-[var(--orbit-fg-muted)]">{banner.description}</p>
              {props.setupParams.requestId ? (
                <p className="font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                  Request ID: {props.setupParams.requestId}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {props.loadError ? (
        <Card className="border-red-500/40">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-500" />
              <CardTitle className="text-base">Unable to load installations</CardTitle>
            </div>
            <CardDescription>{props.loadError}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/app/github/installations">Retry</Link>
            </Button>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {props.connectionStatus === "REAUTHORIZATION_REQUIRED"
                ? "GitHub reauthorization required"
                : props.connectionStatus === "CONNECTED"
                  ? "GitHub App installation required"
                  : "No GitHub account connected"}
            </CardTitle>
            <CardDescription>
              {props.connectionStatus === "CONNECTED"
                ? "Your GitHub account is connected, but no verified GitHub App installation is bound yet."
                : props.connectionStatus === "REAUTHORIZATION_REQUIRED"
                  ? "Reconnect your GitHub account to resume verified repository discovery."
                  : "Connect your GitHub account first to verify and bind personal or organization App installations."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/app/github/connect">
                {props.connectionStatus === "REAUTHORIZATION_REQUIRED"
                  ? "Reconnect GitHub"
                  : "Connect GitHub"}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((inst) => {
            const isSyncing = syncingId === inst.id;
            const instFeedback = feedback?.installationId === inst.id ? feedback : null;
            const syncStatus = inst.latestSync?.status ?? "UNKNOWN";
            const needsReconnect =
              props.connectionStatus === "REAUTHORIZATION_REQUIRED" ||
              instFeedback?.status === "REAUTHORIZATION_REQUIRED" ||
              instFeedback?.status === "ACCESS_REVOKED";

            return (
              <Card key={inst.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base font-semibold">{inst.accountLogin}</CardTitle>
                      <CardDescription className="text-xs">
                        {inst.accountType} installation · ID{" "}
                        <span className="font-mono">{inst.githubInstallationId}</span> · Access:{" "}
                        {inst.repositorySelection}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          inst.status === "ACTIVE"
                            ? "success"
                            : inst.status === "SUSPENDED"
                              ? "warning"
                              : "error"
                        }
                      >
                        {inst.status}
                      </Badge>
                      {inst.latestSync ? (
                        <Badge variant={getSyncBadgeVariant(syncStatus)}>Sync: {syncStatus}</Badge>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-[var(--orbit-fg-muted)]">
                  <div className="flex flex-wrap gap-x-6 gap-y-1">
                    <span>
                      Last synced:{" "}
                      <span className="font-mono text-[var(--orbit-fg)]">
                        {formatUtc(inst.lastSyncedAt)}
                      </span>
                    </span>
                    {inst.latestSync?.warnings.length ? (
                      <span>
                        Issues:{" "}
                        <span className="font-mono text-[var(--orbit-fg)]">
                          {inst.latestSync.warnings.join(", ")}
                        </span>
                      </span>
                    ) : null}
                  </div>

                  {instFeedback ? (
                    <div
                      role="status"
                      className={`rounded-md border p-2.5 text-xs ${
                        instFeedback.tone === "success"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-[var(--orbit-fg)]"
                          : instFeedback.tone === "warning"
                            ? "border-amber-500/40 bg-amber-500/10 text-[var(--orbit-fg)]"
                            : "border-red-500/40 bg-red-500/10 text-[var(--orbit-fg)]"
                      }`}
                    >
                      <p>{instFeedback.message}</p>
                      {instFeedback.discoveredCount !== undefined ? (
                        <p className="mt-1 font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                          discovered={instFeedback.discoveredCount} persisted=
                          {instFeedback.persistedCount ?? 0} failed={instFeedback.failedCount ?? 0}
                          {instFeedback.incomplete ? " incomplete=true" : ""}
                          {instFeedback.continuationQueued ? " continuation_queued=true" : ""}
                        </p>
                      ) : null}
                      {instFeedback.requestId ? (
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                          Request ID: {instFeedback.requestId}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(syncingId) || inst.status !== "ACTIVE" || !props.configured}
                      onClick={() => void handleRetrySync(inst.id)}
                    >
                      <RefreshCw
                        className={`mr-1.5 h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`}
                      />
                      {isSyncing ? "Synchronizing…" : "Retry Sync"}
                    </Button>
                    <Button asChild variant="secondary" size="sm">
                      <Link href="/app/github/repositories">View Repositories</Link>
                    </Button>
                    {needsReconnect ? (
                      <Button asChild variant="primary" size="sm">
                        <Link href="/app/github/connect">Reconnect GitHub</Link>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
