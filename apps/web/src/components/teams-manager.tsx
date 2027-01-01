"use client";

import * as React from "react";
import { Plus, Users } from "lucide-react";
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

interface OrgOption {
  readonly id: string;
  readonly name: string;
}

interface TeamItem {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly createdAt: string;
}

interface TeamsManagerProps {
  readonly organizations: readonly OrgOption[];
  readonly initialTeams: readonly TeamItem[];
}

export function TeamsManager({ organizations, initialTeams }: TeamsManagerProps) {
  const [teams, setTeams] = React.useState<readonly TeamItem[]>(initialTeams);
  const [orgId, setOrgId] = React.useState(organizations[0]?.id ?? "");
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const filtered = query.trim()
    ? teams.filter((t) => `${t.name} ${t.slug}`.toLowerCase().includes(query.trim().toLowerCase()))
    : teams;

  const orgNameMap = React.useMemo(
    () => new Map(organizations.map((o) => [o.id, o.name])),
    [organizations],
  );

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!orgId) {
      setError("Create or select an organization first.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch("/api/v1/teams", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          organizationId: orgId,
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          ...(description.trim() ? { description: description.trim() } : {}),
        }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: { team?: TeamItem };
        error?: { message?: string };
      } | null;
      if (!resp.ok || !json?.ok || !json.data?.team) {
        setError(json?.error?.message ?? "Failed to create team.");
        return;
      }
      setTeams((prev) => [json.data!.team!, ...prev]);
      setName("");
      setSlug("");
      setDescription("");
      setMessage("Team created.");
    } catch {
      setError("Network error while creating team.");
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
            <CardTitle className="text-base">Create Team</CardTitle>
          </div>
          <CardDescription>
            Requires OWNER or ADMIN role inside the target organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="team-org" className="text-xs font-medium">
                  Organization
                </label>
                <select
                  id="team-org"
                  value={orgId}
                  onChange={(e) => setOrgId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-3 text-sm text-[var(--orbit-fg)]"
                >
                  {organizations.length === 0 ? (
                    <option value="">No organizations</option>
                  ) : (
                    organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="team-name" className="text-xs font-medium">
                  Team Name
                </label>
                <Input
                  id="team-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug) {
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-+|-+$/g, "")
                          .slice(0, 48),
                      );
                    }
                  }}
                  required
                  placeholder="Platform"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="team-slug" className="text-xs font-medium">
                  Slug
                </label>
                <Input
                  id="team-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  required
                  className="font-mono"
                  placeholder="platform"
                />
              </div>
            </div>
            <Input
              aria-label="Team description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={240}
              placeholder="Optional description"
            />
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
              disabled={submitting || organizations.length === 0}
            >
              {submitting ? "Creating..." : "Create Team"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Teams ({filtered.length})</CardTitle>
          <SearchInput
            aria-label="Search teams"
            placeholder="Search teams..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
            className="w-56"
          />
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="text-sm text-[var(--orbit-fg-muted)]">No teams found.</p>
          ) : (
            <div className="divide-y divide-[var(--orbit-border)]">
              {filtered.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
                      <span className="font-medium text-sm">{t.name}</span>
                      <Badge variant="neutral" className="font-mono">
                        {t.slug}
                      </Badge>
                    </div>
                    {t.description ? (
                      <p className="mt-0.5 text-xs text-[var(--orbit-fg-muted)]">{t.description}</p>
                    ) : null}
                  </div>
                  <Badge variant="neutral">
                    {orgNameMap.get(t.organizationId) ?? "Organization"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
