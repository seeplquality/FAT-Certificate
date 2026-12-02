import { getCompanySettings, updateCertificateDriveLink } from "./db";
import { getDriveConfigSummary, uploadPdfToGoogleDrive } from "./drive";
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
  const cfg = getDriveConfigSummary();
  if (!cfg.configured) {
    if (options.throwOnUnconfigured) {
      throw new Error(
        "Google Drive archival is not configured. Set GOOGLE_DRIVE_FOLDER_ID and Google credentials."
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

    const uploaded = await uploadPdfToGoogleDrive({
      pdfBuffer,
      fileName,
    });

    const updated = await updateCertificateDriveLink(
      cert.id,
      cert.currentRevision,
      uploaded.fileId,
      uploaded.webViewLink
    );

    return {
      certificate: updated || {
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
