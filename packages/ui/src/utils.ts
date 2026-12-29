import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const IEC_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"] as const;

export function parseDecimalBytes(value: string | number | bigint | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return Number.isFinite(value) ? BigInt(Math.round(value)) : 0n;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return 0n;
  return BigInt(trimmed);
}

/**
 * Pure browser-safe IEC byte formatter (`B`..`PiB`) using zero Node.js builtins.
 */
export function formatUiBytes(value: string | number | bigint | null | undefined): string {
  if (value === null || value === undefined) {
    return "Unavailable";
  }
  const b = parseDecimalBytes(value);
  const abs = b < 0n ? -b : b;
  const sign = b < 0n ? "-" : "";
  if (abs < 1024n) {
    return `${sign}${abs.toString(10)} B`;
  }

  let unitIndex = 0;
  let scaled = Number(abs);
  while (scaled >= 1024 && unitIndex < IEC_UNITS.length - 1) {
    scaled /= 1024;
    unitIndex += 1;
  }
  const decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${sign}${scaled.toFixed(decimals)} ${IEC_UNITS[unitIndex] ?? "B"}`;
}
