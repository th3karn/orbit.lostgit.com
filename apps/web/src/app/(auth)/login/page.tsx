import { LoginForm } from "@/components/auth-forms";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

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
  return <LoginForm cloudState={env.state} {...(params.next ? { nextPath: params.next } : {})} />;
}
