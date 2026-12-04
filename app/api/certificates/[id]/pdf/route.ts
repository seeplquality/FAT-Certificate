import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  getCertificateById,
  getCertificateRevisions,
  getCompanySettingsFast,
} from "@/lib/db";
import { buildCertificateFileName } from "@/lib/defaults";
import { generateFatPdfBuffer } from "@/lib/pdf/generateFatPdf";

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

  const pdfBuffer = await generateFatPdfBuffer(payload, settings);

  const download = req.nextUrl.searchParams.get("download") === "1";
  const fileName = buildCertificateFileName({
    repNo: payload.repNo,
    workOrderNo: payload.workOrderNo,
    panelDescription: payload.panelDescription,
    revision: revNum,
    ext: "pdf",
    fallbackId: cert.id,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
