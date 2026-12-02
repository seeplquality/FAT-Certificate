import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getCompanySettings } from "@/lib/db";
import { generateFatPdfBuffer } from "@/lib/pdf/generateFatPdf";
import { certificatePayloadSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as { payload?: unknown };
    const parsed = certificatePayloadSchema.safeParse(body.payload);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid certificate payload for PDF preview.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const settings = await getCompanySettings();
    const pdfBuffer = await generateFatPdfBuffer(parsed.data, settings);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="SEEPL_FAT_Preview.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PDF generation failed." },
      { status: 500 }
    );
  }
}
