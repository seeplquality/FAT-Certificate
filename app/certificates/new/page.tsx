import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CertificateWizard from "@/components/CertificateWizard";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings } from "@/lib/db";
import { STANDARD_COMPANY_SETTINGS } from "@/lib/defaults";
import { CompanySettings } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function NewCertificatePage() {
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
      title="Create New FAT Certificate"
      subtitle="Select Work Order from Google Sheets, verify inspection checks, and generate the 3-page PDF."
    >
      <BackendAlert message={backendError} />
      <CertificateWizard userRole={user.role} settings={settings} />
    </AppShell>
  );
}
