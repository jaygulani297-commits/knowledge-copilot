import { resolve } from "node:path";

try {
  process.loadEnvFile();
} catch {
  // Containers pass real environment variables and have no .env file.
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}. See .env.example.`);
  return value;
}

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");

export const config = {
  ownerUrl: required("DATABASE_OWNER_URL"),
  appUrl: required("DATABASE_URL"),
  jwtSecret: new TextEncoder().encode(jwtSecret),
  demoLogin: process.env.DEMO_LOGIN === "true",
  secureCookies: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT ?? 4000),
  storageDir: resolve(process.env.STORAGE_DIR ?? "./storage"),
  pythonBin: resolve(process.env.PYTHON_BIN ?? "../ml/.venv/bin/python"),
  mlDir: resolve(process.env.ML_DIR ?? "../ml"),
};
