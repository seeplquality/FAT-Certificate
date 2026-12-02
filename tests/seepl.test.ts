import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import {
  createCertificate,
  createStoredAsset,
  deleteCertificate,
  findDuplicateRepNo,
  getCertificateRevisions,
  getDashboardStats,
  listCertificates,
  updateCertificate,
  updateCertificateDriveLink,
} from "@/lib/db";
import { getDriveConfigSummary } from "@/lib/drive";
import {
  createDefaultPayload,
  formatDisplayDate,
  generateRepNo,
  normalizeWorkOrderIdentifier,
  STANDARD_COMPANY_SETTINGS,
  suggestUniqueRepNo,
} from "@/lib/defaults";
import { generateFatPdfBuffer } from "@/lib/pdf/generateFatPdf";
import { chunkBase64, reassembleBase64 } from "@/lib/sheets-db";
import { OFFLINE_WORK_ORDER_CSV } from "@/lib/sheets-snapshot";
import { parseCsvRows, parseSheetMatrix } from "@/lib/sheets";
import { validateForFinalization } from "@/lib/validation";

const TRANSPARENT_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("REP.NO Normalization & Generation", () => {
  it("normalizes SEEPL work order numbers and builds YYYYMM + WO REP.NO", () => {
    expect(normalizeWorkOrderIdentifier("SEEPL/137/26-27")).toBe("137/26-27");
    expect(normalizeWorkOrderIdentifier("SEEPL-137/26-27")).toBe("137/26-27");
    expect(normalizeWorkOrderIdentifier("SEEPL140/26-27")).toBe("140/26-27");
    expect(normalizeWorkOrderIdentifier("156-1A")).toBe("156-1A");

    expect(generateRepNo("2026-12-02", "SEEPL/137/26-27")).toBe(
      "202612137/26-27"
    );
    expect(generateRepNo("2026-05-15", "SEEPL/WI01/01/26-27")).toBe(
      "202605WI01/01/26-27"
    );
    expect(formatDisplayDate("2026-11-27")).toBe("27.11.2026");
  });

  it("suggests unique report numbers when duplicates exist", () => {
    expect(
      suggestUniqueRepNo("202612137/26-27", ["202612137/26-27"])
    ).toBe("202612137/26-27-A");
    expect(
      suggestUniqueRepNo("202612137/26-27", [
        "202612137/26-27",
        "202612137/26-27-A",
      ])
    ).toBe("202612137/26-27-B");
  });
});

describe("Google Sheets CSV/Matrix Parser", () => {
  it("maps actual SEEPL sheet headers, forward-fills grouped panels, and detects duplicates/missing fields", () => {
    const rows = parseCsvRows(OFFLINE_WORK_ORDER_CSV);
    const parsed = parseSheetMatrix(rows, {
      source: "OFFLINE_SNAPSHOT",
      spreadsheetId: "1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU",
      worksheetTitle: "Work Orders",
      worksheetGid: "2090056602",
    });

    expect(parsed.detectedHeaders.workOrderColumn).toBe("WO:NO");
    expect(parsed.detectedHeaders.projectColumn).toBe("PROJECT");
    expect(parsed.detectedHeaders.panelColumn).toBe("PANEL NAME");
    expect(parsed.detectedHeaders.quantityColumn).toBe("QUANTITY");

    const wo137 = parsed.workOrders.find(
      (w) => w.workOrderNo === "SEEPL/137/26-27"
    );
    expect(wo137).toBeDefined();
    expect(wo137!.project).toContain("TSMT GUJARAT");
    expect(wo137!.panels.length).toBeGreaterThan(20);
    expect(wo137!.hasDuplicates).toBe(true);

    const wo129 = parsed.workOrders.find((w) => w.workOrderNo === "129");
    expect(wo129).toBeDefined();
    expect(wo129!.warnings.length).toBeGreaterThan(0);
  });
});

describe("Validation & Auth Security", () => {
  it("flags missing mandatory fields before finalization", () => {
    const payload = createDefaultPayload();
    const issues = validateForFinalization(payload);
    expect(issues.length).toBeGreaterThan(0);

    payload.workOrderNo = "SEEPL/137/26-27";
    payload.repNo = "202612137/26-27";
    payload.panelDescription = "UPS 02-OUT";
    payload.quantity = "01";
    payload.client = "M/s. TAICHUANG ENGINEERING INDIA PVT LTD";
    payload.project = "M/s. TSMTGUJARAT";
    payload.incomerDescription = "2000A FP MDO ACB";
    payload.checks.dimensionHeightWithBase = "2000+75mm";
    payload.checks.dimensionWidthWithoutDoor = "1600mm";
    payload.checks.dimensionDepthWithoutDoor = "1000mm";
    payload.testedBy = "Mr. BALAJI.G";
    payload.witnessedBy = "Mr. PALANI.A";

    expect(validateForFinalization(payload)).toHaveLength(0);
  });

  it("hashes passwords with scrypt and verifies HMAC session tokens", () => {
    const hash = hashPassword("StrongPass!2026");
    expect(verifyPassword("StrongPass!2026", hash)).toBe(true);
    expect(verifyPassword("WrongPass", hash)).toBe(false);

    const token = createSessionToken({
      id: "user-1",
      email: "admin@seepl.in",
      name: "Admin",
      role: "ADMIN",
    });
    const decoded = verifySessionToken(token);
    expect(decoded?.email).toBe("admin@seepl.in");
    expect(decoded?.role).toBe("ADMIN");
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
  });
});

describe("3-Page PDF Certificate Generator", () => {
  it("generates a valid 3-page A4 PDF buffer with standard SEEPL content", async () => {
    const payload = createDefaultPayload();
    payload.workOrderNo = "SEEPL/137/26-27";
    payload.certificateDate = "2026-11-27";
    payload.repNo = generateRepNo("2026-11-27", "SEEPL/137/26-27");
    payload.panelDescription = "UPS 02-OUT";
    payload.quantity = "01";
    payload.client = "M/s. TAICHUANG ENGINEERING INDIA PVT LTD";
    payload.project = "M/s. TSMTGUJARAT";
    payload.incomerDescription = "2000A FP MDO ACB";
    payload.checks.dimensionHeightWithBase = "2000+75mm";
    payload.checks.dimensionWidthWithoutDoor = "1600mm";
    payload.checks.dimensionDepthWithoutDoor = "1000mm";
    payload.testedBy = "Mr. BALAJI.G";
    payload.witnessedBy = "Mr. PALANI.A";

    const buffer = await generateFatPdfBuffer(payload, {
      ...STANDARD_COMPANY_SETTINGS,
      updatedAt: new Date().toISOString(),
    });

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(15000);
    // Count PDF /Type /Page dictionary objects (excluding /Pages)
    const pdfStr = buffer.toString("latin1");
    const pageMatches = pdfStr.match(/\/Type\s*\/Page\b/g) || [];
    expect(pageMatches.length).toBe(3);
  });
});

describe("Database Persistence, Revisions & Embedded Signature/Seal PDF", () => {
  const dataDir = path.join(process.cwd(), ".data");

  afterAll(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("persists drafts, protects finalized revisions, filters search, and embeds PNG signatures & seal in PDF", async () => {
    fs.rmSync(dataDir, { recursive: true, force: true });

    const testedSig = await createStoredAsset({
      id: "sig-test-1",
      kind: "TESTED_SIGNATURE",
      label: "Balaji Sig",
      personName: "Mr. BALAJI.G",
      mimeType: "image/png",
      fileName: "balaji.png",
      byteSize: 68,
      blobUrl: null,
      dataBase64: TRANSPARENT_PNG_BASE64,
      isDefault: true,
      uploadedBy: "admin@seepl.in",
    });

    const seal = await createStoredAsset({
      id: "seal-test-1",
      kind: "COMPANY_SEAL",
      label: "SEEPL Official Seal",
      personName: null,
      mimeType: "image/png",
      fileName: "seal.png",
      byteSize: 68,
      blobUrl: null,
      dataBase64: TRANSPARENT_PNG_BASE64,
      isDefault: true,
      uploadedBy: "admin@seepl.in",
    });

    const payload = createDefaultPayload();
    payload.workOrderNo = "SEEPL/137/26-27";
    payload.certificateDate = "2026-11-27";
    payload.repNo = generateRepNo("2026-11-27", "SEEPL/137/26-27");
    payload.panelDescription = "UPS 02-OUT";
    payload.quantity = "01";
    payload.client = "M/s. TAICHUANG ENGINEERING INDIA PVT LTD";
    payload.project = "M/s. TSMTGUJARAT";
    payload.incomerDescription = "2000A FP MDO ACB";
    payload.checks.dimensionHeightWithBase = "2000+75mm";
    payload.checks.dimensionWidthWithoutDoor = "1600mm";
    payload.checks.dimensionDepthWithoutDoor = "1000mm";
    payload.testedBy = "Mr. BALAJI.G";
    payload.witnessedBy = "Mr. PALANI.A";
    payload.testedBySignatureId = testedSig.id;
    payload.companySealId = seal.id;

    const draft = await createCertificate({
      payload,
      status: "DRAFT",
      userEmail: "engineer@seepl.in",
    });
    expect(draft.status).toBe("DRAFT");
    expect(draft.currentRevision).toBe(1);

    const finalized = await updateCertificate(draft.id, {
      payload,
      status: "FINALIZED",
      userEmail: "engineer@seepl.in",
      changeNote: "Final QC sign-off",
    });
    expect(finalized.status).toBe("FINALIZED");
    expect(finalized.currentRevision).toBe(2);

    const revised = await updateCertificate(draft.id, {
      payload: { ...payload, quantity: "02" },
      status: "FINALIZED",
      userEmail: "admin@seepl.in",
      changeNote: "Updated quantity to 02",
    });
    expect(revised.currentRevision).toBe(3);

    const revisions = await getCertificateRevisions(draft.id);
    expect(revisions).toHaveLength(3);
    expect(revisions[0].revisionNumber).toBe(3);
    expect(revisions[1].payload.quantity).toBe("01");

    const dup = await findDuplicateRepNo("202611137/26-27");
    expect(dup?.id).toBe(draft.id);

    const searchMatches = await listCertificates({
      workOrderNo: "137",
      status: "FINALIZED",
    });
    expect(searchMatches).toHaveLength(1);

    const stats = await getDashboardStats();
    expect(stats.totalCount).toBe(1);
    expect(stats.finalizedCount).toBe(1);

    const withDrive = await updateCertificateDriveLink(
      draft.id,
      3,
      "drive-file-xyz",
      "https://drive.google.com/file/d/drive-file-xyz/view"
    );
    expect(withDrive?.driveFileId).toBe("drive-file-xyz");
    expect(withDrive?.drivePdfUrl).toContain("drive-file-xyz");
    expect(getDriveConfigSummary().configured).toBe(false);

    const pdfWithAssets = await generateFatPdfBuffer(revised.payload, {
      ...STANDARD_COMPANY_SETTINGS,
      defaultCompanySealId: seal.id,
      updatedAt: new Date().toISOString(),
    });
    expect(pdfWithAssets.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const pageMatches =
      pdfWithAssets.toString("latin1").match(/\/Type\s*\/Page\b/g) || [];
    expect(pageMatches.length).toBe(3);

    await deleteCertificate(draft.id);
    expect(await listCertificates()).toHaveLength(0);
  });

  it("chunks and reassembles base64 assets safely under Google Sheets 50k cell limit", () => {
    const sample = "A".repeat(95_000);
    const chunks = chunkBase64(sample, 40_000);
    expect(chunks).toHaveLength(3);
    expect(chunks.every((c) => c.length <= 40_000)).toBe(true);
    const restored = reassembleBase64(
      [
        { chunkIndex: 2, chunkData: chunks[2] },
        { chunkIndex: 0, chunkData: chunks[0] },
        { chunkIndex: 1, chunkData: chunks[1] },
      ]
    );
    expect(restored).toBe(sample);
  });
});
