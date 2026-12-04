"use client";

import React, { useEffect, useState } from "react";
import { MonitorDown, X, CheckCircle2 } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __seeplDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export default function PwaInstallButton() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const nav = window.navigator as Navigator & { standalone?: boolean };
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      nav.standalone === true;
    setIsStandalone(standalone);
    setIsIos(/iPad|iPhone|iPod/.test(nav.userAgent));

    if (window.__seeplDeferredInstallPrompt) {
      setDeferredPrompt(window.__seeplDeferredInstallPrompt);
    }

    // Register service worker so Chrome/Edge/Android expose native PWA install prompt
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-fatal if browser restricts service workers (e.g. private browsing)
      });
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__seeplDeferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const onAppInstalled = () => {
      window.__seeplDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setJustInstalled(true);
      setIsStandalone(true);
      setShowHelpModal(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (isStandalone && !justInstalled) {
    return null;
  }

  async function handleInstallClick() {
    const promptEvent =
      deferredPrompt || window.__seeplDeferredInstallPrompt || null;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === "accepted") {
          window.__seeplDeferredInstallPrompt = null;
          setDeferredPrompt(null);
          setJustInstalled(true);
        }
      } catch {
        setShowHelpModal(true);
      }
      return;
    }
    setShowHelpModal(true);
  }

  return (
    <>
      {justInstalled ? (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          App Installed
        </span>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          title="Install SEEPL FAT Generator as a desktop or mobile app"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
        >
          <MonitorDown className="h-3.5 w-3.5" />
          <span>Install App</span>
        </button>
      )}

      {showHelpModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                  <MonitorDown className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Install SEEPL FAT as App
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Add a standalone app shortcut to your Desktop / Home Screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close install help"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIos ? (
              <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <li>
                  Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> in the top-right corner.
                </li>
              </ol>
            ) : (
              <div className="text-xs text-slate-700 space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <p>
                  <strong>Google Chrome / Microsoft Edge (Windows &amp; Mac):</strong>
                </p>
                <ol className="space-y-1.5 list-decimal pl-4">
                  <li>
                    Click the <strong>Install app</strong> icon on the right side
                    of the browser address bar, <em>or</em>
                  </li>
                  <li>
                    Open the browser menu (<strong>⋮</strong> / <strong>⋯</strong>)
                    &rarr; <strong>Cast, save, and share</strong> (or{" "}
                    <strong>Apps</strong>) &rarr;{" "}
                    <strong>Install SEEPL FAT Certificate Generator</strong>.
                  </li>
                </ol>
                <p className="text-[11px] text-slate-500 pt-1">
                  If you already installed it earlier, check your Desktop or Start
                  Menu for <strong>SEEPL FAT Certificate Generator</strong>.
                </p>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
