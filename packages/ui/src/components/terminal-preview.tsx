"use client";

import * as React from "react";
import { Terminal } from "lucide-react";
import { cn } from "../utils.js";

export interface TerminalCommandExample {
  id: string;
  label: string;
  command: string;
  output: string;
  note?: string;
}

export interface TerminalPreviewProps {
  examples: readonly TerminalCommandExample[];
  title?: string;
  className?: string;
}

export function TerminalPreview({
  examples,
  title = "Illustrative CLI Session",
  className,
}: TerminalPreviewProps) {
  const [selectedId, setSelectedId] = React.useState(examples[0]?.id ?? "");
  const active = examples.find((item) => item.id === selectedId) ?? examples[0];

  if (!active) {
    return null;
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] shadow-sm",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--orbit-fg-muted)]">
          <Terminal className="h-3.5 w-3.5 text-[var(--orbit-accent)]" />
          <span>{title}</span>
        </div>
        <div
          className="flex flex-wrap items-center gap-1"
          role="tablist"
          aria-label="CLI command examples"
        >
          {examples.map((example) => {
            const isSelected = example.id === active.id;
            return (
              <button
                key={example.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedId(example.id)}
                className={cn(
                  "cursor-pointer rounded px-2.5 py-1 text-xs font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]",
                  isSelected
                    ? "bg-[var(--orbit-accent)]/15 text-[var(--orbit-accent)] border border-[var(--orbit-accent)]/30"
                    : "text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)] border border-transparent",
                )}
              >
                {example.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4 font-mono text-xs sm:text-[13px] leading-relaxed">
        <div className="flex items-center gap-2 text-[var(--orbit-fg)]">
          <span className="select-none text-[var(--orbit-accent)]">$</span>
          <span>{active.command}</span>
        </div>
        <pre className="mt-3 overflow-x-auto whitespace-pre text-[var(--orbit-fg-muted)]">
          {active.output}
        </pre>
        {active.note ? (
          <p className="mt-3 border-t border-[var(--orbit-border)] pt-2.5 font-sans text-xs text-[var(--orbit-fg-muted)]">
            {active.note}
          </p>
        ) : null}
      </div>
    </div>
  );
}
