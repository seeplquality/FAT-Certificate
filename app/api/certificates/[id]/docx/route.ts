import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  getCertificateById,
  getCertificateRevisions,
  getCompanySettingsFast,
} from "@/lib/db";
import { buildCertificateFileName } from "@/lib/defaults";
import { generateFatDocxBuffer } from "@/lib/docx/generateFatDocx";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const revParam = req.nextUrl.searchParams.get("rev");
  const [cert, settings, revisions] = await Promise.all([
    getCertificateById(id),
    getCompanySettingsFast(),
    revParam ? getCertificateRevisions(id) : Promise.resolve([]),
  ]);
  if (!cert) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  let payload = cert.payload;
  let revNum = cert.currentRevision;

  if (revParam) {
    const targetRev = Number(revParam);
    const matched = revisions.find((r) => r.revisionNumber === targetRev);
    if (matched) {
      payload = matched.payload;
      revNum = matched.revisionNumber;
    }
  }

  const docxBuffer = await generateFatDocxBuffer(payload, settings);
  const fileName = buildCertificateFileName({
    repNo: payload.repNo,
    workOrderNo: payload.workOrderNo,
    panelDescription: payload.panelDescription,
    revision: revNum,
    ext: "docx",
    fallbackId: cert.id,
  });

  return new NextResponse(new Uint8Array(docxBuffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
