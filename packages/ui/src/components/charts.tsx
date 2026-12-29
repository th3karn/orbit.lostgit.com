"use client";

import * as React from "react";
import { cn, formatUiBytes, parseDecimalBytes } from "../utils.js";

export interface ChartDatum {
  id: string;
  label: string;
  bytes: string;
  subtitle?: string | undefined;
  tone?: "accent" | "success" | "warning" | "neutral" | undefined;
}

function toneClass(tone: ChartDatum["tone"]): string {
  switch (tone) {
    case "success":
      return "bg-[var(--orbit-success)]/80";
    case "warning":
      return "bg-[var(--orbit-warning)]/80";
    case "neutral":
      return "bg-[var(--orbit-fg-muted)]/50";
    default:
      return "bg-[var(--orbit-accent)]/85";
  }
}

export function StorageBarChart({
  title,
  items,
  emptyLabel = "No storage items to visualize.",
  className,
}: {
  title: string;
  items: readonly ChartDatum[];
  emptyLabel?: string;
  className?: string;
}) {
  if (items.length === 0) {
    return (
      <div
        className={cn(
          "rounded-lg border border-[var(--orbit-border)] p-4 text-xs text-[var(--orbit-fg-muted)]",
          className,
        )}
      >
        {emptyLabel}
      </div>
    );
  }

  const parsed = items.map((item) => ({
    ...item,
    bigBytes: parseDecimalBytes(item.bytes),
  }));
  const maxBytes = parsed.reduce((max, i) => (i.bigBytes > max ? i.bigBytes : max), 1n);

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-4",
        className,
      )}
      role="region"
      aria-label={title}
    >
      <h3 className="mb-3 text-sm font-medium text-[var(--orbit-fg)]">{title}</h3>
      <div className="space-y-2.5">
        {parsed.map((item) => {
          const pct = maxBytes > 0n ? Math.max(2, Number((item.bigBytes * 100n) / maxBytes)) : 2;
          return (
            <div key={item.id} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-[var(--orbit-fg)]" title={item.label}>
                  {item.label}
                  {item.subtitle ? (
                    <span className="ml-1.5 font-normal text-[var(--orbit-fg-muted)]">
                      {item.subtitle}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 font-mono tabular-nums text-[var(--orbit-fg-muted)]">
                  {formatUiBytes(item.bigBytes)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--orbit-bg)]">
                <div
                  className={cn("h-full rounded-full transition-all", toneClass(item.tone))}
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StorageTreemapChart({
  title,
  items,
  onSelect,
  className,
}: {
  title: string;
  items: readonly ChartDatum[];
  onSelect?: (id: string) => void;
  className?: string;
}) {
  const parsed = items
    .map((i) => ({ ...i, bigBytes: parseDecimalBytes(i.bytes) }))
    .filter((i) => i.bigBytes > 0n)
    .sort((a, b) => (b.bigBytes > a.bigBytes ? 1 : b.bigBytes < a.bigBytes ? -1 : 0))
    .slice(0, 12);

  const totalBytes = parsed.reduce((acc, item) => acc + item.bigBytes, 0n);

  if (parsed.length === 0 || totalBytes <= 0n) {
    return (
      <div
        className={cn(
          "rounded-lg border border-[var(--orbit-border)] p-4 text-xs text-[var(--orbit-fg-muted)]",
          className,
        )}
      >
        No positive storage blocks recorded for treemap visualization.
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-4",
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-medium text-[var(--orbit-fg)]">{title}</h3>
        <span className="font-mono text-xs tabular-nums text-[var(--orbit-fg-muted)]">
          Total: {formatUiBytes(totalBytes)}
        </span>
      </div>

      {/* Area-proportional responsive blocks */}
      <div className="flex flex-wrap gap-1.5" role="list" aria-label={`${title} breakdown`}>
        {parsed.map((item) => {
          const sharePct = Math.max(8, Number((item.bigBytes * 100n) / totalBytes));
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              onClick={() => onSelect?.(item.id)}
              style={{ flexGrow: sharePct, flexBasis: `${Math.min(48, Math.max(14, sharePct))}%` }}
              className={cn(
                "min-h-[68px] cursor-pointer rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-bg)] p-2.5 text-left transition-colors hover:border-[var(--orbit-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]",
              )}
            >
              <div className="truncate text-xs font-medium text-[var(--orbit-fg)]">
                {item.label}
              </div>
              <div className="mt-1 font-mono text-xs tabular-nums text-[var(--orbit-accent)]">
                {formatUiBytes(item.bigBytes)}
              </div>
              {item.subtitle ? (
                <div className="mt-0.5 truncate text-[11px] text-[var(--orbit-fg-muted)]">
                  {item.subtitle}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Accessible screen-reader table fallback */}
      <table className="sr-only">
        <caption>{title} data table</caption>
        <thead>
          <tr>
            <th>Item</th>
            <th>Logical Size</th>
          </tr>
        </thead>
        <tbody>
          {parsed.map((item) => (
            <tr key={item.id}>
              <td>{item.label}</td>
              <td>{formatUiBytes(item.bigBytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface HistoryChartPoint {
  snapshotId: string;
  label: string;
  bytes: string;
  partial?: boolean | undefined;
}

export function StorageHistoryChart({
  title,
  points,
  className,
}: {
  title: string;
  points: readonly HistoryChartPoint[];
  className?: string;
}) {
  if (points.length === 0) {
    return (
      <div
        className={cn(
          "rounded-lg border border-[var(--orbit-border)] p-4 text-xs text-[var(--orbit-fg-muted)]",
          className,
        )}
      >
        No snapshot history recorded yet.
      </div>
    );
  }

  const parsed = points.map((p) => ({ ...p, bigBytes: parseDecimalBytes(p.bytes) }));
  const maxBytes = parsed.reduce((m, p) => (p.bigBytes > m ? p.bigBytes : m), 1n);

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-4",
        className,
      )}
    >
      <h3 className="mb-3 text-sm font-medium text-[var(--orbit-fg)]">{title}</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
        {parsed.map((point) => {
          const hPct =
            maxBytes > 0n ? Math.max(10, Number((point.bigBytes * 100n) / maxBytes)) : 10;
          return (
            <div
              key={point.snapshotId}
              className="flex flex-col justify-end rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-bg)] p-2"
            >
              <div className="flex h-20 items-end justify-center pb-1">
                <div
                  className={cn(
                    "w-6 rounded-t",
                    point.partial
                      ? "border border-dashed border-[var(--orbit-warning)] bg-[var(--orbit-warning)]/30"
                      : "bg-[var(--orbit-accent)]/85",
                  )}
                  style={{ height: `${Math.min(100, hPct)}%` }}
                  title={`${point.label}: ${formatUiBytes(point.bigBytes)}${point.partial ? " (partial)" : ""}`}
                />
              </div>
              <div className="truncate text-center font-mono text-[11px] tabular-nums text-[var(--orbit-fg)]">
                {formatUiBytes(point.bigBytes)}
              </div>
              <div className="truncate text-center text-[10px] text-[var(--orbit-fg-muted)]">
                {point.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
