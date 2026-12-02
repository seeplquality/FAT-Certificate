import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasAnyUsers } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  let setupRequired = false;
  try {
    setupRequired = !(await hasAnyUsers());
  } catch {
    setupRequired = false;
  }
  return NextResponse.json({ user, setupRequired });
}
