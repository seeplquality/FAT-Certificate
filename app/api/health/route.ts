import { NextResponse } from "next/server";
import { getAppsScriptConfig } from "@/lib/apps-script";
import { getStorageMode, hasAnyUsers } from "@/lib/db";
import { getSheetsConfigSummary } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET() {
  const storageMode = getStorageMode();
  const appsScript = getAppsScriptConfig();
  let dbHealthy = false;
  let initialized = false;
  let error: string | null = null;

  try {
    initialized = await hasAnyUsers();
    dbHealthy = true;
  } catch (err) {
    error = err instanceof Error ? err.message : "Backend check failed";
  }

  return NextResponse.json({
    ok: dbHealthy,
    storageMode,
    usersInitialized: initialized,
    appsScriptConfigured: appsScript.configured,
    sheets: getSheetsConfigSummary(),
    error,
    timestamp: new Date().toISOString(),
  });
}
