"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../utils.js";

export interface CodeBlockProps {
  code: string;
  language?: string;
  title?: string;
  className?: string;
}

export function CodeBlock({ code, language = "bash", title, className }: CodeBlockProps) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-code-bg)]",
        className,
      )}
    >
      <div className="flex items-center justify-between border-b border-[var(--orbit-border)] px-3.5 py-2 text-xs text-[var(--orbit-fg-muted)]">
        <span className="font-mono">{title ?? language}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded px-2 py-0.5 text-xs text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[var(--orbit-success)]" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-xs sm:text-[13px] leading-relaxed font-mono text-[var(--orbit-fg)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
