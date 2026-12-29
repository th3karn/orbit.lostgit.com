import fs from "node:fs/promises";
import path from "node:path";
import { OrbitError } from "@orbit/types";

export interface WriteReportOptions {
  overwrite?: boolean | undefined;
}

export function sanitizeDisplayPath(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 32 || code === 127) {
      continue;
    }
    out += input[i] ?? "";
  }
  return out;
}

/**
 * Atomically writes generated report artifacts to disk without following symlink targets or
 * silently clobbering existing files unless `overwrite: true` is explicitly passed.
 */
export async function writeReportFileSafely(
  outputPath: string,
  content: string,
  options: WriteReportOptions = {},
): Promise<string> {
  const resolved = path.resolve(outputPath);
  const parentDir = path.dirname(resolved);
  await fs.mkdir(parentDir, { recursive: true });

  try {
    const existing = await fs.lstat(resolved);
    if (existing.isSymbolicLink()) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Refusing to write report to symbolic link path: ${sanitizeDisplayPath(resolved)}`,
        operation: "report-write",
        safeContext: { outputPath: sanitizeDisplayPath(resolved) },
      });
    }
    if (existing.isDirectory()) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Output path is a directory: ${sanitizeDisplayPath(resolved)}`,
        operation: "report-write",
        safeContext: { outputPath: sanitizeDisplayPath(resolved) },
      });
    }
    if (!options.overwrite) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Output file already exists (${sanitizeDisplayPath(resolved)}). Pass --overwrite to replace it.`,
        operation: "report-write",
        safeContext: { outputPath: sanitizeDisplayPath(resolved) },
      });
    }
  } catch (error) {
    if (error instanceof OrbitError) {
      throw error;
    }
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  const tempPath = `${resolved}.orbit-${process.pid}-${Date.now()}.tmp`;
  try {
    await fs.writeFile(tempPath, content, { encoding: "utf8" });
    await fs.rename(tempPath, resolved);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }

  return resolved;
}
