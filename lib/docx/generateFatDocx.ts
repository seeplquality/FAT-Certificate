import fs from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  ImageRun,
  ISectionOptions,
  Packer,
  PageBorderDisplay,
  PageBorderOffsetFrom,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlignSection,
  WidthType,
} from "docx";
import { resolveAssetBuffer } from "../blob";
import { formatDisplayDate } from "../defaults";
import {
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
} from "../types";

// A4 Portrait in twips (dxa): 11906 x 16838; left/right margin 600 -> content width = 10706 dxa
// Unified 25% | 50% | 25% grid so Header & all Content tables share exact vertical borders
const CONTENT_WIDTH_DXA = 10706;
const COL_25_DXA = 2676;
const COL_50_DXA = 5354; // 2676 + 5354 + 2676 = 10706
const COL_25_HALF_DXA = 2677; // 2676 + 2677 = 5353 (10706 / 2)
const COL_75_DXA = CONTENT_WIDTH_DXA - COL_25_DXA; // 8030

const RT_COL1_DXA = 1178; // 11%
const RT_COL2_DXA = 1498; // 14% -> 1178 + 1498 = 2676 (25% divider!)
const RT_COL3_DXA = 2677; // 25% (50% divider!)

const THIN_BORDER = {
  style: BorderStyle.SINGLE,
  size: 6,
  color: "000000",
} as const;

const ALL_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
} as const;

const PAGE_BORDER = {
  style: BorderStyle.SINGLE,
  size: 6,
  color: "000000",
  space: 18,
} as const;

const COMPACT_CELL_MARGINS = {
  top: 26,
  bottom: 26,
  left: 85,
  right: 85,
} as const;

const STANDARD_CELL_MARGINS = {
  top: 50,
  bottom: 50,
  left: 95,
  right: 95,
} as const;

function loadLogoBuffer(): Buffer | null {
  const candidates = [
    path.join(process.cwd(), "public", "images", "seepl-logo.jpg"),
    path.join(process.cwd(), "public", "images", "seepl-logo.png"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p);
  }
  return null;
}

function docxImageType(mimeType: string): "png" | "jpg" {
  return mimeType.includes("png") ? "png" : "jpg";
}

function fitImageDimensions(
  buffer: Buffer,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  // Parse PNG IHDR width/height if PNG magic bytes match
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    const imgW = buffer.readUInt32BE(16);
    const imgH = buffer.readUInt32BE(20);
    if (imgW > 0 && imgH > 0) {
      const scale = Math.min(maxWidth / imgW, maxHeight / imgH);
      return {
        width: Math.max(12, Math.round(imgW * scale)),
        height: Math.max(12, Math.round(imgH * scale)),
      };
    }
  }
  return { width: maxWidth, height: maxHeight };
}

function p(
  text: string,
  opts: {
    bold?: boolean;
    size?: number; // half-points (e.g. 16 = 8pt)
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    underline?: boolean;
    color?: string;
    spaceBefore?: number;
    spaceAfter?: number;
  } = {}
): Paragraph {
  return new Paragraph({
    alignment: opts.align ?? AlignmentType.LEFT,
    spacing: {
      before: opts.spaceBefore ?? 0,
      after: opts.spaceAfter ?? 0,
    },
    children: [
      new TextRun({
        text: text || "",
        bold: opts.bold,
        size: opts.size ?? 16,
        font: "Arial",
        color: opts.color ?? "111111",
        underline: opts.underline ? {} : undefined,
      }),
    ],
  });
}

function cell(
  children: Paragraph[],
  opts: {
    widthDxa?: number;
    rowSpan?: number;
    columnSpan?: number;
    vAlign?: "top" | "center" | "bottom";
    compact?: boolean;
  } = {}
): TableCell {
  return new TableCell({
    width: opts.widthDxa
      ? { size: opts.widthDxa, type: WidthType.DXA }
      : undefined,
    rowSpan: opts.rowSpan,
    columnSpan: opts.columnSpan,
    verticalAlign: opts.vAlign ?? "center",
    margins: opts.compact ? COMPACT_CELL_MARGINS : STANDARD_CELL_MARGINS,
    borders: ALL_BORDERS,
    children,
  });
}

function row(cells: TableCell[], minHeightDxa: number): TableRow {
  return new TableRow({
    height: { value: minHeightDxa, rule: HeightRule.ATLEAST },
    children: cells,
  });
}

/**
 * Estimates horizontal twips width for Arial so tab stops center
 * `[Label]  :  [Value]` cleanly inside a cell with uniform spacing after `:`.
 */
function buildAlignedColonGroup(
  pairs: Array<[string, string]>,
  cellWidthDxa: number,
  size = 15
): Paragraph[] {
  const usableW = Math.max(1200, cellWidthDxa - 170);
  const avgCharDxa = Math.round(size * 5.2);
  const maxLabelChars = Math.max(...pairs.map(([l]) => l.length));
  const maxValChars = Math.max(...pairs.map(([, v]) => (v || "—").length));

  const labelW = Math.min(Math.round(usableW * 0.48), maxLabelChars * avgCharDxa);
  const gapBeforeColon = 100;
  const colonW = 70;
  const gapAfterColon = 150;
  const valW = Math.min(
    usableW - labelW - gapBeforeColon - colonW - gapAfterColon,
    maxValChars * avgCharDxa
  );

  const totalBlockW =
    labelW + gapBeforeColon + colonW + gapAfterColon + Math.max(400, valW);
  const startIndent = Math.max(80, Math.round((usableW - totalBlockW) / 2));
  const colonTabPos = startIndent + labelW + gapBeforeColon;
  const valTabPos = colonTabPos + colonW + gapAfterColon;

  return pairs.map(
    ([label, value]) =>
      new Paragraph({
        alignment: AlignmentType.LEFT,
        indent: { left: startIndent },
        spacing: { before: 10, after: 10 },
        tabStops: [
          { type: TabStopType.LEFT, position: colonTabPos },
          { type: TabStopType.LEFT, position: valTabPos },
        ],
        children: [
          new TextRun({
            text: `${label}\t:\t${value || "—"}`,
            size,
            font: "Arial",
            color: "111111",
          }),
        ],
      })
  );
}

export async function generateFatDocxBuffer(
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

  function createHeaderTable(): Table {
    return new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      columnWidths: [COL_25_DXA, COL_50_DXA, COL_25_DXA],
      layout: TableLayoutType.FIXED,
      rows: [
        row(
          [
            cell(
              [
                logoBuffer
                  ? new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new ImageRun({
                          type: "jpg",
                          data: logoBuffer,
                          transformation: { width: 46, height: 42 },
                        }),
                      ],
                    })
                  : p("SEEPL", { bold: true, align: AlignmentType.CENTER }),
              ],
              { widthDxa: COL_25_DXA, compact: true }
            ),
            cell(
              [
                p("FACTORY ACCEPTANCE TEST", {
                  bold: true,
                  size: 24,
                  align: AlignmentType.CENTER,
                }),
                p("CERTIFICATE", {
                  bold: true,
                  size: 24,
                  align: AlignmentType.CENTER,
                }),
              ],
              { widthDxa: COL_50_DXA, compact: true }
            ),
            cell(
              [
                p("DOC NO:", { bold: true, size: 15 }),
                p(payload.docNo, { bold: true, size: 15 }),
                p(`REP.DATE : ${repDate}`, { bold: true, size: 15 }),
                p(`REP.NO:${payload.repNo}`, { bold: true, size: 15 }),
              ],
              { widthDxa: COL_25_DXA, compact: true }
            ),
          ],
          920
        ),
      ],
    });
  }

  function createFooter(): Footer {
    return new Footer({
      children: [
        new Paragraph({
          spacing: { before: 20, after: 15 },
          children: [
            new TextRun({
              text: settings.footerLine1,
              bold: true,
              size: 13,
              font: "Arial",
            }),
          ],
        }),
        new Paragraph({
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: `${settings.footerLine2} Email ID: `,
              bold: true,
              size: 13,
              font: "Arial",
            }),
            new TextRun({
              text: settings.footerEmail,
              bold: true,
              size: 13,
              font: "Arial",
              color: "0B4DB8",
              underline: {},
            }),
            new TextRun({
              text: "    Page ",
              size: 13,
              font: "Arial",
              color: "555555",
            }),
            new TextRun({
              children: [PageNumber.CURRENT],
              size: 13,
              font: "Arial",
              color: "555555",
            }),
            new TextRun({
              text: " of ",
              size: 13,
              font: "Arial",
              color: "555555",
            }),
            new TextRun({
              children: [PageNumber.TOTAL_PAGES],
              size: 13,
              font: "Arial",
              color: "555555",
            }),
          ],
        }),
      ],
    });
  }

  // PAGE 1: General Info, Technical Details, Test Detail & General & Functional Checks (all on 25%|25%|25%|25% / 25%|50%|25%)
  const generalInfoTable = new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [COL_25_DXA, COL_25_HALF_DXA, COL_25_DXA, COL_25_HALF_DXA],
    layout: TableLayoutType.FIXED,
    rows: [
      [
        "PANEL DESCRIPTION",
        payload.panelDescription || "—",
        "QUANTITY",
        payload.quantity || "—",
      ],
      ["CLIENT", payload.client || "—", "PROJECT", payload.project || "—"],
      [
        "MANUFACTURER",
        payload.manufacturer,
        "QUALITY ASSURANCE PLAN",
        payload.qualityAssurancePlan,
      ],
      ["SEEPL.WO.NO", payload.workOrderNo || "—", "DATE", repDate],
    ].map(([l1, v1, l2, v2]) =>
      row(
        [
          cell([p(l1, { bold: true, size: 15 })], { widthDxa: COL_25_DXA, compact: true }),
          cell([p(v1, { size: 15 })], { widthDxa: COL_25_HALF_DXA, compact: true }),
          cell([p(l2, { bold: true, size: 15 })], { widthDxa: COL_25_DXA, compact: true }),
          cell([p(v2, { size: 15 })], { widthDxa: COL_25_HALF_DXA, compact: true }),
        ],
        340
      )
    ),
  });

  const technicalDetailsTable = new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [COL_25_DXA, COL_25_HALF_DXA, COL_25_DXA, COL_25_HALF_DXA],
    layout: TableLayoutType.FIXED,
    rows: [
      [
        "Panel Standard",
        payload.panelStandard,
        payload.incomerLabel,
        payload.incomerDescription || "—",
      ],
      ["Panel Type", payload.panelType, "Cable Entry", payload.cableEntry],
      [
        "Rated Voltage",
        payload.ratedVoltage,
        "Auxiliary Supply",
        payload.auxiliarySupply,
      ],
      [
        "Rated Frequency",
        payload.ratedFrequency,
        "Control Supply",
        payload.controlSupply,
      ],
      [
        "Degree of Protection",
        payload.degreeOfProtection,
        "Enclosure Material",
        payload.enclosureMaterial,
      ],
      [
        "Panel Application",
        payload.panelApplication,
        "Sheet Thickness",
        payload.sheetThickness,
      ],
      [
        "Mounting Type",
        payload.mountingType,
        "Surface Treatment",
        payload.surfaceTreatment,
      ],
      [
        "Busbar Material",
        payload.busbarMaterial,
        "Paint Type",
        payload.paintType,
      ],
      ["System", payload.system, "Paint Shade", payload.paintShade],
    ].map(([l1, v1, l2, v2]) =>
      row(
        [
          cell([p(l1, { size: 15 })], { widthDxa: COL_25_DXA, compact: true }),
          cell([p(v1, { size: 15 })], { widthDxa: COL_25_HALF_DXA, compact: true }),
          cell([p(l2, { size: 15 })], { widthDxa: COL_25_DXA, compact: true }),
          cell([p(v2, { size: 15 })], { widthDxa: COL_25_HALF_DXA, compact: true }),
        ],
        290
      )
    ),
  });

  const testDetailTable = new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [COL_25_DXA, COL_75_DXA],
    layout: TableLayoutType.FIXED,
    rows: [
      row(
        [
          cell([p("TEST DETAIL", { bold: true, size: 16 })], {
            columnSpan: 2,
            compact: true,
          }),
        ],
        300
      ),
      ...payload.testDetails.map((item, idx) =>
        row(
          [
            cell([p(String(idx + 1), { size: 15, align: AlignmentType.CENTER })], {
              widthDxa: COL_25_DXA,
              compact: true,
            }),
            cell([p(item, { size: 15 })], {
              widthDxa: COL_75_DXA,
              compact: true,
            }),
          ],
          280
        )
      ),
    ],
  });

  // 1. General & Functional Checks (25% | 50% | 25% — exact match with Header)
  const dimParagraphs = buildAlignedColonGroup(
    [
      ["Height with base", payload.checks.dimensionHeightWithBase],
      ["Width without door", payload.checks.dimensionWidthWithoutDoor],
      ["Depth without door", payload.checks.dimensionDepthWithoutDoor],
    ],
    COL_50_DXA,
    15
  );

  const busbarParagraphs = buildAlignedColonGroup(
    [
      ["PHASE", payload.checks.busbarPhase],
      ["NEUTRAL", payload.checks.busbarNeutral],
      ["EARTH", payload.checks.busbarEarth],
    ],
    COL_50_DXA,
    15
  );

  const checksTable = new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [COL_25_DXA, COL_50_DXA, COL_25_DXA],
    layout: TableLayoutType.FIXED,
    rows: [
      row(
        [
          cell(
            [p("Description", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthDxa: COL_25_DXA, compact: true }
          ),
          cell(
            [p("Observation", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthDxa: COL_50_DXA, compact: true }
          ),
          cell(
            [p("Remarks", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthDxa: COL_25_DXA, compact: true }
          ),
        ],
        320
      ),
      row(
        [
          cell([p("Dimension of Panel as per GA drawing", { size: 15 })], {
            widthDxa: COL_25_DXA,
            rowSpan: 3,
            compact: true,
          }),
          cell([dimParagraphs[0]], { widthDxa: COL_50_DXA, compact: true }),
          cell(
            [
              p(payload.checks.dimensionRemarks, {
                size: 15,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthDxa: COL_25_DXA, rowSpan: 3, compact: true }
          ),
        ],
        270
      ),
      row([cell([dimParagraphs[1]], { widthDxa: COL_50_DXA, compact: true })], 270),
      row([cell([dimParagraphs[2]], { widthDxa: COL_50_DXA, compact: true })], 270),
      ...[
        [
          "Paint Thickness",
          payload.checks.paintThicknessObs,
          payload.checks.paintThicknessRemarks,
        ],
        [
          "BOM Verification",
          payload.checks.bomVerificationObs,
          payload.checks.bomVerificationRemarks,
        ],
        [
          "Calibration of Instruments",
          payload.checks.calibrationObs,
          payload.checks.calibrationRemarks,
        ],
        [
          "Door Operation",
          payload.checks.doorOperationObs,
          payload.checks.doorOperationRemarks,
        ],
        [
          "Breaker Operation",
          payload.checks.breakerOperationObs,
          payload.checks.breakerOperationRemarks,
        ],
        ["Metering", payload.checks.meteringObs, payload.checks.meteringRemarks],
        [
          "Interlocks",
          payload.checks.interlocksObs,
          payload.checks.interlocksRemarks,
        ],
        [
          "Power Circuit & Control circuit",
          payload.checks.powerControlCircuitObs,
          payload.checks.powerControlCircuitRemarks,
        ],
        ["Earthing", payload.checks.earthingObs, payload.checks.earthingRemarks],
        [
          "Functional test",
          payload.checks.functionalTestObs,
          payload.checks.functionalTestRemarks,
        ],
      ].map(([desc, obs, rem]) =>
        row(
          [
            cell([p(desc, { size: 15 })], { widthDxa: COL_25_DXA, compact: true }),
            cell([p(obs, { size: 15, align: AlignmentType.CENTER })], {
              widthDxa: COL_50_DXA,
              compact: true,
            }),
            cell([p(rem, { size: 15, align: AlignmentType.CENTER })], {
              widthDxa: COL_25_DXA,
              compact: true,
            }),
          ],
          300
        )
      ),
      row(
        [
          cell([p("MAIN BUSBAR DETAILS", { bold: true, size: 15 })], {
            widthDxa: COL_25_DXA,
            compact: true,
          }),
          cell(busbarParagraphs, { widthDxa: COL_50_DXA, compact: true }),
          cell(
            [
              p(payload.checks.busbarRemarks, {
                size: 15,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthDxa: COL_25_DXA, compact: true }
          ),
        ],
        780
      ),
    ],
  });

  // PAGE 2: Routine Tests (25% / 50% / 75% dividers) & Remarks (25% | 50% | 25%)
  const routineTable = new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [
      RT_COL1_DXA,
      RT_COL2_DXA,
      RT_COL3_DXA,
      RT_COL1_DXA,
      RT_COL2_DXA,
      RT_COL3_DXA,
    ],
    layout: TableLayoutType.FIXED,
    rows: [
      row(
        [
          cell([p("PHASES", { bold: true, size: 16, align: AlignmentType.CENTER })], {
            widthDxa: RT_COL1_DXA,
          }),
          cell(
            [p("READINGS", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthDxa: RT_COL2_DXA }
          ),
          cell(
            [
              p("BEFORE HIGH", {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
              }),
              p("VOLTAGE TEST", {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
              }),
              p("READINGS", {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthDxa: RT_COL3_DXA, rowSpan: ROUTINE_TEST_PHASES.length + 1 }
          ),
          cell([p("PHASES", { bold: true, size: 16, align: AlignmentType.CENTER })], {
            widthDxa: RT_COL1_DXA,
          }),
          cell(
            [p("READINGS", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthDxa: RT_COL2_DXA }
          ),
          cell(
            [
              p("AFTER HIGH", {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
              }),
              p("VOLTAGE TEST", {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
              }),
              p("READINGS", {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthDxa: RT_COL3_DXA, rowSpan: ROUTINE_TEST_PHASES.length + 1 }
          ),
        ],
        420
      ),
      ...ROUTINE_TEST_PHASES.map((phase) =>
        row(
          [
            cell([p(phase, { size: 17, align: AlignmentType.CENTER })], {
              widthDxa: RT_COL1_DXA,
            }),
            cell(
              [
                p(payload.beforeHvReadings[phase] || "", {
                  size: 17,
                  align: AlignmentType.CENTER,
                }),
              ],
              { widthDxa: RT_COL2_DXA }
            ),
            cell([p(phase, { size: 17, align: AlignmentType.CENTER })], {
              widthDxa: RT_COL1_DXA,
            }),
            cell(
              [
                p(payload.afterHvReadings[phase] || "", {
                  size: 17,
                  align: AlignmentType.CENTER,
                }),
              ],
              { widthDxa: RT_COL2_DXA }
            ),
          ],
          400
        )
      ),
    ],
  });

  const remarksTable = new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [COL_25_DXA, COL_50_DXA, COL_25_DXA],
    layout: TableLayoutType.FIXED,
    rows: [
      row(
        [
          cell([p(payload.testRemarksText, { size: 18 })], { columnSpan: 2 }),
          cell(
            [p("Signature", { bold: true, size: 18, align: AlignmentType.CENTER })],
            { widthDxa: COL_25_DXA }
          ),
        ],
        460
      ),
      row(
        [
          cell([p("Tested By", { bold: true, size: 18 })], {
            widthDxa: COL_25_DXA,
          }),
          cell([p(payload.testedBy || "—", { size: 18 })], {
            widthDxa: COL_50_DXA,
          }),
          cell(
            [
              testedSigAsset
                ? new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        type: docxImageType(testedSigAsset.mimeType),
                        data: testedSigAsset.buffer,
                        transformation: fitImageDimensions(
                          testedSigAsset.buffer,
                          100,
                          36
                        ),
                      }),
                    ],
                  })
                : p("", { size: 18 }),
            ],
            { widthDxa: COL_25_DXA }
          ),
        ],
        820
      ),
      row(
        [
          cell([p("Witnessed by", { bold: true, size: 18 })], {
            widthDxa: COL_25_DXA,
          }),
          cell([p(payload.witnessedBy || "—", { size: 18 })], {
            widthDxa: COL_50_DXA,
          }),
          cell(
            [
              witnessedSigAsset
                ? new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        type: docxImageType(witnessedSigAsset.mimeType),
                        data: witnessedSigAsset.buffer,
                        transformation: fitImageDimensions(
                          witnessedSigAsset.buffer,
                          100,
                          36
                        ),
                      }),
                    ],
                  })
                : p("", { size: 18 }),
            ],
            { widthDxa: COL_25_DXA }
          ),
        ],
        820
      ),
      row(
        [
          cell([p("Date", { bold: true, size: 18 })], { widthDxa: COL_25_DXA }),
          cell([p(repDate, { size: 18 })], { widthDxa: COL_50_DXA }),
          cell([p("", { size: 18 })], { widthDxa: COL_25_DXA }),
        ],
        460
      ),
    ],
  });

  function buildPageSection(children: ISectionOptions["children"]): ISectionOptions {
    return {
      properties: {
        verticalAlign: VerticalAlignSection.CENTER,
        page: {
          size: { width: 11906, height: 16838 }, // A4 Portrait
          margin: {
            top: 1320,
            bottom: 860,
            left: 600,
            right: 600,
            header: 360,
            footer: 360,
          },
          borders: {
            pageBorders: {
              display: PageBorderDisplay.ALL_PAGES,
              offsetFrom: PageBorderOffsetFrom.PAGE,
            },
            pageBorderTop: PAGE_BORDER,
            pageBorderRight: PAGE_BORDER,
            pageBorderBottom: PAGE_BORDER,
            pageBorderLeft: PAGE_BORDER,
          },
        },
      },
      headers: {
        default: new Header({
          children: [createHeaderTable()],
        }),
      },
      footers: {
        default: createFooter(),
      },
      children,
    };
  }

  const doc = new Document({
    sections: [
      // Page 1 of 2: General Info + Technical Details + Test Detail + 1. General & Functional Checks
      buildPageSection([
        generalInfoTable,
        p("TECHNICAL DETAILS:", {
          bold: true,
          size: 16,
          spaceBefore: 60,
          spaceAfter: 40,
        }),
        technicalDetailsTable,
        p("", { size: 4, spaceBefore: 10, spaceAfter: 10 }),
        testDetailTable,
        p("1.  GENERAL AND FUNCTIONAL CHECKS", {
          bold: true,
          size: 17,
          underline: true,
          spaceBefore: 70,
          spaceAfter: 50,
        }),
        checksTable,
      ]),

      // Page 2 of 2: 2. Routine Tests + 3. High Voltage Break Down Test + Test Remarks + Company Seal
      buildPageSection([
        p("2.  ROUTINE TESTS;", {
          bold: true,
          size: 20,
          underline: true,
          spaceBefore: 0,
          spaceAfter: 90,
        }),
        routineTable,
        p(`Result: ${payload.routineTestResult}`, {
          size: 18,
          spaceBefore: 90,
          spaceAfter: 120,
        }),
        p("3.  High Voltage Break Down Test:", {
          bold: true,
          size: 20,
          underline: true,
          spaceAfter: 70,
        }),
        p(payload.hvTestDescription, { size: 18, spaceAfter: 70 }),
        p(`RESULT : ${payload.hvTestResult}`, { size: 18, spaceAfter: 120 }),
        p("TEST REMARKS", {
          bold: true,
          size: 20,
          underline: true,
          spaceAfter: 90,
        }),
        remarksTable,
        ...(sealAsset
          ? [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 140, after: 0 },
                children: [
                  new ImageRun({
                    type: docxImageType(sealAsset.mimeType),
                    data: sealAsset.buffer,
                    transformation: fitImageDimensions(
                      sealAsset.buffer,
                      100,
                      100
                    ),
                  }),
                ],
              }),
            ]
          : []),
      ]),
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
