"use client";

import * as React from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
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

interface TokenMetadata {
  readonly id: string;
  readonly name: string;
  readonly token_prefix: string;
  readonly scopes: readonly string[];
  readonly expires_at: string;
  readonly last_used_at: string | null;
  readonly revoked_at: string | null;
  readonly created_at: string;
}

const AVAILABLE_SCOPES = [
  "profile:read",
  "projects:read",
  "workspaces:read",
  "workspaces:write",
] as const;

export function TokensManager({
  initialTokens,
}: {
  readonly initialTokens: readonly TokenMetadata[];
}) {
  const [tokens, setTokens] = React.useState<readonly TokenMetadata[]>(initialTokens);
  const [name, setName] = React.useState("");
  const [scopes, setScopes] = React.useState<string[]>(["profile:read"]);
  const [expiresInDays, setExpiresInDays] = React.useState(30);
  const [mintedSecret, setMintedSecret] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function toggleScope(scope: string) {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMintedSecret(null);
    if (scopes.length === 0) {
      setError("Select at least one token scope.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch("/api/v1/tokens", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), scopes, expiresInDays }),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: { token?: TokenMetadata; plaintextToken?: string };
        error?: { message?: string };
      } | null;
      if (!resp.ok || !json?.ok || !json.data?.token) {
        setError(json?.error?.message ?? "Failed to create access token.");
        return;
      }
      setTokens((prev) => [json.data!.token!, ...prev]);
      setMintedSecret(json.data.plaintextToken ?? null);
      setName("");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(id: string) {
    setError(null);
    const resp = await fetch(`/api/v1/tokens?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!resp.ok) {
      setError("Unable to revoke token.");
      return;
    }
    const nowIso = new Date().toISOString();
    setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, revoked_at: nowIso } : t)));
  }

  async function copySecret() {
    if (!mintedSecret) return;
    try {
      await navigator.clipboard.writeText(mintedSecret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore restricted clipboard.
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Mint Personal Access Token</CardTitle>
          </div>
          <CardDescription>
            Orbit tokens (separate from GitHub tokens) are hashed with SHA-256. The raw value is
            displayed exactly once.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="pat-name" className="text-xs font-medium">
                  Token Name
                </label>
                <Input
                  id="pat-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Laptop CLI"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pat-days" className="text-xs font-medium">
                  Expiry (days)
                </label>
                <Input
                  id="pat-days"
                  type="number"
                  min={1}
                  max={365}
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value) || 30)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium">Scopes</p>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_SCOPES.map((sc) => (
                  <label
                    key={sc}
                    className="flex cursor-pointer items-center gap-1.5 rounded border border-[var(--orbit-border)] px-2.5 py-1 text-xs font-mono"
                  >
                    <input
                      type="checkbox"
                      checked={scopes.includes(sc)}
                      onChange={() => toggleScope(sc)}
                    />
                    {sc}
                  </label>
                ))}
              </div>
            </div>
            {error ? (
              <p role="alert" className="text-xs text-[var(--orbit-error)]">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? "Creating..." : "Create Token"}
            </Button>
          </form>

          {mintedSecret ? (
            <div className="space-y-2 rounded-md border border-[var(--orbit-warning)] bg-[var(--orbit-elevated)] p-3 text-xs">
              <p className="font-semibold text-[var(--orbit-warning)]">
                Copy this token now — it will never be shown again.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-[var(--orbit-fg)]">
                  {mintedSecret}
                </code>
                <Button type="button" variant="outline" size="sm" onClick={() => void copySecret()}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Issued Tokens ({tokens.length})</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {tokens.length === 0 ? (
            <p className="text-sm text-[var(--orbit-fg-muted)]">No access tokens issued yet.</p>
          ) : (
            <div className="divide-y divide-[var(--orbit-border)]">
              {tokens.map((t) => {
                const revoked = Boolean(t.revoked_at);
                return (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{t.name}</span>
                        <code className="font-mono text-[var(--orbit-fg-muted)]">
                          {t.token_prefix}…
                        </code>
                        <Badge variant={revoked ? "error" : "success"}>
                          {revoked ? "Revoked" : "Active"}
                        </Badge>
                      </div>
                      <p className="text-[var(--orbit-fg-muted)]">
                        Scopes: {t.scopes.join(", ")} · Expires {t.expires_at.slice(0, 10)}
                      </p>
                    </div>
                    {!revoked ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRevoke(t.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
