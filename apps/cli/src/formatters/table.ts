import Table from "cli-table3";
import pc from "picocolors";
import type { OrbitAggregateStats } from "@orbit/core";
import { formatNullableBytes } from "@orbit/storage";
import type { PlatformInfo, Project, ScanResult } from "@orbit/types";
import { getTerminalWidth, sanitizeTerminalText } from "../presentation/terminal.js";

function formatStatus(status: Project["status"], color: boolean): string {
  const c = pc.createColors(color);
  switch (status) {
    case "active":
      return c.green("active");
    case "missing-dependencies":
      return c.yellow("missing deps");
    case "conflicting-lockfiles":
      return c.yellow("lockfile conflict");
    case "malformed-manifest":
      return c.red("malformed");
    case "hibernated":
      return c.cyan("hibernated");
  }
}

export function renderScanTable(result: ScanResult, useColor: boolean): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];
  const maxWidth = getTerminalWidth();

  lines.push(
    `${c.bold("Orbit Scan")} ${c.dim("·")} ${sanitizeTerminalText(result.rootPath)} ${c.dim(`(${result.durationMs} ms)`)}`,
  );

  if (result.projects.length === 0) {
    lines.push(c.yellow("No JavaScript or TypeScript projects discovered."));
    if (result.errors.length > 0) {
      lines.push(c.dim(`Encountered ${result.errors.length} directory access notice(s).`));
    }
    return lines.join("\n");
  }

  const narrow = maxWidth < 92;
  const table = new Table({
    head: narrow
      ? [c.bold("Project"), c.bold("Manager"), c.bold("Deps"), c.bold("Status")]
      : [
          c.bold("Project"),
          c.bold("Framework"),
          c.bold("Package Manager"),
          c.bold("Dependencies"),
          c.bold("Caches"),
          c.bold("Status"),
        ],
    style: {
      head: [],
      border: useColor ? ["gray"] : [],
      compact: true,
    },
    wordWrap: true,
  });

  for (const project of result.projects) {
    const depDisplay = result.options.measureStorage
      ? formatNullableBytes(project.logicalDependencyBytes, {}, "0 B")
      : c.dim("skipped");
    const cacheTotal =
      project.logicalCacheBytes === null && project.logicalBuildBytes === null
        ? null
        : (project.logicalCacheBytes ?? 0) + (project.logicalBuildBytes ?? 0);
    const cacheDisplay = result.options.measureStorage
      ? formatNullableBytes(cacheTotal, {}, "0 B")
      : c.dim("skipped");

    const safeName = sanitizeTerminalText(project.name);
    const safeFrameworks = sanitizeTerminalText(project.frameworks.join(", "));

    if (narrow) {
      table.push([
        safeName,
        project.packageManager,
        depDisplay,
        formatStatus(project.status, useColor),
      ]);
    } else {
      table.push([
        safeName,
        safeFrameworks,
        project.packageManager,
        depDisplay,
        cacheDisplay,
        formatStatus(project.status, useColor),
      ]);
    }
  }

  lines.push(table.toString());

  const { storageReport } = result;
  lines.push(
    `${c.bold("Summary:")} ${storageReport.totalProjects} project(s) · ${storageReport.activeProjects} active · ${storageReport.missingDependencyProjects} missing dependencies`,
  );

  if (result.options.measureStorage) {
    lines.push(
      `${c.bold("Logical Totals:")} deps ${formatNullableBytes(storageReport.logicalDependencyBytes)} · caches ${formatNullableBytes(storageReport.logicalCacheBytes)} · builds ${formatNullableBytes(storageReport.logicalBuildBytes)}`,
    );
    if (storageReport.sharedFileCount > 0) {
      lines.push(
        `${c.bold("Hard-Link Deduplication:")} ${storageReport.sharedFileCount} shared file(s) detected · unique content estimate ${formatNullableBytes(storageReport.uniqueContentEstimateBytes)}`,
      );
    }
  }

  if (result.errors.length > 0 || result.summary?.hasRecoverableFailures) {
    lines.push(
      c.yellow(
        `Diagnostics: ${result.errors.length} path error(s), ${result.summary?.malformedProjects ?? 0} malformed manifest(s).`,
      ),
    );
  }

  return lines.join("\n");
}

export function renderStatsReport(stats: OrbitAggregateStats, useColor: boolean): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];

  lines.push(
    `${c.bold("Orbit Storage Statistics")} ${c.dim("·")} ${sanitizeTerminalText(stats.rootPath)}`,
  );

  const summaryTable = new Table({
    style: { head: [], border: useColor ? ["gray"] : [], compact: true },
  });

  summaryTable.push(
    [c.bold("Total discovered projects"), String(stats.totalProjects)],
    [c.bold("Active projects (node_modules present)"), String(stats.activeProjects)],
    [c.bold("Missing dependency installations"), String(stats.missingDependencyProjects)],
    [c.bold("Malformed manifests"), String(stats.malformedProjects)],
    [
      c.bold("Total dependency logical size"),
      formatNullableBytes(stats.totalDependencyLogicalBytes),
    ],
    [c.bold("Total cache logical size"), formatNullableBytes(stats.totalCacheLogicalBytes)],
    [c.bold("Total build output logical size"), formatNullableBytes(stats.totalBuildLogicalBytes)],
    [
      c.bold("Unique content estimate (inode-deduplicated)"),
      formatNullableBytes(stats.uniqueContentEstimateBytes),
    ],
    [c.bold("Allocated physical storage"), formatNullableBytes(stats.allocatedPhysicalBytes)],
    [
      c.bold("Potentially reclaimable (within root)"),
      formatNullableBytes(stats.potentiallyReclaimableBytes),
    ],
    [c.bold("Shared hard-linked files detected"), String(stats.sharedFileCount)],
  );

  lines.push(summaryTable.toString());

  if (stats.largestProjects.length > 0) {
    lines.push("");
    lines.push(c.bold("Largest Projects (Logical Size)"));
    const topTable = new Table({
      head: [
        c.bold("Project"),
        c.bold("Dependencies"),
        c.bold("Caches"),
        c.bold("Build"),
        c.bold("Total"),
        c.bold("Path"),
      ],
      style: { head: [], border: useColor ? ["gray"] : [], compact: true },
    });

    for (const item of stats.largestProjects) {
      topTable.push([
        sanitizeTerminalText(item.name),
        formatNullableBytes(item.dependencyBytes),
        formatNullableBytes(item.cacheBytes),
        formatNullableBytes(item.buildBytes),
        formatNullableBytes(item.totalLogicalBytes),
        sanitizeTerminalText(item.path),
      ]);
    }
    lines.push(topTable.toString());
  }

  if (stats.missingDependenciesList.length > 0) {
    lines.push("");
    lines.push(c.bold("Projects Missing Dependencies"));
    for (const missing of stats.missingDependenciesList) {
      lines.push(
        `  - ${sanitizeTerminalText(missing.name)} (${missing.packageManager}) -> ${sanitizeTerminalText(missing.path)}`,
      );
    }
  }

  lines.push("");
  lines.push(c.bold("Read-Only Recommendations"));
  if ((stats.totalCacheLogicalBytes ?? 0) > 0) {
    lines.push("  * Inspect framework caches (.next, .turbo, .cache) before any manual cleanup.");
  }
  if (stats.missingDependencyProjects > 0) {
    lines.push(
      `  * ${stats.missingDependencyProjects} project(s) have manifests without node_modules; use their lockfile install commands when resuming work.`,
    );
  }
  if (stats.sharedFileCount === 0 && stats.activeProjects > 1) {
    lines.push(
      "  * No shared hard-linked files were detected across active projects; consider evaluating pnpm for shared package storage.",
    );
  } else {
    lines.push("  * Re-run with `--json` to archive a baseline report for Phase 02 comparison.");
  }

  if (stats.limitations.length > 0) {
    lines.push("");
    lines.push(c.bold("Measurement Limitations"));
    for (const note of stats.limitations) {
      lines.push(`  ${c.dim("*")} ${note}`);
    }
  }

  return lines.join("\n");
}

export function renderDoctorReport(info: PlatformInfo, useColor: boolean): string {
  const c = pc.createColors(useColor);
  const lines: string[] = [];

  lines.push(c.bold("Orbit Environment Diagnostics"));

  const sysTable = new Table({
    style: { head: [], border: useColor ? ["gray"] : [], compact: true },
  });

  const formatCap = (val: boolean | null): string =>
    val === true
      ? c.green("supported")
      : val === false
        ? c.yellow("unsupported")
        : c.dim("unknown");

  sysTable.push(
    [c.bold("Operating System"), `${info.os} (${info.platform} ${info.release})`],
    [c.bold("Architecture"), info.arch],
    [c.bold("Node.js"), info.nodeVersion],
    [c.bold("Hard Links"), formatCap(info.hardLinksSupported)],
    [c.bold("Symbolic Links"), formatCap(info.symlinksSupported)],
    [c.bold("Inode Identity Tracking"), formatCap(info.inodeIdentityReliable)],
    [
      c.bold("Physical Block Allocation"),
      info.physicalBlockAllocationAvailable
        ? c.green("available")
        : c.yellow("unavailable via Node stat"),
    ],
  );
  lines.push(sysTable.toString());

  lines.push("");
  lines.push(c.bold("Detected Toolchains"));
  const toolTable = new Table({
    head: [c.bold("Tool"), c.bold("Status"), c.bold("Version")],
    style: { head: [], border: useColor ? ["gray"] : [], compact: true },
  });

  for (const rt of info.runtimes) {
    toolTable.push([
      rt.name,
      rt.available ? c.green("available") : c.dim("missing"),
      rt.version ? sanitizeTerminalText(rt.version) : c.dim("—"),
    ]);
  }
  lines.push(toolTable.toString());
  lines.push(c.dim(info.capabilitiesNote));

  return lines.join("\n");
}
