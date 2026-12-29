import Link from "next/link";
import { Users } from "lucide-react";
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
  title: "Teams",
};

export default function DashboardTeamsPage() {
  const env = getPublicSupabaseEnv();
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Teams</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Organization-scoped engineering teams backed by public.teams and public.team_members.
          </p>
        </div>
        <Badge variant={env.state === "CLOUD_CONFIGURED" ? "success" : "warning"}>
          {env.state === "CLOUD_CONFIGURED" ? "Schema Ready" : env.state}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Team Management</CardTitle>
          </div>
          <CardDescription>{describeCloudState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p className="font-mono text-xs">GET / POST /api/v1/teams</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/organizations">Back to Organizations</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
