import AppShell from "@/components/AppShell";
import BackendAlert from "@/components/BackendAlert";
import SettingsClient from "@/components/SettingsClient";
import { getAppsScriptConfig } from "@/lib/apps-script";
import { getSessionUser } from "@/lib/auth";
import { getStorageMode, listAssets } from "@/lib/db";
import { getSheetsConfigSummary } from "@/lib/sheets";
import { StoredAsset } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  let backendError: string | null = null;
  let assets: StoredAsset[] = [];

  try {
    assets = await listAssets();
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Failed to load saved assets.";
  }

  return (
    <AppShell
      user={user}
      title="Settings & Administration"
      subtitle="Manage authorized signatures, official SEEPL company seal, and Google Apps Script sync."
    >
      <BackendAlert message={backendError} />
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
