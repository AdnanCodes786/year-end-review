import { Router } from "express";
import { LoginSchema, SignupSchema, loginAccount, loginDemoAccount, registerAccount } from "../auth.js";
import { authRequired, config, firebaseWebConfig, isGeminiConfigured, setRuntimeGeminiKey } from "../config.js";
import { log } from "../logger.js";
import { anonymousLimiter, failedLoginLimiter } from "../rateLimits.js";
import { openSession, persistSession } from "../session.js";
import { SetGeminiKeySchema } from "../types.js";
import { localOnly, wrap } from "./helpers.js";

/** Routes that work without signing in. */
export const publicRoutes = Router();

publicRoutes.get("/config", anonymousLimiter, (_req, res) => {
  res.json({
    authRequired,
    authMode: config.authMode,
    geminiConfigured: isGeminiConfigured(),
    firebase: firebaseWebConfig(),
  });
});

publicRoutes.post(
  "/auth/signup",
  anonymousLimiter,
  wrap(async (req, res) => {
    const body = SignupSchema.parse(req.body);
    res.status(201).json(await registerAccount(body));
  }),
);

publicRoutes.post(
  "/auth/login",
  anonymousLimiter,
  failedLoginLimiter,
  wrap(async (req, res) => {
    const body = LoginSchema.parse(req.body);
    res.json(await loginAccount(body));
  }),
);

publicRoutes.post(
  "/auth/demo",
  anonymousLimiter,
  wrap((_req, res) => {
    res.json(loginDemoAccount());
  }),
);

/** Routes that need a login but no workspace. */
export const accountRoutes = Router();

accountRoutes.get(
  "/auth/me",
  wrap((req, res) => {
    res.json({
      user: {
        uid: req.uid,
        name: req.userName ?? req.email ?? "Engineer",
        email: req.email ?? "",
      },
    });
  }),
);

accountRoutes.get(
  "/logs",
  localOnly,
  wrap((req, res) => {
    const since = Number(req.query.since ?? 0);
    res.json({ entries: log.recent(Number.isFinite(since) ? since : 0), filePath: log.filePath });
  }),
);

accountRoutes.post(
  "/session",
  wrap(async (req, res) => {
    const session = await openSession(req.uid);
    await persistSession(session);
    res.status(201).json({ sessionId: session.id });
  }),
);

accountRoutes.post(
  "/config/gemini",
  localOnly,
  wrap((req, res) => {
    const { apiKey } = SetGeminiKeySchema.parse(req.body);
    setRuntimeGeminiKey(apiKey);
    res.json({ geminiConfigured: isGeminiConfigured() });
  }),
);
