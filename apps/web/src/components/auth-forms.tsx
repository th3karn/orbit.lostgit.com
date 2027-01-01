"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  GitBranch,
  Globe,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
} from "lucide-react";
import {
  ForgotPasswordInputSchema,
  LoginInputSchema,
  ResetPasswordInputSchema,
  SignupInputSchema,
  describeCloudState,
  sanitizeRedirectPath,
  type CloudRuntimeState,
} from "@orbit/auth";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
} from "@orbit/ui";
import { createOrbitBrowserClient, type BrowserSupabasePublicConfig } from "@/lib/supabase/client";

interface CloudStatusProps {
  readonly cloudState: CloudRuntimeState;
  readonly publicConfig?: BrowserSupabasePublicConfig | null;
  readonly nextPath?: string;
}

function browserUnavailableMessage(cloudState: CloudRuntimeState): string {
  if (cloudState === "CLOUD_CONFIGURED") {
    return "Browser authentication client is unavailable. Please reload after confirming public Supabase configuration.";
  }
  return describeCloudState(cloudState);
}

function CloudStatusBanner({ cloudState }: { cloudState: CloudRuntimeState }) {
  if (cloudState === "CLOUD_CONFIGURED") {
    return null;
  }
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3 text-xs text-[var(--orbit-fg-muted)]"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--orbit-warning)]" />
      <span>{describeCloudState(cloudState)}</span>
    </div>
  );
}

export function LoginForm({ cloudState, publicConfig, nextPath }: CloudStatusProps) {
  const configured = cloudState === "CLOUD_CONFIGURED";
  const safeNext = sanitizeRedirectPath(nextPath, "/app");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    const parsed = LoginInputSchema.safeParse({ email, password, next: safeNext });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please enter valid credentials.");
      return;
    }

    const supabase = createOrbitBrowserClient(publicConfig);
    if (!supabase) {
      setError(browserUnavailableMessage(cloudState));
      return;
    }

    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (authError) {
        setError(authError.message);
        return;
      }
      setMessage("Signed in. Redirecting...");
      window.location.assign(safeNext);
    } finally {
      setSubmitting(false);
    }
  }

  async function signInWithOAuth(provider: "github" | "google") {
    setError(null);
    const supabase = createOrbitBrowserClient(publicConfig);
    if (!supabase) {
      setError(browserUnavailableMessage(cloudState));
      return;
    }
    const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: callbackUrl },
    });
    if (oauthError) {
      setError(oauthError.message);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <div className="flex items-center justify-between">
          <Badge variant={configured ? "success" : "warning"}>
            {configured ? "Supabase Auth" : "Cloud Not Configured"}
          </Badge>
          <Lock className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
        </div>
        <h1 className="mt-2 text-xl font-semibold leading-tight tracking-tight">
          Sign in to Orbit Cloud
        </h1>
        <CardDescription>
          Optional account access for cloud settings sync, organizations, and device management. No
          account is required to run Orbit locally.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CloudStatusBanner cloudState={cloudState} />
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="text-xs font-medium text-[var(--orbit-fg-muted)]"
            >
              Email
            </label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="you@lostgit.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!configured || submitting}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-[var(--orbit-fg-muted)]"
              >
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-[var(--orbit-accent)] hover:underline"
              >
                Forgot?
              </Link>
            </div>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!configured || submitting}
            />
          </div>
          {error ? <p className="text-xs text-[var(--orbit-error)]">{error}</p> : null}
          {message ? <p className="text-xs text-[var(--orbit-success)]">{message}</p> : null}
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={!configured || submitting}
          >
            {submitting ? "Signing in..." : configured ? "Sign in" : "Authentication Unavailable"}
          </Button>
        </form>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!configured || submitting}
            onClick={() => void signInWithOAuth("github")}
          >
            <GitBranch className="h-3.5 w-3.5" />
            GitHub
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!configured || submitting}
            onClick={() => void signInWithOAuth("google")}
          >
            <Globe className="h-3.5 w-3.5" />
            Google
          </Button>
        </div>
      </CardContent>
      <CardFooter className="justify-between text-xs text-[var(--orbit-fg-muted)]">
        <Link href="/doc/installation" className="text-[var(--orbit-accent)] hover:underline">
          Use Orbit CLI locally
        </Link>
        <Link href="/signup" className="hover:text-[var(--orbit-fg)]">
          Create account
        </Link>
      </CardFooter>
    </Card>
  );
}

export function SignupForm({ cloudState, publicConfig }: CloudStatusProps) {
  const configured = cloudState === "CLOUD_CONFIGURED";
  const [displayName, setDisplayName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    const parsed = SignupInputSchema.safeParse({ displayName, email, password, acceptTerms });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please complete all fields.");
      return;
    }

    const supabase = createOrbitBrowserClient(publicConfig);
    if (!supabase) {
      setError(browserUnavailableMessage(cloudState));
      return;
    }

    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          data: { display_name: parsed.data.displayName },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/app`,
        },
      });
      if (authError) {
        setError(authError.message);
        return;
      }
      setMessage("Check your inbox to verify your email address before signing in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <div className="flex items-center justify-between">
          <Badge variant={configured ? "success" : "warning"}>
            {configured ? "Supabase Auth" : "Cloud Not Configured"}
          </Badge>
          <ShieldCheck className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
        </div>
        <CardTitle className="mt-2 text-xl">Create Orbit Account</CardTitle>
        <CardDescription>
          Register for optional Orbit Cloud features. Local scanning and storage reports never
          require an account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CloudStatusBanner cloudState={cloudState} />
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="signup-name"
              className="text-xs font-medium text-[var(--orbit-fg-muted)]"
            >
              Display Name
            </label>
            <Input
              id="signup-name"
              placeholder="Alex Developer"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={!configured || submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="signup-email"
              className="text-xs font-medium text-[var(--orbit-fg-muted)]"
            >
              Email
            </label>
            <Input
              id="signup-email"
              type="email"
              autoComplete="email"
              placeholder="developer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!configured || submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="signup-password"
              className="text-xs font-medium text-[var(--orbit-fg-muted)]"
            >
              Password (min 10 characters)
            </label>
            <Input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!configured || submitting}
            />
          </div>
          <label className="flex items-start gap-2 text-xs text-[var(--orbit-fg-muted)]">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              disabled={!configured || submitting}
              className="mt-0.5"
            />
            <span>
              I agree to the{" "}
              <Link href="/terms" className="underline hover:text-[var(--orbit-fg)]">
                Terms of Use
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline hover:text-[var(--orbit-fg)]">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {error ? <p className="text-xs text-[var(--orbit-error)]">{error}</p> : null}
          {message ? <p className="text-xs text-[var(--orbit-success)]">{message}</p> : null}
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={!configured || submitting}
          >
            {submitting
              ? "Creating account..."
              : configured
                ? "Create account"
                : "Registration Unavailable"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-between text-xs text-[var(--orbit-fg-muted)]">
        <Link href="/app" className="text-[var(--orbit-accent)] hover:underline">
          View Dashboard
        </Link>
        <Link href="/login" className="hover:text-[var(--orbit-fg)]">
          Back to Login
        </Link>
      </CardFooter>
    </Card>
  );
}

export function ForgotPasswordForm({ cloudState, publicConfig }: CloudStatusProps) {
  const configured = cloudState === "CLOUD_CONFIGURED";
  const [email, setEmail] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const parsed = ForgotPasswordInputSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    const supabase = createOrbitBrowserClient(publicConfig);
    if (!supabase) {
      setError(browserUnavailableMessage(cloudState));
      return;
    }
    setSubmitting(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      if (resetError) {
        setError(resetError.message);
        return;
      }
      // Always avoid revealing whether an account exists for a given email.
      setMessage("If an account exists for that email, a password reset link has been queued.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <div className="flex items-center justify-between">
          <Badge variant={configured ? "success" : "warning"}>
            {configured ? "Supabase Auth" : "Cloud Not Configured"}
          </Badge>
          <KeyRound className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
        </div>
        <CardTitle className="mt-2 text-xl">Reset Password</CardTitle>
        <CardDescription>
          Request a single-use password reset link for your Orbit Cloud account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CloudStatusBanner cloudState={cloudState} />
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="reset-email"
              className="text-xs font-medium text-[var(--orbit-fg-muted)]"
            >
              Account Email
            </label>
            <Input
              id="reset-email"
              type="email"
              autoComplete="email"
              placeholder="developer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!configured || submitting}
            />
          </div>
          {error ? <p className="text-xs text-[var(--orbit-error)]">{error}</p> : null}
          {message ? <p className="text-xs text-[var(--orbit-success)]">{message}</p> : null}
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={!configured || submitting}
          >
            {submitting ? "Sending..." : configured ? "Send reset link" : "Recovery Unavailable"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-between text-xs text-[var(--orbit-fg-muted)]">
        <Link href="/login" className="text-[var(--orbit-accent)] hover:underline">
          Back to Login
        </Link>
        <Link href="/doc/installation" className="hover:text-[var(--orbit-fg)]">
          Use Local CLI
        </Link>
      </CardFooter>
    </Card>
  );
}

export function ResetPasswordForm({ cloudState, publicConfig }: CloudStatusProps) {
  const configured = cloudState === "CLOUD_CONFIGURED";
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const parsed = ResetPasswordInputSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Passwords must match.");
      return;
    }
    const supabase = createOrbitBrowserClient(publicConfig);
    if (!supabase) {
      setError(browserUnavailableMessage(cloudState));
      return;
    }
    setSubmitting(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setMessage("Password updated. You can now return to your dashboard.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <div className="flex items-center justify-between">
          <Badge variant={configured ? "success" : "warning"}>
            {configured ? "Recovery Session" : "Cloud Not Configured"}
          </Badge>
          <MailCheck className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
        </div>
        <CardTitle className="mt-2 text-xl">Choose a New Password</CardTitle>
        <CardDescription>
          Requires an active recovery session from your reset email link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CloudStatusBanner cloudState={cloudState} />
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <Input
            type="password"
            aria-label="New password"
            placeholder="New password (min 10 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!configured || submitting}
          />
          <Input
            type="password"
            aria-label="Confirm new password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={!configured || submitting}
          />
          {error ? <p className="text-xs text-[var(--orbit-error)]">{error}</p> : null}
          {message ? <p className="text-xs text-[var(--orbit-success)]">{message}</p> : null}
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={!configured || submitting}
          >
            {submitting ? "Updating..." : "Update password"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-between text-xs text-[var(--orbit-fg-muted)]">
        <Link href="/login" className="text-[var(--orbit-accent)] hover:underline">
          Back to Login
        </Link>
        <Link href="/app" className="hover:text-[var(--orbit-fg)]">
          Dashboard
        </Link>
      </CardFooter>
    </Card>
  );
}
