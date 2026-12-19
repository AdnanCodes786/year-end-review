import { randomBytes } from "node:crypto";
import "dotenv/config";

const num = (v: string | undefined, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export type AuthMode = "firebase" | "local" | "off";

const isProduction = process.env.NODE_ENV === "production";
const firebaseProjectId = process.env.FIREBASE_PROJECT_ID?.trim() ?? "";

function resolveAuthMode(): AuthMode {
  const raw = process.env.AUTH_MODE?.trim().toLowerCase();
  if (raw === "off") return "off";
  if (raw === "local") return "local";
  if (raw === "firebase") return firebaseProjectId ? "firebase" : "local";
  return firebaseProjectId ? "firebase" : "local";
}

export const config = {
  isProduction,
  port: num(process.env.PORT, 3001),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
  geminiReportModel: process.env.GEMINI_REPORT_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
  // Two attempts must fit in the 120 seconds Vercel allows for a proxied request
  geminiTimeoutMs: num(process.env.GEMINI_TIMEOUT_MS, isProduction ? 55_000 : 90_000),
  firebaseProjectId,
  firebaseWebConfig: process.env.FIREBASE_WEB_CONFIG?.trim() ?? "",
  authMode: resolveAuthMode(),
  authSecret: process.env.AUTH_SECRET?.trim() || randomBytes(32).toString("hex"),
  authSecretSet: Boolean(process.env.AUTH_SECRET?.trim()),
  mongoUri: process.env.MONGODB_URI?.trim() ?? "",
  mongoDbName: process.env.MONGODB_DB?.trim() || "engineering360",
  sessionTtlMs: 2 * 60 * 60 * 1000,
  tokenTtlMs: 8 * 60 * 60 * 1000,
  maxSessions: 200,
};

/** Settings the server must not start without in production. Names only, never values. */
export function productionConfigProblems(): string[] {
  if (!config.isProduction) return [];
  const problems: string[] = [];
  if (!config.mongoUri) problems.push("MONGODB_URI is missing: accounts would be lost on every restart.");
  if (!config.authSecretSet) problems.push("AUTH_SECRET is missing: use the same value as every other server on this database.");
  if (config.authMode === "off") problems.push("AUTH_MODE=off is not allowed in production: everyone would share one workspace.");
  return problems;
}

export const authRequired = config.authMode !== "off";
export const isGeminiConfigured = (): boolean => config.geminiApiKey.length > 0;
export const geminiConfigured = config.geminiApiKey.length > 0;

export function setRuntimeGeminiKey(apiKey: string): void {
  config.geminiApiKey = apiKey.trim();
}

export function firebaseWebConfig(): Record<string, string> | null {
  if (!config.firebaseWebConfig) return null;
  try {
    return JSON.parse(config.firebaseWebConfig) as Record<string, string>;
  } catch {
    return null;
  }
}
