import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import SettingsClient from "@/components/SettingsClient";
import { getSessionUser } from "@/lib/auth";
import { getStorageMode, listAssets, listUsers } from "@/lib/db";
import { getDriveConfigSummary } from "@/lib/drive";
import { getSheetsConfigSummary } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [assets, users] = await Promise.all([
    listAssets(),
    user.role === "ADMIN" ? listUsers() : Promise.resolve([]),
  ]);

  return (
    <AppShell
      user={user}
      title="Settings & Administration"
      subtitle="Manage authorized signatures, official SEEPL company seal, Google Sheets sync, and user access."
    >
      <SettingsClient
        currentUserRole={user.role}
        initialAssets={assets}
        initialUsers={users}
        sheetsSummary={getSheetsConfigSummary()}
        driveSummary={getDriveConfigSummary()}
        storageMode={getStorageMode()}
        blobConfigured={Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())}
      />
    </AppShell>
  );
}
