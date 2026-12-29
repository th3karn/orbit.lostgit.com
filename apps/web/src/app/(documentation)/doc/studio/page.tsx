import { STUDIO_DESIGN_TOKENS, STUDIO_LANGUAGE_CAPABILITIES } from "@orbit/studio-contracts";
import { Badge, Card, CardContent, CardHeader, CardTitle, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Orbit Studio Browser IDE",
};

export default function DocStudioPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Orbit Studio</h1>
        <Badge variant="warning">Foundation</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Orbit Studio is the browser-based IDE shell served at{" "}
        <code>/app/workspaces/[id]/studio</code>. Interactive remote files, PTY terminals, and live
        previews require an active Phase 10 isolated workspace runtime and a separate preview origin
        distinct from <code>https://orbit.lostgit.com</code>.
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Design Tokens &amp; Defaults</CardTitle>
        </CardHeader>
        <CardContent className="font-mono text-xs text-[var(--orbit-fg-muted)]">
          appBg={STUDIO_DESIGN_TOKENS.appBg} · editorBg={STUDIO_DESIGN_TOKENS.editorBg} · accent=
          {STUDIO_DESIGN_TOKENS.accent} · fontSize={STUDIO_DESIGN_TOKENS.defaultFontSize}px /{" "}
          {STUDIO_DESIGN_TOKENS.defaultLineHeight}px
        </CardContent>
      </Card>
      <div className="grid gap-2 sm:grid-cols-3">
        {STUDIO_LANGUAGE_CAPABILITIES.map((l) => (
          <div key={l.id} className="rounded border border-[var(--orbit-border)] p-2 text-xs">
            <p className="font-medium">{l.label}</p>
            <p className="text-[var(--orbit-fg-muted)]">completion: {l.completion}</p>
          </div>
        ))}
      </div>
      <CodeBlock
        title="Studio Verification & Preflight Commands"
        language="powershell"
        code={`pnpm check:studio\npnpm studio:doctor\npnpm dev:workspace-agent\npnpm dev:realtime-gateway\npnpm dev:preview-gateway`}
      />
    </article>
  );
}
