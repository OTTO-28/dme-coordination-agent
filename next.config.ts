import type { NextConfig } from "next";

/**
 * Cache Components is off: every page reads live case state from Postgres and
 * nothing is cacheable. See docs/research/nextjs-notes.md.
 */
const nextConfig: NextConfig = {
  // PGlite loads WASM and data files at runtime; bundling breaks that. (pg is external by default.)
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
};

export default nextConfig;
