import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { uploadImageAsset } from "@/lib/blob";
import { listAssets } from "@/lib/db";
import { AssetKind } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const kindParam = req.nextUrl.searchParams.get("kind") as AssetKind | null;
  const assets = await listAssets(kindParam || undefined);
  return NextResponse.json({ assets });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(["ADMIN", "ENGINEER"]);
  if ("error" in auth) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const kind = (formData.get("kind") as AssetKind | null) || "TESTED_SIGNATURE";
    const label = String(formData.get("label") || "").trim();
    const personName = String(formData.get("personName") || "").trim();
    const isDefault = String(formData.get("isDefault") || "false") === "true";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Image file is required." },
        { status: 400 }
      );
    }

    if (
      !["TESTED_SIGNATURE", "WITNESSED_SIGNATURE", "COMPANY_SEAL", "LOGO"].includes(
        kind
      )
    ) {
      return NextResponse.json({ error: "Invalid asset kind." }, { status: 400 });
    }

    // Company Seal, Logo, and setting default company-wide signatures require ADMIN
    if ((kind === "COMPANY_SEAL" || kind === "LOGO" || isDefault) && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only administrators can update the company seal or default authorized signatures." },
        { status: 403 }
      );
    }

    const asset = await uploadImageAsset({
      file,
      kind,
      label: label || file.name,
      personName: personName || null,
      isDefault,
      uploadedBy: auth.user.email,
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Asset upload failed." },
      { status: 400 }
    );
  }
}
