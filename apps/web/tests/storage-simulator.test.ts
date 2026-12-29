import { describe, expect, it } from "vitest";
import { calculateIllustrativeStorage } from "../src/config/storage-simulator.js";

describe("calculateIllustrativeStorage", () => {
  it("handles zero projects accurately", () => {
    const out = calculateIllustrativeStorage({
      projectCount: 0,
      avgDependencyGb: 1,
      sharedPercent: 80,
      storeOverheadGb: 3,
      perProjectOverheadGb: 0,
      hibernatedCount: 0,
    });
    expect(out.originalLogicalGb).toBe(0);
    expect(out.resultingSharedGb).toBe(0);
    expect(out.sharingDifferenceGb).toBe(0);
  });

  it("reports zero inter-project savings for a single project", () => {
    const out = calculateIllustrativeStorage({
      projectCount: 1,
      avgDependencyGb: 1.5,
      sharedPercent: 80,
      storeOverheadGb: 0.5,
      perProjectOverheadGb: 0,
      hibernatedCount: 0,
    });
    expect(out.sharedPoolGb).toBe(0);
    expect(out.sharingDifferenceGb).toBeLessThan(0);
    expect(out.overheadExceedsSavings).toBe(true);
  });

  it("matches the documented 150-project illustrative example without double-counting hibernation", () => {
    const out = calculateIllustrativeStorage({
      projectCount: 150,
      avgDependencyGb: 1,
      sharedPercent: 80,
      storeOverheadGb: 3,
      perProjectOverheadGb: 0,
      hibernatedCount: 50,
    });
    expect(out.originalLogicalGb).toBe(150);
    expect(out.sharedPoolGb).toBeCloseTo(0.8, 2);
    expect(out.independentContentGb).toBeCloseTo(30, 2);
    expect(out.resultingSharedGb).toBeCloseTo(33.8, 2);
    expect(out.sharingDifferenceGb).toBeCloseTo(116.2, 2);
    expect(out.sharingReductionPercent).toBeCloseTo(77.47, 1);
    // Hibernation only removes inactive projects' unshared portion (50 * 1 * 0.2 = 10 GB)
    expect(out.hibernatedLogicalGb).toBeCloseTo(10, 2);
    expect(out.combinedActiveFootprintGb).toBeCloseTo(23.8, 2);
  });
});
