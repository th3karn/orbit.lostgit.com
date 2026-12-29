import type { Metadata } from "next";
import Link from "next/link";
import { ORBIT_BRAND } from "@orbit/config";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
} from "@orbit/ui";

export const metadata: Metadata = {
  title: "Orbit CLI",
  description:
    "Command-line project discovery, storage intelligence, safe cleanup, hibernation, and npm-to-pnpm migration.",
};

export default function CliProductPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <div className="space-y-4">
        <Badge variant="success">Available from Source · v{ORBIT_BRAND.version}</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Orbit CLI</h1>
        <p className="max-w-2xl text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Runs locally via Node.js (&gt;= 20.18) and pnpm without requiring Rust compilation or a
          cloud account. Note: Orbit is not yet published as a global npm package.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="primary">
            <Link href="/doc/cli">Full CLI Reference</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/doc/installation">Installation Guide</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Run from Source Checkout</CardTitle>
          <CardDescription>Verified commands inside the Orbit monorepo</CardDescription>
        </CardHeader>
        <CardContent>
          <CodeBlock
            language="powershell"
            code={`pnpm install --frozen-lockfile\npnpm build:cli\npnpm orbit doctor\npnpm orbit scan "D:\\Projects" --depth 5\npnpm orbit engine doctor`}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Analysis &amp; Reporting</CardTitle>
            <CardDescription>
              scan, stats, analyze, duplicates, storage, deps, insights, history, report
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recovery, Sharing &amp; Engine</CardTitle>
            <CardDescription>
              clean, plan, sleep, wake, dev, recovery, protect, store, install, migrate, engine
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}
