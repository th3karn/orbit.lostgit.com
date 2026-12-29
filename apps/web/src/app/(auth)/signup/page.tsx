import { SignupForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export const metadata = {
  title: "Sign Up",
};

export default function SignupPage() {
  const env = getPublicSupabaseEnv();
  return <SignupForm cloudState={env.state} />;
}
