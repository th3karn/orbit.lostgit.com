import type { Metadata } from "next";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact status for Orbit by LostGit Solutions.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-14 sm:px-6">
      <Badge variant="neutral">Contact</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">Contact LostGit Solutions</h1>
      <Card>
        <CardHeader>
          <CardTitle>No Active Web Form Backend</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          A public contact-form backend is not configured yet, so we intentionally avoid simulating
          submissions. Security vulnerability reporting details are maintained in repository{" "}
          <code>SECURITY.md</code>.
        </CardContent>
      </Card>
    </div>
  );
}
