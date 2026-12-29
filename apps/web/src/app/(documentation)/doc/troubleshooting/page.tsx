import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Troubleshooting",
};

export default function DocTroubleshootingPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Available</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Troubleshooting</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Common environment and storage reporting questions on Windows, macOS, and Linux.
        </p>
      </div>

      <div className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-base font-semibold text-[var(--orbit-fg)]">
          1. Next.js build warns about NODE_ENV=development
        </h2>
        <p>
          If your Windows shell defines `NODE_ENV=development` globally, clear it before building:
        </p>
        <CodeBlock
          language="powershell"
          code={`Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue\npnpm build:web`}
        />
      </div>

      <div className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-base font-semibold text-[var(--orbit-fg)]">
          2. Physical allocation shows &quot;Unavailable&quot; on Windows
        </h2>
        <p>
          Node.js `fs.lstat` exposes NTFS `dev` and `ino` for hard-link deduplication, while
          `blocks` is `0` on Windows. Native Win32 allocation queries arrive in Phase 05.
        </p>
      </div>

      <div className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-base font-semibold text-[var(--orbit-fg)]">
          3. Cargo check fails with linker &quot;link.exe&quot; not found
        </h2>
        <p>
          Install Visual Studio Build Tools with the &quot;Desktop development with C++&quot;
          workload on Windows before running `pnpm rust:check` or `tauri build`.
        </p>
      </div>
    </div>
  );
}
