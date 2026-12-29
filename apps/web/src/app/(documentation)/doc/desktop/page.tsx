import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Desktop Documentation",
};

export default function DocDesktopPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="warning">Foundation</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Orbit Desktop</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit Desktop lives in <code className="font-mono text-xs">apps/desktop</code> using Tauri
          2, React, Vite, and shared <code className="font-mono text-xs">@orbit/ui</code>{" "}
          components. Native filesystem access is isolated inside the Rust Tauri backend with
          minimal explicit capability permissions.
        </p>
      </div>

      <CodeBlock
        language="bash"
        title="Run Desktop Frontend Shell"
        code={`pnpm dev:desktop\npnpm build:desktop`}
      />

      <div className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-base font-semibold text-[var(--orbit-fg)]">
          Native Packaging Prerequisites
        </h2>
        <p>
          Full native Tauri bundling requires Rust (<code className="font-mono text-xs">rustc</code>{" "}
          / <code className="font-mono text-xs">cargo</code>), Windows MSVC C++ Build Tools +
          WebView2 (or GTK/WebKitGTK on Linux, Xcode Command Line Tools on macOS).
        </p>
      </div>
    </div>
  );
}
