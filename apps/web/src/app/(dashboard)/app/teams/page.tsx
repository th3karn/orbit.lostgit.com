import Link from "next/link";
import { Users } from "lucide-react";
import { describeCloudState } from "@orbit/auth";
import { toTeamDTO } from "@orbit/database";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { TeamsManager } from "@/components/teams-manager";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Teams",
};

export default async function DashboardTeamsPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    const supabase = await createOrbitServerClient();
    const [{ data: orgs }, { data: teams }] = supabase
      ? await Promise.all([
          supabase.from("organizations").select("id,name").order("name", { ascending: true }),
          supabase.from("teams").select("*").order("created_at", { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }];

    return (
      <div className="max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Teams</h1>
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              Organization-scoped engineering teams backed by public.teams and public.team_members.
            </p>
          </div>
          <Badge variant="success">Live</Badge>
        </div>
        <TeamsManager organizations={orgs ?? []} initialTeams={(teams ?? []).map(toTeamDTO)} />
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Teams</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Organization-scoped engineering teams backed by public.teams and public.team_members.
          </p>
        </div>
        <Badge variant={session.cloudState === "CLOUD_CONFIGURED" ? "neutral" : "warning"}>
          {session.cloudState === "CLOUD_CONFIGURED" ? "Sign In Required" : session.cloudState}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Team Management</CardTitle>
          </div>
          <CardDescription>{describeCloudState(session.cloudState)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <Button asChild variant="primary" size="sm">
            <Link href="/login?next=/app/teams">Sign in to manage teams</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
