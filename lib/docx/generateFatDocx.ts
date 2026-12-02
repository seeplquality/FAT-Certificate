import fs from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { resolveAssetBuffer } from "../blob";
import { formatDisplayDate } from "../defaults";
import {
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
} from "../types";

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

const CELL_MARGINS = {
  top: 70,
  bottom: 70,
  left: 110,
  right: 110,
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

function p(
  text: string,
  opts: {
    bold?: boolean;
    size?: number; // half-points (e.g. 18 = 9pt)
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
        size: opts.size ?? 18,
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
    widthPct?: number;
    rowSpan?: number;
    columnSpan?: number;
    vAlign?: "top" | "center" | "bottom";
  } = {}
): TableCell {
  return new TableCell({
    width: opts.widthPct
      ? { size: opts.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    rowSpan: opts.rowSpan,
    columnSpan: opts.columnSpan,
    verticalAlign: opts.vAlign ?? "center",
    margins: CELL_MARGINS,
    borders: ALL_BORDERS,
    children,
  });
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

  // Header Table (appears on all pages)
  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cell(
            [
              logoBuffer
                ? new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        type: "jpg",
                        data: logoBuffer,
                        transformation: { width: 52, height: 48 },
                      }),
                    ],
                  })
                : p("SEEPL", { bold: true, align: AlignmentType.CENTER }),
            ],
            { widthPct: 16 }
          ),
          cell(
            [
              p("FACTORY ACCEPTANCE TEST", {
                bold: true,
                size: 26,
                align: AlignmentType.CENTER,
              }),
              p("CERTIFICATE", {
                bold: true,
                size: 26,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthPct: 54 }
          ),
          cell(
            [
              p("DOC NO:", { bold: true, size: 16 }),
              p(payload.docNo, { bold: true, size: 16 }),
              p(`REP.DATE : ${repDate}`, { bold: true, size: 16 }),
              p(`REP.NO:${payload.repNo}`, { bold: true, size: 16 }),
            ],
            { widthPct: 30 }
          ),
        ],
      }),
    ],
  });

  // Footer (appears on all pages)
  const docFooter = new Footer({
    children: [
      new Paragraph({
        spacing: { before: 80, after: 20 },
        children: [
          new TextRun({
            text: settings.footerLine1,
            bold: true,
            size: 14,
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
            size: 14,
            font: "Arial",
          }),
          new TextRun({
            text: settings.footerEmail,
            bold: true,
            size: 14,
            font: "Arial",
            color: "0B4DB8",
            underline: {},
          }),
          new TextRun({
            text: "    Page ",
            size: 14,
            font: "Arial",
            color: "555555",
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            size: 14,
            font: "Arial",
            color: "555555",
          }),
          new TextRun({
            text: " of ",
            size: 14,
            font: "Arial",
            color: "555555",
          }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            size: 14,
            font: "Arial",
            color: "555555",
          }),
        ],
      }),
    ],
  });

  // PAGE 1: General Info, Technical Details, Test Detail
  const generalInfoTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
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
    ].map(
      ([l1, v1, l2, v2]) =>
        new TableRow({
          children: [
            cell([p(l1, { bold: true, size: 17 })], { widthPct: 22 }),
            cell([p(v1, { size: 17 })], { widthPct: 28 }),
            cell([p(l2, { bold: true, size: 17 })], { widthPct: 22 }),
            cell([p(v2, { size: 17 })], { widthPct: 28 }),
          ],
        })
    ),
  });

  const technicalDetailsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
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
    ].map(
      ([l1, v1, l2, v2]) =>
        new TableRow({
          children: [
            cell([p(l1, { size: 17 })], { widthPct: 23 }),
            cell([p(v1, { size: 17 })], { widthPct: 27 }),
            cell([p(l2, { size: 17 })], { widthPct: 23 }),
            cell([p(v2, { size: 17 })], { widthPct: 27 }),
          ],
        })
    ),
  });

  const testDetailTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cell([p("TEST DETAIL", { bold: true, size: 18 })], { columnSpan: 2 }),
        ],
      }),
      ...payload.testDetails.map(
        (item, idx) =>
          new TableRow({
            children: [
              cell([p(String(idx + 1), { size: 17, align: AlignmentType.CENTER })], {
                widthPct: 12,
              }),
              cell([p(item, { size: 18 })], { widthPct: 88 }),
            ],
          })
      ),
    ],
  });

  // PAGE 2: General and Functional Checks
  const checksTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cell(
            [p("Description", { bold: true, size: 18, align: AlignmentType.CENTER })],
            { widthPct: 35 }
          ),
          cell(
            [p("Observation", { bold: true, size: 18, align: AlignmentType.CENTER })],
            { widthPct: 43 }
          ),
          cell(
            [p("Remarks", { bold: true, size: 18, align: AlignmentType.CENTER })],
            { widthPct: 22 }
          ),
        ],
      }),
      new TableRow({
        children: [
          cell([p("Dimension of Panel as per GA drawing", { size: 17 })], {
            widthPct: 35,
            rowSpan: 3,
          }),
          cell(
            [
              p(
                `Height with base : ${payload.checks.dimensionHeightWithBase || "—"}`,
                { size: 17, align: AlignmentType.CENTER }
              ),
            ],
            { widthPct: 43 }
          ),
          cell(
            [
              p(payload.checks.dimensionRemarks, {
                size: 17,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthPct: 22, rowSpan: 3 }
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            [
              p(
                `Width without door : ${payload.checks.dimensionWidthWithoutDoor || "—"}`,
                { size: 17, align: AlignmentType.CENTER }
              ),
            ],
            { widthPct: 43 }
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            [
              p(
                `Depth without door : ${payload.checks.dimensionDepthWithoutDoor || "—"}`,
                { size: 17, align: AlignmentType.CENTER }
              ),
            ],
            { widthPct: 43 }
          ),
        ],
      }),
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
      ].map(
        ([desc, obs, rem]) =>
          new TableRow({
            children: [
              cell([p(desc, { size: 17 })], { widthPct: 35 }),
              cell([p(obs, { size: 17, align: AlignmentType.CENTER })], {
                widthPct: 43,
              }),
              cell([p(rem, { size: 17, align: AlignmentType.CENTER })], {
                widthPct: 22,
              }),
            ],
          })
      ),
      new TableRow({
        children: [
          cell([p("MAIN BUSBAR DETAILS", { bold: true, size: 17 })], {
            widthPct: 35,
          }),
          cell(
            [
              p(`PHASE   : ${payload.checks.busbarPhase}`, { size: 17 }),
              p(`NEUTRAL : ${payload.checks.busbarNeutral}`, { size: 17 }),
              p(`EARTH   : ${payload.checks.busbarEarth}`, { size: 17 }),
            ],
            { widthPct: 43 }
          ),
          cell(
            [
              p(payload.checks.busbarRemarks, {
                size: 17,
                align: AlignmentType.CENTER,
              }),
            ],
            { widthPct: 22 }
          ),
        ],
      }),
    ],
  });

  // PAGE 3: Routine Tests, HV Test, Remarks, Signatures, Seal
  const routineTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cell([p("PHASES", { bold: true, size: 16, align: AlignmentType.CENTER })], {
            widthPct: 12,
          }),
          cell(
            [p("READINGS", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthPct: 20 }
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
            { widthPct: 18, rowSpan: ROUTINE_TEST_PHASES.length + 1 }
          ),
          cell([p("PHASES", { bold: true, size: 16, align: AlignmentType.CENTER })], {
            widthPct: 12,
          }),
          cell(
            [p("READINGS", { bold: true, size: 16, align: AlignmentType.CENTER })],
            { widthPct: 20 }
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
            { widthPct: 18, rowSpan: ROUTINE_TEST_PHASES.length + 1 }
          ),
        ],
      }),
      ...ROUTINE_TEST_PHASES.map(
        (phase) =>
          new TableRow({
            children: [
              cell([p(phase, { size: 17, align: AlignmentType.CENTER })], {
                widthPct: 12,
              }),
              cell(
                [
                  p(payload.beforeHvReadings[phase] || "", {
                    size: 17,
                    align: AlignmentType.CENTER,
                  }),
                ],
                { widthPct: 20 }
              ),
              cell([p(phase, { size: 17, align: AlignmentType.CENTER })], {
                widthPct: 12,
              }),
              cell(
                [
                  p(payload.afterHvReadings[phase] || "", {
                    size: 17,
                    align: AlignmentType.CENTER,
                  }),
                ],
                { widthPct: 20 }
              ),
            ],
          })
      ),
    ],
  });

  const remarksTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cell([p(payload.testRemarksText, { size: 18 })], { columnSpan: 2 }),
          cell(
            [p("Signature", { bold: true, size: 18, align: AlignmentType.CENTER })],
            { widthPct: 30 }
          ),
        ],
      }),
      new TableRow({
        children: [
          cell([p("Tested By", { bold: true, size: 18 })], { widthPct: 22 }),
          cell([p(payload.testedBy || "—", { size: 18 })], { widthPct: 48 }),
          cell(
            [
              testedSigAsset
                ? new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        type: docxImageType(testedSigAsset.mimeType),
                        data: testedSigAsset.buffer,
                        transformation: { width: 110, height: 38 },
                      }),
                    ],
                  })
                : p("", { size: 18 }),
            ],
            { widthPct: 30 }
          ),
        ],
      }),
      new TableRow({
        children: [
          cell([p("Witnessed by", { bold: true, size: 18 })], { widthPct: 22 }),
          cell([p(payload.witnessedBy || "—", { size: 18 })], { widthPct: 48 }),
          cell(
            [
              witnessedSigAsset
                ? new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        type: docxImageType(witnessedSigAsset.mimeType),
                        data: witnessedSigAsset.buffer,
                        transformation: { width: 110, height: 38 },
                      }),
                    ],
                  })
                : p("", { size: 18 }),
            ],
            { widthPct: 30 }
          ),
        ],
      }),
      new TableRow({
        children: [
          cell([p("Date", { bold: true, size: 18 })], { widthPct: 22 }),
          cell([p(repDate, { size: 18 })], { widthPct: 48 }),
          cell([p("", { size: 18 })], { widthPct: 30 }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4 Portrait
            margin: {
              top: 1750,
              bottom: 1150,
              left: 720,
              right: 720,
              header: 420,
              footer: 420,
            },
          },
        },
        headers: {
          default: new Header({
            children: [headerTable, p("", { spaceAfter: 60 })],
          }),
        },
        footers: {
          default: docFooter,
        },
        children: [
          // Page 1
          generalInfoTable,
          p("TECHNICAL DETAILS:", { bold: true, size: 19, spaceBefore: 160, spaceAfter: 80 }),
          technicalDetailsTable,
          p("", { spaceAfter: 60 }),
          testDetailTable,
          new Paragraph({ children: [new PageBreak()] }),

          // Page 2
          p("1.  GENERAL AND FUNCTIONAL CHECKS", {
            bold: true,
            size: 20,
            underline: true,
            spaceBefore: 60,
            spaceAfter: 160,
          }),
          checksTable,
          new Paragraph({ children: [new PageBreak()] }),

          // Page 3
          p("2.  ROUTINE TESTS;", {
            bold: true,
            size: 20,
            underline: true,
            spaceBefore: 60,
            spaceAfter: 120,
          }),
          routineTable,
          p(`Result: ${payload.routineTestResult}`, {
            size: 18,
            spaceBefore: 140,
            spaceAfter: 180,
          }),
          p("3.  High Voltage Break Down Test:", {
            bold: true,
            size: 20,
            underline: true,
            spaceAfter: 100,
          }),
          p(payload.hvTestDescription, { size: 18, spaceAfter: 100 }),
          p(`RESULT : ${payload.hvTestResult}`, { size: 18, spaceAfter: 180 }),
          p("TEST REMARKS", {
            bold: true,
            size: 20,
            underline: true,
            spaceAfter: 120,
          }),
          remarksTable,
          ...(sealAsset
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 220, after: 0 },
                  children: [
                    new ImageRun({
                      type: docxImageType(sealAsset.mimeType),
                      data: sealAsset.buffer,
                      transformation: { width: 105, height: 105 },
                    }),
                  ],
                }),
              ]
            : []),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
