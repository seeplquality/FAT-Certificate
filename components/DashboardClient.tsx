"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FilePlus2,
  FileText,
  Search,
} from "lucide-react";
import { CertificateRecord, UserRole } from "@/lib/types";

interface DashboardClientProps {
  userRole: UserRole;
  totalCount: number;
  monthCount: number;
  draftCount: number;
  finalizedCount: number;
  recentCertificates: CertificateRecord[];
}

export default function DashboardClient({
  userRole,
  totalCount,
  monthCount,
  draftCount,
  finalizedCount,
  recentCertificates,
}: DashboardClientProps) {
  const router = useRouter();
  const [woQuery, setWoQuery] = useState("");

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = woQuery.trim();
    if (!q) {
      router.push("/search");
      return;
    }
    router.push(`/search?workOrderNo=${encodeURIComponent(q)}`);
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total FAT Certificates
            </span>
            <div className="h-9 w-9 rounded-lg bg-[#0f2b4c]/10 flex items-center justify-center text-[#0f2b4c]">
              <FileCheck2 className="h-5 w-5" />
            </div>
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-3">
            {totalCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            All saved drafts &amp; finalized records
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Generated This Month
            </span>
            <div className="h-9 w-9 rounded-lg bg-sky-50 flex items-center justify-center text-sky-700">
              <CalendarDays className="h-5 w-5" />
            </div>
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-3">
            {monthCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Certificates dated or created this month
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Finalized Releases
            </span>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-3">
            {finalizedCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Revision-tracked QC certificates
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Saved Drafts
            </span>
            <div className="h-9 w-9 rounded-lg bg-amber-50 flex items-center justify-center text-amber-700">
              <FileText className="h-5 w-5" />
            </div>
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-3">
            {draftCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            In-progress inspections awaiting sign-off
          </p>
        </div>
      </div>

      {/* Quick Search by Work Order + Quick Create */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={handleSearchSubmit}
          className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Search by Work Order Number
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Quickly locate saved FAT certificates by SEEPL.WO.NO (e.g.
              SEEPL/137/26-27 or 156-1A).
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={woQuery}
                onChange={(e) => setWoQuery(e.target.value)}
                placeholder="Enter SEEPL Work Order Number..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0f2b4c] text-white text-sm font-semibold hover:bg-[#173a66] transition"
            >
              Search Certificates
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        <div className="bg-gradient-to-br from-[#0f2b4c] to-[#173a66] text-white rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-sky-100">
              Quick Create Certificate
            </h2>
            <p className="text-xs text-slate-200 mt-1 leading-relaxed">
              Pull Work Order details directly from the SEEPL Google Sheet,
              verify test results, and generate the 3-page FAT PDF.
            </p>
          </div>
          {userRole !== "VIEWER" ? (
            <Link
              href="/certificates/new"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-[#0f2b4c] text-sm font-bold hover:bg-slate-100 transition shadow-xs"
            >
              <FilePlus2 className="h-4 w-4" />
              Create New FAT Certificate
            </Link>
          ) : (
            <div className="text-xs text-sky-200 bg-white/10 rounded-lg px-3 py-2">
              Signed in with Viewer (read-only) role.
            </div>
          )}
        </div>
      </div>

      {/* Recent Certificates Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Recent FAT Certificates
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest certificates prepared and stored in the SEEPL QC database.
            </p>
          </div>
          <Link
            href="/certificates"
            className="text-xs font-semibold text-[#173a66] hover:underline inline-flex items-center gap-1"
          >
            View All
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentCertificates.length === 0 ? (
          <div className="p-10 text-center">
            <FileCheck2 className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">
              No FAT Certificates generated yet
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Create your first certificate from the SEEPL Work Order Google Sheet.
            </p>
            {userRole !== "VIEWER" && (
              <Link
                href="/certificates/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2b4c] text-white text-xs font-semibold hover:bg-[#173a66]"
              >
                <FilePlus2 className="h-4 w-4" />
                Create First Certificate
              </Link>
            )}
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
                    Panel Description
                  </th>
                  <th className="text-left px-4 py-3 font-semibold">
                    Client / Project
                  </th>
                  <th className="text-left px-4 py-3 font-semibold">Date</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recentCertificates.map((cert) => (
                  <tr key={cert.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0f2b4c]">
                      {cert.repNo || "—"}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {cert.workOrderNo || "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {cert.panelDescription || "—"}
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
                        {cert.status} · R{cert.currentRevision}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/certificates/${cert.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open
                        </Link>
                        <a
                          href={`/api/certificates/${cert.id}/pdf?download=1`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2b4c] text-xs font-medium text-white hover:bg-[#173a66]"
                        >
                          <Download className="h-3 w-3" />
                          PDF
                        </a>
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
