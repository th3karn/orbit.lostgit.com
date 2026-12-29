import { ORBIT_REPORT_SCHEMA_VERSION, serializeOrbitJson } from "@orbit/types";

export function formatJsonOutput<T extends Record<string, unknown>>(payload: T): string {
  const withSchema =
    "schemaVersion" in payload
      ? payload
      : { schemaVersion: ORBIT_REPORT_SCHEMA_VERSION, ...payload };
  return `${serializeOrbitJson(withSchema, true)}\n`;
}
