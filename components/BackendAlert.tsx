import React from "react";
import { AlertTriangle } from "lucide-react";

export default function BackendAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-xs">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold">Google Apps Script Connection Notice</p>
          <p className="text-xs leading-relaxed text-amber-900">{message}</p>
          <p className="text-[11px] text-amber-800">
            Verify <code>APPS_SCRIPT_URL</code> (ending in <code>/exec</code>,
            deployed as <em>Execute as: Me</em> and <em>Who has access: Anyone</em>)
            and <code>APPS_SCRIPT_SECRET</code> in Vercel Environment Variables, then
            redeploy. You can also inspect <code>/api/health</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
