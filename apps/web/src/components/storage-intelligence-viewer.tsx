"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  HardDrive,
  Info,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  CleanupPlanV3Schema,
  OperationAuditReportSchema,
  OrbitAnalysisBundleSchema,
  ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
  ORBIT_PHASE3_SCHEMA_VERSION,
  ORBIT_PHASE4_SCHEMA_VERSION,
  ORBIT_REPORT_SCHEMA_VERSION,
  Phase4AuditBundleSchema,
  type CleanupPlanV3,
  type OperationAuditReport,
  type OrbitAnalysisBundle,
  type Phase4AuditBundle,
  type PrecisionStorageMeasurement,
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
  ErrorState,
  SearchInput,
  StorageBarChart,
  StorageHistoryChart,
  StorageTreemapChart,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  formatUiBytes,
  parseDecimalBytes,
} from "@orbit/ui";

const MAX_BROWSER_JSON_BYTES = 25 * 1024 * 1024;

function createIllustrativeSampleBundle(): OrbitAnalysisBundle {
  return {
    schemaVersion: ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
    phase1SchemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
    generatedAt: "2026-01-15T12:00:00.000Z",
    rootPath: "<illustrative-demo>/projects",
    mode: "standard",
    redactedPaths: true,
    methodology: [
      "ILLUSTRATIVE DEMO REPORT ONLY — not scanned from your local filesystem.",
      "Logical storage counts file sizes per path; unique identity deduplicates hard-linked (volume, fileId) entries.",
      "Confirmed Recovered Storage is unavailable in Phase 02 because zero destructive cleanup occurs.",
    ],
    projects: [
      {
        id: "demo-next-storefront",
        name: "demo-next-storefront",
        path: "<root>/demo-next-storefront",
        projectType: "application",
        status: "active",
        frameworks: ["Next.js", "React"],
        technologies: ["TypeScript", "Tailwind CSS"],
        packageManager: "npm",
        declaredPackageManager: "npm@10.9.0",
        lockfilePaths: ["<root>/demo-next-storefront/package-lock.json"],
        dependencyCount: 14,
        devDependencyCount: 6,
        nodeEngines: ">=20.0.0",
        hasNodeModules: true,
        logicalDependencyBytes: 262_144_000,
        logicalCacheBytes: 67_108_864,
        logicalBuildBytes: 12_582_912,
        physicalSizeBytes: null,
        physicalSizeStatus: "unavailable",
        physicalSizeNote: "Illustrative example: Windows NTFS allocation unavailable via Node stat",
        directories: [],
        lastModifiedAt: "2025-09-10T08:00:00.000Z",
        hasGitRepository: true,
        workspaceMembership: {
          isWorkspaceRoot: false,
          isWorkspaceMember: false,
          rootProjectId: null,
          rootPath: null,
          workspacePatterns: [],
        },
        scannedAt: "2026-01-15T12:00:00.000Z",
        scanCompleteness: "complete",
        warnings: [],
      },
      {
        id: "demo-mern-api",
        name: "demo-mern-api",
        path: "<root>/demo-mern-api",
        projectType: "application",
        status: "active",
        frameworks: ["Express", "Node.js"],
        technologies: ["TypeScript"],
        packageManager: "pnpm",
        declaredPackageManager: "pnpm@10.0.0",
        lockfilePaths: ["<root>/demo-mern-api/pnpm-lock.yaml"],
        dependencyCount: 8,
        devDependencyCount: 4,
        nodeEngines: ">=20.0.0",
        hasNodeModules: true,
        logicalDependencyBytes: 94_371_840,
        logicalCacheBytes: 4_194_304,
        logicalBuildBytes: 2_097_152,
        physicalSizeBytes: null,
        physicalSizeStatus: "unavailable",
        physicalSizeNote: "Illustrative example only",
        directories: [],
        lastModifiedAt: "2026-01-12T10:00:00.000Z",
        hasGitRepository: true,
        workspaceMembership: {
          isWorkspaceRoot: false,
          isWorkspaceMember: false,
          rootProjectId: null,
          rootPath: null,
          workspacePatterns: [],
        },
        scannedAt: "2026-01-15T12:00:00.000Z",
        scanCompleteness: "complete",
        warnings: [],
      },
    ],
    storageReport: {
      schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
      rootPath: "<illustrative-demo>/projects",
      generatedAt: "2026-01-15T12:00:00.000Z",
      totalProjects: 2,
      activeProjects: 2,
      missingDependencyProjects: 0,
      logicalTotalBytes: 442_499_072,
      logicalDependencyBytes: 356_515_840,
      logicalCacheBytes: 71_303_168,
      logicalBuildBytes: 14_680_064,
      uniqueContentEstimateBytes: 318_000_000,
      allocatedPhysicalBytes: null,
      potentiallyReclaimableBytes: 185_000_000,
      confirmedRecoveredBytes: 0,
      sharedFileCount: 412,
      deduplicatedIdentityCount: 95,
      physicalMeasurementStatus: "unavailable",
      limitations: [
        "Illustrative demonstration payload only — generate your real report locally using the CLI.",
      ],
    },
    measurements: {
      logicalStorage: {
        bytes: "442499072",
        quality: "exact",
        method: "recursive-lstat-file-length-sum",
        limitations: ["Illustrative example dataset"],
      },
      uniqueIdentityStorage: {
        bytes: "318000000",
        quality: "filesystem-reported",
        method: "volume-and-inode-deduplication",
        limitations: [],
      },
      allocatedStorage: {
        bytes: null,
        quality: "unavailable",
        method: "win32-native-allocation-unavailable-in-node-stat",
        limitations: ["Allocated disk blocks unavailable without native Win32 bridge."],
      },
      sharedIdentityStorage: {
        bytes: "94371840",
        quality: "filesystem-reported",
        method: "nlink-and-multi-path-identity-tracking",
        limitations: [],
      },
      duplicateContentStorage: {
        bytes: "62914560",
        quality: "filesystem-reported",
        method: "staged-duplicate-pipeline-standard",
        limitations: [],
      },
      estimatedOptimizationOpportunity: {
        bytes: "130023424",
        quality: "estimated",
        method: "overlap-aware-deduplication-and-cache-estimate",
        limitations: ["Subject to external hard links and verification before Phase 03 cleanup."],
      },
      confirmedRecoveredStorage: {
        bytes: null,
        quality: "unavailable",
        method: "read-only-phase-02",
        limitations: ["Phase 02 executes strictly read-only analysis."],
      },
    },
    identitySummary: {
      uniqueIdentityCount: 1842,
      hardLinkedIdentityCount: 412,
      observedHardLinkEntries: 824,
      sharedAcrossProjectsCount: 95,
      sharedLogicalBytes: "94371840",
      possibleExternalReferenceCount: 310,
      unsupportedIdentityCount: 0,
    },
    duplicates: {
      mode: "standard",
      minFileBytes: "1024",
      candidatesEnumerated: 1842,
      zeroLengthSkipped: 12,
      hardLinkedIdentitiesDeduplicated: 412,
      sizeCandidateGroups: 64,
      filesHashed: 128,
      filesByteVerified: 0,
      unstableFilesSkipped: 0,
      groups: [
        {
          groupId: "dup_demo_01",
          logicalBytes: "4194304",
          distinctIdentityCount: 2,
          observedPathCount: 2,
          verificationLevel: "hash-matched",
          sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
          referencingProjectIds: ["demo-next-storefront", "demo-mern-api"],
          referencingPackages: ["typescript"],
          hasExistingHardLinkSharing: false,
          estimatedDuplicateLogicalBytes: "4194304",
          allocationMeasurementAvailable: false,
          limitations: [
            "Standard mode hash-matched; run --mode deep for byte-by-byte verification.",
          ],
          members: [
            {
              path: "<root>/demo-next-storefront/node_modules/typescript/lib/tsserver.js",
              identityKey: "1:1001",
              volumeId: "1",
              projectId: "demo-next-storefront",
              projectName: "demo-next-storefront",
              category: "dependencies",
              packageName: "typescript",
              reportedNlink: 1,
            },
            {
              path: "<root>/demo-mern-api/node_modules/.pnpm/typescript@5.9.3/node_modules/typescript/lib/tsserver.js",
              identityKey: "1:2002",
              volumeId: "1",
              projectId: "demo-mern-api",
              projectName: "demo-mern-api",
              category: "dependencies",
              packageName: "typescript",
              reportedNlink: 2,
            },
          ],
        },
      ],
      totalDuplicateLogicalBytes: "62914560",
      warnings: [],
    },
    packages: {
      totalPackageInstances: 215,
      distinctPackageNames: 148,
      duplicateVersionGroups: [
        {
          name: "typescript",
          version: "5.9.3",
          instanceCount: 2,
          distinctContentGroupCount: 1,
          hasContentMismatch: false,
          sharedIdentityCount: 0,
          hasNativeBinaries: false,
          totalLogicalBytes: "54525952",
          estimatedRedundantLogicalBytes: "27262976",
          referencingProjectIds: ["demo-next-storefront", "demo-mern-api"],
          instances: [],
          notes: [],
        },
      ],
      multiVersionPackages: [
        {
          name: "zod",
          distinctVersions: ["3.24.2", "4.3.5"],
          projectCount: 2,
          instanceCount: 2,
          totalLogicalBytes: "6291456",
        },
      ],
      unsupportedLayouts: [],
      totalRedundantPackageLogicalBytes: "27262976",
    },
    stores: [
      {
        storeType: "pnpm-virtual-store",
        path: "<root>/demo-mern-api/node_modules/.pnpm",
        category: "virtual-store",
        logicalBytes: "94371840",
        fileCount: 640,
        hardLinkedFileCount: 590,
        notes: "Illustrative example virtual store",
      },
    ],
    inactivity: [
      {
        projectId: "demo-next-storefront",
        projectName: "demo-next-storefront",
        category: "long-term-inactive-candidate",
        daysSinceObservedSourceActivity: 127,
        latestObservedSourceTimestamp: "2025-09-10T08:00:00.000Z",
        evidence: ["Illustrative manifest/source timestamp 127d ago"],
        note: "Demo sample",
      },
      {
        projectId: "demo-mern-api",
        projectName: "demo-mern-api",
        category: "active-candidate",
        daysSinceObservedSourceActivity: 3,
        latestObservedSourceTimestamp: "2026-01-12T10:00:00.000Z",
        evidence: ["Illustrative source edit 3d ago"],
        note: "Demo sample",
      },
    ],
    recommendations: [
      {
        id: "rec_demo_caches",
        category: "large-framework-caches",
        title: "Regenerable framework caches total 64.0 MiB in demo-next-storefront",
        description: "Illustrative .next build cache recommendation.",
        evidence: ["demo-next-storefront: 64.0 MiB (.next)"],
        affectedProjectIds: ["demo-next-storefront"],
        affectedPaths: ["<root>/demo-next-storefront/.next"],
        confidence: "high",
        risk: "low",
        estimatedLogicalOpportunityBytes: "67108864",
        overlapAdjustedLogicalOpportunityBytes: "67108864",
        physicalMeasurementAvailable: false,
        prerequisites: ["Stop dev server before future cleanup"],
        suggestedFutureAction: "Planned Phase 03: orbit clean --caches --dry-run",
        limitations: ["Illustrative example only"],
      },
    ],
    incrementalStats: {
      mode: "incremental",
      filesObserved: 1842,
      filesNewlyIndexed: 400,
      filesChanged: 0,
      filesReusedFromIndex: 1442,
      filesRequiringHashing: 128,
      filesVerified: 0,
      entriesSkipped: 0,
      indexHits: 1442,
      indexMisses: 128,
      elapsedMs: 145,
    },
    history: [
      {
        snapshotId: "snap_demo_prev",
        rootPath: "<illustrative-demo>/projects",
        scope: "full-root",
        createdAt: "2026-01-01T12:00:00.000Z",
        mode: "standard",
        completeness: "complete",
        configFingerprint: "demo01",
        projectCount: 2,
        packageCount: 210,
        logicalDependencyBytes: "320000000",
        logicalCacheBytes: "42000000",
        logicalBuildBytes: "12000000",
        uniqueIdentityBytes: "290000000",
        allocatedBytes: null,
        duplicateLogicalBytes: "58000000",
      },
      {
        snapshotId: "snap_demo_curr",
        rootPath: "<illustrative-demo>/projects",
        scope: "full-root",
        createdAt: "2026-01-15T12:00:00.000Z",
        mode: "standard",
        completeness: "complete",
        configFingerprint: "demo01",
        projectCount: 2,
        packageCount: 215,
        logicalDependencyBytes: "356515840",
        logicalCacheBytes: "71303168",
        logicalBuildBytes: "14680064",
        uniqueIdentityBytes: "318000000",
        allocatedBytes: null,
        duplicateLogicalBytes: "62914560",
      },
    ],
    diagnostics: [],
  };
}

function MeasurementCard({
  label,
  measurement,
}: {
  label: string;
  measurement: PrecisionStorageMeasurement;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardDescription className="text-xs font-medium uppercase tracking-wider">
            {label}
          </CardDescription>
          <Badge variant={measurement.bytes === null ? "warning" : "accent"}>
            {measurement.quality}
          </Badge>
        </div>
        <CardTitle className="font-mono text-xl tabular-nums">
          {measurement.bytes === null ? "Unavailable" : formatUiBytes(measurement.bytes)}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-xs text-[var(--orbit-fg-muted)]">
        <p className="font-mono text-[11px]">{measurement.method}</p>
        {measurement.limitations[0] ? <p>{measurement.limitations[0]}</p> : null}
      </CardContent>
    </Card>
  );
}

function createIllustrativePhase3AuditSample(): OperationAuditReport {
  return {
    schemaVersion: ORBIT_PHASE3_SCHEMA_VERSION,
    generatedAt: "2026-02-01T10:30:00.000Z",
    redactedPaths: true,
    operations: [
      {
        operationId: "op-demo-01",
        planId: "plan-demo-01",
        authorizationId: "auth-demo-01",
        projectId: "demo-next-storefront",
        operationType: "hibernate",
        status: "COMMITTED",
        sourcePath: "<root>/demo-next-storefront/node_modules",
        sourceIdentity: "dev:100/ino:2048",
        relativePath: "node_modules",
        destinationPath: "<quarantine>/op-demo-01/node_modules",
        recoveryStrategy: "same-volume-quarantine",
        preconditionJson: "{}",
        verificationJson: null,
        recoveryAvailable: true,
        failureMessage: null,
        startedAt: "2026-02-01T10:29:50.000Z",
        completedAt: "2026-02-01T10:29:52.000Z",
      },
    ],
    quarantineEntries: [
      {
        quarantineId: "q-demo-01",
        operationId: "op-demo-01",
        planId: "plan-demo-01",
        projectId: "demo-next-storefront",
        projectName: "demo-next-storefront",
        originalRootPath: "<root>/demo-next-storefront",
        originalRelativePath: "node_modules",
        originalTargetPath: "<root>/demo-next-storefront/node_modules",
        originalIdentity: "dev:100/ino:2048",
        originalVolumeId: "dev:100",
        quarantinePath: "<quarantine>/op-demo-01/node_modules",
        quarantineIdentity: "dev:100/ino:2048",
        quarantineVolumeId: "dev:100",
        logicalBytes: "262144000",
        allocatedBytes: null,
        status: "QUARANTINED",
        createdAt: "2026-02-01T10:29:51.000Z",
        retentionDays: 14,
        expiresAt: "2026-02-15T10:29:51.000Z",
        verifiedOwnership: true,
        restoredAt: null,
        purgedAt: null,
      },
    ],
    recoveryMeasurements: [
      {
        measurementId: "m-demo-01",
        operationId: "op-demo-01",
        projectId: "demo-next-storefront",
        recordedAt: "2026-02-01T10:29:52.000Z",
        projectLogicalBytesRemoved: "262144000",
        quarantinedBytes: "262144000",
        permanentlyPurgedLogicalBytes: "0",
        estimatedReclaimableBytes: "262144000",
        observedVolumeFreeSpaceBeforeBytes: null,
        observedVolumeFreeSpaceAfterBytes: null,
        observedVolumeFreeSpaceDeltaBytes: null,
        confirmedAttributableRecoveryBytes: null,
        limitations: [
          "ILLUSTRATIVE DEMO: Same-volume quarantine preserves recoverability and reclaims 0 B of physical volume space until explicitly purged.",
        ],
      },
    ],
    protections: [
      {
        protectionId: "prot-demo-01",
        projectId: null,
        targetPath: "<root>/production-billing-api",
        canonicalPath: "<root>/production-billing-api",
        scope: "full-project",
        relativeTarget: null,
        reason: "Illustrative protected project example",
        createdAt: "2026-02-01T09:00:00.000Z",
        createdBy: "demo",
      },
    ],
  };
}

function createIllustrativePhase4Sample(): Phase4AuditBundle {
  return {
    schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
    generatedAt: "2026-03-01T10:00:00.000Z",
    redactedPaths: true,
    stores: [
      {
        identity: {
          storeId: "store_demo_01",
          backend: "pnpm",
          storePath: "<vol-d>/.pnpm-store",
          canonicalPath: "<vol-d>/.pnpm-store",
          volumeId: "dev:vol-d",
        },
        exists: true,
        packageManagerVersion: "12.31.0",
        volume: {
          volumeId: "dev:vol-d",
          mountRoot: "D:\\",
          filesystemType: null,
          freeBytes: null,
          supportsHardLinks: true,
          supportsSymlinks: false,
          supportsJunctions: true,
          supportsCopyOnWrite: "unknown",
          supportsAllocationMeasurement: false,
          supportsLongPaths: null,
          recommendedImportMethod: "auto",
          limitations: ["ILLUSTRATIVE DEMO — not measured from your local drive."],
        },
        health: {
          status: "healthy",
          readable: true,
          writable: true,
          storeStatusExitCode: 0,
          diagnostics: ["Illustrative sample store"],
        },
        usage: {
          logicalBytes: "419430400",
          uniqueIdentityBytes: "419430400",
          allocatedBytes: null,
          fileCount: 3120,
          uniqueIdentityCount: 3120,
          hardLinkedIdentityCount: 2800,
          limitations: ["Illustrative sample only."],
        },
        associatedProjectIds: ["demo-a", "demo-b"],
        crossVolumeProjectPaths: [],
        discoveredAt: "2026-03-01T10:00:00.000Z",
      },
    ],
    sharingReports: [
      {
        schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
        projectId: null,
        scopePath: "<vol-d>/Projects",
        backend: "pnpm",
        storePath: "<vol-d>/.pnpm-store",
        sameVolumeStore: true,
        totalLogicalBytes: "629145600",
        uniqueIdentityBytes: "367001600",
        allocatedBytes: null,
        sharedIdentityLogicalBytes: "262144000",
        distinctCopyLogicalBytes: "104857600",
        duplicateContentLogicalBytes: null,
        totalFileCount: 5200,
        sharedFileCount: 4100,
        distinctFileCount: 1100,
        externalLinkCount: 2800,
        sharingState: "SHARED_FILE_IDENTITY_CONFIRMED",
        observedMultiProjectSharing: true,
        limitations: ["ILLUSTRATIVE EXAMPLE DATA ONLY — not scanned from your local projects."],
        measuredAt: "2026-03-01T10:00:00.000Z",
      },
    ],
    migrations: [],
    rollbacks: [],
    offlineReadiness: [
      {
        projectId: "demo-a",
        projectPath: "<vol-d>/Projects/demo-a",
        backend: "pnpm",
        state: "CACHE_PRESENT",
        storePath: "<vol-d>/.pnpm-store",
        storeExists: true,
        hasLockfile: true,
        hasLifecycleScripts: false,
        lastVerifiedAt: null,
        missingEvidence: [],
        warnings: [
          "Illustrative sample: run `orbit offline verify` locally for real confirmation.",
        ],
      },
    ],
    recommendations: [],
  };
}

export function StorageIntelligenceViewer() {
  const [bundle, setBundle] = React.useState<OrbitAnalysisBundle | null>(null);
  const [auditReport, setAuditReport] = React.useState<OperationAuditReport | null>(null);
  const [planPreview, setPlanPreview] = React.useState<CleanupPlanV3 | null>(null);
  const [phase4Bundle, setPhase4Bundle] = React.useState<Phase4AuditBundle | null>(null);
  const [isSample, setIsSample] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [projectSearch, setProjectSearch] = React.useState("");

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);

    if (file.size > MAX_BROWSER_JSON_BYTES) {
      setError(
        `Report file exceeds 25 MiB browser viewer limit (${formatUiBytes(file.size)}). Use "orbit history" or "--redact-paths" to inspect smaller scopes.`,
      );
      return;
    }

    try {
      const text = await file.text();
      const rawJson: unknown = JSON.parse(text);
      const parsedBundle = OrbitAnalysisBundleSchema.safeParse(rawJson);
      if (parsedBundle.success) {
        setBundle(parsedBundle.data);
        setAuditReport(null);
        setPlanPreview(null);
        setPhase4Bundle(null);
        setIsSample(false);
        return;
      }
      const parsedPhase4 = Phase4AuditBundleSchema.safeParse(rawJson);
      if (parsedPhase4.success) {
        setPhase4Bundle(parsedPhase4.data);
        setBundle(null);
        setAuditReport(null);
        setPlanPreview(null);
        setIsSample(false);
        return;
      }
      const parsedAudit = OperationAuditReportSchema.safeParse(rawJson);
      if (parsedAudit.success) {
        setAuditReport(parsedAudit.data);
        setBundle(null);
        setPlanPreview(null);
        setPhase4Bundle(null);
        setIsSample(false);
        return;
      }
      const parsedPlan = CleanupPlanV3Schema.safeParse(rawJson);
      if (parsedPlan.success) {
        setPlanPreview(parsedPlan.data);
        setBundle(null);
        setAuditReport(null);
        setPhase4Bundle(null);
        setIsSample(false);
        return;
      }
      setError(
        `Invalid Orbit JSON file (${parsedBundle.error.issues[0]?.message ?? "unrecognized schema"}). Supports analysis (v2.0.0), operation audit/plan (v3.0.0), or shared dependency report (v4.0.0).`,
      );
    } catch (err) {
      setError(`Failed to parse JSON report: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const loadSample = () => {
    setError(null);
    setBundle(createIllustrativeSampleBundle());
    setAuditReport(null);
    setPlanPreview(null);
    setPhase4Bundle(null);
    setIsSample(true);
  };

  const loadAuditSample = () => {
    setError(null);
    setAuditReport(createIllustrativePhase3AuditSample());
    setBundle(null);
    setPlanPreview(null);
    setPhase4Bundle(null);
    setIsSample(true);
  };

  const loadPhase4Sample = () => {
    setError(null);
    setPhase4Bundle(createIllustrativePhase4Sample());
    setBundle(null);
    setAuditReport(null);
    setPlanPreview(null);
    setIsSample(true);
  };

  const clearReport = () => {
    setBundle(null);
    setAuditReport(null);
    setPlanPreview(null);
    setPhase4Bundle(null);
    setIsSample(false);
    setError(null);
    setProjectSearch("");
  };

  const filteredProjects = React.useMemo(() => {
    if (!bundle) return [];
    const q = projectSearch.trim().toLowerCase();
    if (!q) return bundle.projects;
    return bundle.projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.frameworks.some((f) => f.toLowerCase().includes(q)) ||
        p.packageManager.toLowerCase().includes(q),
    );
  }, [bundle, projectSearch]);

  const inactivityByProject = React.useMemo(() => {
    const map = new Map<string, OrbitAnalysisBundle["inactivity"][number]>();
    if (!bundle) return map;
    for (const item of bundle.inactivity) {
      map.set(item.projectId, item);
    }
    return map;
  }, [bundle]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-[var(--orbit-accent)]" />
                Local-Only Storage Report Viewer
              </CardTitle>
              <CardDescription>
                Load a JSON report exported by{" "}
                <code>orbit report . --format json --redact-paths</code>. Parsed locally inside your
                browser with zero server uploads.
              </CardDescription>
            </div>
            <Badge variant="success">Zero Server Upload</Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5 text-xs font-medium hover:border-[var(--orbit-accent)]">
            <FileUp className="h-3.5 w-3.5" />
            <span>Import JSON Report</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Import Orbit JSON analysis report"
            />
          </label>
          <Button type="button" variant="outline" size="sm" onClick={loadSample}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Load Illustrative Sample (Demo Only)</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={loadAuditSample}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Load Phase 03 Audit Demo</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={loadPhase4Sample}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Load Phase 04 Sharing Demo</span>
          </Button>
          {bundle || auditReport || planPreview || phase4Bundle ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearReport}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {error ? <ErrorState title="Report Import Failed" description={error} /> : null}

      {!bundle && !auditReport && !planPreview && !phase4Bundle ? (
        <EmptyState
          icon={<HardDrive className="h-5 w-5" />}
          title="No local storage or operation report loaded"
          description="Import an `orbit report`, `orbit clean --json`, `orbit operations export`, or `orbit migrate history --json` report above, or load a labeled illustrative demo."
        />
      ) : null}

      {phase4Bundle ? (
        <div className="space-y-4">
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-3 text-xs"
          >
            <span>
              <strong>Read-Only Phase 04 Shared Dependency Report:</strong> Browser mode cannot
              invoke package managers or mutate stores.{" "}
              {isSample ? "Showing illustrative example data only." : ""}
            </span>
            <Badge variant={phase4Bundle.redactedPaths ? "success" : "warning"}>
              {phase4Bundle.redactedPaths ? "Paths Redacted" : "Full Paths"}
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Package Stores</CardDescription>
                <CardTitle className="font-mono text-xl">{phase4Bundle.stores.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Sharing Reports</CardDescription>
                <CardTitle className="font-mono text-xl">
                  {phase4Bundle.sharingReports.length}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Migrations</CardDescription>
                <CardTitle className="font-mono text-xl">
                  {phase4Bundle.migrations.length}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Offline Checks</CardDescription>
                <CardTitle className="font-mono text-xl">
                  {phase4Bundle.offlineReadiness.length}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>
          {phase4Bundle.sharingReports.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Hard-Link Sharing Measurements</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Scope</TableHead>
                      <TableHead>State</TableHead>
                      <TableHead>Logical</TableHead>
                      <TableHead>Unique Identity</TableHead>
                      <TableHead>Shared / Total Files</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {phase4Bundle.sharingReports.map((rep, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="font-mono text-xs">{rep.scopePath}</TableCell>
                        <TableCell>
                          <Badge variant="accent">{rep.sharingState}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {formatUiBytes(rep.totalLogicalBytes)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {formatUiBytes(rep.uniqueIdentityBytes)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {rep.sharedFileCount} / {rep.totalFileCount}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {auditReport ? (
        <div className="space-y-4">
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-3 text-xs"
          >
            <span>
              <strong>Read-Only Phase 03 Audit Report:</strong> Browser mode cannot perform
              quarantine restores or filesystem purges.{" "}
              {isSample ? "Showing illustrative example data only." : ""}
            </span>
            <Badge variant={auditReport.redactedPaths ? "success" : "warning"}>
              {auditReport.redactedPaths ? "Paths Redacted" : "Full Paths"}
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Operations</CardDescription>
                <CardTitle className="font-mono text-xl">{auditReport.operations.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Quarantine Entries</CardDescription>
                <CardTitle className="font-mono text-xl">
                  {auditReport.quarantineEntries.length}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Recovery Measurements</CardDescription>
                <CardTitle className="font-mono text-xl">
                  {auditReport.recoveryMeasurements.length}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Protected Rules</CardDescription>
                <CardTitle className="font-mono text-xl">
                  {auditReport.protections.length}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Quarantine &amp; Journal Operations</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Operation ID</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Strategy</TableHead>
                    <TableHead>Source Path</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditReport.operations.map((op) => (
                    <TableRow key={op.operationId}>
                      <TableCell className="font-mono text-xs">{op.operationId}</TableCell>
                      <TableCell className="text-xs">{op.operationType}</TableCell>
                      <TableCell>
                        <Badge variant="accent">{op.status}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{op.recoveryStrategy}</TableCell>
                      <TableCell className="font-mono text-xs">{op.sourcePath}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {auditReport.recoveryMeasurements.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Storage Recovery Accounting</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
                {auditReport.recoveryMeasurements.map((m) => (
                  <div
                    key={m.measurementId}
                    className="rounded border border-[var(--orbit-border)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[var(--orbit-fg)]">
                      <span>removed={formatUiBytes(m.projectLogicalBytesRemoved)}</span>
                      <span>quarantined={formatUiBytes(m.quarantinedBytes)}</span>
                      <span>purged={formatUiBytes(m.permanentlyPurgedLogicalBytes)}</span>
                      <span>
                        confirmed={" "}
                        {m.confirmedAttributableRecoveryBytes === null
                          ? "unavailable/null"
                          : formatUiBytes(m.confirmedAttributableRecoveryBytes)}
                      </span>
                    </div>
                    {m.limitations[0] ? <p className="mt-1">{m.limitations[0]}</p> : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {planPreview ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm">
                Read-Only Cleanup Plan Preview · {planPreview.planId}
              </CardTitle>
              <Badge variant="warning">{planPreview.status}</Badge>
            </div>
            <CardDescription>
              Strategy: {planPreview.recoveryStrategy} · Eligible:{" "}
              {formatUiBytes(planPreview.totalEligibleLogicalBytes)} · Execute locally via CLI only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Relative Path</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Logical Size</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {planPreview.candidates.map((c) => (
                  <TableRow key={c.candidateId}>
                    <TableCell className="text-xs font-medium">{c.projectName}</TableCell>
                    <TableCell className="font-mono text-xs">{c.relativePath}</TableCell>
                    <TableCell className="text-xs">{c.category}</TableCell>
                    <TableCell className="text-xs">{c.risk}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {formatUiBytes(c.logicalBytes)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {bundle ? (
        <div className="space-y-6">
          {isSample ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-[var(--orbit-warning)]/40 bg-[var(--orbit-warning)]/10 p-3 text-xs text-[var(--orbit-fg)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--orbit-warning)]" />
              <div>
                <strong>Illustrative Example Data Only:</strong> Values below come from a synthetic
                demo bundle for previewing visualizations and are not measured from your machine.
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--orbit-fg-muted)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--orbit-success)]" />
              <span>
                Loaded report for <code className="text-[var(--orbit-fg)]">{bundle.rootPath}</code>
              </span>
              <Badge variant="neutral">mode: {bundle.mode}</Badge>
              <Badge variant={bundle.redactedPaths ? "success" : "warning"}>
                {bundle.redactedPaths ? "Paths Redacted" : "Full Paths"}
              </Badge>
              <Badge variant="neutral">schema v{bundle.schemaVersion}</Badge>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MeasurementCard
              label="1. Logical Storage"
              measurement={bundle.measurements.logicalStorage}
            />
            <MeasurementCard
              label="2. Unique Identity"
              measurement={bundle.measurements.uniqueIdentityStorage}
            />
            <MeasurementCard
              label="3. Allocated Blocks"
              measurement={bundle.measurements.allocatedStorage}
            />
            <MeasurementCard
              label="4. Shared Identities"
              measurement={bundle.measurements.sharedIdentityStorage}
            />
            <MeasurementCard
              label="5. Duplicate Content"
              measurement={bundle.measurements.duplicateContentStorage}
            />
            <MeasurementCard
              label="6. Est. Opportunity"
              measurement={bundle.measurements.estimatedOptimizationOpportunity}
            />
            <MeasurementCard
              label="7. Confirmed Recovered"
              measurement={bundle.measurements.confirmedRecoveredStorage}
            />
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs font-medium uppercase tracking-wider">
                  Identities &amp; Hard Links
                </CardDescription>
                <CardTitle className="font-mono text-xl tabular-nums">
                  {bundle.identitySummary.uniqueIdentityCount}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
                {bundle.identitySummary.hardLinkedIdentityCount} hard-linked ·{" "}
                {bundle.identitySummary.possibleExternalReferenceCount} external links possible
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="overview">
            <TabsList className="flex-wrap">
              <TabsTrigger value="overview">Visualizations &amp; Stores</TabsTrigger>
              <TabsTrigger value="projects">Projects ({bundle.projects.length})</TabsTrigger>
              <TabsTrigger value="duplicates">
                Duplicates ({bundle.duplicates.groups.length})
              </TabsTrigger>
              <TabsTrigger value="packages">
                Packages ({bundle.packages.duplicateVersionGroups.length})
              </TabsTrigger>
              <TabsTrigger value="insights">Insights ({bundle.recommendations.length})</TabsTrigger>
              <TabsTrigger value="history">History ({bundle.history.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <StorageTreemapChart
                  title="Project Storage Footprint (Logical Bytes)"
                  items={bundle.projects.map((p) => ({
                    id: p.id,
                    label: p.name,
                    bytes: String(
                      (p.logicalDependencyBytes ?? 0) +
                        (p.logicalCacheBytes ?? 0) +
                        (p.logicalBuildBytes ?? 0),
                    ),
                    subtitle: `${p.packageManager} · ${p.frameworks.join(", ")}`,
                  }))}
                />
                <StorageBarChart
                  title="Storage Category Comparison"
                  items={[
                    {
                      id: "deps",
                      label: "Dependencies (node_modules)",
                      bytes: String(bundle.storageReport.logicalDependencyBytes ?? 0),
                      tone: "accent",
                    },
                    {
                      id: "cache",
                      label: "Framework & Bundler Caches",
                      bytes: String(bundle.storageReport.logicalCacheBytes ?? 0),
                      tone: "warning",
                    },
                    {
                      id: "build",
                      label: "Compiled Build Outputs",
                      bytes: String(bundle.storageReport.logicalBuildBytes ?? 0),
                      tone: "neutral",
                    },
                    {
                      id: "dup",
                      label: "Identified Duplicate Content",
                      bytes: bundle.duplicates.totalDuplicateLogicalBytes,
                      tone: "success",
                    },
                  ]}
                />
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Methodology &amp; Measurement Caveats</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5 text-xs text-[var(--orbit-fg-muted)]">
                    {bundle.methodology.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--orbit-accent)]" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="projects" className="space-y-3">
              <SearchInput
                aria-label="Filter loaded projects"
                placeholder="Filter projects by name, framework, or package manager..."
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                onClear={() => setProjectSearch("")}
              />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Frameworks</TableHead>
                    <TableHead>PM</TableHead>
                    <TableHead>Deps</TableHead>
                    <TableHead>Cache</TableHead>
                    <TableHead>Physical</TableHead>
                    <TableHead>Activity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProjects.map((p) => {
                    const act = inactivityByProject.get(p.id);
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium text-xs">{p.name}</div>
                          <div className="font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                            {p.path}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{p.frameworks.join(", ")}</TableCell>
                        <TableCell className="font-mono text-xs">{p.packageManager}</TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatUiBytes(p.logicalDependencyBytes)}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatUiBytes(p.logicalCacheBytes)}
                        </TableCell>
                        <TableCell className="text-xs text-[var(--orbit-fg-muted)]">
                          {p.physicalSizeBytes !== null
                            ? formatUiBytes(p.physicalSizeBytes)
                            : p.physicalSizeStatus}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="neutral">
                            {act?.category ?? "unknown"}
                            {act?.daysSinceObservedSourceActivity !== null &&
                            act?.daysSinceObservedSourceActivity !== undefined
                              ? ` (${act.daysSinceObservedSourceActivity}d)`
                              : ""}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TabsContent>

            <TabsContent value="duplicates">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Verification</TableHead>
                    <TableHead>File Size</TableHead>
                    <TableHead>Identities</TableHead>
                    <TableHead>Paths</TableHead>
                    <TableHead>Est. Duplicate</TableHead>
                    <TableHead>Sample Member</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bundle.duplicates.groups.map((grp) => (
                    <TableRow key={grp.groupId}>
                      <TableCell>
                        <Badge variant="accent">{grp.verificationLevel}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {formatUiBytes(grp.logicalBytes)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {grp.distinctIdentityCount}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{grp.observedPathCount}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {formatUiBytes(grp.estimatedDuplicateLogicalBytes)}
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                        {grp.members[0]?.path ?? "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>

            <TabsContent value="packages" className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Package</TableHead>
                    <TableHead>Version</TableHead>
                    <TableHead>Copies</TableHead>
                    <TableHead>Content Match</TableHead>
                    <TableHead>Redundant Logical</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bundle.packages.duplicateVersionGroups.map((grp) => (
                    <TableRow key={`${grp.name}@${grp.version}`}>
                      <TableCell className="font-mono text-xs font-medium">{grp.name}</TableCell>
                      <TableCell className="font-mono text-xs">{grp.version}</TableCell>
                      <TableCell className="font-mono text-xs">{grp.instanceCount}</TableCell>
                      <TableCell>
                        <Badge variant={grp.hasContentMismatch ? "warning" : "success"}>
                          {grp.hasContentMismatch ? "Mismatch" : "Verified Same"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {formatUiBytes(grp.estimatedRedundantLogicalBytes)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {bundle.packages.multiVersionPackages.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">Multi-Version Package Spread</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {bundle.packages.multiVersionPackages.map((mv) => (
                      <div
                        key={mv.name}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--orbit-border)] pb-1.5 last:border-b-0"
                      >
                        <span className="font-mono font-medium">{mv.name}</span>
                        <span className="text-[var(--orbit-fg-muted)]">
                          Versions: {mv.distinctVersions.join(", ")} (
                          {formatUiBytes(mv.totalLogicalBytes)})
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </TabsContent>

            <TabsContent value="insights" className="space-y-3">
              {bundle.recommendations.map((rec) => (
                <Card key={rec.id}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-sm">{rec.title}</CardTitle>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="neutral">{rec.confidence} confidence</Badge>
                        <Badge variant="warning">{rec.risk}</Badge>
                        <Badge variant="accent">
                          Adj: {formatUiBytes(rec.overlapAdjustedLogicalOpportunityBytes)}
                        </Badge>
                      </div>
                    </div>
                    <CardDescription>{rec.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1 text-xs text-[var(--orbit-fg-muted)]">
                    <p>
                      <strong>Next action:</strong> {rec.suggestedFutureAction}
                    </p>
                    {rec.limitations[0] ? <p>Limitation: {rec.limitations[0]}</p> : null}
                  </CardContent>
                </Card>
              ))}
            </TabsContent>

            <TabsContent value="history">
              <StorageHistoryChart
                title="Snapshot Storage Trend (Logical Total)"
                points={bundle.history.map((snap) => ({
                  snapshotId: snap.snapshotId,
                  label: snap.createdAt.slice(0, 10),
                  bytes: (
                    parseDecimalBytes(snap.logicalDependencyBytes) +
                    parseDecimalBytes(snap.logicalCacheBytes) +
                    parseDecimalBytes(snap.logicalBuildBytes)
                  ).toString(10),
                  partial: snap.completeness === "partial",
                }))}
              />
            </TabsContent>
          </Tabs>
        </div>
      ) : null}
    </div>
  );
}
