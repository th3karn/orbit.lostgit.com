import React from "react";
import { Download, FolderPlus, RotateCcw, Shield, Trash2 } from "lucide-react";
import { ORBIT_BRAND } from "@orbit/config";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  useOrbitTheme,
} from "@orbit/ui";
import type { DesktopRuntimeStatus } from "../../bridge/native-bridge.js";
import {
  DEFAULT_DESKTOP_SETTINGS,
  type DesktopSettings,
  type ResourceProfilePreference,
} from "../../types/desktop.js";

const SETTINGS_GROUPS = [
  "General",
  "Appearance",
  "Directories",
  "Storage",
  "Dependencies",
  "Performance",
  "Background",
  "Cleanup & Recovery",
  "Notifications",
  "Privacy",
  "Integrations",
  "About",
] as const;

type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

interface SettingsViewProps {
  settings: DesktopSettings;
  runtime: DesktopRuntimeStatus | null;
  onUpdate: (next: DesktopSettings) => void;
  onRestartOnboarding: () => void;
  onApplyProfileToNative: (profile: ResourceProfilePreference) => Promise<void>;
}

export function SettingsView({
  settings,
  runtime,
  onUpdate,
  onRestartOnboarding,
  onApplyProfileToNative,
}: SettingsViewProps) {
  const { theme, setTheme } = useOrbitTheme();
  const [group, setGroup] = React.useState<SettingsGroup>("General");
  const [rootInput, setRootInput] = React.useState("");
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  const exportRedactedDiagnostics = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      orbitVersion: ORBIT_BRAND.version,
      runtime: runtime
        ? {
            tauriAvailable: runtime.tauriAvailable,
            os: runtime.os,
            arch: runtime.arch,
            protocolVersion: runtime.protocolVersion,
            logicalCpus: runtime.logicalCpus,
          }
        : null,
      profile: settings.performance.profile,
      telemetryEnabled: false,
      redacted: true,
      approvedRootCount: settings.directories.approvedRoots.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orbit-diagnostics-redacted.json";
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg("Exported local redacted diagnostic JSON.");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[200px_1fr]">
      <nav aria-label="Settings categories" className="flex flex-wrap gap-1 lg:flex-col">
        {SETTINGS_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => {
              setGroup(g);
              setStatusMsg(null);
            }}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
              group === g
                ? "bg-[var(--orbit-accent)]/15 text-[var(--orbit-fg)]"
                : "text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)]"
            }`}
          >
            {g}
          </button>
        ))}
      </nav>

      <div className="space-y-4">
        {statusMsg ? (
          <p className="rounded-md border border-[var(--orbit-success)]/40 bg-[var(--orbit-success)]/10 px-3 py-2 text-xs text-[var(--orbit-success)]">
            {statusMsg}
          </p>
        ) : null}

        {group === "General" ? (
          <Card>
            <CardHeader>
              <CardTitle>General</CardTitle>
              <CardDescription>Startup, close behavior, and onboarding controls.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-4">
                <span>Window close behavior</span>
                <select
                  aria-label="Window close behavior"
                  value={settings.general.closeBehavior}
                  onChange={(e) =>
                    onUpdate({
                      ...settings,
                      general: {
                        ...settings.general,
                        closeBehavior: e.target
                          .value as DesktopSettings["general"]["closeBehavior"],
                      },
                    })
                  }
                  className="rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-2 py-1 text-xs"
                >
                  <option value="ask">Ask if tasks active</option>
                  <option value="exit">Exit application</option>
                  <option value="tray">Minimize to tray (when supported)</option>
                </select>
              </div>
              <div className="flex items-center justify-between border-t border-[var(--orbit-border)] pt-3">
                <div>
                  <p className="font-medium">First-time onboarding</p>
                  <p className="text-[var(--orbit-fg-muted)]">Re-run the setup wizard.</p>
                </div>
                <Button variant="outline" onClick={onRestartOnboarding}>
                  Restart Onboarding
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {group === "Appearance" ? (
          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Theme mode, density, and motion preferences.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span>Theme mode</span>
                <div className="flex gap-1.5">
                  {(["dark", "light", "system"] as const).map((t) => (
                    <Button
                      key={t}
                      variant={theme === t ? "primary" : "outline"}
                      onClick={() => {
                        setTheme(t);
                        onUpdate({
                          ...settings,
                          appearance: { ...settings.appearance, theme: t },
                        });
                      }}
                    >
                      <span className="capitalize">{t}</span>
                    </Button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Interface density</span>
                <div className="flex gap-1.5">
                  {(["compact", "comfortable"] as const).map((d) => (
                    <Button
                      key={d}
                      variant={settings.appearance.density === d ? "primary" : "outline"}
                      onClick={() =>
                        onUpdate({
                          ...settings,
                          appearance: { ...settings.appearance, density: d },
                        })
                      }
                    >
                      <span className="capitalize">{d}</span>
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {group === "Directories" ? (
          <Card>
            <CardHeader>
              <CardTitle>Approved Project Directories</CardTitle>
              <CardDescription>Orbit only scans explicitly approved directories.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex gap-2">
                <Input
                  aria-label="Add project root"
                  placeholder="D:\\Projects"
                  value={rootInput}
                  onChange={(e) => setRootInput(e.target.value)}
                />
                <Button
                  onClick={() => {
                    const v = rootInput.trim();
                    if (!v) return;
                    onUpdate({
                      ...settings,
                      directories: {
                        ...settings.directories,
                        approvedRoots: [...settings.directories.approvedRoots, v],
                      },
                    });
                    setRootInput("");
                  }}
                >
                  <FolderPlus className="h-4 w-4" />
                  <span>Add</span>
                </Button>
              </div>
              {settings.directories.approvedRoots.map((r) => (
                <div
                  key={r}
                  className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5"
                >
                  <span className="truncate font-mono">{r}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${r}`}
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        directories: {
                          ...settings.directories,
                          approvedRoots: settings.directories.approvedRoots.filter((x) => x !== r),
                        },
                      })
                    }
                    className="cursor-pointer text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-error)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {group === "Performance" ? (
          <Card>
            <CardHeader>
              <CardTitle>Native Resource Profile</CardTitle>
              <CardDescription>
                Choose how aggressively Orbit schedules directory traversal and hashing workers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                {(["ECO", "BALANCED", "PERFORMANCE", "CUSTOM"] as const).map((p) => (
                  <Button
                    key={p}
                    variant={settings.performance.profile === p ? "primary" : "outline"}
                    onClick={() => {
                      onUpdate({
                        ...settings,
                        performance: { ...settings.performance, profile: p },
                      });
                      void onApplyProfileToNative(p).then(() =>
                        setStatusMsg(`Active resource profile set to ${p}.`),
                      );
                    }}
                  >
                    {p}
                  </Button>
                ))}
              </div>
              <p className="text-[var(--orbit-fg-muted)]">
                Advisory soft budgets guide queue depth and buffer pools; hard OS caps are not
                claimed.
              </p>
            </CardContent>
          </Card>
        ) : null}

        {group === "Privacy" ? (
          <Card>
            <CardHeader>
              <CardTitle>Privacy &amp; Local Diagnostics</CardTitle>
              <CardDescription>
                Telemetry is disabled by default. Export redacted diagnostics locally only.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[var(--orbit-success)]" />
                  <span>Application telemetry</span>
                </div>
                <Badge variant="success">Always Disabled</Badge>
              </div>
              <Button variant="outline" onClick={exportRedactedDiagnostics}>
                <Download className="h-4 w-4" />
                <span>Export Redacted Diagnostics JSON</span>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {group === "About" ? (
          <Card>
            <CardHeader>
              <CardTitle>About Orbit</CardTitle>
              <CardDescription>
                {ORBIT_BRAND.name} by {ORBIT_BRAND.organization} — {ORBIT_BRAND.tagline}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
              <div className="flex justify-between">
                <span>Version</span>
                <span className="font-mono text-[var(--orbit-fg)]">v{ORBIT_BRAND.version}</span>
              </div>
              <div className="flex justify-between">
                <span>Runtime</span>
                <span className="font-mono text-[var(--orbit-fg)]">
                  {runtime?.tauriAvailable ? `${runtime.os} (${runtime.arch})` : "Browser Preview"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Auto-Updater</span>
                <Badge variant="warning">Pending signing keys &amp; hosting</Badge>
              </div>
              <div className="flex justify-between">
                <span>License</span>
                <span>Pending owner approval (Apache-2.0 / AGPL-3.0)</span>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {group !== "General" &&
        group !== "Appearance" &&
        group !== "Directories" &&
        group !== "Performance" &&
        group !== "Privacy" &&
        group !== "About" ? (
          <Card>
            <CardHeader>
              <CardTitle>{group}</CardTitle>
              <CardDescription>
                Safe defaults enforced. Native runtime mutations require explicit plan review.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
              {group === "Storage" ? (
                <p>
                  Default measurement mode:{" "}
                  <strong className="text-[var(--orbit-fg)]">
                    {settings.storage.defaultMeasurementMode}
                  </strong>{" "}
                  · Duplicate mode:{" "}
                  <strong className="text-[var(--orbit-fg)]">
                    {settings.storage.duplicateMode}
                  </strong>
                </p>
              ) : null}
              {group === "Dependencies" ? (
                <p>
                  Lifecycle scripts disabled by default:{" "}
                  <Badge variant="success">
                    {settings.dependencies.disableScriptsByDefault ? "Protected" : "Opt-in"}
                  </Badge>
                </p>
              ) : null}
              {group === "Background" ? (
                <p>
                  Filesystem watcher:{" "}
                  <strong className="text-[var(--orbit-fg)]">
                    {settings.background.watcherEnabled ? "Enabled (user opt-in)" : "Disabled"}
                  </strong>{" "}
                  · Persistent OS services are never installed automatically.
                </p>
              ) : null}
              {group === "Cleanup & Recovery" ? (
                <p>
                  Strategy:{" "}
                  <strong className="text-[var(--orbit-fg)]">same-volume-quarantine</strong> ·
                  Retention reminder:{" "}
                  <strong className="text-[var(--orbit-fg)]">
                    {settings.cleanup.retentionReminderDays} days
                  </strong>
                  . Fundamental safety protections cannot be disabled.
                </p>
              ) : null}
              {group === "Notifications" ? (
                <label className="flex cursor-pointer items-center justify-between">
                  <span>Enable native notifications (when permitted by OS)</span>
                  <input
                    type="checkbox"
                    checked={settings.notifications.enabled}
                    onChange={(e) =>
                      onUpdate({
                        ...settings,
                        notifications: { ...settings.notifications, enabled: e.target.checked },
                      })
                    }
                  />
                </label>
              ) : null}
              {group === "Integrations" ? (
                <div className="space-y-2">
                  <p>
                    Configured editor:{" "}
                    <span className="font-mono text-[var(--orbit-fg)]">
                      {settings.integrations.configuredEditor}
                    </span>{" "}
                    (trusted executable only; arbitrary shell strings blocked).
                  </p>
                  <div className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-2.5">
                    <span>GitHub App integration (read-only metadata)</span>
                    <Badge variant="warning">Not Connected (Optional)</Badge>
                  </div>
                  <p>
                    Zero GitHub App secrets or installation tokens are stored in Orbit Desktop. All
                    local project discovery, storage, cleanup, hibernation, and native diagnostics
                    operate offline without GitHub.
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <div className="flex justify-end">
          <Button
            variant="ghost"
            onClick={() => {
              onUpdate(DEFAULT_DESKTOP_SETTINGS);
              setTheme(DEFAULT_DESKTOP_SETTINGS.appearance.theme);
              setStatusMsg("Restored default settings.");
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
