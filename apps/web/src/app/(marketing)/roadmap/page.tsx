import type { Metadata } from "next";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";
import { ORBIT_ROADMAP } from "@/config/roadmap";

export const metadata: Metadata = {
  title: "Roadmap",
  description: "Honest 15-phase engineering roadmap for Orbit by LostGit Solutions.",
};

export default function RoadmapPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <Badge variant="accent">15-Phase Roadmap</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Development Roadmap</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Statuses reflect verified repository evidence. No unapproved release dates are promised.
        </p>
      </div>

      <div className="space-y-3">
        {ORBIT_ROADMAP.map((item) => (
          <Card key={item.phase}>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">
                  {item.phase}: {item.title}
                </CardTitle>
                <Badge
                  variant={
                    item.status === "Verified"
                      ? "success"
                      : item.status === "In development"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {item.status}
                </Badge>
              </div>
              <CardDescription>{item.summary}</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-[var(--orbit-fg-muted)]">{item.notes}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
