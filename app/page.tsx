import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import DashboardClient from "@/components/DashboardClient";
import { getSessionUser } from "@/lib/auth";
import { getDashboardStats } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const stats = await getDashboardStats();

  return (
    <AppShell
      user={user}
      title="SEEPL Quality Control Dashboard"
      subtitle="Saravanan Electricals & Engineering Pvt. Ltd. — Factory Acceptance Test Certificates"
    >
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
