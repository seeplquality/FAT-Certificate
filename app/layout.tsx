import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SEEPL | Factory Acceptance Test (FAT) Certificate Generator",
  description:
    "Saravanan Electricals & Engineering Pvt. Ltd. — Official Quality Control Factory Acceptance Test Certificate Management & PDF Generation System.",
  manifest: "/manifest.webmanifest",
  applicationName: "SEEPL FAT",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SEEPL FAT",
  },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
