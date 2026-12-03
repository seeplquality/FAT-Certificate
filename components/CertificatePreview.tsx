"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  buildTechnicalDetailRows,
  formatDisplayDate,
  resolveAssetImageUrl,
} from "@/lib/defaults";
import {
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
} from "@/lib/types";

interface CertificatePreviewProps {
  payload: FatCertificatePayload;
  settings: CompanySettings;
  compact?: boolean;
  activePage?: 1 | 2 | "ALL";
}

function ScaledA4Frame({
  compact,
  children,
}: {
  compact: boolean;
  children: React.ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number>(compact ? 0.68 : 1);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        const widthScale = w / 794;
        const heightScale =
          typeof window !== "undefined"
            ? Math.max(0.42, (window.innerHeight - 230) / 1123)
            : 1;
        setScale(Math.min(1, widthScale, heightScale));
      }
    };
    update();

    window.addEventListener("resize", update);
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => {
      window.removeEventListener("resize", update);
      ro?.disconnect();
    };
  }, [compact]);

  if (!compact) {
    return (
      <div className="bg-white border border-slate-300 shadow-sm mx-auto w-full max-w-[794px] aspect-[210/297] p-4 sm:p-5 flex flex-col text-[#111] select-text">
        {children}
      </div>
    );
  }

  const scaledW = Math.round(794 * scale);
  const scaledH = Math.round(1123 * scale);

  return (
    <div ref={hostRef} className="w-full flex justify-center">
      <div
        className="relative overflow-hidden bg-white border border-slate-300 shadow-sm"
        style={{ width: scaledW, height: scaledH }}
      >
        <div
          className="bg-white p-4 flex flex-col text-[#111] select-text"
          style={{
            width: 794,
            height: 1123,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function PageChrome({
  payload,
  settings,
  pageNumber,
  totalPages,
  compact = false,
  children,
}: {
  payload: FatCertificatePayload;
  settings: CompanySettings;
  pageNumber: number;
  totalPages: number;
  compact?: boolean;
  children: React.ReactNode;
}) {
  const repDate = formatDisplayDate(payload.certificateDate);

  return (
    <ScaledA4Frame compact={compact}>
      {/* Outer Black Frame matching full A4 Page */}
      <div className="border border-black flex-1 flex flex-col justify-between p-3">
        {/* Header Table — fixed 25% | 50% | 25% grid aligned with every table below */}
        <table className="w-full table-fixed border-collapse border border-black shrink-0">
          <tbody>
            <tr>
              <td className="border border-black p-1 w-[25%] text-center align-middle">
                <img
                  src="/images/seepl-logo.jpg"
                  alt="SEEPL Logo"
                  className="h-9 w-9 mx-auto object-contain"
                />
              </td>
              <td className="border border-black p-1 w-[50%] text-center align-middle">
                <div className="font-bold text-xs leading-tight tracking-tight uppercase">
                  FACTORY ACCEPTANCE TEST
                  <br />
                  CERTIFICATE
                </div>
              </td>
              <td className="border border-black p-1 w-[25%] text-[8.5px] font-bold leading-snug align-middle break-all">
                <div>DOC NO:</div>
                <div>{payload.docNo}</div>
                <div>REP.DATE : {repDate}</div>
                <div>REP.NO:{payload.repNo}</div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Page Body — evenly fills the full height of the A4 page */}
        <div className="flex-1 flex flex-col justify-between py-1.5 min-h-0">
          {children}
        </div>

        {/* Footer */}
        <div className="pt-1 text-[8px] font-bold leading-tight flex items-end justify-between gap-2 shrink-0">
          <div>
            <div>{settings.footerLine1}</div>
            <div>
              {settings.footerLine2} Email ID:{" "}
              <span className="text-blue-700 underline">{settings.footerEmail}</span>
            </div>
          </div>
          <div className="text-[7.5px] font-normal text-slate-600 shrink-0">
            Page {pageNumber} of {totalPages}
          </div>
        </div>
      </div>
    </ScaledA4Frame>
  );
}

const CertificatePreview = React.memo(function CertificatePreview({
  payload,
  settings,
  compact = false,
  activePage = "ALL",
}: CertificatePreviewProps) {
  const repDate = formatDisplayDate(payload.certificateDate);
  const sealId = payload.companySealId || settings.defaultCompanySealId;
  const technicalRows = buildTechnicalDetailRows(payload);
  const isDense = technicalRows.length > 10;
  const cellPad = isDense ? "px-1.5 py-[1px]" : "px-1.5 py-0.5";
  const tableText = isDense
    ? "text-[7.5px] sm:text-[8px] leading-tight"
    : "text-[8px] sm:text-[8.5px] leading-tight";

  return (
    <div className="space-y-4">
      {/* PAGE 1: General Info, Technical Details, Test Detail, 1. General & Functional Checks */}
      {(activePage === "ALL" || activePage === 1) && (
      <PageChrome
        payload={payload}
        settings={settings}
        pageNumber={1}
        totalPages={2}
        compact={compact}
      >
        {/* General Information Table (25% | 25% | 25% | 25%) */}
        <table className={`w-full table-fixed border-collapse border border-black ${tableText}`}>
          <tbody>
            <tr>
              <td className={`border border-black ${cellPad} font-bold w-[25%] break-words`}>
                PANEL DESCRIPTION
              </td>
              <td className={`border border-black ${cellPad} w-[25%] break-words`}>
                {payload.panelDescription || "—"}
              </td>
              <td className={`border border-black ${cellPad} font-bold w-[25%] break-words`}>
                QUANTITY
              </td>
              <td className={`border border-black ${cellPad} w-[25%] break-words`}>
                {payload.quantity || "—"}
              </td>
            </tr>
            <tr>
              <td className={`border border-black ${cellPad} font-bold break-words`}>CLIENT</td>
              <td className={`border border-black ${cellPad} break-words`}>{payload.client || "—"}</td>
              <td className={`border border-black ${cellPad} font-bold break-words`}>PROJECT</td>
              <td className={`border border-black ${cellPad} break-words`}>{payload.project || "—"}</td>
            </tr>
            <tr>
              <td className={`border border-black ${cellPad} font-bold break-words`}>MANUFACTURER</td>
              <td className={`border border-black ${cellPad} break-words`}>{payload.manufacturer}</td>
              <td className={`border border-black ${cellPad} font-bold break-words`}>
                QUALITY ASSURANCE PLAN
              </td>
              <td className={`border border-black ${cellPad} break-words`}>
                {payload.qualityAssurancePlan}
              </td>
            </tr>
            <tr>
              <td className={`border border-black ${cellPad} font-bold break-words`}>SEEPL.WO.NO</td>
              <td className={`border border-black ${cellPad} break-words`}>
                {payload.workOrderNo || "—"}
              </td>
              <td className={`border border-black ${cellPad} font-bold break-words`}>DATE</td>
              <td className={`border border-black ${cellPad} break-words`}>{repDate}</td>
            </tr>
          </tbody>
        </table>

        <div>
          <div className="font-bold text-[8.5px] sm:text-[9px] mb-0.5">
            TECHNICAL DETAILS:
          </div>

          {/* Technical Details Table (25% | 25% | 25% | 25%) — supports multiple incomers */}
          <table className={`w-full table-fixed border-collapse border border-black ${tableText}`}>
            <tbody>
              {technicalRows.map(([l1, v1, l2, v2], idx) => (
                <tr key={idx}>
                  <td className={`border border-black ${cellPad} w-[25%] break-words`}>
                    {l1}
                  </td>
                  <td className={`border border-black ${cellPad} w-[25%] break-words`}>
                    {v1}
                  </td>
                  <td className={`border border-black ${cellPad} w-[25%] break-words`}>
                    {l2}
                  </td>
                  <td className={`border border-black ${cellPad} w-[25%] break-words`}>
                    {v2}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Test Detail (25% | 75%) */}
        <table className={`w-full table-fixed border-collapse border border-black ${tableText}`}>
          <thead>
            <tr>
              <th colSpan={2} className={`border border-black ${cellPad} text-left font-bold`}>
                TEST DETAIL
              </th>
            </tr>
          </thead>
          <tbody>
            {payload.testDetails.map((item, idx) => (
              <tr key={idx}>
                <td className={`border border-black ${cellPad} text-center w-[25%]`}>{idx + 1}</td>
                <td className={`border border-black ${cellPad} w-[75%] break-words`}>{item}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 1. GENERAL AND FUNCTIONAL CHECKS (25% | 50% | 25% — matches Header dividers) */}
        <div>
          <div className="font-bold text-[8.5px] sm:text-[9px] underline mb-0.5">
            1. GENERAL AND FUNCTIONAL CHECKS
          </div>

          <table className={`w-full table-fixed border-collapse border border-black ${tableText}`}>
            <thead>
              <tr>
                <th className={`border border-black ${cellPad} text-center font-bold w-[25%]`}>
                  Description
                </th>
                <th className={`border border-black ${cellPad} text-center font-bold w-[50%]`}>
                  Observation
                </th>
                <th className={`border border-black ${cellPad} text-center font-bold w-[25%]`}>
                  Remarks
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td rowSpan={3} className={`border border-black ${cellPad} align-middle break-words`}>
                  Dimension of Panel as per GA drawing
                </td>
                <td className={`border border-black ${cellPad}`}>
                  <div className="mx-auto w-[190px] grid grid-cols-[96px_12px_1fr] items-center text-left">
                    <span>Height with base</span>
                    <span className="text-center">:</span>
                    <span className="pl-1.5">
                      {payload.checks.dimensionHeightWithBase || "—"}
                    </span>
                  </div>
                </td>
                <td rowSpan={3} className={`border border-black ${cellPad} text-center align-middle break-words`}>
                  {payload.checks.dimensionRemarks}
                </td>
              </tr>
              <tr>
                <td className={`border border-black ${cellPad}`}>
                  <div className="mx-auto w-[190px] grid grid-cols-[96px_12px_1fr] items-center text-left">
                    <span>Width without door</span>
                    <span className="text-center">:</span>
                    <span className="pl-1.5">
                      {payload.checks.dimensionWidthWithoutDoor || "—"}
                    </span>
                  </div>
                </td>
              </tr>
              <tr>
                <td className={`border border-black ${cellPad}`}>
                  <div className="mx-auto w-[190px] grid grid-cols-[96px_12px_1fr] items-center text-left">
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
                  <td className={`border border-black ${cellPad} break-words`}>{desc}</td>
                  <td className={`border border-black ${cellPad} text-center break-words`}>{obs}</td>
                  <td className={`border border-black ${cellPad} text-center break-words`}>{rem}</td>
                </tr>
              ))}

              <tr>
                <td className={`border border-black ${cellPad} font-medium break-words`}>
                  MAIN BUSBAR DETAILS
                </td>
                <td className={`border border-black ${cellPad}`}>
                  <div className="mx-auto w-fit max-w-full space-y-0.5 text-left">
                    <div className="grid grid-cols-[50px_12px_1fr] items-center">
                      <span>PHASE</span>
                      <span className="text-center">:</span>
                      <span className="pl-1.5">{payload.checks.busbarPhase}</span>
                    </div>
                    <div className="grid grid-cols-[50px_12px_1fr] items-center">
                      <span>NEUTRAL</span>
                      <span className="text-center">:</span>
                      <span className="pl-1.5">{payload.checks.busbarNeutral}</span>
                    </div>
                    <div className="grid grid-cols-[50px_12px_1fr] items-center">
                      <span>EARTH</span>
                      <span className="text-center">:</span>
                      <span className="pl-1.5">{payload.checks.busbarEarth}</span>
                    </div>
                  </div>
                </td>
                <td className={`border border-black ${cellPad} text-center break-words`}>
                  {payload.checks.busbarRemarks}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </PageChrome>
      )}

      {/* PAGE 2: Routine Tests, High Voltage Test, Test Remarks, Signatures, Company Seal */}
      {(activePage === "ALL" || activePage === 2) && (
      <PageChrome
        payload={payload}
        settings={settings}
        pageNumber={2}
        totalPages={2}
        compact={compact}
      >
        <div>
          <div className="font-bold text-[10px] sm:text-[11px] underline mb-1.5">
            2. ROUTINE TESTS;
          </div>

          {/* 6 columns: 11% | 14% | 25% | 11% | 14% | 25% — dividers at 25%, 50%, 75% */}
          <table className="w-full table-fixed border-collapse border border-black text-[9px] sm:text-[10px]">
            <tbody>
              <tr>
                <th className="border border-black p-1 font-bold text-center w-[11%]">
                  PHASES
                </th>
                <th className="border border-black p-1 font-bold text-center w-[14%]">
                  READINGS
                </th>
                <td
                  rowSpan={ROUTINE_TEST_PHASES.length + 1}
                  className="border border-black p-1.5 text-center font-bold text-[8px] sm:text-[8.5px] align-middle w-[25%]"
                >
                  BEFORE HIGH VOLTAGE TEST READINGS
                </td>
                <th className="border border-black p-1 font-bold text-center w-[11%]">
                  PHASES
                </th>
                <th className="border border-black p-1 font-bold text-center w-[14%]">
                  READINGS
                </th>
                <td
                  rowSpan={ROUTINE_TEST_PHASES.length + 1}
                  className="border border-black p-1.5 text-center font-bold text-[8px] sm:text-[8.5px] align-middle w-[25%]"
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

          <div className="mt-1.5 text-[9.5px] sm:text-[10.5px]">
            Result: {payload.routineTestResult}
          </div>
        </div>

        <div>
          <div className="font-bold text-[10px] sm:text-[11px] underline mb-1">
            3. High Voltage Break Down Test:
          </div>
          <p className="text-[9.5px] sm:text-[10.5px] leading-snug">
            {payload.hvTestDescription}
          </p>
          <div className="mt-1.5 text-[9.5px] sm:text-[10.5px]">
            RESULT : {payload.hvTestResult}
          </div>
        </div>

        <div>
          <div className="font-bold text-[10px] sm:text-[11px] underline mb-1.5">
            TEST REMARKS
          </div>

          {/* Remarks table (25% | 50% | 25% — matches Header dividers) */}
          <table className="w-full table-fixed border-collapse border border-black text-[9.5px] sm:text-[10.5px]">
            <tbody>
              <tr>
                <td colSpan={2} className="border border-black p-1.5 w-[75%] break-words">
                  {payload.testRemarksText}
                </td>
                <th className="border border-black p-1.5 text-center font-bold w-[25%]">
                  Signature
                </th>
              </tr>
              <tr>
                <td className="border border-black p-2 font-bold w-[25%]">Tested By</td>
                <td className="border border-black p-2 w-[50%] break-words">
                  {payload.testedBy || "—"}
                </td>
                <td className="border border-black p-1.5 text-center h-12 w-[25%]">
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
                <td className="border border-black p-2 break-words">{payload.witnessedBy || "—"}</td>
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
        </div>

        {/* Center-Bottom Company Seal */}
        {resolveAssetImageUrl(sealId) ? (
          <div className="flex justify-center pt-1">
            <img
              src={resolveAssetImageUrl(sealId)!}
              alt="SEEPL Company Seal"
              className="h-24 w-auto object-contain"
            />
          </div>
        ) : (
          <div />
        )}
      </PageChrome>
      )}
    </div>
  );
});

export default CertificatePreview;
