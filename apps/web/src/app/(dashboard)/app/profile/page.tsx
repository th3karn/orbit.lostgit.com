import Link from "next/link";
import { User } from "lucide-react";
import { describeCloudState } from "@orbit/auth";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { ProfileEditor } from "@/components/profile-editor";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Profile",
};

export default async function DashboardProfilePage() {
  const session = await getServerSessionSnapshot();

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Your developer identity, username, bio, timezone, and active session.
          </p>
        </div>
        {session.user ? (
          <Badge variant="success">Signed In</Badge>
        ) : (
          <Badge variant={session.cloudState === "CLOUD_CONFIGURED" ? "neutral" : "warning"}>
            {session.cloudState === "CLOUD_CONFIGURED" ? "Cloud Ready" : session.cloudState}
          </Badge>
        )}
      </div>

      {session.user && session.profile ? (
        <ProfileEditor
          email={session.user.email}
          profile={session.profile}
          publicConfig={session.publicConfig}
        />
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
              <CardTitle className="text-base">
                {session.user ? "Profile unavailable" : "Not signed in"}
              </CardTitle>
            </div>
            <CardDescription>
              {session.user
                ? "Your account is authenticated, but your profile row could not be loaded right now."
                : describeCloudState(session.cloudState)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
            {!session.user ? (
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="primary" size="sm">
                  <Link href="/login?next=/app/profile">Sign in</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/signup">Create account</Link>
                </Button>
              </div>
            ) : (
              <Button asChild variant="outline" size="sm">
                <Link href="/app">Back to Dashboard</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
