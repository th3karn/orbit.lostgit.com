import type { Metadata } from "next";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Privacy",
  description: "Accurate local-first data handling and zero-telemetry practices for Orbit.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-14 sm:px-6">
      <Badge variant="success">Telemetry Disabled</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy (Draft)</h1>
      <Card>
        <CardHeader>
          <CardTitle>Actual Local Data Handling</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            • Local scanning stores project indexes inside user-controlled local SQLite AppData.
          </p>
          <p>
            • The web report viewer parses JSON reports entirely in the browser with zero server
            uploads.
          </p>
          <p>
            • Package manager installations contact configured package registries only when
            explicitly invoked by the user.
          </p>
          <p>• Application analytics and telemetry are disabled by default.</p>
        </CardContent>
      </Card>
    </div>
  );
}
