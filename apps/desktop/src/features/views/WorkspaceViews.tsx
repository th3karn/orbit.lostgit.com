import React from "react";
import {
  AlertTriangle,
  Copy,
  Database,
  FileUp,
  FolderGit2,
  HardDrive,
  Moon,
  RotateCcw,
  Share2,
  Shield,
  Sparkles,
  Star,
  XCircle,
} from "lucide-react";
import type {
  CleanupPlanV3,
  OperationAuditReport,
  OrbitAnalysisBundle,
  Phase4AuditBundle,
} from "@orbit/types";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  StorageBarChart,
  StorageHistoryChart,
  StorageTreemapChart,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  formatUiBytes,
} from "@orbit/ui";
import type { DesktopRuntimeStatus, NativeEngineHealthDto } from "../../bridge/native-bridge.js";
import type {
  DesktopSettings,
  DesktopTaskEntry,
  NavSection,
  ProjectOrgMeta,
} from "../../types/desktop.js";

interface WorkspaceViewsProps {
  section: NavSection;
  bundle: OrbitAnalysisBundle | null;
  cleanupPlan: CleanupPlanV3 | null;
  auditReport: OperationAuditReport | null;
  phase4Bundle: Phase4AuditBundle | null;
  runtime: DesktopRuntimeStatus | null;
  engineHealth: NativeEngineHealthDto | null;
  tasks: DesktopTaskEntry[];
  settings: DesktopSettings;
  projectMeta: Record<string, ProjectOrgMeta>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onToggleFavorite: (projectId: string) => void;
  onNavigate: (section: NavSection) => void;
  onCancelTask: (taskId: string) => void;
  onTriggerImport: () => void;
}

export function WorkspaceViews({
  section,
  bundle,
  cleanupPlan,
  auditReport,
  phase4Bundle,
  runtime,
  engineHealth,
  tasks,
  settings,
  projectMeta,
  searchQuery,
  onSearchChange,
  onToggleFavorite,
  onNavigate,
  onCancelTask,
  onTriggerImport,
}: WorkspaceViewsProps) {
  const [measurementMode, setMeasurementMode] = React.useState<
    "logical" | "unique" | "allocated" | "duplicate"
  >(settings.storage.defaultMeasurementMode);
  const [pmFilter, setPmFilter] = React.useState<string>("all");
  const [selectedProjectId, setSelectedProjectId] = React.useState<string | null>(null);

  const importHint = (
    <Button variant="outline" onClick={onTriggerImport}>
      <FileUp className="h-4 w-4" />
      <span>Import Orbit JSON Report</span>
    </Button>
  );

  if (section === "overview") {
    const logical = bundle?.measurements.logicalStorage.bytes ?? null;
    const unique = bundle?.measurements.uniqueIdentityStorage.bytes ?? null;
    const dup = bundle?.measurements.duplicateContentStorage.bytes ?? null;
    const alloc = bundle?.measurements.allocatedStorage.bytes ?? null;
    const hibernated =
      auditReport?.operations.filter(
        (op) => op.operationType === "hibernate" && op.status === "COMMITTED",
      ).length ?? 0;

    return (
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Projects</CardDescription>
              <CardTitle className="font-mono text-2xl">
                {bundle ? bundle.projects.length : "—"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-[var(--orbit-fg-muted)]">
              {bundle ? "From imported/scanned report" : "No report loaded"}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Logical Storage</CardDescription>
              <CardTitle className="font-mono text-2xl">
                {logical !== null ? formatUiBytes(logical) : "—"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-[var(--orbit-fg-muted)]">
              Path-summed file sizes
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Unique Identities</CardDescription>
              <CardTitle className="font-mono text-2xl">
                {unique !== null ? formatUiBytes(unique) : "—"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-[var(--orbit-fg-muted)]">
              Hard-link deduplicated
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Allocated Blocks</CardDescription>
              <CardTitle className="font-mono text-2xl">
                {alloc !== null ? formatUiBytes(alloc) : "Unavailable"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-[var(--orbit-fg-muted)]">
              Never equated with logical
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>Duplicate / Hibernated</CardDescription>
              <CardTitle className="font-mono text-2xl">
                {dup !== null ? formatUiBytes(dup) : "—"} · {hibernated}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-[var(--orbit-fg-muted)]">
              Distinct-identity duplicates
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>
              Local-first actions route through validated Orbit plans and read-only inspectors.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {importHint}
            <Button variant="outline" onClick={() => onNavigate("projects")}>
              <FolderGit2 className="h-4 w-4" />
              <span>Projects</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate("storage")}>
              <HardDrive className="h-4 w-4" />
              <span>Storage Explorer</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate("duplicates")}>
              <Copy className="h-4 w-4" />
              <span>Duplicates</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate("cleanup")}>
              <Sparkles className="h-4 w-4" />
              <span>Cleanup Center</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate("hibernation")}>
              <Moon className="h-4 w-4" />
              <span>Hibernation</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate("stores")}>
              <Database className="h-4 w-4" />
              <span>Shared Store</span>
            </Button>
          </CardContent>
        </Card>

        {!bundle ? (
          <EmptyState
            title="No workspace data loaded"
            description="Launch Orbit Desktop via Tauri 2 to scan approved directories natively, or import a real JSON report exported by orbit report . --format json."
            action={importHint}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Largest Projects (Logical Bytes)</CardTitle>
              </CardHeader>
              <CardContent>
                <StorageBarChart
                  title="Top Projects"
                  items={bundle.projects.slice(0, 8).map((p) => ({
                    id: p.id,
                    label: p.name,
                    bytes: String(
                      Math.max(
                        0,
                        (p.logicalDependencyBytes ?? 0) +
                          (p.logicalCacheBytes ?? 0) +
                          (p.logicalBuildBytes ?? 0),
                      ),
                    ),
                    tone: "accent" as const,
                  }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Optimization Recommendations</CardTitle>
                <CardDescription>
                  Read-only overlap-aware suggestions ({bundle.recommendations.length})
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {bundle.recommendations.slice(0, 5).map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--orbit-fg)]">{rec.title}</span>
                      <Badge variant="accent">{rec.risk}</Badge>
                    </div>
                    <p className="mt-1 text-[var(--orbit-fg-muted)]">{rec.description}</p>
                  </div>
                ))}
                {bundle.recommendations.length === 0 ? (
                  <p className="text-[var(--orbit-fg-muted)]">No recommendations in report.</p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    );
  }

  if (section === "projects") {
    if (!bundle) {
      return (
        <EmptyState
          title="No projects discovered yet"
          description="Scan an approved directory natively or import an Orbit analysis JSON report to browse, search, favorite, and inspect projects."
          action={importHint}
        />
      );
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = bundle.projects
      .filter((p) => {
        if (pmFilter !== "all" && p.packageManager !== pmFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.path.toLowerCase().includes(q) ||
          p.frameworks.some((f) => f.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const fa = projectMeta[a.id]?.favorite ? 1 : 0;
        const fb = projectMeta[b.id]?.favorite ? 1 : 0;
        if (fa !== fb) return fb - fa;
        return (b.logicalDependencyBytes ?? 0) - (a.logicalDependencyBytes ?? 0);
      });

    const selected = filtered.find((p) => p.id === selectedProjectId) ?? null;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Filter projects"
            placeholder="Search projects by name, path, or framework..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="max-w-sm"
          />
          <select
            aria-label="Filter by package manager"
            value={pmFilter}
            onChange={(e) => setPmFilter(e.target.value)}
            className="rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-2.5 py-1.5 text-xs"
          >
            <option value="all">All managers</option>
            <option value="pnpm">pnpm</option>
            <option value="npm">npm</option>
            <option value="yarn">yarn</option>
            <option value="bun">bun</option>
            <option value="unknown">unknown</option>
          </select>
          <span className="ml-auto text-xs text-[var(--orbit-fg-muted)]">
            {filtered.length} of {bundle.projects.length} projects
          </span>
        </div>

        <div className="overflow-x-auto rounded-md border border-[var(--orbit-border)]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>Project</TableHead>
                <TableHead>Frameworks</TableHead>
                <TableHead>Manager</TableHead>
                <TableHead className="text-right">Dependencies</TableHead>
                <TableHead className="text-right">Cache</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => {
                const fav = Boolean(projectMeta[p.id]?.favorite);
                return (
                  <TableRow
                    key={p.id}
                    onClick={() => setSelectedProjectId(p.id)}
                    className={`cursor-pointer ${
                      selectedProjectId === p.id ? "bg-[var(--orbit-accent)]/10" : ""
                    }`}
                  >
                    <TableCell>
                      <button
                        type="button"
                        aria-label={fav ? `Unfavorite ${p.name}` : `Favorite ${p.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(p.id);
                        }}
                        className="cursor-pointer"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            fav
                              ? "fill-[var(--orbit-warning)] text-[var(--orbit-warning)]"
                              : "text-[var(--orbit-fg-subtle)]"
                          }`}
                        />
                      </button>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{p.name}</p>
                      <p className="max-w-xs truncate font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                        {p.path}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">{p.frameworks.join(", ") || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="neutral">{p.packageManager}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {p.logicalDependencyBytes !== null
                        ? formatUiBytes(BigInt(p.logicalDependencyBytes))
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {p.logicalCacheBytes !== null
                        ? formatUiBytes(BigInt(p.logicalCacheBytes))
                        : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.hasNodeModules ? "success" : "warning"}>
                        {p.hasNodeModules ? "Installed" : "No node_modules"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {selected ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{selected.name}</CardTitle>
                <Badge variant="accent">{selected.packageManager}</Badge>
              </div>
              <CardDescription className="font-mono text-xs">{selected.path}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Lockfiles</p>
                <p className="mt-0.5 font-mono">{selected.lockfilePaths.length}</p>
              </div>
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Dependencies / Dev</p>
                <p className="mt-0.5 font-mono">
                  {selected.dependencyCount} / {selected.devDependencyCount}
                </p>
              </div>
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Physical Size</p>
                <p className="mt-0.5 font-mono">
                  {selected.physicalSizeBytes !== null
                    ? formatUiBytes(BigInt(selected.physicalSizeBytes))
                    : "Unavailable"}
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    );
  }

  if (section === "storage") {
    if (!bundle) {
      return (
        <EmptyState
          title="Storage Explorer needs a report"
          description="Import an Orbit Phase 02 JSON report or scan via Tauri 2 to explore logical, unique-identity, allocated, and duplicate storage."
          action={importHint}
        />
      );
    }

    const activeMetric =
      measurementMode === "logical"
        ? bundle.measurements.logicalStorage
        : measurementMode === "unique"
          ? bundle.measurements.uniqueIdentityStorage
          : measurementMode === "allocated"
            ? bundle.measurements.allocatedStorage
            : bundle.measurements.duplicateContentStorage;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["logical", "unique", "allocated", "duplicate"] as const).map((m) => (
            <Button
              key={m}
              variant={measurementMode === m ? "primary" : "outline"}
              onClick={() => setMeasurementMode(m)}
            >
              <span className="capitalize">{m}</span>
            </Button>
          ))}
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="capitalize">{measurementMode} Storage</CardTitle>
              <Badge variant={activeMetric.quality === "unavailable" ? "warning" : "success"}>
                {activeMetric.quality}
              </Badge>
            </div>
            <CardDescription className="font-mono text-xs">{activeMetric.method}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="font-mono text-3xl font-semibold">
              {activeMetric.bytes !== null ? formatUiBytes(activeMetric.bytes) : "Unavailable"}
            </p>
            {activeMetric.limitations.length > 0 ? (
              <ul className="space-y-1 text-xs text-[var(--orbit-fg-muted)]">
                {activeMetric.limitations.map((lim) => (
                  <li key={lim}>• {lim}</li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Storage Treemap (Logical Breakdown)</CardTitle>
              <CardDescription>Aggregated across discovered projects</CardDescription>
            </CardHeader>
            <CardContent>
              <StorageTreemapChart
                title="Projects Treemap"
                items={bundle.projects.slice(0, 12).map((p) => ({
                  id: p.id,
                  label: p.name,
                  bytes: String(
                    Math.max(
                      0,
                      (p.logicalDependencyBytes ?? 0) +
                        (p.logicalCacheBytes ?? 0) +
                        (p.logicalBuildBytes ?? 0),
                    ),
                  ),
                  subtitle: p.packageManager,
                  tone: "accent" as const,
                }))}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Historical Snapshots</CardTitle>
              <CardDescription>{bundle.history.length} recorded snapshot(s)</CardDescription>
            </CardHeader>
            <CardContent>
              <StorageHistoryChart
                title="Unique Identity History"
                points={bundle.history.map((s) => ({
                  snapshotId: s.snapshotId,
                  label: s.createdAt.slice(0, 10),
                  bytes: s.uniqueIdentityBytes,
                  partial: s.completeness === "partial",
                }))}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (section === "duplicates") {
    if (!bundle) {
      return (
        <EmptyState
          title="No duplicate analysis loaded"
          description="Import an Orbit JSON report containing staged duplicate analysis. Orbit never deletes duplicate files automatically."
          action={importHint}
        />
      );
    }
    return (
      <div className="overflow-x-auto rounded-md border border-[var(--orbit-border)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Group</TableHead>
              <TableHead>Verification</TableHead>
              <TableHead className="text-right">Files</TableHead>
              <TableHead className="text-right">Duplicate Bytes</TableHead>
              <TableHead>Sample Path</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bundle.duplicates.groups.map((g) => (
              <TableRow key={g.groupId}>
                <TableCell className="font-mono text-xs">{g.groupId}</TableCell>
                <TableCell>
                  <Badge variant={g.verificationLevel === "byte-verified" ? "success" : "accent"}>
                    {g.verificationLevel}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-xs">
                  {g.distinctIdentityCount}
                </TableCell>
                <TableCell className="text-right font-mono text-xs">
                  {formatUiBytes(g.estimatedDuplicateLogicalBytes)}
                </TableCell>
                <TableCell className="max-w-xs truncate font-mono text-[11px]">
                  {g.members[0]?.path ?? "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  if (section === "cleanup") {
    if (!cleanupPlan) {
      return (
        <EmptyState
          title="No cleanup plan imported"
          description="Generate a read-only dry-run plan with orbit clean --json and import it here to inspect scope and safety classifications."
          action={importHint}
        />
      );
    }
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Cleanup Plan Preview ({cleanupPlan.planId})</CardTitle>
            <Badge variant="warning">Dry-Run / Quarantine Default</Badge>
          </div>
          <CardDescription>
            {cleanupPlan.candidates.length} candidate(s) · Same-volume quarantine never reclaims
            physical disk space until explicitly purged.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {cleanupPlan.candidates.slice(0, 20).map((c) => (
            <div
              key={c.candidateId}
              className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate font-mono">{c.targetPath}</p>
                <p className="text-[11px] text-[var(--orbit-fg-muted)]">
                  Category {c.category} · {c.risk}
                </p>
              </div>
              <Badge variant={c.eligible ? "success" : "warning"}>
                {c.eligible ? "eligible" : "blocked"}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (section === "hibernation" || section === "recovery") {
    if (!auditReport) {
      return (
        <EmptyState
          title={section === "hibernation" ? "No hibernation audit loaded" : "No recovery records"}
          description="Import a Phase 03 audit JSON report (orbit operations audit --json) to inspect lifecycle states, quarantine entries, and recovery readiness."
          action={importHint}
        />
      );
    }
    if (section === "hibernation") {
      const hibOps = auditReport.operations.filter(
        (op) => op.operationType === "hibernate" || op.operationType === "restore-dependencies",
      );
      return (
        <Card>
          <CardHeader>
            <CardTitle>Project Lifecycle &amp; Hibernation</CardTitle>
            <CardDescription>{hibOps.length} hibernation/restore journal record(s)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {hibOps.map((op) => (
              <div
                key={op.operationId}
                className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-2"
              >
                <span className="font-mono">{op.sourcePath}</span>
                <Badge variant={op.status === "COMMITTED" ? "accent" : "neutral"}>
                  {op.operationType} · {op.status}
                </Badge>
              </div>
            ))}
            {hibOps.length === 0 ? (
              <p className="text-[var(--orbit-fg-muted)]">
                No hibernation operations recorded in imported audit report.
              </p>
            ) : null}
          </CardContent>
        </Card>
      );
    }
    return (
      <Card>
        <CardHeader>
          <CardTitle>Recovery Center &amp; Quarantine</CardTitle>
          <CardDescription>
            {auditReport.quarantineEntries.length} quarantine entry(s) · Never overwrites newly
            created user files.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {auditReport.quarantineEntries.map((q) => (
            <div
              key={q.quarantineId}
              className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate font-mono">{q.originalTargetPath}</p>
                <p className="text-[11px] text-[var(--orbit-fg-muted)]">
                  {formatUiBytes(q.logicalBytes)} · {q.status}
                </p>
              </div>
              <Badge variant={q.status === "QUARANTINED" ? "warning" : "success"}>{q.status}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (section === "stores" || section === "migration" || section === "packages") {
    if (!phase4Bundle && !bundle) {
      return (
        <EmptyState
          title="No dependency or store data loaded"
          description="Import a Phase 04 audit JSON bundle (orbit sharing / store) or Phase 02 analysis report to inspect shared pnpm stores, packages, and migrations."
          action={importHint}
        />
      );
    }
    if (section === "stores") {
      return (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Share2 className="h-4 w-4 text-[var(--orbit-accent)]" />
              <CardTitle>Shared Package Stores</CardTitle>
            </div>
            <CardDescription>
              Read-only diagnostics; Orbit never mutates pnpm internals.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(phase4Bundle?.stores ?? []).map((s) => (
              <div
                key={s.identity.storeId}
                className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-2"
              >
                <div>
                  <p className="font-mono">{s.identity.storePath}</p>
                  <p className="text-[11px] text-[var(--orbit-fg-muted)]">
                    {s.identity.backend} {s.packageManagerVersion ?? ""} · Volume{" "}
                    {s.volume.volumeId ?? "unknown"}
                  </p>
                </div>
                <Badge variant={s.health.status === "healthy" ? "success" : "warning"}>
                  {s.health.status}
                </Badge>
              </div>
            ))}
            {(phase4Bundle?.stores ?? []).length === 0 ? (
              <p className="text-[var(--orbit-fg-muted)]">No store records in imported bundle.</p>
            ) : null}
          </CardContent>
        </Card>
      );
    }
    if (section === "migration") {
      return (
        <Card>
          <CardHeader>
            <CardTitle>Migration Assistant (npm → pnpm)</CardTitle>
            <CardDescription>
              Use the staged CLI workflow (`orbit migrate check/plan/stage/apply/rollback`) for
              journaled migrations with edit-conflict protection.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
            <div className="flex items-center gap-2 text-[var(--orbit-fg)]">
              <Shield className="h-4 w-4 text-[var(--orbit-success)]" />
              <span>Staging runs in isolation; source repo remains untouched until approval.</span>
            </div>
            <p>Recorded migrations in bundle: {phase4Bundle?.migrations.length ?? 0}</p>
            <p>Recorded rollbacks in bundle: {phase4Bundle?.rollbacks.length ?? 0}</p>
          </CardContent>
        </Card>
      );
    }
    return (
      <Card>
        <CardHeader>
          <CardTitle>Installed Packages &amp; Multi-Version Spread</CardTitle>
          <CardDescription>
            {bundle?.packages.distinctPackageNames ?? 0} distinct package name(s)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {(bundle?.packages.multiVersionPackages ?? []).slice(0, 15).map((pkg) => (
            <div
              key={pkg.name}
              className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5"
            >
              <span className="font-mono font-medium">{pkg.name}</span>
              <span className="font-mono text-[var(--orbit-fg-muted)]">
                {pkg.distinctVersions.join(", ")}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (section === "performance") {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Native Engine Overview</CardTitle>
            <CardDescription>
              Protocol {runtime?.protocolVersion ?? "1.0.0"} · Local-only (zero telemetry)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
            <div className="flex justify-between">
              <span>Bridge Mode</span>
              <span className="font-mono text-[var(--orbit-fg)]">
                {runtime?.tauriAvailable ? "Tauri 2 Native IPC" : "Browser/Vite Preview"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Active Profile</span>
              <Badge variant="accent">
                {engineHealth?.metrics.activeProfile ?? settings.performance.profile}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span>Logical CPUs</span>
              <span className="font-mono text-[var(--orbit-fg)]">
                {engineHealth?.platform.logicalCpus ?? runtime?.logicalCpus ?? "Unavailable"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Process RSS</span>
              <span className="font-mono text-[var(--orbit-fg)]">
                {engineHealth?.metrics.processRssBytes
                  ? formatUiBytes(engineHealth.metrics.processRssBytes)
                  : "Unavailable"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>CPU %</span>
              <span className="font-mono text-[var(--orbit-fg)]">
                {engineHealth?.metrics.cpuPercent ?? "Unavailable (no sampler)"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Filesystem Watcher</span>
              <span className="font-mono text-[var(--orbit-fg)]">
                {engineHealth?.watcherEnabled ? "Active" : "Disabled by default"}
              </span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Honest Measurement Limitations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--orbit-warning)]" />
              <p>
                Orbit never fabricates CPU percentages, memory caps, or throughput charts when
                running without live native sampling.
              </p>
            </div>
            <p>
              Run <code className="font-mono">pnpm orbit engine doctor</code> for live CLI
              diagnostics and <code className="font-mono">pnpm benchmark:compare</code> for
              synthetic fixture timings.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (section === "tasks") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Background Tasks</CardTitle>
          <CardDescription>
            Closing the task panel never cancels active jobs. Destructive runs never auto-retry.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {tasks.length === 0 ? (
            <p className="text-[var(--orbit-fg-muted)]">No tasks recorded in this session.</p>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-2"
              >
                <div>
                  <p className="font-medium text-[var(--orbit-fg)]">{t.label}</p>
                  <p className="text-[11px] text-[var(--orbit-fg-muted)]">{t.detail}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      t.status === "completed"
                        ? "success"
                        : t.status === "failed"
                          ? "warning"
                          : "accent"
                    }
                  >
                    {t.status}
                  </Badge>
                  {t.status === "running" ? (
                    <Button variant="ghost" onClick={() => onCancelTask(t.id)}>
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    );
  }

  // activity
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <RotateCcw className="h-4 w-4 text-[var(--orbit-accent)]" />
          <CardTitle>Activity &amp; Operation History</CardTitle>
        </div>
        <CardDescription>
          Session events and imported audit records (credentials always redacted).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        {tasks.length === 0 && !auditReport ? (
          <p className="text-[var(--orbit-fg-muted)]">No operations recorded yet.</p>
        ) : (
          <>
            {tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5"
              >
                <span>
                  {t.label} — <span className="text-[var(--orbit-fg-muted)]">{t.detail}</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--orbit-fg-subtle)]">
                  {t.startedAt.slice(11, 19)}
                </span>
              </div>
            ))}
          </>
        )}
      </CardContent>
    </Card>
  );
}
