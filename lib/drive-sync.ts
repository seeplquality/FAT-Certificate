import { asUploadPdfToDrive, isAppsScriptConfigured } from "./apps-script";
import { getCompanySettings } from "./db";
import { generateFatPdfBuffer } from "./pdf/generateFatPdf";
import { CertificateRecord } from "./types";

export async function archiveCertificatePdfToDrive(
  cert: CertificateRecord,
  options: { throwOnUnconfigured?: boolean } = {}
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
    const settings = await getCompanySettings();
    const pdfBuffer = await generateFatPdfBuffer(cert.payload, settings);
    const safeBase = (cert.repNo || cert.workOrderNo || cert.id).replace(
      /[^a-zA-Z0-9_-]+/g,
      "_"
    );
    const fileName = `SEEPL_FAT_${safeBase}_R${cert.currentRevision}.pdf`;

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
