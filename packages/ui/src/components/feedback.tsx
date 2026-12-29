import * as React from "react";
import { cn } from "../utils.js";

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-[var(--orbit-elevated)]", className)}
      {...props}
    />
  );
}

export function ProgressBar({
  value,
  label,
  className,
}: {
  value: number;
  label?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("w-full space-y-1.5", className)}>
      {label ? (
        <div className="flex justify-between text-xs text-[var(--orbit-fg-muted)]">
          <span>{label}</span>
          <span className="font-mono">{Math.round(clamped)}%</span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped)}
        className="h-2 w-full overflow-hidden rounded-full bg-[var(--orbit-elevated)]"
      >
        <div
          className="h-full rounded-full bg-[var(--orbit-accent)] transition-all"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
