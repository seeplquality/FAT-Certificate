"use client";

import React, { useState } from "react";
import { Building2, Loader2, RotateCcw, Save } from "lucide-react";
import { STANDARD_COMPANY_SETTINGS } from "@/lib/defaults";
import { CompanySettings, UserRole } from "@/lib/types";

interface CompanyDetailsClientProps {
  userRole: UserRole;
  initialSettings: CompanySettings;
}

export default function CompanyDetailsClient({
  userRole,
  initialSettings,
}: CompanyDetailsClientProps) {
  const isAdmin = userRole === "ADMIN";
  const [form, setForm] = useState<CompanySettings>(initialSettings);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as {
        settings?: CompanySettings;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        throw new Error(data.error || "Failed to update company details.");
      }
      setForm(data.settings);
      setMessage({
        type: "success",
        text: "SEEPL Company Details & standard document headers saved.",
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Save failed.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      {message && (
        <div
          className={`rounded-xl p-3.5 border text-sm ${
            message.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/seepl-logo.jpg"
              alt="SEEPL Logo"
              className="h-12 w-12 rounded-lg border border-slate-200 object-contain p-1 bg-white"
            />
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#0f2b4c]" />
                Saravanan Electricals &amp; Engineering Pvt. Ltd.
              </h2>
              <p className="text-xs text-slate-500">
                Official header, QAP, and footer specifications printed on every
                FAT Certificate page.
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  ...STANDARD_COMPANY_SETTINGS,
                }))
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#173a66] hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore SEEPL Defaults
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Company Name
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.companyName}
              onChange={(e) =>
                setForm({ ...form, companyName: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Manufacturer Name (Page 1 Table)
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.manufacturerName}
              onChange={(e) =>
                setForm({ ...form, manufacturerName: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Standard DOC NO
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.docNo}
              onChange={(e) => setForm({ ...form, docNo: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Standard Quality Assurance Plan
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.qualityAssurancePlan}
              onChange={(e) =>
                setForm({ ...form, qualityAssurancePlan: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Certificate Footer Line 1
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.footerLine1}
              onChange={(e) =>
                setForm({ ...form, footerLine1: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Certificate Footer Line 2 (Address)
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.footerLine2}
              onChange={(e) =>
                setForm({ ...form, footerLine2: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Official Email ID
            </label>
            <input
              type="email"
              disabled={!isAdmin}
              value={form.footerEmail}
              onChange={(e) =>
                setForm({ ...form, footerEmail: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Default Tested By Name
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.defaultTestedBy}
              onChange={(e) =>
                setForm({ ...form, defaultTestedBy: e.target.value })
              }
              placeholder="e.g. Mr. BALAJI.G"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Default Witnessed By Name
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.defaultWitnessedBy}
              onChange={(e) =>
                setForm({ ...form, defaultWitnessedBy: e.target.value })
              }
              placeholder="e.g. Mr. PALANI.A"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
        </div>

        {isAdmin && (
          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#0f2b4c] text-white text-sm font-semibold hover:bg-[#173a66] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Company Details
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
