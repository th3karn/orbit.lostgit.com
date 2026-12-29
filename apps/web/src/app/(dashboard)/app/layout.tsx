import { DashboardShell } from "@/components/dashboard-chrome";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
