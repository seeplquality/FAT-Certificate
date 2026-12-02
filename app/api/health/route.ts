import { NextResponse } from "next/server";
import { getStorageMode, hasAnyUsers } from "@/lib/db";
import { getDriveConfigSummary } from "@/lib/drive";
import { getSheetsConfigSummary } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET() {
  const storageMode = getStorageMode();
  let dbHealthy = false;
  let initialized = false;
  let error: string | null = null;

  try {
    initialized = await hasAnyUsers();
    dbHealthy = true;
  } catch (err) {
    error = err instanceof Error ? err.message : "Database check failed";
  }

  return NextResponse.json({
    ok: dbHealthy,
    storageMode,
    usersInitialized: initialized,
    blobStorageConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim()),
    sheets: getSheetsConfigSummary(),
    drive: getDriveConfigSummary(),
    error,
    timestamp: new Date().toISOString(),
  });
}
