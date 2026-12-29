import * as React from "react";
import { AlertCircle, FolderSearch, Loader2 } from "lucide-react";
import { cn } from "../utils.js";

export interface StateBlockProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, action, className }: StateBlockProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--orbit-border)] bg-[var(--orbit-surface)]/50 px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] text-[var(--orbit-fg-muted)]">
        {icon ?? <FolderSearch className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function LoadingState({
  title = "Loading",
  description = "Analyzing local workspace state...",
  className,
}: Partial<StateBlockProps>) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-6 py-12 text-center",
        className,
      )}
    >
      <Loader2 className="mb-3 h-6 w-6 animate-spin text-[var(--orbit-accent)]" />
      <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
      <p className="mt-1 text-sm text-[var(--orbit-fg-muted)]">{description}</p>
    </div>
  );
}

export function ErrorState({ title, description, action, className }: StateBlockProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-[var(--orbit-error)]/40 bg-[var(--orbit-error)]/5 px-6 py-10 text-center",
        className,
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--orbit-error)]/30 bg-[var(--orbit-error)]/10 text-[var(--orbit-error)]">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold tracking-tight text-[var(--orbit-fg)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
