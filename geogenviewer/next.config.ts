import type { NextConfig } from "next";

const staticExport = process.env.GEOGEN_STATIC_EXPORT === "1";
const nextConfig: NextConfig = staticExport ? {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
} : {};

export default nextConfig;
