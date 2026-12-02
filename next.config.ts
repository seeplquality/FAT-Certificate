import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  outputFileTracingIncludes: {
    "/api/**": ["./public/images/**", "./assets/fonts/**"],
  },
  serverExternalPackages: ["pdfkit"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
