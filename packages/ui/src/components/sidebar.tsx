import * as React from "react";
import { cn } from "../utils.js";

export function Sidebar({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <aside
      className={cn(
        "flex h-full w-64 shrink-0 flex-col border-r border-[var(--orbit-border)] bg-[var(--orbit-surface)] text-[var(--orbit-fg)]",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex h-14 items-center justify-between border-b border-[var(--orbit-border)] px-4",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex-1 overflow-y-auto px-3 py-4 space-y-5", className)} {...props} />;
}

export function SidebarFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("border-t border-[var(--orbit-border)] px-4 py-3", className)} {...props} />
  );
}

export function SidebarGroup({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("space-y-1", className)} {...props} />;
}

export function SidebarGroupLabel({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn(
        "px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--orbit-fg-muted)]",
        className,
      )}
      {...props}
    />
  );
}

export interface SidebarItemProps extends React.HTMLAttributes<HTMLDivElement> {
  active?: boolean;
}

export function SidebarItem({ active = false, className, ...props }: SidebarItemProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-[var(--orbit-elevated)] text-[var(--orbit-fg)] border border-[var(--orbit-border)]"
          : "text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)]/60 hover:text-[var(--orbit-fg)] border border-transparent",
        className,
      )}
      {...props}
    />
  );
}
