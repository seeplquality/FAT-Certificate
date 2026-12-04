import {
  CompanySettings,
  FatCertificatePayload,
  IncomerEntry,
  ROUTINE_TEST_PHASES,
  RoutineTestPhase,
} from "./types";

export const DEFAULT_TESTED_SIGNATURE_ID = "default-tested-balaji";
export const DEFAULT_WITNESSED_SIGNATURE_ID = "default-witnessed-palani";
export const DEFAULT_COMPANY_SEAL_ID = "default-seepl-seal";

/**
 * Resolves an asset reference (built-in default ID, inline data URL, or stored asset ID)
 * into a direct browser-loadable image URL.
 */
export function resolveAssetImageUrl(
  assetIdOrDataUrl: string | null | undefined
): string | null {
  if (!assetIdOrDataUrl) return null;
  if (assetIdOrDataUrl.startsWith("data:image/")) return assetIdOrDataUrl;
  if (assetIdOrDataUrl === DEFAULT_TESTED_SIGNATURE_ID) {
    return "/images/defaults/tested-balaji.png";
  }
  if (assetIdOrDataUrl === DEFAULT_WITNESSED_SIGNATURE_ID) {
    return "/images/defaults/witnessed-palani.png";
  }
  if (assetIdOrDataUrl === DEFAULT_COMPANY_SEAL_ID) {
    return "/images/defaults/seepl-seal.png";
  }
  return `/api/assets/${assetIdOrDataUrl}`;
}

export const STANDARD_COMPANY_SETTINGS: Omit<CompanySettings, "updatedAt"> = {
  id: "default",
  companyName: "Saravanan Electricals & Engineering Pvt. Ltd.",
  manufacturerName: "M/s. SARAVANAN ELECTRICALS & ENGINEERING PVT LTD.",
  docNo: "SEEPL/FAT/QC/01/26-27",
  qualityAssurancePlan: "SEEPL/QC/QAP/01",
  footerLine1:
    "SARAVANAN ELECTRICALS ENGINEERING PVT LTD., (ESA GRADE GOVERNMENT LICENCED CONTRACTORS ESA 490)",
  footerLine2: "CHETTIPEEDU INDUSTRIAL ESTATE, SRIPERUBUDUR -602105",
  footerEmail: "info@seepl.in",
  defaultTestedBy: "Mr. BALAJI.G",
  defaultWitnessedBy: "Mr. PALANI.A",
  defaultTestedSignatureId: DEFAULT_TESTED_SIGNATURE_ID,
  defaultWitnessedSignatureId: DEFAULT_WITNESSED_SIGNATURE_ID,
  defaultCompanySealId: DEFAULT_COMPANY_SEAL_ID,
  updatedBy: null,
};

export const DROPDOWN_OPTIONS = {
  panelStandard: ["IEC-60439", "IEC-61439"],
  panelType: ["Fixed Type", "Modules Type"],
  ratedVoltage: ["415V AC", "440V AC", "230V AC", "690V AC"],
  ratedFrequency: ["50 Hz", "60 Hz"],
  degreeOfProtection: ["IP-42", "IP-44", "IP-52", "IP-56"],
  panelApplication: ["INDOOR", "OUTDOOR"],
  mountingType: ["Floor Mounted", "Wall Mounted"],
  busbarMaterial: ["Copper", "Aluminum"],
  system: ["TP+50%N(3PH4W)", "TP+100%N(3PH4W)", "TP+200%N(3PH4W)"],
  incomerLabel: [
    "INCOMER-1",
    "INCOMER-2",
    "INCOMER-3",
    "INCOMER-4",
    "EB INCOMER-1",
    "EB INCOMER-2",
    "DG INCOMER-1",
    "DG INCOMER-2",
    "BUSBAR-1",
    "BUSBAR-2",
    "SOLAR INCOMER-1",
    "SOLAR INCOMER-2",
  ],
  cableEntry: ["Top", "Bottom"],
  auxiliarySupply: ["230V AC", "110V AC", "24V DC"],
  controlSupply: ["230V AC", "110V AC", "24V DC"],
  enclosureMaterial: ["CRCA Steel", "SS 304", "SS 316", "GI Sheet"],
  sheetThickness: [
    "1.6 mm",
    "2.0 mm",
    "3.0 mm",
    "1.6 mm / 2.0 mm",
    "1.6mm / 2.0 mm / 3.0 mm",
  ],
  surfaceTreatment: ["9 Tank Process"],
  paintType: ["Epoxy Powder Coating", "Polyester Powder Coating"],
  paintShade: ["RAL 7032 SIEMENS GRAY", "RAL 7035 LIGHT GRAY"],
  meteringObs: ["Functional", "Not Applicable"],
  interlocksObs: ["Functional", "Not Applicable"],
  remarksOptions: ["OK", "Not Applicable", "Rectified & OK"],
};

export const STANDARD_TEST_DETAILS: string[] = [
  "Visual Inspection",
  "Dimensional verification",
  "Insulation resistance test",
  "High Voltage with stand test",
  "Function test",
];

export function createDefaultRoutineReadings(): Record<RoutineTestPhase, string> {
  const readings = {} as Record<RoutineTestPhase, string>;
  for (const phase of ROUTINE_TEST_PHASES) {
    readings[phase] = ">200 MΩ";
  }
  return readings;
}

export const STANDARD_FIELD_DEFAULTS = {
  docNo: "SEEPL/FAT/QC/01/26-27",
  manufacturer: "M/s. SARAVANAN ELECTRICALS & ENGINEERING PVT LTD.",
  qualityAssurancePlan: "SEEPL/QC/QAP/01",
  panelStandard: "IEC-60439",
  panelType: "Fixed Type",
  ratedVoltage: "415V AC",
  ratedFrequency: "50 Hz",
  degreeOfProtection: "IP-42",
  panelApplication: "INDOOR",
  mountingType: "Floor Mounted",
  busbarMaterial: "Copper",
  system: "TP+50%N(3PH4W)",
  incomerLabel: "INCOMER-1",
  incomerDescription: "",
  cableEntry: "Top",
  auxiliarySupply: "230V AC",
  controlSupply: "230V AC",
  enclosureMaterial: "CRCA Steel",
  sheetThickness: "1.6 mm",
  surfaceTreatment: "9 Tank Process",
  paintType: "Epoxy Powder Coating",
  paintShade: "RAL 7032 SIEMENS GRAY",
  checks: {
    dimensionHeightWithBase: "",
    dimensionWidthWithoutDoor: "",
    dimensionDepthWithoutDoor: "",
    dimensionRemarks: "OK",
    paintThicknessObs: "60–110 microns",
    paintThicknessRemarks: "OK",
    bomVerificationObs: "As per drawing",
    bomVerificationRemarks: "OK",
    calibrationObs: "Valid",
    calibrationRemarks: "OK",
    doorOperationObs: "Smooth",
    doorOperationRemarks: "OK",
    breakerOperationObs: "Functional",
    breakerOperationRemarks: "OK",
    meteringObs: "Functional",
    meteringRemarks: "OK",
    interlocksObs: "Functional",
    interlocksRemarks: "OK",
    powerControlCircuitObs: "As per schematic",
    powerControlCircuitRemarks: "OK",
    earthingObs: "Proper",
    earthingRemarks: "OK",
    functionalTestObs: "Functional",
    functionalTestRemarks: "OK",
    busbarPhase: "CU.1RX125X10mm",
    busbarNeutral: "CU.1Rx125X06mm",
    busbarEarth: "CU.1Rx50X06mm",
    busbarRemarks: "OK",
  },
  routineTestResult: "Satisfactory",
  hvTestDescription:
    "High voltage of 2.5kV applied between Phase to Earth terminal for 1 minute. And the Leakage current found OK.",
  hvTestResult: "SATISFACTORY",
  testRemarksText: "The entire above tests are satisfactory.",
};

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/**
 * Normalizes a SEEPL Work Order number into its meaningful identifier for REP.NO.
 * Example:
 * - "SEEPL/137/26-27" -> "137/26-27"
 * - "SEEPL-137/26-27" -> "137/26-27"
 * - "SEEPL140/26-27"  -> "140/26-27"
 * - "SEEPL/WI01/01/26-27" -> "WI01/01/26-27"
 * - "156-1A" -> "156-1A"
 */
export function normalizeWorkOrderIdentifier(woNo: string): string {
  const cleaned = woNo.trim().replace(/\s+/g, "").toUpperCase();
  if (!cleaned) return "";
  return cleaned.replace(/^SEEPL[\/\-]?/, "");
}

/**
 * Generates REP.NO in the format YYYYMM + normalized Work Order Number.
 * Example: date="2026-12-02", wo="SEEPL/137/26-27" -> "202612137/26-27"
 */
export function generateRepNo(isoDate: string, woNo: string): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  const yyyymm = dateMatch
    ? `${dateMatch[1]}${dateMatch[2]}`
    : (() => {
        const now = new Date();
        return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
      })();
  const woPart = normalizeWorkOrderIdentifier(woNo);
  return woPart ? `${yyyymm}${woPart}` : yyyymm;
}

export function suggestUniqueRepNo(baseRepNo: string, existingRepNos: string[]): string {
  const normalizedExisting = new Set(
    existingRepNos.map((r) => r.trim().toUpperCase())
  );
  if (!normalizedExisting.has(baseRepNo.trim().toUpperCase())) {
    return baseRepNo;
  }
  const suffixes = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const letter of suffixes) {
    const candidate = `${baseRepNo}-${letter}`;
    if (!normalizedExisting.has(candidate.toUpperCase())) {
      return candidate;
    }
  }
  let counter = 1;
  while (normalizedExisting.has(`${baseRepNo}-${counter}`.toUpperCase())) {
    counter++;
  }
  return `${baseRepNo}-${counter}`;
}

function sanitizeFileSegment(val: string | null | undefined): string {
  if (!val) return "";
  return val
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Formats certificate download/archive filenames as:
 * `SEEPL_FAT_<repNoOrWorkOrder>_<panelName>[_R<rev>].<ext>`
 * Spaces inside panel names are converted cleanly to `_`.
 */
export function buildCertificateFileName(input: {
  repNo?: string | null;
  workOrderNo?: string | null;
  panelDescription?: string | null;
  ext: "pdf" | "docx";
  revision?: string | number | null;
  fallbackId?: string | null;
}): string {
  const woPart =
    sanitizeFileSegment(input.repNo) ||
    sanitizeFileSegment(input.workOrderNo) ||
    sanitizeFileSegment(input.fallbackId) ||
    "Draft";
  const panelPart = sanitizeFileSegment(input.panelDescription);
  const revPart =
    input.revision !== undefined &&
    input.revision !== null &&
    String(input.revision).trim()
      ? `_R${String(input.revision).trim().replace(/^R/i, "")}`
      : "";
  const base = panelPart
    ? `SEEPL_FAT_${woPart}_${panelPart}`
    : `SEEPL_FAT_${woPart}`;
  return `${base}${revPart}.${input.ext}`;
}

export function createDefaultPayload(
  settings?: Partial<CompanySettings>
): FatCertificatePayload {
  const today = getTodayIsoDate();
  return {
    docNo: settings?.docNo || STANDARD_FIELD_DEFAULTS.docNo,
    repNo: generateRepNo(today, ""),
    certificateDate: today,
    workOrderNo: "",
    panelDescription: "",
    quantity: "01",
    client: "",
    project: "",
    manufacturer:
      settings?.manufacturerName || STANDARD_FIELD_DEFAULTS.manufacturer,
    qualityAssurancePlan:
      settings?.qualityAssurancePlan ||
      STANDARD_FIELD_DEFAULTS.qualityAssurancePlan,
    panelStandard: STANDARD_FIELD_DEFAULTS.panelStandard,
    panelType: STANDARD_FIELD_DEFAULTS.panelType,
    ratedVoltage: STANDARD_FIELD_DEFAULTS.ratedVoltage,
    ratedFrequency: STANDARD_FIELD_DEFAULTS.ratedFrequency,
    degreeOfProtection: STANDARD_FIELD_DEFAULTS.degreeOfProtection,
    panelApplication: STANDARD_FIELD_DEFAULTS.panelApplication,
    mountingType: STANDARD_FIELD_DEFAULTS.mountingType,
    busbarMaterial: STANDARD_FIELD_DEFAULTS.busbarMaterial,
    system: STANDARD_FIELD_DEFAULTS.system,
    incomerLabel: STANDARD_FIELD_DEFAULTS.incomerLabel,
    incomerDescription: STANDARD_FIELD_DEFAULTS.incomerDescription,
    incomers: [
      {
        label: STANDARD_FIELD_DEFAULTS.incomerLabel,
        description: STANDARD_FIELD_DEFAULTS.incomerDescription,
      },
    ],
    cableEntry: STANDARD_FIELD_DEFAULTS.cableEntry,
    auxiliarySupply: STANDARD_FIELD_DEFAULTS.auxiliarySupply,
    controlSupply: STANDARD_FIELD_DEFAULTS.controlSupply,
    enclosureMaterial: STANDARD_FIELD_DEFAULTS.enclosureMaterial,
    sheetThickness: STANDARD_FIELD_DEFAULTS.sheetThickness,
    surfaceTreatment: STANDARD_FIELD_DEFAULTS.surfaceTreatment,
    paintType: STANDARD_FIELD_DEFAULTS.paintType,
    paintShade: STANDARD_FIELD_DEFAULTS.paintShade,
    testDetails: [...STANDARD_TEST_DETAILS],
    checks: { ...STANDARD_FIELD_DEFAULTS.checks },
    beforeHvReadings: createDefaultRoutineReadings(),
    afterHvReadings: createDefaultRoutineReadings(),
    routineTestResult: STANDARD_FIELD_DEFAULTS.routineTestResult,
    hvTestDescription: STANDARD_FIELD_DEFAULTS.hvTestDescription,
    hvTestResult: STANDARD_FIELD_DEFAULTS.hvTestResult,
    testRemarksText: STANDARD_FIELD_DEFAULTS.testRemarksText,
    testedBy:
      settings?.defaultTestedBy || STANDARD_COMPANY_SETTINGS.defaultTestedBy,
    witnessedBy:
      settings?.defaultWitnessedBy ||
      STANDARD_COMPANY_SETTINGS.defaultWitnessedBy,
    testedBySignatureId:
      settings?.defaultTestedSignatureId || DEFAULT_TESTED_SIGNATURE_ID,
    witnessedBySignatureId:
      settings?.defaultWitnessedSignatureId || DEFAULT_WITNESSED_SIGNATURE_ID,
    companySealId: settings?.defaultCompanySealId || DEFAULT_COMPANY_SEAL_ID,
  };
}

/**
 * Returns the normalized list of incomers/feeders, staying backward compatible
 * with legacy single-incomer certificates that lack `payload.incomers`.
 */
export function getNormalizedIncomers(
  payload: Pick<
    FatCertificatePayload,
    "incomerLabel" | "incomerDescription" | "incomers"
  >
): IncomerEntry[] {
  if (Array.isArray(payload.incomers) && payload.incomers.length > 0) {
    return payload.incomers.map((item, idx) => ({
      label:
        (item.label || "").trim() ||
        (idx === 0 ? payload.incomerLabel : "") ||
        `INCOMER-${idx + 1}`,
      description:
        item.description ||
        (idx === 0 && payload.incomers!.length === 1
          ? payload.incomerDescription || ""
          : ""),
    }));
  }
  return [
    {
      label: payload.incomerLabel || STANDARD_FIELD_DEFAULTS.incomerLabel,
      description: payload.incomerDescription || "",
    },
  ];
}

/**
 * Builds the 4-column TECHNICAL DETAILS rows ([leftLabel, leftVal, rightLabel, rightVal]),
 * expanding cleanly when multiple incomers are present.
 */
export function buildTechnicalDetailRows(
  payload: FatCertificatePayload
): Array<[string, string, string, string]> {
  const leftPairs: Array<[string, string]> = [
    ["Panel Standard", payload.panelStandard],
    ["Panel Type", payload.panelType],
    ["Rated Voltage", payload.ratedVoltage],
    ["Rated Frequency", payload.ratedFrequency],
    ["Degree of Protection", payload.degreeOfProtection],
    ["Panel Application", payload.panelApplication],
    ["Mounting Type", payload.mountingType],
    ["Busbar Material", payload.busbarMaterial],
    ["System", payload.system],
  ];

  const incomers = getNormalizedIncomers(payload);
  const rightPairs: Array<[string, string]> = [
    ...incomers.map(
      (inc, idx): [string, string] => [
        inc.label || `INCOMER-${idx + 1}`,
        inc.description || "—",
      ]
    ),
    ["Cable Entry", payload.cableEntry],
    ["Auxiliary Supply", payload.auxiliarySupply],
    ["Control Supply", payload.controlSupply],
    ["Enclosure Material", payload.enclosureMaterial],
    ["Sheet Thickness", payload.sheetThickness],
    ["Surface Treatment", payload.surfaceTreatment],
    ["Paint Type", payload.paintType],
    ["Paint Shade", payload.paintShade],
  ];

  const rowCount = Math.max(leftPairs.length, rightPairs.length);
  const rows: Array<[string, string, string, string]> = [];
  for (let i = 0; i < rowCount; i++) {
    const [l1, v1] = leftPairs[i] ?? ["", ""];
    const [l2, v2] = rightPairs[i] ?? ["", ""];
    rows.push([l1, v1, l2, v2]);
  }
  return rows;
}
