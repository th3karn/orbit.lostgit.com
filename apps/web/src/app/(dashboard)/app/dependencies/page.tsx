import Link from "next/link";
import { Boxes } from "lucide-react";
import { Badge, Button, EmptyState } from "@orbit/ui";

export const metadata = {
  title: "Dependencies",
};

export default function DashboardDependenciesPage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dependencies</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Cross-project dependency matrix, multi-version spreads, and duplicate package checks.
          </p>
        </div>
        <Badge variant="success">Read-Only Matrix Available</Badge>
      </div>

      <EmptyState
        icon={<Boxes className="h-5 w-5" />}
        title="Query dependency spreads via CLI or inspect local exports"
        description="Run `orbit deps . --duplicates-only` locally to inspect cross-project package versions, native binaries, and content mismatches, or load an exported JSON report in the Storage Viewer."
        action={
          <div className="flex gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/app/storage">Inspect Package Report</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/doc/duplicate-detection">Duplicate Package Docs</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
