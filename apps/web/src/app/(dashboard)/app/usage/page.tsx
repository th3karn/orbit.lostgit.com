import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "Resource Usage Metering",
};

export default function CloudUsagePage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cloud Resource Usage</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Evidence-based metering distinguishing requested, reserved, allocated, and measured
            consumption. Unavailable measurements are never reported as zero.
          </p>
        </div>
        <Badge variant="warning">Unavailable (No Live Runtime)</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Measured CPU Usage</CardDescription>
            <CardTitle className="font-mono text-xl">unavailable</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Measured Memory Usage</CardDescription>
            <CardTitle className="font-mono text-xl">unavailable</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Persistent Volume Usage</CardDescription>
            <CardTitle className="font-mono text-xl">unavailable</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Billing Separation</CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
          Phase 10 collects operational usage samples only. No invoices or monetary charges are
          calculated before Phase 14.
        </CardContent>
      </Card>
    </div>
  );
}
