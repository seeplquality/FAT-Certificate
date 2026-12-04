import crypto from "node:crypto";
import { formatDisplayDate, STANDARD_COMPANY_SETTINGS } from "./defaults";
import {
  AssetKind,
  CertificateRecord,
  CertificateRevisionRecord,
  CertificateStatus,
  CompanySettings,
  FatCertificatePayload,
  StoredAsset,
} from "./types";

const CHUNK_SIZE = 40_000;
const TAB_CACHE_TTL_MS = 30_000;

export const APPS_SCRIPT_TABS = {
  SETTINGS: "FAT_Settings",
  ASSETS: "FAT_Assets",
  ASSET_CHUNKS: "FAT_Asset_Chunks",
  CERTIFICATES: "FAT_Certificates",
  REVISIONS: "FAT_Revisions",
} as const;

const tabReadCache = new Map<string, { rows: string[][]; expiresAt: number }>();
const tabInflight = new Map<string, Promise<string[][]>>();

export function invalidateAppsScriptTabCache(tab?: string) {
  if (!tab) {
    tabReadCache.clear();
    return;
  }
  tabReadCache.delete(tab);
}

export function getAppsScriptConfig() {
  const url = process.env.APPS_SCRIPT_URL?.trim() || "";
  const secret = process.env.APPS_SCRIPT_SECRET?.trim() || "";
  return {
    url,
    secret,
    configured: Boolean(url && secret),
  };
}

export function isAppsScriptConfigured(): boolean {
  return getAppsScriptConfig().configured;
}

export async function callAppsScript<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const cfg = getAppsScriptConfig();
  if (!cfg.configured) {
    throw new Error(
      "APPS_SCRIPT_URL and APPS_SCRIPT_SECRET environment variables are required."
    );
  }

  const res = await fetch(cfg.url, {
    method: "POST",
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify({
      secret: cfg.secret,
      action,
      ...payload,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Apps Script HTTP ${res.status}: ${text}`);
  }

  const text = await res.text();
  let parsed: { ok: boolean; data?: T; error?: string };
  try {
    parsed = JSON.parse(text) as { ok: boolean; data?: T; error?: string };
  } catch {
    throw new Error(
      `Apps Script returned non-JSON response. Ensure deployment "Who has access" is set to "Anyone". Snippet: ${text.slice(0, 180)}`
    );
  }

  if (!parsed.ok) {
    throw new Error(parsed.error || `Apps Script action "${action}" failed.`);
  }

  // Invalidate cached tab rows after any Apps Script write mutation
  if (
    action === "appendRows" ||
    action === "updateRowById" ||
    action === "deleteRowsByCol"
  ) {
    const tab = typeof payload.tab === "string" ? payload.tab : undefined;
    invalidateAppsScriptTabCache(tab);
  } else if (action === "clearDefaultAssetKind") {
    invalidateAppsScriptTabCache(APPS_SCRIPT_TABS.ASSETS);
  } else if (action === "updateRevisionRow") {
    invalidateAppsScriptTabCache(APPS_SCRIPT_TABS.REVISIONS);
  } else if (
    action === "saveCertificateBundle" ||
    action === "uploadPdfToDrive"
  ) {
    invalidateAppsScriptTabCache(APPS_SCRIPT_TABS.CERTIFICATES);
    invalidateAppsScriptTabCache(APPS_SCRIPT_TABS.REVISIONS);
  }

  return parsed.data as T;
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

async function readTab(tab: string): Promise<string[][]> {
  const cached = tabReadCache.get(tab);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.rows;
  }
  const existingInflight = tabInflight.get(tab);
  if (existingInflight) {
    return existingInflight;
  }

  const reqPromise = callAppsScript<{ rows: string[][] }>("readTab", { tab })
    .then((res) => {
      const rows = res.rows || [];
      tabReadCache.set(tab, {
        rows,
        expiresAt: Date.now() + TAB_CACHE_TTL_MS,
      });
      return rows;
    })
    .finally(() => {
      tabInflight.delete(tab);
    });

  tabInflight.set(tab, reqPromise);
  return reqPromise;
}

let appsScriptSeeded = false;
async function ensureAppsScriptSeeded(): Promise<string[][]> {
  const settingsRows = await readTab(APPS_SCRIPT_TABS.SETTINGS);
  if (appsScriptSeeded) return settingsRows;

  if (settingsRows.length === 0) {
    const now = new Date().toISOString();
    const defaultRow = [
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
    ];
    await callAppsScript("appendRows", {
      tab: APPS_SCRIPT_TABS.SETTINGS,
      rows: [defaultRow],
    });
    appsScriptSeeded = true;
    return [defaultRow];
  }

  appsScriptSeeded = true;
  return settingsRows;
}

// =============================================================================
// COMPANY SETTINGS
// =============================================================================

export async function asGetCompanySettings(): Promise<CompanySettings> {
  const rows = await ensureAppsScriptSeeded();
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
    defaultTestedBy: r[8] || STANDARD_COMPANY_SETTINGS.defaultTestedBy,
    defaultWitnessedBy: r[9] || STANDARD_COMPANY_SETTINGS.defaultWitnessedBy,
    defaultTestedSignatureId:
      r[10] || STANDARD_COMPANY_SETTINGS.defaultTestedSignatureId,
    defaultWitnessedSignatureId:
      r[11] || STANDARD_COMPANY_SETTINGS.defaultWitnessedSignatureId,
    defaultCompanySealId:
      r[12] || STANDARD_COMPANY_SETTINGS.defaultCompanySealId,
    updatedBy: r[13] || null,
    updatedAt: r[14] || new Date().toISOString(),
  };
}

export async function asUpdateCompanySettings(
  patch: Partial<CompanySettings>,
  updatedBy: string
): Promise<CompanySettings> {
  const current = await asGetCompanySettings();
  const next: CompanySettings = {
    ...current,
    ...patch,
    id: "default",
    updatedBy,
    updatedAt: new Date().toISOString(),
  };

  await callAppsScript("updateRowById", {
    tab: APPS_SCRIPT_TABS.SETTINGS,
    idCol: 0,
    matchId: "default",
    insertIfMissing: true,
    row: [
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
    ],
  });
  return next;
}

// =============================================================================
// ASSETS (SIGNATURES & COMPANY SEAL)
// =============================================================================

export interface AppsScriptAssetWithData extends StoredAsset {
  dataBase64: string | null;
}

export async function asListAssets(kind?: AssetKind): Promise<StoredAsset[]> {
  const rows = await readTab(APPS_SCRIPT_TABS.ASSETS);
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
      isDefault: r[7]?.toUpperCase() === "TRUE",
      uploadedBy: r[8] || null,
      createdAt: r[9] || new Date().toISOString(),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function asGetAssetWithData(
  id: string
): Promise<AppsScriptAssetWithData | null> {
  const [rows, chunkRows] = await Promise.all([
    readTab(APPS_SCRIPT_TABS.ASSETS),
    readTab(APPS_SCRIPT_TABS.ASSET_CHUNKS),
  ]);
  const r = rows.find((row) => row[0] === id);
  if (!r) return null;

  const matchedChunks = chunkRows
    .filter((c) => c[0] === id)
    .map((c) => ({ chunkIndex: Number(c[1] || 0), chunkData: c[2] || "" }));

  return {
    id: r[0],
    kind: r[1] as AssetKind,
    label: r[2],
    personName: r[3] || null,
    mimeType: r[4],
    fileName: r[5],
    byteSize: Number(r[6] || 0),
    dataBase64: reassembleBase64(matchedChunks),
    isDefault: r[7]?.toUpperCase() === "TRUE",
    uploadedBy: r[8] || null,
    createdAt: r[9] || new Date().toISOString(),
  };
}

export async function asCreateStoredAsset(input: {
  id: string;
  kind: AssetKind;
  label: string;
  personName?: string | null;
  mimeType: string;
  fileName: string;
  byteSize: number;
  dataBase64: string;
  isDefault: boolean;
  uploadedBy: string;
}): Promise<StoredAsset> {
  const createdAt = new Date().toISOString();
  if (input.isDefault) {
    await callAppsScript("clearDefaultAssetKind", { kind: input.kind });
  }

  await callAppsScript("appendRows", {
    tab: APPS_SCRIPT_TABS.ASSETS,
    rows: [
      [
        input.id,
        input.kind,
        input.label,
        input.personName || "",
        input.mimeType,
        input.fileName,
        String(input.byteSize),
        input.isDefault ? "TRUE" : "FALSE",
        input.uploadedBy,
        createdAt,
      ],
    ],
  });

  const chunks = chunkBase64(input.dataBase64);
  if (chunks.length > 0) {
    await callAppsScript("appendRows", {
      tab: APPS_SCRIPT_TABS.ASSET_CHUNKS,
      rows: chunks.map((chunk, idx) => [input.id, String(idx), chunk]),
    });
  }

  if (input.isDefault) {
    if (input.kind === "TESTED_SIGNATURE") {
      await asUpdateCompanySettings(
        {
          defaultTestedSignatureId: input.id,
          ...(input.personName ? { defaultTestedBy: input.personName } : {}),
        },
        input.uploadedBy
      );
    } else if (input.kind === "WITNESSED_SIGNATURE") {
      await asUpdateCompanySettings(
        {
          defaultWitnessedSignatureId: input.id,
          ...(input.personName ? { defaultWitnessedBy: input.personName } : {}),
        },
        input.uploadedBy
      );
    } else if (input.kind === "COMPANY_SEAL") {
      await asUpdateCompanySettings(
        { defaultCompanySealId: input.id },
        input.uploadedBy
      );
    }
  }

  const { dataBase64: _d, ...safe } = { ...input, createdAt };
  return safe;
}

export async function asSetDefaultAsset(
  id: string,
  updatedBy: string
): Promise<void> {
  const rows = await readTab(APPS_SCRIPT_TABS.ASSETS);
  const target = rows.find((r) => r[0] === id);
  if (!target) throw new Error("Asset not found.");
  const kind = target[1] as AssetKind;
  const personName = target[3] || null;

  await callAppsScript("clearDefaultAssetKind", { kind, targetId: id });

  if (kind === "TESTED_SIGNATURE") {
    await asUpdateCompanySettings(
      {
        defaultTestedSignatureId: id,
        ...(personName ? { defaultTestedBy: personName } : {}),
      },
      updatedBy
    );
  } else if (kind === "WITNESSED_SIGNATURE") {
    await asUpdateCompanySettings(
      {
        defaultWitnessedSignatureId: id,
        ...(personName ? { defaultWitnessedBy: personName } : {}),
      },
      updatedBy
    );
  } else if (kind === "COMPANY_SEAL") {
    await asUpdateCompanySettings({ defaultCompanySealId: id }, updatedBy);
  }
}

export async function asDeleteStoredAsset(id: string): Promise<void> {
  await callAppsScript("deleteRowsByCol", {
    tab: APPS_SCRIPT_TABS.ASSETS,
    colIdx: 0,
    value: id,
  });
  await callAppsScript("deleteRowsByCol", {
    tab: APPS_SCRIPT_TABS.ASSET_CHUNKS,
    colIdx: 0,
    value: id,
  });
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

export async function asListAllCertificates(): Promise<CertificateRecord[]> {
  const rows = await readTab(APPS_SCRIPT_TABS.CERTIFICATES);
  return rows
    .filter((r) => r[0] && r[12])
    .map(mapCertRow)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function asGetCertificateById(
  id: string
): Promise<CertificateRecord | null> {
  const rows = await readTab(APPS_SCRIPT_TABS.CERTIFICATES);
  const r = rows.find((row) => row[0] === id);
  return r && r[12] ? mapCertRow(r) : null;
}

export async function asGetCertificateRevisions(
  certificateId: string
): Promise<CertificateRevisionRecord[]> {
  const rows = await readTab(APPS_SCRIPT_TABS.REVISIONS);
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

let supportsBundleAction = true;

export async function asCreateCertificate(input: {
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
    driveFileId: null,
    drivePdfUrl: null,
  };

  const changeNote =
    input.changeNote ||
    (input.status === "FINALIZED"
      ? "Initial finalized release"
      : "Initial draft saved");

  const certRow = certToRow(record);
  const revRow = [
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
    "",
    "",
  ];

  if (supportsBundleAction) {
    try {
      await callAppsScript("saveCertificateBundle", {
        certificateId: id,
        certificateRow: certRow,
        revisionNumber: 1,
        revisionAction: "append",
        revisionRow: revRow,
      });
      return record;
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.toLowerCase().includes("unknown action")
      ) {
        supportsBundleAction = false;
      } else {
        throw err;
      }
    }
  }

  await callAppsScript("appendRows", {
    tab: APPS_SCRIPT_TABS.CERTIFICATES,
    rows: [certRow],
  });
  await callAppsScript("appendRows", {
    tab: APPS_SCRIPT_TABS.REVISIONS,
    rows: [revRow],
  });

  return record;
}

export async function asUpdateCertificate(
  id: string,
  input: {
    payload: FatCertificatePayload;
    status: CertificateStatus;
    userEmail: string;
    changeNote?: string;
  }
): Promise<CertificateRecord> {
  const existing = await asGetCertificateById(id);
  if (!existing) throw new Error("Certificate not found.");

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

  const certRow = certToRow(updated);
  const revNote =
    input.changeNote ||
    (existing.status === "FINALIZED"
      ? `Revision ${nextRevision} saved`
      : "Certificate finalized");

  let revRow: string[];
  const revAction = shouldIncrementRevision ? "append" : "update";

  if (shouldIncrementRevision) {
    revRow = [
      crypto.randomUUID(),
      id,
      String(nextRevision),
      updated.status,
      updated.repNo,
      updated.workOrderNo,
      revNote,
      JSON.stringify(updated.payload),
      input.userEmail,
      now,
      "",
      "",
    ];
  } else {
    const revRows = await readTab(APPS_SCRIPT_TABS.REVISIONS);
    const existingRev = revRows.find(
      (r) => r[1] === id && Number(r[2]) === nextRevision
    );
    revRow = [
      existingRev?.[0] || crypto.randomUUID(),
      id,
      String(nextRevision),
      updated.status,
      updated.repNo,
      updated.workOrderNo,
      existingRev?.[6] || "Initial draft saved",
      JSON.stringify(updated.payload),
      input.userEmail,
      now,
      existingRev?.[10] || "",
      existingRev?.[11] || "",
    ];
  }

  if (supportsBundleAction) {
    try {
      await callAppsScript("saveCertificateBundle", {
        certificateId: id,
        certificateRow: certRow,
        revisionNumber: nextRevision,
        revisionAction: revAction,
        revisionRow: revRow,
      });
      return updated;
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.toLowerCase().includes("unknown action")
      ) {
        supportsBundleAction = false;
      } else {
        throw err;
      }
    }
  }

  await callAppsScript("updateRowById", {
    tab: APPS_SCRIPT_TABS.CERTIFICATES,
    idCol: 0,
    matchId: id,
    row: certRow,
  });

  if (shouldIncrementRevision) {
    await callAppsScript("appendRows", {
      tab: APPS_SCRIPT_TABS.REVISIONS,
      rows: [revRow],
    });
  } else {
    await callAppsScript("updateRevisionRow", {
      certificateId: id,
      revisionNumber: nextRevision,
      row: revRow,
    });
  }

  return updated;
}

export async function asDeleteCertificate(
  id: string
): Promise<{ driveTrashed: number; driveWarning: string | null }> {
  const [cert, revisions] = await Promise.all([
    asGetCertificateById(id),
    asGetCertificateRevisions(id),
  ]);

  const driveFileIds = Array.from(
    new Set(
      [cert?.driveFileId, ...revisions.map((r) => r.driveFileId)].filter(
        (v): v is string => Boolean(v && v.trim())
      )
    )
  );

  await callAppsScript("deleteRowsByCol", {
    tab: APPS_SCRIPT_TABS.CERTIFICATES,
    colIdx: 0,
    value: id,
  });
  await callAppsScript("deleteRowsByCol", {
    tab: APPS_SCRIPT_TABS.REVISIONS,
    colIdx: 1,
    value: id,
  });

  if (driveFileIds.length === 0) {
    return { driveTrashed: 0, driveWarning: null };
  }

  try {
    const res = await callAppsScript<{ trashed: number; errors?: string[] }>(
      "deleteDriveFiles",
      { fileIds: driveFileIds }
    );
    const errText =
      res.errors && res.errors.length > 0 ? res.errors.join("; ") : null;
    return {
      driveTrashed: res.trashed || 0,
      driveWarning: errText,
    };
  } catch (err) {
    return {
      driveTrashed: 0,
      driveWarning:
        err instanceof Error
          ? `Deleted from history, but Google Drive delete failed (${err.message}). Ensure latest apps-script/Code.gs is deployed.`
          : "Deleted from history, but Google Drive file removal failed.",
    };
  }
}

export async function asUploadPdfToDrive(input: {
  pdfBuffer: Buffer;
  fileName: string;
  certificateId: string;
  revisionNumber: number;
}): Promise<{ fileId: string; webViewLink: string; fileName: string }> {
  return callAppsScript<{
    fileId: string;
    webViewLink: string;
    fileName: string;
  }>("uploadPdfToDrive", {
    pdfBase64: input.pdfBuffer.toString("base64"),
    fileName: input.fileName,
    certificateId: input.certificateId,
    revisionNumber: input.revisionNumber,
  });
}
