import Link from "next/link";
import { Badge, Button } from "@orbit/ui";
import { StorageIntelligenceViewer } from "@/components/storage-intelligence-viewer";

export const metadata = {
  title: "Storage Intelligence",
};

export default function DashboardStoragePage() {
  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Storage Intelligence</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Client-side viewer for Orbit Phase 02 local JSON analysis reports (7 storage
            measurements, duplicate files, package spreads, insights, and snapshots).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Phase 02 Ready</Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/doc/storage-analysis">Storage Analysis Docs</Link>
          </Button>
        </div>
      </div>

      <StorageIntelligenceViewer />
    </div>
  );
}
