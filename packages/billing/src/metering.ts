import crypto from "node:crypto";
import type { CurrencyCode, MeteredResource } from "./catalog.js";

export interface OrgQuotaConfig {
  readonly organizationId: string;
  readonly currency: CurrencyCode;
  readonly periodKey: string;
  readonly resetAtIso: string;
  readonly limits: Readonly<Partial<Record<MeteredResource, number>>>;
  /** Default 0: hard stop on included quota, zero surprise overage charges. */
  readonly overageCapMinor: number;
  readonly overageConsentGiven: boolean;
}

export interface UsageReservationRecord {
  readonly operationId: string;
  readonly organizationId: string;
  readonly resource: MeteredResource;
  readonly periodKey: string;
  readonly reservedQuantity: number;
  readonly reservedAmountMinor: number;
  readonly workerLeaseGeneration: number;
  readonly status: "OPEN" | "SETTLED" | "RELEASED";
  readonly createdAtMs: number;
  readonly settledQuantity: number | null;
}

export interface UsageLedgerEntry {
  readonly entryId: string;
  readonly organizationId: string;
  readonly sourceEventId: string;
  readonly resource: MeteredResource;
  readonly periodKey: string;
  readonly quantity: number;
  readonly billable: boolean;
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
  readonly occurredAtIso: string;
  readonly receivedAtIso: string;
  readonly correctionOfEntryId: string | null;
  readonly note: string;
}

export interface QuotaDenial {
  readonly ok: false;
  readonly code: "QUOTA_EXCEEDED" | "SPENDING_CAP_EXCEEDED";
  readonly resource: MeteredResource;
  readonly limit: number;
  readonly used: number;
  readonly reserved: number;
  readonly requested: number;
  readonly resetAtIso: string;
  readonly permittedNextActions: readonly string[];
}

export type ReservationResult =
  | {
      readonly ok: true;
      readonly reservation: UsageReservationRecord;
      readonly remainingAfter: number;
    }
  | QuotaDenial;

export interface ReconciliationFinding {
  readonly kind: "SUMMARY_DRIFT" | "ORPHAN_OPEN_RESERVATION";
  readonly organizationId: string;
  readonly resource: MeteredResource;
  readonly expectedValue: number;
  readonly recordedValue: number;
  readonly delta: number;
}

/**
 * Atomic, append-only usage metering & reservation engine.
 * Guarantees:
 * - Concurrent reservations for the same org/resource never overspend remaining quota or spending cap.
 * - Full cache hits settle to 0 billable seconds and release the full reservation.
 * - Duplicate completion events (20x replay) produce exactly 1 ledger entry.
 * - Stale worker lease generations are rejected.
 * - Downgrades below storage usage block new writes while keeping reads/downloads/deletes permitted.
 */
export class BillingLedgerEngine {
  private readonly quotas = new Map<string, OrgQuotaConfig>();
  private readonly reservations = new Map<string, UsageReservationRecord>();
  private readonly ledger: UsageLedgerEntry[] = [];
  private readonly processedEvents = new Set<string>();
  private readonly storedSummaries = new Map<string, number>();
  private readonly notificationsSent = new Set<string>();
  private readonly notifications: Array<{
    readonly organizationId: string;
    readonly periodKey: string;
    readonly resource: MeteredResource;
    readonly thresholdPercent: number;
  }> = [];

  setOrgQuota(cfg: OrgQuotaConfig): void {
    this.quotas.set(`${cfg.organizationId}:${cfg.periodKey}`, cfg);
  }

  private getQuota(orgId: string, periodKey: string): OrgQuotaConfig {
    const q = this.quotas.get(`${orgId}:${periodKey}`);
    if (!q) {
      throw new Error(`No billing quota configured for ${orgId} in period ${periodKey}.`);
    }
    return q;
  }

  private summaryKey(orgId: string, periodKey: string, resource: MeteredResource): string {
    return `${orgId}:${periodKey}:${resource}`;
  }

  getUsedQuantity(orgId: string, periodKey: string, resource: MeteredResource): number {
    return this.storedSummaries.get(this.summaryKey(orgId, periodKey, resource)) ?? 0;
  }

  getReservedQuantity(orgId: string, periodKey: string, resource: MeteredResource): number {
    let total = 0;
    for (const r of this.reservations.values()) {
      if (
        r.organizationId === orgId &&
        r.periodKey === periodKey &&
        r.resource === resource &&
        r.status === "OPEN"
      ) {
        total += r.reservedQuantity;
      }
    }
    return total;
  }

  getSpentMinor(orgId: string, periodKey: string): number {
    let total = 0;
    for (const e of this.ledger) {
      if (e.organizationId === orgId && e.periodKey === periodKey && e.billable) {
        total += e.amountMinor;
      }
    }
    return total;
  }

  getReservedMinor(orgId: string, periodKey: string): number {
    let total = 0;
    for (const r of this.reservations.values()) {
      if (r.organizationId === orgId && r.periodKey === periodKey && r.status === "OPEN") {
        total += r.reservedAmountMinor;
      }
    }
    return total;
  }

  /**
   * Synchronous atomic check-and-reserve within single-threaded JS turn (mirrors SQL SELECT ... FOR UPDATE).
   */
  reserve(params: {
    readonly operationId: string;
    readonly organizationId: string;
    readonly periodKey: string;
    readonly resource: MeteredResource;
    readonly quantity: number;
    readonly maxCostMinor?: number;
    readonly workerLeaseGeneration?: number;
    readonly nowMs?: number;
  }): ReservationResult {
    if (params.quantity < 0 || !Number.isInteger(params.quantity)) {
      throw new Error("Reservation quantity must be a non-negative integer.");
    }
    const existing = this.reservations.get(params.operationId);
    if (existing) {
      const q = this.getQuota(params.organizationId, params.periodKey);
      const limit = q.limits[params.resource] ?? 0;
      return {
        ok: true,
        reservation: existing,
        remainingAfter: Math.max(
          0,
          limit -
            this.getUsedQuantity(params.organizationId, params.periodKey, params.resource) -
            this.getReservedQuantity(params.organizationId, params.periodKey, params.resource),
        ),
      };
    }

    const q = this.getQuota(params.organizationId, params.periodKey);
    const limit = q.limits[params.resource] ?? 0;
    const used = this.getUsedQuantity(params.organizationId, params.periodKey, params.resource);
    const reserved = this.getReservedQuantity(
      params.organizationId,
      params.periodKey,
      params.resource,
    );

    if (used + reserved + params.quantity > limit) {
      return {
        ok: false,
        code: "QUOTA_EXCEEDED",
        resource: params.resource,
        limit,
        used,
        reserved,
        requested: params.quantity,
        resetAtIso: q.resetAtIso,
        permittedNextActions: [
          "download-existing-data",
          "export-data",
          "delete-unused-data",
          "wait-for-reset",
        ],
      };
    }

    const costMinor = params.maxCostMinor ?? 0;
    if (costMinor > 0) {
      const spentMinor = this.getSpentMinor(params.organizationId, params.periodKey);
      const reservedMinor = this.getReservedMinor(params.organizationId, params.periodKey);
      if (spentMinor + reservedMinor + costMinor > q.overageCapMinor) {
        return {
          ok: false,
          code: "SPENDING_CAP_EXCEEDED",
          resource: params.resource,
          limit: q.overageCapMinor,
          used: spentMinor,
          reserved: reservedMinor,
          requested: costMinor,
          resetAtIso: q.resetAtIso,
          permittedNextActions: [
            "download-existing-data",
            "increase-spending-cap",
            "wait-for-reset",
          ],
        };
      }
    }

    const record: UsageReservationRecord = {
      operationId: params.operationId,
      organizationId: params.organizationId,
      resource: params.resource,
      periodKey: params.periodKey,
      reservedQuantity: params.quantity,
      reservedAmountMinor: costMinor,
      workerLeaseGeneration: params.workerLeaseGeneration ?? 1,
      status: "OPEN",
      createdAtMs: params.nowMs ?? Date.now(),
      settledQuantity: null,
    };
    this.reservations.set(params.operationId, record);

    return {
      ok: true,
      reservation: record,
      remainingAfter: limit - used - reserved - params.quantity,
    };
  }

  /**
   * Idempotent settlement. Duplicate sourceEventId replays have zero additional billing effect.
   * Full cache hits settle with actualQuantity=0 and billable=false.
   */
  settle(params: {
    readonly operationId: string;
    readonly sourceEventId: string;
    readonly actualQuantity: number;
    readonly actualAmountMinor?: number;
    readonly workerLeaseGeneration?: number;
    readonly cacheHit?: boolean;
    readonly infraFailure?: boolean;
    readonly occurredAtIso?: string;
    readonly note?: string;
  }): {
    readonly applied: boolean;
    readonly remainingAvailable: number;
    readonly entry: UsageLedgerEntry | null;
  } {
    const resv = this.reservations.get(params.operationId);
    if (!resv) {
      throw new Error(`Unknown reservation operationId: ${params.operationId}`);
    }

    if (
      params.workerLeaseGeneration !== undefined &&
      params.workerLeaseGeneration < resv.workerLeaseGeneration
    ) {
      throw new Error("STALE_LEASE_GENERATION: Rejected settlement from superseded worker.");
    }

    const eventKey = `${resv.organizationId}:${params.sourceEventId}`;
    const q = this.getQuota(resv.organizationId, resv.periodKey);
    const limit = q.limits[resv.resource] ?? 0;

    if (this.processedEvents.has(eventKey) || resv.status !== "OPEN") {
      return {
        applied: false,
        remainingAvailable: Math.max(
          0,
          limit -
            this.getUsedQuantity(resv.organizationId, resv.periodKey, resv.resource) -
            this.getReservedQuantity(resv.organizationId, resv.periodKey, resv.resource),
        ),
        entry: null,
      };
    }

    const billable = !params.cacheHit && !params.infraFailure;
    const chargedQty = billable ? Math.max(0, params.actualQuantity) : 0;
    const chargedMinor = billable ? Math.max(0, params.actualAmountMinor ?? 0) : 0;

    const nowIso = new Date().toISOString();
    const entry: UsageLedgerEntry = {
      entryId: `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      organizationId: resv.organizationId,
      sourceEventId: params.sourceEventId,
      resource: resv.resource,
      periodKey: resv.periodKey,
      quantity: chargedQty,
      billable,
      amountMinor: chargedMinor,
      currency: q.currency,
      occurredAtIso: params.occurredAtIso ?? nowIso,
      receivedAtIso: nowIso,
      correctionOfEntryId: null,
      note:
        params.note ??
        (params.cacheHit
          ? "Full cache hit — zero billable execution time; reservation released."
          : params.infraFailure
            ? "Infrastructure failure excluded from billing; reservation released."
            : "Settled actual eligible usage."),
    };

    this.ledger.push(entry);
    this.processedEvents.add(eventKey);
    this.reservations.set(params.operationId, {
      ...resv,
      status: "SETTLED",
      settledQuantity: chargedQty,
    });

    const sk = this.summaryKey(resv.organizationId, resv.periodKey, resv.resource);
    const nextUsed = (this.storedSummaries.get(sk) ?? 0) + chargedQty;
    this.storedSummaries.set(sk, nextUsed);

    // Emit deduplicated usage threshold notifications (80%, 100%).
    if (limit > 0) {
      for (const threshold of [80, 100] as const) {
        if (nextUsed * 100 >= limit * threshold) {
          const nk = `${resv.organizationId}:${resv.periodKey}:${resv.resource}:${threshold}`;
          if (!this.notificationsSent.has(nk)) {
            this.notificationsSent.add(nk);
            this.notifications.push({
              organizationId: resv.organizationId,
              periodKey: resv.periodKey,
              resource: resv.resource,
              thresholdPercent: threshold,
            });
          }
        }
      }
    }

    return {
      applied: true,
      remainingAvailable: Math.max(
        0,
        limit -
          nextUsed -
          this.getReservedQuantity(resv.organizationId, resv.periodKey, resv.resource),
      ),
      entry,
    };
  }

  /** Test helper to introduce a deliberate summary drift for reconciliation verification. */
  injectSummaryDriftForTest(
    orgId: string,
    periodKey: string,
    resource: MeteredResource,
    delta: number,
  ): void {
    const sk = this.summaryKey(orgId, periodKey, resource);
    this.storedSummaries.set(sk, (this.storedSummaries.get(sk) ?? 0) + delta);
  }

  reconcile(params: { readonly dryRun: boolean }): {
    readonly clean: boolean;
    readonly findings: readonly ReconciliationFinding[];
    readonly corrected: number;
  } {
    const recomputed = new Map<string, number>();
    for (const entry of this.ledger) {
      const sk = this.summaryKey(entry.organizationId, entry.periodKey, entry.resource);
      recomputed.set(sk, (recomputed.get(sk) ?? 0) + entry.quantity);
    }

    const allKeys = new Set<string>([...recomputed.keys(), ...this.storedSummaries.keys()]);
    const findings: ReconciliationFinding[] = [];
    let corrected = 0;

    for (const sk of allKeys) {
      const [organizationId, _periodKey, resource] = sk.split(":") as [
        string,
        string,
        MeteredResource,
      ];
      const expected = recomputed.get(sk) ?? 0;
      const recorded = this.storedSummaries.get(sk) ?? 0;
      if (expected !== recorded) {
        findings.push({
          kind: "SUMMARY_DRIFT",
          organizationId,
          resource,
          expectedValue: expected,
          recordedValue: recorded,
          delta: expected - recorded,
        });
        if (!params.dryRun) {
          this.storedSummaries.set(sk, expected);
          corrected += 1;
        }
      }
    }

    return {
      clean: findings.length === 0,
      findings,
      corrected,
    };
  }

  getLedger(): readonly UsageLedgerEntry[] {
    return this.ledger;
  }

  getNotifications() {
    return this.notifications;
  }
}
