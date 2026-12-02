import { GoogleAuth, OAuth2Client } from "google-auth-library";

export interface DriveUploadResult {
  fileId: string;
  webViewLink: string;
  fileName: string;
}

export function getDriveConfigSummary() {
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || null;
  const hasOAuth = Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim()
  );
  const hasServiceAccount = Boolean(
    (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
      process.env.GOOGLE_PRIVATE_KEY?.trim()) ||
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()
  );

  return {
    configured: Boolean(folderId && (hasOAuth || hasServiceAccount)),
    folderId,
    authMode: hasOAuth
      ? ("OAUTH2_USER" as const)
      : hasServiceAccount
      ? ("SERVICE_ACCOUNT" as const)
      : ("NONE" as const),
  };
}

async function getDriveAccessToken(): Promise<string> {
  const oauthClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const oauthClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const oauthRefreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();

  if (oauthClientId && oauthClientSecret && oauthRefreshToken) {
    const oauth2 = new OAuth2Client(oauthClientId, oauthClientSecret);
    oauth2.setCredentials({ refresh_token: oauthRefreshToken });
    const res = await oauth2.getAccessToken();
    if (!res.token) {
      throw new Error("Failed to obtain Google Drive OAuth2 access token.");
    }
    return res.token;
  }

  let clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || "";
  let privateKey = process.env.GOOGLE_PRIVATE_KEY?.trim() || "";
  const jsonRaw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if ((!clientEmail || !privateKey) && jsonRaw) {
    const parsed = JSON.parse(jsonRaw) as {
      client_email?: string;
      private_key?: string;
    };
    clientEmail = clientEmail || parsed.client_email || "";
    privateKey = privateKey || parsed.private_key || "";
  }
  if (privateKey) privateKey = privateKey.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    throw new Error("Google credentials are not configured for Google Drive.");
  }

  const auth = new GoogleAuth({
    credentials: { client_email: clientEmail, private_key: privateKey },
    scopes: ["https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/drive"],
  });
  const client = await auth.getClient();
  const tokenRes = await client.getAccessToken();
  if (!tokenRes.token) {
    throw new Error("Failed to obtain Google Service Account access token for Drive.");
  }
  return tokenRes.token;
}

export async function uploadPdfToGoogleDrive(input: {
  pdfBuffer: Buffer;
  fileName: string;
  existingFileId?: string | null;
}): Promise<DriveUploadResult> {
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
  if (!folderId) {
    throw new Error("GOOGLE_DRIVE_FOLDER_ID environment variable is not set.");
  }

  const token = await getDriveAccessToken();
  const boundary = `seepl_boundary_${Date.now()}`;

  const metadata: Record<string, unknown> = {
    name: input.fileName,
    mimeType: "application/pdf",
  };
  if (!input.existingFileId) {
    metadata.parents = [folderId];
  }

  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
    "utf8"
  );
  const closing = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const body = Buffer.concat([preamble, input.pdfBuffer, closing]);

  const isUpdate = Boolean(input.existingFileId);
  const url = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        input.existingFileId!
      )}?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink`;

  const res = await fetch(url, {
    method: isUpdate ? "PATCH" : "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    if (errText.includes("storageQuotaExceeded")) {
      throw new Error(
        "Google Drive upload blocked: Service Accounts do not have personal My Drive quota. Use a Google Workspace Shared Drive for GOOGLE_DRIVE_FOLDER_ID, or configure GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET / GOOGLE_OAUTH_REFRESH_TOKEN."
      );
    }
    throw new Error(`Google Drive upload failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };

  return {
    fileId: data.id,
    fileName: data.name || input.fileName,
    webViewLink:
      data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}
