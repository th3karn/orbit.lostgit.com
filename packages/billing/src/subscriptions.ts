import crypto from "node:crypto";
import type { PlanTier } from "./catalog.js";
import type {
  CheckoutIntentRecord,
  PaymentProviderAdapter,
  VerifiedWebhookEvent,
} from "./providers.js";

export type OrbitAccessState =
  "pending" | "active" | "past_due" | "grace" | "scheduled_cancel" | "expired" | "recovered";

export interface OrgSubscriptionRecord {
  readonly organizationId: string;
  readonly planId: PlanTier;
  readonly priceVersionId: string;
  readonly providerSubscriptionId: string | null;
  readonly accessState: OrbitAccessState;
  readonly currentPeriodStartIso: string;
  readonly currentPeriodEndIso: string;
  readonly cancelAtPeriodEnd: boolean;
  readonly updatedAtMs: number;
}

export interface PaymentReceiptRecord {
  readonly providerPaymentId: string;
  readonly organizationId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly environment: "test" | "sandbox";
  readonly recordedAtIso: string;
}

/**
 * Durable subscription & webhook state coordinator.
 * Enforces:
 * - One active/pending checkout intent per org (reconciles timeouts instead of creating duplicate subs).
 * - Closed-tab activation: verified webhook activates the exact org once.
 * - Forged/invalid webhooks & duplicate/reversed events never regress a newer paid period.
 * - Separate payment uniqueness prevents duplicate payment receipts.
 */
export class SubscriptionCoordinator {
  private readonly subscriptions = new Map<string, OrgSubscriptionRecord>();
  private readonly intentsByOrg = new Map<string, CheckoutIntentRecord>();
  private readonly orgByProviderSub = new Map<string, string>();
  private readonly inboxProcessed = new Set<string>();
  private readonly paymentsById = new Map<string, PaymentReceiptRecord>();

  constructor(private readonly provider: PaymentProviderAdapter) {}

  getSubscription(organizationId: string): OrgSubscriptionRecord | null {
    return this.subscriptions.get(organizationId) ?? null;
  }

  getPayments(): readonly PaymentReceiptRecord[] {
    return [...this.paymentsById.values()];
  }

  async startCheckout(params: {
    readonly organizationId: string;
    readonly idempotencyKey: string;
    readonly planId: PlanTier;
    readonly priceVersionId: string;
    readonly providerPlanId: string;
    readonly currency: string;
    readonly amountMinor: number;
  }): Promise<{ readonly intent: CheckoutIntentRecord; readonly reused: boolean }> {
    const existing = this.intentsByOrg.get(params.organizationId);
    if (existing && existing.status === "PENDING") {
      // Reconcile existing intent before ever creating a second subscription.
      return { intent: existing, reused: true };
    }
    const { providerSubscriptionId } = await this.provider.createSubscriptionCheckout({
      organizationId: params.organizationId,
      idempotencyKey: params.idempotencyKey,
      providerPlanId: params.providerPlanId,
    });
    const intent: CheckoutIntentRecord = {
      intentId: `chk_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      idempotencyKey: params.idempotencyKey,
      organizationId: params.organizationId,
      planId: params.planId,
      priceVersionId: params.priceVersionId,
      currency: params.currency,
      amountMinor: params.amountMinor,
      provider: this.provider.name,
      providerSubscriptionId,
      status: "PENDING",
      createdAtIso: new Date().toISOString(),
    };
    this.intentsByOrg.set(params.organizationId, intent);
    this.orgByProviderSub.set(providerSubscriptionId, params.organizationId);
    return { intent, reused: false };
  }

  /**
   * Processes a verified webhook event idempotently.
   * Rejects duplicate deliveries and refuses to regress a newer period from out-of-order events.
   */
  processVerifiedWebhook(event: VerifiedWebhookEvent): {
    readonly status: "APPLIED" | "DUPLICATE" | "STALE_IGNORED" | "UNKNOWN_SUBSCRIPTION";
  } {
    const inboxKey = `${event.provider}:${event.environment}:${event.eventId}`;
    if (this.inboxProcessed.has(inboxKey)) {
      return { status: "DUPLICATE" };
    }
    this.inboxProcessed.add(inboxKey);

    const subId = event.providerSubscriptionId;
    if (!subId) {
      return { status: "UNKNOWN_SUBSCRIPTION" };
    }
    const orgId = this.orgByProviderSub.get(subId);
    if (!orgId) {
      return { status: "UNKNOWN_SUBSCRIPTION" };
    }

    const intent = this.intentsByOrg.get(orgId);
    const current = this.subscriptions.get(orgId);
    const eventTimeMs = Date.parse(event.occurredAtIso);

    // Prevent stale/out-of-order event from regressing a newer subscription state.
    if (current && eventTimeMs < current.updatedAtMs) {
      return { status: "STALE_IGNORED" };
    }

    if (
      event.eventType === "subscription.activated" ||
      event.eventType === "subscription.charged"
    ) {
      if (event.providerPaymentId && event.amountMinor !== null && event.currency) {
        if (!this.paymentsById.has(event.providerPaymentId)) {
          this.paymentsById.set(event.providerPaymentId, {
            providerPaymentId: event.providerPaymentId,
            organizationId: orgId,
            amountMinor: event.amountMinor,
            currency: event.currency,
            environment: event.environment,
            recordedAtIso: new Date().toISOString(),
          });
        }
      }
      const nextSub: OrgSubscriptionRecord = {
        organizationId: orgId,
        planId: intent?.planId ?? current?.planId ?? "pro",
        priceVersionId: intent?.priceVersionId ?? current?.priceVersionId ?? "pro-inr-monthly-v1",
        providerSubscriptionId: subId,
        accessState: current?.accessState === "past_due" ? "recovered" : "active",
        currentPeriodStartIso:
          event.periodStartIso ?? current?.currentPeriodStartIso ?? event.occurredAtIso,
        currentPeriodEndIso:
          event.periodEndIso ?? current?.currentPeriodEndIso ?? event.occurredAtIso,
        cancelAtPeriodEnd: false,
        updatedAtMs: eventTimeMs,
      };
      this.subscriptions.set(orgId, nextSub);
      if (intent) {
        this.intentsByOrg.set(orgId, { ...intent, status: "VERIFIED" });
      }
      return { status: "APPLIED" };
    }

    if (event.eventType === "subscription.pending" || event.eventType === "subscription.halted") {
      if (current) {
        this.subscriptions.set(orgId, {
          ...current,
          accessState: event.eventType === "subscription.halted" ? "expired" : "grace",
          updatedAtMs: eventTimeMs,
        });
        return { status: "APPLIED" };
      }
    }

    if (event.eventType === "subscription.cancelled" && current) {
      this.subscriptions.set(orgId, {
        ...current,
        accessState: "scheduled_cancel",
        cancelAtPeriodEnd: true,
        updatedAtMs: eventTimeMs,
      });
      return { status: "APPLIED" };
    }

    return { status: "STALE_IGNORED" };
  }

  /**
   * Preserves access through paid-through instant on scheduled cancellation.
   */
  scheduleCancellation(organizationId: string, nowMs = Date.now()): OrgSubscriptionRecord {
    const sub = this.subscriptions.get(organizationId);
    if (!sub) {
      throw new Error(`No subscription found for ${organizationId}.`);
    }
    const updated: OrgSubscriptionRecord = {
      ...sub,
      accessState: "scheduled_cancel",
      cancelAtPeriodEnd: true,
      updatedAtMs: nowMs,
    };
    this.subscriptions.set(organizationId, updated);
    return updated;
  }

  /**
   * Reconciles a pending checkout after a network timeout or closed browser tab.
   */
  async reconcilePendingCheckout(organizationId: string): Promise<OrgSubscriptionRecord | null> {
    const intent = this.intentsByOrg.get(organizationId);
    if (!intent || !intent.providerSubscriptionId) return null;
    const remote = await this.provider.fetchSubscriptionState(intent.providerSubscriptionId);
    if (remote.status === "active") {
      const next: OrgSubscriptionRecord = {
        organizationId,
        planId: intent.planId,
        priceVersionId: intent.priceVersionId,
        providerSubscriptionId: intent.providerSubscriptionId,
        accessState: "active",
        currentPeriodStartIso: remote.periodStartIso ?? new Date().toISOString(),
        currentPeriodEndIso: remote.periodEndIso ?? new Date().toISOString(),
        cancelAtPeriodEnd: false,
        updatedAtMs: Date.now(),
      };
      this.subscriptions.set(organizationId, next);
      this.intentsByOrg.set(organizationId, { ...intent, status: "VERIFIED" });
      return next;
    }
    return this.subscriptions.get(organizationId) ?? null;
  }
}
