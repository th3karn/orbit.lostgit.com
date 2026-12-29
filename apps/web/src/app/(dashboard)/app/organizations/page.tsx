import Link from "next/link";
import { Building2 } from "lucide-react";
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
  title: "Organizations",
};

export default function DashboardOrganizationsPage() {
  const env = getPublicSupabaseEnv();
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
        <Badge variant={env.state === "CLOUD_CONFIGURED" ? "success" : "warning"}>
          {env.state === "CLOUD_CONFIGURED" ? "RBAC Ready" : env.state}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Organization API Boundary</CardTitle>
          </div>
          <CardDescription>{describeCloudState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <ul className="space-y-1 text-xs font-mono">
            <li>GET / POST /api/v1/organizations</li>
            <li>GET / PATCH / DELETE /api/v1/organizations/[id]</li>
            <li>GET / PATCH / DELETE /api/v1/organizations/[id]/members</li>
            <li>GET / POST /api/v1/organizations/[id]/invitations</li>
          </ul>
          <Button asChild variant="outline" size="sm">
            <Link href="/login">Sign in to manage organizations</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
