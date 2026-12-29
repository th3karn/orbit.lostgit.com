import type {
  DuplicateFilesReport,
  FileIdentitySummary,
  PrecisionStorageMeasurement,
  SevenMeasurementsReport,
  StorageReport,
} from "@orbit/types";
import { parseBigIntBytes } from "@orbit/types";

export function buildSevenMeasurementsReport(params: {
  storageReport: StorageReport;
  identitySummary: FileIdentitySummary;
  duplicatesReport: DuplicateFilesReport | null;
  uniqueBytes: bigint;
  allocatedBytes: bigint | null;
  estimatedOptimizationBytes: bigint;
}): SevenMeasurementsReport {
  const { storageReport, identitySummary, duplicatesReport } = params;

  const logicalTotal =
    storageReport.logicalTotalBytes !== null
      ? BigInt(Math.round(storageReport.logicalTotalBytes))
      : null;

  const logicalStorage: PrecisionStorageMeasurement = {
    bytes: logicalTotal !== null ? logicalTotal.toString(10) : null,
    quality:
      storageReport.physicalMeasurementStatus === "skipped"
        ? "unavailable"
        : (storageReport.failedEntries ?? 0) > 0
          ? "partial"
          : "exact",
    method: "recursive-lstat-file-length-sum",
    limitations: ["Logical bytes double-count hard-linked files across directories."],
  };

  const uniqueIdentityStorage: PrecisionStorageMeasurement = {
    bytes:
      identitySummary.unsupportedIdentityCount > 0 && identitySummary.uniqueIdentityCount === 0
        ? null
        : params.uniqueBytes.toString(10),
    quality:
      identitySummary.unsupportedIdentityCount > 0
        ? "partial"
        : storageReport.physicalMeasurementStatus === "skipped"
          ? "unavailable"
          : "filesystem-reported",
    method: "volume-and-inode-deduplication",
    limitations:
      identitySummary.unsupportedIdentityCount > 0
        ? ["Some filesystems did not expose non-zero inode identifiers."]
        : ["Copy-on-write clones (e.g. APFS/Btrfs) may still share blocks across distinct inodes."],
  };

  const allocatedStorage: PrecisionStorageMeasurement = {
    bytes: params.allocatedBytes !== null ? params.allocatedBytes.toString(10) : null,
    quality:
      params.allocatedBytes !== null
        ? "filesystem-reported"
        : process.platform === "win32"
          ? "unavailable"
          : "partial",
    method:
      process.platform === "win32"
        ? "win32-native-allocation-unavailable-in-node-stat"
        : "posix-stat-blocks-512",
    limitations:
      params.allocatedBytes === null
        ? [
            "Node.js fs.lstat sets blocks=0 on Windows NTFS; native Win32 FileStandardInfo requires compiled Rust bridge.",
          ]
        : [],
  };

  const sharedIdentityStorage: PrecisionStorageMeasurement = {
    bytes: identitySummary.sharedLogicalBytes,
    quality: identitySummary.hardLinkedIdentityCount > 0 ? "filesystem-reported" : "exact",
    method: "nlink-and-multi-path-identity-tracking",
    limitations:
      identitySummary.possibleExternalReferenceCount > 0
        ? [
            `${identitySummary.possibleExternalReferenceCount} file identity(ies) have fewer observed paths than filesystem nlink, indicating external hard links (e.g. global pnpm store).`,
          ]
        : [],
  };

  const duplicateBytes = duplicatesReport
    ? parseBigIntBytes(duplicatesReport.totalDuplicateLogicalBytes)
    : 0n;

  const duplicateContentStorage: PrecisionStorageMeasurement = {
    bytes: duplicatesReport ? duplicateBytes.toString(10) : null,
    quality: duplicatesReport
      ? duplicatesReport.mode === "deep"
        ? "exact"
        : duplicatesReport.mode === "standard"
          ? "filesystem-reported"
          : "estimated"
      : "unavailable",
    method: duplicatesReport
      ? `staged-duplicate-pipeline-${duplicatesReport.mode}`
      : "duplicate-analysis-not-run",
    limitations: duplicatesReport
      ? [
          duplicatesReport.mode === "quick"
            ? "Quick mode groups by size only without full SHA-256 hashing."
            : duplicatesReport.mode === "standard"
              ? "Standard mode verifies SHA-256 content hashes without full byte-by-byte re-comparison."
              : "Deep mode performs streaming SHA-256 and byte-by-byte verification.",
        ]
      : [],
  };

  const estimatedOptimizationOpportunity: PrecisionStorageMeasurement = {
    bytes: params.estimatedOptimizationBytes.toString(10),
    quality: "estimated",
    method: "overlap-aware-deduplication-and-cache-estimate",
    limitations: [
      "Assumes duplicate files, regenerable caches, and unshared artifacts; actual physical disk reclamation depends on filesystem allocation and external hard links.",
    ],
  };

  const confirmedRecoveredStorage: PrecisionStorageMeasurement = {
    bytes: null,
    quality: "unavailable",
    method: "read-only-phase-02",
    limitations: [
      "No file deletion or dependency mutation is executed in Phase 02; confirmed recovery is unavailable.",
    ],
  };

  return {
    logicalStorage,
    uniqueIdentityStorage,
    allocatedStorage,
    sharedIdentityStorage,
    duplicateContentStorage,
    estimatedOptimizationOpportunity,
    confirmedRecoveredStorage,
  };
}
