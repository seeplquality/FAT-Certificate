import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CertificatesListClient from "@/components/CertificatesListClient";
import { getSessionUser } from "@/lib/auth";
import { listCertificates } from "@/lib/db";
import { CertificateRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SearchCertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{
    workOrderNo?: string;
    repNo?: string;
    client?: string;
    project?: string;
    fromDate?: string;
    toDate?: string;
    status?: string;
  }>;
}) {
  const user = await getSessionUser();
  const sp = await searchParams;
  let backendError: string | null = null;
  let certificates: CertificateRecord[] = [];

  try {
    certificates = await listCertificates({
      workOrderNo: sp.workOrderNo,
      repNo: sp.repNo,
      client: sp.client,
      project: sp.project,
      fromDate: sp.fromDate,
      toDate: sp.toDate,
      status: (sp.status as "DRAFT" | "FINALIZED" | "ALL") || "ALL",
    });
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to search certificates.";
  }

  return (
    <AppShell
      user={user}
      title="Search Certificates"
      subtitle="Filter saved FAT certificates by Work Order Number, Report Number, Client, Project, or Date Range."
    >
      <BackendAlert message={backendError} />
      <CertificatesListClient
        userRole={user.role}
        initialCertificates={certificates}
        initialFilters={sp}
      />
    </AppShell>
  );
}
