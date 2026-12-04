"use client";

import React from "react";
import Link from "next/link";
import { UserRole } from "@/lib/types";
import PwaInstallButton from "@/components/PwaInstallButton";

export interface AppShellUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

interface AppShellProps {
  user?: AppShellUser;
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  headerRight?: React.ReactNode;
}

export default function AppShell({
  children,
  title,
  subtitle,
  actions,
  headerRight,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-[#f4f7fb] flex flex-col">
      {/* Top Bar matching SEEPL NCR 2.2 Industrial Light UI */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left Brand */}
          <Link href="/" className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-blue-600 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
              <img
                src="/images/seepl-logo.jpg"
                alt="SEEPL"
                className="h-full w-full object-contain bg-white p-0.5"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 truncate">
                  SARAVANAN ELECTRICALS &amp; ENGINEERING
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
                  FAT 1.0
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Factory Acceptance Test Certificate System • Digital Signatures &amp; Drive Traceability
              </p>
            </div>
          </Link>

          {/* Right Status & PWA Install */}
          <div className="flex items-center gap-2 shrink-0">
            <PwaInstallButton />
            {headerRight}
          </div>
        </div>
      </header>

      {/* Optional Sub-Header (used on secondary pages) */}
      {(title || actions) && (
        <div className="bg-white/70 border-b border-slate-200/70">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              {title && (
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  {title}
                </h1>
              )}
              {subtitle && (
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>
              )}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-4 min-w-0">
        {children}
      </main>

      {/* Clean Footer matching NCR 2.2 */}
      <footer className="border-t border-slate-200/80 bg-white/60 py-3 px-4 text-center text-[11px] text-slate-500">
        Saravanan Electricals &amp; Engineering Pvt Ltd • Factory Acceptance Test (FAT) Certificate System • Google Sheets &amp; Drive Integrated
      </footer>
    </div>
  );
}
