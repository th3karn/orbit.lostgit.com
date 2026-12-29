import Link from "next/link";
import { User } from "lucide-react";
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

export const metadata = {
  title: "Profile",
};

export default function DashboardProfilePage() {
  const env = getPublicSupabaseEnv();
  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Developer identity, username, locale, and timezone stored in public.profiles.
          </p>
        </div>
        <Badge variant={env.state === "CLOUD_CONFIGURED" ? "success" : "warning"}>
          {env.state === "CLOUD_CONFIGURED" ? "Cloud Configured" : env.state}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Account Identity</CardTitle>
          </div>
          <CardDescription>{describeCloudState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            API endpoint: <code className="font-mono text-xs">GET / PATCH /api/v1/me</code>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/app/settings/profile">Profile Settings</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
