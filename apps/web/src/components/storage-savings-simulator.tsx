"use client";

import * as React from "react";
import { Info, RotateCcw } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { calculateIllustrativeStorage, type SimulatorInput } from "@/config/storage-simulator";

const DEFAULT_INPUT: SimulatorInput = {
  projectCount: 150,
  avgDependencyGb: 1,
  sharedPercent: 80,
  storeOverheadGb: 3,
  perProjectOverheadGb: 0,
  hibernatedCount: 0,
};

function fmtGb(value: number): string {
  return `${value.toFixed(1)} GB`;
}

export function StorageSavingsSimulator() {
  const [input, setInput] = React.useState<SimulatorInput>(DEFAULT_INPUT);
  const out = React.useMemo(() => calculateIllustrativeStorage(input), [input]);

  const maxBar = Math.max(out.originalLogicalGb, out.resultingSharedGb, 1);
  const origPct = (out.originalLogicalGb / maxBar) * 100;
  const sharedPct = (out.resultingSharedGb / maxBar) * 100;

  return (
    <Card className="border-[var(--orbit-border)] bg-[var(--orbit-surface)]/70">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">Interactive Storage Savings Simulator</CardTitle>
          <Badge variant="warning">Illustrative Estimate Only</Badge>
        </div>
        <CardDescription>
          Educational model exploring how content-addressable sharing and hibernation interact.
          Never accesses your filesystem or uploads inputs.
        </CardDescription>
      </CardHeader>

      <CardContent className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4 text-xs">
          <label className="block space-y-1.5">
            <div className="flex justify-between">
              <span className="font-medium">Total projects</span>
              <span className="font-mono text-[var(--orbit-fg-muted)]">{input.projectCount}</span>
            </div>
            <input
              type="range"
              aria-label="Total projects"
              min={0}
              max={300}
              step={1}
              value={input.projectCount}
              onChange={(e) => {
                const count = Number(e.target.value);
                setInput((prev) => ({
                  ...prev,
                  projectCount: count,
                  hibernatedCount: Math.min(prev.hibernatedCount, count),
                }));
              }}
              className="w-full accent-[var(--orbit-accent)]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between">
              <span className="font-medium">Average dependency size per project</span>
              <span className="font-mono text-[var(--orbit-fg-muted)]">
                {input.avgDependencyGb.toFixed(1)} GB
              </span>
            </div>
            <input
              type="range"
              aria-label="Average dependency size"
              min={0}
              max={5}
              step={0.1}
              value={input.avgDependencyGb}
              onChange={(e) =>
                setInput((prev) => ({ ...prev, avgDependencyGb: Number(e.target.value) }))
              }
              className="w-full accent-[var(--orbit-accent)]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between">
              <span className="font-medium">Compatible shared content</span>
              <span className="font-mono text-[var(--orbit-fg-muted)]">{input.sharedPercent}%</span>
            </div>
            <input
              type="range"
              aria-label="Compatible shared content percent"
              min={0}
              max={95}
              step={1}
              value={input.sharedPercent}
              onChange={(e) =>
                setInput((prev) => ({ ...prev, sharedPercent: Number(e.target.value) }))
              }
              className="w-full accent-[var(--orbit-accent)]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between">
              <span className="font-medium">Shared store &amp; metadata overhead</span>
              <span className="font-mono text-[var(--orbit-fg-muted)]">
                {input.storeOverheadGb.toFixed(1)} GB
              </span>
            </div>
            <input
              type="range"
              aria-label="Shared store overhead"
              min={0}
              max={20}
              step={0.5}
              value={input.storeOverheadGb}
              onChange={(e) =>
                setInput((prev) => ({ ...prev, storeOverheadGb: Number(e.target.value) }))
              }
              className="w-full accent-[var(--orbit-accent)]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between">
              <span className="font-medium">Hibernated inactive projects (separate)</span>
              <span className="font-mono text-[var(--orbit-fg-muted)]">
                {input.hibernatedCount}
              </span>
            </div>
            <input
              type="range"
              aria-label="Hibernated inactive projects"
              min={0}
              max={input.projectCount}
              step={1}
              value={input.hibernatedCount}
              onChange={(e) =>
                setInput((prev) => ({ ...prev, hibernatedCount: Number(e.target.value) }))
              }
              className="w-full accent-[var(--orbit-accent)]"
            />
          </label>

          <div className="pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setInput(DEFAULT_INPUT)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset example</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-4">
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-[var(--orbit-fg-muted)]">Original logical storage</span>
                <span className="font-mono font-semibold">{fmtGb(out.originalLogicalGb)}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded bg-[var(--orbit-surface)]">
                <div
                  className="h-full bg-[var(--orbit-fg-muted)]/60 transition-[width]"
                  style={{ width: `${origPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-[var(--orbit-fg-muted)]">Illustrative shared footprint</span>
                <span className="font-mono font-semibold text-[var(--orbit-accent)]">
                  {fmtGb(out.resultingSharedGb)}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded bg-[var(--orbit-surface)]">
                <div
                  className="h-full bg-[var(--orbit-accent)] transition-[width]"
                  style={{ width: `${sharedPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--orbit-border)] pt-3 text-xs">
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Estimated difference</p>
                <p
                  className={`font-mono text-base font-semibold ${
                    out.overheadExceedsSavings
                      ? "text-[var(--orbit-warning)]"
                      : "text-[var(--orbit-success)]"
                  }`}
                >
                  {out.sharingDifferenceGb >= 0 ? "+" : ""}
                  {fmtGb(out.sharingDifferenceGb)}
                </p>
              </div>
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Estimated change</p>
                <p className="font-mono text-base font-semibold">
                  {out.sharingReductionPercent.toFixed(1)}%
                </p>
              </div>
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Shared pool</p>
                <p className="font-mono">{fmtGb(out.sharedPoolGb)}</p>
              </div>
              <div>
                <p className="text-[var(--orbit-fg-muted)]">Independent + overhead</p>
                <p className="font-mono">{fmtGb(out.independentContentGb + out.totalOverheadGb)}</p>
              </div>
            </div>

            {input.hibernatedCount > 0 ? (
              <p className="border-t border-[var(--orbit-border)] pt-2 text-[11px] text-[var(--orbit-fg-muted)]">
                Hibernated unshared content (not double-counted):{" "}
                <strong className="font-mono text-[var(--orbit-fg)]">
                  {fmtGb(out.hibernatedLogicalGb)}
                </strong>{" "}
                → Active footprint:{" "}
                <strong className="font-mono text-[var(--orbit-fg)]">
                  {fmtGb(out.combinedActiveFootprintGb)}
                </strong>
              </p>
            ) : null}
          </div>

          <div className="flex items-start gap-2 rounded bg-[var(--orbit-surface)] p-2.5 text-[11px] text-[var(--orbit-fg-muted)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--orbit-accent)]" />
            <p>{out.notes.join(" ")}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
