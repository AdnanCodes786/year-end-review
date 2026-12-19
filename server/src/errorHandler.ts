import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { HttpError } from "./http.js";
import { log } from "./logger.js";

/** Status of a request Express itself rejected, such as malformed JSON (400) or a body that is too large (413). */
function rejectedRequestStatus(err: unknown): number | null {
  const status = err instanceof Error && "status" in err ? err.status : null;
  return typeof status === "number" && status >= 400 && status < 500 ? status : null;
}

/** Answers every failed request with `{ error }`. Unexpected errors are logged and never shown to the caller. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const request = `${req.method} ${req.originalUrl}`;
  if (err instanceof ZodError) {
    const message = err.issues[0]?.message ?? "Invalid request payload";
    log.warn("error", `${request} validation failed: ${message}`);
    res.status(400).json({ error: message });
    return;
  }
  if (err instanceof HttpError) {
    log.warn("error", `${request} -> ${err.status}: ${err.message}`);
    res.status(err.status).json({ error: err.message });
    return;
  }
  const status = rejectedRequestStatus(err);
  if (status) {
    log.warn("error", `${request} -> ${status}`);
    res.status(status).json({ error: status === 413 ? "The request is too large." : "The request could not be read." });
    return;
  }
  log.error("error", `${request} unhandled: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  res.status(500).json({ error: "Internal server error" });
}
