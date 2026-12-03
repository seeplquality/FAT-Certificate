export type UserRole = "ADMIN" | "ENGINEER" | "VIEWER";

export interface AppUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export type AssetKind = "TESTED_SIGNATURE" | "WITNESSED_SIGNATURE" | "COMPANY_SEAL" | "LOGO";

export interface StoredAsset {
  id: string;
  kind: AssetKind;
  label: string;
  personName?: string | null;
  mimeType: string;
  fileName: string;
  byteSize: number;
  blobUrl?: string | null;
  isDefault: boolean;
  uploadedBy?: string | null;
  createdAt: string;
}

export interface CompanySettings {
  id: string;
  companyName: string;
  manufacturerName: string;
  docNo: string;
  qualityAssurancePlan: string;
  footerLine1: string;
  footerLine2: string;
  footerEmail: string;
  defaultTestedBy: string;
  defaultWitnessedBy: string;
  defaultTestedSignatureId: string | null;
  defaultWitnessedSignatureId: string | null;
  defaultCompanySealId: string | null;
  updatedBy?: string | null;
  updatedAt: string;
}

export const ROUTINE_TEST_PHASES = [
  "R-Y",
  "R-B",
  "R-N",
  "Y-B",
  "B-N",
  "Y-N",
  "E-R",
  "E-Y",
  "E-B",
  "E-N",
] as const;

export type RoutineTestPhase = (typeof ROUTINE_TEST_PHASES)[number];

export interface GeneralFunctionalChecks {
  dimensionHeightWithBase: string;
  dimensionWidthWithoutDoor: string;
  dimensionDepthWithoutDoor: string;
  dimensionRemarks: string;
  paintThicknessObs: string;
  paintThicknessRemarks: string;
  bomVerificationObs: string;
  bomVerificationRemarks: string;
  calibrationObs: string;
  calibrationRemarks: string;
  doorOperationObs: string;
  doorOperationRemarks: string;
  breakerOperationObs: string;
  breakerOperationRemarks: string;
  meteringObs: string;
  meteringRemarks: string;
  interlocksObs: string;
  interlocksRemarks: string;
  powerControlCircuitObs: string;
  powerControlCircuitRemarks: string;
  earthingObs: string;
  earthingRemarks: string;
  functionalTestObs: string;
  functionalTestRemarks: string;
  busbarPhase: string;
  busbarNeutral: string;
  busbarEarth: string;
  busbarRemarks: string;
}

export interface IncomerEntry {
  label: string;
  description: string;
}

export interface FatCertificatePayload {
  // Header & General Info (Page 1)
  docNo: string;
  repNo: string;
  certificateDate: string; // YYYY-MM-DD
  workOrderNo: string;
  panelDescription: string;
  quantity: string;
  client: string;
  project: string;
  manufacturer: string;
  qualityAssurancePlan: string;

  // Technical Details Left Column (Page 1)
  panelStandard: string;
  panelType: string;
  ratedVoltage: string;
  ratedFrequency: string;
  degreeOfProtection: string;
  panelApplication: string;
  mountingType: string;
  busbarMaterial: string;
  system: string;

  // Technical Details Right Column (Page 1)
  incomerLabel: string;
  incomerDescription: string;
  incomers?: IncomerEntry[];
  cableEntry: string;
  auxiliarySupply: string;
  controlSupply: string;
  enclosureMaterial: string;
  sheetThickness: string;
  surfaceTreatment: string;
  paintType: string;
  paintShade: string;

  // Standard Test Detail List (Page 1)
  testDetails: string[];

  // Page 2: General & Functional Checks + Main Busbar Details
  checks: GeneralFunctionalChecks;

  // Page 3: Routine Tests, HV Test, Remarks & Signatures
  beforeHvReadings: Record<RoutineTestPhase, string>;
  afterHvReadings: Record<RoutineTestPhase, string>;
  routineTestResult: string;
  hvTestDescription: string;
  hvTestResult: string;
  testRemarksText: string;
  testedBy: string;
  witnessedBy: string;
  testedBySignatureId: string | null;
  witnessedBySignatureId: string | null;
  companySealId: string | null;
}

export type CertificateStatus = "DRAFT" | "FINALIZED";

export interface CertificateRecord {
  id: string;
  status: CertificateStatus;
  currentRevision: number;
  docNo: string;
  repNo: string;
  repDate: string; // DD.MM.YYYY
  workOrderNo: string;
  panelDescription: string;
  quantity: string;
  client: string;
  project: string;
  certificateDate: string; // YYYY-MM-DD
  payload: FatCertificatePayload;
  testedSignatureId: string | null;
  witnessedSignatureId: string | null;
  companySealId: string | null;
  driveFileId?: string | null;
  drivePdfUrl?: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  finalizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CertificateRevisionRecord {
  id: string;
  certificateId: string;
  revisionNumber: number;
  status: CertificateStatus;
  repNo: string;
  workOrderNo: string;
  changeNote: string;
  payload: FatCertificatePayload;
  driveFileId?: string | null;
  drivePdfUrl?: string | null;
  revisedBy: string | null;
  createdAt: string;
}

export interface WorkOrderRow {
  rowIndex: number;
  sheetDate: string;
  workOrderNo: string;
  normalizedWorkOrderNo: string;
  project: string;
  client: string;
  panelDescription: string;
  quantity: string;
  hasMissingFields: boolean;
  warnings: string[];
}

export interface WorkOrderGroup {
  workOrderNo: string;
  normalizedWorkOrderNo: string;
  sheetDate: string;
  project: string;
  client: string;
  panels: WorkOrderRow[];
  hasDuplicates: boolean;
  warnings: string[];
}

export interface SheetsSyncResult {
  source: "GOOGLE_SHEETS_LIVE" | "EXCEL_UPLOAD" | "OFFLINE_SNAPSHOT" | "ERROR";
  spreadsheetId: string;
  worksheetTitle: string;
  worksheetGid: string;
  detectedHeaders: {
    dateColumn: string | null;
    workOrderColumn: string | null;
    panelColumn: string | null;
    clientColumn: string | null;
    projectColumn: string | null;
    quantityColumn: string | null;
  };
  totalRawRows: number;
  totalPanels: number;
  totalWorkOrders: number;
  duplicateWorkOrders: string[];
  warnings: string[];
  fetchedAt: string;
  workOrders: WorkOrderGroup[];
}
