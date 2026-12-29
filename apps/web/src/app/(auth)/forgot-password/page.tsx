import { ForgotPasswordForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const metadata = {
  title: "Forgot Password",
};

export default function ForgotPasswordPage() {
  const env = getPublicSupabaseEnv();
  return <ForgotPasswordForm cloudState={env.state} />;
}
