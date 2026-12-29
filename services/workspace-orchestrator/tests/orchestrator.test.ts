import { describe, expect, it } from "vitest";
import { canReserveWorkspaceCapacity, classifyReconciliationDrift } from "../src/worker.js";

describe("@orbit/workspace-orchestrator reservations & reconciliation", () => {
  const baseQuota = {
    activeWorkspaces: 0,
    reservedVcpu: 0,
    reservedMemoryMiB: 0,
    allocatedStorageGiB: 0,
    limitWorkspaces: 2,
    limitVcpu: 4,
    limitMemoryMiB: 8192,
    limitStorageGiB: 30,
  };

  it("prevents duplicate generation reservations and quota oversubscription", () => {
    expect(
      canReserveWorkspaceCapacity({
        profileId: "STANDARD",
        quota: baseQuota,
        existingActiveReservationForGeneration: false,
      }).allowed,
    ).toBe(true);

    expect(
      canReserveWorkspaceCapacity({
        profileId: "STANDARD",
        quota: baseQuota,
        existingActiveReservationForGeneration: true,
      }).allowed,
    ).toBe(false);

    expect(
      canReserveWorkspaceCapacity({
        profileId: "PROFESSIONAL",
        quota: baseQuota,
        existingActiveReservationForGeneration: false,
      }).allowed,
    ).toBe(false);
  });

  it("never auto-deletes unowned or unreachable runtime resources", () => {
    expect(
      classifyReconciliationDrift({
        orbitOwned: false,
        dbState: "STOPPED",
        runtimeState: "RUNNING",
      }).autoActionAllowed,
    ).toBe(false);

    expect(
      classifyReconciliationDrift({
        orbitOwned: true,
        dbState: "RUNNING",
        runtimeState: "UNREACHABLE",
      }).autoActionAllowed,
    ).toBe(false);

    expect(
      classifyReconciliationDrift({
        orbitOwned: true,
        dbState: "RUNNING",
        runtimeState: "MISSING",
      }).severity,
    ).toBe("CRITICAL");

    expect(
      classifyReconciliationDrift({
        orbitOwned: true,
        dbState: "STOPPED",
        runtimeState: "RUNNING",
      }).autoActionAllowed,
    ).toBe(true);
  });
});
