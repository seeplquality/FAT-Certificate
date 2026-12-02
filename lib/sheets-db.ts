import crypto from "node:crypto";
import { GoogleAuth } from "google-auth-library";
import { hashPassword } from "./auth";
import { formatDisplayDate, STANDARD_COMPANY_SETTINGS } from "./defaults";
import {
  AppUser,
  AssetKind,
  CertificateRecord,
  CertificateRevisionRecord,
  CertificateStatus,
  CompanySettings,
  FatCertificatePayload,
  StoredAsset,
  UserRole,
} from "./types";

const DEFAULT_SPREADSHEET_ID = "1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU";
const CHUNK_SIZE = 40_000; // Safe margin under Google Sheets 50,000 char/cell limit

const TABS = {
  USERS: "FAT_Users",
  SETTINGS: "FAT_Settings",
  ASSETS: "FAT_Assets",
  ASSET_CHUNKS: "FAT_Asset_Chunks",
  CERTIFICATES: "FAT_Certificates",
  REVISIONS: "FAT_Revisions",
} as const;

const HEADERS: Record<(typeof TABS)[keyof typeof TABS], string[]> = {
  [TABS.USERS]: [
    "id",
    "email",
    "name",
    "role",
    "password_hash",
    "active",
    "created_at",
    "updated_at",
  ],
  [TABS.SETTINGS]: [
    "id",
    "company_name",
    "manufacturer_name",
    "doc_no",
    "quality_assurance_plan",
    "footer_line1",
    "footer_line2",
    "footer_email",
    "default_tested_by",
    "default_witnessed_by",
    "default_tested_signature_id",
    "default_witnessed_signature_id",
    "default_company_seal_id",
    "updated_by",
    "updated_at",
  ],
  [TABS.ASSETS]: [
    "id",
    "kind",
    "label",
    "person_name",
    "mime_type",
    "file_name",
    "byte_size",
    "blob_url",
    "is_default",
    "uploaded_by",
    "created_at",
  ],
  [TABS.ASSET_CHUNKS]: ["asset_id", "chunk_index", "chunk_data"],
  [TABS.CERTIFICATES]: [
    "id",
    "status",
    "current_revision",
    "doc_no",
    "rep_no",
    "rep_date",
    "work_order_no",
    "panel_description",
    "quantity",
    "client",
    "project",
    "certificate_date",
    "payload_json",
    "tested_signature_id",
    "witnessed_signature_id",
    "company_seal_id",
    "created_by",
    "updated_by",
    "finalized_at",
    "created_at",
    "updated_at",
    "drive_file_id",
    "drive_pdf_url",
  ],
  [TABS.REVISIONS]: [
    "id",
    "certificate_id",
    "revision_number",
    "status",
    "rep_no",
    "work_order_no",
    "change_note",
    "payload_json",
    "revised_by",
    "created_at",
    "drive_file_id",
    "drive_pdf_url",
  ],
};

export interface SheetsUserRow extends AppUser {
  passwordHash: string;
}

export interface SheetsAssetWithData extends StoredAsset {
  dataBase64: string | null;
}

export function chunkBase64(data: string, chunkSize = CHUNK_SIZE): string[] {
  if (!data) return [];
  const chunks: string[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    chunks.push(data.slice(i, i + chunkSize));
  }
  return chunks;
}

export function reassembleBase64(
  rows: Array<{ chunkIndex: number; chunkData: string }>
): string | null {
  if (!rows.length) return null;
  return [...rows]
    .sort((a, b) => a.chunkIndex - b.chunkIndex)
    .map((r) => r.chunkData)
    .join("");
}

function getGoogleCredentials() {
  const dbSpreadsheetId =
    process.env.GOOGLE_DB_SPREADSHEET_ID?.trim() ||
    process.env.GOOGLE_SPREADSHEET_ID?.trim() ||
    DEFAULT_SPREADSHEET_ID;

  let clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || "";
  let privateKey = process.env.GOOGLE_PRIVATE_KEY?.trim() || "";

  const jsonRaw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if ((!clientEmail || !privateKey) && jsonRaw) {
    try {
      const parsed = JSON.parse(jsonRaw) as {
        client_email?: string;
        private_key?: string;
      };
      clientEmail = clientEmail || parsed.client_email || "";
      privateKey = privateKey || parsed.private_key || "";
    } catch {
      // handled below
    }
  }
  if (privateKey) {
    privateKey = privateKey.replace(/\\n/g, "\n");
  }

  return {
    dbSpreadsheetId,
    clientEmail,
    privateKey,
    hasCredentials: Boolean(clientEmail && privateKey),
  };
}

export function hasGoogleSheetsCredentials(): boolean {
  return getGoogleCredentials().hasCredentials;
}

export function getSheetsDbSpreadsheetId(): string {
  return getGoogleCredentials().dbSpreadsheetId;
}

async function getAccessToken(): Promise<{ token: string; spreadsheetId: string }> {
  const cfg = getGoogleCredentials();
  if (!cfg.hasCredentials) {
    throw new Error(
      "Google Service Account credentials (GOOGLE_SERVICE_ACCOUNT_EMAIL & GOOGLE_PRIVATE_KEY) are required."
    );
  }
  const auth = new GoogleAuth({
    credentials: {
      client_email: cfg.clientEmail,
      private_key: cfg.privateKey,
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const client = await auth.getClient();
  const res = await client.getAccessToken();
  if (!res.token) {
    throw new Error("Failed to obtain Google OAuth token.");
  }
  return { token: res.token, spreadsheetId: cfg.dbSpreadsheetId };
}

async function sheetsFetch<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    if (res.status === 403) {
      throw new Error(
        `Google Sheets write access denied (403). Ensure the spreadsheet is shared with Editor permission to the Service Account email. Details: ${body}`
      );
    }
    throw new Error(`Google Sheets API error (${res.status}): ${body}`);
  }
  return (await res.json()) as T;
}

let sheetsInitPromise: Promise<Map<string, number>> | null = null;

async function ensureSheetsDbReady(): Promise<{
  token: string;
  spreadsheetId: string;
  sheetIds: Map<string, number>;
}> {
  const { token, spreadsheetId } = await getAccessToken();

  if (!sheetsInitPromise) {
    sheetsInitPromise = (async () => {
      const meta = await sheetsFetch<{
        sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
      }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}?fields=sheets.properties`,
        token
      );

      const sheetIds = new Map<string, number>();
      for (const s of meta.sheets || []) {
        if (s.properties?.title && s.properties.sheetId !== undefined) {
          sheetIds.set(s.properties.title, s.properties.sheetId);
        }
      }

      const missingTabs = Object.values(TABS).filter((t) => !sheetIds.has(t));
      if (missingTabs.length > 0) {
        const batchRes = await sheetsFetch<{
          replies?: Array<{ addSheet?: { properties?: { sheetId?: number; title?: string } } }>;
        }>(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}:batchUpdate`,
          token,
          {
            method: "POST",
            body: JSON.stringify({
              requests: missingTabs.map((title) => ({
                addSheet: { properties: { title } },
              })),
            }),
          }
        );

        for (const r of batchRes.replies || []) {
          const props = r.addSheet?.properties;
          if (props?.title && props.sheetId !== undefined) {
            sheetIds.set(props.title, props.sheetId);
          }
        }

        // Write header rows for newly created tabs
        await Promise.all(
          missingTabs.map((tab) =>
            sheetsFetch(
              `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
                spreadsheetId
              )}/values/${encodeURIComponent(
                `${tab}!A1`
              )}?valueInputOption=RAW`,
              token,
              {
                method: "PUT",
                body: JSON.stringify({ values: [HEADERS[tab]] }),
              }
            )
          )
        );
      }

      // Ensure default settings row exists
      const settingsRes = await sheetsFetch<{ values?: string[][] }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(
          `${TABS.SETTINGS}!A2:O`
        )}?valueRenderOption=UNFORMATTED_VALUE`,
        token
      );
      if (!settingsRes.values?.length) {
        const now = new Date().toISOString();
        await sheetsFetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(
            `${TABS.SETTINGS}!A1`
          )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
          token,
          {
            method: "POST",
            body: JSON.stringify({
              values: [
                [
                  "default",
                  STANDARD_COMPANY_SETTINGS.companyName,
                  STANDARD_COMPANY_SETTINGS.manufacturerName,
                  STANDARD_COMPANY_SETTINGS.docNo,
                  STANDARD_COMPANY_SETTINGS.qualityAssurancePlan,
                  STANDARD_COMPANY_SETTINGS.footerLine1,
                  STANDARD_COMPANY_SETTINGS.footerLine2,
                  STANDARD_COMPANY_SETTINGS.footerEmail,
                  STANDARD_COMPANY_SETTINGS.defaultTestedBy,
                  STANDARD_COMPANY_SETTINGS.defaultWitnessedBy,
                  "",
                  "",
                  "",
                  "",
                  now,
                ],
              ],
            }),
          }
        );
      }

      // Seed initial admin if ADMIN_EMAIL & ADMIN_PASSWORD are provided and FAT_Users is empty
      const usersRes = await sheetsFetch<{ values?: string[][] }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(
          `${TABS.USERS}!A2:H`
        )}?valueRenderOption=UNFORMATTED_VALUE`,
        token
      );
      if (!usersRes.values?.length) {
        const adminEmail = process.env.ADMIN_EMAIL?.trim();
        const adminPass = process.env.ADMIN_PASSWORD?.trim();
        const adminName = process.env.ADMIN_NAME?.trim() || "SEEPL Quality Admin";
        if (adminEmail && adminPass) {
          const now = new Date().toISOString();
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheetId
            )}/values/${encodeURIComponent(
              `${TABS.USERS}!A1`
            )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
            token,
            {
              method: "POST",
              body: JSON.stringify({
                values: [
                  [
                    crypto.randomUUID(),
                    adminEmail.toLowerCase(),
                    adminName,
                    "ADMIN",
                    hashPassword(adminPass),
                    "TRUE",
                    now,
                    now,
                  ],
                ],
              }),
            }
          );
        }
      }

      return sheetIds;
    })().catch((err) => {
      sheetsInitPromise = null;
      throw err;
    });
  }

  const sheetIds = await sheetsInitPromise;
  return { token, spreadsheetId, sheetIds };
}

async function readRows(tab: string): Promise<string[][]> {
  const { token, spreadsheetId } = await ensureSheetsDbReady();
  const data = await sheetsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${tab}!A2:Z`
    )}?valueRenderOption=UNFORMATTED_VALUE`,
    token
  );
  return (data.values || []).map((row) => row.map((cell) => String(cell ?? "")));
}

async function appendRows(tab: string, rows: unknown[][]): Promise<void> {
  if (!rows.length) return;
  const { token, spreadsheetId } = await ensureSheetsDbReady();
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${tab}!A1`
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: "POST",
      body: JSON.stringify({ values: rows }),
    }
  );
}

async function updateRow(tab: string, rowNumber1Based: number, row: unknown[]): Promise<void> {
  const { token, spreadsheetId } = await ensureSheetsDbReady();
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${tab}!A${rowNumber1Based}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: "PUT",
      body: JSON.stringify({ values: [row] }),
    }
  );
}

async function deleteRowIndices(tab: string, rowIndices1Based: number[]): Promise<void> {
  if (!rowIndices1Based.length) return;
  const { token, spreadsheetId, sheetIds } = await ensureSheetsDbReady();
  const sheetId = sheetIds.get(tab);
  if (sheetId === undefined) return;

  // Delete from bottom to top so row shifts don't invalidate remaining indices
  const sortedDesc = [...rowIndices1Based].sort((a, b) => b - a);
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    token,
    {
      method: "POST",
      body: JSON.stringify({
        requests: sortedDesc.map((rowNum) => ({
          deleteDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: rowNum - 1,
              endIndex: rowNum,
            },
          },
        })),
      }),
    }
  );
}

// =============================================================================
// USERS
// =============================================================================

export async function sheetsHasAnyUsers(): Promise<boolean> {
  const rows = await readRows(TABS.USERS);
  return rows.some((r) => Boolean(r[0]));
}

export async function sheetsListUsers(): Promise<AppUser[]> {
  const rows = await readRows(TABS.USERS);
  return rows
    .filter((r) => r[0])
    .map((r) => ({
      id: r[0],
      email: r[1],
      name: r[2],
      role: (r[3] as UserRole) || "VIEWER",
      active: r[5]?.toUpperCase() !== "FALSE",
      createdAt: r[6] || new Date().toISOString(),
    }));
}

export async function sheetsGetUserByEmail(
  email: string
): Promise<SheetsUserRow | null> {
  const normalized = email.trim().toLowerCase();
  const rows = await readRows(TABS.USERS);
  const r = rows.find((row) => row[1]?.trim().toLowerCase() === normalized);
  if (!r) return null;
  return {
    id: r[0],
    email: r[1],
    name: r[2],
    role: (r[3] as UserRole) || "VIEWER",
    passwordHash: r[4],
    active: r[5]?.toUpperCase() !== "FALSE",
    createdAt: r[6] || new Date().toISOString(),
  };
}

export async function sheetsCreateUser(input: {
  email: string;
  name: string;
  role: UserRole;
  password: string;
}): Promise<AppUser> {
  const existing = await sheetsGetUserByEmail(input.email);
  if (existing) {
    throw new Error("A user with this email already exists.");
  }
  const id = crypto.randomUUID();
  const email = input.email.trim().toLowerCase();
  const now = new Date().toISOString();
  await appendRows(TABS.USERS, [
    [
      id,
      email,
      input.name.trim(),
      input.role,
      hashPassword(input.password),
      "TRUE",
      now,
      now,
    ],
  ]);
  return {
    id,
    email,
    name: input.name.trim(),
    role: input.role,
    active: true,
    createdAt: now,
  };
}

export async function sheetsUpdateUserRoleOrStatus(
  id: string,
  patch: { role?: UserRole; active?: boolean }
): Promise<void> {
  const rows = await readRows(TABS.USERS);
  const idx = rows.findIndex((r) => r[0] === id);
  if (idx < 0) return;
  const r = rows[idx];
  const now = new Date().toISOString();
  await updateRow(TABS.USERS, idx + 2, [
    r[0],
    r[1],
    r[2],
    patch.role ?? r[3],
    r[4],
    patch.active !== undefined ? (patch.active ? "TRUE" : "FALSE") : r[5],
    r[6],
    now,
  ]);
}

// =============================================================================
// COMPANY SETTINGS
// =============================================================================

export async function sheetsGetCompanySettings(): Promise<CompanySettings> {
  const rows = await readRows(TABS.SETTINGS);
  const r = rows.find((row) => row[0] === "default") || rows[0];
  if (!r) {
    return { ...STANDARD_COMPANY_SETTINGS, updatedAt: new Date().toISOString() };
  }
  return {
    id: r[0] || "default",
    companyName: r[1] || STANDARD_COMPANY_SETTINGS.companyName,
    manufacturerName: r[2] || STANDARD_COMPANY_SETTINGS.manufacturerName,
    docNo: r[3] || STANDARD_COMPANY_SETTINGS.docNo,
    qualityAssurancePlan:
      r[4] || STANDARD_COMPANY_SETTINGS.qualityAssurancePlan,
    footerLine1: r[5] || STANDARD_COMPANY_SETTINGS.footerLine1,
    footerLine2: r[6] || STANDARD_COMPANY_SETTINGS.footerLine2,
    footerEmail: r[7] || STANDARD_COMPANY_SETTINGS.footerEmail,
    defaultTestedBy: r[8] || "",
    defaultWitnessedBy: r[9] || "",
    defaultTestedSignatureId: r[10] || null,
    defaultWitnessedSignatureId: r[11] || null,
    defaultCompanySealId: r[12] || null,
    updatedBy: r[13] || null,
    updatedAt: r[14] || new Date().toISOString(),
  };
}

export async function sheetsUpdateCompanySettings(
  patch: Partial<CompanySettings>,
  updatedBy: string
): Promise<CompanySettings> {
  const current = await sheetsGetCompanySettings();
  const next: CompanySettings = {
    ...current,
    ...patch,
    id: "default",
    updatedBy,
    updatedAt: new Date().toISOString(),
  };

  const rows = await readRows(TABS.SETTINGS);
  const idx = rows.findIndex((row) => row[0] === "default");
  const rowData = [
    next.id,
    next.companyName,
    next.manufacturerName,
    next.docNo,
    next.qualityAssurancePlan,
    next.footerLine1,
    next.footerLine2,
    next.footerEmail,
    next.defaultTestedBy,
    next.defaultWitnessedBy,
    next.defaultTestedSignatureId || "",
    next.defaultWitnessedSignatureId || "",
    next.defaultCompanySealId || "",
    updatedBy,
    next.updatedAt,
  ];
  if (idx >= 0) {
    await updateRow(TABS.SETTINGS, idx + 2, rowData);
  } else {
    await appendRows(TABS.SETTINGS, [rowData]);
  }
  return next;
}

// =============================================================================
// ASSETS (SIGNATURES & COMPANY SEAL)
// =============================================================================

export async function sheetsListAssets(kind?: AssetKind): Promise<StoredAsset[]> {
  const rows = await readRows(TABS.ASSETS);
  return rows
    .filter((r) => r[0] && (!kind || r[1] === kind))
    .map((r) => ({
      id: r[0],
      kind: r[1] as AssetKind,
      label: r[2],
      personName: r[3] || null,
      mimeType: r[4],
      fileName: r[5],
      byteSize: Number(r[6] || 0),
      blobUrl: r[7] || null,
      isDefault: r[8]?.toUpperCase() === "TRUE",
      uploadedBy: r[9] || null,
      createdAt: r[10] || new Date().toISOString(),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function sheetsGetAssetWithData(
  id: string
): Promise<SheetsAssetWithData | null> {
  const rows = await readRows(TABS.ASSETS);
  const r = rows.find((row) => row[0] === id);
  if (!r) return null;

  const blobUrl = r[7] || null;
  let dataBase64: string | null = null;
  if (!blobUrl) {
    const chunkRows = await readRows(TABS.ASSET_CHUNKS);
    const matchedChunks = chunkRows
      .filter((c) => c[0] === id)
      .map((c) => ({ chunkIndex: Number(c[1] || 0), chunkData: c[2] || "" }));
    dataBase64 = reassembleBase64(matchedChunks);
  }

  return {
    id: r[0],
    kind: r[1] as AssetKind,
    label: r[2],
    personName: r[3] || null,
    mimeType: r[4],
    fileName: r[5],
    byteSize: Number(r[6] || 0),
    blobUrl,
    dataBase64,
    isDefault: r[8]?.toUpperCase() === "TRUE",
    uploadedBy: r[9] || null,
    createdAt: r[10] || new Date().toISOString(),
  };
}

export async function sheetsCreateStoredAsset(input: {
  id: string;
  kind: AssetKind;
  label: string;
  personName?: string | null;
  mimeType: string;
  fileName: string;
  byteSize: number;
  blobUrl: string | null;
  dataBase64: string | null;
  isDefault: boolean;
  uploadedBy: string;
}): Promise<StoredAsset> {
  const createdAt = new Date().toISOString();

  if (input.isDefault) {
    const existingRows = await readRows(TABS.ASSETS);
    for (let i = 0; i < existingRows.length; i++) {
      const r = existingRows[i];
      if (r[1] === input.kind && r[8]?.toUpperCase() === "TRUE") {
        const updated = [...r];
        updated[8] = "FALSE";
        await updateRow(TABS.ASSETS, i + 2, updated);
      }
    }
  }

  await appendRows(TABS.ASSETS, [
    [
      input.id,
      input.kind,
      input.label,
      input.personName || "",
      input.mimeType,
      input.fileName,
      String(input.byteSize),
      input.blobUrl || "",
      input.isDefault ? "TRUE" : "FALSE",
      input.uploadedBy,
      createdAt,
    ],
  ]);

  if (input.dataBase64) {
    const chunks = chunkBase64(input.dataBase64);
    await appendRows(
      TABS.ASSET_CHUNKS,
      chunks.map((chunk, idx) => [input.id, String(idx), chunk])
    );
  }

  if (input.isDefault) {
    if (input.kind === "TESTED_SIGNATURE") {
      await sheetsUpdateCompanySettings(
        {
          defaultTestedSignatureId: input.id,
          ...(input.personName ? { defaultTestedBy: input.personName } : {}),
        },
        input.uploadedBy
      );
    } else if (input.kind === "WITNESSED_SIGNATURE") {
      await sheetsUpdateCompanySettings(
        {
          defaultWitnessedSignatureId: input.id,
          ...(input.personName ? { defaultWitnessedBy: input.personName } : {}),
        },
        input.uploadedBy
      );
    } else if (input.kind === "COMPANY_SEAL") {
      await sheetsUpdateCompanySettings(
        { defaultCompanySealId: input.id },
        input.uploadedBy
      );
    }
  }

  const { dataBase64: _d, ...safe } = { ...input, createdAt };
  return safe;
}

export async function sheetsSetDefaultAsset(
  id: string,
  updatedBy: string
): Promise<void> {
  const rows = await readRows(TABS.ASSETS);
  const target = rows.find((r) => r[0] === id);
  if (!target) throw new Error("Asset not found.");
  const kind = target[1] as AssetKind;
  const personName = target[3] || null;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r[1] === kind) {
      const nextDefault = r[0] === id ? "TRUE" : "FALSE";
      if ((r[8] || "FALSE").toUpperCase() !== nextDefault) {
        const updated = [...r];
        updated[8] = nextDefault;
        await updateRow(TABS.ASSETS, i + 2, updated);
      }
    }
  }

  if (kind === "TESTED_SIGNATURE") {
    await sheetsUpdateCompanySettings(
      {
        defaultTestedSignatureId: id,
        ...(personName ? { defaultTestedBy: personName } : {}),
      },
      updatedBy
    );
  } else if (kind === "WITNESSED_SIGNATURE") {
    await sheetsUpdateCompanySettings(
      {
        defaultWitnessedSignatureId: id,
        ...(personName ? { defaultWitnessedBy: personName } : {}),
      },
      updatedBy
    );
  } else if (kind === "COMPANY_SEAL") {
    await sheetsUpdateCompanySettings({ defaultCompanySealId: id }, updatedBy);
  }
}

export async function sheetsDeleteStoredAsset(id: string): Promise<void> {
  const [assetRows, chunkRows] = await Promise.all([
    readRows(TABS.ASSETS),
    readRows(TABS.ASSET_CHUNKS),
  ]);
  const assetIndices = assetRows
    .map((r, i) => (r[0] === id ? i + 2 : -1))
    .filter((i) => i > 0);
  const chunkIndices = chunkRows
    .map((r, i) => (r[0] === id ? i + 2 : -1))
    .filter((i) => i > 0);

  await deleteRowIndices(TABS.ASSETS, assetIndices);
  await deleteRowIndices(TABS.ASSET_CHUNKS, chunkIndices);
}

// =============================================================================
// CERTIFICATES & REVISIONS
// =============================================================================

function mapCertRow(r: string[]): CertificateRecord {
  return {
    id: r[0],
    status: (r[1] as CertificateStatus) || "DRAFT",
    currentRevision: Number(r[2] || 1),
    docNo: r[3],
    repNo: r[4],
    repDate: r[5],
    workOrderNo: r[6],
    panelDescription: r[7],
    quantity: r[8],
    client: r[9],
    project: r[10],
    certificateDate: r[11],
    payload: JSON.parse(r[12]) as FatCertificatePayload,
    testedSignatureId: r[13] || null,
    witnessedSignatureId: r[14] || null,
    companySealId: r[15] || null,
    createdBy: r[16] || null,
    updatedBy: r[17] || null,
    finalizedAt: r[18] || null,
    createdAt: r[19] || new Date().toISOString(),
    updatedAt: r[20] || new Date().toISOString(),
    driveFileId: r[21] || null,
    drivePdfUrl: r[22] || null,
  };
}

function certToRow(record: CertificateRecord): string[] {
  return [
    record.id,
    record.status,
    String(record.currentRevision),
    record.docNo,
    record.repNo,
    record.repDate,
    record.workOrderNo,
    record.panelDescription,
    record.quantity,
    record.client,
    record.project,
    record.certificateDate,
    JSON.stringify(record.payload),
    record.testedSignatureId || "",
    record.witnessedSignatureId || "",
    record.companySealId || "",
    record.createdBy || "",
    record.updatedBy || "",
    record.finalizedAt || "",
    record.createdAt,
    record.updatedAt,
    record.driveFileId || "",
    record.drivePdfUrl || "",
  ];
}

export async function sheetsListAllCertificates(): Promise<CertificateRecord[]> {
  const rows = await readRows(TABS.CERTIFICATES);
  return rows
    .filter((r) => r[0] && r[12])
    .map(mapCertRow)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function sheetsGetCertificateById(
  id: string
): Promise<CertificateRecord | null> {
  const rows = await readRows(TABS.CERTIFICATES);
  const r = rows.find((row) => row[0] === id);
  return r && r[12] ? mapCertRow(r) : null;
}

export async function sheetsGetCertificateRevisions(
  certificateId: string
): Promise<CertificateRevisionRecord[]> {
  const rows = await readRows(TABS.REVISIONS);
  return rows
    .filter((r) => r[1] === certificateId && r[7])
    .map((r) => ({
      id: r[0],
      certificateId: r[1],
      revisionNumber: Number(r[2] || 1),
      status: (r[3] as CertificateStatus) || "DRAFT",
      repNo: r[4],
      workOrderNo: r[5],
      changeNote: r[6] || "",
      payload: JSON.parse(r[7]) as FatCertificatePayload,
      revisedBy: r[8] || null,
      createdAt: r[9] || new Date().toISOString(),
      driveFileId: r[10] || null,
      drivePdfUrl: r[11] || null,
    }))
    .sort((a, b) => b.revisionNumber - a.revisionNumber);
}

export async function sheetsCreateCertificate(input: {
  payload: FatCertificatePayload;
  status: CertificateStatus;
  userEmail: string;
  changeNote?: string;
}): Promise<CertificateRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const repDate = formatDisplayDate(input.payload.certificateDate);
  const finalizedAt = input.status === "FINALIZED" ? now : null;

  const record: CertificateRecord = {
    id,
    status: input.status,
    currentRevision: 1,
    docNo: input.payload.docNo,
    repNo: input.payload.repNo,
    repDate,
    workOrderNo: input.payload.workOrderNo,
    panelDescription: input.payload.panelDescription,
    quantity: input.payload.quantity,
    client: input.payload.client,
    project: input.payload.project,
    certificateDate: input.payload.certificateDate,
    payload: input.payload,
    testedSignatureId: input.payload.testedBySignatureId,
    witnessedSignatureId: input.payload.witnessedBySignatureId,
    companySealId: input.payload.companySealId,
    createdBy: input.userEmail,
    updatedBy: input.userEmail,
    finalizedAt,
    createdAt: now,
    updatedAt: now,
  };

  const changeNote =
    input.changeNote ||
    (input.status === "FINALIZED"
      ? "Initial finalized release"
      : "Initial draft saved");

  await appendRows(TABS.CERTIFICATES, [certToRow(record)]);
  await appendRows(TABS.REVISIONS, [
    [
      crypto.randomUUID(),
      id,
      "1",
      record.status,
      record.repNo,
      record.workOrderNo,
      changeNote,
      JSON.stringify(record.payload),
      input.userEmail,
      now,
    ],
  ]);

  return record;
}

export async function sheetsUpdateCertificate(
  id: string,
  input: {
    payload: FatCertificatePayload;
    status: CertificateStatus;
    userEmail: string;
    changeNote?: string;
  }
): Promise<CertificateRecord> {
  const certRows = await readRows(TABS.CERTIFICATES);
  const idx = certRows.findIndex((r) => r[0] === id);
  if (idx < 0) throw new Error("Certificate not found.");

  const existing = mapCertRow(certRows[idx]);
  const now = new Date().toISOString();
  const repDate = formatDisplayDate(input.payload.certificateDate);

  const shouldIncrementRevision =
    existing.status === "FINALIZED" || input.status === "FINALIZED";
  const nextRevision = shouldIncrementRevision
    ? existing.currentRevision + 1
    : existing.currentRevision;

  const nextStatus: CertificateStatus =
    existing.status === "FINALIZED" ? "FINALIZED" : input.status;
  const finalizedAt =
    nextStatus === "FINALIZED" ? existing.finalizedAt || now : null;

  const updated: CertificateRecord = {
    ...existing,
    status: nextStatus,
    currentRevision: nextRevision,
    docNo: input.payload.docNo,
    repNo: input.payload.repNo,
    repDate,
    workOrderNo: input.payload.workOrderNo,
    panelDescription: input.payload.panelDescription,
    quantity: input.payload.quantity,
    client: input.payload.client,
    project: input.payload.project,
    certificateDate: input.payload.certificateDate,
    payload: input.payload,
    testedSignatureId: input.payload.testedBySignatureId,
    witnessedSignatureId: input.payload.witnessedBySignatureId,
    companySealId: input.payload.companySealId,
    updatedBy: input.userEmail,
    finalizedAt,
    updatedAt: now,
  };

  await updateRow(TABS.CERTIFICATES, idx + 2, certToRow(updated));

  if (shouldIncrementRevision) {
    await appendRows(TABS.REVISIONS, [
      [
        crypto.randomUUID(),
        id,
        String(nextRevision),
        updated.status,
        updated.repNo,
        updated.workOrderNo,
        input.changeNote ||
          (existing.status === "FINALIZED"
            ? `Revision ${nextRevision} saved`
            : "Certificate finalized"),
        JSON.stringify(updated.payload),
        input.userEmail,
        now,
      ],
    ]);
  } else {
    const revRows = await readRows(TABS.REVISIONS);
    const revIdx = revRows.findIndex(
      (r) => r[1] === id && Number(r[2]) === nextRevision
    );
    if (revIdx >= 0) {
      const existingRev = revRows[revIdx];
      await updateRow(TABS.REVISIONS, revIdx + 2, [
        existingRev[0],
        id,
        String(nextRevision),
        updated.status,
        updated.repNo,
        updated.workOrderNo,
        existingRev[6] || "Initial draft saved",
        JSON.stringify(updated.payload),
        input.userEmail,
        now,
      ]);
    }
  }

  return updated;
}

export async function sheetsDeleteCertificate(id: string): Promise<void> {
  const [certRows, revRows] = await Promise.all([
    readRows(TABS.CERTIFICATES),
    readRows(TABS.REVISIONS),
  ]);
  const certIndices = certRows
    .map((r, i) => (r[0] === id ? i + 2 : -1))
    .filter((i) => i > 0);
  const revIndices = revRows
    .map((r, i) => (r[1] === id ? i + 2 : -1))
    .filter((i) => i > 0);

  await deleteRowIndices(TABS.CERTIFICATES, certIndices);
  await deleteRowIndices(TABS.REVISIONS, revIndices);
}

export async function sheetsSetCertificateDriveLink(
  certificateId: string,
  revisionNumber: number,
  driveFileId: string,
  drivePdfUrl: string
): Promise<void> {
  const [certRows, revRows] = await Promise.all([
    readRows(TABS.CERTIFICATES),
    readRows(TABS.REVISIONS),
  ]);
  const certIdx = certRows.findIndex((r) => r[0] === certificateId);
  if (certIdx >= 0) {
    const cert = mapCertRow(certRows[certIdx]);
    cert.driveFileId = driveFileId;
    cert.drivePdfUrl = drivePdfUrl;
    await updateRow(TABS.CERTIFICATES, certIdx + 2, certToRow(cert));
  }
  const revIdx = revRows.findIndex(
    (r) => r[1] === certificateId && Number(r[2]) === revisionNumber
  );
  if (revIdx >= 0) {
    const r = [...revRows[revIdx]];
    while (r.length < 12) r.push("");
    r[10] = driveFileId;
    r[11] = drivePdfUrl;
    await updateRow(TABS.REVISIONS, revIdx + 2, r);
  }
}
