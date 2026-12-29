import type { Metadata } from "next";
import { InfrastructureDashboard } from "@/features/admin/infrastructure-dashboard";

export const metadata: Metadata = {
  title: "Infrastructure Administration — Orbit",
  description:
    "Instance-operator diagnostics for self-hosted Orbit services, storage classes, cache efficiency, and disaster recovery readiness.",
};

export default function InfrastructureAdminPage() {
  return <InfrastructureDashboard />;
}
