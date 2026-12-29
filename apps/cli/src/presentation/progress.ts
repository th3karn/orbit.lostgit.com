import type { ScanProgress } from "@orbit/types";
import type { CliStreams } from "../presentation/terminal.js";

export function createProgressReporter(
  streams: CliStreams,
  enabled: boolean,
): ((progress: ScanProgress) => void) | undefined {
  if (!enabled || !streams.isStderrTty) {
    return undefined;
  }
  let lastWrittenAt = 0;
  return (progress: ScanProgress) => {
    const now = Date.now();
    if (
      progress.phase !== "completed" &&
      progress.phase !== "cancelled" &&
      now - lastWrittenAt < 120
    ) {
      return;
    }
    lastWrittenAt = now;
    if (progress.phase === "completed" || progress.phase === "cancelled") {
      streams.stderr.write("\r\x1b[2K");
      return;
    }
    const line = `Orbit ${progress.phase}: ${progress.discoveredProjects} project(s), ${progress.visitedDirectories} dir(s)`;
    streams.stderr.write(`\r\x1b[2K${line}`);
  };
}
