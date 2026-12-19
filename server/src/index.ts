import type { Server } from "node:http";
import { createApp } from "./app.js";
import { config, isGeminiConfigured, productionConfigProblems } from "./config.js";
import { connectDb, disconnectDb } from "./db.js";
import { log } from "./logger.js";

/** Render force-stops the server 30 seconds after SIGTERM, so finish a little earlier. */
const SHUTDOWN_GRACE_MS = 25_000;

async function start(): Promise<void> {
  const problems = productionConfigProblems();
  if (problems.length > 0) throw new Error(problems.join(" "));

  if (config.mongoUri) {
    if (!config.authSecretSet) {
      throw new Error("Set AUTH_SECRET in server/.env. Saved connections are encrypted with it, so it must not change.");
    }
    await connectDb(config.mongoUri, config.mongoDbName);
    log.info("db", `MongoDB connected (database: ${config.mongoDbName})`);
  } else {
    log.warn("db", "MONGODB_URI is not set: accounts and integrations are lost when the server restarts.");
  }

  const onListening = (err?: Error) => {
    if (err) {
      log.error("boot", `Server did not start: ${err.message}`);
      process.exit(1);
    }
    log.info(
      "boot",
      `API listening on port ${config.port} (auth=${config.authMode}, db=${config.mongoUri ? "mongodb" : "memory"}, gemini=${isGeminiConfigured() ? config.geminiModel : "unconfigured"}, log=${log.filePath})`,
    );
  };
  const app = createApp();
  // Render requires 0.0.0.0. Locally Node's default also accepts IPv6 "localhost".
  const server = config.isProduction ? app.listen(config.port, "0.0.0.0", onListening) : app.listen(config.port, onListening);
  stopOnSignal(server);
}

/** Stops taking requests, lets running ones finish, then closes MongoDB. */
function stopOnSignal(server: Server): void {
  let stopping = false;
  const stop = async (signal: string): Promise<void> => {
    if (stopping) process.exit(1); // asked twice: stop now
    stopping = true;
    log.info("boot", `${signal} received, shutting down`);
    const force = setTimeout(() => server.closeAllConnections(), SHUTDOWN_GRACE_MS);
    await new Promise<void>((done) => server.close(() => done()));
    clearTimeout(force);
    await disconnectDb();
    log.info("boot", "Server stopped");
    process.exit(0);
  };
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => void stop(signal));
}

start().catch((err: unknown) => {
  log.error("boot", `Server did not start: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
