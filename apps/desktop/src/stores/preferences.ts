import {
  DEFAULT_DESKTOP_SETTINGS,
  type DesktopSettings,
  type NavSection,
  type ProjectOrgMeta,
} from "../types/desktop.js";

const SETTINGS_KEY = "orbit.desktop.settings.v6";
const ONBOARDING_KEY = "orbit.desktop.onboarding.v6";
const PROJECT_META_KEY = "orbit.desktop.projectMeta.v6";
const RECENT_CMDS_KEY = "orbit.desktop.recentCommands.v6";
const LAST_ROUTE_KEY = "orbit.desktop.lastRoute.v6";

export function loadDesktopSettings(): DesktopSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_DESKTOP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DesktopSettings>;
    return {
      general: { ...DEFAULT_DESKTOP_SETTINGS.general, ...parsed.general },
      appearance: { ...DEFAULT_DESKTOP_SETTINGS.appearance, ...parsed.appearance },
      directories: { ...DEFAULT_DESKTOP_SETTINGS.directories, ...parsed.directories },
      storage: { ...DEFAULT_DESKTOP_SETTINGS.storage, ...parsed.storage },
      dependencies: { ...DEFAULT_DESKTOP_SETTINGS.dependencies, ...parsed.dependencies },
      performance: { ...DEFAULT_DESKTOP_SETTINGS.performance, ...parsed.performance },
      background: { ...DEFAULT_DESKTOP_SETTINGS.background, ...parsed.background },
      cleanup: { ...DEFAULT_DESKTOP_SETTINGS.cleanup, ...parsed.cleanup },
      notifications: { ...DEFAULT_DESKTOP_SETTINGS.notifications, ...parsed.notifications },
      privacy: {
        telemetryEnabled: false,
        redactPathsInExports:
          parsed.privacy?.redactPathsInExports ??
          DEFAULT_DESKTOP_SETTINGS.privacy.redactPathsInExports,
      },
      integrations: { ...DEFAULT_DESKTOP_SETTINGS.integrations, ...parsed.integrations },
    };
  } catch {
    return DEFAULT_DESKTOP_SETTINGS;
  }
}

export function saveDesktopSettings(settings: DesktopSettings): void {
  try {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ ...settings, privacy: { ...settings.privacy, telemetryEnabled: false } }),
    );
  } catch {
    // ignore quota errors gracefully
  }
}

export function loadOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === "done";
  } catch {
    return false;
  }
}

export function saveOnboardingCompleted(completed: boolean): void {
  try {
    if (completed) localStorage.setItem(ONBOARDING_KEY, "done");
    else localStorage.removeItem(ONBOARDING_KEY);
  } catch {
    // ignore
  }
}

export function loadProjectOrgMeta(): Record<string, ProjectOrgMeta> {
  try {
    const raw = localStorage.getItem(PROJECT_META_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ProjectOrgMeta>) : {};
  } catch {
    return {};
  }
}

export function saveProjectOrgMeta(map: Record<string, ProjectOrgMeta>): void {
  try {
    localStorage.setItem(PROJECT_META_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadRecentCommands(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_CMDS_KEY);
    return raw ? (JSON.parse(raw) as string[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function saveRecentCommands(ids: string[]): void {
  try {
    localStorage.setItem(RECENT_CMDS_KEY, JSON.stringify(ids.slice(0, 8)));
  } catch {
    // ignore
  }
}

export function loadLastRoute(fallback: NavSection): NavSection {
  try {
    const raw = localStorage.getItem(LAST_ROUTE_KEY);
    return (raw as NavSection) || fallback;
  } catch {
    return fallback;
  }
}

export function saveLastRoute(section: NavSection): void {
  try {
    localStorage.setItem(LAST_ROUTE_KEY, section);
  } catch {
    // ignore
  }
}
