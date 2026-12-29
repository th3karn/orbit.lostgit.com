import { z } from "zod";

export const PLAN_TIERS = ["community", "cloud-free", "pro", "team"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const BILLING_INTERVALS = ["monthly", "annual"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const CURRENCY_CODES = ["INR", "USD"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const METERED_RESOURCES = [
  "build_seconds",
  "workspace_seconds",
  "storage_bytes",
  "storage_byte_seconds",
  "seats",
] as const;
export type MeteredResource = (typeof METERED_RESOURCES)[number];

export const PlanPriceSchema = z.object({
  priceVersionId: z.string().min(1),
  currency: z.enum(CURRENCY_CODES),
  interval: z.enum(BILLING_INTERVALS),
  /** Integer minor currency units (e.g., paise for INR, cents for USD). Never floats. */
  amountMinor: z.number().int().min(0),
  provider: z.enum(["none", "razorpay-test", "deterministic-test"]),
  environment: z.enum(["test", "sandbox", "live"]),
  providerPlanId: z.string().min(1).nullable(),
  illustrativeOnly: z.boolean(),
});
export type PlanPrice = z.infer<typeof PlanPriceSchema>;

export const PlanEntitlementsSchema = z.object({
  cloudStorageBytes: z.number().int().min(0),
  monthlyBuildSeconds: z.number().int().min(0),
  cloudWorkspaces: z.number().int().min(0),
  teamMembers: z.number().int().min(1),
  priorityBuilds: z.boolean(),
  sharedCloudCache: z.boolean(),
  selfHostingIncluded: z.boolean(),
  localCliUnlimited: z.boolean(),
  localDesktopUnlimited: z.boolean(),
});
export type PlanEntitlements = z.infer<typeof PlanEntitlementsSchema>;

export const PlanDefinitionSchema = z.object({
  planId: z.enum(PLAN_TIERS),
  version: z.string().min(1),
  displayName: z.string().min(1),
  tagline: z.string().min(1),
  requiresBillingAccount: z.boolean(),
  /** True while prices & allowances remain unapproved test defaults. */
  illustrativeTestDefault: z.boolean(),
  gracePeriodDays: z.number().int().min(0),
  trialDays: z.number().int().min(0),
  entitlements: PlanEntitlementsSchema,
  prices: z.array(PlanPriceSchema),
});
export type PlanDefinition = z.infer<typeof PlanDefinitionSchema>;

const GIB = 1024 * 1024 * 1024;

/**
 * Single server-owned, versioned plan catalog.
 * Commercial prices are strictly illustrative test defaults until profitability benchmarks are approved.
 * Live collection is disabled across all plans.
 */
export const ORBIT_PLAN_CATALOG: readonly PlanDefinition[] = [
  {
    planId: "community",
    version: "2026-12-v1",
    displayName: "Community (Local & Self-Hosted)",
    tagline: "Free forever on your own hardware with zero billing account required.",
    requiresBillingAccount: false,
    illustrativeTestDefault: false,
    gracePeriodDays: 0,
    trialDays: 0,
    entitlements: {
      cloudStorageBytes: 0,
      monthlyBuildSeconds: 0,
      cloudWorkspaces: 0,
      teamMembers: 1,
      priorityBuilds: false,
      sharedCloudCache: false,
      selfHostingIncluded: true,
      localCliUnlimited: true,
      localDesktopUnlimited: true,
    },
    prices: [
      {
        priceVersionId: "community-inr-monthly-v1",
        currency: "INR",
        interval: "monthly",
        amountMinor: 0,
        provider: "none",
        environment: "test",
        providerPlanId: null,
        illustrativeOnly: false,
      },
    ],
  },
  {
    planId: "cloud-free",
    version: "2026-12-v1",
    displayName: "Cloud Free",
    tagline: "Try managed cloud builds and storage with hard-stop included quotas.",
    requiresBillingAccount: true,
    illustrativeTestDefault: true,
    gracePeriodDays: 0,
    trialDays: 0,
    entitlements: {
      cloudStorageBytes: 1 * GIB,
      monthlyBuildSeconds: 100 * 60,
      cloudWorkspaces: 1,
      teamMembers: 1,
      priorityBuilds: false,
      sharedCloudCache: false,
      selfHostingIncluded: true,
      localCliUnlimited: true,
      localDesktopUnlimited: true,
    },
    prices: [
      {
        priceVersionId: "cloud-free-inr-monthly-v1",
        currency: "INR",
        interval: "monthly",
        amountMinor: 0,
        provider: "none",
        environment: "test",
        providerPlanId: null,
        illustrativeOnly: true,
      },
    ],
  },
  {
    planId: "pro",
    version: "2026-12-v1",
    displayName: "Pro",
    tagline: "Illustrative managed developer plan with shared cloud cache and priority builds.",
    requiresBillingAccount: true,
    illustrativeTestDefault: true,
    gracePeriodDays: 7,
    trialDays: 0,
    entitlements: {
      cloudStorageBytes: 20 * GIB,
      monthlyBuildSeconds: 1000 * 60,
      cloudWorkspaces: 5,
      teamMembers: 1,
      priorityBuilds: true,
      sharedCloudCache: true,
      selfHostingIncluded: true,
      localCliUnlimited: true,
      localDesktopUnlimited: true,
    },
    prices: [
      {
        priceVersionId: "pro-inr-monthly-v1",
        currency: "INR",
        interval: "monthly",
        amountMinor: 49900, // ₹499.00 illustrative test default
        provider: "razorpay-test",
        environment: "test",
        providerPlanId: null, // Checkout stays hidden until a validated providerPlanId is mapped
        illustrativeOnly: true,
      },
      {
        priceVersionId: "pro-inr-annual-v1",
        currency: "INR",
        interval: "annual",
        amountMinor: 499000, // ₹4,990.00 illustrative test default
        provider: "razorpay-test",
        environment: "test",
        providerPlanId: null,
        illustrativeOnly: true,
      },
    ],
  },
  {
    planId: "team",
    version: "2026-12-v1",
    displayName: "Team",
    tagline: "Illustrative shared organization allowances, RBAC, and centralized billing.",
    requiresBillingAccount: true,
    illustrativeTestDefault: true,
    gracePeriodDays: 7,
    trialDays: 0,
    entitlements: {
      cloudStorageBytes: 100 * GIB,
      monthlyBuildSeconds: 5000 * 60,
      cloudWorkspaces: 20,
      teamMembers: 5,
      priorityBuilds: true,
      sharedCloudCache: true,
      selfHostingIncluded: true,
      localCliUnlimited: true,
      localDesktopUnlimited: true,
    },
    prices: [
      {
        priceVersionId: "team-inr-monthly-v1",
        currency: "INR",
        interval: "monthly",
        amountMinor: 149900, // ₹1,499.00 illustrative test default
        provider: "razorpay-test",
        environment: "test",
        providerPlanId: null,
        illustrativeOnly: true,
      },
      {
        priceVersionId: "team-inr-annual-v1",
        currency: "INR",
        interval: "annual",
        amountMinor: 1499000, // ₹14,990.00 illustrative test default
        provider: "razorpay-test",
        environment: "test",
        providerPlanId: null,
        illustrativeOnly: true,
      },
    ],
  },
];

export function getPlanById(planId: PlanTier): PlanDefinition {
  const plan = ORBIT_PLAN_CATALOG.find((p) => p.planId === planId);
  if (!plan) {
    throw new Error(`Unknown plan ID: ${planId}`);
  }
  return plan;
}

export function isCheckoutEnabledForPrice(price: PlanPrice): boolean {
  return price.amountMinor > 0 && price.providerPlanId !== null && price.environment !== "live";
}

export function formatMinorCurrency(amountMinor: number, currency: CurrencyCode): string {
  const whole = Math.trunc(amountMinor / 100);
  const frac = Math.abs(amountMinor % 100)
    .toString()
    .padStart(2, "0");
  const symbol = currency === "INR" ? "₹" : "$";
  return `${symbol}${whole.toLocaleString("en-IN")}.${frac}`;
}

export interface UtcPeriod {
  readonly periodKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly startIso: string;
  readonly endIso: string;
}

/**
 * Returns the UTC half-open [start, end) calendar month period containing timestampMs.
 */
export function getUtcMonthPeriod(timestampMs: number): UtcPeriod {
  const d = new Date(timestampMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const startMs = Date.UTC(year, month, 1, 0, 0, 0, 0);
  const endMs = Date.UTC(year, month + 1, 1, 0, 0, 0, 0);
  const periodKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  return {
    periodKey,
    startMs,
    endMs,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

/**
 * Splits a running interval [startMs, endMs) across UTC midnight day boundaries without overlaps.
 */
export function splitIntervalAcrossUtcDays(
  startMs: number,
  endMs: number,
): readonly {
  readonly dayKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly seconds: number;
}[] {
  if (endMs <= startMs) return [];
  const segments: Array<{
    readonly dayKey: string;
    readonly startMs: number;
    readonly endMs: number;
    readonly seconds: number;
  }> = [];
  let cursor = startMs;
  while (cursor < endMs) {
    const d = new Date(cursor);
    const nextMidnight = Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate() + 1,
      0,
      0,
      0,
      0,
    );
    const sliceEnd = Math.min(endMs, nextMidnight);
    const dayKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    segments.push({
      dayKey,
      startMs: cursor,
      endMs: sliceEnd,
      seconds: Math.round((sliceEnd - cursor) / 1000),
    });
    cursor = sliceEnd;
  }
  return segments;
}

/**
 * Exact integer byte-seconds integration for storage intervals (no floating-point drift).
 */
export function integrateStorageByteSeconds(
  samples: readonly { readonly bytes: bigint; readonly durationSeconds: bigint }[],
): bigint {
  let total = 0n;
  for (const s of samples) {
    if (s.bytes < 0n || s.durationSeconds < 0n) {
      throw new Error("Storage samples must be non-negative.");
    }
    total += s.bytes * s.durationSeconds;
  }
  return total;
}

/**
 * Converts byte-seconds to exact GiB-hours (numerator / 1024^3 / 3600).
 */
export function byteSecondsToGibHours(byteSeconds: bigint): number {
  const denom = BigInt(1024 * 1024 * 1024) * 3600n;
  // Scale to 4 decimal places using integer division before converting for display.
  const scaled = (byteSeconds * 10_000n) / denom;
  return Number(scaled) / 10_000;
}
