import { DashboardShell } from "@/components/dashboard-chrome";
import { getServerSessionSnapshot, toDashboardSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSessionSnapshot();
  const sessionUser = toDashboardSessionUser(session);

  return (
    <DashboardShell
      cloudState={session.cloudState}
      publicConfig={session.publicConfig}
      sessionUser={sessionUser}
    >
      {children}
    </DashboardShell>
  );
}
