import { log } from "./logger.js";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readUpstreamDetail(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return "";
    try {
      const json = JSON.parse(text) as { message?: unknown; errorMessages?: unknown[] };
      if (typeof json.message === "string" && json.message) return json.message;
      if (Array.isArray(json.errorMessages) && typeof json.errorMessages[0] === "string") return json.errorMessages[0];
    } catch {
      /* plain text */
    }
    return text.slice(0, 180).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

/** Fetch with timeout, structured upstream logging, and safe error details (never includes request headers). */
export async function fetchJson<T>(url: string, init: RequestInit, timeoutMs = 20_000): Promise<T> {
  const parsed = new URL(url);
  const method = init.method ?? "GET";
  const target = `${parsed.host}${parsed.pathname}`;
  const started = Date.now();

  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const ms = Date.now() - started;
    const reason = err instanceof Error ? err.message : "network error";
    log.error("upstream", `${method} ${target} FAILED after ${ms}ms (${reason})`);
    throw new HttpError(502, `Could not reach ${parsed.host} (${reason})`);
  }

  const ms = Date.now() - started;
  if (!res.ok) {
    const detail = await readUpstreamDetail(res);
    const sso = res.headers.get("x-github-sso");
    const rateRem = res.headers.get("x-ratelimit-remaining");
    const extra = [
      detail ? `msg="${detail}"` : "",
      sso ? `x-github-sso="${sso}"` : "",
      rateRem !== null ? `ratelimit-remaining=${rateRem}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    log.warn("upstream", `${method} ${target} -> ${res.status} (${ms}ms) ${extra}`.trim());

    // Use 400 (not 401) for upstream connector credential rejection so it isn't confused with app session expiry
    if (res.status === 401) {
      const why = detail ? `: ${detail}` : "";
      throw new HttpError(400, `${parsed.host} rejected the token/credentials (HTTP 401${why})`);
    }
    if (res.status === 403 || res.status === 429) {
      const ssoHint = sso ? " Your GitHub organization requires SAML SSO authorization for this token." : "";
      const rateHint = rateRem === "0" ? " Rate limit reached—add a read-only token or wait a minute." : "";
      const why = detail ? `: ${detail}.` : ".";
      throw new HttpError(429, `${parsed.host} denied the request (HTTP ${res.status}${why})${ssoHint}${rateHint}`);
    }
    if (res.status === 404) {
      throw new HttpError(404, `Not found on ${parsed.host} (${parsed.pathname})`);
    }
    throw new HttpError(502, `${parsed.host} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }

  log.info("upstream", `${method} ${target} -> ${res.status} (${ms}ms)`);
  return (await res.json()) as T;
}
