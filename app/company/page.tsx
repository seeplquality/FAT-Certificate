import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import CompanyDetailsClient from "@/components/CompanyDetailsClient";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function CompanyDetailsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const settings = await getCompanySettings();

  return (
    <AppShell
      user={user}
      title="Company Details"
      subtitle="SEEPL official entity details, DOC NO, Quality Assurance Plan, and certificate footer settings."
    >
      <CompanyDetailsClient userRole={user.role} initialSettings={settings} />
    </AppShell>
  );
}
