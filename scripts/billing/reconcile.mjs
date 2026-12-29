#!/usr/bin/env node
/**
 * Orbit Billing Reconciliation CLI (read-only --dry-run by default).
 * Recomputes usage period totals from the append-only ledger, detects summary drift,
 * and applies audited corrections only when --apply is explicitly passed.
 */
import { BillingLedgerEngine } from "../../packages/billing/dist/index.js";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const simulateDrift = args.includes("--simulate-drift");

const engine = new BillingLedgerEngine();
engine.setOrgQuota({
  organizationId: "org_fixture_demo",
  currency: "INR",
  periodKey: "2026-12",
  resetAtIso: "2027-01-01T00:00:00.000Z",
  limits: { build_seconds: 6000 },
  overageCapMinor: 0,
  overageConsentGiven: false,
});

engine.reserve({
  operationId: "op_reconcile_demo",
  organizationId: "org_fixture_demo",
  periodKey: "2026-12",
  resource: "build_seconds",
  quantity: 120,
});
engine.settle({
  operationId: "op_reconcile_demo",
  sourceEventId: "evt_reconcile_demo",
  actualQuantity: 90,
});

if (simulateDrift) {
  engine.injectSummaryDriftForTest("org_fixture_demo", "2026-12", "build_seconds", 30);
}

const report = engine.reconcile({ dryRun: !apply });
process.stdout.write(
  `${JSON.stringify(
    {
      mode: apply ? "apply" : "dry-run",
      scope: "local-fixture-only (live PostgreSQL requires SUPABASE_* + docker/psql)",
      clean: report.clean,
      findings: report.findings,
      corrected: report.corrected,
    },
    null,
    2,
  )}\n`,
);
if (!report.clean && !apply) {
  process.exitCode = 1;
}
