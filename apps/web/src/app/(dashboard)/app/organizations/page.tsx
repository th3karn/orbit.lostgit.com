import Link from "next/link";
import { Building2 } from "lucide-react";
import { describeCloudState } from "@orbit/auth";
import { toOrganizationDTO } from "@orbit/database";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { OrganizationsManager } from "@/components/organizations-manager";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Organizations",
};

export default async function DashboardOrganizationsPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    const supabase = await createOrbitServerClient();
    const { data } = supabase
      ? await supabase.from("organizations").select("*").order("created_at", { ascending: false })
      : { data: [] };

    return (
      <div className="max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Organizations</h1>
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              Multi-tenant organizations with OWNER, ADMIN, MEMBER, and VIEWER RBAC and sole-owner
              protection.
            </p>
          </div>
          <Badge variant="success">Live</Badge>
        </div>
        <OrganizationsManager initialOrgs={(data ?? []).map(toOrganizationDTO)} />
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Organizations</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Multi-tenant organizations with OWNER, ADMIN, MEMBER, and VIEWER RBAC and sole-owner
            protection.
          </p>
        </div>
        <Badge variant={session.cloudState === "CLOUD_CONFIGURED" ? "neutral" : "warning"}>
          {session.cloudState === "CLOUD_CONFIGURED" ? "Sign In Required" : session.cloudState}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Organization Access</CardTitle>
          </div>
          <CardDescription>{describeCloudState(session.cloudState)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <Button asChild variant="primary" size="sm">
            <Link href="/login?next=/app/organizations">Sign in to manage organizations</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
