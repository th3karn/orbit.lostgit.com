import type { FileIdentitySummary, TrackedFileIdentity } from "@orbit/types";

interface MutableTrackedIdentity {
  volumeId: string;
  fileId: string;
  identityKey: string;
  firstObservedPath: string;
  sampleObservedPaths: string[];
  logicalBytes: bigint;
  allocatedBytes: bigint | null;
  reportedNlink: number;
  observedLinkCount: number;
  referencingProjectIds: Set<string>;
  referencingCategories: Set<string>;
}

const MAX_SAMPLE_PATHS = 5;

/**
 * Scope-aware filesystem identity tracker combining volume/device and file identifiers.
 * Distinguishes inclusive project usage from exclusive aggregate usage and flags potential
 * external hard-link references when observed links < reported filesystem nlink.
 */
export class FileIdentityTracker {
  private readonly identities = new Map<string, MutableTrackedIdentity>();
  private unsupportedIdentityCount = 0;

  recordObservation(params: {
    volumeId: string;
    fileId: string | null;
    filePath: string;
    logicalBytes: bigint;
    allocatedBytes: bigint | null;
    reportedNlink: bigint;
    projectId: string | null;
    category: string;
  }): { isFirstObservation: boolean; identityKey: string | null } {
    if (!params.fileId) {
      this.unsupportedIdentityCount += 1;
      return { isFirstObservation: true, identityKey: null };
    }

    const identityKey = `${params.volumeId}:${params.fileId}`;
    const existing = this.identities.get(identityKey);
    const nlinkNumber = Number(
      params.reportedNlink > BigInt(Number.MAX_SAFE_INTEGER)
        ? BigInt(Number.MAX_SAFE_INTEGER)
        : params.reportedNlink,
    );

    if (existing) {
      existing.observedLinkCount += 1;
      if (nlinkNumber > existing.reportedNlink) {
        existing.reportedNlink = nlinkNumber;
      }
      if (
        existing.sampleObservedPaths.length < MAX_SAMPLE_PATHS &&
        !existing.sampleObservedPaths.includes(params.filePath)
      ) {
        existing.sampleObservedPaths.push(params.filePath);
      }
      if (params.projectId) {
        existing.referencingProjectIds.add(params.projectId);
      }
      existing.referencingCategories.add(params.category);
      return { isFirstObservation: false, identityKey };
    }

    const projects = new Set<string>();
    if (params.projectId) {
      projects.add(params.projectId);
    }

    this.identities.set(identityKey, {
      volumeId: params.volumeId,
      fileId: params.fileId,
      identityKey,
      firstObservedPath: params.filePath,
      sampleObservedPaths: [params.filePath],
      logicalBytes: params.logicalBytes,
      allocatedBytes: params.allocatedBytes,
      reportedNlink: Math.max(1, nlinkNumber),
      observedLinkCount: 1,
      referencingProjectIds: projects,
      referencingCategories: new Set([params.category]),
    });

    return { isFirstObservation: true, identityKey };
  }

  getTrackedIdentities(): TrackedFileIdentity[] {
    const out: TrackedFileIdentity[] = [];
    for (const item of this.identities.values()) {
      out.push({
        volumeId: item.volumeId,
        fileId: item.fileId,
        identityKey: item.identityKey,
        firstObservedPath: item.firstObservedPath,
        sampleObservedPaths: [...item.sampleObservedPaths],
        logicalBytes: item.logicalBytes.toString(10),
        allocatedBytes: item.allocatedBytes !== null ? item.allocatedBytes.toString(10) : null,
        reportedNlink: item.reportedNlink,
        observedLinkCount: item.observedLinkCount,
        externalReferencesPossible: item.observedLinkCount < item.reportedNlink,
        referencingProjectIds: Array.from(item.referencingProjectIds).sort(),
        referencingCategories: Array.from(item.referencingCategories).sort(),
      });
    }
    return out;
  }

  getSummary(): FileIdentitySummary {
    let hardLinkedIdentityCount = 0;
    let observedHardLinkEntries = 0;
    let sharedAcrossProjectsCount = 0;
    let sharedLogicalBytes = 0n;
    let possibleExternalReferenceCount = 0;

    for (const item of this.identities.values()) {
      const isHardLinked = item.reportedNlink > 1 || item.observedLinkCount > 1;
      if (isHardLinked) {
        hardLinkedIdentityCount += 1;
        observedHardLinkEntries += item.observedLinkCount;
        sharedLogicalBytes += item.logicalBytes;
      }
      if (item.referencingProjectIds.size > 1) {
        sharedAcrossProjectsCount += 1;
      }
      if (item.observedLinkCount < item.reportedNlink) {
        possibleExternalReferenceCount += 1;
      }
    }

    return {
      uniqueIdentityCount: this.identities.size,
      hardLinkedIdentityCount,
      observedHardLinkEntries,
      sharedAcrossProjectsCount,
      sharedLogicalBytes: sharedLogicalBytes.toString(10),
      possibleExternalReferenceCount,
      unsupportedIdentityCount: this.unsupportedIdentityCount,
    };
  }

  computeUniqueLogicalBytes(): bigint {
    let total = 0n;
    for (const item of this.identities.values()) {
      total += item.logicalBytes;
    }
    return total;
  }

  computeAllocatedBytes(): { total: bigint | null; allMeasured: boolean } {
    if (this.identities.size === 0) {
      return { total: 0n, allMeasured: true };
    }
    let total = 0n;
    for (const item of this.identities.values()) {
      if (item.allocatedBytes === null) {
        return { total: null, allMeasured: false };
      }
      total += item.allocatedBytes;
    }
    return { total, allMeasured: true };
  }
}
