import React from "react";
import {
  Activity,
  ArrowRightLeft,
  Boxes,
  CopyCheck,
  Cpu,
  Database,
  FileUp,
  FolderGit2,
  HardDrive,
  Keyboard,
  LayoutDashboard,
  ListTodo,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { ORBIT_BRAND } from "@orbit/config";
import {
  CleanupPlanV3Schema,
  OperationAuditReportSchema,
  OrbitAnalysisBundleSchema,
  Phase4AuditBundleSchema,
  type CleanupPlanV3,
  type OperationAuditReport,
  type OrbitAnalysisBundle,
  type Phase4AuditBundle,
} from "@orbit/types";
import { Badge, Button, OrbitLogo, ThemeProvider, ThemeSwitcher, useOrbitTheme } from "@orbit/ui";
import {
  cancelNativeTask,
  fetchDesktopRuntimeStatus,
  fetchNativeEngineHealth,
  setNativeExecutionProfile,
  startNativeProjectScan,
  type DesktopRuntimeStatus,
  type NativeEngineHealthDto,
} from "./bridge/native-bridge.js";
import { OrbitErrorBoundary } from "./components/layout/ErrorBoundary.js";
import { CommandPalette, type PaletteAction } from "./components/navigation/CommandPalette.js";
import { ShortcutsDialog } from "./components/navigation/ShortcutsDialog.js";
import { OnboardingWizard } from "./features/onboarding/OnboardingWizard.js";
import { SettingsView } from "./features/settings/SettingsView.js";
import { WorkspaceViews } from "./features/views/WorkspaceViews.js";
import {
  loadDesktopSettings,
  loadLastRoute,
  loadOnboardingCompleted,
  loadProjectOrgMeta,
  loadRecentCommands,
  saveDesktopSettings,
  saveLastRoute,
  saveOnboardingCompleted,
  saveProjectOrgMeta,
  saveRecentCommands,
} from "./stores/preferences.js";
import type {
  DesktopSettings,
  DesktopTaskEntry,
  NavGroupId,
  NavSection,
  ProjectOrgMeta,
  ResourceProfilePreference,
} from "./types/desktop.js";

const NAV_GROUPS: ReadonlyArray<{
  id: NavGroupId;
  label: string;
  items: ReadonlyArray<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}> = [
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "projects", label: "Projects", icon: FolderGit2 },
      { id: "activity", label: "Activity", icon: Activity },
    ],
  },
  {
    id: "storage",
    label: "Storage",
    items: [
      { id: "storage", label: "Storage Explorer", icon: HardDrive },
      { id: "duplicates", label: "Duplicates", icon: CopyCheck },
      { id: "cleanup", label: "Cleanup", icon: Sparkles },
      { id: "hibernation", label: "Hibernation", icon: Moon },
      { id: "recovery", label: "Recovery", icon: RotateCcw },
    ],
  },
  {
    id: "dependencies",
    label: "Dependencies",
    items: [
      { id: "packages", label: "Packages", icon: Boxes },
      { id: "stores", label: "Shared Store", icon: Database },
      { id: "migration", label: "Migration", icon: ArrowRightLeft },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { id: "performance", label: "Performance", icon: Cpu },
      { id: "tasks", label: "Background Tasks", icon: ListTodo },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

function DesktopShell() {
  const { setTheme } = useOrbitTheme();
  const [settings, setSettings] = React.useState<DesktopSettings>(() => loadDesktopSettings());
  const [onboarded, setOnboarded] = React.useState<boolean>(() => loadOnboardingCompleted());
  const [section, setSection] = React.useState<NavSection>(() =>
    loadLastRoute(loadDesktopSettings().general.startupPage),
  );
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState<boolean>(
    () => loadDesktopSettings().appearance.sidebarCollapsed,
  );
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [recentIds, setRecentIds] = React.useState<string[]>(() => loadRecentCommands());
  const [projectMeta, setProjectMeta] = React.useState<Record<string, ProjectOrgMeta>>(() =>
    loadProjectOrgMeta(),
  );

  const [runtime, setRuntime] = React.useState<DesktopRuntimeStatus | null>(null);
  const [engineHealth, setEngineHealth] = React.useState<NativeEngineHealthDto | null>(null);
  const [bundle, setBundle] = React.useState<OrbitAnalysisBundle | null>(null);
  const [cleanupPlan, setCleanupPlan] = React.useState<CleanupPlanV3 | null>(null);
  const [auditReport, setAuditReport] = React.useState<OperationAuditReport | null>(null);
  const [phase4Bundle, setPhase4Bundle] = React.useState<Phase4AuditBundle | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [tasks, setTasks] = React.useState<DesktopTaskEntry[]>([]);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    void fetchDesktopRuntimeStatus().then(setRuntime);
    void fetchNativeEngineHealth().then(setEngineHealth);
  }, []);

  const updateSettings = React.useCallback((next: DesktopSettings) => {
    setSettings(next);
    saveDesktopSettings(next);
  }, []);

  const navigate = React.useCallback((next: NavSection) => {
    setSection(next);
    saveLastRoute(next);
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      setSettings((s) => {
        const updated = { ...s, appearance: { ...s.appearance, sidebarCollapsed: next } };
        saveDesktopSettings(updated);
        return updated;
      });
      return next;
    });
  }, []);

  const toggleFavorite = React.useCallback((projectId: string) => {
    setProjectMeta((prev) => {
      const cur = prev[projectId] ?? { favorite: false, tags: [] };
      const next = { ...prev, [projectId]: { ...cur, favorite: !cur.favorite } };
      saveProjectOrgMeta(next);
      return next;
    });
  }, []);

  const triggerImport = React.useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileImport = React.useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      setImportError(null);
      const taskId = `imp_${Date.now()}`;
      try {
        const parsed = JSON.parse(await file.text()) as unknown;
        const p4 = Phase4AuditBundleSchema.safeParse(parsed);
        if (p4.success) {
          setPhase4Bundle(p4.data);
          setTasks((prev) => [
            {
              id: taskId,
              label: "Imported Phase 04 Audit Bundle",
              category: "import",
              status: "completed",
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              detail: `${p4.data.stores.length} store(s) loaded locally.`,
            },
            ...prev,
          ]);
          navigate("stores");
          return;
        }
        const cp = CleanupPlanV3Schema.safeParse(parsed);
        if (cp.success) {
          setCleanupPlan(cp.data);
          navigate("cleanup");
          return;
        }
        const ar = OperationAuditReportSchema.safeParse(parsed);
        if (ar.success) {
          setAuditReport(ar.data);
          navigate("recovery");
          return;
        }
        const p2 = OrbitAnalysisBundleSchema.safeParse(parsed);
        if (p2.success) {
          setBundle(p2.data);
          setTasks((prev) => [
            {
              id: taskId,
              label: "Imported Analysis Report",
              category: "import",
              status: "completed",
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              detail: `${p2.data.projects.length} project(s) loaded locally.`,
            },
            ...prev,
          ]);
          navigate("overview");
          return;
        }
        setImportError("Unrecognized JSON report schema. Export a valid Orbit v1-v4 JSON file.");
      } catch (err) {
        setImportError(err instanceof Error ? err.message : "Failed to parse JSON file.");
      }
    },
    [navigate],
  );

  const handleApplyProfile = React.useCallback(async (profile: ResourceProfilePreference) => {
    await setNativeExecutionProfile(profile).catch(() => undefined);
    const updated = await fetchNativeEngineHealth();
    if (updated) setEngineHealth(updated);
  }, []);

  const handleCancelTask = React.useCallback((taskId: string) => {
    void cancelNativeTask(taskId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status: "cancelled", completedAt: new Date().toISOString() } : t,
      ),
    );
  }, []);

  const handleInitialScan = React.useCallback(
    async (roots: string[]) => {
      if (!runtime?.tauriAvailable || roots.length === 0) return;
      const tId = `scan_${Date.now()}`;
      setTasks((prev) => [
        {
          id: tId,
          label: "Initial Native Scan",
          category: "scan",
          status: "running",
          startedAt: new Date().toISOString(),
          completedAt: null,
          detail: `${roots.length} root(s)`,
        },
        ...prev,
      ]);
      const res = await startNativeProjectScan({
        roots,
        maxDepth: settings.directories.maxDepth,
        excludeDirs: settings.directories.excludedDirs,
        measureStorage: true,
        profile: settings.performance.profile,
      });
      setTasks((prev) =>
        prev.map((t) =>
          t.id === tId
            ? {
                ...t,
                status: res.cancelled ? "cancelled" : "completed",
                completedAt: new Date().toISOString(),
                detail: `${res.projects.length} projects in ${res.durationMs}ms`,
              }
            : t,
        ),
      );
    },
    [runtime?.tauriAvailable, settings],
  );

  // Global keyboard shortcut registry (ignores focused text inputs except Escape/Cmd+K)
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (inInput) return;

      if (mod && e.key === ",") {
        e.preventDefault();
        navigate("settings");
      } else if (mod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (mod && e.key === "1") {
        e.preventDefault();
        navigate("overview");
      } else if (mod && e.key === "2") {
        e.preventDefault();
        navigate("projects");
      } else if (mod && e.key === "3") {
        e.preventDefault();
        navigate("storage");
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        triggerImport();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, toggleSidebar, triggerImport]);

  const paletteActions = React.useMemo<PaletteAction[]>(() => {
    const navActions: PaletteAction[] = ALL_NAV_ITEMS.map((item) => ({
      id: `nav:${item.id}`,
      label: item.label,
      category: "Navigation",
      keywords: item.id,
      onSelect: () => navigate(item.id),
    }));
    const projectActions: PaletteAction[] = (bundle?.projects ?? []).slice(0, 30).map((p) => ({
      id: `proj:${p.id}`,
      label: p.name,
      category: "Projects",
      hint: p.packageManager,
      keywords: `${p.path} ${p.frameworks.join(" ")}`,
      onSelect: () => {
        setSearchQuery(p.name);
        navigate("projects");
      },
    }));
    return [
      ...navActions,
      {
        id: "cmd:import",
        label: "Import Orbit JSON Report",
        category: "Commands",
        hint: "Ctrl+Shift+S",
        onSelect: triggerImport,
      },
      {
        id: "cmd:shortcuts",
        label: "Show Keyboard Shortcuts",
        category: "Commands",
        onSelect: () => setShortcutsOpen(true),
      },
      {
        id: "cmd:toggle-sidebar",
        label: "Toggle Sidebar",
        category: "Appearance",
        hint: "Ctrl+B",
        onSelect: toggleSidebar,
      },
      {
        id: "theme:dark",
        label: "Switch Theme: Dark",
        category: "Appearance",
        onSelect: () => setTheme("dark"),
      },
      {
        id: "theme:light",
        label: "Switch Theme: Light",
        category: "Appearance",
        onSelect: () => setTheme("light"),
      },
      {
        id: "theme:system",
        label: "Switch Theme: System",
        category: "Appearance",
        onSelect: () => setTheme("system"),
      },
      ...(["ECO", "BALANCED", "PERFORMANCE"] as const).map((prof) => ({
        id: `profile:${prof}`,
        label: `Set Resource Profile: ${prof}`,
        category: "System" as const,
        onSelect: () => {
          updateSettings({
            ...settings,
            performance: { ...settings.performance, profile: prof },
          });
          void handleApplyProfile(prof);
        },
      })),
      ...projectActions,
    ];
  }, [
    bundle,
    handleApplyProfile,
    navigate,
    setTheme,
    settings,
    toggleSidebar,
    triggerImport,
    updateSettings,
  ]);

  const recordRecent = React.useCallback((id: string) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 8);
      saveRecentCommands(next);
      return next;
    });
  }, []);

  if (!onboarded) {
    return (
      <div className="min-h-screen bg-[var(--orbit-bg)] text-[var(--orbit-fg)]">
        <OnboardingWizard
          settings={settings}
          tauriAvailable={Boolean(runtime?.tauriAvailable)}
          onUpdateSettings={updateSettings}
          onRunInitialScan={handleInitialScan}
          onSkip={() => {
            saveOnboardingCompleted(true);
            setOnboarded(true);
          }}
          onComplete={(target) => {
            saveOnboardingCompleted(true);
            setOnboarded(true);
            if (target) navigate(target);
          }}
        />
      </div>
    );
  }

  const activeLabel = ALL_NAV_ITEMS.find((i) => i.id === section)?.label ?? section;
  const activeTaskCount = tasks.filter((t) => t.status === "running").length;

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--orbit-bg)] text-[var(--orbit-fg)]">
      <a
        href="#orbit-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[var(--orbit-accent)] focus:px-3 focus:py-1.5 focus:text-xs focus:text-white"
      >
        Skip to content
      </a>

      <aside
        aria-label="Primary sidebar"
        className={`flex shrink-0 flex-col border-r border-[var(--orbit-border)] bg-[var(--orbit-sidebar)] transition-[width] duration-150 ${
          sidebarCollapsed ? "w-14" : "w-56"
        }`}
      >
        <div className="flex h-12 items-center justify-between border-b border-[var(--orbit-border)] px-3">
          <div className="flex min-w-0 items-center gap-2">
            <OrbitLogo size={22} />
            {!sidebarCollapsed ? (
              <span className="truncate text-sm font-semibold">{ORBIT_BRAND.name}</span>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={toggleSidebar}
            className="cursor-pointer rounded p-1 text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)]"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav aria-label="Desktop navigation" className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="space-y-0.5">
              {!sidebarCollapsed ? (
                <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--orbit-fg-subtle)]">
                  {group.label}
                </p>
              ) : null}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={sidebarCollapsed ? item.label : undefined}
                    aria-label={item.label}
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigate(item.id)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)] ${
                      active
                        ? "bg-[var(--orbit-accent)]/15 text-[var(--orbit-fg)]"
                        : "text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)]"
                    } ${sidebarCollapsed ? "justify-center" : ""}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed ? <span className="truncate">{item.label}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div
          className={`flex items-center border-t border-[var(--orbit-border)] px-3 py-2 text-[11px] text-[var(--orbit-fg-muted)] ${sidebarCollapsed ? "justify-center" : "justify-between"}`}
        >
          {!sidebarCollapsed ? <span>v{ORBIT_BRAND.version}</span> : null}
          {sidebarCollapsed ? (
            <span
              title={runtime?.tauriAvailable ? "Native" : "Preview"}
              className={`h-2 w-2 rounded-full ${
                runtime?.tauriAvailable ? "bg-[var(--orbit-success)]" : "bg-[var(--orbit-warning)]"
              }`}
            />
          ) : (
            <Badge variant={runtime?.tauriAvailable ? "success" : "warning"}>
              {runtime?.tauriAvailable ? "Native" : "Preview"}
            </Badge>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--orbit-border)] bg-[var(--orbit-bg)] px-5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="text-[var(--orbit-fg-muted)]">Orbit</span>
            <span className="text-[var(--orbit-fg-subtle)]">/</span>
            <h1 className="truncate text-sm font-semibold">{activeLabel}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="hidden cursor-pointer items-center gap-2 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-2.5 py-1 text-xs text-[var(--orbit-fg-muted)] hover:border-[var(--orbit-accent)] sm:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Command palette...</span>
              <kbd className="rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-1 font-mono text-[10px]">
                Ctrl+K
              </kbd>
            </button>
            <Button variant="outline" onClick={triggerImport}>
              <FileUp className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Import Report</span>
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFileImport(e)}
              className="sr-only"
              aria-label="Import Orbit JSON report"
            />
            <button
              type="button"
              aria-label="Show keyboard shortcuts"
              onClick={() => setShortcutsOpen(true)}
              className="cursor-pointer rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-1.5 text-[var(--orbit-fg-muted)] hover:border-[var(--orbit-accent)] hover:text-[var(--orbit-fg)]"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
            <ThemeSwitcher />
          </div>
        </header>

        <main id="orbit-main" className="flex-1 overflow-y-auto p-5">
          {importError ? (
            <p className="mb-4 rounded-md border border-[var(--orbit-error)]/40 bg-[var(--orbit-error)]/10 px-3 py-2 text-xs text-[var(--orbit-error)]">
              {importError}
            </p>
          ) : null}

          <OrbitErrorBoundary scope={activeLabel}>
            {section === "settings" ? (
              <SettingsView
                settings={settings}
                runtime={runtime}
                onUpdate={updateSettings}
                onApplyProfileToNative={handleApplyProfile}
                onRestartOnboarding={() => {
                  saveOnboardingCompleted(false);
                  setOnboarded(false);
                }}
              />
            ) : (
              <WorkspaceViews
                section={section}
                bundle={bundle}
                cleanupPlan={cleanupPlan}
                auditReport={auditReport}
                phase4Bundle={phase4Bundle}
                runtime={runtime}
                engineHealth={engineHealth}
                tasks={tasks}
                settings={settings}
                projectMeta={projectMeta}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onToggleFavorite={toggleFavorite}
                onNavigate={navigate}
                onCancelTask={handleCancelTask}
                onTriggerImport={triggerImport}
              />
            )}
          </OrbitErrorBoundary>
        </main>

        <footer className="flex h-7 shrink-0 items-center justify-between border-t border-[var(--orbit-border)] bg-[var(--orbit-sidebar)] px-4 text-[11px] text-[var(--orbit-fg-muted)]">
          <span>
            {runtime?.tauriAvailable
              ? `Tauri Native (${runtime.os} ${runtime.arch})`
              : "Browser Preview · Zero Server Uploads · Telemetry Off"}
          </span>
          <span>
            Profile: {settings.performance.profile} · Active Tasks: {activeTaskCount}
          </span>
        </footer>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
        recentIds={recentIds}
        onRecordRecent={recordRecent}
        onClearRecent={() => {
          setRecentIds([]);
          saveRecentCommands([]);
        }}
      />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider defaultTheme="dark">
      <DesktopShell />
    </ThemeProvider>
  );
}

export default App;
