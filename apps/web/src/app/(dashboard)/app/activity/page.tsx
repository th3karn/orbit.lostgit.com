import { Activity } from "lucide-react";
import { Badge, EmptyState } from "@orbit/ui";

export const metadata = {
  title: "Activity",
};

export default function DashboardActivityPage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Audit timeline for remote workspace builds and sync events.
          </p>
        </div>
        <Badge variant="neutral">Phase 08+ Planned</Badge>
      </div>

      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="No cloud activity recorded"
        description="Local CLI scans operate offline without sending telemetry or event logs to Orbit Cloud."
      />
    </div>
  );
}
