import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import CertificatesListClient from "@/components/CertificatesListClient";
import { getSessionUser } from "@/lib/auth";
import { listCertificates } from "@/lib/db";
import { CertificateRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SavedCertificatesPage() {
  const user = await getSessionUser();
  let backendError: string | null = null;
  let certificates: CertificateRecord[] = [];

  try {
    certificates = await listCertificates();
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to load certificates.";
  }

  return (
    <AppShell
      user={user}
      title="Saved FAT Certificates"
      subtitle="Open drafts, view finalized certificates, download PDFs, or duplicate previous tests."
    >
      <BackendAlert message={backendError} />
      <CertificatesListClient
        userRole={user.role}
        initialCertificates={certificates}
      />
    </AppShell>
  );
}
