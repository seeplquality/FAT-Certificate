import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CertificateWizard from "@/components/CertificateWizard";
import { getSessionUser } from "@/lib/auth";
import {
  getCertificateById,
  getCertificateRevisions,
  getCompanySettings,
} from "@/lib/db";
import { STANDARD_COMPANY_SETTINGS } from "@/lib/defaults";
import {
  CertificateRecord,
  CertificateRevisionRecord,
  CompanySettings,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CertificateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionUser();
  const { id } = await params;

  let backendError: string | null = null;
  let certificate: CertificateRecord | null = null;
  let revisions: CertificateRevisionRecord[] = [];
  let settings: CompanySettings = {
    ...STANDARD_COMPANY_SETTINGS,
    updatedAt: new Date().toISOString(),
  };

  try {
    [certificate, revisions, settings] = await Promise.all([
      getCertificateById(id),
      getCertificateRevisions(id),
      getCompanySettings(),
    ]);
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to load certificate.";
  }

  if (!backendError && !certificate) notFound();

  return (
    <AppShell
      user={user}
      title={
        certificate
          ? `FAT Certificate · ${certificate.repNo || certificate.workOrderNo || "Draft"}`
          : "FAT Certificate"
      }
      subtitle={
        certificate
          ? `${certificate.panelDescription || "Untitled Panel"} — ${certificate.client || "Client pending"}`
          : "Unable to load certificate details from backend"
      }
    >
      <BackendAlert message={backendError} />
      {certificate && (
        <CertificateWizard
          userRole={user.role}
          settings={settings}
          initialCertificate={certificate}
          initialRevisions={revisions}
        />
      )}
    </AppShell>
  );
}
