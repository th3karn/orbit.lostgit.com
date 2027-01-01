import Link from "next/link";
import { Bell } from "lucide-react";
import { describeCloudState } from "@orbit/auth";
import { toNotificationDTO } from "@orbit/database";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { NotificationsInbox } from "@/components/notifications-inbox";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Notifications",
};

export default async function DashboardNotificationsPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    const supabase = await createOrbitServerClient();
    const { data } = supabase
      ? await supabase
          .from("notifications")
          .select("*")
          .eq("user_id", session.user.id)
          .order("created_at", { ascending: false })
          .limit(50)
      : { data: [] };

    return (
      <div className="max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              Account, security, and organization events delivered in-app.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/notifications">Preferences</Link>
          </Button>
        </div>
        <NotificationsInbox initialItems={(data ?? []).map(toNotificationDTO)} />
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Account, security, and organization events delivered in-app and via optional email.
          </p>
        </div>
        <Badge variant={session.cloudState === "CLOUD_CONFIGURED" ? "neutral" : "warning"}>
          {session.cloudState === "CLOUD_CONFIGURED" ? "Sign In Required" : session.cloudState}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Inbox Status</CardTitle>
          </div>
          <CardDescription>{describeCloudState(session.cloudState)}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="primary" size="sm">
            <Link href="/login?next=/app/notifications">Sign in to view notifications</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
