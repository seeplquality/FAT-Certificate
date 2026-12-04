import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  APPS_SCRIPT_TABS,
  asCreateCertificate,
  asCreateStoredAsset,
  asDeleteCertificate,
  asDeleteStoredAsset,
  asGetAssetWithData,
  asGetCertificateById,
  asGetCertificateRevisions,
  asGetCompanySettings,
  asListAllCertificates,
  asListAssets,
  asSetDefaultAsset,
  asUpdateCertificate,
  asUpdateCompanySettings,
  callAppsScript,
  isAppsScriptConfigured,
} from "./apps-script";
import {
  getBuiltinDefaultAsset,
  isBuiltinDefaultAssetId,
  listBuiltinDefaultAssets,
} from "./default-assets";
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

interface StoredAssetWithData extends StoredAsset {
  dataBase64: string | null;
}

interface LocalDbSchema {
  companySettings: CompanySettings;
  assets: StoredAssetWithData[];
  certificates: CertificateRecord[];
  revisions: CertificateRevisionRecord[];
}

export interface CertificateFilterParams {
  q?: string;
  workOrderNo?: string;
  repNo?: string;
  client?: string;
  project?: string;
  status?: CertificateStatus | "ALL";
  fromDate?: string;
  toDate?: string;
}

export function getStorageMode(): "APPS_SCRIPT" | "LOCAL_FILE" | "MISCONFIGURED" {
  if (isAppsScriptConfigured()) {
    return "APPS_SCRIPT";
  }
  if (process.env.VERCEL === "1") {
    return "MISCONFIGURED";
  }
  return "LOCAL_FILE";
}

function getLocalDbPath(): string {
  return path.join(process.cwd(), ".data", "seepl-db.json");
}

function readLocalDb(): LocalDbSchema {
  if (process.env.VERCEL === "1") {
    throw new Error(
      "Apps Script backend is not configured on Vercel. Add APPS_SCRIPT_URL and APPS_SCRIPT_SECRET in Vercel Environment Variables and redeploy."
    );
  }
  const filePath = getLocalDbPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    const initial: LocalDbSchema = {
      companySettings: {
        ...STANDARD_COMPANY_SETTINGS,
        updatedAt: new Date().toISOString(),
      },
      assets: [],
      certificates: [],
      revisions: [],
    };
    fs.writeFileSync(filePath, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as LocalDbSchema;
}

function writeLocalDb(data: LocalDbSchema) {
  if (process.env.VERCEL === "1") {
    throw new Error(
      "Apps Script backend is not configured on Vercel. Cannot write local file on Vercel."
    );
  }
  const filePath = getLocalDbPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tempPath, filePath);
}

// =============================================================================
// COMPANY SETTINGS
// =============================================================================

export async function getCompanySettings(): Promise<CompanySettings> {
  const mode = getStorageMode();
  if (mode === "APPS_SCRIPT") return asGetCompanySettings();
  if (mode === "MISCONFIGURED") {
    throw new Error(
      "APPS_SCRIPT_URL and APPS_SCRIPT_SECRET environment variables are required on Vercel."
    );
  }
  return readLocalDb().companySettings;
}

/**
 * Fast settings lookup for preview/download endpoints: returns cached/live settings
 * within `maxWaitMs`, falling back cleanly to `STANDARD_COMPANY_SETTINGS` if a cold
 * Apps Script roundtrip is slower so PDF/DOCX downloads don't hang.
 */
export async function getCompanySettingsFast(
  maxWaitMs = 600
): Promise<CompanySettings> {
  const mode = getStorageMode();
  if (mode !== "APPS_SCRIPT") {
    if (mode === "LOCAL_FILE") return readLocalDb().companySettings;
    return { ...STANDARD_COMPANY_SETTINGS, updatedAt: new Date().toISOString() };
  }
  const fallback: CompanySettings = {
    ...STANDARD_COMPANY_SETTINGS,
    updatedAt: new Date().toISOString(),
  };
  try {
    return await Promise.race([
      asGetCompanySettings(),
      new Promise<CompanySettings>((resolve) =>
        setTimeout(() => resolve(fallback), maxWaitMs)
      ),
    ]);
  } catch {
    return fallback;
  }
}

export async function updateCompanySettings(
  patch: Partial<CompanySettings>,
  updatedBy: string
): Promise<CompanySettings> {
  if (getStorageMode() === "APPS_SCRIPT") {
    return asUpdateCompanySettings(patch, updatedBy);
  }
  const current = await getCompanySettings();
  const next: CompanySettings = {
    ...current,
    ...patch,
    id: "default",
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  const db = readLocalDb();
  db.companySettings = next;
  writeLocalDb(db);
  return next;
}

// =============================================================================
// ASSETS (SIGNATURES & COMPANY SEAL)
// =============================================================================

export async function listAssets(kind?: AssetKind): Promise<StoredAsset[]> {
  const custom =
    getStorageMode() === "APPS_SCRIPT"
      ? await asListAssets(kind)
      : readLocalDb()
          .assets.filter((a) => !kind || a.kind === kind)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(({ dataBase64: _d, ...rest }) => rest);

  const builtins = listBuiltinDefaultAssets(kind).map((b) => {
    const hasCustomDefault = custom.some(
      (c) => c.kind === b.kind && c.isDefault
    );
    return { ...b, isDefault: !hasCustomDefault };
  });

  return [...custom, ...builtins];
}

export async function getAssetWithData(id: string): Promise<StoredAssetWithData | null> {
  const builtin = getBuiltinDefaultAsset(id);
  if (builtin) return builtin;
  if (getStorageMode() === "APPS_SCRIPT") return asGetAssetWithData(id);
  return readLocalDb().assets.find((a) => a.id === id) || null;
}

export async function createStoredAsset(input: {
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
  if (getStorageMode() === "APPS_SCRIPT") {
    return asCreateStoredAsset(input);
  }
  const createdAt = new Date().toISOString();
  const db = readLocalDb();
  if (input.isDefault) {
    db.assets = db.assets.map((a) =>
      a.kind === input.kind ? { ...a, isDefault: false } : a
    );
  }
  db.assets.push({ ...input, blobUrl: null, createdAt });
  writeLocalDb(db);

  if (input.isDefault) {
    if (input.kind === "TESTED_SIGNATURE") {
      await updateCompanySettings(
        {
          defaultTestedSignatureId: input.id,
          ...(input.personName ? { defaultTestedBy: input.personName } : {}),
        },
        input.uploadedBy
      );
    } else if (input.kind === "WITNESSED_SIGNATURE") {
      await updateCompanySettings(
        {
          defaultWitnessedSignatureId: input.id,
          ...(input.personName ? { defaultWitnessedBy: input.personName } : {}),
        },
        input.uploadedBy
      );
    } else if (input.kind === "COMPANY_SEAL") {
      await updateCompanySettings(
        { defaultCompanySealId: input.id },
        input.uploadedBy
      );
    }
  }

  const { dataBase64: _d, ...safe } = { ...input, createdAt };
  return safe;
}

export async function setDefaultAsset(id: string, updatedBy: string): Promise<void> {
  if (isBuiltinDefaultAssetId(id)) {
    const builtin = getBuiltinDefaultAsset(id);
    if (!builtin) throw new Error("Default asset not found.");
    if (getStorageMode() === "APPS_SCRIPT") {
      await callAppsScript("clearDefaultAssetKind", { kind: builtin.kind });
    } else {
      const db = readLocalDb();
      db.assets = db.assets.map((a) =>
        a.kind === builtin.kind ? { ...a, isDefault: false } : a
      );
      writeLocalDb(db);
    }
    if (builtin.kind === "TESTED_SIGNATURE") {
      await updateCompanySettings(
        {
          defaultTestedSignatureId: builtin.id,
          defaultTestedBy: builtin.personName || "Mr. BALAJI.G",
        },
        updatedBy
      );
    } else if (builtin.kind === "WITNESSED_SIGNATURE") {
      await updateCompanySettings(
        {
          defaultWitnessedSignatureId: builtin.id,
          defaultWitnessedBy: builtin.personName || "Mr. PALANI.A",
        },
        updatedBy
      );
    } else if (builtin.kind === "COMPANY_SEAL") {
      await updateCompanySettings(
        { defaultCompanySealId: builtin.id },
        updatedBy
      );
    }
    return;
  }

  if (getStorageMode() === "APPS_SCRIPT") {
    return asSetDefaultAsset(id, updatedBy);
  }
  const asset = await getAssetWithData(id);
  if (!asset) throw new Error("Asset not found.");
  const db = readLocalDb();
  db.assets = db.assets.map((a) =>
    a.kind === asset.kind ? { ...a, isDefault: a.id === id } : a
  );
  writeLocalDb(db);

  if (asset.kind === "TESTED_SIGNATURE") {
    await updateCompanySettings(
      {
        defaultTestedSignatureId: asset.id,
        ...(asset.personName ? { defaultTestedBy: asset.personName } : {}),
      },
      updatedBy
    );
  } else if (asset.kind === "WITNESSED_SIGNATURE") {
    await updateCompanySettings(
      {
        defaultWitnessedSignatureId: asset.id,
        ...(asset.personName ? { defaultWitnessedBy: asset.personName } : {}),
      },
      updatedBy
    );
  } else if (asset.kind === "COMPANY_SEAL") {
    await updateCompanySettings({ defaultCompanySealId: asset.id }, updatedBy);
  }
}

export async function deleteStoredAsset(id: string): Promise<void> {
  if (isBuiltinDefaultAssetId(id)) {
    throw new Error("Built-in SEEPL default assets cannot be deleted.");
  }
  if (getStorageMode() === "APPS_SCRIPT") return asDeleteStoredAsset(id);
  const db = readLocalDb();
  db.assets = db.assets.filter((a) => a.id !== id);
  writeLocalDb(db);
}

// =============================================================================
// CERTIFICATES & REVISION HISTORY
// =============================================================================

export async function findDuplicateRepNo(
  repNo: string,
  excludeCertificateId?: string
): Promise<CertificateRecord | null> {
  const normalized = repNo.trim().toUpperCase();
  if (!normalized) return null;
  const source =
    getStorageMode() === "APPS_SCRIPT"
      ? await asListAllCertificates()
      : readLocalDb().certificates;
  return (
    source.find(
      (c) =>
        c.repNo.trim().toUpperCase() === normalized &&
        c.id !== excludeCertificateId
    ) || null
  );
}

export async function getAllRepNos(): Promise<string[]> {
  const source =
    getStorageMode() === "APPS_SCRIPT"
      ? await asListAllCertificates()
      : readLocalDb().certificates;
  return source.map((c) => c.repNo);
}

export async function listCertificates(
  filters: CertificateFilterParams = {}
): Promise<CertificateRecord[]> {
  let items =
    getStorageMode() === "APPS_SCRIPT"
      ? await asListAllCertificates()
      : [...readLocalDb().certificates];

  if (filters.q?.trim()) {
    const q = filters.q.trim().toLowerCase();
    items = items.filter(
      (c) =>
        c.workOrderNo.toLowerCase().includes(q) ||
        c.repNo.toLowerCase().includes(q) ||
        c.client.toLowerCase().includes(q) ||
        c.project.toLowerCase().includes(q) ||
        c.panelDescription.toLowerCase().includes(q)
    );
  }
  if (filters.workOrderNo?.trim()) {
    const w = filters.workOrderNo.trim().toLowerCase();
    items = items.filter((c) => c.workOrderNo.toLowerCase().includes(w));
  }
  if (filters.repNo?.trim()) {
    const r = filters.repNo.trim().toLowerCase();
    items = items.filter((c) => c.repNo.toLowerCase().includes(r));
  }
  if (filters.client?.trim()) {
    const cl = filters.client.trim().toLowerCase();
    items = items.filter((c) => c.client.toLowerCase().includes(cl));
  }
  if (filters.project?.trim()) {
    const pr = filters.project.trim().toLowerCase();
    items = items.filter((c) => c.project.toLowerCase().includes(pr));
  }
  if (filters.status && filters.status !== "ALL") {
    items = items.filter((c) => c.status === filters.status);
  }
  if (filters.fromDate?.trim()) {
    items = items.filter((c) => c.certificateDate >= filters.fromDate!.trim());
  }
  if (filters.toDate?.trim()) {
    items = items.filter((c) => c.certificateDate <= filters.toDate!.trim());
  }
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getCertificateById(id: string): Promise<CertificateRecord | null> {
  if (getStorageMode() === "APPS_SCRIPT") return asGetCertificateById(id);
  return readLocalDb().certificates.find((c) => c.id === id) || null;
}

export async function getCertificateRevisions(
  certificateId: string
): Promise<CertificateRevisionRecord[]> {
  if (getStorageMode() === "APPS_SCRIPT") {
    return asGetCertificateRevisions(certificateId);
  }
  return readLocalDb()
    .revisions.filter((r) => r.certificateId === certificateId)
    .sort((a, b) => b.revisionNumber - a.revisionNumber);
}

export async function createCertificate(input: {
  payload: FatCertificatePayload;
  status: CertificateStatus;
  userEmail: string;
  changeNote?: string;
}): Promise<CertificateRecord> {
  if (getStorageMode() === "APPS_SCRIPT") return asCreateCertificate(input);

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
    driveFileId: null,
    drivePdfUrl: null,
    createdBy: input.userEmail,
    updatedBy: input.userEmail,
    finalizedAt,
    createdAt: now,
    updatedAt: now,
  };

  const revision: CertificateRevisionRecord = {
    id: crypto.randomUUID(),
    certificateId: id,
    revisionNumber: 1,
    status: input.status,
    repNo: input.payload.repNo,
    workOrderNo: input.payload.workOrderNo,
    changeNote:
      input.changeNote ||
      (input.status === "FINALIZED" ? "Initial finalized release" : "Initial draft saved"),
    payload: input.payload,
    driveFileId: null,
    drivePdfUrl: null,
    revisedBy: input.userEmail,
    createdAt: now,
  };

  const db = readLocalDb();
  db.certificates.push(record);
  db.revisions.push(revision);
  writeLocalDb(db);
  return record;
}

export async function updateCertificate(
  id: string,
  input: {
    payload: FatCertificatePayload;
    status: CertificateStatus;
    userEmail: string;
    changeNote?: string;
  }
): Promise<CertificateRecord> {
  if (getStorageMode() === "APPS_SCRIPT") return asUpdateCertificate(id, input);

  const existing = await getCertificateById(id);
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

  const db = readLocalDb();
  const idx = db.certificates.findIndex((c) => c.id === id);
  if (idx >= 0) db.certificates[idx] = updated;

  if (shouldIncrementRevision) {
    db.revisions.push({
      id: crypto.randomUUID(),
      certificateId: id,
      revisionNumber: nextRevision,
      status: updated.status,
      repNo: updated.repNo,
      workOrderNo: updated.workOrderNo,
      changeNote:
        input.changeNote ||
        (existing.status === "FINALIZED"
          ? `Revision ${nextRevision} saved`
          : "Certificate finalized"),
      payload: updated.payload,
      revisedBy: input.userEmail,
      createdAt: now,
    });
  } else {
    const revIdx = db.revisions.findIndex(
      (r) => r.certificateId === id && r.revisionNumber === nextRevision
    );
    if (revIdx >= 0) {
      db.revisions[revIdx] = {
        ...db.revisions[revIdx],
        repNo: updated.repNo,
        workOrderNo: updated.workOrderNo,
        payload: updated.payload,
        revisedBy: input.userEmail,
        createdAt: now,
      };
    }
  }
  writeLocalDb(db);
  return updated;
}

export async function deleteCertificate(
  id: string
): Promise<{ driveTrashed: number; driveWarning: string | null }> {
  if (getStorageMode() === "APPS_SCRIPT") return asDeleteCertificate(id);
  const db = readLocalDb();
  db.certificates = db.certificates.filter((c) => c.id !== id);
  db.revisions = db.revisions.filter((r) => r.certificateId !== id);
  writeLocalDb(db);
  return { driveTrashed: 0, driveWarning: null };
}

export async function updateCertificateDriveLink(
  certificateId: string,
  revisionNumber: number,
  driveFileId: string,
  drivePdfUrl: string
): Promise<CertificateRecord | null> {
  if (getStorageMode() === "APPS_SCRIPT") {
    const existing = await asGetCertificateById(certificateId);
    if (existing) {
      await callAppsScript("updateRowById", {
        tab: APPS_SCRIPT_TABS.CERTIFICATES,
        idCol: 0,
        matchId: certificateId,
        row: [
          existing.id,
          existing.status,
          String(existing.currentRevision),
          existing.docNo,
          existing.repNo,
          existing.repDate,
          existing.workOrderNo,
          existing.panelDescription,
          existing.quantity,
          existing.client,
          existing.project,
          existing.certificateDate,
          JSON.stringify(existing.payload),
          existing.testedSignatureId || "",
          existing.witnessedSignatureId || "",
          existing.companySealId || "",
          existing.createdBy || "",
          existing.updatedBy || "",
          existing.finalizedAt || "",
          existing.createdAt,
          new Date().toISOString(),
          driveFileId,
          drivePdfUrl,
        ],
      });
    }
    return getCertificateById(certificateId);
  }

  const db = readLocalDb();
  const certIdx = db.certificates.findIndex((c) => c.id === certificateId);
  if (certIdx >= 0) {
    db.certificates[certIdx] = {
      ...db.certificates[certIdx],
      driveFileId,
      drivePdfUrl,
      updatedAt: new Date().toISOString(),
    };
  }
  const revIdx = db.revisions.findIndex(
    (r) => r.certificateId === certificateId && r.revisionNumber === revisionNumber
  );
  if (revIdx >= 0) {
    db.revisions[revIdx] = {
      ...db.revisions[revIdx],
      driveFileId,
      drivePdfUrl,
    };
  }
  writeLocalDb(db);
  return certIdx >= 0 ? db.certificates[certIdx] : null;
}

export async function getDashboardStats() {
  const all = await listCertificates();
  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const monthCount = all.filter(
    (c) => c.certificateDate.startsWith(currentYm) || c.createdAt.startsWith(currentYm)
  ).length;

  return {
    totalCount: all.length,
    monthCount,
    draftCount: all.filter((c) => c.status === "DRAFT").length,
    finalizedCount: all.filter((c) => c.status === "FINALIZED").length,
    recentCertificates: all.slice(0, 8),
  };
}
