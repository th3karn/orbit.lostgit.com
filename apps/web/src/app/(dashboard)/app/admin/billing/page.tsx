import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "Billing Administration — Orbit",
};

export default function BillingAdminPage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing Administration</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Platform-finance view protected independently by{" "}
            <code className="font-mono">public.am_i_platform_finance_admin()</code>. Test
            transactions are excluded from production revenue metrics, and currencies stay strictly
            separate.
          </p>
        </div>
        <Badge variant="warning">Live Collection Disabled</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Collected Revenue (INR)", "unavailable"],
          ["Collected Revenue (USD)", "unavailable"],
          ["Active Subscriptions", "unavailable"],
          ["Sync Failures / Refunds", "unavailable"],
        ].map(([label, val]) => (
          <Card key={label}>
            <CardHeader className="pb-2">
              <CardDescription>{label}</CardDescription>
              <CardTitle className="font-mono text-lg">{val}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reconciliation CLI</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          Run <code className="font-mono">pnpm billing:reconcile -- --dry-run</code> to inspect
          usage summary integrity without mutating ledger records. Live PostgreSQL queries require
          configured Supabase credentials.
        </CardContent>
      </Card>
    </div>
  );
}
