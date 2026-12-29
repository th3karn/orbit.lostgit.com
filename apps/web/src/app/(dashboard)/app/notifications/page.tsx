import Link from "next/link";
import { Bell } from "lucide-react";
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
  title: "Notifications",
};

export default function DashboardNotificationsPage() {
  const env = getPublicSupabaseEnv();
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Account, security, and organization events delivered in-app and via optional email.
          </p>
        </div>
        <Badge variant={env.state === "CLOUD_CONFIGURED" ? "success" : "warning"}>
          {env.state === "CLOUD_CONFIGURED" ? "Ready" : env.state}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Inbox Status</CardTitle>
          </div>
          <CardDescription>{describeCloudState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p className="font-mono text-xs">GET / PATCH /api/v1/notifications</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/notifications">Notification Preferences</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
