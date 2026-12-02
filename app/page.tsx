import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import DashboardClient from "@/components/DashboardClient";
import { getSessionUser } from "@/lib/auth";
import { getDashboardStats } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  let backendError: string | null = null;
  let stats = {
    totalCount: 0,
    monthCount: 0,
    draftCount: 0,
    finalizedCount: 0,
    recentCertificates: [] as Awaited<
      ReturnType<typeof getDashboardStats>
    >["recentCertificates"],
  };

  try {
    stats = await getDashboardStats();
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to load dashboard data.";
  }

  return (
    <AppShell
      user={user}
      title="SEEPL Quality Control Dashboard"
      subtitle="Saravanan Electricals & Engineering Pvt. Ltd. — Factory Acceptance Test Certificates"
    >
      <BackendAlert message={backendError} />
      <DashboardClient
        userRole={user.role}
        totalCount={stats.totalCount}
        monthCount={stats.monthCount}
        draftCount={stats.draftCount}
        finalizedCount={stats.finalizedCount}
        recentCertificates={stats.recentCertificates}
      />
    </AppShell>
  );
}
