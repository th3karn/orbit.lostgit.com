import { SignupForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign Up",
};

export default function SignupPage() {
  const env = getPublicSupabaseEnv();
  const publicConfig =
    env.state === "CLOUD_CONFIGURED" && env.supabaseUrl && env.publishableKey
      ? { supabaseUrl: env.supabaseUrl, publishableKey: env.publishableKey }
      : null;
  return <SignupForm cloudState={env.state} publicConfig={publicConfig} />;
}
