"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  FileCheck2,
  FilePlus2,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  X,
} from "lucide-react";
import { UserRole } from "@/lib/types";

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

const NAV_ITEMS = [
  { href: "/", label: "FAT Studio", icon: LayoutDashboard },
  { href: "/certificates/new", label: "New Certificate", icon: FilePlus2 },
  { href: "/certificates", label: "Saved", icon: FileCheck2 },
  { href: "/search", label: "Search", icon: Search },
  { href: "/settings", label: "Settings & Seal", icon: Settings },
  { href: "/company", label: "Company", icon: Building2 },
];

export default function AppShell({
  children,
  title,
  subtitle,
  actions,
  headerRight,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/certificates") {
      return (
        pathname === "/certificates" ||
        (pathname.startsWith("/certificates/") && pathname !== "/certificates/new")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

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

          {/* Desktop Navigation Pills */}
          <nav className="hidden xl:flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/70">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    active
                      ? "bg-white text-blue-700 shadow-xs border border-slate-200/80"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right Status / Mobile Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={() => setMobileOpen((p) => !p)}
              className="xl:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Tablet/Mobile Nav Drawer */}
        {mobileOpen && (
          <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-wrap gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                    active
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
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
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {children}
      </main>

      {/* Clean Footer matching NCR 2.2 */}
      <footer className="border-t border-slate-200/80 bg-white/60 py-3 px-4 text-center text-[11px] text-slate-500">
        Saravanan Electricals &amp; Engineering Pvt Ltd • Factory Acceptance Test (FAT) Certificate System • Google Sheets &amp; Drive Integrated
      </footer>
    </div>
  );
}
