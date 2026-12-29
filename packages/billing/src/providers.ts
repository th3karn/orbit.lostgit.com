import crypto from "node:crypto";
import type { PlanTier } from "./catalog.js";

export type ProviderName = "razorpay-test" | "deterministic-test";

export interface CheckoutIntentRecord {
  readonly intentId: string;
  readonly idempotencyKey: string;
  readonly organizationId: string;
  readonly planId: PlanTier;
  readonly priceVersionId: string;
  readonly currency: string;
  readonly amountMinor: number;
  readonly provider: ProviderName;
  readonly providerSubscriptionId: string | null;
  readonly status: "PENDING" | "VERIFIED" | "FAILED" | "CANCELLED";
  readonly createdAtIso: string;
}

export interface VerifiedWebhookEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly provider: ProviderName;
  readonly environment: "test" | "sandbox";
  readonly providerSubscriptionId: string | null;
  readonly providerPaymentId: string | null;
  readonly amountMinor: number | null;
  readonly currency: string | null;
  readonly periodStartIso: string | null;
  readonly periodEndIso: string | null;
  readonly occurredAtIso: string;
}

export interface PaymentProviderAdapter {
  readonly name: ProviderName;
  readonly environment: "test" | "sandbox";
  createSubscriptionCheckout(params: {
    readonly organizationId: string;
    readonly idempotencyKey: string;
    readonly providerPlanId: string;
  }): Promise<{ readonly providerSubscriptionId: string }>;
  verifyCheckoutSignature(params: {
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string;
    readonly signature: string;
  }): boolean;
  verifyWebhookRaw(params: {
    readonly rawBody: Buffer;
    readonly signatureHeader: string;
    readonly eventIdHeader: string;
  }): VerifiedWebhookEvent;
  fetchSubscriptionState(providerSubscriptionId: string): Promise<{
    readonly status: "created" | "active" | "pending" | "halted" | "cancelled" | "expired";
    readonly periodStartIso: string | null;
    readonly periodEndIso: string | null;
  }>;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bufB = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (bufA.byteLength !== bufB.byteLength) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Razorpay Subscriptions Test Mode adapter.
 * Implements documented HMAC-SHA256 verification for checkout & webhooks.
 * Refuses live-mode keys to guarantee zero accidental real charges in Phase 14.
 */
export class RazorpayTestAdapter implements PaymentProviderAdapter {
  readonly name = "razorpay-test" as const;
  readonly environment = "sandbox" as const;
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  readonly configured: boolean;

  constructor(env: Readonly<Record<string, string | undefined>>) {
    this.keyId = env["RAZORPAY_KEY_ID"]?.trim() ?? "";
    this.keySecret = env["RAZORPAY_KEY_SECRET"]?.trim() ?? "";
    this.webhookSecret = env["RAZORPAY_WEBHOOK_SECRET"]?.trim() ?? "";
    if (this.keyId.startsWith("rzp_live_")) {
      throw new Error(
        "LIVE_PAYMENTS_DISABLED: Razorpay live keys are refused in Phase 14. Use rzp_test_ keys only.",
      );
    }
    this.configured = Boolean(this.keyId && this.keySecret && this.webhookSecret);
  }

  private assertConfigured(): void {
    if (!this.configured) {
      throw new Error(
        "RAZORPAY_NOT_CONFIGURED: RAZORPAY_KEY_ID, KEY_SECRET, and WEBHOOK_SECRET required.",
      );
    }
  }

  verifyCheckoutSignature(params: {
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string;
    readonly signature: string;
  }): boolean {
    if (!this.keySecret) return false;
    const expected = crypto
      .createHmac("sha256", this.keySecret)
      .update(`${params.providerPaymentId}|${params.providerSubscriptionId}`, "utf8")
      .digest("hex");
    return timingSafeHexEqual(expected, params.signature);
  }

  verifyWebhookRaw(params: {
    readonly rawBody: Buffer;
    readonly signatureHeader: string;
    readonly eventIdHeader: string;
  }): VerifiedWebhookEvent {
    if (!this.webhookSecret) {
      throw new Error("WEBHOOK_SECRET_MISSING: RAZORPAY_WEBHOOK_SECRET is not configured.");
    }
    if (params.rawBody.byteLength > 256 * 1024) {
      throw new Error("WEBHOOK_PAYLOAD_TOO_LARGE: Exceeds 256 KiB safety limit.");
    }
    if (!params.eventIdHeader.trim()) {
      throw new Error("MISSING_EVENT_ID: x-razorpay-event-id header is required.");
    }
    const expected = crypto
      .createHmac("sha256", this.webhookSecret)
      .update(params.rawBody)
      .digest("hex");
    if (!timingSafeHexEqual(expected, params.signatureHeader)) {
      throw new Error("INVALID_WEBHOOK_SIGNATURE: HMAC-SHA256 verification failed.");
    }

    const parsed = JSON.parse(params.rawBody.toString("utf8")) as {
      event?: string;
      created_at?: number;
      payload?: {
        subscription?: {
          entity?: {
            id?: string;
            current_start?: number;
            current_end?: number;
          };
        };
        payment?: {
          entity?: {
            id?: string;
            amount?: number;
            currency?: string;
          };
        };
      };
    };

    const sub = parsed.payload?.subscription?.entity;
    const pay = parsed.payload?.payment?.entity;

    return {
      eventId: params.eventIdHeader.trim(),
      eventType: parsed.event ?? "unknown",
      provider: this.name,
      environment: this.environment,
      providerSubscriptionId: sub?.id ?? null,
      providerPaymentId: pay?.id ?? null,
      amountMinor: typeof pay?.amount === "number" ? pay.amount : null,
      currency: typeof pay?.currency === "string" ? pay.currency : null,
      periodStartIso: sub?.current_start ? new Date(sub.current_start * 1000).toISOString() : null,
      periodEndIso: sub?.current_end ? new Date(sub.current_end * 1000).toISOString() : null,
      occurredAtIso: parsed.created_at
        ? new Date(parsed.created_at * 1000).toISOString()
        : new Date().toISOString(),
    };
  }

  async createSubscriptionCheckout(): Promise<{ readonly providerSubscriptionId: string }> {
    this.assertConfigured();
    throw new Error(
      "SANDBOX_NETWORK_REQUIRED: Live Razorpay Test Mode API calls require configured rzp_test_ keys and approved outbound egress.",
    );
  }

  async fetchSubscriptionState(): Promise<{
    readonly status: "created" | "active" | "pending" | "halted" | "cancelled" | "expired";
    readonly periodStartIso: string | null;
    readonly periodEndIso: string | null;
  }> {
    this.assertConfigured();
    throw new Error(
      "SANDBOX_NETWORK_REQUIRED: Live Razorpay API retrieval requires rzp_test_ credentials.",
    );
  }
}

/**
 * Deterministic CI test adapter.
 * Strictly REFUSES to execute when NODE_ENV === "production".
 */
export class DeterministicTestPaymentAdapter implements PaymentProviderAdapter {
  readonly name = "deterministic-test" as const;
  readonly environment = "test" as const;
  private readonly webhookSecret: string;
  private readonly createdByIdemp = new Map<string, string>();
  private readonly stateBySub = new Map<
    string,
    {
      status: "created" | "active" | "pending" | "halted" | "cancelled" | "expired";
      periodStartIso: string | null;
      periodEndIso: string | null;
    }
  >();
  createCallCount = 0;

  constructor(webhookSecret = "test_webhook_secret_only") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "FORBIDDEN_IN_PRODUCTION: DeterministicTestPaymentAdapter cannot grant entitlements in production.",
      );
    }
    this.webhookSecret = webhookSecret;
  }

  signWebhookForTest(rawBody: Buffer): string {
    return crypto.createHmac("sha256", this.webhookSecret).update(rawBody).digest("hex");
  }

  signCheckoutForTest(paymentId: string, subscriptionId: string): string {
    return crypto
      .createHmac("sha256", this.webhookSecret)
      .update(`${paymentId}|${subscriptionId}`, "utf8")
      .digest("hex");
  }

  async createSubscriptionCheckout(params: {
    readonly organizationId: string;
    readonly idempotencyKey: string;
    readonly providerPlanId: string;
  }): Promise<{ readonly providerSubscriptionId: string }> {
    const existing = this.createdByIdemp.get(params.idempotencyKey);
    if (existing) {
      return { providerSubscriptionId: existing };
    }
    this.createCallCount += 1;
    const subId = `sub_test_${crypto.createHash("sha256").update(params.idempotencyKey).digest("hex").slice(0, 12)}`;
    this.createdByIdemp.set(params.idempotencyKey, subId);
    this.stateBySub.set(subId, { status: "created", periodStartIso: null, periodEndIso: null });
    return { providerSubscriptionId: subId };
  }

  setRemoteSubscriptionStateForTest(
    subId: string,
    state: {
      status: "created" | "active" | "pending" | "halted" | "cancelled" | "expired";
      periodStartIso: string | null;
      periodEndIso: string | null;
    },
  ): void {
    this.stateBySub.set(subId, state);
  }

  verifyCheckoutSignature(params: {
    readonly providerPaymentId: string;
    readonly providerSubscriptionId: string;
    readonly signature: string;
  }): boolean {
    const expected = this.signCheckoutForTest(
      params.providerPaymentId,
      params.providerSubscriptionId,
    );
    return timingSafeHexEqual(expected, params.signature);
  }

  verifyWebhookRaw(params: {
    readonly rawBody: Buffer;
    readonly signatureHeader: string;
    readonly eventIdHeader: string;
  }): VerifiedWebhookEvent {
    const expected = this.signWebhookForTest(params.rawBody);
    if (!timingSafeHexEqual(expected, params.signatureHeader)) {
      throw new Error("INVALID_WEBHOOK_SIGNATURE: HMAC-SHA256 verification failed.");
    }
    const parsed = JSON.parse(params.rawBody.toString("utf8")) as {
      eventType?: string;
      providerSubscriptionId?: string;
      providerPaymentId?: string;
      amountMinor?: number;
      currency?: string;
      periodStartIso?: string;
      periodEndIso?: string;
      occurredAtIso?: string;
    };
    return {
      eventId: params.eventIdHeader,
      eventType: parsed.eventType ?? "unknown",
      provider: this.name,
      environment: this.environment,
      providerSubscriptionId: parsed.providerSubscriptionId ?? null,
      providerPaymentId: parsed.providerPaymentId ?? null,
      amountMinor: parsed.amountMinor ?? null,
      currency: parsed.currency ?? null,
      periodStartIso: parsed.periodStartIso ?? null,
      periodEndIso: parsed.periodEndIso ?? null,
      occurredAtIso: parsed.occurredAtIso ?? new Date().toISOString(),
    };
  }

  async fetchSubscriptionState(providerSubscriptionId: string) {
    return (
      this.stateBySub.get(providerSubscriptionId) ?? {
        status: "created" as const,
        periodStartIso: null,
        periodEndIso: null,
      }
    );
  }
}
