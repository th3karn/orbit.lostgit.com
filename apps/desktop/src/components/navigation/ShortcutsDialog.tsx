import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@orbit/ui";
import { DESKTOP_SHORTCUTS } from "../../types/desktop.js";

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const isMac =
    typeof navigator !== "undefined" && navigator.platform.toLowerCase().includes("mac");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
          <DialogDescription>
            Application-scoped shortcuts. Destructive actions never trigger from a single key.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          {DESKTOP_SHORTCUTS.map((sc) => (
            <div
              key={sc.keys}
              className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5 text-xs"
            >
              <span className="text-[var(--orbit-fg)]">{sc.label}</span>
              <kbd className="rounded border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--orbit-fg-muted)]">
                {isMac ? sc.macKeys : sc.keys}
              </kbd>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
