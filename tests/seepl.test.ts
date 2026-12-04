import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { chunkBase64, isAppsScriptConfigured, reassembleBase64 } from "../lib/apps-script";
import { getSessionUser, requireAuth } from "../lib/auth";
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
} from "../lib/db";
import {
  buildCertificateFileName,
  buildTechnicalDetailRows,
  createDefaultPayload,
  DROPDOWN_OPTIONS,
  formatDisplayDate,
  generateRepNo,
  normalizeWorkOrderIdentifier,
  STANDARD_COMPANY_SETTINGS,
  suggestUniqueRepNo,
} from "../lib/defaults";
import { generateFatDocxBuffer } from "../lib/docx/generateFatDocx";
import { generateFatPdfBuffer } from "../lib/pdf/generateFatPdf";
import { parseCsvRows, parseSheetMatrix } from "../lib/sheets";
import { OFFLINE_WORK_ORDER_CSV } from "../lib/sheets-snapshot";
import { validateForFinalization } from "../lib/validation";

const TRANSPARENT_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("REP.NO Normalization & Generation", () => {
  it("normalizes SEEPL work order numbers and builds YYYYMM + WO REP.NO", () => {
    assert.equal(normalizeWorkOrderIdentifier("SEEPL/137/26-27"), "137/26-27");
    assert.equal(normalizeWorkOrderIdentifier("SEEPL-137/26-27"), "137/26-27");
    assert.equal(normalizeWorkOrderIdentifier("SEEPL140/26-27"), "140/26-27");
    assert.equal(normalizeWorkOrderIdentifier("156-1A"), "156-1A");

    assert.equal(
      generateRepNo("2026-12-02", "SEEPL/137/26-27"),
      "202612137/26-27"
    );
    assert.equal(
      generateRepNo("2026-05-15", "SEEPL/WI01/01/26-27"),
      "202605WI01/01/26-27"
    );
    assert.equal(formatDisplayDate("2026-11-27"), "27.11.2026");
    assert.ok(DROPDOWN_OPTIONS.sheetThickness.includes("1.6 mm / 2.0 mm"));
    assert.ok(
      DROPDOWN_OPTIONS.sheetThickness.includes("1.6mm / 2.0 mm / 3.0 mm")
    );
    assert.equal(
      buildCertificateFileName({
        repNo: "202612P127",
        panelDescription: "UPS 02 OUT PANEL",
        ext: "pdf",
      }),
      "SEEPL_FAT_202612P127_UPS_02_OUT_PANEL.pdf"
    );
    assert.equal(
      buildCertificateFileName({
        repNo: "202612P127",
        panelDescription: "MAIN PCC PANEL",
        revision: 2,
        ext: "docx",
      }),
      "SEEPL_FAT_202612P127_MAIN_PCC_PANEL_R2.docx"
    );
  });

  it("suggests unique report numbers when duplicates exist", () => {
    assert.equal(
      suggestUniqueRepNo("202612137/26-27", ["202612137/26-27"]),
      "202612137/26-27-A"
    );
    assert.equal(
      suggestUniqueRepNo("202612137/26-27", [
        "202612137/26-27",
        "202612137/26-27-A",
      ]),
      "202612137/26-27-B"
    );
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

    assert.equal(parsed.detectedHeaders.workOrderColumn, "WO:NO");
    assert.equal(parsed.detectedHeaders.projectColumn, "PROJECT");
    assert.equal(parsed.detectedHeaders.panelColumn, "PANEL NAME");
    assert.equal(parsed.detectedHeaders.quantityColumn, "QUANTITY");

    const wo137 = parsed.workOrders.find(
      (w) => w.workOrderNo === "SEEPL/137/26-27"
    );
    assert.ok(wo137);
    assert.ok(wo137.project.includes("TSMT GUJARAT"));
    assert.ok(wo137.panels.length > 20);
    assert.equal(wo137.hasDuplicates, true);

    const wo129 = parsed.workOrders.find((w) => w.workOrderNo === "129");
    assert.ok(wo129);
    assert.ok(wo129.warnings.length > 0);
  });
});

describe("Validation & Direct Operator Access", () => {
  it("flags missing mandatory fields before finalization", () => {
    const payload = createDefaultPayload();
    const issues = validateForFinalization(payload);
    assert.ok(issues.length > 0);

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

    assert.equal(validateForFinalization(payload).length, 0);
  });

  it("returns default operator session without login credentials", async () => {
    const user = await getSessionUser();
    assert.equal(user.role, "ADMIN");
    const auth = await requireAuth(["ADMIN", "ENGINEER"]);
    assert.ok("user" in auth);
  });
});

describe("2-Page PDF Certificate Generator", () => {
  it("generates a valid 2-page A4 PDF buffer with standard SEEPL content", async () => {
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

    assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(buffer.length > 15000);
    const pdfStr = buffer.toString("latin1");
    const pageMatches = pdfStr.match(/\/Type\s*\/Page\b/g) || [];
    assert.equal(pageMatches.length, 2);
    assert.equal(payload.testedBy, "Mr. BALAJI.G");
    assert.equal(payload.witnessedBy, "Mr. PALANI.A");
    assert.equal(payload.testedBySignatureId, "default-tested-balaji");
    assert.equal(payload.witnessedBySignatureId, "default-witnessed-palani");
    assert.equal(payload.companySealId, "default-seepl-seal");
  });

  it("supports multiple incomers while staying strictly 2 pages in PDF & DOCX", async () => {
    const payload = createDefaultPayload();
    payload.workOrderNo = "SEEPL/137/26-27";
    payload.repNo = "202612137/26-27";
    payload.panelDescription = "PCC-1 MAIN PANEL";
    payload.client = "M/s. TAICHUANG ENGINEERING INDIA PVT LTD";
    payload.project = "M/s. TSMTGUJARAT";
    payload.incomers = [
      { label: "INCOMER-1", description: "2000A FP MDO ACB" },
      { label: "INCOMER-2", description: "1600A FP MDO ACB" },
      { label: "DG INCOMER-1", description: "1250A FP MDO ACB" },
      { label: "BUSBAR-1", description: "2000A FP MDO BUS COUPLER" },
    ];
    payload.incomerLabel = payload.incomers[0].label;
    payload.incomerDescription = payload.incomers[0].description;
    payload.checks.dimensionHeightWithBase = "2000+75mm";
    payload.checks.dimensionWidthWithoutDoor = "1600mm";
    payload.checks.dimensionDepthWithoutDoor = "1000mm";

    assert.equal(validateForFinalization(payload).length, 0);
    const techRows = buildTechnicalDetailRows(payload);
    assert.equal(techRows.length, 12);
    assert.equal(techRows[1][2], "INCOMER-2");
    assert.equal(techRows[2][2], "DG INCOMER-1");

    const pdfBuf = await generateFatPdfBuffer(payload, {
      ...STANDARD_COMPANY_SETTINGS,
      updatedAt: new Date().toISOString(),
    });
    const pageMatches = pdfBuf.toString("latin1").match(/\/Type\s*\/Page\b/g) || [];
    assert.equal(pageMatches.length, 2);

    const docxBuf = await generateFatDocxBuffer(payload, {
      ...STANDARD_COMPANY_SETTINGS,
      updatedAt: new Date().toISOString(),
    });
    assert.equal(docxBuf.subarray(0, 2).toString("ascii"), "PK");
  });
});

describe("Database Persistence, Revisions & Embedded Signature/Seal PDF", () => {
  const dataDir = path.join(process.cwd(), ".data");

  after(() => {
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
      dataBase64: TRANSPARENT_PNG_BASE64,
      isDefault: true,
      uploadedBy: "qc@seepl.in",
    });

    const seal = await createStoredAsset({
      id: "seal-test-1",
      kind: "COMPANY_SEAL",
      label: "SEEPL Official Seal",
      personName: null,
      mimeType: "image/png",
      fileName: "seal.png",
      byteSize: 68,
      dataBase64: TRANSPARENT_PNG_BASE64,
      isDefault: true,
      uploadedBy: "qc@seepl.in",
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
      userEmail: "qc@seepl.in",
    });
    assert.equal(draft.status, "DRAFT");
    assert.equal(draft.currentRevision, 1);

    const finalized = await updateCertificate(draft.id, {
      payload,
      status: "FINALIZED",
      userEmail: "qc@seepl.in",
      changeNote: "Final QC sign-off",
    });
    assert.equal(finalized.status, "FINALIZED");
    assert.equal(finalized.currentRevision, 2);

    const revised = await updateCertificate(draft.id, {
      payload: { ...payload, quantity: "02" },
      status: "FINALIZED",
      userEmail: "qc@seepl.in",
      changeNote: "Updated quantity to 02",
    });
    assert.equal(revised.currentRevision, 3);

    const revisions = await getCertificateRevisions(draft.id);
    assert.equal(revisions.length, 3);
    assert.equal(revisions[0].revisionNumber, 3);
    assert.equal(revisions[1].payload.quantity, "01");

    const dup = await findDuplicateRepNo("202611137/26-27");
    assert.equal(dup?.id, draft.id);

    const searchMatches = await listCertificates({
      workOrderNo: "137",
      status: "FINALIZED",
    });
    assert.equal(searchMatches.length, 1);

    const stats = await getDashboardStats();
    assert.equal(stats.totalCount, 1);
    assert.equal(stats.finalizedCount, 1);

    const withDrive = await updateCertificateDriveLink(
      draft.id,
      3,
      "drive-file-xyz",
      "https://drive.google.com/file/d/drive-file-xyz/view"
    );
    assert.equal(withDrive?.driveFileId, "drive-file-xyz");
    assert.ok(withDrive?.drivePdfUrl?.includes("drive-file-xyz"));
    assert.equal(isAppsScriptConfigured(), false);

    const pdfWithAssets = await generateFatPdfBuffer(revised.payload, {
      ...STANDARD_COMPANY_SETTINGS,
      defaultCompanySealId: seal.id,
      updatedAt: new Date().toISOString(),
    });
    assert.equal(pdfWithAssets.subarray(0, 5).toString("ascii"), "%PDF-");
    const pageMatches =
      pdfWithAssets.toString("latin1").match(/\/Type\s*\/Page\b/g) || [];
    assert.equal(pageMatches.length, 2);

    const docxWithDefaults = await generateFatDocxBuffer(createDefaultPayload(), {
      ...STANDARD_COMPANY_SETTINGS,
      updatedAt: new Date().toISOString(),
    });
    assert.equal(docxWithDefaults.subarray(0, 2).toString("ascii"), "PK");
    assert.ok(docxWithDefaults.byteLength > 15_000);

    await deleteCertificate(draft.id);
    assert.equal((await listCertificates()).length, 0);
  });

  it("chunks and reassembles base64 assets safely under Google Sheets 50k cell limit", () => {
    const sample = "A".repeat(95_000);
    const chunks = chunkBase64(sample, 40_000);
    assert.equal(chunks.length, 3);
    assert.equal(
      chunks.every((c) => c.length <= 40_000),
      true
    );
    const restored = reassembleBase64([
      { chunkIndex: 2, chunkData: chunks[2] },
      { chunkIndex: 0, chunkData: chunks[0] },
      { chunkIndex: 1, chunkData: chunks[1] },
    ]);
    assert.equal(restored, sample);
  });
});
