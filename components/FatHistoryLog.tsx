"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  History,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { CertificateRecord } from "@/lib/types";

interface FatHistoryLogProps {
  initialCertificates: CertificateRecord[];
}

export default function FatHistoryLog({
  initialCertificates,
}: FatHistoryLogProps) {
  const router = useRouter();
  const [certificates, setCertificates] =
    useState<CertificateRecord[]>(initialCertificates);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  async function refreshHistory() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/certificates", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { certificates: CertificateRecord[] };
        setCertificates(data.certificates || []);
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDuplicate(id: string) {
    setDuplicatingId(id);
    try {
      const res = await fetch(`/api/certificates/${id}/duplicate`, {
        method: "POST",
      });
      const data = (await res.json()) as { certificate?: CertificateRecord };
      if (res.ok && data.certificate) {
        router.push(`/certificates/${data.certificate.id}`);
      }
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleDelete(cert: CertificateRecord) {
    setDeletingId(cert.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/certificates/${cert.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        driveTrashed?: number;
        driveWarning?: string | null;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete certificate.");
      }

      setCertificates((prev) => prev.filter((item) => item.id !== cert.id));
      setConfirmDeleteId(null);

      if (data.driveWarning) {
        setNotice({ type: "warning", text: data.driveWarning });
      } else if (data.driveTrashed && data.driveTrashed > 0) {
        setNotice({
          type: "success",
          text: `Deleted ${cert.repNo || "certificate"} and moved ${data.driveTrashed} Drive file(s) to Trash.`,
        });
      } else {
        setNotice({
          type: "success",
          text: `Deleted ${cert.repNo || "certificate"} from FAT history.`,
        });
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return certificates;
    return certificates.filter(
      (c) =>
        c.repNo.toLowerCase().includes(q) ||
        c.workOrderNo.toLowerCase().includes(q) ||
        c.panelDescription.toLowerCase().includes(q) ||
        c.client.toLowerCase().includes(q) ||
        c.project.toLowerCase().includes(q)
    );
  }, [certificates, query]);

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden mt-6">
      {/* Header */}
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <History className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Generated FAT History Log
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-100">
                {certificates.length} Certificate
                {certificates.length === 1 ? "" : "s"} Issued
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Persistent tracking ensures Report Numbers stay unique with full revision traceability
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refreshHistory}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((p) => !p)}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
            aria-label="Toggle history"
          >
            {collapsed ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-5 space-y-4">
          {notice && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center justify-between gap-2 ${
                notice.type === "error"
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : notice.type === "warning"
                  ? "bg-amber-50 text-amber-900 border-amber-200"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200"
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="font-bold opacity-60 hover:opacity-100"
              >
                ×
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search history by Rep No, WO No, Panel, Client, Project..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <span className="text-xs text-slate-500">
              Showing <strong>{filtered.length}</strong> of{" "}
              <strong>{certificates.length}</strong> records
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No FAT certificates match your search yet. Create one above to log it here.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="text-left px-3.5 py-2.5 font-bold">REP NO</th>
                    <th className="text-left px-3.5 py-2.5 font-bold">
                      WO NO (`SEEPL.WO.NO`)
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-bold">
                      PANEL NAME
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-bold">
                      CLIENT / PROJECT
                    </th>
                    <th className="text-left px-3.5 py-2.5 font-bold">DATE</th>
                    <th className="text-left px-3.5 py-2.5 font-bold">STATUS</th>
                    <th className="text-left px-3.5 py-2.5 font-bold">
                      DRIVE &amp; PDF FILES
                    </th>
                    <th className="text-right px-3.5 py-2.5 font-bold">
                      ACTIONS
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((cert) => (
                    <tr key={cert.id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100 font-mono font-semibold">
                          {cert.repNo || "DRAFT"}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800">
                        {cert.workOrderNo || "—"}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">
                        <span className="font-medium">
                          {cert.panelDescription || "—"}
                        </span>{" "}
                        <span className="text-slate-400">
                          (Qty: {cert.quantity})
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        <div className="font-medium text-slate-800 truncate max-w-[220px]">
                          {cert.client || "—"}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                          {cert.project || "—"}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {cert.repDate}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            cert.status === "FINALIZED"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}
                        >
                          {cert.status} R{cert.currentRevision}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={`/api/certificates/${cert.id}/docx`}
                            className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[10px] hover:bg-blue-100"
                          >
                            DOCX
                          </a>
                          <a
                            href={`/api/certificates/${cert.id}/pdf?download=1`}
                            className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[10px] hover:bg-rose-100"
                          >
                            PDF
                          </a>
                          {cert.drivePdfUrl && (
                            <a
                              href={cert.drivePdfUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px] hover:bg-emerald-100 inline-flex items-center gap-0.5"
                            >
                              DRIVE
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {confirmDeleteId === cert.id ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingId === cert.id}
                                onClick={() => handleDelete(cert)}
                                className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                {deletingId === cert.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === cert.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <Link
                                href={`/certificates/${cert.id}`}
                                className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100"
                              >
                                Open
                              </Link>
                              <button
                                type="button"
                                disabled={duplicatingId === cert.id}
                                onClick={() => handleDuplicate(cert.id)}
                                title="Duplicate into new draft"
                                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                              >
                                {duplicatingId === cert.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(cert.id)}
                                title={
                                  cert.drivePdfUrl
                                    ? "Delete from history & Google Drive"
                                    : "Delete from history"
                                }
                                className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 transition"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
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
      )}
    </section>
  );
}
