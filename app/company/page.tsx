import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CompanyDetailsClient from "@/components/CompanyDetailsClient";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings } from "@/lib/db";
import { STANDARD_COMPANY_SETTINGS } from "@/lib/defaults";
import { CompanySettings } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CompanyDetailsPage() {
  const user = await getSessionUser();
  let backendError: string | null = null;
  let settings: CompanySettings = {
    ...STANDARD_COMPANY_SETTINGS,
    updatedAt: new Date().toISOString(),
  };

  try {
    settings = await getCompanySettings();
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to load company settings.";
  }

  return (
    <AppShell
      user={user}
      title="Company Details"
      subtitle="SEEPL official entity details, DOC NO, Quality Assurance Plan, and certificate footer settings."
    >
      <BackendAlert message={backendError} />
      <CompanyDetailsClient userRole={user.role} initialSettings={settings} />
    </AppShell>
  );
}
