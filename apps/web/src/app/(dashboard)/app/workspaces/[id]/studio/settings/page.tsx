import Link from "next/link";
import { DEFAULT_STUDIO_SHORTCUTS, STUDIO_DESIGN_TOKENS } from "@orbit/studio-contracts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

export const metadata = {
  title: "Orbit Studio Settings",
};

export default async function StudioSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orbit Studio Settings</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{id}</p>
        </div>
        <Badge variant="neutral">Orbit Dark Defaults</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Editor Defaults</CardTitle>
          <CardDescription>
            Font {STUDIO_DESIGN_TOKENS.defaultFontSize}px · Line height{" "}
            {STUDIO_DESIGN_TOKENS.defaultLineHeight}px · Tab size{" "}
            {STUDIO_DESIGN_TOKENS.defaultTabSize} spaces
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {DEFAULT_STUDIO_SHORTCUTS.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between border-b border-[var(--orbit-border)] pb-1.5 last:border-0"
            >
              <span>
                {s.category}: {s.label}
              </span>
              <kbd className="font-mono text-[var(--orbit-fg-muted)]">{s.binding}</kbd>
            </div>
          ))}
          <div className="pt-3">
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/workspaces/${encodeURIComponent(id)}/studio`}>Back to Studio</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
