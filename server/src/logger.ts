import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "./config.js";

export type LogLevel = "INFO" | "WARN" | "ERROR";

export interface LogEntry {
  id: number;
  ts: string;
  level: LogLevel;
  scope: string;
  message: string;
}

const MAX_BUFFER = 250;
const LOG_FILE = resolve(process.cwd(), "server.log");
const buffer: LogEntry[] = [];
let seq = 1;

/** Redacts any token-like substrings before writing to stdout, disk, or the log buffer. */
export function redact(input: string): string {
  return input
    .replace(/\b(mongodb(?:\+srv)?:\/\/)[^\s/]+@/g, "$1[REDACTED]@")
    .replace(/\bgithub_pat_[A-Za-z0-9_]+\b/g, "github_pat_[REDACTED]")
    .replace(/\bgh[pousr]_[A-Za-z0-9_]+\b/g, "gh_[REDACTED]")
    .replace(/\bATATT[A-Za-z0-9_=-]+/g, "ATATT[REDACTED]")
    .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, "AIza[REDACTED]")
    .replace(/\bya29\.[A-Za-z0-9._-]+\b/g, "ya29.[REDACTED]")
    .replace(/\be360\.[A-Za-z0-9._-]+\b/g, "e360.[REDACTED]")
    .replace(/\b(Bearer|Basic)\s+[^\s"',]+/gi, "$1 [REDACTED]");
}

function write(level: LogLevel, scope: string, rawMessage: string): void {
  const entry: LogEntry = {
    id: seq++,
    ts: new Date().toISOString(),
    level,
    scope,
    message: redact(rawMessage),
  };
  buffer.push(entry);
  if (buffer.length > MAX_BUFFER) buffer.shift();

  const line = `[${entry.ts.slice(11, 23)}] [${entry.level}] [${entry.scope}] ${entry.message}`;
  if (level === "ERROR") console.error(line);
  else console.log(line);

  if (config.isProduction) return; // the host keeps stdout, and its disk is temporary
  try {
    appendFileSync(LOG_FILE, `${line}\n`, "utf8");
  } catch {
    /* ignore file write issues */
  }
}

export const log = {
  info: (scope: string, msg: string) => write("INFO", scope, msg),
  warn: (scope: string, msg: string) => write("WARN", scope, msg),
  error: (scope: string, msg: string) => write("ERROR", scope, msg),
  recent: (sinceId = 0): LogEntry[] => buffer.filter((e) => e.id > sinceId),
  filePath: config.isProduction ? "stdout" : LOG_FILE,
};
