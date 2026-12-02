import AppShell from "@/components/AppShell";
import SettingsClient from "@/components/SettingsClient";
import { getAppsScriptConfig } from "@/lib/apps-script";
import { getSessionUser } from "@/lib/auth";
import { getStorageMode, listAssets } from "@/lib/db";
import { getSheetsConfigSummary } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  const assets = await listAssets();

  return (
    <AppShell
      user={user}
      title="Settings & Administration"
      subtitle="Manage authorized signatures, official SEEPL company seal, and Google Apps Script sync."
    >
      <SettingsClient
        currentUserRole={user.role}
        initialAssets={assets}
        sheetsSummary={getSheetsConfigSummary()}
        appsScriptConfigured={getAppsScriptConfig().configured}
        storageMode={getStorageMode()}
      />
    </AppShell>
  );
}
