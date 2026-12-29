"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../utils.js";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--orbit-bg)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--orbit-accent)] text-[var(--orbit-accent-fg)] hover:opacity-90 border border-transparent",
        secondary:
          "bg-[var(--orbit-elevated)] text-[var(--orbit-fg)] border border-[var(--orbit-border)] hover:bg-[var(--orbit-surface)]",
        outline:
          "bg-transparent text-[var(--orbit-fg)] border border-[var(--orbit-border)] hover:bg-[var(--orbit-surface)]",
        ghost:
          "bg-transparent text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)] hover:bg-[var(--orbit-surface)]",
        danger: "bg-[var(--orbit-error)] text-white hover:opacity-90 border border-transparent",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        lg: "h-10 px-5 text-sm",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
