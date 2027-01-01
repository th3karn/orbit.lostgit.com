"use client";

import * as React from "react";
import { Building2, Plus, RefreshCw } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@orbit/ui";

interface OrgItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly createdAt: string;
}

interface OrganizationsManagerProps {
  readonly initialOrgs: readonly OrgItem[];
}

export function OrganizationsManager({ initialOrgs }: OrganizationsManagerProps) {
  const [orgs, setOrgs] = React.useState<readonly OrgItem[]>(initialOrgs);
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  function autoSlug(val: string) {
    setName(val);
    if (!slug || slug === toSlug(name)) {
      setSlug(toSlug(val));
    }
  }

  function toSlug(val: string): string {
    return val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
  }

  async function refresh() {
    setRefreshing(true);
    setError(null);
    try {
      const resp = await fetch("/api/v1/organizations", { cache: "no-store" });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: { organizations?: OrgItem[] };
        error?: { message?: string };
      } | null;
      if (!resp.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to load organizations.");
        return;
      }
      setOrgs(json.data?.organizations ?? []);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      const resp = await fetch("/api/v1/organizations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          ...(description.trim() ? { description: description.trim() } : {}),
        }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: { organization?: OrgItem };
        error?: { message?: string };
      } | null;
      if (!resp.ok || !json?.ok || !json.data?.organization) {
        setError(json?.error?.message ?? "Failed to create organization.");
        return;
      }
      setOrgs((prev) => [json.data!.organization!, ...prev]);
      setName("");
      setSlug("");
      setDescription("");
      setMessage("Organization created. You have been assigned OWNER.");
    } catch {
      setError("Network error while creating organization.");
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
            <CardTitle className="text-base">Create Organization</CardTitle>
          </div>
          <CardDescription>
            Creates a new multi-tenant organization atomically and assigns you as active OWNER.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="org-name" className="text-xs font-medium">
                  Organization Name
                </label>
                <Input
                  id="org-name"
                  value={name}
                  onChange={(e) => autoSlug(e.target.value)}
                  required
                  maxLength={80}
                  placeholder="LostGit Solutions"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="org-slug" className="text-xs font-medium">
                  Slug
                </label>
                <Input
                  id="org-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  required
                  maxLength={48}
                  placeholder="lostgit-solutions"
                  className="font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="org-desc" className="text-xs font-medium">
                Description (optional)
              </label>
              <Input
                id="org-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={240}
                placeholder="Engineering teams and shared Orbit workspaces"
              />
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
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? "Creating..." : "Create Organization"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Your Organizations ({orgs.length})</CardTitle>
            <CardDescription>Scoped strictly by active membership under RLS.</CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {orgs.length === 0 ? (
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              You do not belong to any organizations yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--orbit-border)]">
              {orgs.map((org) => (
                <div
                  key={org.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 shrink-0 text-[var(--orbit-fg-muted)]" />
                      <span className="truncate font-medium text-sm">{org.name}</span>
                      <Badge variant="neutral" className="font-mono">
                        {org.slug}
                      </Badge>
                    </div>
                    {org.description ? (
                      <p className="mt-0.5 text-xs text-[var(--orbit-fg-muted)]">
                        {org.description}
                      </p>
                    ) : null}
                  </div>
                  <span className="font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                    Created {org.createdAt.slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
