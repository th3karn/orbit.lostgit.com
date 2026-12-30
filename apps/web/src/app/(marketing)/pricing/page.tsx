import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

export const metadata = {
  title: "Pricing — Free Local-First Beta",
};

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-14 sm:px-6">
      <div className="max-w-2xl space-y-3">
        <Badge variant="success">Free for Everyone · No Account Required</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Local tools remain open source</h1>
        <p className="text-sm leading-relaxed text-[var(--orbit-fg-muted)]">
          Orbit is launching as a free, local-first developer tool. Discover your projects, identify
          duplicate dependencies, generate redacted JSON reports, and inspect them in your browser —
          no sign-in, no credit card, and your projects stay on your computer.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg">Orbit Free (Local-First)</CardTitle>
                <Badge variant="success">Available Now</Badge>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-3xl font-semibold tracking-tight">Free</span>
                <span className="text-xs text-[var(--orbit-fg-muted)]">/ forever</span>
              </div>
              <CardDescription className="mt-2 text-xs">
                Everything needed to analyze node_modules storage locally with zero cloud
                dependency.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
                <li>• Unlimited local project scanning (CLI)</li>
                <li>• Duplicate file &amp; package content detection</li>
                <li>• Shared pnpm store &amp; hard-link analysis</li>
                <li>• Formula-safe CSV, HTML &amp; redacted JSON reports</li>
                <li>• Browser-local Storage Intelligence viewer</li>
                <li>• Zero account registration or telemetry</li>
              </ul>
            </CardContent>
          </div>
          <CardFooter className="flex gap-2">
            <Button asChild variant="primary" className="flex-1" size="sm">
              <Link href="/doc/installation">Get Started</Link>
            </Button>
            <Button asChild variant="outline" className="flex-1" size="sm">
              <Link href="/app/storage">Open Storage Viewer</Link>
            </Button>
          </CardFooter>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg">Managed Cloud (Future)</CardTitle>
                <Badge variant="neutral">Postponed</Badge>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-3xl font-semibold tracking-tight">Disabled</span>
              </div>
              <CardDescription className="mt-2 text-xs">
                Hosted workspaces, remote builds, and team billing are deferred while we focus on
                solving local storage optimization first.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
                <li>• No payments or subscriptions are active</li>
                <li>• Billing code stays preserved in the repository for future evaluation</li>
                <li>• Pricing will only be published after real compute benchmarks</li>
              </ul>
            </CardContent>
          </div>
          <CardFooter>
            <Button asChild variant="secondary" className="w-full" size="sm">
              <Link href="/roadmap">View Roadmap</Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
