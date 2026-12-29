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

export const metadata = {
  title: "Billing Settings",
};

export default function BillingSettingsPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing &amp; Subscription</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Manage hosted organization allowances, spending caps, renewal state, and invoices. Local
            CLI, Desktop, and self-hosting never require a billing account.
          </p>
        </div>
        <Badge variant="warning">Live Billing Disabled</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Current Plan</CardDescription>
            <CardTitle className="text-lg">Community / Local Free</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
            No active paid subscription
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Spending Cap (Overage)</CardDescription>
            <CardTitle className="text-lg">₹0.00</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
            Hard stop enabled by default
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Payment Provider</CardDescription>
            <CardTitle className="text-lg">Not Configured</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
            Razorpay Test Mode awaits sandbox keys
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">User Protection Guarantee</CardTitle>
          <CardDescription>
            Automatic overage billing is disabled by default. Failed payments or downgrades never
            delete existing projects, source files, or retained downloads.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/billing/usage">View Usage &amp; Reservations</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/billing/invoices">Invoice History</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/pricing">Compare Plans</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/doc/cloud/billing">Billing Documentation</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
