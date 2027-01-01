import Link from "next/link";
import { AlertTriangle } from "lucide-react";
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
import { AuthErrorBanner } from "@/components/auth-error-banner";

export const metadata = {
  title: "Authentication Error",
};

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--orbit-bg)] px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant="error">Auth Error</Badge>
            <AlertTriangle className="h-4 w-4 text-[var(--orbit-error)]" />
          </div>
          <CardTitle className="mt-2 text-xl">Authentication Failed</CardTitle>
          <CardDescription>
            <AuthErrorBanner serverReason={params.reason ?? null} />
          </CardDescription>
        </CardHeader>
        <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
          Local Orbit CLI and Desktop scanning do not depend on cloud authentication and continue to
          work normally offline.
        </CardContent>
        <CardFooter className="justify-between">
          <Button asChild variant="primary" size="sm">
            <Link href="/login">Return to Login</Link>
          </Button>
          <Link href="/" className="text-xs hover:text-[var(--orbit-fg)]">
            Homepage
          </Link>
        </CardFooter>
      </Card>
    </main>
  );
}
