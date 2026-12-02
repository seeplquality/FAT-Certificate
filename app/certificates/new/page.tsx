import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import CertificateWizard from "@/components/CertificateWizard";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function NewCertificatePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const settings = await getCompanySettings();

  return (
    <AppShell
      user={user}
      title="Create New FAT Certificate"
      subtitle="Select Work Order from Google Sheets, verify inspection checks, and generate the 3-page PDF."
    >
      <CertificateWizard userRole={user.role} settings={settings} />
    </AppShell>
  );
}
