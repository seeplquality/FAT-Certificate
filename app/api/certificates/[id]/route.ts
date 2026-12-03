import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { suggestUniqueRepNo } from "@/lib/defaults";
import { archiveCertificatePdfToDrive } from "@/lib/drive-sync";
import {
  deleteCertificate,
  findDuplicateRepNo,
  getAllRepNos,
  getCertificateById,
  getCertificateRevisions,
  updateCertificate,
} from "@/lib/db";
import { CertificateStatus } from "@/lib/types";
import {
  certificatePayloadSchema,
  validateForFinalization,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const certificate = await getCertificateById(id);
  if (!certificate) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }
  const revisions = await getCertificateRevisions(id);
  return NextResponse.json({ certificate, revisions });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN", "ENGINEER"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const existing = await getCertificateById(id);
  if (!existing) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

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

    const nextStatus: CertificateStatus =
      existing.status === "FINALIZED" || body.status === "FINALIZED"
        ? "FINALIZED"
        : "DRAFT";

    if (nextStatus === "FINALIZED") {
      const issues = validateForFinalization(parsed.data);
      if (issues.length > 0) {
        return NextResponse.json(
          {
            error: "Mandatory fields are missing for finalization.",
            issues,
          },
          { status: 400 }
        );
      }
    }

    if (parsed.data.repNo.trim()) {
      const dup = await findDuplicateRepNo(parsed.data.repNo, id);
      if (dup) {
        const allRepNos = await getAllRepNos();
        return NextResponse.json(
          {
            error: `Duplicate Report Number "${parsed.data.repNo}" already exists.`,
            suggestedRepNo: suggestUniqueRepNo(parsed.data.repNo, allRepNos),
          },
          { status: 409 }
        );
      }
    }

    const updated = await updateCertificate(id, {
      payload: parsed.data,
      status: nextStatus,
      userEmail: auth.user.email,
      changeNote: body.changeNote,
    });
    let finalCert = updated;
    let driveWarning: string | null = null;
    if (nextStatus === "FINALIZED") {
      const archived = await archiveCertificatePdfToDrive(updated);
      finalCert = archived.certificate;
      driveWarning = archived.warning;
    }
    const revisions = await getCertificateRevisions(id);
    return NextResponse.json({
      certificate: finalCert,
      revisions,
      driveWarning,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update certificate." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const result = await deleteCertificate(id);
  return NextResponse.json({
    ok: true,
    driveTrashed: result.driveTrashed,
    driveWarning: result.driveWarning,
  });
}
