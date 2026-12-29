import * as React from "react";
import { cn } from "../utils.js";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-3 py-1 text-sm text-[var(--orbit-fg)] placeholder:text-[var(--orbit-fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--orbit-bg)] disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";
