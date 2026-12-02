import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { hashPassword } from "./auth";
import { formatDisplayDate, STANDARD_COMPANY_SETTINGS } from "./defaults";
import {
  hasGoogleSheetsCredentials,
  sheetsCreateCertificate,
  sheetsCreateStoredAsset,
  sheetsCreateUser,
  sheetsDeleteCertificate,
  sheetsDeleteStoredAsset,
  sheetsGetAssetWithData,
  sheetsGetCertificateById,
  sheetsGetCertificateRevisions,
  sheetsGetCompanySettings,
  sheetsGetUserByEmail,
  sheetsHasAnyUsers,
  sheetsListAllCertificates,
  sheetsListAssets,
  sheetsListUsers,
  sheetsSetCertificateDriveLink,
  sheetsSetDefaultAsset,
  sheetsUpdateCertificate,
  sheetsUpdateCompanySettings,
  sheetsUpdateUserRoleOrStatus,
} from "./sheets-db";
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

interface UserRowWithHash extends AppUser {
  passwordHash: string;
}

interface StoredAssetWithData extends StoredAsset {
  dataBase64: string | null;
}

interface LocalDbSchema {
  users: UserRowWithHash[];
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

let pgPool: Pool | null = null;
let pgInitialized = false;

export function getStorageMode():
  | "POSTGRES"
  | "GOOGLE_SHEETS"
  | "LOCAL_FILE"
  | "MISCONFIGURED" {
  if (process.env.DATABASE_URL?.trim()) {
    return "POSTGRES";
  }
  if (hasGoogleSheetsCredentials()) {
    return "GOOGLE_SHEETS";
  }
  if (process.env.VERCEL === "1") {
    return "MISCONFIGURED";
  }
  return "LOCAL_FILE";
}

function getPool(): Pool {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL environment variable is required on Vercel for persistent storage."
    );
  }
  if (!pgPool) {
    const needsSsl =
      url.includes("sslmode=require") ||
      url.includes("neon.tech") ||
      url.includes("supabase") ||
      process.env.VERCEL === "1";
    pgPool = new Pool({
      connectionString: url,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 5,
    });
  }
  return pgPool;
}

async function ensurePgReady(): Promise<Pool> {
  const pool = getPool();
  if (!pgInitialized) {
    const schemaPath = path.join(process.cwd(), "db", "schema.sql");
    const schemaSql = fs.readFileSync(schemaPath, "utf8");
    await pool.query(schemaSql);
    await pool.query(
      "ALTER TABLE certificates ADD COLUMN IF NOT EXISTS drive_file_id TEXT, ADD COLUMN IF NOT EXISTS drive_pdf_url TEXT"
    );
    await pool.query(
      "ALTER TABLE certificate_revisions ADD COLUMN IF NOT EXISTS drive_file_id TEXT, ADD COLUMN IF NOT EXISTS drive_pdf_url TEXT"
    );

    // Ensure default company settings row exists
    await pool.query(
      `INSERT INTO company_settings (
        id, company_name, manufacturer_name, doc_no, quality_assurance_plan,
        footer_line1, footer_line2, footer_email, default_tested_by, default_witnessed_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (id) DO NOTHING`,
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
      ]
    );

    // Seed initial admin if ADMIN_EMAIL & ADMIN_PASSWORD are provided and users table is empty
    const countRes = await pool.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM users"
    );
    if (Number(countRes.rows[0]?.cnt || 0) === 0) {
      const adminEmail = process.env.ADMIN_EMAIL?.trim();
      const adminPass = process.env.ADMIN_PASSWORD?.trim();
      const adminName = process.env.ADMIN_NAME?.trim() || "SEEPL Quality Admin";
      if (adminEmail && adminPass) {
        await pool.query(
          `INSERT INTO users (id, email, name, role, password_hash, active)
           VALUES ($1, $2, $3, 'ADMIN', $4, TRUE)
           ON CONFLICT (email) DO NOTHING`,
          [
            crypto.randomUUID(),
            adminEmail.toLowerCase(),
            adminName,
            hashPassword(adminPass),
          ]
        );
      }
    }
    pgInitialized = true;
  }
  return pool;
}

function getLocalDbPath(): string {
  return path.join(process.cwd(), ".data", "seepl-db.json");
}

function readLocalDb(): LocalDbSchema {
  const filePath = getLocalDbPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(filePath)) {
    const initialUsers: UserRowWithHash[] = [];
    const adminEmail = process.env.ADMIN_EMAIL?.trim() || "admin@seepl.in";
    const adminPass = process.env.ADMIN_PASSWORD?.trim() || "SeeplAdmin@2026";
    const adminName = process.env.ADMIN_NAME?.trim() || "SEEPL Quality Admin";
    initialUsers.push({
      id: crypto.randomUUID(),
      email: adminEmail.toLowerCase(),
      name: adminName,
      role: "ADMIN",
      active: true,
      passwordHash: hashPassword(adminPass),
      createdAt: new Date().toISOString(),
    });
    const initial: LocalDbSchema = {
      users: initialUsers,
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
// USERS & AUTH REPOSITORY
// =============================================================================

export async function hasAnyUsers(): Promise<boolean> {
  const mode = getStorageMode();
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM users");
    return Number(res.rows[0]?.cnt || 0) > 0;
  }
  if (mode === "GOOGLE_SHEETS") {
    return sheetsHasAnyUsers();
  }
  if (mode === "MISCONFIGURED") {
    throw new Error(
      "Configure Google Service Account credentials (GOOGLE_SERVICE_ACCOUNT_EMAIL & GOOGLE_PRIVATE_KEY) or DATABASE_URL on Vercel."
    );
  }
  return readLocalDb().users.length > 0;
}

export async function listUsers(): Promise<AppUser[]> {
  const mode = getStorageMode();
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{
      id: string;
      email: string;
      name: string;
      role: UserRole;
      active: boolean;
      created_at: Date;
    }>("SELECT id, email, name, role, active, created_at FROM users ORDER BY created_at ASC");
    return res.rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role,
      active: r.active,
      createdAt: r.created_at.toISOString(),
    }));
  }
  if (mode === "GOOGLE_SHEETS") {
    return sheetsListUsers();
  }
  return readLocalDb().users.map(({ passwordHash: _ph, ...user }) => user);
}

export async function getUserByEmail(email: string): Promise<UserRowWithHash | null> {
  const normalized = email.trim().toLowerCase();
  const mode = getStorageMode();
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{
      id: string;
      email: string;
      name: string;
      role: UserRole;
      password_hash: string;
      active: boolean;
      created_at: Date;
    }>(
      "SELECT id, email, name, role, password_hash, active, created_at FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [normalized]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role,
      passwordHash: r.password_hash,
      active: r.active,
      createdAt: r.created_at.toISOString(),
    };
  }
  if (mode === "GOOGLE_SHEETS") {
    return sheetsGetUserByEmail(normalized);
  }
  return (
    readLocalDb().users.find((u) => u.email.toLowerCase() === normalized) || null
  );
}

export async function createUser(input: {
  email: string;
  name: string;
  role: UserRole;
  password: string;
}): Promise<AppUser> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsCreateUser(input);
  }
  const id = crypto.randomUUID();
  const email = input.email.trim().toLowerCase();
  const passwordHash = hashPassword(input.password);
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{ created_at: Date }>(
      `INSERT INTO users (id, email, name, role, password_hash, active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING created_at`,
      [id, email, input.name.trim(), input.role, passwordHash]
    );
    return {
      id,
      email,
      name: input.name.trim(),
      role: input.role,
      active: true,
      createdAt: res.rows[0].created_at.toISOString(),
    };
  }
  const db = readLocalDb();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error("A user with this email already exists.");
  }
  const user: UserRowWithHash = {
    id,
    email,
    name: input.name.trim(),
    role: input.role,
    active: true,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  writeLocalDb(db);
  const { passwordHash: _ph, ...safe } = user;
  return safe;
}

export async function updateUserRoleOrStatus(
  id: string,
  patch: { role?: UserRole; active?: boolean }
): Promise<void> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsUpdateUserRoleOrStatus(id, patch);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query(
      `UPDATE users
       SET role = COALESCE($2, role),
           active = COALESCE($3, active),
           updated_at = NOW()
       WHERE id = $1`,
      [id, patch.role ?? null, patch.active ?? null]
    );
    return;
  }
  const db = readLocalDb();
  const idx = db.users.findIndex((u) => u.id === id);
  if (idx >= 0) {
    if (patch.role !== undefined) db.users[idx].role = patch.role;
    if (patch.active !== undefined) db.users[idx].active = patch.active;
    writeLocalDb(db);
  }
}

// =============================================================================
// COMPANY SETTINGS
// =============================================================================

export async function getCompanySettings(): Promise<CompanySettings> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsGetCompanySettings();
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{
      id: string;
      company_name: string;
      manufacturer_name: string;
      doc_no: string;
      quality_assurance_plan: string;
      footer_line1: string;
      footer_line2: string;
      footer_email: string;
      default_tested_by: string;
      default_witnessed_by: string;
      default_tested_signature_id: string | null;
      default_witnessed_signature_id: string | null;
      default_company_seal_id: string | null;
      updated_by: string | null;
      updated_at: Date;
    }>("SELECT * FROM company_settings WHERE id = 'default' LIMIT 1");
    const r = res.rows[0];
    if (!r) {
      return { ...STANDARD_COMPANY_SETTINGS, updatedAt: new Date().toISOString() };
    }
    return {
      id: r.id,
      companyName: r.company_name,
      manufacturerName: r.manufacturer_name,
      docNo: r.doc_no,
      qualityAssurancePlan: r.quality_assurance_plan,
      footerLine1: r.footer_line1,
      footerLine2: r.footer_line2,
      footerEmail: r.footer_email,
      defaultTestedBy: r.default_tested_by,
      defaultWitnessedBy: r.default_witnessed_by,
      defaultTestedSignatureId: r.default_tested_signature_id,
      defaultWitnessedSignatureId: r.default_witnessed_signature_id,
      defaultCompanySealId: r.default_company_seal_id,
      updatedBy: r.updated_by,
      updatedAt: r.updated_at.toISOString(),
    };
  }
  return readLocalDb().companySettings;
}

export async function updateCompanySettings(
  patch: Partial<CompanySettings>,
  updatedBy: string
): Promise<CompanySettings> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsUpdateCompanySettings(patch, updatedBy);
  }
  const current = await getCompanySettings();
  const next: CompanySettings = {
    ...current,
    ...patch,
    id: "default",
    updatedBy,
    updatedAt: new Date().toISOString(),
  };

  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query(
      `UPDATE company_settings
       SET company_name = $1,
           manufacturer_name = $2,
           doc_no = $3,
           quality_assurance_plan = $4,
           footer_line1 = $5,
           footer_line2 = $6,
           footer_email = $7,
           default_tested_by = $8,
           default_witnessed_by = $9,
           default_tested_signature_id = $10,
           default_witnessed_signature_id = $11,
           default_company_seal_id = $12,
           updated_by = $13,
           updated_at = NOW()
       WHERE id = 'default'`,
      [
        next.companyName,
        next.manufacturerName,
        next.docNo,
        next.qualityAssurancePlan,
        next.footerLine1,
        next.footerLine2,
        next.footerEmail,
        next.defaultTestedBy,
        next.defaultWitnessedBy,
        next.defaultTestedSignatureId,
        next.defaultWitnessedSignatureId,
        next.defaultCompanySealId,
        updatedBy,
      ]
    );
    return next;
  }

  const db = readLocalDb();
  db.companySettings = next;
  writeLocalDb(db);
  return next;
}

// =============================================================================
// ASSETS (SIGNATURES & COMPANY SEAL)
// =============================================================================

export async function listAssets(kind?: AssetKind): Promise<StoredAsset[]> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsListAssets(kind);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{
      id: string;
      kind: AssetKind;
      label: string;
      person_name: string | null;
      mime_type: string;
      file_name: string;
      byte_size: number;
      blob_url: string | null;
      is_default: boolean;
      uploaded_by: string | null;
      created_at: Date;
    }>(
      kind
        ? "SELECT id, kind, label, person_name, mime_type, file_name, byte_size, blob_url, is_default, uploaded_by, created_at FROM assets WHERE kind = $1 ORDER BY created_at DESC"
        : "SELECT id, kind, label, person_name, mime_type, file_name, byte_size, blob_url, is_default, uploaded_by, created_at FROM assets ORDER BY created_at DESC",
      kind ? [kind] : []
    );
    return res.rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      label: r.label,
      personName: r.person_name,
      mimeType: r.mime_type,
      fileName: r.file_name,
      byteSize: r.byte_size,
      blobUrl: r.blob_url,
      isDefault: r.is_default,
      uploadedBy: r.uploaded_by,
      createdAt: r.created_at.toISOString(),
    }));
  }

  const assets = readLocalDb().assets;
  return assets
    .filter((a) => !kind || a.kind === kind)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(({ dataBase64: _d, ...rest }) => rest);
}

export async function getAssetWithData(id: string): Promise<StoredAssetWithData | null> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsGetAssetWithData(id);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{
      id: string;
      kind: AssetKind;
      label: string;
      person_name: string | null;
      mime_type: string;
      file_name: string;
      byte_size: number;
      blob_url: string | null;
      data_base64: string | null;
      is_default: boolean;
      uploaded_by: string | null;
      created_at: Date;
    }>("SELECT * FROM assets WHERE id = $1 LIMIT 1", [id]);
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      kind: r.kind,
      label: r.label,
      personName: r.person_name,
      mimeType: r.mime_type,
      fileName: r.file_name,
      byteSize: r.byte_size,
      blobUrl: r.blob_url,
      dataBase64: r.data_base64,
      isDefault: r.is_default,
      uploadedBy: r.uploaded_by,
      createdAt: r.created_at.toISOString(),
    };
  }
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
  blobUrl: string | null;
  dataBase64: string | null;
  isDefault: boolean;
  uploadedBy: string;
}): Promise<StoredAsset> {
  const createdAt = new Date().toISOString();
  const mode = getStorageMode();

  if (mode === "GOOGLE_SHEETS") {
    return sheetsCreateStoredAsset(input);
  }

  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    if (input.isDefault) {
      await pool.query("UPDATE assets SET is_default = FALSE WHERE kind = $1", [
        input.kind,
      ]);
    }
    await pool.query(
      `INSERT INTO assets (
        id, kind, label, person_name, mime_type, file_name, byte_size,
        blob_url, data_base64, is_default, uploaded_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        input.id,
        input.kind,
        input.label,
        input.personName ?? null,
        input.mimeType,
        input.fileName,
        input.byteSize,
        input.blobUrl,
        input.dataBase64,
        input.isDefault,
        input.uploadedBy,
      ]
    );
  } else {
    const db = readLocalDb();
    if (input.isDefault) {
      db.assets = db.assets.map((a) =>
        a.kind === input.kind ? { ...a, isDefault: false } : a
      );
    }
    db.assets.push({ ...input, createdAt });
    writeLocalDb(db);
  }

  // Also sync default asset pointer in company_settings when marked default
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
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsSetDefaultAsset(id, updatedBy);
  }
  const asset = await getAssetWithData(id);
  if (!asset) throw new Error("Asset not found.");
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query("UPDATE assets SET is_default = FALSE WHERE kind = $1", [
      asset.kind,
    ]);
    await pool.query("UPDATE assets SET is_default = TRUE WHERE id = $1", [id]);
  } else {
    const db = readLocalDb();
    db.assets = db.assets.map((a) =>
      a.kind === asset.kind ? { ...a, isDefault: a.id === id } : a
    );
    writeLocalDb(db);
  }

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
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsDeleteStoredAsset(id);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query("DELETE FROM assets WHERE id = $1", [id]);
    return;
  }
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
  const mode = getStorageMode();
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<Record<string, unknown>>(
      excludeCertificateId
        ? "SELECT * FROM certificates WHERE UPPER(rep_no) = $1 AND id <> $2 LIMIT 1"
        : "SELECT * FROM certificates WHERE UPPER(rep_no) = $1 LIMIT 1",
      excludeCertificateId ? [normalized, excludeCertificateId] : [normalized]
    );
    return res.rows[0] ? mapPgCertRow(res.rows[0]) : null;
  }
  const source =
    mode === "GOOGLE_SHEETS"
      ? await sheetsListAllCertificates()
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
  const mode = getStorageMode();
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{ rep_no: string }>("SELECT rep_no FROM certificates");
    return res.rows.map((r) => r.rep_no);
  }
  const source =
    mode === "GOOGLE_SHEETS"
      ? await sheetsListAllCertificates()
      : readLocalDb().certificates;
  return source.map((c) => c.repNo);
}

function mapPgCertRow(r: Record<string, unknown>): CertificateRecord {
  return {
    id: String(r.id),
    status: r.status as CertificateStatus,
    currentRevision: Number(r.current_revision),
    docNo: String(r.doc_no),
    repNo: String(r.rep_no),
    repDate: String(r.rep_date),
    workOrderNo: String(r.work_order_no),
    panelDescription: String(r.panel_description),
    quantity: String(r.quantity),
    client: String(r.client),
    project: String(r.project),
    certificateDate: String(r.certificate_date),
    payload: r.payload as FatCertificatePayload,
    testedSignatureId: (r.tested_signature_id as string | null) ?? null,
    witnessedSignatureId: (r.witnessed_signature_id as string | null) ?? null,
    companySealId: (r.company_seal_id as string | null) ?? null,
    driveFileId: (r.drive_file_id as string | null) ?? null,
    drivePdfUrl: (r.drive_pdf_url as string | null) ?? null,
    createdBy: (r.created_by as string | null) ?? null,
    updatedBy: (r.updated_by as string | null) ?? null,
    finalizedAt: r.finalized_at
      ? new Date(String(r.finalized_at)).toISOString()
      : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export async function listCertificates(
  filters: CertificateFilterParams = {}
): Promise<CertificateRecord[]> {
  const mode = getStorageMode();
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.q?.trim()) {
      params.push(`%${filters.q.trim()}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(work_order_no ILIKE ${p} OR rep_no ILIKE ${p} OR client ILIKE ${p} OR project ILIKE ${p} OR panel_description ILIKE ${p})`
      );
    }
    if (filters.workOrderNo?.trim()) {
      params.push(`%${filters.workOrderNo.trim()}%`);
      conditions.push(`work_order_no ILIKE $${params.length}`);
    }
    if (filters.repNo?.trim()) {
      params.push(`%${filters.repNo.trim()}%`);
      conditions.push(`rep_no ILIKE $${params.length}`);
    }
    if (filters.client?.trim()) {
      params.push(`%${filters.client.trim()}%`);
      conditions.push(`client ILIKE $${params.length}`);
    }
    if (filters.project?.trim()) {
      params.push(`%${filters.project.trim()}%`);
      conditions.push(`project ILIKE $${params.length}`);
    }
    if (filters.status && filters.status !== "ALL") {
      params.push(filters.status);
      conditions.push(`status = $${params.length}`);
    }
    if (filters.fromDate?.trim()) {
      params.push(filters.fromDate.trim());
      conditions.push(`certificate_date >= $${params.length}`);
    }
    if (filters.toDate?.trim()) {
      params.push(filters.toDate.trim());
      conditions.push(`certificate_date <= $${params.length}`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM certificates ${whereClause} ORDER BY updated_at DESC`,
      params
    );
    return res.rows.map(mapPgCertRow);
  }

  let items =
    mode === "GOOGLE_SHEETS"
      ? await sheetsListAllCertificates()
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
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsGetCertificateById(id);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<Record<string, unknown>>(
      "SELECT * FROM certificates WHERE id = $1 LIMIT 1",
      [id]
    );
    return res.rows[0] ? mapPgCertRow(res.rows[0]) : null;
  }
  return readLocalDb().certificates.find((c) => c.id === id) || null;
}

export async function getCertificateRevisions(
  certificateId: string
): Promise<CertificateRevisionRecord[]> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsGetCertificateRevisions(certificateId);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    const res = await pool.query<{
      id: string;
      certificate_id: string;
      revision_number: number;
      status: CertificateStatus;
      rep_no: string;
      work_order_no: string;
      change_note: string;
      payload: FatCertificatePayload;
      drive_file_id: string | null;
      drive_pdf_url: string | null;
      revised_by: string | null;
      created_at: Date;
    }>(
      "SELECT * FROM certificate_revisions WHERE certificate_id = $1 ORDER BY revision_number DESC",
      [certificateId]
    );
    return res.rows.map((r) => ({
      id: r.id,
      certificateId: r.certificate_id,
      revisionNumber: r.revision_number,
      status: r.status,
      repNo: r.rep_no,
      workOrderNo: r.work_order_no,
      changeNote: r.change_note,
      payload: r.payload,
      driveFileId: r.drive_file_id,
      drivePdfUrl: r.drive_pdf_url,
      revisedBy: r.revised_by,
      createdAt: r.created_at.toISOString(),
    }));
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
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsCreateCertificate(input);
  }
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
    revisedBy: input.userEmail,
    createdAt: now,
  };

  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query(
      `INSERT INTO certificates (
        id, status, current_revision, doc_no, rep_no, rep_date,
        work_order_no, panel_description, quantity, client, project,
        certificate_date, payload, tested_signature_id, witnessed_signature_id,
        company_seal_id, created_by, updated_by, finalized_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        record.id,
        record.status,
        record.currentRevision,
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
        record.testedSignatureId,
        record.witnessedSignatureId,
        record.companySealId,
        record.createdBy,
        record.updatedBy,
        finalizedAt,
      ]
    );

    await pool.query(
      `INSERT INTO certificate_revisions (
        id, certificate_id, revision_number, status, rep_no, work_order_no,
        change_note, payload, revised_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        revision.id,
        revision.certificateId,
        revision.revisionNumber,
        revision.status,
        revision.repNo,
        revision.workOrderNo,
        revision.changeNote,
        JSON.stringify(revision.payload),
        revision.revisedBy,
      ]
    );
    return record;
  }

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
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsUpdateCertificate(id, input);
  }
  const existing = await getCertificateById(id);
  if (!existing) {
    throw new Error("Certificate not found.");
  }

  const now = new Date().toISOString();
  const repDate = formatDisplayDate(input.payload.certificateDate);

  // Never silently overwrite an already FINALIZED certificate:
  // If existing is FINALIZED (or transitioning to FINALIZED), append a new revision!
  const shouldIncrementRevision =
    existing.status === "FINALIZED" || input.status === "FINALIZED";
  const nextRevision = shouldIncrementRevision
    ? existing.currentRevision + 1
    : existing.currentRevision;

  // Once finalized, a certificate remains FINALIZED (or creates a new finalized revision)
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

  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query(
      `UPDATE certificates
       SET status = $2,
           current_revision = $3,
           doc_no = $4,
           rep_no = $5,
           rep_date = $6,
           work_order_no = $7,
           panel_description = $8,
           quantity = $9,
           client = $10,
           project = $11,
           certificate_date = $12,
           payload = $13,
           tested_signature_id = $14,
           witnessed_signature_id = $15,
           company_seal_id = $16,
           updated_by = $17,
           finalized_at = $18,
           updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        updated.status,
        updated.currentRevision,
        updated.docNo,
        updated.repNo,
        updated.repDate,
        updated.workOrderNo,
        updated.panelDescription,
        updated.quantity,
        updated.client,
        updated.project,
        updated.certificateDate,
        JSON.stringify(updated.payload),
        updated.testedSignatureId,
        updated.witnessedSignatureId,
        updated.companySealId,
        updated.updatedBy,
        finalizedAt,
      ]
    );

    if (shouldIncrementRevision) {
      await pool.query(
        `INSERT INTO certificate_revisions (
          id, certificate_id, revision_number, status, rep_no, work_order_no,
          change_note, payload, revised_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          crypto.randomUUID(),
          id,
          nextRevision,
          updated.status,
          updated.repNo,
          updated.workOrderNo,
          input.changeNote ||
            (existing.status === "FINALIZED"
              ? `Revision ${nextRevision} saved`
              : "Certificate finalized"),
          JSON.stringify(updated.payload),
          input.userEmail,
        ]
      );
    } else {
      await pool.query(
        `UPDATE certificate_revisions
         SET rep_no = $2, work_order_no = $3, payload = $4, revised_by = $5, created_at = NOW()
         WHERE certificate_id = $1 AND revision_number = $6`,
        [
          id,
          updated.repNo,
          updated.workOrderNo,
          JSON.stringify(updated.payload),
          input.userEmail,
          nextRevision,
        ]
      );
    }
    return updated;
  }

  const db = readLocalDb();
  const idx = db.certificates.findIndex((c) => c.id === id);
  if (idx >= 0) {
    db.certificates[idx] = updated;
  }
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

export async function deleteCertificate(id: string): Promise<void> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    return sheetsDeleteCertificate(id);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query("DELETE FROM certificates WHERE id = $1", [id]);
    return;
  }
  const db = readLocalDb();
  db.certificates = db.certificates.filter((c) => c.id !== id);
  db.revisions = db.revisions.filter((r) => r.certificateId !== id);
  writeLocalDb(db);
}

export async function updateCertificateDriveLink(
  certificateId: string,
  revisionNumber: number,
  driveFileId: string,
  drivePdfUrl: string
): Promise<CertificateRecord | null> {
  const mode = getStorageMode();
  if (mode === "GOOGLE_SHEETS") {
    await sheetsSetCertificateDriveLink(
      certificateId,
      revisionNumber,
      driveFileId,
      drivePdfUrl
    );
    return getCertificateById(certificateId);
  }
  if (mode === "POSTGRES") {
    const pool = await ensurePgReady();
    await pool.query(
      "UPDATE certificates SET drive_file_id = $2, drive_pdf_url = $3, updated_at = NOW() WHERE id = $1",
      [certificateId, driveFileId, drivePdfUrl]
    );
    await pool.query(
      "UPDATE certificate_revisions SET drive_file_id = $3, drive_pdf_url = $4 WHERE certificate_id = $1 AND revision_number = $2",
      [certificateId, revisionNumber, driveFileId, drivePdfUrl]
    );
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
