"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { CertificateRecord, UserRole } from "@/lib/types";

interface CertificatesListClientProps {
  userRole: UserRole;
  initialCertificates: CertificateRecord[];
  initialFilters?: {
    q?: string;
    workOrderNo?: string;
    repNo?: string;
    client?: string;
    project?: string;
    fromDate?: string;
    toDate?: string;
    status?: string;
  };
  showFilterBar?: boolean;
}

export default function CertificatesListClient({
  userRole,
  initialCertificates,
  initialFilters = {},
  showFilterBar = true,
}: CertificatesListClientProps) {
  const router = useRouter();
  const [certificates, setCertificates] =
    useState<CertificateRecord[]>(initialCertificates);
  const [loading, setLoading] = useState(false);

  const [workOrderNo, setWorkOrderNo] = useState(
    initialFilters.workOrderNo || ""
  );
  const [repNo, setRepNo] = useState(initialFilters.repNo || "");
  const [client, setClient] = useState(initialFilters.client || "");
  const [project, setProject] = useState(initialFilters.project || "");
  const [fromDate, setFromDate] = useState(initialFilters.fromDate || "");
  const [toDate, setToDate] = useState(initialFilters.toDate || "");
  const [status, setStatus] = useState(initialFilters.status || "ALL");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runSearch = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (workOrderNo.trim()) params.set("workOrderNo", workOrderNo.trim());
      if (repNo.trim()) params.set("repNo", repNo.trim());
      if (client.trim()) params.set("client", client.trim());
      if (project.trim()) params.set("project", project.trim());
      if (fromDate.trim()) params.set("fromDate", fromDate.trim());
      if (toDate.trim()) params.set("toDate", toDate.trim());
      if (status && status !== "ALL") params.set("status", status);

      const res = await fetch(`/api/certificates?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to query certificates.");
      const data = (await res.json()) as { certificates: CertificateRecord[] };
      setCertificates(data.certificates);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  }, [workOrderNo, repNo, client, project, fromDate, toDate, status]);

  useEffect(() => {
    if (
      initialFilters.workOrderNo ||
      initialFilters.repNo ||
      initialFilters.client ||
      initialFilters.project ||
      initialFilters.fromDate ||
      initialFilters.toDate
    ) {
      runSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDuplicate(id: string) {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/certificates/${id}/duplicate`, {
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
      setErrorMsg(err instanceof Error ? err.message : "Duplicate failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string, label: string) {
    if (!window.confirm(`Delete certificate ${label}? This cannot be undone.`)) {
      return;
    }
    setBusyId(id);
    try {
      const res = await fetch(`/api/certificates/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed.");
      setCertificates((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  function clearFilters() {
    setWorkOrderNo("");
    setRepNo("");
    setClient("");
    setProject("");
    setFromDate("");
    setToDate("");
    setStatus("ALL");
    setTimeout(() => {
      fetch("/api/certificates", { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { certificates: CertificateRecord[] }) =>
          setCertificates(d.certificates || [])
        )
        .catch(() => {});
    }, 0);
  }

  return (
    <div className="space-y-5">
      {showFilterBar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Filter &amp; Search FAT Certificates
            </h2>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Work Order Number
              </label>
              <input
                type="text"
                value={workOrderNo}
                onChange={(e) => setWorkOrderNo(e.target.value)}
                placeholder="e.g. SEEPL/137/26-27"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Report Number
              </label>
              <input
                type="text"
                value={repNo}
                onChange={(e) => setRepNo(e.target.value)}
                placeholder="e.g. 202612137/26-27"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Client
              </label>
              <input
                type="text"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="Client name..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Project
              </label>
              <input
                type="text"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                placeholder="Project name..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">All Statuses</option>
                <option value="FINALIZED">Finalized Only</option>
                <option value="DRAFT">Drafts Only</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[#0f2b4c] text-white text-sm font-semibold hover:bg-[#173a66] disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Search
              </button>
            </div>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-4 py-3 text-sm">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Showing{" "}
            <span className="font-bold text-slate-900">
              {certificates.length}
            </span>{" "}
            certificate{certificates.length === 1 ? "" : "s"}
          </span>
          {userRole !== "VIEWER" && (
            <Link
              href="/certificates/new"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f2b4c] text-white font-semibold hover:bg-[#173a66]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              New Certificate
            </Link>
          )}
        </div>

        {certificates.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No matching FAT certificates found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">REP.NO</th>
                  <th className="text-left px-4 py-3 font-semibold">
                    SEEPL.WO.NO
                  </th>
                  <th className="text-left px-4 py-3 font-semibold">
                    Panel / Qty
                  </th>
                  <th className="text-left px-4 py-3 font-semibold">
                    Client / Project
                  </th>
                  <th className="text-left px-4 py-3 font-semibold">Date</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {certificates.map((cert) => (
                  <tr key={cert.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0f2b4c]">
                      {cert.repNo || "—"}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {cert.workOrderNo || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <div className="font-medium text-slate-900">
                        {cert.panelDescription || "—"}
                      </div>
                      <div className="text-slate-500">Qty: {cert.quantity}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div className="font-medium text-slate-800">
                        {cert.client || "—"}
                      </div>
                      <div>{cert.project || "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {cert.repDate}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          cert.status === "FINALIZED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {cert.status} · Rev {cert.currentRevision}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Link
                          href={`/certificates/${cert.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {cert.status === "DRAFT" && userRole !== "VIEWER"
                            ? "Edit Draft"
                            : "Open"}
                        </Link>
                        <a
                          href={`/api/certificates/${cert.id}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3 w-3" />
                          View PDF
                        </a>
                        <a
                          href={`/api/certificates/${cert.id}/pdf?download=1`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2b4c] text-xs font-medium text-white hover:bg-[#173a66]"
                        >
                          <Download className="h-3 w-3" />
                          PDF
                        </a>
                        {cert.drivePdfUrl && (
                          <a
                            href={cert.drivePdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-300 bg-sky-50 text-xs font-medium text-sky-900 hover:bg-sky-100"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Drive
                          </a>
                        )}
                        {userRole !== "VIEWER" && (
                          <button
                            type="button"
                            disabled={busyId === cert.id}
                            onClick={() => handleDuplicate(cert.id)}
                            title="Duplicate into new draft"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        )}
                        {userRole === "ADMIN" && (
                          <button
                            type="button"
                            disabled={busyId === cert.id}
                            onClick={() =>
                              handleDelete(cert.id, cert.repNo || cert.id)
                            }
                            title="Delete certificate"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
