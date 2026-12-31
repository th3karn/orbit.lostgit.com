import { redirect } from "next/navigation";
import { sanitizeRedirectPath } from "@orbit/auth";
import { LoginForm } from "@/components/auth-forms";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Login",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const safeNext = sanitizeRedirectPath(params.next, "/app");
  const session = await getServerSessionSnapshot();

  if (session.user) {
    redirect(safeNext);
  }

  return (
    <LoginForm
      cloudState={session.cloudState}
      publicConfig={session.publicConfig}
      {...(params.next ? { nextPath: safeNext } : {})}
    />
  );
}
