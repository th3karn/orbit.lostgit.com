import Link from "next/link";
import { MailCheck } from "lucide-react";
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
  title: "Verify Email",
};

export default function VerifyEmailPage() {
  const env = getPublicSupabaseEnv();
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <div className="flex items-center justify-between">
          <Badge variant={env.state === "CLOUD_CONFIGURED" ? "accent" : "warning"}>
            {env.state === "CLOUD_CONFIGURED" ? "Email Verification" : "Cloud Not Configured"}
          </Badge>
          <MailCheck className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
        </div>
        <CardTitle className="mt-2 text-xl">Verify Your Email</CardTitle>
        <CardDescription>
          Confirm your email address using the link sent by Orbit Cloud authentication.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
        {env.state === "CLOUD_CONFIGURED"
          ? "Check your inbox (or local Inbucket at http://127.0.0.1:54324 when running local Supabase) and follow the confirmation link."
          : describeCloudState(env.state)}
      </CardContent>
      <CardFooter className="justify-between">
        <Button asChild variant="outline" size="sm">
          <Link href="/login">Back to Login</Link>
        </Button>
        <Link
          href="/doc/installation"
          className="text-xs text-[var(--orbit-accent)] hover:underline"
        >
          Use Local CLI
        </Link>
      </CardFooter>
    </Card>
  );
}
