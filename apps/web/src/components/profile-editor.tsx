"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, LogOut, Save, ShieldCheck, UserCircle } from "lucide-react";
import { ProfileUpdateSchema } from "@orbit/auth";
import type { ProfileDTO } from "@orbit/database";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
} from "@orbit/ui";
import { createOrbitBrowserClient, type BrowserSupabasePublicConfig } from "@/lib/supabase/client";

interface ProfileEditorProps {
  readonly email: string | null;
  readonly profile: ProfileDTO;
  readonly publicConfig: BrowserSupabasePublicConfig | null;
}

function computeInitials(label: string): string {
  const parts = label
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "OD";
  if (parts.length === 1) return (parts[0] ?? "OD").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function ProfileEditor({ email, profile, publicConfig }: ProfileEditorProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = React.useState(profile.displayName);
  const [username, setUsername] = React.useState(profile.username ?? "");
  const [bio, setBio] = React.useState(profile.bio ?? "");
  const [timezone, setTimezone] = React.useState(profile.timezone);
  const [locale, setLocale] = React.useState(profile.locale);

  const [saving, setSaving] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(profile.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    const payload: Record<string, unknown> = {
      displayName: displayName.trim(),
      bio: bio.trim() ? bio.trim() : null,
      timezone: timezone.trim(),
      locale: locale.trim(),
    };
    const trimmedUsername = username.trim().toLowerCase();
    if (trimmedUsername.length > 0) {
      payload.username = trimmedUsername;
    }

    const parsed = ProfileUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        issue ? `${issue.path.join(".") || "Profile"}: ${issue.message}` : "Invalid profile input.",
      );
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/v1/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;

      if (!response.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to save profile changes.");
        return;
      }

      if (trimmedUsername.length > 0) {
        setUsername(trimmedUsername);
      }
      setMessage("Profile saved successfully.");
      router.refresh();
    } catch {
      setError("Network error while saving profile changes.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createOrbitBrowserClient(publicConfig);
      if (supabase) {
        await supabase.auth.signOut();
      }
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--orbit-accent)] text-lg font-semibold text-white">
              {computeInitials(displayName || profile.displayName)}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg truncate">
                  {displayName || profile.displayName}
                </CardTitle>
                <Badge variant={profile.accountStatus === "ACTIVE" ? "success" : "warning"}>
                  {profile.accountStatus}
                </Badge>
              </div>
              <CardDescription className="truncate">
                {email ?? "No email address linked"}
                {username.trim() ? ` · @${username.trim().toLowerCase()}` : ""}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 border-t border-[var(--orbit-border)] pt-4 sm:grid-cols-3 text-xs">
          <div className="space-y-1">
            <p className="text-[var(--orbit-fg-muted)]">Account ID</p>
            <div className="flex items-center gap-1.5">
              <code className="truncate font-mono text-[var(--orbit-fg)]">{profile.id}</code>
              <button
                type="button"
                aria-label="Copy account ID"
                onClick={() => void handleCopyId()}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border border-[var(--orbit-border)] bg-[var(--orbit-surface)] text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)]"
              >
                {copiedId ? (
                  <Check className="h-3 w-3 text-[var(--orbit-success)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-[var(--orbit-fg-muted)]">Member Since</p>
            <p className="font-mono text-[var(--orbit-fg)]">
              {formatUtcTimestamp(profile.createdAt)}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-[var(--orbit-fg-muted)]">Last Updated</p>
            <p className="font-mono text-[var(--orbit-fg)]">
              {formatUtcTimestamp(profile.updatedAt)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <UserCircle className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Edit Profile</CardTitle>
          </div>
          <CardDescription>
            Changes are validated and saved securely to your Orbit profile via RLS.
          </CardDescription>
        </CardHeader>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="profile-display-name" className="text-xs font-medium">
                  Display Name
                </label>
                <Input
                  id="profile-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={80}
                  required
                  placeholder="Your name"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="profile-username" className="text-xs font-medium">
                  Username
                </label>
                <Input
                  id="profile-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  maxLength={39}
                  placeholder="lowercase-handle"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-bio" className="text-xs font-medium">
                Bio
              </label>
              <textarea
                id="profile-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder="Tell teammates what you build..."
                className="flex w-full rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-3 py-2 text-sm text-[var(--orbit-fg)] placeholder:text-[var(--orbit-fg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
              />
              <p className="text-[11px] text-[var(--orbit-fg-muted)]">
                {bio.length}/300 characters
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="profile-timezone" className="text-xs font-medium">
                  Timezone
                </label>
                <Input
                  id="profile-timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  maxLength={64}
                  required
                  placeholder="UTC"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="profile-locale" className="text-xs font-medium">
                  Locale
                </label>
                <Input
                  id="profile-locale"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value)}
                  maxLength={16}
                  required
                  placeholder="en"
                  className="font-mono"
                />
              </div>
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
          </CardContent>
          <CardFooter className="justify-between border-t border-[var(--orbit-border)] pt-4">
            <span className="text-xs text-[var(--orbit-fg-muted)]">
              Email changes are managed via authentication provider settings.
            </span>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--orbit-success)]" />
              <CardTitle className="text-base">Active Session</CardTitle>
            </div>
            <CardDescription>
              Signed in via Supabase Auth. Sign out to end your current browser session.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? "Signing out..." : "Sign out"}
          </Button>
        </CardHeader>
      </Card>
    </div>
  );
}
