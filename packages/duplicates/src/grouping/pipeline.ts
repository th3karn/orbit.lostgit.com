import crypto from "node:crypto";
import type {
  DuplicateAnalysisMode,
  DuplicateFileGroup,
  DuplicateFilesReport,
  DuplicateVerificationLevel,
  Project,
} from "@orbit/types";
import {
  discoverDuplicateCandidates,
  type CandidateDiscoveryOptions,
  type DuplicateCandidateFile,
} from "../candidates/discover.js";
import {
  computeSampleFingerprint,
  computeStreamingSha256,
  type CachedHashLookup,
  type CachedHashObserver,
} from "../hashing/stream-hash.js";
import { verifyFilesByteEqual } from "../verification/verify.js";

export interface DuplicatePipelineOptions extends CandidateDiscoveryOptions {
  mode?: DuplicateAnalysisMode;
  hashingConcurrency?: number;
  verificationConcurrency?: number;
  lookupCachedHash?: CachedHashLookup;
  onHashed?: CachedHashObserver;
  onStageProgress?: (stage: string, detail: string) => void;
}

async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let idx = 0;
  const runners = Array.from({ length: limit }, async () => {
    while (idx < items.length) {
      if (signal?.aborted) return;
      const cur = items[idx];
      idx += 1;
      if (cur !== undefined) await worker(cur);
    }
  });
  await Promise.all(runners);
}

function makeGroupRecord(params: {
  size: bigint;
  members: DuplicateCandidateFile[];
  verificationLevel: DuplicateVerificationLevel;
  sha256: string | null;
}): DuplicateFileGroup {
  const { size, members, verificationLevel, sha256 } = params;
  const seed =
    sha256 ??
    `${size.toString(10)}:${members
      .map((m) => m.path)
      .sort()
      .join("|")}`;
  const groupId = `dup_${crypto.createHash("sha256").update(seed).digest("hex").slice(0, 14)}`;
  const duplicateCount = BigInt(Math.max(0, members.length - 1));
  const duplicateBytes = size * duplicateCount;

  return {
    groupId,
    logicalBytes: size.toString(10),
    distinctIdentityCount: members.length,
    observedPathCount: members.length,
    verificationLevel,
    sha256,
    referencingProjectIds: Array.from(new Set(members.map((m) => m.projectId))).sort(),
    referencingPackages: Array.from(
      new Set(members.map((m) => m.packageName).filter((p): p is string => p !== null)),
    ).sort(),
    hasExistingHardLinkSharing: members.some((m) => m.reportedNlink > 1),
    estimatedDuplicateLogicalBytes: duplicateBytes.toString(10),
    allocationMeasurementAvailable: process.platform !== "win32",
    limitations:
      verificationLevel === "size-candidate"
        ? ["Grouped by exact file size only; content bytes were not hashed in quick mode."]
        : verificationLevel === "hash-matched"
          ? ["Matched by streaming SHA-256 hash without full byte-by-byte re-comparison."]
          : [],
    members: members.map((m) => ({
      path: m.path,
      identityKey: m.identityKey,
      volumeId: m.volumeId,
      projectId: m.projectId,
      projectName: m.projectName,
      category: m.category,
      packageName: m.packageName,
      reportedNlink: m.reportedNlink,
    })),
  };
}

export async function analyzeDuplicateFiles(
  projects: readonly Project[],
  options: DuplicatePipelineOptions = {},
): Promise<DuplicateFilesReport> {
  const mode: DuplicateAnalysisMode = options.mode ?? "standard";
  const hashingConcurrency = Math.max(1, Math.min(16, options.hashingConcurrency ?? 4));
  const verificationConcurrency = Math.max(1, Math.min(8, options.verificationConcurrency ?? 2));
  const minBytes = options.minFileBytes ?? 1n;

  options.onStageProgress?.("discovering-candidates", "Enumerating eligible files");
  const discovery = await discoverDuplicateCandidates(projects, {
    ...options,
    minFileBytes: minBytes,
  });

  const warnings = [...discovery.warnings];
  const groups: DuplicateFileGroup[] = [];
  let filesHashed = 0;
  const verifiedFilePaths = new Set<string>();
  let unstableFilesSkipped = 0;

  if (mode === "quick") {
    for (const [sizeKey, items] of discovery.sizeGroups.entries()) {
      groups.push(
        makeGroupRecord({
          size: BigInt(sizeKey),
          members: items,
          verificationLevel: "size-candidate",
          sha256: null,
        }),
      );
    }
  } else {
    // Stage 4: Optional bounded sample fingerprint pre-filter for large size groups
    const candidatesToHash: DuplicateCandidateFile[] = [];
    for (const items of discovery.sizeGroups.values()) {
      if (options.signal?.aborted) break;
      const sampleSize = items[0]?.size ?? 0n;
      if (items.length > 2 && sampleSize >= 32n * 1024n) {
        const bySample = new Map<string, DuplicateCandidateFile[]>();
        await runPool(
          items,
          hashingConcurrency,
          async (candidate) => {
            const sample = await computeSampleFingerprint(candidate);
            if (!sample.stable) {
              unstableFilesSkipped += 1;
              return;
            }
            const list = bySample.get(sample.fingerprint);
            if (list) list.push(candidate);
            else bySample.set(sample.fingerprint, [candidate]);
          },
          options.signal,
        );
        for (const bucket of bySample.values()) {
          if (bucket.length >= 2) {
            candidatesToHash.push(...bucket);
          }
        }
      } else {
        candidatesToHash.push(...items);
      }
    }

    // Stage 5: Streaming SHA-256 hashing with bounded concurrency
    options.onStageProgress?.(
      "hashing",
      `Streaming SHA-256 across ${candidatesToHash.length} candidate(s)`,
    );
    const byHashAndSize = new Map<string, DuplicateCandidateFile[]>();

    await runPool(
      candidatesToHash,
      hashingConcurrency,
      async (candidate) => {
        const res = await computeStreamingSha256(candidate, {
          ...(options.signal ? { signal: options.signal } : {}),
          ...(options.lookupCachedHash ? { lookupCachedHash: options.lookupCachedHash } : {}),
          ...(options.onHashed ? { onHashed: options.onHashed } : {}),
        });
        if (!res.stable || !res.sha256) {
          unstableFilesSkipped += 1;
          return;
        }
        if (!res.reusedFromIndex) {
          filesHashed += 1;
        }
        const key = `${candidate.size.toString(10)}:${res.sha256}`;
        const list = byHashAndSize.get(key);
        if (list) list.push(candidate);
        else byHashAndSize.set(key, [candidate]);
      },
      options.signal,
    );

    const hashGroups = Array.from(byHashAndSize.entries()).filter(([, list]) => list.length >= 2);

    if (mode === "standard") {
      for (const [key, members] of hashGroups) {
        const [sizeStr, sha256] = key.split(":");
        groups.push(
          makeGroupRecord({
            size: BigInt(sizeStr ?? "0"),
            members,
            verificationLevel: "hash-matched",
            sha256: sha256 ?? null,
          }),
        );
      }
    } else {
      // Stage 6: Deep mode streaming byte-by-byte verification
      options.onStageProgress?.(
        "verifying",
        `Byte-verifying ${hashGroups.length} hash-matched group(s)`,
      );
      await runPool(
        hashGroups,
        verificationConcurrency,
        async ([key, members]) => {
          const [sizeStr, sha256] = key.split(":");
          const rep = members[0];
          if (!rep) return;

          const verifiedMembers: DuplicateCandidateFile[] = [rep];
          for (let i = 1; i < members.length; i += 1) {
            const candidate = members[i];
            if (!candidate || options.signal?.aborted) break;
            const check = await verifyFilesByteEqual(rep, candidate, options.signal);
            if (!check.stable) {
              unstableFilesSkipped += 1;
              continue;
            }
            if (check.equal) {
              verifiedFilePaths.add(rep.path);
              verifiedFilePaths.add(candidate.path);
              verifiedMembers.push(candidate);
            }
          }

          if (verifiedMembers.length >= 2) {
            groups.push(
              makeGroupRecord({
                size: BigInt(sizeStr ?? "0"),
                members: verifiedMembers,
                verificationLevel: "byte-verified",
                sha256: sha256 ?? null,
              }),
            );
          }
        },
        options.signal,
      );
    }
  }

  groups.sort((a, b) =>
    BigInt(b.estimatedDuplicateLogicalBytes) > BigInt(a.estimatedDuplicateLogicalBytes) ? 1 : -1,
  );

  let totalDuplicateLogicalBytes = 0n;
  for (const g of groups) {
    totalDuplicateLogicalBytes += BigInt(g.estimatedDuplicateLogicalBytes);
  }

  if (unstableFilesSkipped > 0) {
    warnings.push(
      `Skipped ${unstableFilesSkipped} file(s) that changed or disappeared during analysis.`,
    );
  }

  return {
    mode,
    minFileBytes: minBytes.toString(10),
    candidatesEnumerated: discovery.candidatesEnumerated,
    zeroLengthSkipped: discovery.zeroLengthSkipped,
    hardLinkedIdentitiesDeduplicated: discovery.hardLinkedIdentitiesDeduplicated,
    sizeCandidateGroups: discovery.sizeGroups.size,
    filesHashed,
    filesByteVerified: verifiedFilePaths.size,
    unstableFilesSkipped,
    groups,
    totalDuplicateLogicalBytes: totalDuplicateLogicalBytes.toString(10),
    warnings,
  };
}
