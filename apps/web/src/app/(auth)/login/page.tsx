import { LoginForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Login",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const env = getPublicSupabaseEnv();
  const params = await searchParams;
  const publicConfig =
    env.state === "CLOUD_CONFIGURED" && env.supabaseUrl && env.publishableKey
      ? { supabaseUrl: env.supabaseUrl, publishableKey: env.publishableKey }
      : null;
  return (
    <LoginForm
      cloudState={env.state}
      publicConfig={publicConfig}
      {...(params.next ? { nextPath: params.next } : {})}
    />
  );
}
