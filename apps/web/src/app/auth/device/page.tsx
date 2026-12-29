import Link from "next/link";
import { Laptop } from "lucide-react";
import { describeCloudState } from "@orbit/auth";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const metadata = {
  title: "Authorize Device",
};

export default function DeviceAuthPage() {
  const env = getPublicSupabaseEnv();
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--orbit-bg)] px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant={env.state === "CLOUD_CONFIGURED" ? "accent" : "warning"}>
              {env.state === "CLOUD_CONFIGURED" ? "Device Linking" : "Cloud Not Configured"}
            </Badge>
            <Laptop className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
          </div>
          <CardTitle className="mt-2 text-xl">Link Desktop or CLI Device</CardTitle>
          <CardDescription>
            Browser-assisted device authorization lets Orbit Desktop and CLI opt into cloud sync
            without exposing passwords.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            {env.state === "CLOUD_CONFIGURED"
              ? "Device codes are hashed in orbit_private.device_authorizations. Sign in and review requested scopes before approving any device."
              : describeCloudState(env.state)}
          </p>
          <p className="text-xs">
            Local CLI commands (scan, analyze, duplicates, clean, migrate) never require device
            authorization.
          </p>
        </CardContent>
        <CardFooter className="justify-between">
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/devices">Manage Devices</Link>
          </Button>
          <Link href="/doc/cli" className="text-xs text-[var(--orbit-accent)] hover:underline">
            CLI Reference
          </Link>
        </CardFooter>
      </Card>
    </main>
  );
}
