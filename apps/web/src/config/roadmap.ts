export type RoadmapStatus =
  "Verified" | "Available" | "In development" | "Experimental" | "Planned";

export interface RoadmapItem {
  phase: string;
  title: string;
  summary: string;
  status: RoadmapStatus;
  notes: string;
}

export const ORBIT_ROADMAP: readonly RoadmapItem[] = [
  {
    phase: "Phase 01",
    title: "Foundation & Core Engine",
    summary:
      "Monorepo, iterative BFS project scanner, framework detection, CLI, web, and desktop boundaries.",
    status: "Verified",
    notes: "Core, CLI, and Web verified.",
  },
  {
    phase: "Phase 02",
    title: "Storage Intelligence & Duplicate Detection",
    summary:
      "Seven storage measurements, hard-link identity tracking, staged SHA-256 duplicates, SQLite index, exports.",
    status: "Verified",
    notes: "Read-only analysis verified.",
  },
  {
    phase: "Phase 03",
    title: "Safe Cleanup, Hibernation & Recovery",
    summary:
      "Dry-run plans, Category A–F safety classification, same-volume quarantine, journal reconciliation, wake/dev.",
    status: "Verified",
    notes: "CLI and engine verified inside isolated temp fixtures.",
  },
  {
    phase: "Phase 04",
    title: "Shared Dependency Management & Migration",
    summary:
      "pnpm store discovery, hard-link sharing proof, manager-preserving install, staged npm → pnpm migration & rollback.",
    status: "Verified",
    notes: "Verified end-to-end with real npm 11.19.0 & pnpm 12.31.0.",
  },
  {
    phase: "Phase 05",
    title: "Rust Native Performance Engine",
    summary:
      "12 acyclic Rust crates, RAII Win32 handles, FIPS 180-4 SHA-256, versioned NDJSON IPC & CLI engine flags.",
    status: "In development",
    notes: "TS/IPC/formatting verified; native Windows binary awaits MSVC link.exe.",
  },
  {
    phase: "Phase 06",
    title: "Complete Desktop Application",
    summary:
      "4-group collapsible sidebar, 6-step onboarding, Command Palette, 12-group settings, icons & Tauri packaging config.",
    status: "In development",
    notes: "Frontend verified visually; OS installers await MSVC link.exe & rustc >= 1.97.",
  },
  {
    phase: "Phase 07",
    title: "Public Website, Docs & Download Center",
    summary:
      "Single-domain orbit.lostgit.com marketing site, interactive simulator, search, blog, SEO, and release API.",
    status: "Verified",
    notes: "Static & API routes built cleanly; public deployment awaits owner authorization.",
  },
  {
    phase: "Phase 08",
    title: "Supabase Auth & Cloud Database",
    summary: "Optional user accounts, OAuth, RLS policies, device linking, and preference sync.",
    status: "Planned",
    notes: "Local tools remain usable without accounts.",
  },
  {
    phase: "Phase 09",
    title: "GitHub Integration & Releases",
    summary: "Repository connections and live GitHub Releases adapter for /api/v1/releases.",
    status: "Planned",
    notes: "Not yet implemented.",
  },
  {
    phase: "Phase 10",
    title: "Cloud Workspace Infrastructure",
    summary: "Isolated containerized workspaces strictly outside Next.js handlers.",
    status: "Planned",
    notes: "Not yet implemented.",
  },
  {
    phase: "Phase 11",
    title: "Browser IDE & Terminal",
    summary: "Web editor, remote terminal, and live development previews.",
    status: "Planned",
    notes: "Not yet implemented.",
  },
  {
    phase: "Phase 12",
    title: "Remote Builds & Distributed Caching",
    summary: "Shared remote build workers and artifact caches.",
    status: "Planned",
    notes: "Not yet implemented.",
  },
  {
    phase: "Phase 13",
    title: "Self-Hosting & Docker",
    summary: "Self-hosted deployment packages for teams.",
    status: "Planned",
    notes: "Not yet implemented.",
  },
  {
    phase: "Phase 14",
    title: "Subscriptions & Billing",
    summary: "Commercial cloud plans once approved by LostGit Solutions.",
    status: "Planned",
    notes: "No pricing finalized yet.",
  },
  {
    phase: "Phase 15",
    title: "Security Audit & Public Launch",
    summary: "External security review, signing pipeline, release engineering, and v1.0 launch.",
    status: "Planned",
    notes: "Final launch milestone.",
  },
] as const;
