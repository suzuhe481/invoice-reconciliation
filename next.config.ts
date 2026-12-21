import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Agent rules live in CLAUDE.md only; stop `next dev` from writing AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  cacheComponents: true,
  // Native module: load it from node_modules at runtime instead of bundling it.
  serverExternalPackages: ["better-sqlite3"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
