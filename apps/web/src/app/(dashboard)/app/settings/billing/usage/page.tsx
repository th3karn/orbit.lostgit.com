import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "Billing Usage & Reservations",
};

export default function BillingUsagePage() {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usage &amp; Reservations</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Tracks UTC half-open billing periods, atomic reservations, build execution seconds
            (excluding queue time &amp; full cache hits), and logical retained storage bytes.
          </p>
        </div>
        <Badge variant="neutral">No Active Cloud Metering</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Period Resource Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--orbit-border)] text-[var(--orbit-fg-muted)]">
                  <th className="py-2 pr-4 font-medium">Resource</th>
                  <th className="py-2 pr-4 font-medium">Used</th>
                  <th className="py-2 pr-4 font-medium">Reserved</th>
                  <th className="py-2 pr-4 font-medium">Unit</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["build_seconds", "unavailable", "unavailable", "seconds", "Live worker pending"],
                  [
                    "workspace_seconds",
                    "unavailable",
                    "unavailable",
                    "seconds",
                    "Live runtime pending",
                  ],
                  ["storage_bytes", "unavailable", "unavailable", "bytes", "Live storage pending"],
                  [
                    "storage_byte_seconds",
                    "unavailable",
                    "unavailable",
                    "GiB-hours",
                    "Estimated only",
                  ],
                  ["seats", "unavailable", "unavailable", "members", "No cloud org active"],
                ].map(([resource, used, reserved, unit, status]) => (
                  <tr key={resource} className="border-b border-[var(--orbit-border)]/60">
                    <td className="py-2 pr-4 font-mono">{resource}</td>
                    <td className="py-2 pr-4">{used}</td>
                    <td className="py-2 pr-4">{reserved}</td>
                    <td className="py-2 pr-4">{unit}</td>
                    <td className="py-2 text-[var(--orbit-fg-muted)]">{status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Button asChild variant="outline" size="sm">
              <Link href="/app/settings/billing">Back to Billing</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
