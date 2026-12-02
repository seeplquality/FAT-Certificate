import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getWorkOrdersFromSheets } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const refresh = req.nextUrl.searchParams.get("refresh") === "1";
  const result = await getWorkOrdersFromSheets(refresh);
  return NextResponse.json(result);
}
