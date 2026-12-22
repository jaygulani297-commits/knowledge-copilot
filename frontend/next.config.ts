import type { NextConfig } from "next";

// Set BACKEND_URL to send every /api call to the Express server.
// Without it, /api is served by the in-memory mock in src/mocks.
const backendUrl = process.env.BACKEND_URL;

const nextConfig: NextConfig = {
  // Every screen shows per-user data, so nothing is cached between requests.
  cacheComponents: false,
  agentRules: false,
  // The dev badge would cover the account name in the sidebar.
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async rewrites() {
    return {
      beforeFiles: backendUrl
        ? [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }]
        : [],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
