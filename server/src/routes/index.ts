import { Router } from "express";
import { authenticate, requireSession, type AuthedRequest } from "../auth.js";
import { anonymousLimiter, userLimiter } from "../rateLimits.js";
import { persistSession } from "../session.js";
import { accountRoutes, publicRoutes } from "./account.js";
import { activityRoutes } from "./activities.js";
import { aiRoutes } from "./ai.js";
import { connectionRoutes } from "./connections.js";

/** All /api routes. The order matters: each step below applies to everything after it. */
export const apiRouter = Router();

apiRouter.use(publicRoutes);

apiRouter.use((req, res, next) => {
  void authenticate(req, res, (err?: unknown) => {
    if (err) void anonymousLimiter(req, res, (limitErr?: unknown) => next(limitErr ?? err));
    else next();
  });
});
apiRouter.use(userLimiter);
apiRouter.use(accountRoutes);

apiRouter.use(requireSession);

// Save the workspace before answering any request that may have changed it
apiRouter.use((req, res, next) => {
  if (req.method !== "GET") {
    const send = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode >= 400) return send(body);
      void persistSession((req as AuthedRequest).session!).then(() => send(body));
      return res;
    };
  }
  next();
});

apiRouter.use(connectionRoutes, activityRoutes, aiRoutes);
