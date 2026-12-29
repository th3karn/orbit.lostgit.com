import React from "react";
import { ArrowRight, Clock, Command, Search } from "lucide-react";
import { Badge } from "@orbit/ui";

export interface PaletteAction {
  id: string;
  label: string;
  category: "Navigation" | "Projects" | "Commands" | "Appearance" | "System";
  hint?: string;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: readonly PaletteAction[];
  recentIds: readonly string[];
  onRecordRecent: (id: string) => void;
  onClearRecent: () => void;
}

function fuzzyMatch(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti += 1) {
    if (t[ti] === q[qi]) qi += 1;
  }
  return qi === q.length;
}

export function CommandPalette({
  open,
  onClose,
  actions,
  recentIds,
  onRecordRecent,
  onClearRecent,
}: CommandPaletteProps) {
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const prevFocusRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (open) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (prevFocusRef.current) {
      prevFocusRef.current.focus();
      prevFocusRef.current = null;
    }
  }, [open]);

  const filtered = React.useMemo(() => {
    const matches = actions.filter((a) =>
      fuzzyMatch(query, `${a.label} ${a.category} ${a.keywords ?? ""} ${a.hint ?? ""}`),
    );
    if (!query && recentIds.length > 0) {
      const recentSet = new Set(recentIds);
      const recent = recentIds
        .map((id) => matches.find((a) => a.id === id))
        .filter((a): a is PaletteAction => Boolean(a));
      const rest = matches.filter((a) => !recentSet.has(a.id));
      return [...recent, ...rest];
    }
    return matches;
  }, [actions, query, recentIds]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const runAction = (action: PaletteAction) => {
    onRecordRecent(action.id);
    onClose();
    action.onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[activeIndex];
      if (target) runAction(target);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[14vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Orbit command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--orbit-border)] px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--orbit-fg-muted)]" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="orbit-palette-listbox"
            aria-label="Search commands, routes, and projects"
            placeholder="Type a command, route, or project name..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-sm text-[var(--orbit-fg)] placeholder:text-[var(--orbit-fg-subtle)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--orbit-fg-muted)]">
            Esc
          </kbd>
        </div>

        <ul id="orbit-palette-listbox" role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-[var(--orbit-fg-muted)]">
              No matching commands or routes.
            </li>
          ) : (
            filtered.map((action, idx) => {
              const isRecent = !query && recentIds.includes(action.id);
              const active = idx === activeIndex;
              return (
                <li
                  key={action.id}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runAction(action)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 text-xs transition-colors ${
                    active
                      ? "bg-[var(--orbit-accent)]/15 text-[var(--orbit-fg)]"
                      : "text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {isRecent ? (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--orbit-accent)]" />
                    ) : (
                      <Command className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    )}
                    <span className="truncate font-medium text-[var(--orbit-fg)]">
                      {action.label}
                    </span>
                    <Badge variant="neutral">{action.category}</Badge>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {action.hint ? (
                      <span className="font-mono text-[10px] text-[var(--orbit-fg-subtle)]">
                        {action.hint}
                      </span>
                    ) : null}
                    {active ? <ArrowRight className="h-3 w-3 text-[var(--orbit-accent)]" /> : null}
                  </div>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5 text-[11px] text-[var(--orbit-fg-muted)]">
          <span>↑↓ Navigate · Enter Select · Esc Dismiss</span>
          {recentIds.length > 0 ? (
            <button
              type="button"
              onClick={onClearRecent}
              className="cursor-pointer underline-offset-2 hover:text-[var(--orbit-fg)] hover:underline"
            >
              Clear recent
            </button>
          ) : (
            <span>Safe navigation only</span>
          )}
        </div>
      </div>
    </div>
  );
}
