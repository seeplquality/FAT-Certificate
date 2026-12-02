import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  getCertificateById,
  getCertificateRevisions,
  getCompanySettings,
} from "@/lib/db";
import { generateFatPdfBuffer } from "@/lib/pdf/generateFatPdf";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const cert = await getCertificateById(id);
  if (!cert) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  const revParam = req.nextUrl.searchParams.get("rev");
  let payload = cert.payload;
  let revLabel = `R${cert.currentRevision}`;

  if (revParam) {
    const revNum = Number(revParam);
    const revisions = await getCertificateRevisions(id);
    const matched = revisions.find((r) => r.revisionNumber === revNum);
    if (matched) {
      payload = matched.payload;
      revLabel = `R${matched.revisionNumber}`;
    }
  }

  const settings = await getCompanySettings();
  const pdfBuffer = await generateFatPdfBuffer(payload, settings);

  const download = req.nextUrl.searchParams.get("download") === "1";
  const safeFileBase = (payload.repNo || payload.workOrderNo || cert.id)
    .replace(/[^a-zA-Z0-9_-]+/g, "_");
  const fileName = `SEEPL_FAT_${safeFileBase}_${revLabel}.pdf`;

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
