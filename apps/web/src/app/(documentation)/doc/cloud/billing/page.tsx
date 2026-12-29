import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Cloud Billing & Metering",
};

export default function DocCloudBillingPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Cloud Billing &amp; Metering</h1>
        <Badge variant="warning">Test Mode Only · Live Charges Disabled</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Orbit CLI, Orbit Desktop, local dependency reuse, and self-hosted deployments remain free
        forever with no billing account or payment SDK initialization. Managed cloud billing applies
        only to hosted organizations using remote compute, builds, or persistent cloud storage.
      </p>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong>Billable build seconds:</strong> Queue time, full cache hits, infrastructure
          failures, and duplicate completion events are excluded.
        </li>
        <li>
          <strong>Atomic reservations:</strong> Concurrent requests lock against remaining quota and
          spending cap (default <code>0</code> minor units — hard stop, zero surprise overages).
        </li>
        <li>
          <strong>Storage protection:</strong> Downgrades or failed payments block new writes while
          keeping existing projects, downloads, and exports intact.
        </li>
        <li>
          <strong>Razorpay Test Mode:</strong> Refuses <code>rzp_live_</code> keys. Webhooks verify{" "}
          <code>x-razorpay-signature</code> over exact raw bytes with{" "}
          <code>x-razorpay-event-id</code> deduplication.
        </li>
      </ul>
      <CodeBlock
        title="Verify Billing Engine & Reconciliation"
        language="bash"
        code={`pnpm check:billing
pnpm billing:reconcile -- --dry-run
pnpm billing:reconcile -- --simulate-drift --apply`}
      />
    </article>
  );
}
