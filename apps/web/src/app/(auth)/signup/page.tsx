import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth-forms";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign Up",
};

export default async function SignupPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    redirect("/app");
  }

  return <SignupForm cloudState={session.cloudState} publicConfig={session.publicConfig} />;
}
