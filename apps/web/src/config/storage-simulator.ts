export interface SimulatorInput {
  projectCount: number;
  avgDependencyGb: number;
  sharedPercent: number;
  storeOverheadGb: number;
  perProjectOverheadGb: number;
  hibernatedCount: number;
}

export interface SimulatorOutput {
  originalLogicalGb: number;
  sharedPoolGb: number;
  independentContentGb: number;
  totalOverheadGb: number;
  resultingSharedGb: number;
  sharingDifferenceGb: number;
  sharingReductionPercent: number;
  hibernatedLogicalGb: number;
  combinedActiveFootprintGb: number;
  overheadExceedsSavings: boolean;
  notes: string[];
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Pure, transparent, illustrative dependency storage model.
 * - Never claims single-project inter-project deduplication savings.
 * - Keeps sharing savings and hibernation savings strictly separate (zero double-counting).
 * - Preserves negative savings honestly when overhead exceeds estimated deduplication.
 */
export function calculateIllustrativeStorage(input: SimulatorInput): SimulatorOutput {
  const projectCount = Math.round(clamp(input.projectCount, 0, 1000));
  const avgDependencyGb = clamp(input.avgDependencyGb, 0, 10);
  const sharedFraction = clamp(input.sharedPercent, 0, 100) / 100;
  const storeOverheadGb = clamp(input.storeOverheadGb, 0, 50);
  const perProjectOverheadGb = clamp(input.perProjectOverheadGb, 0, 2);
  const hibernatedCount = Math.round(clamp(input.hibernatedCount, 0, projectCount));
  const activeCount = projectCount - hibernatedCount;

  if (projectCount === 0) {
    return {
      originalLogicalGb: 0,
      sharedPoolGb: 0,
      independentContentGb: 0,
      totalOverheadGb: 0,
      resultingSharedGb: 0,
      sharingDifferenceGb: 0,
      sharingReductionPercent: 0,
      hibernatedLogicalGb: 0,
      combinedActiveFootprintGb: 0,
      overheadExceedsSavings: false,
      notes: ["Zero projects selected: no dependency storage modeled."],
    };
  }

  const originalLogicalGb = projectCount * avgDependencyGb;
  const notes: string[] = [
    "Illustrative estimate only — actual savings depend on filesystem hard-link/CoW support, volume boundaries, and exact version overlap.",
  ];

  // With only 1 project, inter-project sharing cannot deduplicate across repositories.
  if (projectCount === 1) {
    const totalOverheadGb = storeOverheadGb + perProjectOverheadGb;
    const resultingSharedGb = originalLogicalGb + totalOverheadGb;
    const diff = originalLogicalGb - resultingSharedGb;
    const reductionPct = originalLogicalGb > 0 ? (diff / originalLogicalGb) * 100 : 0;
    notes.push("A single project receives zero inter-project deduplication savings.");
    return {
      originalLogicalGb,
      sharedPoolGb: 0,
      independentContentGb: originalLogicalGb,
      totalOverheadGb,
      resultingSharedGb,
      sharingDifferenceGb: diff,
      sharingReductionPercent: reductionPct,
      hibernatedLogicalGb: hibernatedCount * avgDependencyGb,
      combinedActiveFootprintGb: activeCount * avgDependencyGb + totalOverheadGb,
      overheadExceedsSavings: diff < 0,
      notes,
    };
  }

  const sharedPoolGb = avgDependencyGb * sharedFraction;
  const independentContentGb = projectCount * avgDependencyGb * (1 - sharedFraction);
  const totalOverheadGb = storeOverheadGb + projectCount * perProjectOverheadGb;
  const resultingSharedGb = sharedPoolGb + independentContentGb + totalOverheadGb;
  const sharingDifferenceGb = originalLogicalGb - resultingSharedGb;
  const sharingReductionPercent =
    originalLogicalGb > 0 ? (sharingDifferenceGb / originalLogicalGb) * 100 : 0;

  // Hibernation modeled separately for inactive projects' independent/local trees only (no double-counting).
  const hibernatedLogicalGb = hibernatedCount * avgDependencyGb * (1 - sharedFraction);
  const combinedActiveFootprintGb = Math.max(0, resultingSharedGb - hibernatedLogicalGb);

  if (sharingDifferenceGb < 0) {
    notes.push(
      "Modeled store/per-project overhead exceeds deduplication savings for these inputs.",
    );
  }
  if (hibernatedCount > 0) {
    notes.push(
      "Hibernation impact counts only inactive projects' unshared content to avoid double-counting with shared-store savings.",
    );
  }

  return {
    originalLogicalGb,
    sharedPoolGb,
    independentContentGb,
    totalOverheadGb,
    resultingSharedGb,
    sharingDifferenceGb,
    sharingReductionPercent,
    hibernatedLogicalGb,
    combinedActiveFootprintGb,
    overheadExceedsSavings: sharingDifferenceGb < 0,
    notes,
  };
}
