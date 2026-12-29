import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Maintenance Policies & Scheduling" };

export default function DocPoliciesPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Safe Governance</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          Maintenance Policies &amp; Scheduling
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit maintenance policies configure safe defaults (same-volume quarantine, retention
          windows, inactivity day thresholds, lockfile requirements). Optional scheduling is
          strictly disabled by default and never performs background auto-deletion or installs OS
          services without explicit user configuration.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          Default strategy: <code>same-volume-quarantine</code> with 14-day retention reminders.
        </li>
        <li>Default inactivity threshold: 90 days; lockfile required before dependency cleanup.</li>
        <li>Schedule preview (`orbit schedule preview`) remains read-only and plan-focused.</li>
      </ul>
      <CodeBlock
        language="bash"
        title="Inspect policies & scheduling state"
        code={`orbit policy list\norbit policy show default\norbit schedule status\norbit schedule preview\norbit schedule disable`}
      />
    </div>
  );
}
