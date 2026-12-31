import { ResetPasswordForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Reset Password",
};

export default function ResetPasswordPage() {
  const env = getPublicSupabaseEnv();
  const publicConfig =
    env.state === "CLOUD_CONFIGURED" && env.supabaseUrl && env.publishableKey
      ? { supabaseUrl: env.supabaseUrl, publishableKey: env.publishableKey }
      : null;
  return <ResetPasswordForm cloudState={env.state} publicConfig={publicConfig} />;
}
