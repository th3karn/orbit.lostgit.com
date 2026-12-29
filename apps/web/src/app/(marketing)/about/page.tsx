import Link from "next/link";
import { ORBIT_BRAND } from "@orbit/config";
import { Badge, Button, Card, CardHeader, CardTitle, CardDescription } from "@orbit/ui";

export const metadata = {
  title: "About",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 space-y-8">
      <div className="space-y-3">
        <Badge variant="neutral">{ORBIT_BRAND.organization}</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">About Orbit</h1>
        <p className="text-sm sm:text-base text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit started from a practical pain point faced by JavaScript, Next.js, and MERN
          developers: maintaining dozens or hundreds of production and client repositories consumes
          massive local disk space through duplicated dependency trees and orphaned build caches.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Engineering Honesty</CardTitle>
            <CardDescription>
              Orbit never claims fabricated storage savings or physical disk metrics when an OS API
              does not expose them. Logical, unique, and physical measurements are always separated.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Local-First & Privacy-Preserving</CardTitle>
            <CardDescription>
              All Phase 1 scanning operates strictly offline inside user-selected roots without
              reading .env files, executing package scripts, or sending project metadata to any
              server.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <div className="flex gap-3">
        <Button asChild variant="primary">
          <Link href="/doc/architecture">Read Architecture Overview</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/doc">Browse Docs</Link>
        </Button>
      </div>
    </div>
  );
}
