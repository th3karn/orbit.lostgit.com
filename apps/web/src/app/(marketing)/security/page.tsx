import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Security",
  description:
    "Read-only defaults, non-following symlink containment, trusted global executable resolution, and secret protection.",
};

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <Badge variant="success">Security Boundaries</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Security &amp; Local Safeguards
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          An external third-party security audit has not yet been performed; Phase 15 tracks formal
          pre-launch security verification.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--orbit-success)]" />
            <CardTitle>Enforced Product Safeguards</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            • Read-only scanning and dry-run defaults; mutations require explicit{" "}
            <code>--confirm &lt;planId&gt;</code>.
          </p>
          <p>
            • Non-following <code>lstat</code> ancestor containment checks block symlink and Windows
            junction escapes.
          </p>
          <p>
            • Never reads <code>.env*</code> contents into manifests, reports, or migration staging
            directories.
          </p>
          <p>
            • Disables untrusted lifecycle scripts and hooks by default (
            <code>--ignore-scripts</code>, <code>--ignore-pnpmfile</code>).
          </p>
          <p>
            • Resolves trusted global package manager binaries with <code>shell: false</code> and
            redacts credential output.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
