import type { SVGProps } from "react";
import { cn } from "../utils.js";

export interface OrbitLogoProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * Original minimal geometric Orbit mark depicting orbital paths, connected dependency nodes, and a central core.
 */
export function OrbitLogo({ size = 24, className, ...props }: OrbitLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <ellipse
        cx="16"
        cy="16"
        rx="12.5"
        ry="6.5"
        transform="rotate(-28 16 16)"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeOpacity="0.85"
      />
      <ellipse
        cx="16"
        cy="16"
        rx="12.5"
        ry="6.5"
        transform="rotate(32 16 16)"
        stroke="var(--orbit-accent, #8B5CF6)"
        strokeWidth="1.75"
        strokeOpacity="0.9"
      />
      <circle cx="16" cy="16" r="3.25" fill="currentColor" />
      <circle cx="25.5" cy="10.5" r="2.2" fill="var(--orbit-accent, #8B5CF6)" />
      <circle cx="6.5" cy="21.5" r="1.9" fill="currentColor" />
    </svg>
  );
}

export const OrbitLogoIcon = OrbitLogo;

export function OrbitLogoFull({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <OrbitLogo size={size} />
      <span className="font-semibold tracking-tight text-[var(--orbit-fg)]">Orbit</span>
    </span>
  );
}
