import type { CacheCategory } from "@orbit/types";

export interface DuplicateCandidateGroup {
  readonly byteSize: number;
  readonly candidatePaths: readonly string[];
  readonly contentHashSha256: string | null;
  readonly verificationState: "size-grouped" | "hashed" | "verified" | "deferred-phase-02";
}

export interface DuplicateAnalysisPlan {
  readonly stagedStrategy: readonly [
    "1. Group files by exact byte size",
    "2. Exclude unique-size files",
    "3. Compare candidate groups across same filesystem boundary",
    "4. Compute streaming SHA-256 hashes",
    "5. Verify matching content before replacement",
    "6. Account for existing hard links (nlink)",
    "7. Preserve writable project files",
    "8. Preserve file permissions and ownership",
  ];
  readonly executionEnabledInPhaseOne: false;
  readonly groups: readonly DuplicateCandidateGroup[];
}

export function describeFutureDuplicateStrategy(): DuplicateAnalysisPlan {
  return {
    stagedStrategy: [
      "1. Group files by exact byte size",
      "2. Exclude unique-size files",
      "3. Compare candidate groups across same filesystem boundary",
      "4. Compute streaming SHA-256 hashes",
      "5. Verify matching content before replacement",
      "6. Account for existing hard links (nlink)",
      "7. Preserve writable project files",
      "8. Preserve file permissions and ownership",
    ],
    executionEnabledInPhaseOne: false,
    groups: [],
  };
}

export function mapDirectoryNameToCacheCategory(dirName: string): CacheCategory {
  switch (dirName) {
    case "node_modules":
      return "dependencies";
    case ".next":
      return "framework-cache";
    case ".turbo":
    case ".cache":
    case ".parcel-cache":
    case ".vite":
      return "compiler-cache";
    case "coverage":
      return "test-artifacts";
    case "dist":
    case "build":
      return "generated-output";
    default:
      return "unknown-generated";
  }
}
