import { DashboardShell } from "@/components/dashboard-chrome";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot, toDashboardSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSessionSnapshot();
  const sessionUser = toDashboardSessionUser(session);

  let unreadNotifications = 0;
  if (session.user) {
    const supabase = await createOrbitServerClient();
    if (supabase) {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", session.user.id)
        .is("read_at", null);
      unreadNotifications = count ?? 0;
    }
  }

  return (
    <DashboardShell
      cloudState={session.cloudState}
      publicConfig={session.publicConfig}
      sessionUser={sessionUser}
      unreadNotifications={unreadNotifications}
    >
      {children}
    </DashboardShell>
  );
}
