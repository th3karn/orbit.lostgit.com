import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import type { DuplicateCandidateFile } from "../candidates/discover.js";

const SAMPLE_WINDOW_BYTES = 4096;
const SAMPLE_THRESHOLD_BYTES = 32 * 1024;

export interface HashExecutionResult {
  sha256: string;
  stable: boolean;
  reusedFromIndex: boolean;
}

export type CachedHashLookup = (
  candidate: DuplicateCandidateFile,
) => Promise<string | null> | string | null;

export type CachedHashObserver = (
  candidate: DuplicateCandidateFile,
  sha256: string,
) => Promise<void> | void;

/**
 * Computes a bounded non-cryptographic pre-filter fingerprint (head + middle + tail) for large
 * files. Can reject non-matching candidates quickly, but never confirms equality alone.
 */
export async function computeSampleFingerprint(
  candidate: DuplicateCandidateFile,
): Promise<{ fingerprint: string; stable: boolean }> {
  if (candidate.size < BigInt(SAMPLE_THRESHOLD_BYTES)) {
    return { fingerprint: "small-skip", stable: true };
  }

  let handle: fs.FileHandle | null = null;
  try {
    const before = await fs.lstat(candidate.path, { bigint: true });
    if (before.size !== candidate.size || Number(before.mtimeMs) !== candidate.mtimeMs) {
      return { fingerprint: "", stable: false };
    }

    handle = await fs.open(candidate.path, "r");
    const sizeNum = Number(candidate.size);
    const offsets = [
      0,
      Math.floor(sizeNum / 2) - SAMPLE_WINDOW_BYTES / 2,
      sizeNum - SAMPLE_WINDOW_BYTES,
    ];
    const hash = crypto.createHash("sha256");
    const buf = Buffer.allocUnsafe(SAMPLE_WINDOW_BYTES);

    for (const offset of offsets) {
      const safeOffset = Math.max(0, offset);
      const { bytesRead } = await handle.read(buf, 0, SAMPLE_WINDOW_BYTES, safeOffset);
      hash.update(buf.subarray(0, bytesRead));
    }

    const after = await fs.lstat(candidate.path, { bigint: true });
    const stable =
      after.size === before.size &&
      Number(after.mtimeMs) === Number(before.mtimeMs) &&
      Number(after.ctimeMs) === Number(before.ctimeMs);

    return { fingerprint: hash.digest("hex"), stable };
  } catch {
    return { fingerprint: "", stable: false };
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

/**
 * Streams full SHA-256 hash using bounded memory and verifies file metadata stability before
 * and after reading.
 */
export async function computeStreamingSha256(
  candidate: DuplicateCandidateFile,
  options: {
    signal?: AbortSignal;
    lookupCachedHash?: CachedHashLookup;
    onHashed?: CachedHashObserver;
  } = {},
): Promise<HashExecutionResult> {
  if (options.signal?.aborted) {
    return { sha256: "", stable: false, reusedFromIndex: false };
  }

  if (options.lookupCachedHash) {
    const cached = await options.lookupCachedHash(candidate);
    if (cached) {
      return { sha256: cached, stable: true, reusedFromIndex: true };
    }
  }

  let beforeStat;
  try {
    beforeStat = await fs.lstat(candidate.path, { bigint: true });
    if (
      !beforeStat.isFile() ||
      beforeStat.isSymbolicLink() ||
      beforeStat.size !== candidate.size ||
      Number(beforeStat.mtimeMs) !== candidate.mtimeMs
    ) {
      return { sha256: "", stable: false, reusedFromIndex: false };
    }
  } catch {
    return { sha256: "", stable: false, reusedFromIndex: false };
  }

  const sha256 = await new Promise<string | null>((resolve) => {
    const hash = crypto.createHash("sha256");
    const stream = fsSync.createReadStream(candidate.path, {
      highWaterMark: 64 * 1024,
    });

    const onAbort = () => {
      stream.destroy(new Error("Aborted"));
      resolve(null);
    };

    if (options.signal) {
      options.signal.addEventListener("abort", onAbort, { once: true });
    }

    stream.on("data", (chunk) => {
      hash.update(chunk);
    });
    stream.on("error", () => {
      options.signal?.removeEventListener("abort", onAbort);
      resolve(null);
    });
    stream.on("end", () => {
      options.signal?.removeEventListener("abort", onAbort);
      resolve(hash.digest("hex"));
    });
  });

  if (!sha256) {
    return { sha256: "", stable: false, reusedFromIndex: false };
  }

  try {
    const afterStat = await fs.lstat(candidate.path, { bigint: true });
    const stable =
      afterStat.size === beforeStat.size &&
      Number(afterStat.mtimeMs) === Number(beforeStat.mtimeMs) &&
      Number(afterStat.ctimeMs) === Number(beforeStat.ctimeMs);

    if (!stable) {
      return { sha256: "", stable: false, reusedFromIndex: false };
    }

    if (options.onHashed) {
      await options.onHashed(candidate, sha256);
    }

    return { sha256, stable: true, reusedFromIndex: false };
  } catch {
    return { sha256: "", stable: false, reusedFromIndex: false };
  }
}
