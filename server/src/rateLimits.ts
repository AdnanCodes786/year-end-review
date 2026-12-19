import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { AuthedRequest } from "./auth.js";
import { config } from "./config.js";
import { DEMO_UID } from "./session.js";

const common = {
  windowMs: 60 * 1000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a moment." },
} as const;

/**
 * The address that called this server. On Render all traffic arrives through Cloudflare, which overwrites
 * `cf-connecting-ip`. `x-forwarded-for` is not used because callers can put their own values in it.
 * For visitors coming through Vercel this is Vercel's address, so several visitors can share it.
 */
export function callerAddress(req: Request): string {
  const viaCloudflare = config.isProduction ? req.header("cf-connecting-ip") : undefined;
  return ipKeyGenerator(viaCloudflare || req.ip || "unknown");
}

/** For requests without a valid login: public routes and rejected tokens. */
export const anonymousLimiter = rateLimit({ ...common, limit: 120, keyGenerator: callerAddress });

function signedInUser(req: Request): string {
  const { uid } = req as AuthedRequest;
  // Everyone using the demo shares one uid, so count each demo login separately
  return uid === DEMO_UID ? `demo:${req.header("authorization") ?? ""}` : `user:${uid}`;
}

/** For signed-in requests. Must run after `authenticate`. Never depends on IP addresses or proxies. */
export const userLimiter = rateLimit({ ...common, limit: 120, keyGenerator: signedInUser });

/** For requests that can call Gemini, because each one costs quota. */
export const aiLimiter = rateLimit({ ...common, limit: 20, keyGenerator: signedInUser });

/** Slows down password guessing on one account, whatever address it comes from. */
export const failedLoginLimiter = rateLimit({
  ...common,
  limit: 10,
  skip: () => !config.isProduction,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = (req.body as { email?: unknown } | undefined)?.email;
    return typeof email === "string" ? `email:${email.trim().toLowerCase()}` : callerAddress(req);
  },
});
