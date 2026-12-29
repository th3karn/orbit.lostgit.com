import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BillingLedgerEngine,
  DeterministicTestPaymentAdapter,
  ORBIT_PLAN_CATALOG,
  RazorpayTestAdapter,
  SubscriptionCoordinator,
  byteSecondsToGibHours,
  getUtcMonthPeriod,
  integrateStorageByteSeconds,
  isCheckoutEnabledForPrice,
  splitIntervalAcrossUtcDays,
} from "@orbit/billing";

describe("Orbit Phase 14 — Billing, Metering, Razorpay & Isolation Acceptance Matrix", () => {
  it("1. Two simultaneous requests for 45 of 60 seconds: exactly one succeeds, 30s settle leaves 30s", () => {
    const engine = new BillingLedgerEngine();
    engine.setOrgQuota({
      organizationId: "org_a",
      currency: "INR",
      periodKey: "2026-12",
      resetAtIso: "2027-01-01T00:00:00.000Z",
      limits: { build_seconds: 60 },
      overageCapMinor: 0,
      overageConsentGiven: false,
    });

    const r1 = engine.reserve({
      operationId: "op_build_1",
      organizationId: "org_a",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 45,
    });
    const r2 = engine.reserve({
      operationId: "op_build_2",
      organizationId: "org_a",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 45,
    });

    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
    const denial = r1.ok ? r2 : r1;
    expect(denial.ok).toBe(false);
    if (!denial.ok) {
      expect(denial.code).toBe("QUOTA_EXCEEDED");
      expect(denial.permittedNextActions).toContain("download-existing-data");
    }

    const winnerOp = r1.ok ? "op_build_1" : "op_build_2";
    const settled = engine.settle({
      operationId: winnerOp,
      sourceEventId: "evt_build_done_1",
      actualQuantity: 30,
    });
    expect(settled.applied).toBe(true);
    expect(settled.remainingAvailable).toBe(30);
    expect(engine.getUsedQuantity("org_a", "2026-12", "build_seconds")).toBe(30);
    expect(engine.getReservedQuantity("org_a", "2026-12", "build_seconds")).toBe(0);
  });

  it("2. Twenty copies of one completion produce exactly one usage effect & no negative reservation", () => {
    const engine = new BillingLedgerEngine();
    engine.setOrgQuota({
      organizationId: "org_a",
      currency: "INR",
      periodKey: "2026-12",
      resetAtIso: "2027-01-01T00:00:00.000Z",
      limits: { build_seconds: 60 },
      overageCapMinor: 0,
      overageConsentGiven: false,
    });
    engine.reserve({
      operationId: "op_replay",
      organizationId: "org_a",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 45,
    });

    const results = Array.from({ length: 20 }, () =>
      engine.settle({
        operationId: "op_replay",
        sourceEventId: "evt_dup_20",
        actualQuantity: 30,
      }),
    );
    expect(results.filter((r) => r.applied)).toHaveLength(1);
    expect(engine.getUsedQuantity("org_a", "2026-12", "build_seconds")).toBe(30);
    expect(engine.getReservedQuantity("org_a", "2026-12", "build_seconds")).toBe(0);
    expect(engine.getLedger()).toHaveLength(1);
  });

  it("3. Full cache hit and infra failure charge zero billable build seconds and release reservation", () => {
    const engine = new BillingLedgerEngine();
    engine.setOrgQuota({
      organizationId: "org_a",
      currency: "INR",
      periodKey: "2026-12",
      resetAtIso: "2027-01-01T00:00:00.000Z",
      limits: { build_seconds: 120 },
      overageCapMinor: 0,
      overageConsentGiven: false,
    });

    engine.reserve({
      operationId: "op_hit",
      organizationId: "org_a",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 60,
    });
    const hitRes = engine.settle({
      operationId: "op_hit",
      sourceEventId: "evt_hit",
      actualQuantity: 5,
      cacheHit: true,
    });
    expect(hitRes.remainingAvailable).toBe(120);
    expect(hitRes.entry?.billable).toBe(false);

    engine.reserve({
      operationId: "op_fail",
      organizationId: "org_a",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 60,
    });
    const failRes = engine.settle({
      operationId: "op_fail",
      sourceEventId: "evt_fail",
      actualQuantity: 40,
      infraFailure: true,
    });
    expect(failRes.remainingAvailable).toBe(120);
    expect(failRes.entry?.quantity).toBe(0);
  });

  it("4. Storage byte-seconds integration: 1 GiB for 30m + 3 GiB for 30m = 2 GiB-hours", () => {
    const gib = 1024n * 1024n * 1024n;
    const totalByteSeconds = integrateStorageByteSeconds([
      { bytes: 1n * gib, durationSeconds: 1800n },
      { bytes: 3n * gib, durationSeconds: 1800n },
    ]);
    expect(byteSecondsToGibHours(totalByteSeconds)).toBe(2);
  });

  it("5. Period boundary split allocates 60s crossing midnight UTC as 30s + 30s", () => {
    const startMs = Date.UTC(2026, 11, 31, 23, 59, 30, 0);
    const endMs = Date.UTC(2027, 0, 1, 0, 0, 30, 0);
    const segments = splitIntervalAcrossUtcDays(startMs, endMs);
    expect(segments).toHaveLength(2);
    expect(segments[0]?.dayKey).toBe("2026-12-31");
    expect(segments[0]?.seconds).toBe(30);
    expect(segments[1]?.dayKey).toBe("2027-01-01");
    expect(segments[1]?.seconds).toBe(30);

    const period = getUtcMonthPeriod(startMs);
    expect(period.periodKey).toBe("2026-12");
  });

  it("6. Spending cap: with 100 minor units left, two concurrent reservations of 70 cannot both succeed", () => {
    const engine = new BillingLedgerEngine();
    engine.setOrgQuota({
      organizationId: "org_cap",
      currency: "INR",
      periodKey: "2026-12",
      resetAtIso: "2027-01-01T00:00:00.000Z",
      limits: { build_seconds: 10_000 },
      overageCapMinor: 100,
      overageConsentGiven: true,
    });

    const a = engine.reserve({
      operationId: "op_cap_1",
      organizationId: "org_cap",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 10,
      maxCostMinor: 70,
    });
    const b = engine.reserve({
      operationId: "op_cap_2",
      organizationId: "org_cap",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 10,
      maxCostMinor: 70,
    });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(false);
    if (!b.ok) {
      expect(b.code).toBe("SPENDING_CAP_EXCEEDED");
    }
  });

  it("7. Closed checkout tab, duplicate & reversed webhooks, org isolation, timeout reconciliation & forged signature", async () => {
    const adapter = new DeterministicTestPaymentAdapter("wh_secret_phase14");
    const coordinator = new SubscriptionCoordinator(adapter);

    const first = await coordinator.startCheckout({
      organizationId: "org_a",
      idempotencyKey: "idemp_org_a_pro",
      planId: "pro",
      priceVersionId: "pro-inr-monthly-v1",
      providerPlanId: "plan_test_pro",
      currency: "INR",
      amountMinor: 49900,
    });
    // Competing retry / timeout reuses pending intent instead of creating a second subscription.
    const second = await coordinator.startCheckout({
      organizationId: "org_a",
      idempotencyKey: "idemp_org_a_pro",
      planId: "pro",
      priceVersionId: "pro-inr-monthly-v1",
      providerPlanId: "plan_test_pro",
      currency: "INR",
      amountMinor: 49900,
    });
    expect(second.reused).toBe(true);
    expect(adapter.createCallCount).toBe(1);
    const subId = first.intent.providerSubscriptionId ?? "";

    // Forged webhook signature MUST be rejected.
    const body = Buffer.from(
      JSON.stringify({
        eventType: "subscription.activated",
        providerSubscriptionId: subId,
        providerPaymentId: "pay_001",
        amountMinor: 49900,
        currency: "INR",
        periodStartIso: "2026-12-01T00:00:00.000Z",
        periodEndIso: "2027-01-01T00:00:00.000Z",
        occurredAtIso: "2026-12-10T00:00:00.000Z",
      }),
    );
    expect(() =>
      adapter.verifyWebhookRaw({
        rawBody: body,
        signatureHeader: "0000forged",
        eventIdHeader: "evt_forged",
      }),
    ).toThrow("INVALID_WEBHOOK_SIGNATURE");
    expect(coordinator.getSubscription("org_a")).toBeNull();

    // Valid webhook activates org_a once (even if checkout tab closed). org_b unaffected.
    const sig = adapter.signWebhookForTest(body);
    const verified = adapter.verifyWebhookRaw({
      rawBody: body,
      signatureHeader: sig,
      eventIdHeader: "evt_act_001",
    });
    expect(coordinator.processVerifiedWebhook(verified).status).toBe("APPLIED");
    expect(coordinator.processVerifiedWebhook(verified).status).toBe("DUPLICATE");
    expect(coordinator.getPayments()).toHaveLength(1);
    expect(coordinator.getSubscription("org_a")?.accessState).toBe("active");
    expect(coordinator.getSubscription("org_b")).toBeNull();

    // Stale/reversed event arriving late MUST NOT regress newer subscription state.
    const staleBody = Buffer.from(
      JSON.stringify({
        eventType: "subscription.halted",
        providerSubscriptionId: subId,
        occurredAtIso: "2026-12-05T00:00:00.000Z",
      }),
    );
    const staleEvent = adapter.verifyWebhookRaw({
      rawBody: staleBody,
      signatureHeader: adapter.signWebhookForTest(staleBody),
      eventIdHeader: "evt_stale_002",
    });
    expect(coordinator.processVerifiedWebhook(staleEvent).status).toBe("STALE_IGNORED");
    expect(coordinator.getSubscription("org_a")?.accessState).toBe("active");

    // Scheduled cancellation preserves access through paid-through instant.
    const cancelled = coordinator.scheduleCancellation(
      "org_a",
      Date.parse("2026-12-15T00:00:00.000Z"),
    );
    expect(cancelled.accessState).toBe("scheduled_cancel");
    expect(cancelled.cancelAtPeriodEnd).toBe(true);
  });

  it("8. Razorpay Test Mode refuses live keys, verifies HMAC signatures, and hides unmapped checkout", () => {
    expect(() => new RazorpayTestAdapter({ RAZORPAY_KEY_ID: "rzp_live_blocked" })).toThrow(
      "LIVE_PAYMENTS_DISABLED",
    );

    const secret = "rzp_wh_test_secret";
    const keySecret = "rzp_key_test_secret";
    const rzp = new RazorpayTestAdapter({
      RAZORPAY_KEY_ID: "rzp_test_12345",
      RAZORPAY_KEY_SECRET: keySecret,
      RAZORPAY_WEBHOOK_SECRET: secret,
    });
    expect(rzp.configured).toBe(true);

    const checkoutSig = crypto
      .createHmac("sha256", keySecret)
      .update("pay_test_1|sub_test_1", "utf8")
      .digest("hex");
    expect(
      rzp.verifyCheckoutSignature({
        providerPaymentId: "pay_test_1",
        providerSubscriptionId: "sub_test_1",
        signature: checkoutSig,
      }),
    ).toBe(true);
    expect(
      rzp.verifyCheckoutSignature({
        providerPaymentId: "pay_test_1",
        providerSubscriptionId: "sub_test_1",
        signature: "bad",
      }),
    ).toBe(false);

    const raw = Buffer.from(
      JSON.stringify({
        event: "subscription.activated",
        created_at: 1765324800,
        payload: {
          subscription: {
            entity: { id: "sub_rzp_1", current_start: 1765324800, current_end: 1767916800 },
          },
          payment: { entity: { id: "pay_rzp_1", amount: 49900, currency: "INR" } },
        },
      }),
    );
    const whSig = crypto.createHmac("sha256", secret).update(raw).digest("hex");
    const parsed = rzp.verifyWebhookRaw({
      rawBody: raw,
      signatureHeader: whSig,
      eventIdHeader: "evt_rzp_1",
    });
    expect(parsed.providerSubscriptionId).toBe("sub_rzp_1");
    expect(parsed.amountMinor).toBe(49900);

    // Unmapped plans keep checkout disabled/hidden.
    const proPlan = ORBIT_PLAN_CATALOG.find((p) => p.planId === "pro");
    expect(proPlan?.prices.every((pr) => !isCheckoutEnabledForPrice(pr))).toBe(true);
  });

  it("9. Stale lease rejection, threshold notification dedup & dry-run reconciliation detects and fixes drift", () => {
    const engine = new BillingLedgerEngine();
    engine.setOrgQuota({
      organizationId: "org_rec",
      currency: "INR",
      periodKey: "2026-12",
      resetAtIso: "2027-01-01T00:00:00.000Z",
      limits: { build_seconds: 100 },
      overageCapMinor: 0,
      overageConsentGiven: false,
    });
    engine.reserve({
      operationId: "op_gen",
      organizationId: "org_rec",
      periodKey: "2026-12",
      resource: "build_seconds",
      quantity: 90,
      workerLeaseGeneration: 2,
    });
    expect(() =>
      engine.settle({
        operationId: "op_gen",
        sourceEventId: "evt_stale_worker",
        actualQuantity: 90,
        workerLeaseGeneration: 1,
      }),
    ).toThrow("STALE_LEASE_GENERATION");

    engine.settle({
      operationId: "op_gen",
      sourceEventId: "evt_good_worker",
      actualQuantity: 85,
      workerLeaseGeneration: 2,
    });
    // 80% threshold emitted exactly once.
    expect(engine.getNotifications()).toHaveLength(1);
    expect(engine.getNotifications()[0]?.thresholdPercent).toBe(80);

    // Deliberately inject summary drift and verify dry-run detects without mutating, then fix makes next run clean.
    engine.injectSummaryDriftForTest("org_rec", "2026-12", "build_seconds", 42);
    const dry = engine.reconcile({ dryRun: true });
    expect(dry.clean).toBe(false);
    expect(dry.findings[0]?.delta).toBe(-42);
    expect(dry.corrected).toBe(0);

    const fixed = engine.reconcile({ dryRun: false });
    expect(fixed.corrected).toBe(1);
    expect(engine.reconcile({ dryRun: true }).clean).toBe(true);
  });
});
