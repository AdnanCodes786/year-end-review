import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("../src/ai/gemini.js", async (original) => ({
  ...(await original<typeof import("../src/ai/gemini.js")>()),
  generateStructured: async () => ({ answer: "You shipped sign-in.", evidenceIds: ["JIRA-KAN-1"], confidence: "low", thinEvidence: false }),
}));

/** Runs only with TEST_MONGODB_URI set. Uses its own database, which is dropped at the end. */
const uri = process.env.TEST_MONGODB_URI ?? "";
const dbName = `engineering360_test_${Date.now()}`;
let closeDb: () => Promise<void> = async () => {};

beforeAll(() => {
  vi.stubEnv("AUTH_SECRET", "test-secret-for-persistence");
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  if (uri) await mongoose.connection.dropDatabase();
  await closeDb();
});

/** A fresh copy of the server with empty memory, like after a restart. */
async function bootServer() {
  await closeDb();
  vi.resetModules();
  mongoose.deleteModel(/.*/); // mongoose itself is not reset, so models must be registered again
  const db = await import("../src/db.js");
  await db.connectDb(uri, dbName);
  closeDb = db.disconnectDb;
  return (await import("../src/app.js")).createApp();
}

const open = async (app: Awaited<ReturnType<typeof bootServer>>, token: string) => {
  const { body } = await request(app).post("/api/session").set("Authorization", `Bearer ${token}`);
  return { Authorization: `Bearer ${token}`, "x-session-id": body.sessionId as string };
};
const connected = async (app: Awaited<ReturnType<typeof bootServer>>, headers: Record<string, string>) => {
  const { body } = await request(app).get("/api/connections").set(headers);
  return (body as { source: string; connected: boolean }[]).filter((c) => c.connected).map((c) => c.source);
};

it.skipIf(!uri)("keeps integrations after logout and restart, private to their owner and encrypted in MongoDB", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/myself") ? Response.json({ accountId: "me", displayName: "Dev" }) : Response.json({ isLast: true, issues: [] }),
  );
  let app = await bootServer();
  const owner = { email: "owner@example.com", password: "a-long-password" };
  const signup = await request(app).post("/api/auth/signup").send({ name: "Owner", ...owner });
  const first = await open(app, signup.body.token);
  const jira = { siteUrl: "https://demo.atlassian.net", email: "dev@example.com", apiToken: "super-secret-token" };
  expect((await request(app).post("/api/connect/jira").set(first).send(jira)).status).toBe(200);

  // Log out and back in
  let login = await request(app).post("/api/auth/login").send(owner);
  expect(await connected(app, await open(app, login.body.token))).toEqual(["jira"]);

  // Server restart: the open tab keeps working, and so does a new login
  app = await bootServer();
  expect(await connected(app, first)).toEqual(["jira"]);
  login = await request(app).post("/api/auth/login").send(owner);
  expect(login.status).toBe(200);
  const headers = await open(app, login.body.token);
  expect(await connected(app, headers)).toEqual(["jira"]);

  // Another user sees nothing, even with the owner's session id
  const other = await request(app).post("/api/auth/signup").send({ name: "Other", email: "other@example.com", password: "another-password" });
  expect(await connected(app, await open(app, other.body.token))).toEqual([]);
  const stolen = await request(app).get("/api/connections").set({ ...headers, Authorization: `Bearer ${other.body.token}` });
  expect(stolen.status).toBe(401);

  // The same email cannot sign up twice, and the database never holds the password or token in readable form
  expect((await request(app).post("/api/auth/signup").send({ name: "Copy", ...owner })).status).toBe(409);
  const read = (name: string) => mongoose.connection.db!.collection<Record<string, any> & { _id: any }>(name).find().toArray();
  const users = await read("users");
  const sessions = await read("sessions");
  const connections = await read("connections");
  expect(users).toHaveLength(2);
  expect(JSON.stringify(users)).not.toContain(owner.password);

  // Session and connection are both linked to the user
  const uid = users.find((u) => u.email === owner.email)!._id;
  expect(sessions.find((s) => s._id === headers["x-session-id"])!.userId).toBe(uid);
  expect(connections).toMatchObject([{ userId: uid, sessionId: headers["x-session-id"], source: "jira" }]);
  const secret = Buffer.from(connections[0]!.secret.value()).toString("latin1");
  expect(secret).not.toContain(jira.apiToken);
  expect(secret).not.toContain(Buffer.from(`${jira.email}:${jira.apiToken}`).toString("base64"));

  // Disconnecting is remembered too
  await request(app).delete("/api/connect/jira").set(headers);
  app = await bootServer();
  expect(await connected(app, headers)).toEqual([]);
  expect(await read("connections")).toEqual([]);
});

it.skipIf(!uri)("keeps AI Analyst conversations after a restart, encrypted and private to their owner", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/myself")
      ? Response.json({ accountId: "me", displayName: "Dev" })
      : Response.json({
          isLast: true,
          issues: [{ key: "KAN-1", fields: { summary: "Email sign-in", created: "2026-03-01T00:00:00.000Z", status: { name: "Done" } } }],
        }),
  );
  let app = await bootServer();
  const signup = await request(app).post("/api/auth/signup").send({ name: "Chat", email: "chat@example.com", password: "a-long-password" });
  const headers = await open(app, signup.body.token);
  await request(app).post("/api/connect/jira").set(headers).send({ siteUrl: "https://demo.atlassian.net", email: "d@example.com", apiToken: "super-secret-token" });
  const asked = await request(app).post("/api/chat").set(headers).send({ question: "What did I ship this year?" });
  expect(asked.status).toBe(200);

  app = await bootServer();
  expect((await request(app).get("/api/chat").set(headers)).body).toEqual([asked.body]);

  const other = await request(app).post("/api/auth/signup").send({ name: "Other", email: "other2@example.com", password: "another-password" });
  expect((await request(app).get("/api/chat").set(await open(app, other.body.token))).body).toEqual([]);

  const doc = await mongoose.connection.db!.collection<{ _id: string; state: { value(): Uint8Array } }>("sessions").findOne({ _id: headers["x-session-id"] });
  expect(Buffer.from(doc!.state.value()).toString("latin1")).not.toContain("What did I ship");

  await request(app).delete("/api/chat").set(headers);
  app = await bootServer();
  expect((await request(app).get("/api/chat").set(headers)).body).toEqual([]);
});

it.skipIf(!uri)("never shares demo workspaces between visitors", async () => {
  const app = await bootServer();
  const demo = await request(app).post("/api/auth/demo");
  const a = await open(app, demo.body.token);
  await request(app).post("/api/connect/sample").set(a);
  expect(await connected(app, await open(app, demo.body.token))).toEqual([]);
});
