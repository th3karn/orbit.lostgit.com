import type { OrbitAnalysisBundle } from "@orbit/types";
import { redactAnalysisBundle } from "../redact.js";

export type CsvReportSection = "projects" | "duplicates" | "packages" | "recommendations";

export interface CsvReportOptions {
  redactPaths?: boolean | undefined;
  section?: CsvReportSection | undefined;
}

/**
 * Escapes CSV cell values strictly per RFC 4180 while neutralizing spreadsheet formula
 * injection vectors (`=`, `+`, `-`, `@`, tab, CR) by prepending `'`.
 */
export function escapeCsvCell(rawValue: string | number | boolean | null | undefined): string {
  if (rawValue === null || rawValue === undefined) {
    return "";
  }
  const str = String(rawValue);
  // Neutralize formula execution in Excel / Google Sheets / Calc when triggered by leading tokens
  const formulaSafe = /^[ \t]*[=+\-@\t\r]/.test(str) ? `'${str}` : str;

  if (
    /[",\r\n']/.test(formulaSafe) &&
    (formulaSafe.startsWith("'") || /[",\r\n]/.test(formulaSafe))
  ) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

function encodeCsvRow(cells: ReadonlyArray<string | number | boolean | null | undefined>): string {
  return cells.map(escapeCsvCell).join(",");
}

export function formatAnalysisCsv(
  inputBundle: OrbitAnalysisBundle,
  options: CsvReportOptions = {},
): string {
  const bundle = options.redactPaths ? redactAnalysisBundle(inputBundle) : inputBundle;
  const section = options.section ?? "projects";
  const rows: string[] = [];

  if (section === "projects") {
    const inactivityMap = new Map(bundle.inactivity.map((item) => [item.projectId, item]));
    rows.push(
      encodeCsvRow([
        "projectId",
        "name",
        "path",
        "packageManager",
        "frameworks",
        "status",
        "logicalDependencyBytes",
        "logicalCacheBytes",
        "logicalBuildBytes",
        "physicalSizeBytes",
        "physicalSizeStatus",
        "inactivityCategory",
        "daysSinceSourceEdit",
        "warningsCount",
      ]),
    );
    for (const p of bundle.projects) {
      const assess = inactivityMap.get(p.id);
      rows.push(
        encodeCsvRow([
          p.id,
          p.name,
          p.path,
          p.packageManager,
          p.frameworks.join("; "),
          p.status,
          p.logicalDependencyBytes ?? "",
          p.logicalCacheBytes ?? "",
          p.logicalBuildBytes ?? "",
          p.physicalSizeBytes ?? "",
          p.physicalSizeStatus,
          assess?.category ?? "unknown",
          assess?.daysSinceObservedSourceActivity ?? "",
          p.warnings.length,
        ]),
      );
    }
  } else if (section === "duplicates") {
    rows.push(
      encodeCsvRow([
        "groupId",
        "verificationLevel",
        "fileSizeBytes",
        "distinctIdentityCount",
        "observedPathCount",
        "estimatedDuplicateLogicalBytes",
        "sha256",
        "samplePaths",
      ]),
    );
    for (const grp of bundle.duplicates.groups) {
      rows.push(
        encodeCsvRow([
          grp.groupId,
          grp.verificationLevel,
          grp.logicalBytes,
          grp.distinctIdentityCount,
          grp.observedPathCount,
          grp.estimatedDuplicateLogicalBytes,
          grp.sha256 ?? "",
          grp.members
            .slice(0, 5)
            .map((m) => m.path)
            .join(" | "),
        ]),
      );
    }
  } else if (section === "packages") {
    rows.push(
      encodeCsvRow([
        "name",
        "version",
        "instanceCount",
        "hasContentMismatch",
        "hasNativeBinaries",
        "sharedIdentityCount",
        "totalLogicalBytes",
        "estimatedRedundantLogicalBytes",
        "projectCount",
      ]),
    );
    for (const grp of bundle.packages.duplicateVersionGroups) {
      rows.push(
        encodeCsvRow([
          grp.name,
          grp.version,
          grp.instanceCount,
          grp.hasContentMismatch,
          grp.hasNativeBinaries,
          grp.sharedIdentityCount,
          grp.totalLogicalBytes,
          grp.estimatedRedundantLogicalBytes,
          grp.referencingProjectIds.length,
        ]),
      );
    }
  } else {
    rows.push(
      encodeCsvRow([
        "id",
        "category",
        "title",
        "confidence",
        "risk",
        "estimatedLogicalOpportunityBytes",
        "overlapAdjustedLogicalOpportunityBytes",
        "physicalMeasurementAvailable",
        "suggestedFutureAction",
      ]),
    );
    for (const rec of bundle.recommendations) {
      rows.push(
        encodeCsvRow([
          rec.id,
          rec.category,
          rec.title,
          rec.confidence,
          rec.risk,
          rec.estimatedLogicalOpportunityBytes,
          rec.overlapAdjustedLogicalOpportunityBytes,
          rec.physicalMeasurementAvailable,
          rec.suggestedFutureAction,
        ]),
      );
    }
  }

  return `${rows.join("\n")}\n`;
}
