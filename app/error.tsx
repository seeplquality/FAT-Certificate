"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3 text-rose-700">
          <AlertTriangle className="h-6 w-6 shrink-0" />
          <h2 className="text-base font-bold">Application Error</h2>
        </div>
        <p className="text-sm text-slate-700">
          {error.message || "An unexpected server error occurred."}
        </p>
        {error.digest && (
          <p className="text-xs text-slate-500 font-mono">
            Digest: {error.digest}
          </p>
        )}
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f2b4c] text-white text-xs font-semibold hover:bg-[#173a66]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Open Settings
          </Link>
        </div>
      </div>
    </div>
  );
}
