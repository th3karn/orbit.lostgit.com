import type { OrbitAnalysisBundle } from "@orbit/types";
import { redactAnalysisBundle } from "../redact.js";

export interface JsonReportOptions {
  pretty?: boolean | undefined;
  redactPaths?: boolean | undefined;
}

export function formatAnalysisJson(
  bundle: OrbitAnalysisBundle,
  options: JsonReportOptions = {},
): string {
  const payload = options.redactPaths ? redactAnalysisBundle(bundle) : bundle;
  return JSON.stringify(payload, null, options.pretty === false ? undefined : 2);
}
