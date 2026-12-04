import { asUploadPdfToDrive, isAppsScriptConfigured } from "./apps-script";
import { getCompanySettingsFast } from "./db";
import { buildCertificateFileName } from "./defaults";
import { generateFatPdfBuffer } from "./pdf/generateFatPdf";
import { CertificateRecord } from "./types";

export async function archiveCertificatePdfToDrive(
  cert: CertificateRecord,
  options: {
    throwOnUnconfigured?: boolean;
    precomputedPdfBuffer?: Buffer;
  } = {}
): Promise<{
  certificate: CertificateRecord;
  uploaded: boolean;
  warning: string | null;
}> {
  if (!isAppsScriptConfigured()) {
    if (options.throwOnUnconfigured) {
      throw new Error(
        "Google Apps Script is not configured. Set APPS_SCRIPT_URL and APPS_SCRIPT_SECRET."
      );
    }
    return { certificate: cert, uploaded: false, warning: null };
  }

  try {
    let pdfBuffer = options.precomputedPdfBuffer;
    if (!pdfBuffer) {
      const settings = await getCompanySettingsFast();
      pdfBuffer = await generateFatPdfBuffer(cert.payload, settings);
    }
    const fileName = buildCertificateFileName({
      repNo: cert.repNo,
      workOrderNo: cert.workOrderNo,
      panelDescription: cert.panelDescription,
      revision: cert.currentRevision,
      ext: "pdf",
      fallbackId: cert.id,
    });

    const uploaded = await asUploadPdfToDrive({
      pdfBuffer,
      fileName,
      certificateId: cert.id,
      revisionNumber: cert.currentRevision,
    });

    return {
      certificate: {
        ...cert,
        driveFileId: uploaded.fileId,
        drivePdfUrl: uploaded.webViewLink,
      },
      uploaded: true,
      warning: null,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to upload PDF to Google Drive.";
    if (options.throwOnUnconfigured) {
      throw new Error(message);
    }
    return {
      certificate: cert,
      uploaded: false,
      warning: message,
    };
  }
}
