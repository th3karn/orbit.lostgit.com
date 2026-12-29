import Link from "next/link";
import { ORBIT_PLAN_CATALOG, formatMinorCurrency, isCheckoutEnabledForPrice } from "@orbit/billing";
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
  title: "Pricing",
};

function fmtGib(bytes: number): string {
  if (bytes === 0) return "—";
  return `${Math.round(bytes / (1024 * 1024 * 1024))} GB`;
}

function fmtMinutes(seconds: number): string {
  if (seconds === 0) return "—";
  return `${Math.round(seconds / 60).toLocaleString("en-IN")} min`;
}

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <div className="max-w-2xl space-y-3">
        <Badge variant="warning">Illustrative Test Defaults · Live Billing Disabled</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Local tools remain open source</h1>
        <p className="text-sm leading-relaxed text-[var(--orbit-fg-muted)]">
          Orbit CLI, Orbit Desktop, local dependency optimization, and self-hosting remain free
          forever with zero billing account required. Managed cloud pricing below is sourced from
          the server-owned catalog as illustrative test defaults pending infrastructure cost
          benchmarks. Checkout stays hidden until a validated payment provider plan mapping exists.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {ORBIT_PLAN_CATALOG.map((plan) => {
          const monthly = plan.prices.find((p) => p.interval === "monthly") ?? plan.prices[0];
          const checkoutOpen = monthly ? isCheckoutEnabledForPrice(monthly) : false;
          const displayPrice =
            !monthly || monthly.amountMinor === 0
              ? "Free"
              : formatMinorCurrency(monthly.amountMinor, monthly.currency);

          return (
            <Card key={plan.planId} className="flex flex-col justify-between">
              <div>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{plan.displayName}</CardTitle>
                    <Badge variant={plan.requiresBillingAccount ? "neutral" : "success"}>
                      {plan.requiresBillingAccount ? "Illustrative" : "Free Forever"}
                    </Badge>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight">{displayPrice}</span>
                    {monthly && monthly.amountMinor > 0 ? (
                      <span className="text-xs text-[var(--orbit-fg-muted)]">
                        / mo ({monthly.currency})
                      </span>
                    ) : null}
                  </div>
                  <CardDescription className="mt-2 text-xs">{plan.tagline}</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5 text-xs text-[var(--orbit-fg-muted)]">
                    <li>CLI &amp; Desktop: Unlimited</li>
                    <li>
                      Self-hosting: {plan.entitlements.selfHostingIncluded ? "Included" : "—"}
                    </li>
                    <li>Cloud storage: {fmtGib(plan.entitlements.cloudStorageBytes)}</li>
                    <li>Build time/mo: {fmtMinutes(plan.entitlements.monthlyBuildSeconds)}</li>
                    <li>Cloud workspaces: {plan.entitlements.cloudWorkspaces || "—"}</li>
                    <li>Team members: {plan.entitlements.teamMembers}</li>
                    <li>Priority builds: {plan.entitlements.priorityBuilds ? "Yes" : "—"}</li>
                    <li>Shared cloud cache: {plan.entitlements.sharedCloudCache ? "Yes" : "—"}</li>
                  </ul>
                </CardContent>
              </div>
              <CardFooter>
                {!plan.requiresBillingAccount ? (
                  <Button asChild variant="outline" className="w-full" size="sm">
                    <Link href="/doc/self-host">Self-Host Guide</Link>
                  </Button>
                ) : checkoutOpen ? (
                  <Button asChild className="w-full" size="sm">
                    <Link href="/app/settings/billing">Manage Subscription</Link>
                  </Button>
                ) : (
                  <Button asChild variant="secondary" className="w-full" size="sm">
                    <Link href="/doc/cloud/billing">Checkout Unavailable</Link>
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <p className="text-xs text-[var(--orbit-fg-muted)]">
        Catalog version: <code className="font-mono">2026-12-v1</code> · Automatic overage billing
        is disabled by default (spending cap = 0). Existing projects and source code are never
        deleted due to failed payments or downgrades.
      </p>
    </div>
  );
}
