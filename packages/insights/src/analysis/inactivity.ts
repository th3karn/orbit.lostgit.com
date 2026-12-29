import { DEFAULT_INACTIVITY_THRESHOLDS } from "@orbit/config";
import type {
  InactivityCategory,
  InactivityThresholds,
  Project,
  ProjectInactivityAssessment,
} from "@orbit/types";

export interface AssessInactivityOptions {
  now?: Date | undefined;
  thresholds?: InactivityThresholds | undefined;
}

const MS_PER_DAY = 86_400_000;

/**
 * Classifies project source-modification age using configurable day thresholds.
 * Never inspects `node_modules` mtime, filesystem `atime`, or executes Git commands.
 */
export function assessProjectInactivity(
  project: Project,
  options: AssessInactivityOptions = {},
): ProjectInactivityAssessment {
  const thresholds = options.thresholds ?? DEFAULT_INACTIVITY_THRESHOLDS;
  const now = options.now ?? new Date();
  const evidence: string[] = [];

  if (!project.lastModifiedAt) {
    return {
      projectId: project.id,
      projectName: project.name,
      category: "unknown",
      daysSinceObservedSourceActivity: null,
      latestObservedSourceTimestamp: null,
      evidence: [
        "No source manifest, lockfile, or source tree modification timestamp was observed.",
      ],
      note: "Source modification timestamps indicate filesystem edits, not confirmed developer or runtime activity.",
    };
  }

  const parsedMs = Date.parse(project.lastModifiedAt);
  if (!Number.isFinite(parsedMs)) {
    return {
      projectId: project.id,
      projectName: project.name,
      category: "unknown",
      daysSinceObservedSourceActivity: null,
      latestObservedSourceTimestamp: project.lastModifiedAt,
      evidence: [`Unparseable source modification timestamp: ${project.lastModifiedAt}`],
      note: "Source modification timestamps indicate filesystem edits, not confirmed developer or runtime activity.",
    };
  }

  const deltaMs = now.getTime() - parsedMs;
  if (deltaMs < -MS_PER_DAY) {
    return {
      projectId: project.id,
      projectName: project.name,
      category: "unknown",
      daysSinceObservedSourceActivity: null,
      latestObservedSourceTimestamp: project.lastModifiedAt,
      evidence: [
        `Observed source timestamp (${project.lastModifiedAt}) is more than 24h ahead of current system clock (${now.toISOString()}).`,
      ],
      note: "Clock skew prevented reliable inactivity classification.",
    };
  }

  const days = Math.max(0, Math.floor(deltaMs / MS_PER_DAY));
  evidence.push(
    `Latest observed manifest/lockfile/source mtime: ${project.lastModifiedAt} (${days}d ago)`,
  );
  if (project.hasGitRepository) {
    evidence.push("Git metadata directory detected (no git subprocess executed).");
  }

  let category: InactivityCategory;
  if (days <= thresholds.activeMaxDays) {
    category = "active-candidate";
  } else if (days <= thresholds.recentMaxDays) {
    category = "recently-modified";
  } else if (days <= thresholds.potentiallyInactiveMaxDays) {
    category = "potentially-inactive";
  } else if (days <= thresholds.inactiveMaxDays) {
    category = "inactive-candidate";
  } else {
    category = "long-term-inactive-candidate";
  }

  return {
    projectId: project.id,
    projectName: project.name,
    category,
    daysSinceObservedSourceActivity: days,
    latestObservedSourceTimestamp: project.lastModifiedAt,
    evidence,
    note: "Classification reflects filesystem source/manifest mtime only (never node_modules or atime); review before future cleanup actions.",
  };
}

export function assessProjectsInactivity(
  projects: readonly Project[],
  options: AssessInactivityOptions = {},
): ProjectInactivityAssessment[] {
  return projects.map((project) => assessProjectInactivity(project, options));
}
