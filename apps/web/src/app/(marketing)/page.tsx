import Link from "next/link";
import {
  ArrowRight,
  Cloud,
  Cpu,
  FolderSearch,
  GitBranch,
  HardDrive,
  Laptop,
  Layers,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { ORBIT_BRAND } from "@orbit/config";
import {
  Accordion,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  TerminalPreview,
  type AccordionItemData,
  type TerminalCommandExample,
} from "@orbit/ui";
import { StorageSavingsSimulator } from "@/components/storage-savings-simulator";
import { DependencyGraphVisual } from "@/features/landing/dependency-graph-visual";

const ILLUSTRATIVE_EXAMPLES: readonly TerminalCommandExample[] = [
  {
    id: "scan",
    label: "orbit scan",
    command: "orbit scan ~/Projects --depth 4",
    output: [
      "Orbit Scan · ~/Projects (illustrative example)",
      "┌──────────────────┬──────────────────┬─────────────────┬──────────────┬────────┬──────────────┐",
      "│ Project          │ Framework        │ Package Manager │ Dependencies │ Caches │ Status       │",
      "├──────────────────┼──────────────────┼─────────────────┼──────────────┼────────┼──────────────┤",
      "│ web-storefront   │ Next.js, React   │ pnpm            │ 642.40 MiB   │ 84 MiB │ active       │",
      "│ api-gateway      │ Express, Node.js │ npm             │ 318.10 MiB   │ 0 B    │ active       │",
      "│ legacy-admin     │ Vite, React      │ yarn            │ 0 B          │ 0 B    │ missing deps │",
      "└──────────────────┴──────────────────┴─────────────────┴──────────────┴────────┴──────────────┘",
      "Summary: 3 project(s) · 2 active · 1 missing dependencies",
    ].join("\n"),
    note: "Illustrative example output. Actual numbers depend on the repositories discovered on your machine.",
  },
  {
    id: "stats",
    label: "orbit stats",
    command: "orbit stats ~/Projects",
    output: [
      "Orbit Storage Statistics · ~/Projects (illustrative example)",
      "Total discovered projects             3",
      "Total dependency logical size         960.50 MiB",
      "Total cache logical size              84.00 MiB",
      "Unique content estimate (inode)       512.20 MiB",
      "Allocated physical storage            Unavailable via Node stat on Windows",
    ].join("\n"),
    note: "Orbit separates logical size, unique inode estimates, and physical disk blocks rather than inventing savings.",
  },
  {
    id: "doctor",
    label: "orbit doctor",
    command: "orbit doctor",
    output: [
      "Orbit Environment Diagnostics",
      "Node.js       v22.x LTS",
      "pnpm          available",
      "Hard Links    supported",
      "Inode IDs     supported (dev:ino tracking active)",
    ].join("\n"),
    note: "Inspects global runtimes and filesystem capabilities without executing project-local binaries.",
  },
];

const FAQ_ITEMS: readonly AccordionItemData[] = [
  {
    id: "faq-safe",
    title: "Does Orbit Phase 01 modify or delete any files in my projects?",
    content:
      "No. Phase 01 is strictly read-only. Commands like scan, stats, and doctor inspect manifests and directories without executing package scripts, reading .env files, or deleting dependencies.",
  },
  {
    id: "faq-physical",
    title: "Why does Windows Explorer report larger sizes than actual disk usage for pnpm?",
    content:
      "Windows Explorer counts hard-linked files once per folder entry. Orbit tracks filesystem device and inode identities via fs.lstat to compute unique content estimates, and reports allocated physical disk blocks as unavailable on Windows until native Win32 Rust APIs arrive in Phase 05.",
  },
  {
    id: "faq-account",
    title: "Do I need an Orbit Cloud account or Supabase setup to use the CLI?",
    content:
      "No. All local scanning and storage diagnostics run offline with zero authentication, accounts, or telemetry.",
  },
  {
    id: "faq-license",
    title: "What open-source license does Orbit use?",
    content:
      "The final license decision (evaluating Apache-2.0 vs AGPL-3.0) is currently pending owner confirmation prior to public repository publication.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* 1. Hero Section */}
      <section className="border-b border-[var(--orbit-border)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="flex flex-col items-start gap-6">
            <Badge variant="accent">
              v{ORBIT_BRAND.version} · Phases 01–04 CLI/Engine Verified · Phase 07 Web
            </Badge>
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
              Install once.
              <br />
              Build everywhere.
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-[var(--orbit-fg-muted)] sm:text-lg">
              Orbit is an open-source developer workspace and dependency storage platform by{" "}
              <span className="font-medium text-[var(--orbit-fg)]">{ORBIT_BRAND.organization}</span>
              . Discover local repositories, measure duplicated{" "}
              <code className="font-mono text-sm">node_modules</code> and framework caches without
              modifying files, and build toward shared local and isolated cloud workspaces.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="lg" variant="primary">
                <Link href="/doc/installation">
                  Get started
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href="/doc">Read documentation</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/app">Dashboard Shell</Link>
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[var(--orbit-fg-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--orbit-success)]" />
                Read-only local scanning in Phase 01
              </span>
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5 text-[var(--orbit-accent)]" />
                Offline-first with zero telemetry
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive Terminal Preview */}
      <section className="border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)]/30">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                Inspect your workspace before changing a single byte
              </h2>
              <p className="mt-1 text-sm text-[var(--orbit-fg-muted)]">
                Preview the implemented Phase 01 commands (`scan`, `stats`, `doctor`).
              </p>
            </div>
            <Badge variant="neutral">Illustrative Example</Badge>
          </div>
          <TerminalPreview examples={ILLUSTRATIVE_EXAMPLES} />
        </div>
      </section>

      {/* 3. Dependency Storage Problem */}
      <section id="product" className="border-b border-[var(--orbit-border)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
            <div className="space-y-4">
              <Badge variant="neutral">The Problem</Badge>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Hundreds of repositories, identical dependencies copied across projects
              </h2>
              <p className="text-sm leading-relaxed text-[var(--orbit-fg-muted)] sm:text-base">
                Every Next.js, React, Vite, and Express repository accumulates its own{" "}
                <code className="font-mono text-xs">node_modules</code>,{" "}
                <code className="font-mono text-xs">.next</code>,{" "}
                <code className="font-mono text-xs">.turbo</code>, and build artifacts. Even when
                you use <code className="font-mono text-xs">pnpm</code> hard links, standard OS file
                managers double-count shared files across directories.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <FolderSearch className="h-5 w-5 text-[var(--orbit-accent)]" />
                  <CardTitle className="mt-2">Project Discovery</CardTitle>
                  <CardDescription>
                    Detects npm, pnpm, Yarn, Bun, 15+ frameworks, and monorepo workspace roots
                    safely.
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <Layers className="h-5 w-5 text-[var(--orbit-accent)]" />
                  <CardTitle className="mt-2">Storage Analysis</CardTitle>
                  <CardDescription>
                    Tracks device and inode pairs where supported and marks unavailable OS block
                    metrics honestly.
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <ShieldCheck className="h-5 w-5 text-[var(--orbit-success)]" />
                  <CardTitle className="mt-2">Zero Side Effects</CardTitle>
                  <CardDescription>
                    Never runs package scripts, never reads .env files, and skips symlinks and
                    Windows junctions by default.
                  </CardDescription>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader>
                  <Cpu className="h-5 w-5 text-[var(--orbit-accent)]" />
                  <CardTitle className="mt-2">Rust-Ready Engine</CardTitle>
                  <CardDescription>
                    Portable TypeScript engine today with Cargo boundaries prepared for Phase 05
                    native acceleration.
                  </CardDescription>
                </CardHeader>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* 3b. Interactive Storage Savings Simulator */}
      <section id="simulator" className="border-b border-[var(--orbit-border)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <StorageSavingsSimulator />
        </div>
      </section>

      {/* 4. Shared Dependency Architecture Visualization */}
      <section className="border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)]/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 space-y-6">
          <div className="max-w-2xl space-y-2">
            <Badge variant="neutral">Architecture Preview</Badge>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Shared dependency architecture
            </h2>
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              Phase 01 inspects your repositories read-only; Phase 04 introduces pnpm-backed store
              migration and deduplication workflows.
            </p>
          </div>
          <DependencyGraphVisual />
        </div>
      </section>

      {/* 5. CLI, Desktop, and Future Cloud Overview */}
      <section className="border-b border-[var(--orbit-border)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <Badge variant="neutral">Platform Surfaces</Badge>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              CLI, Desktop, and Future Cloud Platform
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Terminal className="h-5 w-5 text-[var(--orbit-accent)]" />
                  <Badge variant="success">Available (Phase 01)</Badge>
                </div>
                <CardTitle className="mt-3">Orbit CLI</CardTitle>
                <CardDescription>
                  Cross-platform CLI supporting scan, stats, doctor, ANSI-free JSON reports, and
                  graceful cancellation.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/doc/cli"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--orbit-accent)] hover:underline"
                >
                  CLI Reference <ArrowRight className="h-3 w-3" />
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Laptop className="h-5 w-5 text-[var(--orbit-fg-muted)]" />
                  <Badge variant="warning">Foundation</Badge>
                </div>
                <CardTitle className="mt-3">Orbit Desktop</CardTitle>
                <CardDescription>
                  Tauri 2 + React workspace shell with minimal explicit capabilities and native
                  marker preview commands.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/doc/desktop"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--orbit-accent)] hover:underline"
                >
                  Desktop Status <ArrowRight className="h-3 w-3" />
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Cloud className="h-5 w-5 text-[var(--orbit-fg-muted)]" />
                  <Badge variant="neutral">Planned (Phases 08–12)</Badge>
                </div>
                <CardTitle className="mt-3">Orbit Cloud</CardTitle>
                <CardDescription>
                  Isolated remote workspaces running outside Next.js handlers with shared dependency
                  caches and preview proxies.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/doc/cloud"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--orbit-accent)] hover:underline"
                >
                  Cloud Architecture <ArrowRight className="h-3 w-3" />
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* 6. Open-Source Philosophy & Documentation CTA */}
      <section className="border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)]/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--orbit-fg-muted)]">
                <GitBranch className="h-4 w-4 text-[var(--orbit-accent)]" />
                <span>Open-Source Infrastructure · {ORBIT_BRAND.organization}</span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Local tools stay independent. Verify directly from source.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--orbit-fg-muted)]">
                Orbit&apos;s core discovery and storage analysis engines work completely offline
                without commercial hosting, subscriptions, or hidden network calls.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button asChild variant="primary">
                  <Link href="/doc/quick-start">Quick Start</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/doc/architecture">Architecture Decisions</Link>
                </Button>
              </div>
            </div>

            <CodeBlock
              title="Verify locally from source"
              language="powershell"
              code={`pnpm install\npnpm build:cli\npnpm orbit doctor\npnpm orbit scan "."`}
            />
          </div>
        </div>
      </section>

      {/* 7. FAQ Section */}
      <section className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="neutral">FAQ</Badge>
          <h2 className="text-2xl font-semibold tracking-tight">Frequently Asked Questions</h2>
        </div>
        <Accordion items={FAQ_ITEMS} />
      </section>
    </div>
  );
}
