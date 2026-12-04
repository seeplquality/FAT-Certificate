import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getCompanySettingsFast } from "@/lib/db";
import { buildCertificateFileName } from "@/lib/defaults";
import { generateFatDocxBuffer } from "@/lib/docx/generateFatDocx";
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
          error: "Invalid certificate payload for Word export.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const settings = await getCompanySettingsFast();
    const docxBuffer = await generateFatDocxBuffer(parsed.data, settings);
    const fileName = buildCertificateFileName({
      repNo: parsed.data.repNo,
      workOrderNo: parsed.data.workOrderNo,
      panelDescription: parsed.data.panelDescription,
      ext: "docx",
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
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Word generation failed." },
      { status: 500 }
    );
  }
}
