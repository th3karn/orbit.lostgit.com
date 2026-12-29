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
  title: "Invoices",
};

export default function BillingInvoicesPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoice History</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Accessible strictly to organization owners or delegated billing managers. Preview
            estimates are never disguised as official tax invoices.
          </p>
        </div>
        <Badge variant="neutral">0 Invoices</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">No Provider-Issued Invoices</CardTitle>
          <CardDescription>
            Live payment collection is disabled. When Razorpay Test Mode is connected, verified
            invoice references and downloads will appear here with integer minor-unit totals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/billing">Back to Billing</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
