import { z } from "zod";
import { getNormalizedIncomers } from "./defaults";
import { FatCertificatePayload, ROUTINE_TEST_PHASES } from "./types";

const phaseReadingSchema = z.object(
  Object.fromEntries(
    ROUTINE_TEST_PHASES.map((p) => [p, z.string()])
  ) as Record<(typeof ROUTINE_TEST_PHASES)[number], z.ZodString>
);

export const certificatePayloadSchema = z.object({
  docNo: z.string().trim().min(1, "Document No. is required"),
  repNo: z.string().trim(),
  certificateDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Certificate Date must be in YYYY-MM-DD format"),
  workOrderNo: z.string().trim(),
  panelDescription: z.string().trim(),
  quantity: z.string().trim(),
  client: z.string().trim(),
  project: z.string().trim(),
  manufacturer: z.string().trim(),
  qualityAssurancePlan: z.string().trim(),

  panelStandard: z.string().trim(),
  panelType: z.string().trim(),
  ratedVoltage: z.string().trim(),
  ratedFrequency: z.string().trim(),
  degreeOfProtection: z.string().trim(),
  panelApplication: z.string().trim(),
  mountingType: z.string().trim(),
  busbarMaterial: z.string().trim(),
  system: z.string().trim(),

  incomerLabel: z.string().trim(),
  incomerDescription: z.string().trim(),
  incomers: z
    .array(
      z.object({
        label: z.string().trim(),
        description: z.string().trim(),
      })
    )
    .optional(),
  cableEntry: z.string().trim(),
  auxiliarySupply: z.string().trim(),
  controlSupply: z.string().trim(),
  enclosureMaterial: z.string().trim(),
  sheetThickness: z.string().trim(),
  surfaceTreatment: z.string().trim(),
  paintType: z.string().trim(),
  paintShade: z.string().trim(),

  testDetails: z.array(z.string()).min(1),
  checks: z.object({
    dimensionHeightWithBase: z.string(),
    dimensionWidthWithoutDoor: z.string(),
    dimensionDepthWithoutDoor: z.string(),
    dimensionRemarks: z.string(),
    paintThicknessObs: z.string(),
    paintThicknessRemarks: z.string(),
    bomVerificationObs: z.string(),
    bomVerificationRemarks: z.string(),
    calibrationObs: z.string(),
    calibrationRemarks: z.string(),
    doorOperationObs: z.string(),
    doorOperationRemarks: z.string(),
    breakerOperationObs: z.string(),
    breakerOperationRemarks: z.string(),
    meteringObs: z.string(),
    meteringRemarks: z.string(),
    interlocksObs: z.string(),
    interlocksRemarks: z.string(),
    powerControlCircuitObs: z.string(),
    powerControlCircuitRemarks: z.string(),
    earthingObs: z.string(),
    earthingRemarks: z.string(),
    functionalTestObs: z.string(),
    functionalTestRemarks: z.string(),
    busbarPhase: z.string(),
    busbarNeutral: z.string(),
    busbarEarth: z.string(),
    busbarRemarks: z.string(),
  }),

  beforeHvReadings: phaseReadingSchema,
  afterHvReadings: phaseReadingSchema,
  routineTestResult: z.string(),
  hvTestDescription: z.string(),
  hvTestResult: z.string(),
  testRemarksText: z.string(),
  testedBy: z.string(),
  witnessedBy: z.string(),
  testedBySignatureId: z.string().nullable(),
  witnessedBySignatureId: z.string().nullable(),
  companySealId: z.string().nullable(),
});

export interface ValidationIssue {
  field: string;
  step: 1 | 2 | 3;
  message: string;
}

/**
 * Strict validation required before FINALIZING / generating official PDF.
 * Drafts can be saved with incomplete fields.
 */
export function validateForFinalization(
  payload: FatCertificatePayload
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!payload.workOrderNo.trim()) {
    issues.push({
      field: "workOrderNo",
      step: 1,
      message: "SEEPL Work Order Number (SEEPL.WO.NO) is required.",
    });
  }
  if (!payload.repNo.trim()) {
    issues.push({
      field: "repNo",
      step: 1,
      message: "Report Number (REP.NO) is required.",
    });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.certificateDate)) {
    issues.push({
      field: "certificateDate",
      step: 1,
      message: "A valid Certificate Date is required.",
    });
  }
  if (!payload.panelDescription.trim()) {
    issues.push({
      field: "panelDescription",
      step: 1,
      message: "Panel Description is required.",
    });
  }
  if (!payload.quantity.trim()) {
    issues.push({
      field: "quantity",
      step: 1,
      message: "Quantity is required.",
    });
  }
  if (!payload.client.trim()) {
    issues.push({
      field: "client",
      step: 1,
      message: "Client Name is required.",
    });
  }
  if (!payload.project.trim()) {
    issues.push({
      field: "project",
      step: 1,
      message: "Project Name is required.",
    });
  }
  const incomers = getNormalizedIncomers(payload);
  incomers.forEach((inc, idx) => {
    if (!inc.description.trim()) {
      issues.push({
        field: idx === 0 ? "incomerDescription" : `incomers.${idx}.description`,
        step: 1,
        message: `${inc.label || `Incomer ${idx + 1}`} rating/equipment description is required.`,
      });
    }
  });

  // Step 2 required dimensions & busbar
  if (!payload.checks.dimensionHeightWithBase.trim()) {
    issues.push({
      field: "checks.dimensionHeightWithBase",
      step: 2,
      message: "Panel Height with base is required.",
    });
  }
  if (!payload.checks.dimensionWidthWithoutDoor.trim()) {
    issues.push({
      field: "checks.dimensionWidthWithoutDoor",
      step: 2,
      message: "Panel Width without door is required.",
    });
  }
  if (!payload.checks.dimensionDepthWithoutDoor.trim()) {
    issues.push({
      field: "checks.dimensionDepthWithoutDoor",
      step: 2,
      message: "Panel Depth without door is required.",
    });
  }
  if (!payload.checks.busbarPhase.trim() || !payload.checks.busbarNeutral.trim() || !payload.checks.busbarEarth.trim()) {
    issues.push({
      field: "checks.busbarPhase",
      step: 2,
      message: "Main Busbar details (Phase, Neutral, Earth) are required.",
    });
  }

  // Step 3 required routine readings and test personnel
  for (const phase of ROUTINE_TEST_PHASES) {
    if (!payload.beforeHvReadings[phase]?.trim()) {
      issues.push({
        field: `beforeHvReadings.${phase}`,
        step: 3,
        message: `Before HV reading for ${phase} is required.`,
      });
      break;
    }
  }
  for (const phase of ROUTINE_TEST_PHASES) {
    if (!payload.afterHvReadings[phase]?.trim()) {
      issues.push({
        field: `afterHvReadings.${phase}`,
        step: 3,
        message: `After HV reading for ${phase} is required.`,
      });
      break;
    }
  }
  if (!payload.testedBy.trim()) {
    issues.push({
      field: "testedBy",
      step: 3,
      message: "Tested By name is required.",
    });
  }
  if (!payload.witnessedBy.trim()) {
    issues.push({
      field: "witnessedBy",
      step: 3,
      message: "Witnessed By name is required.",
    });
  }

  return issues;
}
