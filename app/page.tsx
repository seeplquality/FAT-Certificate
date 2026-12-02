import Link from "next/link";
import { CalendarDays, CheckCircle2, FileCheck2, FileText, Search } from "lucide-react";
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

      {/* Compact Industrial KPI & Quick-Link Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">
              Total FATs
            </p>
            <p className="text-xl font-bold text-slate-900">{stats.totalCount}</p>
          </div>
          <FileCheck2 className="h-5 w-5 text-blue-600" />
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">
              This Month
            </p>
            <p className="text-xl font-bold text-slate-900">{stats.monthCount}</p>
          </div>
          <CalendarDays className="h-5 w-5 text-indigo-600" />
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">
              Finalized
            </p>
            <p className="text-xl font-bold text-emerald-700">
              {stats.finalizedCount}
            </p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
        </div>
        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 uppercase">
              Saved Drafts
            </p>
            <p className="text-xl font-bold text-amber-700">{stats.draftCount}</p>
          </div>
          <FileText className="h-5 w-5 text-amber-600" />
        </div>
        <Link
          href="/search"
          className="col-span-2 lg:col-span-1 bg-white border border-slate-200/90 rounded-xl px-4 py-3 flex items-center justify-between hover:border-blue-300 hover:bg-blue-50/30 transition shadow-xs"
        >
          <div>
            <p className="text-[11px] font-semibold text-blue-700 uppercase">
              Search Archive
            </p>
            <p className="text-xs font-semibold text-slate-700 mt-0.5">
              Filter by WO / Date
            </p>
          </div>
          <Search className="h-5 w-5 text-blue-600" />
        </Link>
      </div>

      {/* Two-Column FAT Certificate Studio + Sticky Live 3-Page Preview */}
      <CertificateWizard userRole={user.role} settings={settings} />

      {/* Bottom Generated FAT History Log matching NCR 2.2 */}
      <FatHistoryLog initialCertificates={stats.recentCertificates} />
    </AppShell>
  );
}
