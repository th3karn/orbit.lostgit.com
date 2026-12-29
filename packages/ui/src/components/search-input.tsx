"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { cn } from "../utils.js";

export interface SearchInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  onClear?: () => void;
}

export function SearchInput({
  value,
  onClear,
  className,
  placeholder = "Filter...",
  ...props
}: SearchInputProps) {
  const hasValue = typeof value === "string" && value.length > 0;
  return (
    <div className={cn("relative flex items-center", className)}>
      <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--orbit-fg-muted)]" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        className="flex h-8 w-full rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] pl-8 pr-7 text-xs text-[var(--orbit-fg)] placeholder:text-[var(--orbit-fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
        {...props}
      />
      {hasValue && onClear ? (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-2 rounded p-0.5 text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
}
