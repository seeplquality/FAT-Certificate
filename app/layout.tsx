import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SEEPL | Factory Acceptance Test (FAT) Certificate Generator",
  description:
    "Saravanan Electricals & Engineering Pvt. Ltd. — Official Quality Control Factory Acceptance Test Certificate Management & PDF Generation System.",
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
