"use client";

import * as React from "react";
import { FolderGit2, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  SearchInput,
} from "@orbit/ui";

interface WorkspaceOption {
  readonly id: string;
  readonly name: string;
}

interface ProjectItem {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
  readonly repositoryUrl: string | null;
  readonly framework: string | null;
  readonly packageManager: string;
  readonly status: string;
  readonly createdAt: string;
}

interface ProjectsManagerProps {
  readonly workspaces: readonly WorkspaceOption[];
  readonly initialProjects: readonly ProjectItem[];
}

export function ProjectsManager({ workspaces, initialProjects }: ProjectsManagerProps) {
  const [projects, setProjects] = React.useState<readonly ProjectItem[]>(initialProjects);
  const [workspaceId, setWorkspaceId] = React.useState(workspaces[0]?.id ?? "");
  const [name, setName] = React.useState("");
  const [repositoryUrl, setRepositoryUrl] = React.useState("");
  const [framework, setFramework] = React.useState("");
  const [packageManager, setPackageManager] = React.useState<
    "pnpm" | "npm" | "yarn" | "bun" | "unknown"
  >("pnpm");
  const [search, setSearch] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const filtered = search.trim()
    ? projects.filter((p) =>
        `${p.name} ${p.framework ?? ""} ${p.packageManager}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      )
    : projects;

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!workspaceId) {
      setError("Create or select a workspace first.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name: name.trim(),
          packageManager,
          ...(repositoryUrl.trim() ? { repositoryUrl: repositoryUrl.trim() } : {}),
          ...(framework.trim() ? { framework: framework.trim() } : {}),
        }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: { project?: ProjectItem };
        error?: { message?: string };
      } | null;
      if (!resp.ok || !json?.ok || !json.data?.project) {
        setError(json?.error?.message ?? "Failed to create project.");
        return;
      }
      setProjects((prev) => [json.data!.project!, ...prev]);
      setName("");
      setRepositoryUrl("");
      setFramework("");
      setMessage("Project metadata registered.");
    } catch {
      setError("Network error while creating project.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Register Cloud Project Metadata</CardTitle>
          </div>
          <CardDescription>
            Registers metadata only — remote container execution remains disabled until cloud
            runtime workers are enabled.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="proj-ws" className="text-xs font-medium">
                  Workspace
                </label>
                <select
                  id="proj-ws"
                  value={workspaceId}
                  onChange={(e) => setWorkspaceId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-3 text-sm text-[var(--orbit-fg)]"
                >
                  {workspaces.length === 0 ? (
                    <option value="">No workspaces yet</option>
                  ) : (
                    workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="proj-name" className="text-xs font-medium">
                  Project Name
                </label>
                <Input
                  id="proj-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="my-nextjs-app"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                aria-label="Repository URL"
                value={repositoryUrl}
                onChange={(e) => setRepositoryUrl(e.target.value)}
                placeholder="https://github.com/org/repo"
              />
              <Input
                aria-label="Framework"
                value={framework}
                onChange={(e) => setFramework(e.target.value)}
                placeholder="Next.js"
              />
              <select
                aria-label="Package manager"
                value={packageManager}
                onChange={(e) =>
                  setPackageManager(e.target.value as "pnpm" | "npm" | "yarn" | "bun" | "unknown")
                }
                className="flex h-9 w-full rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-3 text-sm text-[var(--orbit-fg)]"
              >
                <option value="pnpm">pnpm</option>
                <option value="npm">npm</option>
                <option value="yarn">yarn</option>
                <option value="bun">bun</option>
                <option value="unknown">unknown</option>
              </select>
            </div>
            {error ? (
              <p role="alert" className="text-xs text-[var(--orbit-error)]">
                {error}
              </p>
            ) : null}
            {message ? (
              <p role="status" className="text-xs text-[var(--orbit-success)]">
                {message}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitting || workspaces.length === 0}
            >
              {submitting ? "Registering..." : "Create Project"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Projects ({filtered.length})</CardTitle>
          <SearchInput
            aria-label="Search projects"
            placeholder="Search projects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
            className="w-56"
          />
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="text-sm text-[var(--orbit-fg-muted)]">No projects registered yet.</p>
          ) : (
            <div className="divide-y divide-[var(--orbit-border)]">
              {filtered.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderGit2 className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
                      <span className="font-medium text-sm">{p.name}</span>
                      <Badge variant="neutral">{p.packageManager}</Badge>
                      {p.framework ? <Badge variant="neutral">{p.framework}</Badge> : null}
                    </div>
                    {p.repositoryUrl ? (
                      <p className="mt-0.5 truncate font-mono text-xs text-[var(--orbit-fg-muted)]">
                        {p.repositoryUrl}
                      </p>
                    ) : null}
                  </div>
                  <Badge variant={p.status === "ACTIVE" ? "success" : "neutral"}>{p.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
