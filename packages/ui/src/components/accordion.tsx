"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../utils.js";

export interface AccordionItemData {
  id: string;
  title: string;
  content: string;
}

export function Accordion({
  items,
  className,
}: {
  items: readonly AccordionItemData[];
  className?: string;
}) {
  const [openId, setOpenId] = React.useState<string | null>(items[0]?.id ?? null);

  return (
    <div
      className={cn(
        "divide-y divide-[var(--orbit-border)] rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)]",
        className,
      )}
    >
      {items.map((item) => {
        const isOpen = item.id === openId;
        const panelId = `accordion-panel-${item.id}`;
        const buttonId = `accordion-trigger-${item.id}`;
        return (
          <div key={item.id}>
            <h3>
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-[var(--orbit-fg)] hover:bg-[var(--orbit-elevated)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
              >
                <span>{item.title}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-[var(--orbit-fg-muted)] transition-transform",
                    isOpen && "rotate-180",
                  )}
                />
              </button>
            </h3>
            {isOpen ? (
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                className="px-5 pb-4 text-sm leading-relaxed text-[var(--orbit-fg-muted)]"
              >
                {item.content}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
