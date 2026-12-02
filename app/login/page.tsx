"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Mail, ShieldCheck, User } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [setupRequired, setSetupRequired] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { user?: unknown; setupRequired?: boolean }) => {
        if (data.user) {
          router.replace("/");
          return;
        }
        setSetupRequired(Boolean(data.setupRequired));
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const endpoint = setupRequired ? "/api/auth/setup" : "/api/auth/login";
      const payload = setupRequired
        ? { email, name, password }
        : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed.");
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        {/* Header */}
        <div className="bg-[#0f2b4c] text-white px-6 py-6 flex items-center gap-4">
          <div className="h-14 w-14 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0">
            <img
              src="/images/seepl-logo.jpg"
              alt="SEEPL Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">
              SEEPL QC Portal
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Factory Acceptance Test Certificate Generator
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {setupRequired
                ? "Initial Administrator Setup"
                : "Sign in to your account"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {setupRequired
                ? "Create the primary administrator account for Saravanan Electricals & Engineering Pvt. Ltd."
                : "Enter your authorized SEEPL credentials to access certificates."}
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          {checking ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#0f2b4c]" />
            </div>
          ) : (
            <>
              {setupRequired && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Administrator Name
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. SEEPL Quality Admin"
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-[#0f2b4c] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@seepl.in"
                    className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-[#0f2b4c] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={setupRequired ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-[#0f2b4c] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f2b4c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173a66] disabled:opacity-50 transition"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {setupRequired ? "Create Admin & Enter Portal" : "Sign In"}
              </button>
            </>
          )}
        </form>
      </div>

      <p className="text-[11px] text-slate-500 mt-5 text-center">
        Saravanan Electricals &amp; Engineering Pvt. Ltd. · Sriperumbudur - 602105
      </p>
    </div>
  );
}
