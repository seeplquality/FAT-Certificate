"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Shield,
  Stamp,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";
import {
  AppUser,
  AssetKind,
  SheetsSyncResult,
  StoredAsset,
  UserRole,
} from "@/lib/types";

interface SettingsClientProps {
  currentUserRole: UserRole;
  initialAssets: StoredAsset[];
  initialUsers: AppUser[];
  sheetsSummary: {
    spreadsheetId: string;
    gid: string;
    serviceAccountEmail: string | null;
    configured: boolean;
    offlineSnapshotAllowed: boolean;
  };
  driveSummary: {
    configured: boolean;
    folderId: string | null;
    authMode: "OAUTH2_USER" | "SERVICE_ACCOUNT" | "NONE";
  };
  storageMode: string;
  blobConfigured: boolean;
}

export default function SettingsClient({
  currentUserRole,
  initialAssets,
  initialUsers,
  sheetsSummary,
  driveSummary,
  storageMode,
  blobConfigured,
}: SettingsClientProps) {
  const isAdmin = currentUserRole === "ADMIN";
  const [assets, setAssets] = useState<StoredAsset[]>(initialAssets);
  const [users, setUsers] = useState<AppUser[]>(initialUsers);

  const [uploadKind, setUploadKind] = useState<AssetKind>("COMPANY_SEAL");
  const [uploadLabel, setUploadLabel] = useState("");
  const [uploadPerson, setUploadPerson] = useState("");
  const [uploadDefault, setUploadDefault] = useState(true);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [sheetResult, setSheetResult] = useState<SheetsSyncResult | null>(null);
  const [testingSheet, setTestingSheet] = useState(false);

  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("ENGINEER");
  const [newUserPass, setNewUserPass] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleAssetUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile || !isAdmin) return;
    setUploading(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("kind", uploadKind);
      fd.append("label", uploadLabel || uploadFile.name);
      fd.append("personName", uploadPerson);
      fd.append("isDefault", String(uploadDefault));

      const res = await fetch("/api/assets", { method: "POST", body: fd });
      const data = (await res.json()) as { asset?: StoredAsset; error?: string };
      if (!res.ok || !data.asset) {
        throw new Error(data.error || "Upload failed.");
      }

      setAssets((prev) => {
        const cleaned = uploadDefault
          ? prev.map((a) =>
              a.kind === uploadKind ? { ...a, isDefault: false } : a
            )
          : prev;
        return [data.asset!, ...cleaned];
      });
      setUploadLabel("");
      setUploadPerson("");
      setUploadFile(null);
      setFeedback({
        type: "success",
        text: `${uploadKind.replace("_", " ")} uploaded successfully.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Upload failed.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleSetDefault(id: string, kind: AssetKind) {
    if (!isAdmin) return;
    const res = await fetch(`/api/assets/${id}`, { method: "PATCH" });
    if (res.ok) {
      setAssets((prev) =>
        prev.map((a) =>
          a.kind === kind ? { ...a, isDefault: a.id === id } : a
        )
      );
      setFeedback({ type: "success", text: "Default signature/seal updated." });
    }
  }

  async function handleDeleteAsset(id: string) {
    if (!isAdmin) return;
    const res = await fetch(`/api/assets/${id}`, { method: "DELETE" });
    if (res.ok) {
      setAssets((prev) => prev.filter((a) => a.id !== id));
    }
  }

  async function handleTestSheets() {
    setTestingSheet(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sheets/work-orders?refresh=1", {
        cache: "no-store",
      });
      const data = (await res.json()) as SheetsSyncResult;
      setSheetResult(data);
    } catch {
      setFeedback({ type: "error", text: "Failed to test Google Sheets API." });
    } finally {
      setTestingSheet(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setCreatingUser(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newUserEmail,
          name: newUserName,
          role: newUserRole,
          password: newUserPass,
        }),
      });
      const data = (await res.json()) as { user?: AppUser; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || "User creation failed.");
      }
      setUsers((prev) => [...prev, data.user!]);
      setNewUserEmail("");
      setNewUserName("");
      setNewUserPass("");
      setFeedback({ type: "success", text: `User ${data.user.email} created.` });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create user.",
      });
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleToggleUserActive(u: AppUser) {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, active: !u.active }),
    });
    if (res.ok) {
      const data = (await res.json()) as { users: AppUser[] };
      setUsers(data.users);
    }
  }

  return (
    <div className="space-y-6">
      {!isAdmin && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900 flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            You are signed in as <strong>{currentUserRole}</strong>. Only
            administrators can upload default signatures/company seals or manage
            user accounts.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl p-3.5 border text-sm ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Signatures & Company Seal Management */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Stamp className="h-4 w-4 text-[#0f2b4c]" />
            Authorized Signatures &amp; Official SEEPL Company Seal
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Upload transparent PNG or JPG signature and seal images. The active
            Company Seal is automatically placed at the center bottom of Page 3
            preserving transparency and proportions.
          </p>
        </div>

        {isAdmin && (
          <form
            onSubmit={handleAssetUpload}
            className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Asset Type
              </label>
              <select
                value={uploadKind}
                onChange={(e) => setUploadKind(e.target.value as AssetKind)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              >
                <option value="COMPANY_SEAL">Company Seal</option>
                <option value="TESTED_SIGNATURE">Tested By Signature</option>
                <option value="WITNESSED_SIGNATURE">Witnessed By Signature</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Label
              </label>
              <input
                type="text"
                value={uploadLabel}
                onChange={(e) => setUploadLabel(e.target.value)}
                placeholder="e.g. SEEPL Official Seal"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Authorized Person (Optional)
              </label>
              <input
                type="text"
                value={uploadPerson}
                onChange={(e) => setUploadPerson(e.target.value)}
                placeholder="e.g. Mr. BALAJI.G"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                PNG / JPG Image
              </label>
              <input
                type="file"
                required
                accept="image/png,image/jpeg"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-2.5 file:rounded file:border file:border-slate-300 file:bg-white file:text-xs file:font-semibold"
              />
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={uploadDefault}
                  onChange={(e) => setUploadDefault(e.target.checked)}
                />
                Set Default
              </label>
              <button
                type="submit"
                disabled={uploading || !uploadFile}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#0f2b4c] text-white text-xs font-semibold hover:bg-[#173a66] disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload
              </button>
            </div>
          </form>
        )}

        {/* Saved Assets Grid */}
        {assets.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">
            No signatures or company seals uploaded yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className={`border rounded-lg p-3.5 flex flex-col justify-between gap-3 ${
                  asset.isDefault
                    ? "border-[#0f2b4c] bg-sky-50/30"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {asset.kind.replace("_", " ")}
                    </span>
                    <div className="text-sm font-semibold text-slate-900 mt-1">
                      {asset.label}
                    </div>
                    {asset.personName && (
                      <div className="text-xs text-slate-500">
                        {asset.personName}
                      </div>
                    )}
                  </div>
                  {asset.isDefault && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="h-3 w-3" />
                      Active
                    </span>
                  )}
                </div>

                <div className="h-20 bg-slate-50 border border-slate-200 rounded flex items-center justify-center p-2">
                  <img
                    src={`/api/assets/${asset.id}`}
                    alt={asset.label}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-between text-xs">
                    {!asset.isDefault ? (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(asset.id, asset.kind)}
                        className="font-semibold text-[#173a66] hover:underline"
                      >
                        Set as Active Default
                      </button>
                    ) : (
                      <span className="text-slate-400">Active default</span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset(asset.id)}
                      className="text-rose-600 hover:text-rose-800 inline-flex items-center gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Google Sheets & Persistence Status */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Google Sheets &amp; Vercel Infrastructure Status
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Spreadsheet ID:{" "}
              <code className="bg-slate-100 px-1.5 py-0.5 rounded">
                {sheetsSummary.spreadsheetId}
              </code>{" "}
              (GID: {sheetsSummary.gid})
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestSheets}
            disabled={testingSheet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${testingSheet ? "animate-spin" : ""}`}
            />
            Test &amp; Refresh Sheet Sync
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          <div className="border border-slate-200 rounded-lg p-3.5">
            <div className="font-semibold text-slate-500 uppercase">
              Database Storage
            </div>
            <div className="text-sm font-bold text-slate-900 mt-1">
              {storageMode === "POSTGRES"
                ? "PostgreSQL (Production)"
                : storageMode === "GOOGLE_SHEETS"
                ? "Google Sheets Backend (Production)"
                : storageMode === "LOCAL_FILE"
                ? "Local Dev Persistence (.data)"
                : "Backend Not Configured"}
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5">
            <div className="font-semibold text-slate-500 uppercase">
              Google Drive PDF Archive
            </div>
            <div className="text-sm font-bold text-slate-900 mt-1 truncate">
              {driveSummary.configured
                ? `Enabled (${driveSummary.authMode})`
                : "Not configured (Set GOOGLE_DRIVE_FOLDER_ID)"}
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5">
            <div className="font-semibold text-slate-500 uppercase">
              Signature &amp; Seal Storage
            </div>
            <div className="text-sm font-bold text-slate-900 mt-1">
              {blobConfigured
                ? "Vercel Blob + Database"
                : "Database Persistent Storage"}
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5">
            <div className="font-semibold text-slate-500 uppercase">
              Google Service Account
            </div>
            <div className="text-sm font-bold text-slate-900 mt-1 truncate">
              {sheetsSummary.configured
                ? sheetsSummary.serviceAccountEmail
                : "Not configured (Snapshot fallback)"}
            </div>
          </div>
        </div>

        {sheetResult && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1.5">
            <div>
              <strong>Sync Source:</strong> {sheetResult.source} ·{" "}
              <strong>Worksheet:</strong> {sheetResult.worksheetTitle}
            </div>
            <div>
              <strong>Work Orders:</strong> {sheetResult.totalWorkOrders} ·{" "}
              <strong>Panel Rows:</strong> {sheetResult.totalPanels}
            </div>
            <div>
              <strong>Mapped Headers:</strong> WO=
              {sheetResult.detectedHeaders.workOrderColumn || "—"}, Project=
              {sheetResult.detectedHeaders.projectColumn || "—"}, Panel=
              {sheetResult.detectedHeaders.panelColumn || "—"}, Qty=
              {sheetResult.detectedHeaders.quantityColumn || "—"}, Client=
              {sheetResult.detectedHeaders.clientColumn || "(derived from Project)"}
            </div>
          </div>
        )}
      </section>

      {/* Role-Based User Management (Admin Only) */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#0f2b4c]" />
              Role-Based Access Control (Users)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ADMIN: full settings, seal/signature &amp; user management · ENGINEER:
              create/edit/finalize certificates · VIEWER: read &amp; download PDFs.
            </p>
          </div>

          <form
            onSubmit={handleCreateUser}
            className="grid grid-cols-1 md:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="e.g. Mr. Balaji G"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="qc@seepl.in"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Role
              </label>
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              >
                <option value="ENGINEER">ENGINEER</option>
                <option value="ADMIN">ADMIN</option>
                <option value="VIEWER">VIEWER</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Password (min 8)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newUserPass}
                onChange={(e) => setNewUserPass(e.target.value)}
                placeholder="********"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={creatingUser}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#0f2b4c] text-white text-xs font-semibold hover:bg-[#173a66] disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add User
            </button>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                <tr>
                  <th className="text-left px-4 py-2.5">Name</th>
                  <th className="text-left px-4 py-2.5">Email</th>
                  <th className="text-left px-4 py-2.5">Role</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-right px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {u.name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{u.email}</td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-semibold text-slate-800">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {u.active ? (
                        <span className="text-emerald-700 font-semibold">
                          Active
                        </span>
                      ) : (
                        <span className="text-slate-400">Disabled</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleUserActive(u)}
                        className="text-xs font-semibold text-[#173a66] hover:underline"
                      >
                        {u.active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
