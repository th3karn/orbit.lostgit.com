import { ForgotPasswordForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Forgot Password",
};

export default function ForgotPasswordPage() {
  const env = getPublicSupabaseEnv();
  const publicConfig =
    env.state === "CLOUD_CONFIGURED" && env.supabaseUrl && env.publishableKey
      ? { supabaseUrl: env.supabaseUrl, publishableKey: env.publishableKey }
      : null;
  return <ForgotPasswordForm cloudState={env.state} publicConfig={publicConfig} />;
}
