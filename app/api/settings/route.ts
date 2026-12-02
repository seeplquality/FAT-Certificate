import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getCompanySettings, updateCompanySettings } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const settings = await getCompanySettings();
  return NextResponse.json({ settings });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const updated = await updateCompanySettings(
      {
        companyName:
          typeof body.companyName === "string" ? body.companyName.trim() : undefined,
        manufacturerName:
          typeof body.manufacturerName === "string"
            ? body.manufacturerName.trim()
            : undefined,
        docNo: typeof body.docNo === "string" ? body.docNo.trim() : undefined,
        qualityAssurancePlan:
          typeof body.qualityAssurancePlan === "string"
            ? body.qualityAssurancePlan.trim()
            : undefined,
        footerLine1:
          typeof body.footerLine1 === "string" ? body.footerLine1.trim() : undefined,
        footerLine2:
          typeof body.footerLine2 === "string" ? body.footerLine2.trim() : undefined,
        footerEmail:
          typeof body.footerEmail === "string" ? body.footerEmail.trim() : undefined,
        defaultTestedBy:
          typeof body.defaultTestedBy === "string"
            ? body.defaultTestedBy.trim()
            : undefined,
        defaultWitnessedBy:
          typeof body.defaultWitnessedBy === "string"
            ? body.defaultWitnessedBy.trim()
            : undefined,
        defaultTestedSignatureId:
          body.defaultTestedSignatureId === null ||
          typeof body.defaultTestedSignatureId === "string"
            ? body.defaultTestedSignatureId
            : undefined,
        defaultWitnessedSignatureId:
          body.defaultWitnessedSignatureId === null ||
          typeof body.defaultWitnessedSignatureId === "string"
            ? body.defaultWitnessedSignatureId
            : undefined,
        defaultCompanySealId:
          body.defaultCompanySealId === null ||
          typeof body.defaultCompanySealId === "string"
            ? body.defaultCompanySealId
            : undefined,
      },
      auth.user.email
    );
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update settings." },
      { status: 400 }
    );
  }
}
