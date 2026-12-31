import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth-forms";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Forgot Password",
};

export default async function ForgotPasswordPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    redirect("/app");
  }

  return <ForgotPasswordForm cloudState={session.cloudState} publicConfig={session.publicConfig} />;
}
