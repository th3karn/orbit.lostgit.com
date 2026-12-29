import type { Metadata } from "next";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

export const metadata: Metadata = {
  title: "Orbit Desktop",
  description:
    "Local-first Tauri 2 + React desktop utility for managing JavaScript/TypeScript storage without a terminal.",
};

export default function DesktopProductPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <div className="max-w-2xl space-y-4">
        <Badge variant="warning">Frontend Verified · Installers Pending Linker &amp; Signing</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Orbit Desktop</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          A keyboard-driven Tauri 2 desktop workspace featuring a 4-group collapsible sidebar,
          6-step local onboarding, Command Palette (Ctrl+K), Light/Dark/System themes, and
          12-section settings — zero accounts or telemetry required.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="primary">
            <Link href="/download">View Download Status</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/doc/desktop">Desktop Docs</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            title: "Workspace & Projects",
            desc: "Overview metrics, search, package-manager filters, favorites, and project detail views.",
          },
          {
            title: "Storage & Recovery",
            desc: "Logical/unique/allocated modes, treemaps, history snapshots, cleanup dry-runs, and quarantine inspection.",
          },
          {
            title: "System & Shortcuts",
            desc: "Ctrl+K command palette, Ctrl+B sidebar collapse, ECO/BALANCED/PERFORMANCE profiles, and redacted diagnostic export.",
          },
        ].map((item) => (
          <Card key={item.title}>
            <CardHeader>
              <CardTitle>{item.title}</CardTitle>
              <CardDescription>{item.desc}</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
              Browser preview inspects real Orbit v1–v4 JSON exports locally with zero server
              uploads.
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
