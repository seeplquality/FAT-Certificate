import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import CertificatesListClient from "@/components/CertificatesListClient";
import { getSessionUser } from "@/lib/auth";
import { listCertificates } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function SavedCertificatesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const certificates = await listCertificates();

  return (
    <AppShell
      user={user}
      title="Saved FAT Certificates"
      subtitle="Open drafts, view finalized certificates, download PDFs, or duplicate previous tests."
    >
      <CertificatesListClient
        userRole={user.role}
        initialCertificates={certificates}
      />
    </AppShell>
  );
}
