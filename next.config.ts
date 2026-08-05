import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Keep Turbopack inside this app when another lockfile exists above it.
    root: process.cwd(),
  },
};

export default nextConfig;
