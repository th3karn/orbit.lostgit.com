import Link from "next/link";
import { ShieldCheck } from "lucide-react";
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
  title: "Multi-Factor Authentication",
};

export default function MfaPage() {
  const env = getPublicSupabaseEnv();
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--orbit-bg)] px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant={env.state === "CLOUD_CONFIGURED" ? "accent" : "warning"}>
              {env.state === "CLOUD_CONFIGURED" ? "TOTP Ready" : "Cloud Not Configured"}
            </Badge>
            <ShieldCheck className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
          </div>
          <CardTitle className="mt-2 text-xl">Two-Factor Authentication (TOTP)</CardTitle>
          <CardDescription>
            Protect sensitive organization actions with authenticator-app AAL2 verification.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          {env.state === "CLOUD_CONFIGURED"
            ? "TOTP enrollment and verification are enabled in supabase/config.toml. Sign in first to enroll an authenticator factor from Security settings."
            : describeCloudState(env.state)}
        </CardContent>
        <CardFooter className="justify-between">
          <Button asChild variant="outline" size="sm">
            <Link href="/app/settings/security">Security Settings</Link>
          </Button>
          <Link href="/login" className="text-xs text-[var(--orbit-accent)] hover:underline">
            Sign in
          </Link>
        </CardFooter>
      </Card>
    </main>
  );
}
