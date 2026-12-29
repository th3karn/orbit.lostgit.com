import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Verified capabilities across Orbit CLI, Storage Intelligence, Cleanup, Shared Dependencies, Native Engine, and Desktop.",
};

const GROUPS = [
  {
    title: "Project Discovery",
    status: "Verified",
    items: [
      "Iterative BFS discovery for npm, pnpm, Yarn, and Bun repositories",
      "16 framework detectors, multi-technology metadata, and monorepo workspaces",
      "Non-following symlink and Windows junction safety guards",
    ],
    href: "/doc/quick-start",
  },
  {
    title: "Storage Intelligence",
    status: "Verified",
    items: [
      "Seven explicit storage measurements with lossless bigint JSON strings",
      "Staged quick/standard/deep duplicate file and package detection",
      "Persistent local SQLite index, snapshots, and JSON/CSV/HTML exports",
    ],
    href: "/doc/storage-analysis",
  },
  {
    title: "Safe Cleanup, Hibernation & Recovery",
    status: "Verified",
    items: [
      "Dry-run by default with Category A–F risk classification and --confirm <planId>",
      "Same-volume atomic quarantine separated from irreversible purge",
      "Secret-free hibernation manifests, locked restoration, and crash reconciliation",
    ],
    href: "/doc/cleanup",
  },
  {
    title: "Shared Dependencies & Migration",
    status: "Verified",
    items: [
      "pnpm store discovery, volume compatibility, and hard-link sharing measurement",
      "Manager-preserving orbit install/add/remove/update/outdated/why",
      "Isolated staged npm → pnpm migration with edit-conflict-safe rollback",
    ],
    href: "/doc/shared-dependencies",
  },
  {
    title: "Rust Native Engine",
    status: "In development",
    items: [
      "12 acyclic Rust crates with RAII Win32 handles and FIPS 180-4 SHA-256",
      "Versioned NDJSON IPC protocol (1.0.0) and ECO/BALANCED/PERFORMANCE profiles",
      "Native compilation pending MSVC link.exe on local Windows host",
    ],
    href: "/performance",
  },
  {
    title: "Desktop Application",
    status: "In development",
    items: [
      "4-group collapsible sidebar, 6-step onboarding, Command Palette (Ctrl+K)",
      "12-group Settings center with redacted local diagnostic export",
      "Browser preview reads real Orbit JSON reports; installers await native linker & signing",
    ],
    href: "/desktop",
  },
] as const;

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <div className="max-w-2xl space-y-3">
        <Badge variant="accent">Product Overview</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Built for developers managing dozens or hundreds of repositories
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Every feature below is labeled by its actual verified status in the Orbit repository.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {GROUPS.map((g) => (
          <Card key={g.title}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{g.title}</CardTitle>
                <Badge variant={g.status === "Verified" ? "success" : "warning"}>{g.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-[var(--orbit-fg-muted)]">
              <ul className="space-y-1.5">
                {g.items.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
              <Link
                href={g.href}
                className="inline-block font-medium text-[var(--orbit-accent)] hover:underline"
              >
                Learn more →
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Future Orbit Cloud (Planned)</CardTitle>
          <CardDescription>
            Cloud workspaces, GitHub OAuth, browser terminals, and remote builds are planned for
            Phases 08–15 and are not yet available.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
