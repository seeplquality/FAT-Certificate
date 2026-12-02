import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { suggestUniqueRepNo } from "@/lib/defaults";
import { archiveCertificatePdfToDrive } from "@/lib/drive-sync";
import {
  createCertificate,
  findDuplicateRepNo,
  getAllRepNos,
  getDashboardStats,
  listCertificates,
} from "@/lib/db";
import { CertificateStatus } from "@/lib/types";
import {
  certificatePayloadSchema,
  validateForFinalization,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const sp = req.nextUrl.searchParams;
  if (sp.get("stats") === "1") {
    const stats = await getDashboardStats();
    return NextResponse.json(stats);
  }

  const checkRepNo = sp.get("checkRepNo");
  if (checkRepNo) {
    const excludeId = sp.get("excludeId") || undefined;
    const existing = await findDuplicateRepNo(checkRepNo, excludeId);
    const allRepNos = await getAllRepNos();
    const suggestedRepNo = existing
      ? suggestUniqueRepNo(checkRepNo, allRepNos)
      : checkRepNo;
    return NextResponse.json({
      isDuplicate: Boolean(existing),
      existingId: existing?.id || null,
      existingWorkOrder: existing?.workOrderNo || null,
      suggestedRepNo,
    });
  }

  const certificates = await listCertificates({
    q: sp.get("q") || undefined,
    workOrderNo: sp.get("workOrderNo") || undefined,
    repNo: sp.get("repNo") || undefined,
    client: sp.get("client") || undefined,
    project: sp.get("project") || undefined,
    status: (sp.get("status") as CertificateStatus | "ALL") || "ALL",
    fromDate: sp.get("fromDate") || undefined,
    toDate: sp.get("toDate") || undefined,
  });

  return NextResponse.json({ certificates });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(["ADMIN", "ENGINEER"]);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      payload?: unknown;
      status?: CertificateStatus;
      changeNote?: string;
    };

    const parsed = certificatePayloadSchema.safeParse(body.payload);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid certificate payload structure.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const status: CertificateStatus =
      body.status === "FINALIZED" ? "FINALIZED" : "DRAFT";
    const payload = parsed.data;

    if (status === "FINALIZED") {
      const issues = validateForFinalization(payload);
      if (issues.length > 0) {
        return NextResponse.json(
          {
            error: "Mandatory fields are missing for certificate finalization.",
            issues,
          },
          { status: 400 }
        );
      }
    }

    if (payload.repNo.trim()) {
      const dup = await findDuplicateRepNo(payload.repNo);
      if (dup) {
        const allRepNos = await getAllRepNos();
        return NextResponse.json(
          {
            error: `Duplicate Report Number "${payload.repNo}" already exists.`,
            suggestedRepNo: suggestUniqueRepNo(payload.repNo, allRepNos),
          },
          { status: 409 }
        );
      }
    }

    const created = await createCertificate({
      payload,
      status,
      userEmail: auth.user.email,
      changeNote: body.changeNote,
    });

    if (status === "FINALIZED") {
      const archived = await archiveCertificatePdfToDrive(created);
      return NextResponse.json(
        {
          certificate: archived.certificate,
          driveWarning: archived.warning,
        },
        { status: 201 }
      );
    }

    return NextResponse.json({ certificate: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save certificate." },
      { status: 500 }
    );
  }
}
