import { NextResponse } from "next/server";
import { getAppsScriptConfig } from "@/lib/apps-script";
import { getCompanySettings, getStorageMode } from "@/lib/db";
import { getSheetsConfigSummary } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET() {
  const storageMode = getStorageMode();
  const appsScript = getAppsScriptConfig();
  let dbHealthy = false;
  let error: string | null = null;

  try {
    await getCompanySettings();
    dbHealthy = true;
  } catch (err) {
    error = err instanceof Error ? err.message : "Backend check failed";
  }

  return NextResponse.json({
    ok: dbHealthy,
    storageMode,
    appsScriptConfigured: appsScript.configured,
    sheets: getSheetsConfigSummary(),
    error,
    timestamp: new Date().toISOString(),
  });
}
