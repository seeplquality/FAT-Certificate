import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getCertificateById, getCertificateRevisions } from "@/lib/db";
import { archiveCertificatePdfToDrive } from "@/lib/drive-sync";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN", "ENGINEER"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const cert = await getCertificateById(id);
  if (!cert) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  try {
    const result = await archiveCertificatePdfToDrive(cert, {
      throwOnUnconfigured: true,
    });
    const revisions = await getCertificateRevisions(id);
    return NextResponse.json({
      certificate: result.certificate,
      revisions,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Google Drive upload failed.",
      },
      { status: 400 }
    );
  }
}
