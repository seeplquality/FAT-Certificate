import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { resolveAssetBuffer } from "../blob";
import { buildTechnicalDetailRows, formatDisplayDate } from "../defaults";
import {
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
} from "../types";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;

const FRAME_LEFT = 24;
const FRAME_TOP = 18;
const FRAME_WIDTH = A4_WIDTH - FRAME_LEFT * 2; // 547.28
const FRAME_HEIGHT = A4_HEIGHT - FRAME_TOP * 2; // 805.89

const CONTENT_LEFT = 34;
const CONTENT_WIDTH = A4_WIDTH - CONTENT_LEFT * 2; // 527.28
const HEADER_TOP = 24;
const HEADER_HEIGHT = 48;
const BODY_TOP = 78;
const FOOTER_TOP = 792;
const BODY_BOTTOM = 784;
const AVAILABLE_BODY_HEIGHT = BODY_BOTTOM - BODY_TOP; // 706 pt

// Unified 25% | 50% | 25% column grid so Header & all Content tables share exact vertical borders
const COL_25 = CONTENT_WIDTH * 0.25; // 131.82
const COL_50 = CONTENT_WIDTH * 0.5; // 263.64
const COL_75 = CONTENT_WIDTH * 0.75; // 395.46
const RT_COL1 = CONTENT_WIDTH * 0.11; // 58.00
const RT_COL2 = COL_25 - RT_COL1; // 73.82 (RT_COL1 + RT_COL2 === COL_25)

const cachedFontBuffers = new Map<string, Buffer>();
let cachedLogoBuffer: Buffer | null | undefined = undefined;

function getFontBuffer(fileName: string): Buffer {
  const cached = cachedFontBuffers.get(fileName);
  if (cached) return cached;
  const bundled = path.join(process.cwd(), "assets", "fonts", fileName);
  const resolved = fs.existsSync(bundled)
    ? bundled
    : path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf", fileName);
  const buf = fs.readFileSync(resolved);
  cachedFontBuffers.set(fileName, buf);
  return buf;
}

function loadLogoBuffer(): Buffer | null {
  if (cachedLogoBuffer !== undefined) return cachedLogoBuffer;
  const candidates = [
    path.join(process.cwd(), "public", "images", "seepl-logo.jpg"),
    path.join(process.cwd(), "public", "images", "seepl-logo.png"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      cachedLogoBuffer = fs.readFileSync(p);
      return cachedLogoBuffer;
    }
  }
  cachedLogoBuffer = null;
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
  const fontSize = opts.fontSize || 8.5;
  const padX = opts.padX ?? 5;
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
      : y + Math.max(1.5, (h - measuredHeight) / 2);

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

  // Outer black page frame
  doc
    .save()
    .lineWidth(0.9)
    .strokeColor("#000000")
    .rect(FRAME_LEFT, FRAME_TOP, FRAME_WIDTH, FRAME_HEIGHT)
    .stroke()
    .restore();

  // Header table (exact 25% | 50% | 25% vertical dividers)
  doc
    .save()
    .lineWidth(0.75)
    .strokeColor("#000000")
    .rect(CONTENT_LEFT, HEADER_TOP, CONTENT_WIDTH, HEADER_HEIGHT)
    .moveTo(CONTENT_LEFT + COL_25, HEADER_TOP)
    .lineTo(CONTENT_LEFT + COL_25, HEADER_TOP + HEADER_HEIGHT)
    .moveTo(CONTENT_LEFT + COL_75, HEADER_TOP)
    .lineTo(CONTENT_LEFT + COL_75, HEADER_TOP + HEADER_HEIGHT)
    .stroke()
    .restore();

  // Col 1 (25%): Logo centered
  if (logoBuffer) {
    try {
      doc.image(logoBuffer, CONTENT_LEFT + (COL_25 - 48) / 2, HEADER_TOP + 4, {
        fit: [48, 40],
        align: "center",
        valign: "center",
      });
    } catch {
      // ignore if image buffer malformed
    }
  }

  // Col 2 (50%): Title
  drawBoxText(
    doc,
    "FACTORY ACCEPTANCE TEST\nCERTIFICATE",
    CONTENT_LEFT + COL_25,
    HEADER_TOP,
    COL_50,
    HEADER_HEIGHT,
    {
      font: "BodyBold",
      fontSize: 12.5,
      align: "center",
    }
  );

  // Col 3 (25%): DOC NO, REP.DATE, REP.NO
  const metaX = CONTENT_LEFT + COL_75 + 5;
  const metaW = COL_25 - 9;
  doc.font("BodyBold").fontSize(7.3).fillColor("#111111");
  doc.text("DOC NO:", metaX, HEADER_TOP + 4, { width: metaW, lineBreak: false });
  doc.text(payload.docNo, metaX, HEADER_TOP + 14.5, {
    width: metaW,
    lineBreak: false,
  });
  doc.text(`REP.DATE : ${repDate}`, metaX, HEADER_TOP + 25, {
    width: metaW,
    lineBreak: false,
  });

  const repNoText = `REP.NO:${payload.repNo}`;
  let repFontSize = 7.3;
  doc.font("BodyBold").fontSize(repFontSize);
  while (doc.widthOfString(repNoText) > metaW && repFontSize > 5.4) {
    repFontSize -= 0.3;
    doc.fontSize(repFontSize);
  }
  doc.text(repNoText, metaX, HEADER_TOP + 35.5, {
    width: metaW,
    lineBreak: false,
  });

  // Footer
  const footerX = CONTENT_LEFT + 2;
  doc
    .font("BodyBold")
    .fontSize(6.8)
    .fillColor("#111111")
    .text(settings.footerLine1, footerX, FOOTER_TOP, {
      width: CONTENT_WIDTH - 4,
      lineBreak: false,
    });

  const line2Prefix = `${settings.footerLine2} Email ID: `;
  doc.font("BodyBold").fontSize(6.8).fillColor("#111111");
  const prefixWidth = doc.widthOfString(line2Prefix);
  doc.text(line2Prefix, footerX, FOOTER_TOP + 10.5, {
    width: prefixWidth + 4,
  });
  const emailWidth = doc.font("BodyBold").fontSize(6.8).widthOfString(settings.footerEmail);
  doc
    .font("BodyBold")
    .fontSize(6.8)
    .fillColor("#0b4db8")
    .text(settings.footerEmail, footerX + prefixWidth, FOOTER_TOP + 10.5, {
      width: emailWidth + 6,
      underline: true,
    });
}

function measureRowHeight(
  doc: PDFKit.PDFDocument,
  cells: Array<{ text: string; width: number; font?: "Body" | "BodyBold"; fontSize?: number; padX?: number }>,
  minHeight: number,
  padY = 2.5
): number {
  let maxTextH = 0;
  for (const c of cells) {
    const padX = c.padX ?? 5;
    doc.font(c.font || "Body").fontSize(c.fontSize || 7.6);
    const h = doc.heightOfString(c.text || " ", {
      width: Math.max(12, c.width - padX * 2),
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
  fontSize = 7.6,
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
  fontSize = 7.6
) {
  doc.font("Body").fontSize(fontSize).fillColor("#111111");
  const textH = doc.currentLineHeight();
  const textY = y + Math.max(1, (h - textH) / 2);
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

  doc.registerFont("Body", getFontBuffer("DejaVuSans.ttf"));
  doc.registerFont("BodyBold", getFontBuffer("DejaVuSans-Bold.ttf"));

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const donePromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  // =========================================================================
  // PAGE 1 – GENERAL INFO, TECHNICAL DETAILS (+ multi-incomers), TEST DETAIL & CHECKS
  // Dynamically scales to fit the full page cleanly regardless of incomer count
  // =========================================================================
  drawPageChrome(doc, payload, settings, logoBuffer);

  const genColWidths = [COL_25, COL_25, COL_25, COL_25];
  const generalRows: Array<[string, string, string, string]> = [
    ["PANEL DESCRIPTION", payload.panelDescription, "QUANTITY", payload.quantity],
    ["CLIENT", payload.client, "PROJECT", payload.project],
    [
      "MANUFACTURER",
      payload.manufacturer,
      "QUALITY\nASSURANCE PLAN",
      payload.qualityAssurancePlan,
    ],
    ["SEEPL.WO.NO", payload.workOrderNo, "DATE", repDate],
  ];

  const techColWidths = [COL_25, COL_25, COL_25, COL_25];
  const technicalRows = buildTechnicalDetailRows(payload);
  const testColWidths = [COL_25, CONTENT_WIDTH - COL_25];
  const checkColWidths = [COL_25, COL_50, COL_25];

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

  const densityPresets = [
    { scale: 1.0, bodyFont: 7.5, boldFont: 7.4, padY: 2.2, gap: 5 },
    { scale: 0.92, bodyFont: 7.1, boldFont: 7.0, padY: 1.8, gap: 4 },
    { scale: 0.85, bodyFont: 6.7, boldFont: 6.6, padY: 1.4, gap: 3.5 },
    { scale: 0.78, bodyFont: 6.3, boldFont: 6.2, padY: 1.1, gap: 3 },
    { scale: 0.71, bodyFont: 5.9, boldFont: 5.8, padY: 0.8, gap: 2.5 },
  ];

  let chosen = {
    preset: densityPresets[0],
    generalRowHeights: [] as number[],
    technicalRowHeights: [] as number[],
    standardCheckHeights: [] as number[],
    techHeadingH: 12,
    testHeaderH: 16,
    testRowH: 15,
    checksHeadingH: 13,
    checkHeaderH: 17,
    subRowH: 14.5,
    busbarH: 44,
    totalH: 0,
  };

  for (const preset of densityPresets) {
    const generalRowHeights = generalRows.map(([l1, v1, l2, v2]) =>
      measureRowHeight(
        doc,
        [
          { text: l1, width: genColWidths[0], font: "BodyBold", fontSize: preset.boldFont },
          { text: v1, width: genColWidths[1], font: "Body", fontSize: preset.bodyFont },
          { text: l2, width: genColWidths[2], font: "BodyBold", fontSize: preset.boldFont },
          { text: v2, width: genColWidths[3], font: "Body", fontSize: preset.bodyFont },
        ],
        Math.round(18 * preset.scale),
        preset.padY
      )
    );
    const technicalRowHeights = technicalRows.map(([l1, v1, l2, v2]) =>
      measureRowHeight(
        doc,
        [
          { text: l1, width: techColWidths[0], font: "Body", fontSize: preset.bodyFont },
          { text: v1, width: techColWidths[1], font: "Body", fontSize: preset.bodyFont },
          { text: l2, width: techColWidths[2], font: "Body", fontSize: preset.bodyFont },
          { text: v2, width: techColWidths[3], font: "Body", fontSize: preset.bodyFont },
        ],
        Math.round(15.5 * preset.scale),
        preset.padY
      )
    );
    const standardCheckHeights = standardChecks.map(([desc, obs, rem]) =>
      measureRowHeight(
        doc,
        [
          { text: desc, width: checkColWidths[0], fontSize: preset.bodyFont },
          { text: obs, width: checkColWidths[1], fontSize: preset.bodyFont },
          { text: rem, width: checkColWidths[2], fontSize: preset.bodyFont },
        ],
        Math.round(16 * preset.scale),
        preset.padY
      )
    );
    const techHeadingH = Math.round(12 * preset.scale);
    const testHeaderH = Math.round(16 * preset.scale);
    const testRowH = Math.round(15 * preset.scale);
    const checksHeadingH = Math.round(13 * preset.scale);
    const checkHeaderH = Math.round(17 * preset.scale);
    const subRowH = Number((14.5 * preset.scale).toFixed(1));
    const busbarH = Math.round(44 * preset.scale);

    const totalH =
      generalRowHeights.reduce((a, b) => a + b, 0) +
      preset.gap +
      techHeadingH +
      technicalRowHeights.reduce((a, b) => a + b, 0) +
      preset.gap +
      testHeaderH +
      payload.testDetails.length * testRowH +
      preset.gap +
      checksHeadingH +
      checkHeaderH +
      subRowH * 3 +
      standardCheckHeights.reduce((a, b) => a + b, 0) +
      busbarH;

    chosen = {
      preset,
      generalRowHeights,
      technicalRowHeights,
      standardCheckHeights,
      techHeadingH,
      testHeaderH,
      testRowH,
      checksHeadingH,
      checkHeaderH,
      subRowH,
      busbarH,
      totalH,
    };
    if (totalH <= AVAILABLE_BODY_HEIGHT) break;
  }

  // Distribute remaining vertical slack evenly across Page 1 gaps so Page 1 aligns with full page size
  const p1Slack = Math.max(0, AVAILABLE_BODY_HEIGHT - chosen.totalH);
  const p1SectionGap = chosen.preset.gap + Math.min(14, p1Slack / 5);
  const p1OuterPad = Math.max(0, (p1Slack - (p1SectionGap - chosen.preset.gap) * 3) / 2);

  let y = BODY_TOP + p1OuterPad;

  // General Info Table
  generalRows.forEach(([l1, v1, l2, v2], idx) => {
    const rowH = chosen.generalRowHeights[idx];
    drawGridRow(doc, CONTENT_LEFT, y, genColWidths, rowH);
    drawBoxText(doc, l1, CONTENT_LEFT, y, genColWidths[0], rowH, {
      font: "BodyBold",
      fontSize: chosen.preset.boldFont,
    });
    drawBoxText(doc, v1, CONTENT_LEFT + COL_25, y, genColWidths[1], rowH, {
      font: "Body",
      fontSize: chosen.preset.bodyFont,
    });
    drawBoxText(doc, l2, CONTENT_LEFT + COL_50, y, genColWidths[2], rowH, {
      font: "BodyBold",
      fontSize: chosen.preset.boldFont,
    });
    drawBoxText(doc, v2, CONTENT_LEFT + COL_75, y, genColWidths[3], rowH, {
      font: "Body",
      fontSize: chosen.preset.bodyFont,
    });
    y += rowH;
  });

  // Technical Details
  y += p1SectionGap;
  doc
    .font("BodyBold")
    .fontSize(Math.max(7, chosen.preset.bodyFont + 0.6))
    .fillColor("#111111")
    .text("TECHNICAL DETAILS:", CONTENT_LEFT, y, { lineBreak: false });
  y += chosen.techHeadingH;

  technicalRows.forEach(([l1, v1, l2, v2], idx) => {
    const rowH = chosen.technicalRowHeights[idx];
    drawGridRow(doc, CONTENT_LEFT, y, techColWidths, rowH);
    drawBoxText(doc, l1, CONTENT_LEFT, y, techColWidths[0], rowH, {
      fontSize: chosen.preset.bodyFont,
    });
    drawBoxText(doc, v1, CONTENT_LEFT + COL_25, y, techColWidths[1], rowH, {
      fontSize: chosen.preset.bodyFont,
    });
    drawBoxText(doc, l2, CONTENT_LEFT + COL_50, y, techColWidths[2], rowH, {
      fontSize: chosen.preset.bodyFont,
    });
    drawBoxText(doc, v2, CONTENT_LEFT + COL_75, y, techColWidths[3], rowH, {
      fontSize: chosen.preset.bodyFont,
    });
    y += rowH;
  });

  // Test Detail Table
  y += p1SectionGap;
  drawGridRow(doc, CONTENT_LEFT, y, [CONTENT_WIDTH], chosen.testHeaderH);
  drawBoxText(doc, "TEST DETAIL", CONTENT_LEFT, y, CONTENT_WIDTH, chosen.testHeaderH, {
    font: "BodyBold",
    fontSize: Math.max(7, chosen.preset.bodyFont + 0.6),
  });
  y += chosen.testHeaderH;

  payload.testDetails.forEach((item, idx) => {
    drawGridRow(doc, CONTENT_LEFT, y, testColWidths, chosen.testRowH);
    drawBoxText(doc, String(idx + 1), CONTENT_LEFT, y, testColWidths[0], chosen.testRowH, {
      fontSize: chosen.preset.bodyFont,
      align: "center",
    });
    drawBoxText(doc, item, CONTENT_LEFT + COL_25, y, testColWidths[1], chosen.testRowH, {
      fontSize: chosen.preset.bodyFont,
    });
    y += chosen.testRowH;
  });

  // 1. General and Functional Checks Table (matching Header 25% | 50% | 25%)
  y += p1SectionGap;
  doc
    .font("BodyBold")
    .fontSize(Math.max(7.2, chosen.preset.bodyFont + 0.8))
    .fillColor("#111111")
    .text("1.  GENERAL AND FUNCTIONAL CHECKS", CONTENT_LEFT, y, {
      underline: true,
    });
  y += chosen.checksHeadingH;

  drawGridRow(doc, CONTENT_LEFT, y, checkColWidths, chosen.checkHeaderH);
  drawBoxText(doc, "Description", CONTENT_LEFT, y, checkColWidths[0], chosen.checkHeaderH, {
    font: "BodyBold",
    fontSize: Math.max(7, chosen.preset.boldFont + 0.4),
    align: "center",
  });
  drawBoxText(doc, "Observation", CONTENT_LEFT + COL_25, y, checkColWidths[1], chosen.checkHeaderH, {
    font: "BodyBold",
    fontSize: Math.max(7, chosen.preset.boldFont + 0.4),
    align: "center",
  });
  drawBoxText(doc, "Remarks", CONTENT_LEFT + COL_75, y, checkColWidths[2], chosen.checkHeaderH, {
    font: "BodyBold",
    fontSize: Math.max(7, chosen.preset.boldFont + 0.4),
    align: "center",
  });
  y += chosen.checkHeaderH;

  const dimTotalH = chosen.subRowH * 3;
  doc.save().lineWidth(0.65).strokeColor("#000000");
  doc.rect(CONTENT_LEFT, y, COL_25, dimTotalH).stroke();
  doc.rect(CONTENT_LEFT + COL_25, y, COL_50, chosen.subRowH).stroke();
  doc.rect(CONTENT_LEFT + COL_25, y + chosen.subRowH, COL_50, chosen.subRowH).stroke();
  doc.rect(CONTENT_LEFT + COL_25, y + chosen.subRowH * 2, COL_50, chosen.subRowH).stroke();
  doc.rect(CONTENT_LEFT + COL_75, y, COL_25, dimTotalH).stroke();
  doc.restore();

  drawBoxText(doc, "Dimension of Panel as per GA drawing", CONTENT_LEFT, y, COL_25, dimTotalH, {
    fontSize: chosen.preset.bodyFont,
  });

  const dimPairs: Array<[string, string]> = [
    ["Height with base", payload.checks.dimensionHeightWithBase],
    ["Width without door", payload.checks.dimensionWidthWithoutDoor],
    ["Depth without door", payload.checks.dimensionDepthWithoutDoor],
  ];
  const dimMetrics = measureAlignedColonMetrics(
    doc,
    dimPairs,
    CONTENT_LEFT + COL_25,
    COL_50,
    chosen.preset.bodyFont,
    5,
    7
  );
  dimPairs.forEach(([lbl, val], idx) => {
    drawAlignedColonLine(
      doc,
      lbl,
      val,
      dimMetrics,
      y + chosen.subRowH * idx,
      chosen.subRowH,
      chosen.preset.bodyFont
    );
  });

  drawBoxText(doc, payload.checks.dimensionRemarks, CONTENT_LEFT + COL_75, y, COL_25, dimTotalH, {
    fontSize: chosen.preset.bodyFont,
    align: "center",
  });
  y += dimTotalH;

  standardChecks.forEach(([desc, obs, rem], idx) => {
    const rowH = chosen.standardCheckHeights[idx];
    drawGridRow(doc, CONTENT_LEFT, y, checkColWidths, rowH);
    drawBoxText(doc, desc, CONTENT_LEFT, y, checkColWidths[0], rowH, {
      fontSize: chosen.preset.bodyFont,
    });
    drawBoxText(doc, obs, CONTENT_LEFT + COL_25, y, checkColWidths[1], rowH, {
      fontSize: chosen.preset.bodyFont,
      align: "center",
    });
    drawBoxText(doc, rem, CONTENT_LEFT + COL_75, y, checkColWidths[2], rowH, {
      fontSize: chosen.preset.bodyFont,
      align: "center",
    });
    y += rowH;
  });

  // Main Busbar Details
  drawGridRow(doc, CONTENT_LEFT, y, checkColWidths, chosen.busbarH);
  drawBoxText(doc, "MAIN BUSBAR DETAILS", CONTENT_LEFT, y, checkColWidths[0], chosen.busbarH, {
    fontSize: chosen.preset.bodyFont,
  });

  const busbarPairs: Array<[string, string]> = [
    ["PHASE", payload.checks.busbarPhase],
    ["NEUTRAL", payload.checks.busbarNeutral],
    ["EARTH", payload.checks.busbarEarth],
  ];
  const busbarMetrics = measureAlignedColonMetrics(
    doc,
    busbarPairs,
    CONTENT_LEFT + COL_25,
    COL_50,
    chosen.preset.bodyFont,
    5,
    7
  );
  const busbarLineH = chosen.busbarH / 3.4;
  const busbarStartY = y + (chosen.busbarH - busbarLineH * 3) / 2;
  busbarPairs.forEach(([lbl, val], idx) => {
    drawAlignedColonLine(
      doc,
      lbl,
      val,
      busbarMetrics,
      busbarStartY + busbarLineH * idx,
      busbarLineH,
      chosen.preset.bodyFont
    );
  });
  drawBoxText(doc, payload.checks.busbarRemarks, CONTENT_LEFT + COL_75, y, checkColWidths[2], chosen.busbarH, {
    fontSize: chosen.preset.bodyFont,
    align: "center",
  });

  // =========================================================================
  // PAGE 2 – ROUTINE TESTS, HIGH VOLTAGE TEST, REMARKS, SIGNATURES & SEAL
  // =========================================================================
  doc.addPage({ size: "A4", margin: 0 });
  drawPageChrome(doc, payload, settings, logoBuffer);

  // Routine Tests side-by-side 6-column table: dividers at 25%, 50%, 75%
  const rtRowH = 22;
  const rtTotalH = rtRowH * (ROUTINE_TEST_PHASES.length + 1); // 242

  doc.font("Body").fontSize(9.2);
  const hvDescH = doc.heightOfString(payload.hvTestDescription, {
    width: CONTENT_WIDTH,
  });

  const remCols = [COL_25, COL_50, COL_25];
  const remHeaderH = 24;
  const sigRowH = 46;
  const dateRowH = 24;
  const sealBoxH = sealAsset ? 92 : 0;

  // Base block heights (excluding flexible inter-block gaps)
  const p2FixedContentH =
    18 +
    rtTotalH +
    10 +
    14 +
    16 +
    hvDescH +
    8 +
    14 +
    16 +
    remHeaderH +
    sigRowH * 2 +
    dateRowH +
    sealBoxH;

  // Distribute remaining vertical slack evenly across Page 2 section gaps so Page 2 matches full page height
  const p2GapCount = sealAsset ? 3 : 2;
  const p2Slack = Math.max(0, AVAILABLE_BODY_HEIGHT - p2FixedContentH);
  const p2BlockGap = Math.min(36, Math.max(12, p2Slack / (p2GapCount + 1)));
  const p2OuterPad = Math.max(0, (p2Slack - p2BlockGap * p2GapCount) / 2);

  y = BODY_TOP + p2OuterPad;

  doc
    .font("BodyBold")
    .fontSize(10.2)
    .fillColor("#111111")
    .text("2.  ROUTINE TESTS;", CONTENT_LEFT, y, { underline: true });
  y += 18;

  const col3X = CONTENT_LEFT + COL_25;
  const col4X = CONTENT_LEFT + COL_50;
  const col5X = col4X + RT_COL1;
  const col6X = CONTENT_LEFT + COL_75;

  doc.save().lineWidth(0.65).strokeColor("#000000");
  doc.rect(col3X, y, COL_25, rtTotalH).stroke();
  doc.rect(col6X, y, COL_25, rtTotalH).stroke();

  for (let r = 0; r <= ROUTINE_TEST_PHASES.length; r++) {
    const ry = y + r * rtRowH;
    doc.rect(CONTENT_LEFT, ry, RT_COL1, rtRowH).stroke();
    doc.rect(CONTENT_LEFT + RT_COL1, ry, RT_COL2, rtRowH).stroke();
    doc.rect(col4X, ry, RT_COL1, rtRowH).stroke();
    doc.rect(col5X, ry, RT_COL2, rtRowH).stroke();
  }
  doc.restore();

  drawBoxText(doc, "PHASES", CONTENT_LEFT, y, RT_COL1, rtRowH, {
    font: "BodyBold",
    fontSize: 8,
    align: "center",
    padX: 2,
  });
  drawBoxText(doc, "READINGS", CONTENT_LEFT + RT_COL1, y, RT_COL2, rtRowH, {
    font: "BodyBold",
    fontSize: 8,
    align: "center",
    padX: 2,
  });
  drawBoxText(doc, "PHASES", col4X, y, RT_COL1, rtRowH, {
    font: "BodyBold",
    fontSize: 8,
    align: "center",
    padX: 2,
  });
  drawBoxText(doc, "READINGS", col5X, y, RT_COL2, rtRowH, {
    font: "BodyBold",
    fontSize: 8,
    align: "center",
    padX: 2,
  });

  drawBoxText(doc, "BEFORE\nHIGH\nVOLTAGE\nTEST\nREADINGS", col3X, y, COL_25, rtTotalH, {
    font: "BodyBold",
    fontSize: 7.8,
    align: "center",
    padX: 4,
  });
  drawBoxText(doc, "AFTER\nHIGH\nVOLTAGE\nTEST\nREADINGS", col6X, y, COL_25, rtTotalH, {
    font: "BodyBold",
    fontSize: 7.8,
    align: "center",
    padX: 4,
  });

  ROUTINE_TEST_PHASES.forEach((phase, idx) => {
    const ry = y + (idx + 1) * rtRowH;
    drawBoxText(doc, phase, CONTENT_LEFT, ry, RT_COL1, rtRowH, {
      fontSize: 8.4,
      align: "center",
      padX: 2,
    });
    drawBoxText(doc, payload.beforeHvReadings[phase] || "", CONTENT_LEFT + RT_COL1, ry, RT_COL2, rtRowH, {
      fontSize: 8.4,
      align: "center",
      padX: 3,
    });
    drawBoxText(doc, phase, col4X, ry, RT_COL1, rtRowH, {
      fontSize: 8.4,
      align: "center",
      padX: 2,
    });
    drawBoxText(doc, payload.afterHvReadings[phase] || "", col5X, ry, RT_COL2, rtRowH, {
      fontSize: 8.4,
      align: "center",
      padX: 3,
    });
  });

  y += rtTotalH + 10;
  doc
    .font("Body")
    .fontSize(9.5)
    .fillColor("#111111")
    .text(`Result: ${payload.routineTestResult}`, CONTENT_LEFT, y);
  y += 14 + p2BlockGap;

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
  y += 14 + p2BlockGap;

  // Section: TEST REMARKS (exact 25% | 50% | 25% grid matching Header)
  doc
    .font("BodyBold")
    .fontSize(10.2)
    .fillColor("#111111")
    .text("TEST REMARKS", CONTENT_LEFT, y, { underline: true });
  y += 16;

  doc.save().lineWidth(0.65).strokeColor("#000000");
  doc.rect(CONTENT_LEFT, y, COL_75, remHeaderH).stroke();
  doc.rect(CONTENT_LEFT + COL_75, y, COL_25, remHeaderH).stroke();
  doc.restore();

  drawBoxText(doc, payload.testRemarksText, CONTENT_LEFT, y, COL_75, remHeaderH, {
    fontSize: 9,
  });
  drawBoxText(doc, "Signature", CONTENT_LEFT + COL_75, y, COL_25, remHeaderH, {
    font: "BodyBold",
    fontSize: 9.2,
    align: "center",
  });
  y += remHeaderH;

  // Tested By row
  drawGridRow(doc, CONTENT_LEFT, y, remCols, sigRowH);
  drawBoxText(doc, "Tested By", CONTENT_LEFT, y, COL_25, sigRowH, {
    font: "BodyBold",
    fontSize: 9,
  });
  drawBoxText(doc, payload.testedBy, CONTENT_LEFT + COL_25, y, COL_50, sigRowH, {
    fontSize: 9,
  });
  if (testedSigAsset) {
    try {
      doc.image(testedSigAsset.buffer, CONTENT_LEFT + COL_75 + 10, y + 4, {
        fit: [COL_25 - 20, sigRowH - 8],
        align: "center",
        valign: "center",
      });
    } catch {
      // ignore invalid image
    }
  }
  y += sigRowH;

  // Witnessed By row
  drawGridRow(doc, CONTENT_LEFT, y, remCols, sigRowH);
  drawBoxText(doc, "Witnessed by", CONTENT_LEFT, y, COL_25, sigRowH, {
    font: "BodyBold",
    fontSize: 9,
  });
  drawBoxText(doc, payload.witnessedBy, CONTENT_LEFT + COL_25, y, COL_50, sigRowH, {
    fontSize: 9,
  });
  if (witnessedSigAsset) {
    try {
      doc.image(witnessedSigAsset.buffer, CONTENT_LEFT + COL_75 + 10, y + 4, {
        fit: [COL_25 - 20, sigRowH - 8],
        align: "center",
        valign: "center",
      });
    } catch {
      // ignore invalid image
    }
  }
  y += sigRowH;

  // Date row
  drawGridRow(doc, CONTENT_LEFT, y, remCols, dateRowH);
  drawBoxText(doc, "Date", CONTENT_LEFT, y, COL_25, dateRowH, {
    font: "BodyBold",
    fontSize: 9,
  });
  drawBoxText(doc, repDate, CONTENT_LEFT + COL_25, y, COL_50, dateRowH, {
    fontSize: 9,
  });
  y += dateRowH;

  // Company Seal placed cleanly below Test Remarks filling bottom balance
  if (sealAsset) {
    const sealY = y + p2BlockGap;
    const availableH = BODY_BOTTOM - sealY;
    if (availableH >= 48) {
      const boxW = 108;
      const boxH = Math.min(sealBoxH, availableH);
      const sealX = CONTENT_LEFT + (CONTENT_WIDTH - boxW) / 2;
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

  // Stamp consistent page numbers ("Page 1 of 2", "Page 2 of 2")
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc
      .font("Body")
      .fontSize(6.8)
      .fillColor("#444444")
      .text(
        `Page ${i + 1} of ${range.count}`,
        CONTENT_LEFT + CONTENT_WIDTH - 70,
        FOOTER_TOP + 10.5,
        {
          width: 68,
          align: "right",
          lineBreak: false,
        }
      );
  }

  doc.end();
  return donePromise;
}
