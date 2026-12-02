"use client";

import React from "react";
import { formatDisplayDate, resolveAssetImageUrl } from "@/lib/defaults";
import {
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
} from "@/lib/types";

interface CertificatePreviewProps {
  payload: FatCertificatePayload;
  settings: CompanySettings;
  compact?: boolean;
  activePage?: 1 | 2 | 3 | "ALL";
}

function PageChrome({
  payload,
  settings,
  pageNumber,
  totalPages,
  children,
}: {
  payload: FatCertificatePayload;
  settings: CompanySettings;
  pageNumber: number;
  totalPages: number;
  children: React.ReactNode;
}) {
  const repDate = formatDisplayDate(payload.certificateDate);

  return (
    <div className="bg-white border border-slate-300 shadow-sm mx-auto w-full max-w-[794px] aspect-[210/297] p-4 sm:p-6 flex flex-col text-[#111] select-text">
      {/* Outer Black Frame matching original SEEPL Word document */}
      <div className="border border-black flex-1 flex flex-col justify-between p-3 sm:p-4">
        {/* Header Table — column boundaries align with content tables */}
        <div className="grid grid-cols-[22%_48%_30%] border border-black shrink-0">
          <div className="border-r border-black p-1.5 flex items-center justify-center">
            <img
              src="/images/seepl-logo.jpg"
              alt="SEEPL Logo"
              className="h-11 w-11 object-contain"
            />
          </div>
          <div className="border-r border-black p-1.5 flex items-center justify-center text-center">
            <div className="font-bold text-xs sm:text-sm leading-snug tracking-tight uppercase">
              FACTORY ACCEPTANCE TEST
              <br />
              CERTIFICATE
            </div>
          </div>
          <div className="p-1.5 text-[9px] sm:text-[10px] font-bold leading-tight flex flex-col justify-center gap-0.5 break-all">
            <div>DOC NO:</div>
            <div>{payload.docNo}</div>
            <div>REP.DATE : {repDate}</div>
            <div>REP.NO:{payload.repNo}</div>
          </div>
        </div>

        {/* Page Body — any remaining page space centers content vertically */}
        <div className="flex-1 flex flex-col justify-center py-2">
          {children}
        </div>

        {/* Footer */}
        <div className="pt-1.5 text-[8.5px] sm:text-[9px] font-bold leading-snug flex items-end justify-between gap-2 shrink-0">
          <div>
            <div>{settings.footerLine1}</div>
            <div>
              {settings.footerLine2} Email ID:{" "}
              <span className="text-blue-700 underline">{settings.footerEmail}</span>
            </div>
          </div>
          <div className="text-[8px] font-normal text-slate-600 shrink-0">
            Page {pageNumber} of {totalPages}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CertificatePreview({
  payload,
  settings,
  compact = false,
  activePage = "ALL",
}: CertificatePreviewProps) {
  const repDate = formatDisplayDate(payload.certificateDate);
  const sealId = payload.companySealId || settings.defaultCompanySealId;

  return (
    <div className={`space-y-6 ${compact ? "text-[10px]" : ""}`}>
      {/* PAGE 1 */}
      {(activePage === "ALL" || activePage === 1) && (
      <PageChrome payload={payload} settings={settings} pageNumber={1} totalPages={3}>
        {/* General Information Table */}
        <table className="w-full border-collapse border border-black text-[9.5px] sm:text-[10.5px]">
          <tbody>
            <tr>
              <td className="border border-black p-1.5 font-bold w-[22%]">
                PANEL DESCRIPTION
              </td>
              <td className="border border-black p-1.5 w-[28%]">
                {payload.panelDescription || "—"}
              </td>
              <td className="border border-black p-1.5 font-bold w-[22%]">
                QUANTITY
              </td>
              <td className="border border-black p-1.5 w-[28%]">
                {payload.quantity || "—"}
              </td>
            </tr>
            <tr>
              <td className="border border-black p-1.5 font-bold">CLIENT</td>
              <td className="border border-black p-1.5">{payload.client || "—"}</td>
              <td className="border border-black p-1.5 font-bold">PROJECT</td>
              <td className="border border-black p-1.5">{payload.project || "—"}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5 font-bold">MANUFACTURER</td>
              <td className="border border-black p-1.5">{payload.manufacturer}</td>
              <td className="border border-black p-1.5 font-bold">
                QUALITY ASSURANCE PLAN
              </td>
              <td className="border border-black p-1.5">
                {payload.qualityAssurancePlan}
              </td>
            </tr>
            <tr>
              <td className="border border-black p-1.5 font-bold">SEEPL.WO.NO</td>
              <td className="border border-black p-1.5">
                {payload.workOrderNo || "—"}
              </td>
              <td className="border border-black p-1.5 font-bold">DATE</td>
              <td className="border border-black p-1.5">{repDate}</td>
            </tr>
          </tbody>
        </table>

        <div className="font-bold text-[10px] sm:text-[11px] mt-1.5 mb-1">
          TECHNICAL DETAILS:
        </div>

        {/* Technical Details Table */}
        <table className="w-full border-collapse border border-black text-[9.5px] sm:text-[10.5px]">
          <tbody>
            <tr>
              <td className="border border-black p-1.5 w-[22%]">Panel Standard</td>
              <td className="border border-black p-1.5 w-[28%]">{payload.panelStandard}</td>
              <td className="border border-black p-1.5 w-[22%]">{payload.incomerLabel}</td>
              <td className="border border-black p-1.5 w-[28%]">
                {payload.incomerDescription || "—"}
              </td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Panel Type</td>
              <td className="border border-black p-1.5">{payload.panelType}</td>
              <td className="border border-black p-1.5">Cable Entry</td>
              <td className="border border-black p-1.5">{payload.cableEntry}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Rated Voltage</td>
              <td className="border border-black p-1.5">{payload.ratedVoltage}</td>
              <td className="border border-black p-1.5">Auxiliary Supply</td>
              <td className="border border-black p-1.5">{payload.auxiliarySupply}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Rated Frequency</td>
              <td className="border border-black p-1.5">{payload.ratedFrequency}</td>
              <td className="border border-black p-1.5">Control Supply</td>
              <td className="border border-black p-1.5">{payload.controlSupply}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Degree of Protection</td>
              <td className="border border-black p-1.5">{payload.degreeOfProtection}</td>
              <td className="border border-black p-1.5">Enclosure Material</td>
              <td className="border border-black p-1.5">{payload.enclosureMaterial}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Panel Application</td>
              <td className="border border-black p-1.5">{payload.panelApplication}</td>
              <td className="border border-black p-1.5">Sheet Thickness</td>
              <td className="border border-black p-1.5">{payload.sheetThickness}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Mounting Type</td>
              <td className="border border-black p-1.5">{payload.mountingType}</td>
              <td className="border border-black p-1.5">Surface Treatment</td>
              <td className="border border-black p-1.5">{payload.surfaceTreatment}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">Busbar Material</td>
              <td className="border border-black p-1.5">{payload.busbarMaterial}</td>
              <td className="border border-black p-1.5">Paint Type</td>
              <td className="border border-black p-1.5">{payload.paintType}</td>
            </tr>
            <tr>
              <td className="border border-black p-1.5">System</td>
              <td className="border border-black p-1.5">{payload.system}</td>
              <td className="border border-black p-1.5">Paint Shade</td>
              <td className="border border-black p-1.5">{payload.paintShade}</td>
            </tr>
          </tbody>
        </table>

        {/* Test Detail */}
        <table className="w-full border-collapse border border-black mt-1.5 text-[9.5px] sm:text-[10.5px]">
          <thead>
            <tr>
              <th colSpan={2} className="border border-black p-1.5 text-left font-bold">
                TEST DETAIL
              </th>
            </tr>
          </thead>
          <tbody>
            {payload.testDetails.map((item, idx) => (
              <tr key={idx}>
                <td className="border border-black p-1.5 text-center w-[22%]">{idx + 1}</td>
                <td className="border border-black p-1.5 w-[78%]">{item}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PageChrome>
      )}

      {/* PAGE 2 */}
      {(activePage === "ALL" || activePage === 2) && (
      <PageChrome payload={payload} settings={settings} pageNumber={2} totalPages={3}>
        <div className="font-bold text-[11px] sm:text-xs underline mb-1.5">
          1. GENERAL AND FUNCTIONAL CHECKS
        </div>

        <table className="w-full border-collapse border border-black text-[9.5px] sm:text-[10.5px]">
          <thead>
            <tr>
              <th className="border border-black p-1.5 text-center font-bold w-[35%]">
                Description
              </th>
              <th className="border border-black p-1.5 text-center font-bold w-[43%]">
                Observation
              </th>
              <th className="border border-black p-1.5 text-center font-bold w-[22%]">
                Remarks
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td rowSpan={3} className="border border-black p-1.5 align-middle">
                Dimension of Panel as per GA drawing
              </td>
              <td className="border border-black px-2 py-1">
                <div className="mx-auto w-[195px] grid grid-cols-[104px_12px_1fr] items-center text-left">
                  <span>Height with base</span>
                  <span className="text-center">:</span>
                  <span className="pl-1.5">
                    {payload.checks.dimensionHeightWithBase || "—"}
                  </span>
                </div>
              </td>
              <td rowSpan={3} className="border border-black p-1.5 text-center align-middle">
                {payload.checks.dimensionRemarks}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1">
                <div className="mx-auto w-[195px] grid grid-cols-[104px_12px_1fr] items-center text-left">
                  <span>Width without door</span>
                  <span className="text-center">:</span>
                  <span className="pl-1.5">
                    {payload.checks.dimensionWidthWithoutDoor || "—"}
                  </span>
                </div>
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1">
                <div className="mx-auto w-[195px] grid grid-cols-[104px_12px_1fr] items-center text-left">
                  <span>Depth without door</span>
                  <span className="text-center">:</span>
                  <span className="pl-1.5">
                    {payload.checks.dimensionDepthWithoutDoor || "—"}
                  </span>
                </div>
              </td>
            </tr>

            {[
              ["Paint Thickness", payload.checks.paintThicknessObs, payload.checks.paintThicknessRemarks],
              ["BOM Verification", payload.checks.bomVerificationObs, payload.checks.bomVerificationRemarks],
              ["Calibration of Instruments", payload.checks.calibrationObs, payload.checks.calibrationRemarks],
              ["Door Operation", payload.checks.doorOperationObs, payload.checks.doorOperationRemarks],
              ["Breaker Operation", payload.checks.breakerOperationObs, payload.checks.breakerOperationRemarks],
              ["Metering", payload.checks.meteringObs, payload.checks.meteringRemarks],
              ["Interlocks", payload.checks.interlocksObs, payload.checks.interlocksRemarks],
              ["Power Circuit & Control circuit", payload.checks.powerControlCircuitObs, payload.checks.powerControlCircuitRemarks],
              ["Earthing", payload.checks.earthingObs, payload.checks.earthingRemarks],
              ["Functional test", payload.checks.functionalTestObs, payload.checks.functionalTestRemarks],
            ].map(([desc, obs, rem]) => (
              <tr key={desc}>
                <td className="border border-black p-1.5">{desc}</td>
                <td className="border border-black p-1.5 text-center">{obs}</td>
                <td className="border border-black p-1.5 text-center">{rem}</td>
              </tr>
            ))}

            <tr>
              <td className="border border-black p-1.5 font-medium">
                MAIN BUSBAR DETAILS
              </td>
              <td className="border border-black p-1.5">
                <div className="mx-auto w-fit max-w-full space-y-0.5 text-left">
                  <div className="grid grid-cols-[54px_12px_1fr] items-center">
                    <span>PHASE</span>
                    <span className="text-center">:</span>
                    <span className="pl-1.5">{payload.checks.busbarPhase}</span>
                  </div>
                  <div className="grid grid-cols-[54px_12px_1fr] items-center">
                    <span>NEUTRAL</span>
                    <span className="text-center">:</span>
                    <span className="pl-1.5">{payload.checks.busbarNeutral}</span>
                  </div>
                  <div className="grid grid-cols-[54px_12px_1fr] items-center">
                    <span>EARTH</span>
                    <span className="text-center">:</span>
                    <span className="pl-1.5">{payload.checks.busbarEarth}</span>
                  </div>
                </div>
              </td>
              <td className="border border-black p-1.5 text-center">
                {payload.checks.busbarRemarks}
              </td>
            </tr>
          </tbody>
        </table>
      </PageChrome>
      )}

      {/* PAGE 3 */}
      {(activePage === "ALL" || activePage === 3) && (
      <PageChrome payload={payload} settings={settings} pageNumber={3} totalPages={3}>
        <div className="font-bold text-[11px] sm:text-xs underline mb-1.5">
          2. ROUTINE TESTS;
        </div>

        <table className="w-full border-collapse border border-black text-[9.5px] sm:text-[10.5px]">
          <tbody>
            <tr>
              <th className="border border-black p-1 font-bold text-center w-[12%]">
                PHASES
              </th>
              <th className="border border-black p-1 font-bold text-center w-[20%]">
                READINGS
              </th>
              <td
                rowSpan={ROUTINE_TEST_PHASES.length + 1}
                className="border border-black p-1.5 text-center font-bold text-[8.5px] sm:text-[9px] align-middle w-[18%]"
              >
                BEFORE HIGH VOLTAGE TEST READINGS
              </td>
              <th className="border border-black p-1 font-bold text-center w-[12%]">
                PHASES
              </th>
              <th className="border border-black p-1 font-bold text-center w-[20%]">
                READINGS
              </th>
              <td
                rowSpan={ROUTINE_TEST_PHASES.length + 1}
                className="border border-black p-1.5 text-center font-bold text-[8.5px] sm:text-[9px] align-middle w-[18%]"
              >
                AFTER HIGH VOLTAGE TEST READINGS
              </td>
            </tr>
            {ROUTINE_TEST_PHASES.map((phase) => (
              <tr key={phase}>
                <td className="border border-black p-1 text-center">{phase}</td>
                <td className="border border-black p-1 text-center">
                  {payload.beforeHvReadings[phase]}
                </td>
                <td className="border border-black p-1 text-center">{phase}</td>
                <td className="border border-black p-1 text-center">
                  {payload.afterHvReadings[phase]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-1.5 text-[10px] sm:text-[11px]">
          Result: {payload.routineTestResult}
        </div>

        <div className="font-bold text-[11px] sm:text-xs underline mt-2.5 mb-1">
          3. High Voltage Break Down Test:
        </div>
        <p className="text-[10px] sm:text-[11px] leading-snug">
          {payload.hvTestDescription}
        </p>
        <div className="mt-1.5 text-[10px] sm:text-[11px]">
          RESULT : {payload.hvTestResult}
        </div>

        <div className="font-bold text-[11px] sm:text-xs underline mt-2.5 mb-1.5">
          TEST REMARKS
        </div>

        <table className="w-full border-collapse border border-black text-[10px] sm:text-[11px]">
          <thead>
            <tr>
              <td colSpan={2} className="border border-black p-1.5">
                {payload.testRemarksText}
              </td>
              <th className="border border-black p-1.5 text-center font-bold w-[30%]">
                Signature
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-black p-2 font-bold w-[22%]">Tested By</td>
              <td className="border border-black p-2 w-[48%]">
                {payload.testedBy || "—"}
              </td>
              <td className="border border-black p-1.5 text-center h-12">
                {resolveAssetImageUrl(payload.testedBySignatureId) ? (
                  <img
                    src={resolveAssetImageUrl(payload.testedBySignatureId)!}
                    alt="Tested By Signature"
                    className="h-9 mx-auto object-contain"
                  />
                ) : (
                  <span className="text-[9px] text-slate-400">No signature</span>
                )}
              </td>
            </tr>
            <tr>
              <td className="border border-black p-2 font-bold">Witnessed by</td>
              <td className="border border-black p-2">{payload.witnessedBy || "—"}</td>
              <td className="border border-black p-1.5 text-center h-12">
                {resolveAssetImageUrl(payload.witnessedBySignatureId) ? (
                  <img
                    src={resolveAssetImageUrl(payload.witnessedBySignatureId)!}
                    alt="Witnessed By Signature"
                    className="h-9 mx-auto object-contain"
                  />
                ) : (
                  <span className="text-[9px] text-slate-400">No signature</span>
                )}
              </td>
            </tr>
            <tr>
              <td className="border border-black p-1.5 font-bold">Date</td>
              <td className="border border-black p-1.5">{repDate}</td>
              <td className="border border-black p-1.5" />
            </tr>
          </tbody>
        </table>

        {/* Center-Bottom Company Seal */}
        {resolveAssetImageUrl(sealId) && (
          <div className="mt-4 flex justify-center">
            <img
              src={resolveAssetImageUrl(sealId)!}
              alt="SEEPL Company Seal"
              className="h-20 w-auto object-contain"
            />
          </div>
        )}
      </PageChrome>
      )}
    </div>
  );
}
