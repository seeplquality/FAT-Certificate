import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { resolveAssetBuffer } from "../blob";
import { formatDisplayDate } from "../defaults";
import {
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
} from "../types";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;

const FRAME_LEFT = 28;
const FRAME_TOP = 24;
const FRAME_WIDTH = A4_WIDTH - FRAME_LEFT * 2; // 539.28
const FRAME_HEIGHT = A4_HEIGHT - FRAME_TOP * 2; // 793.89

const CONTENT_LEFT = 40;
const CONTENT_WIDTH = A4_WIDTH - CONTENT_LEFT * 2; // 515.28
const HEADER_TOP = 34;
const HEADER_HEIGHT = 54;
const BODY_TOP = 98;
const FOOTER_TOP = 774;
const BODY_BOTTOM = 762;
const AVAILABLE_BODY_HEIGHT = BODY_BOTTOM - BODY_TOP; // 664

// Unified column grid percentages so Header & Content vertical dividers align across all 3 pages
const COL_22 = Number((CONTENT_WIDTH * 0.22).toFixed(2)); // 113.36
const COL_28 = Number(((CONTENT_WIDTH - COL_22 * 2) / 2).toFixed(2)); // 144.28
const COL_48 = Number((CONTENT_WIDTH * 0.48).toFixed(2)); // 247.33
const COL_30 = Number((CONTENT_WIDTH - COL_22 - COL_48).toFixed(2)); // 154.59

function resolveFontPath(fileName: string): string {
  const bundled = path.join(process.cwd(), "assets", "fonts", fileName);
  if (fs.existsSync(bundled)) return bundled;
  return path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf", fileName);
}

function loadLogoBuffer(): Buffer | null {
  const candidates = [
    path.join(process.cwd(), "public", "images", "seepl-logo.jpg"),
    path.join(process.cwd(), "public", "images", "seepl-logo.png"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p);
    }
  }
  return null;
}

function drawBoxText(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    font?: "Body" | "BodyBold";
    fontSize?: number;
    align?: "left" | "center" | "right";
    padX?: number;
    padY?: number;
    color?: string;
    underline?: boolean;
  } = {}
) {
  const font = opts.font || "Body";
  const fontSize = opts.fontSize || 9;
  const padX = opts.padX ?? 6;
  const align = opts.align || "left";
  const textWidth = Math.max(10, w - padX * 2);

  doc.font(font).fontSize(fontSize).fillColor(opts.color || "#111111");
  const measuredHeight = doc.heightOfString(text || " ", {
    width: textWidth,
    align,
  });
  const textY =
    opts.padY !== undefined
      ? y + opts.padY
      : y + Math.max(4, (h - measuredHeight) / 2);

  doc.text(text || "", x + padX, textY, {
    width: textWidth,
    align,
    underline: opts.underline,
  });
}

function drawPageChrome(
  doc: PDFKit.PDFDocument,
  payload: FatCertificatePayload,
  settings: CompanySettings,
  logoBuffer: Buffer | null
) {
  const repDate = formatDisplayDate(payload.certificateDate);

  // Outer frame
  doc
    .save()
    .lineWidth(0.9)
    .strokeColor("#000000")
    .rect(FRAME_LEFT, FRAME_TOP, FRAME_WIDTH, FRAME_HEIGHT)
    .stroke()
    .restore();

  // Header table (3 columns matching 22% | 48% | 30% grid)
  const col1W = COL_22;
  const col2W = COL_48;
  const col3W = COL_30;

  doc
    .save()
    .lineWidth(0.75)
    .strokeColor("#000000")
    .rect(CONTENT_LEFT, HEADER_TOP, CONTENT_WIDTH, HEADER_HEIGHT)
    .moveTo(CONTENT_LEFT + col1W, HEADER_TOP)
    .lineTo(CONTENT_LEFT + col1W, HEADER_TOP + HEADER_HEIGHT)
    .moveTo(CONTENT_LEFT + col1W + col2W, HEADER_TOP)
    .lineTo(CONTENT_LEFT + col1W + col2W, HEADER_TOP + HEADER_HEIGHT)
    .stroke()
    .restore();

  // Col 1: Logo
  if (logoBuffer) {
    try {
      doc.image(logoBuffer, CONTENT_LEFT + (col1W - 56) / 2, HEADER_TOP + 4, {
        fit: [56, 46],
        align: "center",
        valign: "center",
      });
    } catch {
      // ignore if image buffer malformed
    }
  }

  // Col 2: Title
  drawBoxText(
    doc,
    "FACTORY ACCEPTANCE TEST\nCERTIFICATE",
    CONTENT_LEFT + col1W,
    HEADER_TOP,
    col2W,
    HEADER_HEIGHT,
    {
      font: "BodyBold",
      fontSize: 13.5,
      align: "center",
    }
  );

  // Col 3: DOC NO, REP.DATE, REP.NO
  const metaX = CONTENT_LEFT + col1W + col2W + 6;
  const metaW = col3W - 10;
  doc.font("BodyBold").fontSize(7.8).fillColor("#111111");
  doc.text("DOC NO:", metaX, HEADER_TOP + 5, { width: metaW, lineBreak: false });
  doc.text(payload.docNo, metaX, HEADER_TOP + 16, {
    width: metaW,
    lineBreak: false,
  });
  doc.text(`REP.DATE : ${repDate}`, metaX, HEADER_TOP + 28, {
    width: metaW,
    lineBreak: false,
  });

  // Scale REP.NO cleanly if work order string is long
  const repNoText = `REP.NO:${payload.repNo}`;
  let repFontSize = 7.8;
  doc.font("BodyBold").fontSize(repFontSize);
  while (doc.widthOfString(repNoText) > metaW && repFontSize > 5.8) {
    repFontSize -= 0.3;
    doc.fontSize(repFontSize);
  }
  doc.text(repNoText, metaX, HEADER_TOP + 40, {
    width: metaW,
    lineBreak: false,
  });

  // Footer
  const footerX = CONTENT_LEFT + 8;
  doc
    .font("BodyBold")
    .fontSize(7.1)
    .fillColor("#111111")
    .text(settings.footerLine1, footerX, FOOTER_TOP, {
      width: CONTENT_WIDTH - 16,
      lineBreak: false,
    });

  const line2Prefix = `${settings.footerLine2} Email ID: `;
  doc.font("BodyBold").fontSize(7.1).fillColor("#111111");
  const prefixWidth = doc.widthOfString(line2Prefix);
  doc.text(line2Prefix, footerX, FOOTER_TOP + 12, {
    width: prefixWidth + 4,
  });
  const emailWidth = doc.font("BodyBold").fontSize(7.1).widthOfString(settings.footerEmail);
  doc
    .font("BodyBold")
    .fontSize(7.1)
    .fillColor("#0b4db8")
    .text(settings.footerEmail, footerX + prefixWidth, FOOTER_TOP + 12, {
      width: emailWidth + 6,
      underline: true,
    });
}

function measureRowHeight(
  doc: PDFKit.PDFDocument,
  cells: Array<{ text: string; width: number; font?: "Body" | "BodyBold"; fontSize?: number; padX?: number }>,
  minHeight: number,
  padY = 6
): number {
  let maxTextH = 0;
  for (const cell of cells) {
    const padX = cell.padX ?? 6;
    doc.font(cell.font || "Body").fontSize(cell.fontSize || 8.8);
    const h = doc.heightOfString(cell.text || " ", {
      width: Math.max(12, cell.width - padX * 2),
    });
    if (h > maxTextH) maxTextH = h;
  }
  return Math.max(minHeight, Math.ceil(maxTextH + padY * 2));
}

function drawGridRow(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  colWidths: number[],
  height: number
) {
  let cx = x;
  doc.save().lineWidth(0.65).strokeColor("#000000");
  for (const w of colWidths) {
    doc.rect(cx, y, w, height).stroke();
    cx += w;
  }
  doc.restore();
}

function measureAlignedColonMetrics(
  doc: PDFKit.PDFDocument,
  items: Array<[string, string]>,
  cellX: number,
  cellW: number,
  fontSize = 8.6,
  gapBefore = 5,
  gapAfter = 7
) {
  doc.font("Body").fontSize(fontSize);
  const maxLabelW = Math.max(...items.map(([l]) => doc.widthOfString(l)));
  const colonW = doc.widthOfString(":");
  const maxValW = Math.max(...items.map(([, v]) => doc.widthOfString(v || "—")));
  const blockW = Math.min(
    cellW - 12,
    maxLabelW + gapBefore + colonW + gapAfter + maxValW
  );
  const startX = cellX + Math.max(6, (cellW - blockW) / 2);
  const colonX = startX + maxLabelW + gapBefore;
  const valX = colonX + colonW + gapAfter;
  return { startX, colonX, valX, maxValW: Math.max(20, cellX + cellW - 6 - valX) };
}

function drawAlignedColonLine(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  metrics: { startX: number; colonX: number; valX: number; maxValW: number },
  y: number,
  h: number,
  fontSize = 8.6
) {
  doc.font("Body").fontSize(fontSize).fillColor("#111111");
  const textH = doc.currentLineHeight();
  const textY = y + Math.max(2, (h - textH) / 2);
  doc.text(label, metrics.startX, textY, { lineBreak: false });
  doc.text(":", metrics.colonX, textY, { lineBreak: false });
  doc.text(value || "—", metrics.valX, textY, {
    width: metrics.maxValW,
    lineBreak: false,
  });
}

export async function generateFatPdfBuffer(
  payload: FatCertificatePayload,
  settings: CompanySettings
): Promise<Buffer> {
  const [testedSigAsset, witnessedSigAsset, sealAsset] = await Promise.all([
    resolveAssetBuffer(payload.testedBySignatureId),
    resolveAssetBuffer(payload.witnessedBySignatureId),
    resolveAssetBuffer(payload.companySealId || settings.defaultCompanySealId),
  ]);

  const logoBuffer = loadLogoBuffer();
  const repDate = formatDisplayDate(payload.certificateDate);

  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    bufferPages: true,
    info: {
      Title: `SEEPL FAT Certificate - ${payload.repNo || payload.workOrderNo}`,
      Author: settings.companyName,
      Subject: `Factory Acceptance Test Certificate - ${payload.panelDescription}`,
      Creator: "SEEPL FAT Certificate Generator",
    },
  });

  doc.registerFont("Body", resolveFontPath("DejaVuSans.ttf"));
  doc.registerFont("BodyBold", resolveFontPath("DejaVuSans-Bold.ttf"));

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const donePromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const ensurePageSpace = (cursorY: number, neededHeight: number): number => {
    if (cursorY + neededHeight > BODY_BOTTOM) {
      doc.addPage({ size: "A4", margin: 0 });
      drawPageChrome(doc, payload, settings, logoBuffer);
      return BODY_TOP;
    }
    return cursorY;
  };

  // =========================================================================
  // PAGE 1 – FACTORY ACCEPTANCE TEST CERTIFICATE
  // =========================================================================
  drawPageChrome(doc, payload, settings, logoBuffer);

  const genColWidths = [COL_22, COL_28, COL_22, COL_28];
  const generalRows: Array<[string, string, string, string]> = [
    ["PANEL\nDESCRIPTION", payload.panelDescription, "QUANTITY", payload.quantity],
    ["CLIENT", payload.client, "PROJECT", payload.project],
    [
      "MANUFACTURER",
      payload.manufacturer,
      "QUALITY\nASSURANCE PLAN",
      payload.qualityAssurancePlan,
    ],
    ["SEEPL.WO.NO", payload.workOrderNo, "DATE", repDate],
  ];

  const generalRowHeights = generalRows.map(([l1, v1, l2, v2]) =>
    measureRowHeight(
      doc,
      [
        { text: l1, width: genColWidths[0], font: "BodyBold", fontSize: 8.4 },
        { text: v1, width: genColWidths[1], font: "Body", fontSize: 8.7 },
        { text: l2, width: genColWidths[2], font: "BodyBold", fontSize: 8.4 },
        { text: v2, width: genColWidths[3], font: "Body", fontSize: 8.7 },
      ],
      27
    )
  );

  const techColWidths = [COL_22, COL_28, COL_22, COL_28];
  const technicalRows: Array<[string, string, string, string]> = [
    ["Panel Standard", payload.panelStandard, payload.incomerLabel, payload.incomerDescription],
    ["Panel Type", payload.panelType, "Cable Entry", payload.cableEntry],
    ["Rated Voltage", payload.ratedVoltage, "Auxiliary Supply", payload.auxiliarySupply],
    ["Rated Frequency", payload.ratedFrequency, "Control Supply", payload.controlSupply],
    ["Degree of Protection", payload.degreeOfProtection, "Enclosure Material", payload.enclosureMaterial],
    ["Panel Application", payload.panelApplication, "Sheet Thickness", payload.sheetThickness],
    ["Mounting Type", payload.mountingType, "Surface Treatment", payload.surfaceTreatment],
    ["Busbar Material", payload.busbarMaterial, "Paint Type", payload.paintType],
    ["System", payload.system, "Paint Shade", payload.paintShade],
  ];

  const technicalRowHeights = technicalRows.map(([l1, v1, l2, v2]) =>
    measureRowHeight(
      doc,
      [
        { text: l1, width: techColWidths[0], font: "Body", fontSize: 8.6 },
        { text: v1, width: techColWidths[1], font: "Body", fontSize: 8.6 },
        { text: l2, width: techColWidths[2], font: "Body", fontSize: 8.6 },
        { text: v2, width: techColWidths[3], font: "Body", fontSize: 8.6 },
      ],
      23
    )
  );

  const testColWidths = [COL_22, CONTENT_WIDTH - COL_22];
  const testHeaderH = 22;
  const testRowH = 22;
  const page1BodyH =
    generalRowHeights.reduce((a, b) => a + b, 0) +
    6 +
    14 +
    technicalRowHeights.reduce((a, b) => a + b, 0) +
    6 +
    testHeaderH +
    payload.testDetails.length * testRowH;

  let y = BODY_TOP + Math.max(0, (AVAILABLE_BODY_HEIGHT - page1BodyH) / 2);

  generalRows.forEach(([l1, v1, l2, v2], idx) => {
    const rowH = generalRowHeights[idx];
    y = ensurePageSpace(y, rowH);
    drawGridRow(doc, CONTENT_LEFT, y, genColWidths, rowH);
    drawBoxText(doc, l1, CONTENT_LEFT, y, genColWidths[0], rowH, {
      font: "BodyBold",
      fontSize: 8.4,
    });
    drawBoxText(doc, v1, CONTENT_LEFT + genColWidths[0], y, genColWidths[1], rowH, {
      font: "Body",
      fontSize: 8.7,
    });
    drawBoxText(
      doc,
      l2,
      CONTENT_LEFT + genColWidths[0] + genColWidths[1],
      y,
      genColWidths[2],
      rowH,
      {
        font: "BodyBold",
        fontSize: 8.4,
      }
    );
    drawBoxText(
      doc,
      v2,
      CONTENT_LEFT + genColWidths[0] + genColWidths[1] + genColWidths[2],
      y,
      genColWidths[3],
      rowH,
      {
        font: "Body",
        fontSize: 8.7,
      }
    );
    y += rowH;
  });

  y += 6;
  y = ensurePageSpace(y, 14);
  doc
    .font("BodyBold")
    .fontSize(9.5)
    .fillColor("#111111")
    .text("TECHNICAL DETAILS:", CONTENT_LEFT, y);
  y += 14;

  technicalRows.forEach(([l1, v1, l2, v2], idx) => {
    const rowH = technicalRowHeights[idx];
    y = ensurePageSpace(y, rowH);
    drawGridRow(doc, CONTENT_LEFT, y, techColWidths, rowH);
    drawBoxText(doc, l1, CONTENT_LEFT, y, techColWidths[0], rowH, { fontSize: 8.6 });
    drawBoxText(doc, v1, CONTENT_LEFT + techColWidths[0], y, techColWidths[1], rowH, { fontSize: 8.6 });
    drawBoxText(
      doc,
      l2,
      CONTENT_LEFT + techColWidths[0] + techColWidths[1],
      y,
      techColWidths[2],
      rowH,
      { fontSize: 8.6 }
    );
    drawBoxText(
      doc,
      v2,
      CONTENT_LEFT + techColWidths[0] + techColWidths[1] + techColWidths[2],
      y,
      techColWidths[3],
      rowH,
      { fontSize: 8.6 }
    );
    y += rowH;
  });

  y += 6;
  // Test Detail Table
  y = ensurePageSpace(y, testHeaderH);
  drawGridRow(doc, CONTENT_LEFT, y, [CONTENT_WIDTH], testHeaderH);
  drawBoxText(doc, "TEST DETAIL", CONTENT_LEFT, y, CONTENT_WIDTH, testHeaderH, {
    font: "BodyBold",
    fontSize: 9.2,
  });
  y += testHeaderH;

  payload.testDetails.forEach((item, idx) => {
    y = ensurePageSpace(y, testRowH);
    drawGridRow(doc, CONTENT_LEFT, y, testColWidths, testRowH);
    drawBoxText(doc, String(idx + 1), CONTENT_LEFT, y, testColWidths[0], testRowH, {
      fontSize: 8.5,
      align: "center",
    });
    drawBoxText(doc, item, CONTENT_LEFT + testColWidths[0], y, testColWidths[1], testRowH, {
      fontSize: 9,
    });
    y += testRowH;
  });

  // =========================================================================
  // PAGE 2 – GENERAL AND FUNCTIONAL CHECKS
  // =========================================================================
  doc.addPage({ size: "A4", margin: 0 });
  drawPageChrome(doc, payload, settings, logoBuffer);

  const checkColW1 = Number((CONTENT_WIDTH * 0.35).toFixed(2));
  const checkColW2 = Number((CONTENT_WIDTH * 0.43).toFixed(2));
  const checkColW3 = Number((CONTENT_WIDTH - checkColW1 - checkColW2).toFixed(2));
  const checkColWidths = [checkColW1, checkColW2, checkColW3];
  const checkHeaderH = 26;
  const subRowH = 20;
  const dimTotalH = subRowH * 3;

  const standardChecks: Array<[string, string, string]> = [
    ["Paint Thickness", payload.checks.paintThicknessObs, payload.checks.paintThicknessRemarks],
    ["BOM Verification", payload.checks.bomVerificationObs, payload.checks.bomVerificationRemarks],
    ["Calibration of Instruments", payload.checks.calibrationObs, payload.checks.calibrationRemarks],
    ["Door Operation", payload.checks.doorOperationObs, payload.checks.doorOperationRemarks],
    ["Breaker Operation", payload.checks.breakerOperationObs, payload.checks.breakerOperationRemarks],
    ["Metering", payload.checks.meteringObs, payload.checks.meteringRemarks],
    ["Interlocks", payload.checks.interlocksObs, payload.checks.interlocksRemarks],
    [
      "Power Circuit & Control circuit",
      payload.checks.powerControlCircuitObs,
      payload.checks.powerControlCircuitRemarks,
    ],
    ["Earthing", payload.checks.earthingObs, payload.checks.earthingRemarks],
    ["Functional test", payload.checks.functionalTestObs, payload.checks.functionalTestRemarks],
  ];

  const standardCheckHeights = standardChecks.map(([desc, obs, rem]) =>
    measureRowHeight(
      doc,
      [
        { text: desc, width: checkColWidths[0], fontSize: 8.8 },
        { text: obs, width: checkColWidths[1], fontSize: 8.8 },
        { text: rem, width: checkColWidths[2], fontSize: 8.8 },
      ],
      28
    )
  );
  const busbarH = 60;
  const page2BodyH =
    18 +
    checkHeaderH +
    dimTotalH +
    standardCheckHeights.reduce((a, b) => a + b, 0) +
    busbarH;

  y = BODY_TOP + Math.max(0, (AVAILABLE_BODY_HEIGHT - page2BodyH) / 2);

  doc
    .font("BodyBold")
    .fontSize(10.2)
    .fillColor("#111111")
    .text("1.  GENERAL AND FUNCTIONAL CHECKS", CONTENT_LEFT, y, {
      underline: true,
    });
  y += 18;

  drawGridRow(doc, CONTENT_LEFT, y, checkColWidths, checkHeaderH);
  drawBoxText(doc, "Description", CONTENT_LEFT, y, checkColWidths[0], checkHeaderH, {
    font: "BodyBold",
    fontSize: 9.2,
    align: "center",
  });
  drawBoxText(
    doc,
    "Observation",
    CONTENT_LEFT + checkColWidths[0],
    y,
    checkColWidths[1],
    checkHeaderH,
    {
      font: "BodyBold",
      fontSize: 9.2,
      align: "center",
    }
  );
  drawBoxText(
    doc,
    "Remarks",
    CONTENT_LEFT + checkColWidths[0] + checkColWidths[1],
    y,
    checkColWidths[2],
    checkHeaderH,
    {
      font: "BodyBold",
      fontSize: 9.2,
      align: "center",
    }
  );
  y += checkHeaderH;

  // Row 1: Dimension of Panel as per GA drawing (3 sub-rows in Observation)
  doc.save().lineWidth(0.65).strokeColor("#000000");
  doc.rect(CONTENT_LEFT, y, checkColWidths[0], dimTotalH).stroke();
  doc.rect(CONTENT_LEFT + checkColWidths[0], y, checkColWidths[1], subRowH).stroke();
  doc
    .rect(CONTENT_LEFT + checkColWidths[0], y + subRowH, checkColWidths[1], subRowH)
    .stroke();
  doc
    .rect(CONTENT_LEFT + checkColWidths[0], y + subRowH * 2, checkColWidths[1], subRowH)
    .stroke();
  doc
    .rect(
      CONTENT_LEFT + checkColWidths[0] + checkColWidths[1],
      y,
      checkColWidths[2],
      dimTotalH
    )
    .stroke();
  doc.restore();

  drawBoxText(
    doc,
    "Dimension of Panel as per GA drawing",
    CONTENT_LEFT,
    y,
    checkColWidths[0],
    dimTotalH,
    { fontSize: 8.8 }
  );

  const dimPairs: Array<[string, string]> = [
    ["Height with base", payload.checks.dimensionHeightWithBase],
    ["Width without door", payload.checks.dimensionWidthWithoutDoor],
    ["Depth without door", payload.checks.dimensionDepthWithoutDoor],
  ];
  const dimMetrics = measureAlignedColonMetrics(
    doc,
    dimPairs,
    CONTENT_LEFT + checkColWidths[0],
    checkColWidths[1],
    8.6,
    5,
    7
  );
  dimPairs.forEach(([lbl, val], idx) => {
    drawAlignedColonLine(
      doc,
      lbl,
      val,
      dimMetrics,
      y + subRowH * idx,
      subRowH,
      8.6
    );
  });

  drawBoxText(
    doc,
    payload.checks.dimensionRemarks,
    CONTENT_LEFT + checkColWidths[0] + checkColWidths[1],
    y,
    checkColWidths[2],
    dimTotalH,
    { fontSize: 8.8, align: "center" }
  );
  y += dimTotalH;

  standardChecks.forEach(([desc, obs, rem], idx) => {
    const rowH = standardCheckHeights[idx];
    y = ensurePageSpace(y, rowH);
    drawGridRow(doc, CONTENT_LEFT, y, checkColWidths, rowH);
    drawBoxText(doc, desc, CONTENT_LEFT, y, checkColWidths[0], rowH, { fontSize: 8.8 });
    drawBoxText(doc, obs, CONTENT_LEFT + checkColWidths[0], y, checkColWidths[1], rowH, {
      fontSize: 8.8,
      align: "center",
    });
    drawBoxText(
      doc,
      rem,
      CONTENT_LEFT + checkColWidths[0] + checkColWidths[1],
      y,
      checkColWidths[2],
      rowH,
      {
        fontSize: 8.8,
        align: "center",
      }
    );
    y += rowH;
  });

  // Row 12: MAIN BUSBAR DETAILS — center-aligned block with even spacing after ':'
  y = ensurePageSpace(y, busbarH);
  drawGridRow(doc, CONTENT_LEFT, y, checkColWidths, busbarH);
  drawBoxText(doc, "MAIN BUSBAR DETAILS", CONTENT_LEFT, y, checkColWidths[0], busbarH, {
    fontSize: 8.8,
  });

  const busbarPairs: Array<[string, string]> = [
    ["PHASE", payload.checks.busbarPhase],
    ["NEUTRAL", payload.checks.busbarNeutral],
    ["EARTH", payload.checks.busbarEarth],
  ];
  const busbarMetrics = measureAlignedColonMetrics(
    doc,
    busbarPairs,
    CONTENT_LEFT + checkColWidths[0],
    checkColWidths[1],
    8.6,
    5,
    7
  );
  const busbarLineH = 16;
  const busbarBlockStartY = y + (busbarH - busbarLineH * 3) / 2;
  busbarPairs.forEach(([lbl, val], idx) => {
    drawAlignedColonLine(
      doc,
      lbl,
      val,
      busbarMetrics,
      busbarBlockStartY + busbarLineH * idx,
      busbarLineH,
      8.6
    );
  });

  drawBoxText(
    doc,
    payload.checks.busbarRemarks,
    CONTENT_LEFT + checkColWidths[0] + checkColWidths[1],
    y,
    checkColWidths[2],
    busbarH,
    {
      fontSize: 8.8,
      align: "center",
    }
  );

  // =========================================================================
  // PAGE 3 – ROUTINE TESTS, HIGH VOLTAGE TEST, REMARKS & SIGNATURES
  // =========================================================================
  doc.addPage({ size: "A4", margin: 0 });
  drawPageChrome(doc, payload, settings, logoBuffer);

  // Routine Tests side-by-side 6-column table (50% | 50% matching Page 1)
  const rtHalfW = CONTENT_WIDTH / 2; // 257.64
  const rtCol1 = Number((CONTENT_WIDTH * 0.12).toFixed(2));
  const rtCol2 = Number((CONTENT_WIDTH * 0.2).toFixed(2));
  const rtCol3 = Number((rtHalfW - rtCol1 - rtCol2).toFixed(2));
  const rtCols = [rtCol1, rtCol2, rtCol3, rtCol1, rtCol2, rtCol3];
  const rtRowH = 21;
  const rtTotalH = rtRowH * (ROUTINE_TEST_PHASES.length + 1); // 11 * 21 = 231

  doc.font("Body").fontSize(9.2);
  const hvDescH = doc.heightOfString(payload.hvTestDescription, {
    width: CONTENT_WIDTH,
  });

  const remCols = [COL_22, COL_48, COL_30];
  const remHeaderH = 24;
  const sigRowH = 42;
  const dateRowH = 24;
  const sealBoxH = sealAsset ? 84 : 0;
  const sealGap = sealAsset ? 12 : 0;

  const page3BodyH =
    18 +
    rtTotalH +
    10 +
    18 +
    16 +
    hvDescH +
    8 +
    20 +
    16 +
    remHeaderH +
    sigRowH * 2 +
    dateRowH +
    sealGap +
    sealBoxH;

  y = BODY_TOP + Math.max(0, (AVAILABLE_BODY_HEIGHT - page3BodyH) / 2);

  doc
    .font("BodyBold")
    .fontSize(10.2)
    .fillColor("#111111")
    .text("2.  ROUTINE TESTS;", CONTENT_LEFT, y, { underline: true });
  y += 18;

  doc.save().lineWidth(0.65).strokeColor("#000000");
  // Draw Col 3 & Col 6 full merged vertical cells
  const col3X = CONTENT_LEFT + rtCols[0] + rtCols[1];
  const col4X = col3X + rtCols[2];
  const col5X = col4X + rtCols[3];
  const col6X = col5X + rtCols[4];

  doc.rect(col3X, y, rtCols[2], rtTotalH).stroke();
  doc.rect(col6X, y, rtCols[5], rtTotalH).stroke();

  // Draw individual cells for Cols 1, 2, 4, 5 across all 11 rows
  for (let r = 0; r <= ROUTINE_TEST_PHASES.length; r++) {
    const ry = y + r * rtRowH;
    doc.rect(CONTENT_LEFT, ry, rtCols[0], rtRowH).stroke();
    doc.rect(CONTENT_LEFT + rtCols[0], ry, rtCols[1], rtRowH).stroke();
    doc.rect(col4X, ry, rtCols[3], rtRowH).stroke();
    doc.rect(col5X, ry, rtCols[4], rtRowH).stroke();
  }
  doc.restore();

  // Table headers
  drawBoxText(doc, "PHASES", CONTENT_LEFT, y, rtCols[0], rtRowH, {
    font: "BodyBold",
    fontSize: 8.2,
    align: "center",
    padX: 2,
  });
  drawBoxText(doc, "READINGS", CONTENT_LEFT + rtCols[0], y, rtCols[1], rtRowH, {
    font: "BodyBold",
    fontSize: 8.2,
    align: "center",
    padX: 2,
  });
  drawBoxText(doc, "PHASES", col4X, y, rtCols[3], rtRowH, {
    font: "BodyBold",
    fontSize: 8.2,
    align: "center",
    padX: 2,
  });
  drawBoxText(doc, "READINGS", col5X, y, rtCols[4], rtRowH, {
    font: "BodyBold",
    fontSize: 8.2,
    align: "center",
    padX: 2,
  });

  // Merged column descriptions
  drawBoxText(
    doc,
    "BEFORE\nHIGH\nVOLTAGE\nTEST\nREADINGS",
    col3X,
    y,
    rtCols[2],
    rtTotalH,
    {
      font: "BodyBold",
      fontSize: 7.8,
      align: "center",
      padX: 4,
    }
  );
  drawBoxText(
    doc,
    "AFTER\nHIGH\nVOLTAGE\nTEST\nREADINGS",
    col6X,
    y,
    rtCols[5],
    rtTotalH,
    {
      font: "BodyBold",
      fontSize: 7.8,
      align: "center",
      padX: 4,
    }
  );

  // Data rows
  ROUTINE_TEST_PHASES.forEach((phase, idx) => {
    const ry = y + (idx + 1) * rtRowH;
    drawBoxText(doc, phase, CONTENT_LEFT, ry, rtCols[0], rtRowH, {
      fontSize: 8.6,
      align: "center",
      padX: 2,
    });
    drawBoxText(
      doc,
      payload.beforeHvReadings[phase] || "",
      CONTENT_LEFT + rtCols[0],
      ry,
      rtCols[1],
      rtRowH,
      {
        fontSize: 8.6,
        align: "center",
        padX: 3,
      }
    );
    drawBoxText(doc, phase, col4X, ry, rtCols[3], rtRowH, {
      fontSize: 8.6,
      align: "center",
      padX: 2,
    });
    drawBoxText(
      doc,
      payload.afterHvReadings[phase] || "",
      col5X,
      ry,
      rtCols[4],
      rtRowH,
      {
        fontSize: 8.6,
        align: "center",
        padX: 3,
      }
    );
  });

  y += rtTotalH + 10;
  doc
    .font("Body")
    .fontSize(9.5)
    .fillColor("#111111")
    .text(`Result: ${payload.routineTestResult}`, CONTENT_LEFT, y);
  y += 18;

  // Section 3: High Voltage Break Down Test
  doc
    .font("BodyBold")
    .fontSize(10.2)
    .fillColor("#111111")
    .text("3.  High Voltage Break Down Test:", CONTENT_LEFT, y, {
      underline: true,
    });
  y += 16;

  doc.font("Body").fontSize(9.2).fillColor("#111111");
  doc.text(payload.hvTestDescription, CONTENT_LEFT, y, {
    width: CONTENT_WIDTH,
  });
  y += hvDescH + 8;

  doc
    .font("Body")
    .fontSize(9.4)
    .fillColor("#111111")
    .text(`RESULT : ${payload.hvTestResult}`, CONTENT_LEFT, y);
  y += 20;

  // Section: TEST REMARKS
  doc
    .font("BodyBold")
    .fontSize(10.2)
    .fillColor("#111111")
    .text("TEST REMARKS", CONTENT_LEFT, y, { underline: true });
  y += 16;

  doc.save().lineWidth(0.65).strokeColor("#000000");
  doc.rect(CONTENT_LEFT, y, remCols[0] + remCols[1], remHeaderH).stroke();
  doc
    .rect(CONTENT_LEFT + remCols[0] + remCols[1], y, remCols[2], remHeaderH)
    .stroke();
  doc.restore();

  drawBoxText(
    doc,
    payload.testRemarksText,
    CONTENT_LEFT,
    y,
    remCols[0] + remCols[1],
    remHeaderH,
    { fontSize: 9 }
  );
  drawBoxText(
    doc,
    "Signature",
    CONTENT_LEFT + remCols[0] + remCols[1],
    y,
    remCols[2],
    remHeaderH,
    { font: "BodyBold", fontSize: 9.2, align: "center" }
  );
  y += remHeaderH;

  // Tested By row
  drawGridRow(doc, CONTENT_LEFT, y, remCols, sigRowH);
  drawBoxText(doc, "Tested By", CONTENT_LEFT, y, remCols[0], sigRowH, {
    font: "BodyBold",
    fontSize: 9,
  });
  drawBoxText(
    doc,
    payload.testedBy,
    CONTENT_LEFT + remCols[0],
    y,
    remCols[1],
    sigRowH,
    { fontSize: 9 }
  );
  if (testedSigAsset) {
    try {
      doc.image(
        testedSigAsset.buffer,
        CONTENT_LEFT + remCols[0] + remCols[1] + 10,
        y + 4,
        {
          fit: [remCols[2] - 20, sigRowH - 8],
          align: "center",
          valign: "center",
        }
      );
    } catch {
      // ignore invalid image
    }
  }
  y += sigRowH;

  // Witnessed By row
  drawGridRow(doc, CONTENT_LEFT, y, remCols, sigRowH);
  drawBoxText(doc, "Witnessed by", CONTENT_LEFT, y, remCols[0], sigRowH, {
    font: "BodyBold",
    fontSize: 9,
  });
  drawBoxText(
    doc,
    payload.witnessedBy,
    CONTENT_LEFT + remCols[0],
    y,
    remCols[1],
    sigRowH,
    { fontSize: 9 }
  );
  if (witnessedSigAsset) {
    try {
      doc.image(
        witnessedSigAsset.buffer,
        CONTENT_LEFT + remCols[0] + remCols[1] + 10,
        y + 4,
        {
          fit: [remCols[2] - 20, sigRowH - 8],
          align: "center",
          valign: "center",
        }
      );
    } catch {
      // ignore invalid image
    }
  }
  y += sigRowH;

  // Date row
  drawGridRow(doc, CONTENT_LEFT, y, remCols, dateRowH);
  drawBoxText(doc, "Date", CONTENT_LEFT, y, remCols[0], dateRowH, {
    font: "BodyBold",
    fontSize: 9,
  });
  drawBoxText(doc, repDate, CONTENT_LEFT + remCols[0], y, remCols[1], dateRowH, {
    fontSize: 9,
  });
  y += dateRowH;

  // Company Seal placed cleanly below Test Remarks without overlapping anything
  if (sealAsset) {
    const sealAvailableBottom = BODY_BOTTOM;
    const availableH = sealAvailableBottom - (y + sealGap);
    if (availableH >= 48) {
      const boxW = 104;
      const boxH = Math.min(sealBoxH, availableH);
      const sealX = CONTENT_LEFT + (CONTENT_WIDTH - boxW) / 2;
      const sealY = y + sealGap;
      try {
        doc.image(sealAsset.buffer, sealX, sealY, {
          fit: [boxW, boxH],
          align: "center",
          valign: "center",
        });
      } catch {
        // ignore invalid image
      }
    }
  }

  // Stamp consistent page numbers across all buffered pages
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc
      .font("Body")
      .fontSize(7)
      .fillColor("#444444")
      .text(
        `Page ${i + 1} of ${range.count}`,
        CONTENT_LEFT + CONTENT_WIDTH - 70,
        FOOTER_TOP + 12,
        {
          width: 62,
          align: "right",
          lineBreak: false,
        }
      );
  }

  doc.end();
  return donePromise;
}
