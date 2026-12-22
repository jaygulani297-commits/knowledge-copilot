import { defineConfig } from "@playwright/test";

// Set E2E_BASE_URL to test a server that is already running.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  // The demo API keeps one shared in-memory store, so specs run one at a time.
  workers: 1,
  use: { baseURL, channel: "chrome" },
  webServer: {
    command: "npm run dev",
    url: `${baseURL}/login`,
    reuseExistingServer: true,
  },
});
