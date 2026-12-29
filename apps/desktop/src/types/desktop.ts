export type NavSection =
  | "overview"
  | "projects"
  | "activity"
  | "storage"
  | "duplicates"
  | "cleanup"
  | "hibernation"
  | "recovery"
  | "packages"
  | "stores"
  | "migration"
  | "performance"
  | "tasks"
  | "settings";

export type NavGroupId = "workspace" | "storage" | "dependencies" | "system";

export type ThemePreference = "system" | "light" | "dark";
export type DensityPreference = "compact" | "comfortable";
export type ResourceProfilePreference = "ECO" | "BALANCED" | "PERFORMANCE" | "CUSTOM";
export type CloseBehaviorPreference = "exit" | "tray" | "ask";

export interface ProjectOrgMeta {
  favorite: boolean;
  tags: string[];
  displayName?: string;
  note?: string;
}

export interface DesktopSettings {
  general: {
    startupPage: NavSection;
    closeBehavior: CloseBehaviorPreference;
    launchAtStartup: boolean;
    language: string;
  };
  appearance: {
    theme: ThemePreference;
    density: DensityPreference;
    sidebarCollapsed: boolean;
    reduceMotion: boolean;
    textScalePercent: number;
  };
  directories: {
    approvedRoots: string[];
    maxDepth: number;
    excludedDirs: string[];
  };
  storage: {
    defaultMeasurementMode: "logical" | "unique" | "allocated" | "duplicate";
    duplicateMode: "quick" | "standard" | "deep";
    minDuplicateBytes: number;
    warningThresholdGb: number;
  };
  dependencies: {
    preferredNewProjectPm: "pnpm" | "npm" | "yarn" | "bun";
    offlineFirst: boolean;
    disableScriptsByDefault: boolean;
  };
  performance: {
    profile: ResourceProfilePreference;
    customTraversalWorkers: number;
    customHashingWorkers: number;
    progressIntervalMs: number;
  };
  background: {
    watcherEnabled: boolean;
    scheduledAnalysisEnabled: boolean;
  };
  cleanup: {
    defaultStrategy: "same-volume-quarantine";
    retentionReminderDays: number;
    inactivityThresholdDays: number;
    protectedPaths: string[];
  };
  notifications: {
    enabled: boolean;
    onSuccess: boolean;
    onFailure: boolean;
    onRecoveryWarning: boolean;
    quietMode: boolean;
  };
  privacy: {
    telemetryEnabled: false;
    redactPathsInExports: boolean;
  };
  integrations: {
    configuredEditor: string;
  };
}

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  general: {
    startupPage: "overview",
    closeBehavior: "ask",
    launchAtStartup: false,
    language: "en",
  },
  appearance: {
    theme: "dark",
    density: "compact",
    sidebarCollapsed: false,
    reduceMotion: false,
    textScalePercent: 100,
  },
  directories: {
    approvedRoots: [],
    maxDepth: 5,
    excludedDirs: ["node_modules", ".git", ".next", ".turbo", "dist", "build", "target"],
  },
  storage: {
    defaultMeasurementMode: "logical",
    duplicateMode: "standard",
    minDuplicateBytes: 1024,
    warningThresholdGb: 50,
  },
  dependencies: {
    preferredNewProjectPm: "pnpm",
    offlineFirst: false,
    disableScriptsByDefault: true,
  },
  performance: {
    profile: "BALANCED",
    customTraversalWorkers: 4,
    customHashingWorkers: 2,
    progressIntervalMs: 150,
  },
  background: {
    watcherEnabled: false,
    scheduledAnalysisEnabled: false,
  },
  cleanup: {
    defaultStrategy: "same-volume-quarantine",
    retentionReminderDays: 14,
    inactivityThresholdDays: 60,
    protectedPaths: [],
  },
  notifications: {
    enabled: false,
    onSuccess: true,
    onFailure: true,
    onRecoveryWarning: true,
    quietMode: false,
  },
  privacy: {
    telemetryEnabled: false,
    redactPathsInExports: true,
  },
  integrations: {
    configuredEditor: "code",
  },
};

export interface DesktopTaskEntry {
  id: string;
  label: string;
  category: "scan" | "duplicates" | "import" | "diagnostic";
  status: "running" | "completed" | "cancelled" | "failed";
  startedAt: string;
  completedAt: string | null;
  detail: string;
}

export interface ShortcutSpec {
  keys: string;
  macKeys: string;
  label: string;
  category: "Navigation" | "Commands" | "View";
}

export const DESKTOP_SHORTCUTS: readonly ShortcutSpec[] = [
  { keys: "Ctrl + K", macKeys: "⌘ K", label: "Open Command Palette", category: "Commands" },
  { keys: "Ctrl + ,", macKeys: "⌘ ,", label: "Open Settings", category: "Navigation" },
  { keys: "Ctrl + B", macKeys: "⌘ B", label: "Toggle Sidebar", category: "View" },
  {
    keys: "Ctrl + Shift + S",
    macKeys: "⌘ ⇧ S",
    label: "Validate / Scan Root",
    category: "Commands",
  },
  { keys: "Ctrl + 1", macKeys: "⌘ 1", label: "Go to Overview", category: "Navigation" },
  { keys: "Ctrl + 2", macKeys: "⌘ 2", label: "Go to Projects", category: "Navigation" },
  { keys: "Ctrl + 3", macKeys: "⌘ 3", label: "Go to Storage Explorer", category: "Navigation" },
  { keys: "Escape", macKeys: "Esc", label: "Close Palette or Dialog", category: "Commands" },
] as const;
