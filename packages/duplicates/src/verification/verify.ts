import fs from "node:fs/promises";
import type { DuplicateCandidateFile } from "../candidates/discover.js";

const COMPARE_CHUNK_BYTES = 64 * 1024;

/**
 * Performs streaming byte-by-byte comparison between a candidate file and a representative file,
 * validating stability before and after reading so hash collisions or changing files are rejected.
 */
export async function verifyFilesByteEqual(
  representative: DuplicateCandidateFile,
  candidate: DuplicateCandidateFile,
  signal?: AbortSignal,
): Promise<{ equal: boolean; stable: boolean }> {
  if (representative.size !== candidate.size) {
    return { equal: false, stable: true };
  }
  if (representative.path === candidate.path) {
    return { equal: true, stable: true };
  }

  let handleA: fs.FileHandle | null = null;
  let handleB: fs.FileHandle | null = null;

  try {
    const [preA, preB] = await Promise.all([
      fs.lstat(representative.path, { bigint: true }),
      fs.lstat(candidate.path, { bigint: true }),
    ]);

    if (
      preA.size !== representative.size ||
      preB.size !== candidate.size ||
      Number(preA.mtimeMs) !== representative.mtimeMs ||
      Number(preB.mtimeMs) !== candidate.mtimeMs
    ) {
      return { equal: false, stable: false };
    }

    handleA = await fs.open(representative.path, "r");
    handleB = await fs.open(candidate.path, "r");

    const bufA = Buffer.allocUnsafe(COMPARE_CHUNK_BYTES);
    const bufB = Buffer.allocUnsafe(COMPARE_CHUNK_BYTES);
    let offset = 0;

    while (true) {
      if (signal?.aborted) {
        return { equal: false, stable: false };
      }

      const [resA, resB] = await Promise.all([
        handleA.read(bufA, 0, COMPARE_CHUNK_BYTES, offset),
        handleB.read(bufB, 0, COMPARE_CHUNK_BYTES, offset),
      ]);

      if (resA.bytesRead !== resB.bytesRead) {
        return { equal: false, stable: false };
      }

      if (resA.bytesRead === 0) {
        break;
      }

      if (
        Buffer.compare(bufA.subarray(0, resA.bytesRead), bufB.subarray(0, resB.bytesRead)) !== 0
      ) {
        return { equal: false, stable: true };
      }

      offset += resA.bytesRead;
    }

    const [postA, postB] = await Promise.all([
      fs.lstat(representative.path, { bigint: true }),
      fs.lstat(candidate.path, { bigint: true }),
    ]);

    const stable =
      postA.size === preA.size &&
      postB.size === preB.size &&
      Number(postA.mtimeMs) === Number(preA.mtimeMs) &&
      Number(postB.mtimeMs) === Number(preB.mtimeMs);

    return { equal: stable, stable };
  } catch {
    return { equal: false, stable: false };
  } finally {
    await Promise.all([
      handleA?.close().catch(() => undefined),
      handleB?.close().catch(() => undefined),
    ]);
  }
}
