import { Activity } from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@orbit/ui";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Activity",
};

export default async function DashboardActivityPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    const supabase = await createOrbitServerClient();
    const { data: events, error } = supabase
      ? await supabase
          .from("audit_logs")
          .select("id,event_type,target_type,target_id,request_id,created_at")
          .order("created_at", { ascending: false })
          .limit(50)
      : { data: [], error: null };

    return (
      <div className="max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              Authorized audit timeline for profile, organization, device, token, and GitHub events.
            </p>
          </div>
          <Badge variant={error ? "warning" : "success"}>{error ? "Unavailable" : "Live"}</Badge>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Events</CardTitle>
            <CardDescription>
              Read-only audit records visible to your account under RLS.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {error ? (
              <p className="text-sm text-[var(--orbit-warning)]">
                Unable to load audit activity right now.
              </p>
            ) : !events || events.length === 0 ? (
              <p className="text-sm text-[var(--orbit-fg-muted)]">No events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[var(--orbit-border)]">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-mono font-medium text-[var(--orbit-fg)]">
                        {ev.event_type}
                      </p>
                      <p className="text-[var(--orbit-fg-muted)]">
                        {ev.target_type}
                        {ev.target_id ? ` · ${ev.target_id.slice(0, 12)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[var(--orbit-fg-muted)]">
                      {ev.created_at.slice(0, 16).replace("T", " ")} UTC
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

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Audit timeline for signed-in account, repository, and synchronization events.
          </p>
        </div>
        <Badge variant="neutral">Sign In Required</Badge>
      </div>

      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="No cloud activity recorded"
        description="Local CLI scans operate offline without sending telemetry or event logs to Orbit Cloud."
      />
    </div>
  );
}
