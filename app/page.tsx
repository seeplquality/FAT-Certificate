import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CertificateWizard from "@/components/CertificateWizard";
import FatHistoryLog from "@/components/FatHistoryLog";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, getDashboardStats } from "@/lib/db";
import { STANDARD_COMPANY_SETTINGS } from "@/lib/defaults";
import { CertificateRecord, CompanySettings } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomeStudioPage() {
  const user = await getSessionUser();
  let backendError: string | null = null;
  let settings: CompanySettings = {
    ...STANDARD_COMPANY_SETTINGS,
    updatedAt: new Date().toISOString(),
  };
  let stats = {
    totalCount: 0,
    monthCount: 0,
    draftCount: 0,
    finalizedCount: 0,
    recentCertificates: [] as CertificateRecord[],
  };

  try {
    [settings, stats] = await Promise.all([
      getCompanySettings(),
      getDashboardStats(),
    ]);
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to load SEEPL backend data.";
  }

  return (
    <AppShell user={user}>
      <BackendAlert message={backendError} />

      {/* Two-Column FAT Certificate Studio + Sticky Live 3-Page Preview */}
      <CertificateWizard userRole={user.role} settings={settings} />

      {/* Bottom Generated FAT History Log matching NCR 2.2 */}
      <FatHistoryLog initialCertificates={stats.recentCertificates} />
    </AppShell>
  );
}
