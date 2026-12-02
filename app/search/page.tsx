import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import CertificatesListClient from "@/components/CertificatesListClient";
import { getSessionUser } from "@/lib/auth";
import { listCertificates } from "@/lib/db";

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
  if (!user) redirect("/login");

  const sp = await searchParams;
  const certificates = await listCertificates({
    workOrderNo: sp.workOrderNo,
    repNo: sp.repNo,
    client: sp.client,
    project: sp.project,
    fromDate: sp.fromDate,
    toDate: sp.toDate,
    status: (sp.status as "DRAFT" | "FINALIZED" | "ALL") || "ALL",
  });

  return (
    <AppShell
      user={user}
      title="Search Certificates"
      subtitle="Filter saved FAT certificates by Work Order Number, Report Number, Client, Project, or Date Range."
    >
      <CertificatesListClient
        userRole={user.role}
        initialCertificates={certificates}
        initialFilters={sp}
      />
    </AppShell>
  );
}
