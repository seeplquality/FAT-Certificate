import { Suspense } from "react";
import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CertificateWizard from "@/components/CertificateWizard";
import FatHistoryLog from "@/components/FatHistoryLog";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, getDashboardStats } from "@/lib/db";
import { STANDARD_COMPANY_SETTINGS } from "@/lib/defaults";
import { CompanySettings } from "@/lib/types";

export const dynamic = "force-dynamic";

async function RecentHistorySection() {
  try {
    const stats = await getDashboardStats();
    return <FatHistoryLog initialCertificates={stats.recentCertificates} />;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to load certificate history.";
    return (
      <div className="mt-6 space-y-4">
        <BackendAlert message={msg} />
        <FatHistoryLog initialCertificates={[]} />
      </div>
    );
  }
}

export default async function HomeStudioPage() {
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
      err instanceof Error ? err.message : "Failed to load SEEPL backend data.";
  }

  return (
    <AppShell user={user}>
      <BackendAlert message={backendError} />

      {/* Two-Column FAT Certificate Studio + Live 2-Page Preview */}
      <CertificateWizard userRole={user.role} settings={settings} />

      {/* Streamed History Log so initial studio renders immediately */}
      <Suspense
        fallback={
          <div className="mt-6 bg-white border border-slate-200/90 rounded-2xl p-6 text-xs text-slate-500 animate-pulse">
            Loading generated FAT history log...
          </div>
        }
      >
        <RecentHistorySection />
      </Suspense>
    </AppShell>
  );
}
