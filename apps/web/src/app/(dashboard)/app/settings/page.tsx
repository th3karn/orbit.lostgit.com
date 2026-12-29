import Link from "next/link";
import { describeCloudState } from "@orbit/auth";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const metadata = {
  title: "Settings",
};

const SETTINGS_SECTIONS = [
  { slug: "profile", title: "Profile", desc: "Display name, username, bio, timezone, locale." },
  { slug: "account", title: "Account", desc: "Email identity, linked providers, account status." },
  {
    slug: "security",
    title: "Security & MFA",
    desc: "TOTP enrollment, password reset, active sessions.",
  },
  { slug: "devices", title: "Devices", desc: "Linked Desktop and CLI devices and revocation." },
  {
    slug: "tokens",
    title: "Access Tokens",
    desc: "Scoped personal access tokens (hashed storage).",
  },
  {
    slug: "preferences",
    title: "Preferences & Sync",
    desc: "Theme, IEC/SI units, opt-in cloud sync.",
  },
  { slug: "notifications", title: "Notifications", desc: "In-app and email alert categories." },
  {
    slug: "privacy",
    title: "Privacy & Consent",
    desc: "Consent records and local-first boundaries.",
  },
  { slug: "data", title: "Export & Deletion", desc: "Account JSON export and deletion requests." },
] as const;

export default function DashboardSettingsPage() {
  const env = getPublicSupabaseEnv();
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Account, security, device linking, sync, and privacy controls.
          </p>
        </div>
        <Badge variant={env.state === "CLOUD_CONFIGURED" ? "success" : "warning"}>
          {env.state === "CLOUD_CONFIGURED" ? "Supabase Configured" : env.state}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Cloud & Authentication Boundary</CardTitle>
          <CardDescription>{describeCloudState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)] space-y-1.5">
          <p>• Local scanning never transmits directory trees or manifest contents.</p>
          <p>• Cloud preference sync is opt-in and disabled by default.</p>
          <p>
            • Browser-local report inspection stays available at /app/storage without signing in.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SETTINGS_SECTIONS.map((item) => (
          <Link key={item.slug} href={`/app/settings/${item.slug}`} className="group block">
            <Card className="h-full transition-colors group-hover:border-[var(--orbit-accent)]">
              <CardHeader className="p-4">
                <CardTitle className="text-sm">{item.title}</CardTitle>
                <CardDescription className="text-xs">{item.desc}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
