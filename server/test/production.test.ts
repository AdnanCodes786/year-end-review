import { appendFileSync } from "node:fs";
import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs", async (original) => ({ ...(await original<typeof import("node:fs")>()), appendFileSync: vi.fn() }));

/** Loads a fresh copy of the server with the given environment. Nothing connects to a database. */
async function load(env: Record<string, string>) {
  vi.resetModules();
  mongoose.deleteModel(/.*/); // mongoose itself is not reset, so models must be registered again
  for (const [name, value] of Object.entries({ AUTH_MODE: "local", AUTH_SECRET: "test-secret", ...env })) vi.stubEnv(name, value);
  const { createApp } = await import("../src/app.js");
  return { app: createApp(), config: await import("../src/config.js"), logger: await import("../src/logger.js") };
}

const demoLogin = async (app: Awaited<ReturnType<typeof load>>["app"]) => {
  const { body } = await request(app).post("/api/auth/demo");
  return { Authorization: `Bearer ${body.token as string}` };
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("production mode", () => {
  it("blocks the server log and the Gemini key setter, and never caches API answers", async () => {
    const { app, config } = await load({ NODE_ENV: "production" });
    const auth = await demoLogin(app);

    const logs = await request(app).get("/api/logs").set(auth);
    expect(logs.status).toBe(404);
    expect(logs.body.entries).toBeUndefined();

    const key = await request(app).post("/api/config/gemini").set(auth).send({ apiKey: "attacker-key-1234567890" });
    expect(key.status).toBe(404);
    expect(config.isGeminiConfigured()).toBe(false);

    expect((await request(app).get("/api/auth/me").set(auth)).headers["cache-control"]).toBe("no-store");
    expect((await request(app).get("/health")).body).toEqual({ status: "ok" });
  });

  it("logs to stdout only", async () => {
    const { logger } = await load({ NODE_ENV: "production" });
    const stdout = vi.spyOn(console, "log").mockImplementation(() => {});
    const login = "owner:p4ss"; // separate, so secret scanners do not mistake this for a real address
    logger.log.info("test", `connecting to mongodb+srv://${login}@cluster.example.net/db`);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining("mongodb+srv://[REDACTED]@cluster.example.net"));
    expect(appendFileSync).not.toHaveBeenCalled();
    stdout.mockRestore();
  });

  it("names every setting that is missing or unsafe", async () => {
    const bad = await load({ NODE_ENV: "production", MONGODB_URI: "", AUTH_SECRET: "", AUTH_MODE: "off" });
    const problems = bad.config.productionConfigProblems().join(" ");
    for (const name of ["MONGODB_URI", "AUTH_SECRET", "AUTH_MODE"]) expect(problems).toContain(name);

    const good = await load({ NODE_ENV: "production", MONGODB_URI: "mongodb://example.invalid/db" });
    expect(good.config.productionConfigProblems()).toEqual([]);
  });

  it("finishes both Gemini attempts inside Vercel's 120 second proxy limit", async () => {
    const { config } = await load({ NODE_ENV: "production", GEMINI_TIMEOUT_MS: "" });
    expect(2 * config.config.geminiTimeoutMs + 1500).toBeLessThan(120_000);
  });

  it("limits signed-in users separately even when they share an address", async () => {
    const { app } = await load({ NODE_ENV: "production" });
    const signup = async (email: string) => {
      const { body } = await request(app).post("/api/auth/signup").send({ name: "Dev", email, password: "long-password" });
      return { Authorization: `Bearer ${body.token as string}` };
    };
    const first = await signup("first@example.com");
    const second = await signup("second@example.com");
    const me = (auth: Record<string, string>) => request(app).get("/api/auth/me").set(auth);

    for (let i = 0; i < 120; i++) expect((await me(first)).status).toBe(200);
    expect((await me(first)).status).toBe(429);
    expect((await me(second)).status).toBe(200);
  });

  it("does not let a caller escape the limit with a forged x-forwarded-for", async () => {
    const { app } = await load({ NODE_ENV: "production" });
    const call = (address: string, forged: string) =>
      request(app).get("/api/config").set("cf-connecting-ip", address).set("x-forwarded-for", forged);

    for (let i = 0; i < 120; i++) expect((await call("203.0.113.1", `198.51.100.${i}`)).status).toBe(200);
    expect((await call("203.0.113.1", "198.51.100.250")).status).toBe(429);
    expect((await call("203.0.113.2", "198.51.100.250")).status).toBe(200);
  });

  it("slows password guessing on one account from many addresses", async () => {
    const { app } = await load({ NODE_ENV: "production" });
    const guess = (i: number, email: string) =>
      request(app).post("/api/auth/login").set("cf-connecting-ip", `203.0.113.${i}`).send({ email, password: "wrong" });

    for (let i = 0; i < 10; i++) expect((await guess(i, "victim@example.com")).status).toBe(401);
    expect((await guess(50, "Victim@example.com")).status).toBe(429);
    expect((await guess(51, "other@example.com")).status).toBe(401);
  });
});

describe("local mode", () => {
  it("keeps the log, the Gemini key setter and the log file", async () => {
    const { app, config } = await load({ NODE_ENV: "development" });
    const auth = await demoLogin(app);
    expect((await request(app).get("/api/logs").set(auth)).status).toBe(200);
    expect((await request(app).post("/api/config/gemini").set(auth).send({ apiKey: "dummy-key-1234567890" })).status).toBe(200);
    expect(config.productionConfigProblems()).toEqual([]);
    expect(appendFileSync).toHaveBeenCalled();
  });
});
