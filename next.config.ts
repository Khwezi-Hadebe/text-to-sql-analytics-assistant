import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // libpg-query ships a WebAssembly build of the Postgres parser; load it from node_modules
  // at runtime instead of bundling it.
  serverExternalPackages: ["libpg-query", "pg", "pg-copy-streams"],
};

export default nextConfig;
