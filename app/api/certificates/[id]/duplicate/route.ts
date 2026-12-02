import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  generateRepNo,
  getTodayIsoDate,
  suggestUniqueRepNo,
} from "@/lib/defaults";
import {
  createCertificate,
  getAllRepNos,
  getCertificateById,
} from "@/lib/db";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN", "ENGINEER"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const source = await getCertificateById(id);
  if (!source) {
    return NextResponse.json({ error: "Source certificate not found." }, { status: 404 });
  }

  const today = getTodayIsoDate();
  const baseRepNo = generateRepNo(today, source.workOrderNo);
  const allRepNos = await getAllRepNos();
  const uniqueRepNo = suggestUniqueRepNo(baseRepNo, allRepNos);

  const duplicated = await createCertificate({
    payload: {
      ...source.payload,
      certificateDate: today,
      repNo: uniqueRepNo,
    },
    status: "DRAFT",
    userEmail: auth.user.email,
    changeNote: `Duplicated from ${source.repNo || source.id}`,
  });

  return NextResponse.json({ certificate: duplicated }, { status: 201 });
}
