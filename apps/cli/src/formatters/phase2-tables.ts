import Table from "cli-table3";
import pc from "picocolors";
import { formatBytes } from "@orbit/storage";
import {
  parseBigIntBytes,
  type DependencyMatrixResult,
  type DuplicateFilesReport,
  type DuplicatePackagesReport,
  type IndexHealthStatus,
  type IndexStats,
  type OrbitAnalysisBundle,
  type PrecisionStorageMeasurement,
  type SevenMeasurementsReport,
  type SnapshotComparison,
  type StorageSnapshot,
} from "@orbit/types";
import { sanitizeTerminalText } from "../presentation/terminal.js";

function fmtMetric(m: PrecisionStorageMeasurement): string {
  if (m.bytes === null) {
    return `unavailable (${m.quality})`;
  }
  return formatBytes(parseBigIntBytes(m.bytes));
}

export function renderSevenMeasurementsTable(
  measurements: SevenMeasurementsReport,
  useColor: boolean,
  verbose = false,
): string {
  const c = pc.createColors(useColor);
  const rows: Array<[string, PrecisionStorageMeasurement]> = [
    ["1. Logical Storage", measurements.logicalStorage],
    ["2. Unique Identity Storage", measurements.uniqueIdentityStorage],
    ["3. Allocated Storage", measurements.allocatedStorage],
    ["4. Shared Identity Storage", measurements.sharedIdentityStorage],
    ["5. Duplicate Content Storage", measurements.duplicateContentStorage],
    ["6. Est. Optimization Opportunity", measurements.estimatedOptimizationOpportunity],
    ["7. Confirmed Recovered Storage", measurements.confirmedRecoveredStorage],
  ];

  const table = new Table({
    head: [c.bold("Measurement"), c.bold("Value"), c.bold("Quality"), c.bold("Method")],
    style: { head: [], border: useColor ? ["gray"] : [], compact: true },
    wordWrap: true,
  });

  for (const [label, m] of rows) {
    table.push([
      label,
      c.bold(fmtMetric(m)),
      m.quality,
      verbose
        ? sanitizeTerminalText(`${m.method} | ${m.limitations.join("; ")}`)
        : sanitizeTerminalText(m.method),
    ]);
  }
  return table.toString();
}

export function renderAnalyzeSummary(
  bundle: OrbitAnalysisBundle,
  useColor: boolean,
  verbose = false,
): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];
  lines.push(
    `${c.bold("Orbit Storage Intelligence")} ${c.dim("·")} ${sanitizeTerminalText(bundle.rootPath)} ${c.dim(`(mode: ${bundle.mode}, ${bundle.incrementalStats.elapsedMs} ms)`)}`,
  );
  lines.push("");
  lines.push(renderSevenMeasurementsTable(bundle.measurements, useColor, verbose));
  lines.push("");
  lines.push(
    `${c.bold("Identity & Sharing:")} ${bundle.identitySummary.uniqueIdentityCount} unique identities · ${bundle.identitySummary.hardLinkedIdentityCount} hard-linked · ${bundle.identitySummary.sharedAcrossProjectsCount} shared across projects · ${bundle.identitySummary.possibleExternalReferenceCount} possible external links`,
  );
  lines.push(
    `${c.bold("Duplicates:")} ${bundle.duplicates.groups.length} duplicate file group(s) (${formatBytes(parseBigIntBytes(bundle.duplicates.totalDuplicateLogicalBytes))}) · ${bundle.packages.duplicateVersionGroups.length} duplicate package version group(s) (${bundle.packages.multiVersionPackages.length} multi-version spreads)`,
  );
  lines.push(
    `${c.bold("Index Stats:")} mode=${bundle.incrementalStats.mode} · observed=${bundle.incrementalStats.filesObserved} · index hits=${bundle.incrementalStats.indexHits} · hashed=${bundle.incrementalStats.filesRequiringHashing} · verified=${bundle.incrementalStats.filesVerified}`,
  );

  if (bundle.recommendations.length > 0) {
    lines.push("");
    lines.push(c.bold(`Recommendations (${bundle.recommendations.length}):`));
    const recTable = new Table({
      head: [
        c.bold("Category"),
        c.bold("Title"),
        c.bold("Confidence"),
        c.bold("Risk"),
        c.bold("Adj. Opportunity"),
      ],
      style: { head: [], border: useColor ? ["gray"] : [], compact: true },
      wordWrap: true,
    });
    for (const rec of bundle.recommendations.slice(0, verbose ? 20 : 8)) {
      recTable.push([
        rec.category,
        sanitizeTerminalText(rec.title),
        rec.confidence,
        rec.risk,
        formatBytes(parseBigIntBytes(rec.overlapAdjustedLogicalOpportunityBytes)),
      ]);
    }
    lines.push(recTable.toString());
  }

  return lines.join("\n");
}

export function renderDuplicatesReport(
  files: DuplicateFilesReport,
  packages: DuplicatePackagesReport,
  useColor: boolean,
  verbose = false,
): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];
  lines.push(
    `${c.bold("Duplicate Files")} ${c.dim(`(mode=${files.mode}, candidates=${files.candidatesEnumerated}, hashed=${files.filesHashed}, verified=${files.filesByteVerified})`)}`,
  );

  if (files.groups.length === 0) {
    lines.push(c.dim("No duplicate file groups matched criteria."));
  } else {
    const fTable = new Table({
      head: [
        c.bold("Size"),
        c.bold("Identities"),
        c.bold("Paths"),
        c.bold("Verification"),
        c.bold("Est. Duplicate"),
      ],
      style: { head: [], border: useColor ? ["gray"] : [], compact: true },
    });
    for (const grp of files.groups.slice(0, verbose ? 50 : 15)) {
      fTable.push([
        formatBytes(parseBigIntBytes(grp.logicalBytes)),
        String(grp.distinctIdentityCount),
        String(grp.observedPathCount),
        grp.verificationLevel,
        formatBytes(parseBigIntBytes(grp.estimatedDuplicateLogicalBytes)),
      ]);
    }
    lines.push(fTable.toString());
  }

  lines.push("");
  lines.push(
    `${c.bold("Duplicate Packages")} ${c.dim(`(${packages.totalPackageInstances} instances, ${packages.distinctPackageNames} names, ${packages.unsupportedLayouts.length} unsupported layouts)`)}`,
  );
  if (packages.duplicateVersionGroups.length === 0) {
    lines.push(c.dim("No repeated package name@version groups found."));
  } else {
    const pTable = new Table({
      head: [
        c.bold("Package"),
        c.bold("Version"),
        c.bold("Copies"),
        c.bold("Mismatch"),
        c.bold("Shared IDs"),
        c.bold("Redundant"),
      ],
      style: { head: [], border: useColor ? ["gray"] : [], compact: true },
    });
    for (const grp of packages.duplicateVersionGroups.slice(0, verbose ? 50 : 15)) {
      pTable.push([
        sanitizeTerminalText(grp.name),
        sanitizeTerminalText(grp.version),
        String(grp.instanceCount),
        grp.hasContentMismatch ? c.yellow("MISMATCH") : "match",
        String(grp.sharedIdentityCount),
        formatBytes(parseBigIntBytes(grp.estimatedRedundantLogicalBytes)),
      ]);
    }
    lines.push(pTable.toString());
  }

  return lines.join("\n");
}

export function renderDependencyMatrixTable(
  matrix: DependencyMatrixResult,
  useColor: boolean,
): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];
  lines.push(
    `${c.bold("Cross-Project Dependency Matrix")} ${c.dim(`(${matrix.totalMatchingPackages} matches · page ${matrix.page})`)}`,
  );
  if (matrix.rows.length === 0) {
    lines.push(c.dim("No matching packages found."));
    return lines.join("\n");
  }

  const table = new Table({
    head: [
      c.bold("Package"),
      c.bold("Version"),
      c.bold("Projects"),
      c.bold("Installed"),
      c.bold("Declared"),
      c.bold("Logical Bytes"),
      c.bold("Flags"),
    ],
    style: { head: [], border: useColor ? ["gray"] : [], compact: true },
  });
  for (const row of matrix.rows) {
    const flags: string[] = [];
    if (row.hasContentMismatch) flags.push("mismatch");
    if (row.sharedIdentityCount > 0) flags.push(`${row.sharedIdentityCount} shared`);
    table.push([
      sanitizeTerminalText(row.packageName),
      sanitizeTerminalText(row.version),
      String(row.projectCount),
      String(row.installedCount),
      String(row.declaredCount),
      formatBytes(parseBigIntBytes(row.totalLogicalBytes)),
      flags.join(", ") || "-",
    ]);
  }
  lines.push(table.toString());
  return lines.join("\n");
}

export function renderSnapshotsTable(
  snapshots: readonly StorageSnapshot[],
  useColor: boolean,
): string {
  const c = pc.createColors(useColor);
  if (snapshots.length === 0) {
    return c.dim("No snapshots stored in local index yet.");
  }
  const table = new Table({
    head: [
      c.bold("Snapshot"),
      c.bold("Created"),
      c.bold("Mode"),
      c.bold("Projects"),
      c.bold("Deps"),
      c.bold("Caches"),
      c.bold("Duplicates"),
    ],
    style: { head: [], border: useColor ? ["gray"] : [], compact: true },
  });
  for (const snap of snapshots) {
    table.push([
      snap.snapshotId,
      snap.createdAt,
      snap.mode,
      String(snap.projectCount),
      formatBytes(parseBigIntBytes(snap.logicalDependencyBytes)),
      formatBytes(parseBigIntBytes(snap.logicalCacheBytes)),
      formatBytes(parseBigIntBytes(snap.duplicateLogicalBytes)),
    ]);
  }
  return table.toString();
}

export function renderComparisonTable(cmp: SnapshotComparison, useColor: boolean): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];
  lines.push(
    `${c.bold("Snapshot Comparison")} ${cmp.baselineSnapshotId} -> ${cmp.targetSnapshotId} ${cmp.compatible ? c.green("(compatible)") : c.yellow("(compatibility warnings)")}`,
  );
  for (const item of cmp.incompatibilities) {
    lines.push(c.yellow(`! ${item}`));
  }
  lines.push(`Dependencies delta: ${cmp.dependencyDeltaBytes} bytes`);
  lines.push(`Caches delta: ${cmp.cacheDeltaBytes} bytes`);
  lines.push(`Build outputs delta: ${cmp.buildDeltaBytes} bytes`);
  lines.push(`Duplicates delta: ${cmp.duplicateDeltaBytes} bytes`);
  if (cmp.addedProjects.length > 0) {
    lines.push(`Added projects: ${cmp.addedProjects.map(sanitizeTerminalText).join(", ")}`);
  }
  if (cmp.removedProjects.length > 0) {
    lines.push(`Removed projects: ${cmp.removedProjects.map(sanitizeTerminalText).join(", ")}`);
  }
  return lines.join("\n");
}

export function renderIndexStatus(
  health: IndexHealthStatus,
  stats: IndexStats,
  useColor: boolean,
): string {
  const c = pc.createColors(useColor);
  return [
    `${c.bold("Orbit Local SQLite Index")}`,
    `Path: ${sanitizeTerminalText(health.databasePath)}`,
    `Driver: ${health.driver} (WAL: ${health.walModeEnabled ? "enabled" : "off"})`,
    `Health: ${health.healthy ? c.green("healthy") : c.red("unhealthy")} — ${sanitizeTerminalText(health.diagnosticMessage)}`,
    `Schema Version: v${stats.schemaVersion}`,
    `Database Size: ${formatBytes(stats.databaseBytes)}`,
    `Counts: ${stats.projectsCount} projects · ${stats.fileIdentitiesCount} file identities · ${stats.contentHashesCount} cached hashes · ${stats.storageSnapshotsCount} snapshots`,
    `Last Successful Scan: ${stats.lastSuccessfulScanAt ?? "never"}`,
  ].join("\n");
}
