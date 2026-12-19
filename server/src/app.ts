import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { log } from "./logger.js";
import { errorHandler } from "./errorHandler.js";
import { apiRouter } from "./routes/index.js";

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin.split(",").map((s) => s.trim()),
      credentials: false,
    }),
  );
  app.use("/api/import", express.json({ limit: "1mb" })); // whole files
  app.use(express.json({ limit: "256kb" }));

  // Request logger. Reading the log is not logged itself.
  app.use((req, res, next) => {
    if (req.path === "/api/logs") {
      next();
      return;
    }
    const started = Date.now();
    res.on("finish", () => {
      const ms = Date.now() - started;
      const line = `${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`;
      if (res.statusCode >= 500) log.error("http", line);
      else if (res.statusCode >= 400) log.warn("http", line);
      else log.info("http", line);
    });
    next();
  });

  if (config.isProduction) {
    app.use("/api", (_req, res, next) => {
      res.set("Cache-Control", "no-store"); // private data: no proxy on the way may keep a copy
      next();
    });
  }
  app.use("/api", apiRouter);
  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use(errorHandler);
  return app;
}
