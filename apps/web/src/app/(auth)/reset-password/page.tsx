import { ResetPasswordForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const metadata = {
  title: "Reset Password",
};

export default function ResetPasswordPage() {
  const env = getPublicSupabaseEnv();
  return <ResetPasswordForm cloudState={env.state} />;
}
