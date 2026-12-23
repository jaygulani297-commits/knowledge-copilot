import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@contract": fileURLToPath(new URL("../frontend/src/types/api.ts", import.meta.url)) } },
  test: {
    globalSetup: "./test/setup.ts",
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // A separate database, so tests never touch demo data.
    env: {
      DATABASE_OWNER_URL: "postgres://kc_owner:dev_owner_password@localhost:5433/kc_test",
      DATABASE_URL: "postgres://kc_app:dev_app_password@localhost:5433/kc_test",
      JWT_SECRET: "test-only-secret-that-is-long-enough-000",
      DEMO_LOGIN: "true",
      MODEL_URL: "",
      STORAGE_DIR: "./storage/test",
    },
  },
});
