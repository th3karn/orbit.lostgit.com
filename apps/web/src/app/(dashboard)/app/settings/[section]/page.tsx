import Link from "next/link";
import { notFound } from "next/navigation";
import { describeCloudState } from "@orbit/auth";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

const SECTION_META: Readonly<
  Record<string, { title: string; summary: string; endpoint: string; detail: string }>
> = {
  profile: {
    title: "Profile Settings",
    summary: "Manage display name, username, bio, timezone, and locale.",
    endpoint: "GET / PATCH /api/v1/me",
    detail: "Validated via ProfileUpdateSchema and persisted in public.profiles under RLS.",
  },
  account: {
    title: "Account Settings",
    summary: "Inspect account status and linked OAuth providers (GitHub, Google).",
    endpoint: "GET /api/v1/me",
    detail:
      "OAuth providers remain disabled until client IDs and secrets are configured in Supabase Auth.",
  },
  security: {
    title: "Security & Multi-Factor Authentication",
    summary: "Configure TOTP authenticator factors (AAL2) and password resets.",
    endpoint: "/auth/mfa · /forgot-password",
    detail:
      "Sensitive organization actions can enforce AAL2 via @orbit/auth authorize({ requireMfa: true }).",
  },
  devices: {
    title: "Linked Devices",
    summary: "View and revoke connected Desktop and CLI devices.",
    endpoint: "GET / POST / DELETE /api/v1/devices",
    detail: "Revoked devices are flagged in public.devices with an append-only audit event.",
  },
  tokens: {
    title: "Personal Access Tokens",
    summary: "Mint and revoke scoped orb_pat_ tokens for automation and CLI opt-in.",
    endpoint: "GET / POST / DELETE /api/v1/tokens",
    detail:
      "Raw tokens are shown once; only SHA-256 digests are stored inside orbit_private.personal_access_tokens.",
  },
  preferences: {
    title: "Preferences & Optional Cloud Sync",
    summary: "Configure theme, IEC/SI byte units, and opt-in cross-device preference sync.",
    endpoint: "GET / PATCH /api/v1/me/preferences",
    detail:
      "Revision checks prevent silent overwrites when two devices edit preferences concurrently.",
  },
  notifications: {
    title: "Notification Preferences",
    summary: "Control security, organization, and optional product email notifications.",
    endpoint: "GET / PATCH /api/v1/notifications",
    detail: "Email delivery requires configured Supabase SMTP credentials.",
  },
  privacy: {
    title: "Privacy & Consent",
    summary: "Review local-first boundaries and versioned consent records.",
    endpoint: "public.user_consents",
    detail: "Orbit CLI and Desktop never upload project directory trees or .env files.",
  },
  data: {
    title: "Data Export & Account Deletion",
    summary: "Request JSON data exports or initiate a 14-day cancellable deletion request.",
    endpoint: "POST /api/v1/account/export · /api/v1/account/deletion-request",
    detail:
      "Export jobs target the private account-exports storage bucket; deletion requests require explicit confirmation phrase.",
  },
};

export function generateStaticParams() {
  return Object.keys(SECTION_META).map((section) => ({ section }));
}

export default async function SettingsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const meta = SECTION_META[section];
  if (!meta) {
    notFound();
  }
  const env = getPublicSupabaseEnv();

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{meta.title}</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">{meta.summary}</p>
        </div>
        <Badge variant={env.state === "CLOUD_CONFIGURED" ? "success" : "warning"}>
          {env.state === "CLOUD_CONFIGURED" ? "Cloud Configured" : env.state}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Backend Contract</CardTitle>
          <CardDescription>{describeCloudState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p className="font-mono text-xs text-[var(--orbit-fg)]">{meta.endpoint}</p>
          <p>{meta.detail}</p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/app/settings">All Settings</Link>
            </Button>
            {env.state !== "CLOUD_CONFIGURED" ? (
              <Button asChild variant="secondary" size="sm">
                <Link href="/doc/installation">Use Local CLI</Link>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
