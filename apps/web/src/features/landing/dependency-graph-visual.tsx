"use client";

import * as React from "react";
import { Badge, cn } from "@orbit/ui";

interface ExampleProjectNode {
  id: string;
  label: string;
  stack: string;
  packages: readonly string[];
}

const EXAMPLE_PROJECTS: readonly ExampleProjectNode[] = [
  {
    id: "next-a",
    label: "Next.js Storefront",
    stack: "Next.js · React · TS",
    packages: ["react@19", "next@16", "typescript@5", "tailwind@4"],
  },
  {
    id: "next-b",
    label: "Admin Portal",
    stack: "Next.js · React · TS",
    packages: ["react@19", "next@16", "typescript@5"],
  },
  {
    id: "mern-c",
    label: "MERN API Service",
    stack: "Express · Node · TS",
    packages: ["express@5", "typescript@5"],
  },
];

const SHARED_PACKAGES = [
  { id: "react@19", label: "react 19.x" },
  { id: "next@16", label: "next 16.x" },
  { id: "typescript@5", label: "typescript 5.x" },
  { id: "tailwind@4", label: "tailwind 4.x" },
  { id: "express@5", label: "express 5.x" },
] as const;

export function DependencyGraphVisual() {
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("next-a");
  const activeProject =
    EXAMPLE_PROJECTS.find((item) => item.id === selectedProjectId) ?? EXAMPLE_PROJECTS[0];

  const activeSet = new Set(activeProject?.packages ?? []);

  return (
    <div className="rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight">
            Conceptual Shared Dependency Topology
          </h3>
          <p className="text-xs text-[var(--orbit-fg-muted)]">
            Select an illustrative repository to trace which shared store packages it links to.
          </p>
        </div>
        <Badge variant="neutral">Illustrative · Planned Phase 04</Badge>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Select illustrative project">
        {EXAMPLE_PROJECTS.map((proj) => {
          const isSelected = proj.id === selectedProjectId;
          return (
            <button
              key={proj.id}
              type="button"
              onClick={() => setSelectedProjectId(proj.id)}
              className={cn(
                "cursor-pointer rounded-md border px-3 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]",
                isSelected
                  ? "border-[var(--orbit-accent)] bg-[var(--orbit-accent)]/12 text-[var(--orbit-fg)]"
                  : "border-[var(--orbit-border)] bg-[var(--orbit-elevated)] text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)]",
              )}
            >
              <div className="text-xs font-medium">{proj.label}</div>
              <div className="text-[11px] opacity-80">{proj.stack}</div>
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox="0 0 680 220"
          className="w-full min-w-[480px] h-auto"
          role="img"
          aria-label="Diagram connecting example projects through a shared dependency store to immutable packages"
        >
          {/* Project Nodes */}
          {EXAMPLE_PROJECTS.map((proj, index) => {
            const x = 40 + index * 215;
            const selected = proj.id === selectedProjectId;
            return (
              <g key={proj.id}>
                <line
                  x1={x + 85}
                  y1={46}
                  x2={340}
                  y2={94}
                  stroke={selected ? "var(--orbit-accent)" : "var(--orbit-border)"}
                  strokeWidth={selected ? 2 : 1.2}
                />
                <rect
                  x={x}
                  y={10}
                  width={170}
                  height={38}
                  rx={8}
                  fill="var(--orbit-elevated)"
                  stroke={selected ? "var(--orbit-accent)" : "var(--orbit-border)"}
                  strokeWidth={selected ? 1.8 : 1}
                />
                <text
                  x={x + 85}
                  y={33}
                  textAnchor="middle"
                  fill="var(--orbit-fg)"
                  fontSize="12"
                  fontWeight="600"
                >
                  {proj.label}
                </text>
              </g>
            );
          })}

          {/* Central Store Node */}
          <rect
            x={230}
            y={94}
            width={220}
            height={40}
            rx={10}
            fill="var(--orbit-elevated)"
            stroke="var(--orbit-accent)"
            strokeWidth={1.8}
          />
          <text
            x={340}
            y={118}
            textAnchor="middle"
            fill="var(--orbit-fg)"
            fontSize="12"
            fontWeight="600"
          >
            Shared Content-Addressable Store
          </text>

          {/* Package Nodes */}
          {SHARED_PACKAGES.map((pkg, index) => {
            const x = 22 + index * 130;
            const active = activeSet.has(pkg.id);
            return (
              <g key={pkg.id}>
                <line
                  x1={340}
                  y1={134}
                  x2={x + 58}
                  y2={170}
                  stroke={active ? "var(--orbit-accent)" : "var(--orbit-border)"}
                  strokeWidth={active ? 2 : 1}
                />
                <rect
                  x={x}
                  y={170}
                  width={116}
                  height={34}
                  rx={7}
                  fill="var(--orbit-elevated)"
                  stroke={active ? "var(--orbit-accent)" : "var(--orbit-border)"}
                  strokeWidth={active ? 1.6 : 1}
                />
                <text
                  x={x + 58}
                  y={191}
                  textAnchor="middle"
                  fill={active ? "var(--orbit-fg)" : "var(--orbit-fg-muted)"}
                  fontSize="11"
                  fontFamily="monospace"
                >
                  {pkg.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
