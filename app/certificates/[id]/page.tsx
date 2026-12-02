import { notFound, redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import CertificateWizard from "@/components/CertificateWizard";
import { getSessionUser } from "@/lib/auth";
import {
  getCertificateById,
  getCertificateRevisions,
  getCompanySettings,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function CertificateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const [certificate, revisions, settings] = await Promise.all([
    getCertificateById(id),
    getCertificateRevisions(id),
    getCompanySettings(),
  ]);

  if (!certificate) notFound();

  return (
    <AppShell
      user={user}
      title={`FAT Certificate · ${certificate.repNo || certificate.workOrderNo || "Draft"}`}
      subtitle={`${certificate.panelDescription || "Untitled Panel"} — ${certificate.client || "Client pending"}`}
    >
      <CertificateWizard
        userRole={user.role}
        settings={settings}
        initialCertificate={certificate}
        initialRevisions={revisions}
      />
    </AppShell>
  );
}
