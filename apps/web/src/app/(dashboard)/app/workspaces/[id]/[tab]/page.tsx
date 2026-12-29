import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

const TAB_COPY: Readonly<Record<string, { title: string; desc: string; endpoint: string }>> = {
  runtime: {
    title: "Workspace Runtime",
    desc: "Approved template version, isolation model, CPU/RAM/PID constraints, and dependency preparation status.",
    endpoint: "GET /api/v1/workspaces/[id]/status",
  },
  storage: {
    title: "Workspace Persistent Storage",
    desc: "Private per-workspace volume separating source files from regenerable caches and ephemeral scratch data.",
    endpoint: "supabase: public.workspace_volumes",
  },
  snapshots: {
    title: "Workspace Snapshots",
    desc: "Manual and pre-destructive snapshots with explicit consistency metadata (crash-consistent vs quiesced).",
    endpoint: "GET / POST /api/v1/workspaces/[id]/snapshots",
  },
  activity: {
    title: "Workspace Activity & Operations",
    desc: "Durable operation journal tracking provisioning, sleep/resume, installation, and reconciliation steps.",
    endpoint: "supabase: public.workspace_operations",
  },
  settings: {
    title: "Workspace Settings & Deletion",
    desc: "Resource profile, idle timeout, and explicit deletion plan requiring confirmation phrase DELETE WORKSPACE.",
    endpoint: "POST /api/v1/workspaces/[id]/deletion-plan",
  },
  secrets: {
    title: "Workspace Secret References",
    desc: "Secret names only — raw secret values are never stored in public tables or exposed via ordinary reads.",
    endpoint: "GET / POST /api/v1/workspaces/[id]/secrets",
  },
};

export default async function WorkspaceSubtabPage({
  params,
}: {
  params: Promise<{ id: string; tab: string }>;
}) {
  const { id, tab } = await params;
  const meta = TAB_COPY[tab];
  if (!meta) notFound();

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{meta.title}</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{id}</p>
        </div>
        <Badge variant="neutral">Phase 10 Foundation</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{meta.endpoint}</CardTitle>
          <CardDescription>{meta.desc}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}`}>Back to Workspace</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
