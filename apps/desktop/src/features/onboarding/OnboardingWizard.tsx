import React from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  Orbit,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  OrbitLogo,
} from "@orbit/ui";
import type { DesktopSettings, ResourceProfilePreference } from "../../types/desktop.js";

const STEPS = [
  "Welcome",
  "Directories",
  "Resources",
  "Privacy",
  "Initial Scan",
  "Summary",
] as const;

interface OnboardingWizardProps {
  settings: DesktopSettings;
  tauriAvailable: boolean;
  onUpdateSettings: (next: DesktopSettings) => void;
  onComplete: (openSection?: "overview" | "projects" | "duplicates") => void;
  onSkip: () => void;
  onRunInitialScan: (roots: string[]) => Promise<void>;
}

export function OnboardingWizard({
  settings,
  tauriAvailable,
  onUpdateSettings,
  onComplete,
  onSkip,
  onRunInitialScan,
}: OnboardingWizardProps) {
  const [step, setStep] = React.useState(0);
  const [dirInput, setDirInput] = React.useState("");
  const [dirError, setDirError] = React.useState<string | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [scanNote, setScanNote] = React.useState<string | null>(null);

  const addRoot = () => {
    const trimmed = dirInput.trim();
    if (!trimmed) {
      setDirError("Enter a valid directory path.");
      return;
    }
    const lower = trimmed.toLowerCase();
    if (settings.directories.approvedRoots.some((r) => r.toLowerCase() === lower)) {
      setDirError("Directory is already added.");
      return;
    }
    onUpdateSettings({
      ...settings,
      directories: {
        ...settings.directories,
        approvedRoots: [...settings.directories.approvedRoots, trimmed],
      },
    });
    setDirInput("");
    setDirError(null);
  };

  const removeRoot = (target: string) => {
    onUpdateSettings({
      ...settings,
      directories: {
        ...settings.directories,
        approvedRoots: settings.directories.approvedRoots.filter((r) => r !== target),
      },
    });
  };

  const handleStartScan = async () => {
    setScanning(true);
    setScanNote(null);
    try {
      await onRunInitialScan(settings.directories.approvedRoots);
      setScanNote(
        tauriAvailable
          ? "Scan dispatched to native engine."
          : "Browser preview cannot scan local disk directly; import an Orbit JSON report on the dashboard or launch via Tauri 2.",
      );
    } catch (err) {
      setScanNote(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
      setStep(5);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <OrbitLogo size={26} />
          <div>
            <p className="text-sm font-semibold">Orbit Desktop Setup</p>
            <p className="text-xs text-[var(--orbit-fg-muted)]">
              Step {step + 1} of {STEPS.length} — {STEPS[step]}
            </p>
          </div>
        </div>
        <Button variant="ghost" onClick={onSkip}>
          Skip for now
        </Button>
      </div>

      <div className="mb-6 flex gap-1.5" aria-label="Onboarding progress">
        {STEPS.map((label, idx) => (
          <div
            key={label}
            className={`h-1 flex-1 rounded-full ${
              idx <= step ? "bg-[var(--orbit-accent)]" : "bg-[var(--orbit-border)]"
            }`}
          />
        ))}
      </div>

      <Card>
        {step === 0 ? (
          <>
            <CardHeader>
              <CardTitle>Welcome to Orbit by LostGit Solutions</CardTitle>
              <CardDescription>
                Install once. Build everywhere. Local-first dependency storage intelligence without
                requiring accounts, subscriptions, or telemetry.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-[var(--orbit-fg-muted)]">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3">
                  <p className="font-medium text-[var(--orbit-fg)]">Discover &amp; Measure</p>
                  <p className="mt-1">
                    Separate logical sizes from shared hard-linked identities and real allocation.
                  </p>
                </div>
                <div className="rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3">
                  <p className="font-medium text-[var(--orbit-fg)]">
                    Safe Hibernation &amp; Sharing
                  </p>
                  <p className="mt-1">
                    Preview cleanup plans, quarantine reversibly, and evaluate pnpm sharing safely.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 text-[var(--orbit-success)]">
                <ShieldCheck className="h-4 w-4" />
                <span>Zero accounts required · Zero telemetry · Read-only by default</span>
              </div>
            </CardContent>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <CardHeader>
              <CardTitle>Select Development Directories</CardTitle>
              <CardDescription>
                Orbit never scans your entire computer automatically. Approve specific roots only.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  aria-label="Development root path"
                  placeholder="e.g. D:\\Projects"
                  value={dirInput}
                  onChange={(e) => setDirInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addRoot();
                    }
                  }}
                />
                <Button type="button" onClick={addRoot}>
                  <FolderPlus className="h-4 w-4" />
                  <span>Add</span>
                </Button>
              </div>
              {dirError ? <p className="text-xs text-[var(--orbit-error)]">{dirError}</p> : null}
              <div className="space-y-1.5">
                {settings.directories.approvedRoots.length === 0 ? (
                  <p className="rounded border border-dashed border-[var(--orbit-border)] p-4 text-center text-xs text-[var(--orbit-fg-muted)]">
                    No approved directories added yet. You can add them later in Settings.
                  </p>
                ) : (
                  settings.directories.approvedRoots.map((root) => (
                    <div
                      key={root}
                      className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-mono">{root}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${root}`}
                        onClick={() => removeRoot(root)}
                        className="cursor-pointer text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <CardHeader>
              <CardTitle>Choose Resource Profile</CardTitle>
              <CardDescription>
                Balanced mode keeps your IDE and dev servers responsive while analyzing.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2.5 sm:grid-cols-2">
              {(
                [
                  { id: "ECO", desc: "1 traversal / 1 hashing worker — low-end laptops" },
                  { id: "BALANCED", desc: "Recommended default — predictable throughput" },
                  { id: "PERFORMANCE", desc: "Higher concurrency for desktop workstations" },
                  { id: "CUSTOM", desc: "Configure explicit limits in Settings" },
                ] as const
              ).map((item) => {
                const selected = settings.performance.profile === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        performance: {
                          ...settings.performance,
                          profile: item.id as ResourceProfilePreference,
                        },
                      })
                    }
                    className={`cursor-pointer rounded-md border p-3 text-left transition-colors ${
                      selected
                        ? "border-[var(--orbit-accent)] bg-[var(--orbit-accent)]/10"
                        : "border-[var(--orbit-border)] bg-[var(--orbit-elevated)] hover:border-[var(--orbit-fg-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{item.id}</span>
                      {item.id === "BALANCED" ? <Badge variant="accent">Default</Badge> : null}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--orbit-fg-muted)]">{item.desc}</p>
                  </button>
                );
              })}
            </CardContent>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <CardHeader>
              <CardTitle>Privacy &amp; Background Defaults</CardTitle>
              <CardDescription>
                All destructive and background features remain disabled until you opt in.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3">
                <div>
                  <p className="font-medium">Telemetry</p>
                  <p className="text-[var(--orbit-fg-muted)]">Always disabled in local builds.</p>
                </div>
                <Badge variant="success">Disabled</Badge>
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3">
                <div>
                  <p className="font-medium">Optional Native Notifications</p>
                  <p className="text-[var(--orbit-fg-muted)]">
                    Alert on scan completion or recovery warnings.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.notifications.enabled}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      notifications: { ...settings.notifications, enabled: e.target.checked },
                    })
                  }
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3">
                <div>
                  <p className="font-medium">Optional Filesystem Monitoring</p>
                  <p className="text-[var(--orbit-fg-muted)]">
                    Disabled by default; no OS daemon installed.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.background.watcherEnabled}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      background: { ...settings.background, watcherEnabled: e.target.checked },
                    })
                  }
                />
              </label>
            </CardContent>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <CardHeader>
              <CardTitle>Initial Scan</CardTitle>
              <CardDescription>
                {tauriAvailable
                  ? "Ready to run a read-only discovery scan across your approved roots."
                  : "Browser preview mode cannot access local folders directly. Continue to import real Orbit JSON exports."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 py-4 text-center text-xs">
              <Orbit className="h-8 w-8 text-[var(--orbit-accent)]" />
              <p className="text-[var(--orbit-fg-muted)]">
                Approved roots: <strong>{settings.directories.approvedRoots.length}</strong> ·
                Profile: <strong>{settings.performance.profile}</strong>
              </p>
              <Button disabled={scanning} onClick={() => void handleStartScan()}>
                <span>
                  {scanning
                    ? "Running..."
                    : tauriAvailable
                      ? "Start Read-Only Scan"
                      : "Continue to Summary"}
                </span>
              </Button>
            </CardContent>
          </>
        ) : null}

        {step === 5 ? (
          <>
            <CardHeader>
              <div className="flex items-center gap-2 text-[var(--orbit-success)]">
                <CheckCircle2 className="h-5 w-5" />
                <CardTitle>Orbit Desktop Ready</CardTitle>
              </div>
              <CardDescription>
                {scanNote ??
                  "Setup saved locally. Restart onboarding anytime under Settings → General."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button onClick={() => onComplete("overview")}>Open Dashboard</Button>
              <Button variant="outline" onClick={() => onComplete("projects")}>
                Review Projects
              </Button>
              <Button variant="outline" onClick={() => onComplete("duplicates")}>
                Analyze Duplicates
              </Button>
            </CardContent>
          </>
        ) : null}

        <div className="flex items-center justify-between border-t border-[var(--orbit-border)] px-6 py-3">
          <Button
            variant="ghost"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </Button>
          {step < 4 ? (
            <Button onClick={() => setStep((s) => Math.min(5, s + 1))}>
              <span>Next</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
