export type ByteUnit = "B" | "KiB" | "MiB" | "GiB" | "TiB" | "PiB";

export interface FormatBytesOptions {
  decimals?: number;
  space?: boolean;
  unit?: ByteUnit;
}

const UNITS: readonly ByteUnit[] = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
const KIB = 1024;
const KIB_BIGINT = 1024n;

/**
 * Formats byte counts (number or bigint) using IEC binary units (B, KiB, MiB, GiB, TiB, PiB).
 */
export function formatBytes(bytes: number | bigint, options: FormatBytesOptions = {}): string {
  if (typeof bytes === "bigint") {
    const sign = bytes < 0n ? "-" : "";
    const abs = bytes < 0n ? -bytes : bytes;
    const decimals = Math.max(0, Math.min(6, options.decimals ?? 2));
    const sep = options.space === false ? "" : " ";

    if (abs < KIB_BIGINT && !options.unit) {
      return `${sign}${abs.toString()}${sep}B`;
    }

    if (options.unit) {
      const idx = UNITS.indexOf(options.unit);
      const divisor = KIB_BIGINT ** BigInt(idx);
      const whole = abs / divisor;
      if (options.unit === "B") {
        return `${sign}${whole.toString()}${sep}B`;
      }
      const rem = Number(((abs % divisor) * 1000000n) / divisor) / 1000000;
      const numVal = Number(whole) + rem;
      return `${sign}${numVal.toFixed(decimals)}${sep}${options.unit}`;
    }

    let unitIdx = 0;
    let divisor = 1n;
    while (abs / (divisor * KIB_BIGINT) >= 1n && unitIdx < UNITS.length - 1) {
      divisor *= KIB_BIGINT;
      unitIdx += 1;
    }
    const whole = abs / divisor;
    const rem = Number(((abs % divisor) * 1000000n) / divisor) / 1000000;
    const value = Number(whole) + rem;
    const unit = UNITS[unitIdx] ?? "PiB";
    return `${sign}${value.toFixed(decimals)}${sep}${unit}`;
  }

  if (!Number.isFinite(bytes)) {
    return "Unavailable";
  }

  const decimals = Math.max(0, Math.min(6, options.decimals ?? 2));
  const sep = options.space === false ? "" : " ";
  const sign = bytes < 0 ? "-" : "";
  const absBytes = Math.abs(bytes);

  if (options.unit) {
    const unitIndex = UNITS.indexOf(options.unit);
    const divisor = Math.pow(KIB, unitIndex);
    const value = absBytes / divisor;
    const formatted = options.unit === "B" ? Math.round(value).toString() : value.toFixed(decimals);
    return `${sign}${formatted}${sep}${options.unit}`;
  }

  if (absBytes < KIB) {
    return `${sign}${Math.round(absBytes)}${sep}B`;
  }

  let unitIndex = 0;
  let value = absBytes;
  while (value >= KIB && unitIndex < UNITS.length - 1) {
    value /= KIB;
    unitIndex += 1;
  }

  const unit = UNITS[unitIndex] ?? "PiB";
  return `${sign}${value.toFixed(decimals)}${sep}${unit}`;
}

export function formatNullableBytes(
  bytes: number | bigint | null | undefined,
  options: FormatBytesOptions = {},
  unavailableLabel = "Unavailable",
): string {
  if (bytes === null || bytes === undefined) {
    return unavailableLabel;
  }
  if (typeof bytes === "number" && !Number.isFinite(bytes)) {
    return unavailableLabel;
  }
  return formatBytes(bytes, options);
}
