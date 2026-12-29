import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../utils.js";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight transition-colors",
  {
    variants: {
      variant: {
        neutral:
          "border-[var(--orbit-border)] bg-[var(--orbit-surface)] text-[var(--orbit-fg-muted)]",
        accent:
          "border-[var(--orbit-accent)]/40 bg-[var(--orbit-accent)]/12 text-[var(--orbit-accent)]",
        success:
          "border-[var(--orbit-success)]/40 bg-[var(--orbit-success)]/12 text-[var(--orbit-success)]",
        warning:
          "border-[var(--orbit-warning)]/40 bg-[var(--orbit-warning)]/12 text-[var(--orbit-warning)]",
        error:
          "border-[var(--orbit-error)]/40 bg-[var(--orbit-error)]/12 text-[var(--orbit-error)]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
