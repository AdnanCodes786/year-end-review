import type { NextFunction, Request, Response } from "express";
import type { AuthedRequest } from "../auth.js";
import { config } from "../config.js";
import { HttpError } from "../http.js";

/** Gives a handler the fields that authentication added to the request. */
export const wrap =
  (fn: (req: AuthedRequest, res: Response) => Promise<void> | void) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res)).catch(next);
  };

/** Server-wide tools that are fine on your own computer but not on a shared server. */
export const localOnly = (_req: Request, _res: Response, next: NextFunction): void => {
  next(config.isProduction ? new HttpError(404, "Not available on this server.") : undefined);
};
