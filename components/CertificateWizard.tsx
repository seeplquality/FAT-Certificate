"use client";

import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import ComboboxInput from "./ComboboxInput";
import CertificatePreview from "./CertificatePreview";
import SignaturePad from "./SignaturePad";
import {
  buildCertificateFileName,
  createDefaultPayload,
  createDefaultRoutineReadings,
  DROPDOWN_OPTIONS,
  formatDisplayDate,
  generateRepNo,
  getNormalizedIncomers,
  resolveAssetImageUrl,
  STANDARD_FIELD_DEFAULTS,
  STANDARD_TEST_DETAILS,
} from "@/lib/defaults";
import {
  CertificateRecord,
  CertificateRevisionRecord,
  CompanySettings,
  FatCertificatePayload,
  ROUTINE_TEST_PHASES,
  RoutineTestPhase,
  SheetsSyncResult,
  StoredAsset,
  UserRole,
  WorkOrderGroup,
} from "@/lib/types";
import { validateForFinalization, ValidationIssue } from "@/lib/validation";

interface CertificateWizardProps {
  userRole: UserRole;
  settings: CompanySettings;
  initialCertificate?: CertificateRecord | null;
  initialRevisions?: CertificateRevisionRecord[];
}

export default function CertificateWizard({
  userRole,
  settings,
  initialCertificate = null,
  initialRevisions = [],
}: CertificateWizardProps) {
  const router = useRouter();
  const readOnly = userRole === "VIEWER";

  const [certificateId, setCertificateId] = useState<string | null>(
    initialCertificate?.id || null
  );
  const [certStatus, setCertStatus] = useState<"DRAFT" | "FINALIZED">(
    initialCertificate?.status || "DRAFT"
  );
  const [currentRevision, setCurrentRevision] = useState<number>(
    initialCertificate?.currentRevision || 1
  );
  const [drivePdfUrl, setDrivePdfUrl] = useState<string | null>(
    initialCertificate?.drivePdfUrl || null
  );
  const [driveUploading, setDriveUploading] = useState<boolean>(false);
  const [revisions, setRevisions] =
    useState<CertificateRevisionRecord[]>(initialRevisions);

  const [payload, setPayload] = useState<FatCertificatePayload>(() =>
    initialCertificate
      ? initialCertificate.payload
      : createDefaultPayload(settings)
  );
  const [repNoManual, setRepNoManual] = useState<boolean>(
    Boolean(initialCertificate)
  );
  const [changeNote, setChangeNote] = useState<string>("");

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [previewPage, setPreviewPage] = useState<1 | 2>(1);
  const [showLivePreview, setShowLivePreview] = useState<boolean>(true);
  const [showRevisions, setShowRevisions] = useState<boolean>(false);
  const [, startTransition] = useTransition();
  const wizardTopRef = useRef<HTMLDivElement>(null);
  const deferredPayload = useDeferredValue(payload);

  const goToStep = (nextStep: 1 | 2 | 3, shouldScroll = false) => {
    setStep(nextStep);
    startTransition(() => {
      setPreviewPage(nextStep === 3 ? 2 : 1);
    });
    if (shouldScroll && wizardTopRef.current) {
      const rect = wizardTopRef.current.getBoundingClientRect();
      if (rect.top < 0) {
        wizardTopRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  // Google Sheets & Excel upload state
  const [sheetsData, setSheetsData] = useState<SheetsSyncResult | null>(null);
  const [sheetsLoading, setSheetsLoading] = useState<boolean>(true);
  const [excelUploading, setExcelUploading] = useState<boolean>(false);
  const [updateExcelMenuOpen, setUpdateExcelMenuOpen] = useState<boolean>(false);
  const [woSearch, setWoSearch] = useState<string>("");
  const [woDropdownOpen, setWoDropdownOpen] = useState<boolean>(false);
  const [selectedWoGroup, setSelectedWoGroup] = useState<WorkOrderGroup | null>(
    null
  );
  const woBoxRef = useRef<HTMLDivElement>(null);
  const excelMenuRef = useRef<HTMLDivElement>(null);
  const excelFileInputRef = useRef<HTMLInputElement>(null);

  // Assets (signatures & seal)
  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [uploadingAssetKind, setUploadingAssetKind] = useState<string | null>(
    null
  );

  // Validation, duplicate check, save & PDF modal state
  const [repNoDuplicate, setRepNoDuplicate] = useState<{
    isDuplicate: boolean;
    suggestedRepNo: string;
    existingWorkOrder: string | null;
  } | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>(
    []
  );
  const [banner, setBanner] = useState<{
    type: "success" | "error" | "warning";
    text: string;
  } | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  // PDF & Word export state
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfGenerating, setPdfGenerating] = useState<boolean>(false);
  const [docxGenerating, setDocxGenerating] = useState<boolean>(false);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);

  // Close WO dropdown & Excel menu on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (woBoxRef.current && !woBoxRef.current.contains(e.target as Node)) {
        setWoDropdownOpen(false);
      }
      if (excelMenuRef.current && !excelMenuRef.current.contains(e.target as Node)) {
        setUpdateExcelMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function handleUploadExcelFile(file: File) {
    setExcelUploading(true);
    setUpdateExcelMenuOpen(false);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/sheets/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as SheetsSyncResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to parse uploaded Excel file.");
      }
      setSheetsData(data);
      setSelectedWoGroup(null);
      setBanner({
        type: "success",
        text: `Loaded ${data.totalWorkOrders} work orders from ${file.name}.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to upload Excel file.",
      });
    } finally {
      setExcelUploading(false);
    }
  }

  // Load Google Sheets Work Orders & Saved Assets
  const loadWorkOrders = useCallback(async (forceRefresh = false) => {
    setSheetsLoading(true);
    try {
      const res = await fetch(
        `/api/sheets/work-orders${forceRefresh ? "?refresh=1" : ""}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as SheetsSyncResult;
        setSheetsData(data);
      }
    } catch {
      // handled gracefully
    } finally {
      setSheetsLoading(false);
    }
  }, []);

  const loadAssets = useCallback(async () => {
    try {
      const res = await fetch("/api/assets", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { assets: StoredAsset[] };
        setAssets(data.assets);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadWorkOrders(false);
    loadAssets();
  }, [loadWorkOrders, loadAssets]);

  // Match initial Work Order group when editing
  useEffect(() => {
    if (sheetsData && payload.workOrderNo && !selectedWoGroup) {
      const norm = payload.workOrderNo.replace(/\s+/g, "").toUpperCase();
      const matched = sheetsData.workOrders.find(
        (w) => w.normalizedWorkOrderNo === norm
      );
      if (matched) setSelectedWoGroup(matched);
    }
  }, [sheetsData, payload.workOrderNo, selectedWoGroup]);

  // Auto-generate REP.NO when date or WO changes (unless user manually overrode it)
  useEffect(() => {
    if (!repNoManual) {
      const nextRep = generateRepNo(payload.certificateDate, payload.workOrderNo);
      setPayload((prev) =>
        prev.repNo === nextRep ? prev : { ...prev, repNo: nextRep }
      );
    }
  }, [payload.certificateDate, payload.workOrderNo, repNoManual]);

  // Debounced duplicate REP.NO check (skip on initial blank workOrderNo to avoid extra load)
  useEffect(() => {
    const rep = payload.repNo.trim();
    if (!rep || !payload.workOrderNo.trim()) {
      setRepNoDuplicate(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ checkRepNo: rep });
        if (certificateId) params.set("excludeId", certificateId);
        const res = await fetch(`/api/certificates?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            isDuplicate: boolean;
            suggestedRepNo: string;
            existingWorkOrder: string | null;
          };
          setRepNoDuplicate(data);
        }
      } catch {
        // ignore
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [payload.repNo, payload.workOrderNo, certificateId]);

  // Cleanup PDF object URL on unmount
  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  const filteredWorkOrders = useMemo(() => {
    const list = sheetsData?.workOrders || [];
    const q = woSearch.trim().toLowerCase();
    if (!q) return list.slice(0, 80);
    return list
      .filter(
        (w) =>
          w.workOrderNo.toLowerCase().includes(q) ||
          w.project.toLowerCase().includes(q) ||
          w.panels.some((p) => p.panelDescription.toLowerCase().includes(q))
      )
      .slice(0, 80);
  }, [sheetsData, woSearch]);

  const updateField = <K extends keyof FatCertificatePayload>(
    key: K,
    value: FatCertificatePayload[K]
  ) => {
    setPayload((prev) => ({ ...prev, [key]: value }));
  };

  const updateCheck = <K extends keyof FatCertificatePayload["checks"]>(
    key: K,
    value: FatCertificatePayload["checks"][K]
  ) => {
    setPayload((prev) => ({
      ...prev,
      checks: { ...prev.checks, [key]: value },
    }));
  };

  const incomersList = useMemo(
    () => getNormalizedIncomers(payload),
    [payload]
  );

  const syncIncomers = (
    nextIncomers: Array<{ label: string; description: string }>
  ) => {
    const safeList =
      nextIncomers.length > 0
        ? nextIncomers
        : [
            {
              label: STANDARD_FIELD_DEFAULTS.incomerLabel,
              description: "",
            },
          ];
    setPayload((prev) => ({
      ...prev,
      incomers: safeList,
      incomerLabel: safeList[0].label || STANDARD_FIELD_DEFAULTS.incomerLabel,
      incomerDescription: safeList[0].description || "",
    }));
  };

  const handleAddIncomer = () => {
    const usedLabels = new Set(
      incomersList.map((inc) => inc.label.trim().toUpperCase())
    );
    const suggested =
      DROPDOWN_OPTIONS.incomerLabel.find(
        (opt) => !usedLabels.has(opt.toUpperCase())
      ) || `INCOMER-${incomersList.length + 1}`;
    syncIncomers([...incomersList, { label: suggested, description: "" }]);
  };

  const handleUpdateIncomer = (
    index: number,
    field: "label" | "description",
    value: string
  ) => {
    const next = incomersList.map((inc, idx) =>
      idx === index ? { ...inc, [field]: value } : inc
    );
    syncIncomers(next);
  };

  const handleRemoveIncomer = (index: number) => {
    if (incomersList.length <= 1) return;
    syncIncomers(incomersList.filter((_, idx) => idx !== index));
  };

  function handleSelectWorkOrder(group: WorkOrderGroup) {
    setSelectedWoGroup(group);
    setWoSearch(group.workOrderNo);
    setWoDropdownOpen(false);
    setRepNoManual(false);

    const firstPanel = group.panels[0];
    setPayload((prev) => ({
      ...prev,
      workOrderNo: group.workOrderNo,
      client: firstPanel?.client || group.client || prev.client,
      project: firstPanel?.project || group.project || prev.project,
      panelDescription:
        firstPanel?.panelDescription || prev.panelDescription,
      quantity: firstPanel?.quantity || prev.quantity || "01",
      repNo: generateRepNo(prev.certificateDate, group.workOrderNo),
    }));
  }

  function handleSelectPanelRow(rowIndex: number) {
    if (!selectedWoGroup) return;
    const panel = selectedWoGroup.panels.find((p) => p.rowIndex === rowIndex);
    if (!panel) return;
    setPayload((prev) => ({
      ...prev,
      panelDescription: panel.panelDescription || prev.panelDescription,
      quantity: panel.quantity || prev.quantity,
      client: panel.client || prev.client,
      project: panel.project || prev.project,
    }));
  }

  async function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read image file."));
      reader.readAsDataURL(file);
    });
  }

  async function handleUploadSignature(
    file: File,
    kind: "TESTED_SIGNATURE" | "WITNESSED_SIGNATURE"
  ) {
    setUploadingAssetKind(kind);
    setBanner(null);
    const targetField =
      kind === "TESTED_SIGNATURE"
        ? "testedBySignatureId"
        : "witnessedBySignatureId";
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("kind", kind);
      formData.append(
        "label",
        kind === "TESTED_SIGNATURE"
          ? `Tested By (${payload.testedBy || file.name})`
          : `Witnessed By (${payload.witnessedBy || file.name})`
      );
      formData.append(
        "personName",
        kind === "TESTED_SIGNATURE" ? payload.testedBy : payload.witnessedBy
      );
      formData.append("isDefault", "false");

      try {
        const res = await fetch("/api/assets", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as { asset?: StoredAsset; error?: string };
        if (res.ok && data.asset) {
          setAssets((prev) => [data.asset!, ...prev]);
          updateField(targetField, data.asset.id);
          setBanner({
            type: "success",
            text: "Signature image uploaded and attached to certificate.",
          });
          return;
        }
      } catch {
        // Fall back to direct inline data URL attachment below
      }

      updateField(targetField, dataUrl);
      setBanner({
        type: "success",
        text: "Signature attached to this certificate and ready for Preview, PDF & Word.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load signature.",
      });
    } finally {
      setUploadingAssetKind(null);
    }
  }

  const pdfFileName = useMemo(
    () =>
      buildCertificateFileName({
        repNo: payload.repNo,
        workOrderNo: payload.workOrderNo,
        panelDescription: payload.panelDescription,
        ext: "pdf",
      }),
    [payload.repNo, payload.workOrderNo, payload.panelDescription]
  );

  const docxFileName = useMemo(
    () =>
      buildCertificateFileName({
        repNo: payload.repNo,
        workOrderNo: payload.workOrderNo,
        panelDescription: payload.panelDescription,
        ext: "docx",
      }),
    [payload.repNo, payload.workOrderNo, payload.panelDescription]
  );

  async function handleDownloadDocx() {
    setDocxGenerating(true);
    setBanner(null);
    try {
      const res = await fetch("/api/docx/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || "Failed to generate Word document.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = docxFileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Word document generation error.",
      });
    } finally {
      setDocxGenerating(false);
    }
  }

  async function openPdfPreviewFromPayload(triggerDownload = false) {
    setPdfGenerating(true);
    setBanner(null);
    try {
      const res = await fetch("/api/pdf/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || "Failed to generate PDF preview.");
      }
      const blob = await res.blob();
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
      const url = URL.createObjectURL(blob);
      setPdfPreviewUrl(url);
      if (triggerDownload) {
        const link = document.createElement("a");
        link.href = url;
        link.download = pdfFileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "PDF generation error.",
      });
    } finally {
      setPdfGenerating(false);
    }
  }

  async function saveCertificate(targetStatus: "DRAFT" | "FINALIZED") {
    if (readOnly) return;
    setBanner(null);
    setValidationIssues([]);

    if (targetStatus === "FINALIZED") {
      const issues = validateForFinalization(payload);
      if (issues.length > 0) {
        setValidationIssues(issues);
        setStep(issues[0].step);
        setBanner({
          type: "error",
          text: `Cannot finalize certificate yet: ${issues.length} mandatory field(s) missing. See highlighted items below.`,
        });
        return;
      }
    }

    setSaving(true);
    try {
      const endpoint = certificateId
        ? `/api/certificates/${certificateId}`
        : "/api/certificates";
      const method = certificateId ? "PUT" : "POST";

      // Start instant PDF generation/download in parallel with Sheets + Drive persistence
      const pdfTask =
        targetStatus === "FINALIZED"
          ? openPdfPreviewFromPayload(true)
          : Promise.resolve();

      const saveResTask = fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload,
          status: targetStatus,
          changeNote: changeNote.trim() || undefined,
        }),
      });

      const [, res] = await Promise.all([pdfTask, saveResTask]);

      const data = (await res.json()) as {
        certificate?: CertificateRecord;
        revisions?: CertificateRevisionRecord[];
        driveWarning?: string | null;
        error?: string;
        issues?: ValidationIssue[];
        suggestedRepNo?: string;
      };

      if (!res.ok || !data.certificate) {
        if (data.issues) setValidationIssues(data.issues);
        if (data.suggestedRepNo) {
          setRepNoDuplicate({
            isDuplicate: true,
            suggestedRepNo: data.suggestedRepNo,
            existingWorkOrder: null,
          });
        }
        throw new Error(data.error || "Failed to save certificate.");
      }

      const saved = data.certificate;
      const wasNew = !certificateId;
      setCertificateId(saved.id);
      setCertStatus(saved.status);
      setCurrentRevision(saved.currentRevision);
      setDrivePdfUrl(saved.drivePdfUrl || null);
      if (data.revisions) setRevisions(data.revisions);
      setChangeNote("");

      setBanner({
        type: data.driveWarning ? "warning" : "success",
        text:
          targetStatus === "FINALIZED"
            ? data.driveWarning
              ? `Certificate ${saved.repNo} finalized (Rev ${saved.currentRevision}), but Google Drive archival warned: ${data.driveWarning}`
              : saved.drivePdfUrl
              ? `Certificate ${saved.repNo} finalized (Rev ${saved.currentRevision}) and saved to Google Drive.`
              : `Certificate ${saved.repNo} finalized (Rev ${saved.currentRevision}) and PDF downloaded.`
            : `Draft saved (${saved.repNo || "Untitled Draft"}).`,
      });

      if (wasNew && typeof window !== "undefined") {
        window.history.replaceState(null, "", `/certificates/${saved.id}`);
      }
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Save failed.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadToDrive() {
    if (!certificateId || readOnly) return;
    setDriveUploading(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/certificates/${certificateId}/drive`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        certificate?: CertificateRecord;
        revisions?: CertificateRevisionRecord[];
        error?: string;
      };
      if (!res.ok || !data.certificate) {
        throw new Error(data.error || "Google Drive upload failed.");
      }
      setDrivePdfUrl(data.certificate.drivePdfUrl || null);
      if (data.revisions) setRevisions(data.revisions);
      setBanner({
        type: "success",
        text: "Certificate PDF uploaded and linked in Google Drive.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Google Drive upload failed.",
      });
    } finally {
      setDriveUploading(false);
    }
  }

  async function handleDuplicate() {
    if (!certificateId || readOnly) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/certificates/${certificateId}/duplicate`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        certificate?: CertificateRecord;
        error?: string;
      };
      if (!res.ok || !data.certificate) {
        throw new Error(data.error || "Duplicate failed.");
      }
      router.push(`/certificates/${data.certificate.id}`);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to duplicate certificate.",
      });
    } finally {
      setSaving(false);
    }
  }

  const testedSignatures = assets.filter((a) => a.kind === "TESTED_SIGNATURE");
  const witnessedSignatures = assets.filter(
    (a) => a.kind === "WITNESSED_SIGNATURE"
  );
  const companySeals = assets.filter((a) => a.kind === "COMPANY_SEAL");

  const repDateDisplay = formatDisplayDate(payload.certificateDate);

  return (
    <div className="space-y-5">
      {/* Top Status / Excel & Apps Script Strip matching NCR 2.2 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
              certStatus === "FINALIZED"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-amber-50 text-amber-700 border border-amber-200"
            }`}
          >
            {certStatus === "FINALIZED" ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {certStatus === "FINALIZED"
              ? `Finalized · Rev ${currentRevision}`
              : "Draft"}
          </span>

          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
            A4 strictly 2 Pages
          </span>

          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">REP.NO:</span>{" "}
            <span className="font-mono font-semibold text-blue-700">
              {payload.repNo || "—"}
            </span>
          </div>
          <div className="text-xs text-slate-500">
            <span className="font-semibold text-slate-700">REP.DATE:</span>{" "}
            {repDateDisplay}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div ref={excelMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setUpdateExcelMenuOpen((prev) => !prev)}
              disabled={sheetsLoading || excelUploading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition disabled:opacity-50"
            >
              {sheetsLoading || excelUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              Update Excel
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            <input
              ref={excelFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) {
                  handleUploadExcelFile(file);
                }
              }}
            />

            {updateExcelMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-40">
                <button
                  type="button"
                  onClick={() => excelFileInputRef.current?.click()}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-2"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-600" />
                  Upload New Excel / CSV File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUpdateExcelMenuOpen(false);
                    loadWorkOrders(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-blue-600" />
                  Sync from Google Sheet
                </button>
              </div>
            )}
          </div>

          {sheetsData && (
            <>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                  sheetsData.source === "GOOGLE_SHEETS_LIVE" ||
                  sheetsData.source === "EXCEL_UPLOAD"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : sheetsData.source === "OFFLINE_SNAPSHOT"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    sheetsData.source === "GOOGLE_SHEETS_LIVE" ||
                    sheetsData.source === "EXCEL_UPLOAD"
                      ? "bg-emerald-500"
                      : sheetsData.source === "OFFLINE_SNAPSHOT"
                      ? "bg-amber-500"
                      : "bg-rose-500"
                  }`}
                />
                {sheetsData.source === "GOOGLE_SHEETS_LIVE"
                  ? "Apps Script Synced"
                  : sheetsData.source === "EXCEL_UPLOAD"
                  ? "Excel Uploaded"
                  : sheetsData.source === "OFFLINE_SNAPSHOT"
                  ? "Snapshot Mode"
                  : "Sheet Error"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold">
                <span className="h-2 w-2 rounded-full bg-blue-500" />
                {sheetsData.totalWorkOrders} orders
              </span>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowLivePreview((p) => !p)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Eye className="h-3.5 w-3.5" />
            {showLivePreview ? "Hide Preview" : "Preview"}
          </button>

          {certificateId && (
            <>
              <button
                type="button"
                onClick={() => setShowRevisions((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <History className="h-3.5 w-3.5" />
                Rev ({revisions.length || 1})
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={handleDuplicate}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => openPdfPreviewFromPayload(false)}
            disabled={pdfGenerating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition disabled:opacity-60"
          >
            {pdfGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileCheck2 className="h-3.5 w-3.5" />
            )}
            PDF Preview
          </button>
        </div>
      </div>

      {/* Finalized Revision Notice */}
      {certStatus === "FINALIZED" && !readOnly && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-sky-900">
            <span className="font-bold">Revision Protection Active:</span>{" "}
            Saving edits to a finalized certificate creates{" "}
            <span className="font-semibold">Revision {currentRevision + 1}</span>{" "}
            without overwriting earlier finalized versions.
          </div>
          <input
            type="text"
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value)}
            placeholder="Optional revision note (e.g. Updated dimension)"
            className="sm:w-72 rounded-md border border-sky-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0f2b4c]"
          />
        </div>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl p-3.5 border text-sm flex items-start justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : banner.type === "warning"
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <div>
            <p className="font-medium">{banner.text}</p>
            {validationIssues.length > 0 && (
              <ul className="mt-2 list-disc list-inside text-xs space-y-0.5">
                {validationIssues.map((issue) => (
                  <li key={issue.field}>
                    <button
                      type="button"
                      onClick={() => setStep(issue.step)}
                      className="underline hover:no-underline"
                    >
                      Step {issue.step}: {issue.message}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-current opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Revision History Drawer */}
      {showRevisions && certificateId && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="h-4 w-4 text-[#0f2b4c]" />
              Certificate Revision History
            </h3>
            <button
              type="button"
              onClick={() => setShowRevisions(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {revisions.map((rev) => (
              <div
                key={rev.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-bold text-[#0f2b4c]">
                    Rev {rev.revisionNumber}
                  </span>{" "}
                  <span className="text-slate-500">· {rev.status}</span> ·{" "}
                  <span className="font-mono">{rev.repNo}</span>
                  <div className="text-slate-500 mt-0.5">
                    {rev.changeNote} — by {rev.revisedBy || "system"} on{" "}
                    {new Date(rev.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/certificates/${certificateId}/pdf?rev=${rev.revisionNumber}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium"
                  >
                    View PDF
                  </a>
                  <a
                    href={`/api/certificates/${certificateId}/pdf?rev=${rev.revisionNumber}&download=1`}
                    className="px-2.5 py-1 rounded bg-[#0f2b4c] text-white hover:bg-[#173a66] font-medium"
                  >
                    Download
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3-Step Indicator */}
      <div ref={wizardTopRef} className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs scroll-mt-20">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            {
              num: 1 as const,
              title: "STEP 1 – Certificate Information",
              sub: "Work Order, General Info & Technical Details",
            },
            {
              num: 2 as const,
              title: "STEP 2 – Inspection & Testing",
              sub: "General Checks & Main Busbar Details",
            },
            {
              num: 3 as const,
              title: "STEP 3 – Routine Tests & Signatures",
              sub: "HV Readings, Remarks, Signatures & Seal",
            },
          ].map((s) => {
            const active = step === s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => goToStep(s.num)}
                className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                  active
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                <div className="text-xs font-bold tracking-wide">{s.title}</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    active ? "text-blue-100" : "text-slate-500"
                  }`}
                >
                  {s.sub}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Layout: Two-Column Studio (Form Left + Sticky Live Preview Right) */}
      <div
        className={`grid gap-5 items-start ${
          showLivePreview ? "lg:grid-cols-[1fr_1fr]" : "grid-cols-1"
        }`}
      >
        {/* FORM PANEL */}
        <div className="min-w-0 space-y-5">
          {/* =================================================================
              STEP 1 – CERTIFICATE INFORMATION
             ================================================================= */}
          {step === 1 && (
            <div className="space-y-6">
              {/* Work Order & Report Identity Card */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                {/* Sheet Warnings */}
                {sheetsData && sheetsData.warnings.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                    {sheetsData.warnings.map((w, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* SEEPL.WO.NO Searchable Dropdown + Custom Entry */}
                  <div ref={woBoxRef} className="relative md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      SEEPL.WO.NO (Work Order Number)
                      <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <div className="relative">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        disabled={readOnly}
                        value={woDropdownOpen ? woSearch : payload.workOrderNo}
                        onFocus={() => {
                          setWoSearch(payload.workOrderNo);
                          setWoDropdownOpen(true);
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setWoSearch(val);
                          updateField("workOrderNo", val);
                          setWoDropdownOpen(true);
                        }}
                        placeholder="Search or type Work Order No (e.g. SEEPL/137/26-27)"
                        className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15 disabled:bg-slate-100"
                      />
                    </div>

                    {woDropdownOpen && !readOnly && (
                      <div className="absolute z-30 mt-1 w-full max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                        {filteredWorkOrders.length === 0 ? (
                          <div className="px-3.5 py-3 text-xs text-slate-500">
                            No matching Work Order in sheet — custom value{" "}
                            <span className="font-semibold text-slate-800">
                              &quot;{woSearch}&quot;
                            </span>{" "}
                            will be used.
                          </div>
                        ) : (
                          filteredWorkOrders.map((wo) => (
                            <button
                              key={wo.normalizedWorkOrderNo}
                              type="button"
                              onClick={() => handleSelectWorkOrder(wo)}
                              className="w-full text-left px-3.5 py-2 hover:bg-slate-50 transition flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-[#0f2b4c] flex items-center gap-2">
                                  <span>{wo.workOrderNo}</span>
                                  {wo.hasDuplicates && (
                                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-800 font-medium">
                                      Multi-entry
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-600 truncate">
                                  {wo.project || "No project name in sheet"}
                                </div>
                              </div>
                              <span className="text-[11px] font-medium text-slate-500 shrink-0">
                                {wo.panels.length} panel
                                {wo.panels.length === 1 ? "" : "s"}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Single Date Picker (reflects in REP.DATE, Page 1 DATE, Page 3 Date) */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Certificate Date (REP.DATE)
                      <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <input
                      type="date"
                      disabled={readOnly}
                      value={payload.certificateDate}
                      onChange={(e) =>
                        updateField("certificateDate", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Multi-panel selector if selected WO has multiple panels */}
                {selectedWoGroup && selectedWoGroup.panels.length > 1 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <label className="block text-xs font-semibold text-[#0f2b4c] uppercase tracking-wide mb-1.5">
                      Select Panel Item under {selectedWoGroup.workOrderNo} (
                      {selectedWoGroup.panels.length} panels found in sheet)
                    </label>
                    <select
                      disabled={readOnly}
                      onChange={(e) =>
                        handleSelectPanelRow(Number(e.target.value))
                      }
                      defaultValue={selectedWoGroup.panels[0]?.rowIndex}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none"
                    >
                      {selectedWoGroup.panels.map((p) => (
                        <option key={p.rowIndex} value={p.rowIndex}>
                          {p.panelDescription || "(Blank Panel Name)"} — Qty:{" "}
                          {p.quantity}
                          {p.hasMissingFields ? " [Incomplete in Sheet]" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Missing/Incomplete warning for selected WO */}
                {selectedWoGroup && selectedWoGroup.warnings.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Sheet record note: {selectedWoGroup.warnings.join("; ")}. Please
                      verify/edit the fields below.
                    </span>
                  </div>
                )}

                {/* REP.NO & DOC NO */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">
                        REP.NO (Auto: YYYYMM + Work Order)
                        <span className="text-rose-600 ml-0.5">*</span>
                      </label>
                      {repNoManual && !readOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            setRepNoManual(false);
                            updateField(
                              "repNo",
                              generateRepNo(
                                payload.certificateDate,
                                payload.workOrderNo
                              )
                            );
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173a66] hover:underline"
                        >
                          <Sparkles className="h-3 w-3" />
                          Auto-Generate
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.repNo}
                      onChange={(e) => {
                        setRepNoManual(true);
                        updateField("repNo", e.target.value);
                      }}
                      placeholder="e.g. 202612137/26-27"
                      className={`w-full rounded-md border px-3 py-2 text-sm font-mono font-semibold focus:outline-none focus:ring-2 ${
                        repNoDuplicate?.isDuplicate
                          ? "border-rose-400 bg-rose-50/50 text-rose-900 focus:ring-rose-200"
                          : "border-slate-300 bg-white text-slate-900 focus:border-[#173a66] focus:ring-[#173a66]/15"
                      }`}
                    />
                    {repNoDuplicate?.isDuplicate && (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5">
                        <span>
                          Duplicate Report No! Already used
                          {repNoDuplicate.existingWorkOrder
                            ? ` on WO ${repNoDuplicate.existingWorkOrder}`
                            : ""}
                          .
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              setRepNoManual(true);
                              updateField("repNo", repNoDuplicate.suggestedRepNo);
                            }}
                            className="font-semibold underline hover:no-underline text-rose-900"
                          >
                            Use {repNoDuplicate.suggestedRepNo}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">
                        DOC NO (Standard Fixed)
                      </label>
                      {payload.docNo !== STANDARD_FIELD_DEFAULTS.docNo &&
                        !readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              updateField("docNo", STANDARD_FIELD_DEFAULTS.docNo)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173a66]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Default
                          </button>
                        )}
                    </div>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.docNo}
                      onChange={(e) => updateField("docNo", e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none"
                    />
                  </div>
                </div>
              </section>

              {/* General Information Table Fields */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide border-b border-slate-100 pb-2.5">
                  General Information (Page 1)
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Panel Description
                      <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.panelDescription}
                      onChange={(e) =>
                        updateField("panelDescription", e.target.value)
                      }
                      placeholder="e.g. UPS 02-OUT"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Quantity <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.quantity}
                      onChange={(e) => updateField("quantity", e.target.value)}
                      placeholder="e.g. 01"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Client <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.client}
                      onChange={(e) => updateField("client", e.target.value)}
                      placeholder="e.g. M/s. TAICHUANG ENGINEERING INDIA PVT LTD"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Project <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.project}
                      onChange={(e) => updateField("project", e.target.value)}
                      placeholder="e.g. M/s. TSMTGUJARAT"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">
                        Manufacturer (Standard)
                      </label>
                      {payload.manufacturer !==
                        STANDARD_FIELD_DEFAULTS.manufacturer &&
                        !readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                "manufacturer",
                                STANDARD_FIELD_DEFAULTS.manufacturer
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173a66]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Default
                          </button>
                        )}
                    </div>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.manufacturer}
                      onChange={(e) =>
                        updateField("manufacturer", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide">
                        Quality Assurance Plan (Standard)
                      </label>
                      {payload.qualityAssurancePlan !==
                        STANDARD_FIELD_DEFAULTS.qualityAssurancePlan &&
                        !readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                "qualityAssurancePlan",
                                STANDARD_FIELD_DEFAULTS.qualityAssurancePlan
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173a66]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Default
                          </button>
                        )}
                    </div>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.qualityAssurancePlan}
                      onChange={(e) =>
                        updateField("qualityAssurancePlan", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none"
                    />
                  </div>
                </div>
              </section>

              {/* Technical Details Two-Column Table */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="border-b border-slate-100 pb-2.5">
                  <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    Technical Details (Two-Column Specification)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select from dropdown options or type any custom value directly.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Left Column */}
                  <div className="space-y-3.5 bg-slate-50/60 p-4 rounded-lg border border-slate-200/80">
                    <h3 className="text-xs font-bold text-[#0f2b4c] uppercase tracking-wider">
                      Left Column
                    </h3>
                    <ComboboxInput
                      label="Panel Standard"
                      value={payload.panelStandard}
                      onChange={(v) => updateField("panelStandard", v)}
                      options={DROPDOWN_OPTIONS.panelStandard}
                      standardDefault={STANDARD_FIELD_DEFAULTS.panelStandard}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Panel Type"
                      value={payload.panelType}
                      onChange={(v) => updateField("panelType", v)}
                      options={DROPDOWN_OPTIONS.panelType}
                      standardDefault={STANDARD_FIELD_DEFAULTS.panelType}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Rated Voltage"
                      value={payload.ratedVoltage}
                      onChange={(v) => updateField("ratedVoltage", v)}
                      options={DROPDOWN_OPTIONS.ratedVoltage}
                      standardDefault={STANDARD_FIELD_DEFAULTS.ratedVoltage}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Rated Frequency"
                      value={payload.ratedFrequency}
                      onChange={(v) => updateField("ratedFrequency", v)}
                      options={DROPDOWN_OPTIONS.ratedFrequency}
                      standardDefault={STANDARD_FIELD_DEFAULTS.ratedFrequency}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Degree of Protection"
                      value={payload.degreeOfProtection}
                      onChange={(v) => updateField("degreeOfProtection", v)}
                      options={DROPDOWN_OPTIONS.degreeOfProtection}
                      standardDefault={STANDARD_FIELD_DEFAULTS.degreeOfProtection}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Panel Application"
                      value={payload.panelApplication}
                      onChange={(v) => updateField("panelApplication", v)}
                      options={DROPDOWN_OPTIONS.panelApplication}
                      standardDefault={STANDARD_FIELD_DEFAULTS.panelApplication}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Mounting Type"
                      value={payload.mountingType}
                      onChange={(v) => updateField("mountingType", v)}
                      options={DROPDOWN_OPTIONS.mountingType}
                      standardDefault={STANDARD_FIELD_DEFAULTS.mountingType}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Busbar Material"
                      value={payload.busbarMaterial}
                      onChange={(v) => updateField("busbarMaterial", v)}
                      options={DROPDOWN_OPTIONS.busbarMaterial}
                      standardDefault={STANDARD_FIELD_DEFAULTS.busbarMaterial}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="System"
                      value={payload.system}
                      onChange={(v) => updateField("system", v)}
                      options={DROPDOWN_OPTIONS.system}
                      standardDefault={STANDARD_FIELD_DEFAULTS.system}
                      disabled={readOnly}
                    />
                  </div>

                  {/* Right Column */}
                  <div className="space-y-3.5 bg-slate-50/60 p-4 rounded-lg border border-slate-200/80">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-[#0f2b4c] uppercase tracking-wider">
                        Right Column · Incomers / Feeders ({incomersList.length})
                      </h3>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={handleAddIncomer}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition"
                        >
                          <Plus className="h-3 w-3" />
                          Add Incomer
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {incomersList.map((inc, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end bg-white p-2.5 rounded-md border border-slate-200/80"
                        >
                          <ComboboxInput
                            label={
                              idx === 0
                                ? "Incomer / Feeder Label"
                                : `Incomer ${idx + 1} Label`
                            }
                            value={inc.label}
                            onChange={(v) =>
                              handleUpdateIncomer(idx, "label", v)
                            }
                            options={DROPDOWN_OPTIONS.incomerLabel}
                            standardDefault={
                              idx === 0
                                ? STANDARD_FIELD_DEFAULTS.incomerLabel
                                : undefined
                            }
                            disabled={readOnly}
                          />
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                              {idx === 0
                                ? "Rating / Equipment Desc"
                                : `Incomer ${idx + 1} Rating`}
                              <span className="text-rose-600 ml-0.5">*</span>
                            </label>
                            <input
                              type="text"
                              disabled={readOnly}
                              value={inc.description}
                              onChange={(e) =>
                                handleUpdateIncomer(
                                  idx,
                                  "description",
                                  e.target.value
                                )
                              }
                              placeholder="e.g. 2000A FP MDO ACB"
                              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15"
                            />
                          </div>
                          {!readOnly && incomersList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveIncomer(idx)}
                              title="Remove incomer"
                              className="h-[38px] px-2.5 rounded-md border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 inline-flex items-center justify-center transition"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <ComboboxInput
                      label="Cable Entry"
                      value={payload.cableEntry}
                      onChange={(v) => updateField("cableEntry", v)}
                      options={DROPDOWN_OPTIONS.cableEntry}
                      standardDefault={STANDARD_FIELD_DEFAULTS.cableEntry}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Auxiliary Supply"
                      value={payload.auxiliarySupply}
                      onChange={(v) => updateField("auxiliarySupply", v)}
                      options={DROPDOWN_OPTIONS.auxiliarySupply}
                      standardDefault={STANDARD_FIELD_DEFAULTS.auxiliarySupply}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Control Supply"
                      value={payload.controlSupply}
                      onChange={(v) => updateField("controlSupply", v)}
                      options={DROPDOWN_OPTIONS.controlSupply}
                      standardDefault={STANDARD_FIELD_DEFAULTS.controlSupply}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Enclosure Material"
                      value={payload.enclosureMaterial}
                      onChange={(v) => updateField("enclosureMaterial", v)}
                      options={DROPDOWN_OPTIONS.enclosureMaterial}
                      standardDefault={STANDARD_FIELD_DEFAULTS.enclosureMaterial}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Sheet Thickness"
                      value={payload.sheetThickness}
                      onChange={(v) => updateField("sheetThickness", v)}
                      options={DROPDOWN_OPTIONS.sheetThickness}
                      standardDefault={STANDARD_FIELD_DEFAULTS.sheetThickness}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Surface Treatment"
                      value={payload.surfaceTreatment}
                      onChange={(v) => updateField("surfaceTreatment", v)}
                      options={DROPDOWN_OPTIONS.surfaceTreatment}
                      standardDefault={STANDARD_FIELD_DEFAULTS.surfaceTreatment}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Paint Type"
                      value={payload.paintType}
                      onChange={(v) => updateField("paintType", v)}
                      options={DROPDOWN_OPTIONS.paintType}
                      standardDefault={STANDARD_FIELD_DEFAULTS.paintType}
                      disabled={readOnly}
                    />
                    <ComboboxInput
                      label="Paint Shade"
                      value={payload.paintShade}
                      onChange={(v) => updateField("paintShade", v)}
                      options={DROPDOWN_OPTIONS.paintShade}
                      standardDefault={STANDARD_FIELD_DEFAULTS.paintShade}
                      disabled={readOnly}
                    />
                  </div>
                </div>
              </section>

              {/* Standard Test Detail */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    Test Detail (Standard Page 1 Table)
                  </h2>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        updateField("testDetails", [...STANDARD_TEST_DETAILS])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#173a66] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore Standard
                    </button>
                  )}
                </div>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {payload.testDetails.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-3 px-3 py-2">
                      <span className="w-7 text-center text-xs font-bold text-slate-500">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item}
                        onChange={(e) => {
                          const copy = [...payload.testDetails];
                          copy[idx] = e.target.value;
                          updateField("testDetails", copy);
                        }}
                        className="flex-1 text-sm text-slate-800 bg-transparent focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* =================================================================
              STEP 2 – INSPECTION AND TESTING DETAILS (PAGE 2)
             ================================================================= */}
          {step === 2 && (
            <div className="space-y-6">
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                      1. GENERAL AND FUNCTIONAL CHECKS (Page 2)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enter panel GA dimensions and verify standard observations &amp;
                      remarks. Every field is editable.
                    </p>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        updateField("checks", {
                          ...STANDARD_FIELD_DEFAULTS.checks,
                          dimensionHeightWithBase:
                            payload.checks.dimensionHeightWithBase,
                          dimensionWidthWithoutDoor:
                            payload.checks.dimensionWidthWithoutDoor,
                          dimensionDepthWithoutDoor:
                            payload.checks.dimensionDepthWithoutDoor,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore Standard Checks
                    </button>
                  )}
                </div>

                {/* Dimensions Row */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="text-xs font-bold text-[#0f2b4c] uppercase tracking-wide">
                    Dimension of Panel as per GA drawing
                    <span className="text-rose-600 ml-0.5">*</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Height with base
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={payload.checks.dimensionHeightWithBase}
                        onChange={(e) =>
                          updateCheck("dimensionHeightWithBase", e.target.value)
                        }
                        placeholder="e.g. 2000+75mm"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Width without door
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={payload.checks.dimensionWidthWithoutDoor}
                        onChange={(e) =>
                          updateCheck("dimensionWidthWithoutDoor", e.target.value)
                        }
                        placeholder="e.g. 1600mm"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Depth without door
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={payload.checks.dimensionDepthWithoutDoor}
                        onChange={(e) =>
                          updateCheck("dimensionDepthWithoutDoor", e.target.value)
                        }
                        placeholder="e.g. 1000mm"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <ComboboxInput
                      label="Remarks"
                      value={payload.checks.dimensionRemarks}
                      onChange={(v) => updateCheck("dimensionRemarks", v)}
                      options={DROPDOWN_OPTIONS.remarksOptions}
                      standardDefault="OK"
                      disabled={readOnly}
                    />
                  </div>
                </div>

                {/* Standard Functional Checks Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                      <tr>
                        <th className="text-left px-3 py-2.5 font-semibold w-[36%]">
                          Description
                        </th>
                        <th className="text-left px-3 py-2.5 font-semibold w-[40%]">
                          Observation
                        </th>
                        <th className="text-left px-3 py-2.5 font-semibold w-[24%]">
                          Remarks
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(
                        [
                          {
                            label: "Paint Thickness",
                            obsKey: "paintThicknessObs",
                            remKey: "paintThicknessRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.paintThicknessObs,
                          },
                          {
                            label: "BOM Verification",
                            obsKey: "bomVerificationObs",
                            remKey: "bomVerificationRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.bomVerificationObs,
                          },
                          {
                            label: "Calibration of Instruments",
                            obsKey: "calibrationObs",
                            remKey: "calibrationRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.calibrationObs,
                          },
                          {
                            label: "Door Operation",
                            obsKey: "doorOperationObs",
                            remKey: "doorOperationRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.doorOperationObs,
                          },
                          {
                            label: "Breaker Operation",
                            obsKey: "breakerOperationObs",
                            remKey: "breakerOperationRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.breakerOperationObs,
                          },
                          {
                            label: "Metering",
                            obsKey: "meteringObs",
                            remKey: "meteringRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.meteringObs,
                            options: DROPDOWN_OPTIONS.meteringObs,
                          },
                          {
                            label: "Interlocks",
                            obsKey: "interlocksObs",
                            remKey: "interlocksRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.interlocksObs,
                            options: DROPDOWN_OPTIONS.interlocksObs,
                          },
                          {
                            label: "Power Circuit & Control circuit",
                            obsKey: "powerControlCircuitObs",
                            remKey: "powerControlCircuitRemarks",
                            defObs:
                              STANDARD_FIELD_DEFAULTS.checks.powerControlCircuitObs,
                          },
                          {
                            label: "Earthing",
                            obsKey: "earthingObs",
                            remKey: "earthingRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.earthingObs,
                          },
                          {
                            label: "Functional test",
                            obsKey: "functionalTestObs",
                            remKey: "functionalTestRemarks",
                            defObs: STANDARD_FIELD_DEFAULTS.checks.functionalTestObs,
                          },
                        ] as const
                      ).map((row) => (
                        <tr key={row.label} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2.5 font-medium text-slate-800">
                            {row.label}
                          </td>
                          <td className="px-3 py-2">
                            {"options" in row && row.options ? (
                              <ComboboxInput
                                value={payload.checks[row.obsKey]}
                                onChange={(v) => updateCheck(row.obsKey, v)}
                                options={row.options}
                                standardDefault={row.defObs}
                                disabled={readOnly}
                              />
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  disabled={readOnly}
                                  value={payload.checks[row.obsKey]}
                                  onChange={(e) =>
                                    updateCheck(row.obsKey, e.target.value)
                                  }
                                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                                />
                                {payload.checks[row.obsKey] !== row.defObs &&
                                  !readOnly && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateCheck(row.obsKey, row.defObs)
                                      }
                                      title="Restore standard default"
                                      className="p-1.5 text-[#173a66] hover:bg-slate-100 rounded"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <ComboboxInput
                              value={payload.checks[row.remKey]}
                              onChange={(v) => updateCheck(row.remKey, v)}
                              options={DROPDOWN_OPTIONS.remarksOptions}
                              standardDefault="OK"
                              disabled={readOnly}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* MAIN BUSBAR DETAILS */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                      MAIN BUSBAR DETAILS
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Standard defaults populated from SEEPL template; edit as
                      required.
                    </p>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        updateCheck(
                          "busbarPhase",
                          STANDARD_FIELD_DEFAULTS.checks.busbarPhase
                        );
                        updateCheck(
                          "busbarNeutral",
                          STANDARD_FIELD_DEFAULTS.checks.busbarNeutral
                        );
                        updateCheck(
                          "busbarEarth",
                          STANDARD_FIELD_DEFAULTS.checks.busbarEarth
                        );
                        updateCheck("busbarRemarks", "OK");
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#173a66] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore Defaults
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      PHASE
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.checks.busbarPhase}
                      onChange={(e) => updateCheck("busbarPhase", e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      NEUTRAL
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.checks.busbarNeutral}
                      onChange={(e) =>
                        updateCheck("busbarNeutral", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      EARTH
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.checks.busbarEarth}
                      onChange={(e) => updateCheck("busbarEarth", e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <ComboboxInput
                    label="Remarks"
                    value={payload.checks.busbarRemarks}
                    onChange={(v) => updateCheck("busbarRemarks", v)}
                    options={DROPDOWN_OPTIONS.remarksOptions}
                    standardDefault="OK"
                    disabled={readOnly}
                  />
                </div>
              </section>
            </div>
          )}

          {/* =================================================================
              STEP 3 – ROUTINE TESTS, RESULTS & SIGNATURES (PAGE 2)
             ================================================================= */}
          {step === 3 && (
            <div className="space-y-6">
              {/* 2. ROUTINE TESTS */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                      2. ROUTINE TESTS (Insulation Resistance Readings)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Before &amp; After High Voltage Test Readings (Default: &gt;200
                      MΩ).
                    </p>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        updateField(
                          "beforeHvReadings",
                          createDefaultRoutineReadings()
                        );
                        updateField(
                          "afterHvReadings",
                          createDefaultRoutineReadings()
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset All to &gt;200 MΩ
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* BEFORE HV */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-slate-100 px-3 py-2 text-xs font-bold text-[#0f2b4c] uppercase tracking-wide border-b border-slate-200">
                      Before High Voltage Test Readings
                    </div>
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold w-24">
                            Phases
                          </th>
                          <th className="px-3 py-2 text-left font-semibold">
                            Readings
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {ROUTINE_TEST_PHASES.map((phase: RoutineTestPhase) => (
                          <tr key={`before-${phase}`}>
                            <td className="px-3 py-1.5 font-semibold text-slate-700">
                              {phase}
                            </td>
                            <td className="px-3 py-1.5">
                              <input
                                type="text"
                                disabled={readOnly}
                                value={payload.beforeHvReadings[phase]}
                                onChange={(e) =>
                                  updateField("beforeHvReadings", {
                                    ...payload.beforeHvReadings,
                                    [phase]: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-slate-300 px-2.5 py-1 text-sm"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* AFTER HV */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="bg-slate-100 px-3 py-2 text-xs font-bold text-[#0f2b4c] uppercase tracking-wide border-b border-slate-200">
                      After High Voltage Test Readings
                    </div>
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold w-24">
                            Phases
                          </th>
                          <th className="px-3 py-2 text-left font-semibold">
                            Readings
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {ROUTINE_TEST_PHASES.map((phase: RoutineTestPhase) => (
                          <tr key={`after-${phase}`}>
                            <td className="px-3 py-1.5 font-semibold text-slate-700">
                              {phase}
                            </td>
                            <td className="px-3 py-1.5">
                              <input
                                type="text"
                                disabled={readOnly}
                                value={payload.afterHvReadings[phase]}
                                onChange={(e) =>
                                  updateField("afterHvReadings", {
                                    ...payload.afterHvReadings,
                                    [phase]: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-slate-300 px-2.5 py-1 text-sm"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="max-w-sm">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                    Routine Test Result
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={payload.routineTestResult}
                    onChange={(e) =>
                      updateField("routineTestResult", e.target.value)
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </section>

              {/* 3. HIGH VOLTAGE BREAK DOWN TEST */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    3. High Voltage Break Down Test
                  </h2>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        updateField(
                          "hvTestDescription",
                          STANDARD_FIELD_DEFAULTS.hvTestDescription
                        );
                        updateField(
                          "hvTestResult",
                          STANDARD_FIELD_DEFAULTS.hvTestResult
                        );
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#173a66] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore Default
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Test Description
                    </label>
                    <textarea
                      rows={2}
                      disabled={readOnly}
                      value={payload.hvTestDescription}
                      onChange={(e) =>
                        updateField("hvTestDescription", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Result
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.hvTestResult}
                      onChange={(e) =>
                        updateField("hvTestResult", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                </div>
              </section>

              {/* TEST REMARKS, SIGNATURES & COMPANY SEAL */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide border-b border-slate-100 pb-2.5">
                  TEST REMARKS, SIGNATURES &amp; OFFICIAL SEAL
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Test Remarks Statement
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={payload.testRemarksText}
                      onChange={(e) =>
                        updateField("testRemarksText", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Final Test Date (Updates REP.DATE on all pages)
                      <span className="text-rose-600 ml-0.5">*</span>
                    </label>
                    <input
                      type="date"
                      disabled={readOnly}
                      value={payload.certificateDate}
                      onChange={(e) =>
                        updateField("certificateDate", e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {/* Tested By & Witnessed By */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Tested By Card */}
                  <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/60">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                        Tested By <span className="text-rose-600 ml-0.5">*</span>
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={payload.testedBy}
                        onChange={(e) => updateField("testedBy", e.target.value)}
                        placeholder="e.g. Mr. BALAJI.G"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                        Tested By Signature
                      </label>
                      <select
                        disabled={readOnly}
                        value={payload.testedBySignatureId || ""}
                        onChange={(e) => {
                          const id = e.target.value || null;
                          updateField("testedBySignatureId", id);
                          const matched = testedSignatures.find((a) => a.id === id);
                          if (matched?.personName && !payload.testedBy.trim()) {
                            updateField("testedBy", matched.personName);
                          }
                        }}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">-- Select Saved Signature --</option>
                        {testedSignatures.map((sig) => (
                          <option key={sig.id} value={sig.id}>
                            {sig.label}
                            {sig.isDefault ? " (Default)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="h-14 w-36 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center p-1">
                        {resolveAssetImageUrl(payload.testedBySignatureId) ? (
                          <img
                            src={resolveAssetImageUrl(payload.testedBySignatureId)!}
                            alt="Tested By Signature"
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            No signature
                          </span>
                        )}
                      </div>

                      {!readOnly && (
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                          {uploadingAssetKind === "TESTED_SIGNATURE" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          Upload PNG/JPG
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) {
                                handleUploadSignature(file, "TESTED_SIGNATURE");
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>

                    {!readOnly && (
                      <SignaturePad
                        label="Or Draw Tested By Sign"
                        onSavePng={(file) =>
                          handleUploadSignature(file, "TESTED_SIGNATURE")
                        }
                      />
                    )}
                  </div>

                  {/* Witnessed By Card */}
                  <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/60">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                        Witnessed By <span className="text-rose-600 ml-0.5">*</span>
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={payload.witnessedBy}
                        onChange={(e) =>
                          updateField("witnessedBy", e.target.value)
                        }
                        placeholder="e.g. Mr. PALANI.A"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                        Witnessed By Signature
                      </label>
                      <select
                        disabled={readOnly}
                        value={payload.witnessedBySignatureId || ""}
                        onChange={(e) => {
                          const id = e.target.value || null;
                          updateField("witnessedBySignatureId", id);
                          const matched = witnessedSignatures.find(
                            (a) => a.id === id
                          );
                          if (matched?.personName && !payload.witnessedBy.trim()) {
                            updateField("witnessedBy", matched.personName);
                          }
                        }}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">-- Select Saved Signature --</option>
                        {witnessedSignatures.map((sig) => (
                          <option key={sig.id} value={sig.id}>
                            {sig.label}
                            {sig.isDefault ? " (Default)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="h-14 w-36 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center p-1">
                        {resolveAssetImageUrl(payload.witnessedBySignatureId) ? (
                          <img
                            src={resolveAssetImageUrl(payload.witnessedBySignatureId)!}
                            alt="Witnessed By Signature"
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            No signature
                          </span>
                        )}
                      </div>

                      {!readOnly && (
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                          {uploadingAssetKind === "WITNESSED_SIGNATURE" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          Upload PNG/JPG
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) {
                                handleUploadSignature(file, "WITNESSED_SIGNATURE");
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>

                    {!readOnly && (
                      <SignaturePad
                        label="Or Draw Witnessed By Sign"
                        onSavePng={(file) =>
                          handleUploadSignature(file, "WITNESSED_SIGNATURE")
                        }
                      />
                    )}
                  </div>
                </div>

                {/* Company Seal */}
                <div className="border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/40">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">
                      Official SEEPL Company Seal (Center Bottom of Page 2)
                    </label>
                    <p className="text-xs text-slate-500">
                      Administrators manage official company seals in{" "}
                      <span className="font-semibold text-slate-700">Settings</span>.
                    </p>
                    <select
                      disabled={readOnly}
                      value={
                        payload.companySealId || settings.defaultCompanySealId || ""
                      }
                      onChange={(e) =>
                        updateField("companySealId", e.target.value || null)
                      }
                      className="mt-2 w-full sm:w-72 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="">-- No Seal Selected --</option>
                      {companySeals.map((seal) => (
                        <option key={seal.id} value={seal.id}>
                          {seal.label}
                          {seal.isDefault ? " (Active Default)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="h-20 w-28 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center p-1.5 shrink-0">
                    {resolveAssetImageUrl(
                      payload.companySealId || settings.defaultCompanySealId
                    ) ? (
                      <img
                        src={
                          resolveAssetImageUrl(
                            payload.companySealId || settings.defaultCompanySealId
                          )!
                        }
                        alt="SEEPL Company Seal"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400 text-center">
                        No seal uploaded
                      </span>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Bottom Wizard Action Bar matching NCR 2.2 */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={step === 1}
                  onClick={() =>
                    goToStep(step > 1 ? ((step - 1) as 1 | 2 | 3) : step, true)
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={step === 3}
                  onClick={() =>
                    goToStep(step < 3 ? ((step + 1) as 1 | 2 | 3) : step, true)
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!readOnly && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveCertificate("DRAFT")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Draft
                  </button>
                )}
                {certificateId ? (
                  <button
                    type="button"
                    disabled={driveUploading}
                    onClick={handleUploadToDrive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition"
                  >
                    {driveUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="h-3.5 w-3.5" />
                    )}
                    Save PDF to Drive
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pdfGenerating}
                    onClick={() => openPdfPreviewFromPayload(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                  >
                    {pdfGenerating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileCheck2 className="h-3.5 w-3.5" />
                    )}
                    PDF Preview
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!readOnly && (
                <button
                  type="button"
                  disabled={saving || pdfGenerating}
                  onClick={() => saveCertificate("FINALIZED")}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-rose-600 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50 shadow-xs transition"
                >
                  {saving || pdfGenerating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Download PDF
                </button>
              )}

              <button
                type="button"
                disabled={docxGenerating}
                onClick={handleDownloadDocx}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50 shadow-xs transition"
              >
                {docxGenerating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
                Download Word (.docx)
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
              <div className="flex items-center gap-3 text-slate-500">
                <span>
                  File:{" "}
                  <strong className="text-slate-700">
                    {pdfFileName}
                  </strong>
                </span>
                {drivePdfUrl && (
                  <a
                    href={drivePdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                  >
                    Open in Drive
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Strict 2 Page A4 Layout Guaranteed
              </span>
            </div>
          </div>
        </div>

        {/* STICKY LIVE 2-PAGE DOCUMENT PREVIEW + CLOUD TRACEABILITY CARD */}
        {showLivePreview && (
          <div className="min-w-0 lg:sticky lg:top-20 space-y-4">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Eye className="h-4 w-4 text-blue-600" />
                  <span>Live 2-Page Document Preview</span>
                </div>
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80 text-[11px] font-semibold">
                  {(
                    [
                      { p: 1 as const, label: "Page 1 (Info & Checks)" },
                      { p: 2 as const, label: "Page 2 (Routine & Sign)" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.p}
                      type="button"
                      onClick={() => startTransition(() => setPreviewPage(tab.p))}
                      className={`px-2.5 py-1 rounded-lg transition-colors ${
                        previewPage === tab.p
                          ? "bg-white text-blue-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-100/80 p-1.5 sm:p-2 max-h-[calc(100vh-145px)] overflow-y-auto overflow-x-hidden">
                <CertificatePreview
                  payload={deferredPayload}
                  settings={settings}
                  compact
                  activePage={previewPage}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 text-xs text-slate-700 space-y-1.5">
              <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                Cloud Traceability &amp; Mobile Ready
              </div>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-600 leading-relaxed">
                <li>
                  <strong>Excel / Sheet Sync:</strong> Auto-fills Panel, Client, Project &amp; Quantity from your master Work Order spreadsheet.
                </li>
                <li>
                  <strong>Strict 2-Page A4 PDF:</strong> Exact SEEPL layout, borders, routine test tables, signatures &amp; center-bottom company seal.
                </li>
                <li>
                  <strong>Google Sheets &amp; Drive:</strong> Finalized certificates log to Google Sheets with PDFs archived directly to Google Drive.
                </li>
                <li>
                  <strong>Touch Signatures:</strong> Draw signatures directly with touch/mouse or upload transparent PNG/JPG signature files.
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* ACTUAL PDF PREVIEW MODAL */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Official FAT Certificate PDF Preview — {payload.repNo}
                </h3>
                <p className="text-xs text-slate-500">
                  Generated A4 Portrait PDF ({payload.workOrderNo || "Draft"})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={pdfPreviewUrl}
                  download={pdfFileName}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0f2b4c] text-white text-xs font-semibold hover:bg-[#173a66]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </a>
                <button
                  type="button"
                  onClick={() => pdfIframeRef.current?.contentWindow?.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Certificate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
                  aria-label="Close PDF preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              ref={pdfIframeRef}
              src={pdfPreviewUrl}
              title="SEEPL FAT Certificate PDF Preview"
              className="flex-1 w-full bg-slate-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}
