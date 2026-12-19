import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateStructured } from "../src/ai/gemini.js";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { ConnectionModel } from "../src/models/connection.model.js";
import { SessionModel } from "../src/models/session.model.js";
import type { Session } from "../src/session.js";
import { loadSession, saveSession } from "../src/sessionStore.js";
import { SOURCES } from "../src/types.js";
import { seal } from "../src/vault.js";

vi.mock("../src/ai/gemini.js", () => ({ generateStructured: vi.fn() }));
const model = vi.mocked(generateStructured);

const app = createApp();
const YEAR = { from: "2026-01-01", to: "2026-12-31" };
const PR = "GH-PR-acme/payments-api#311";

async function openDemo() {
  const { body: auth } = await request(app).post("/api/auth/demo");
  const bearer = { Authorization: `Bearer ${auth.token as string}` };
  const { body } = await request(app).post("/api/session").set(bearer);
  const headers = { ...bearer, "x-session-id": body.sessionId as string };
  const call = (method: "get" | "post" | "patch" | "delete", path: string, data?: object) =>
    request(app)[method](`/api${path}`).set(headers).send(data);
  const isPrivate = async (id: string) => (await call("get", "/activities")).body.find((a: { id: string }) => a.id === id)?.private;
  return { bearer, call, isPrivate };
}

/** A GitHub account with one commit per given repository. `fail` makes every request fail. */
function stubGithub(state: { repos: string[]; fail?: boolean }) {
  vi.stubGlobal("fetch", async (input: string) => {
    const { pathname } = new URL(input);
    if (state.fail) return Response.json({ message: "Server Error" }, { status: 500 });
    if (pathname === "/users/dev") return Response.json({ login: "dev" });
    if (pathname !== "/search/commits") return Response.json(pathname.startsWith("/search") ? { items: [], total_count: 0 } : []);
    const items = state.repos.map((repo, i) => ({
      sha: `${i}`.repeat(40),
      html_url: `https://github.com/${repo}/commit/${i}`,
      commit: { message: `Change ${i}`, author: { date: "2026-03-01T00:00:00Z" } },
      repository: { full_name: repo },
    }));
    return Response.json({ items, total_count: items.length });
  });
}

beforeEach(() => model.mockReset());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  config.geminiApiKey = "";
});

describe("access", () => {
  it("requires a login and an owned workspace on every data route", async () => {
    const { bearer } = await openDemo();
    const routes = [
      "GET /connections", "POST /connect/github", "POST /connect/jira", "POST /connect/calendar", "POST /connect/sample",
      "DELETE /connect/github", "POST /sync", "GET /activities", "PATCH /activities/x", "POST /privacy/bulk", "GET /links",
      "PATCH /links/x", "POST /links", "GET /initiatives", "GET /metrics", "GET /insights", "POST /insights",
      "GET /report", "POST /report", "GET /plan", "POST /plan", "GET /chat", "POST /chat", "DELETE /chat", "POST /share",
    ];
    for (const route of routes) {
      const [method, path] = route.split(" ") as [string, string];
      const send = (headers: Record<string, string>) =>
        request(app)[method.toLowerCase() as "get"](`/api${path}`).set(headers);
      expect((await send({})).status, `${route} without login`).toBe(401);
      expect((await send(bearer)).status, `${route} without workspace`).toBe(401);
      expect((await send({ ...bearer, "x-session-id": "someone-elses" })).status, `${route} with a wrong workspace`).toBe(401);
    }
  });

  it("answers unreadable requests and impossible dates with a clear 400", async () => {
    const broken = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{oops");
    expect([broken.status, broken.body]).toEqual([400, { error: "The request could not be read." }]);
    const { call } = await openDemo();
    expect((await call("post", "/sync", { from: "2026-13-45", to: "2026-99-99" })).status).toBe(400);
  });
});

describe("sync", () => {
  it("keeps the loaded data and its period when a sync fails, and reports the reason", async () => {
    const github = { repos: ["o/r"], fail: false };
    stubGithub(github);
    const { call } = await openDemo();
    await call("post", "/connect/github", { profile: "dev", ...YEAR });

    github.fail = true;
    const sync = await call("post", "/sync", { from: "2025-01-01", to: "2025-12-31" });
    expect(sync.status).toBe(200);
    expect(sync.body.activities).toBe(1);
    expect(sync.body.warnings[0]).toMatch(/^github: GitHub sync failed/);
    expect((await call("get", "/metrics")).body.range).toEqual(YEAR);
    expect((await call("get", "/connections")).body[0].error).toMatch(/sync failed/);

    github.fail = false;
    await call("post", "/sync", YEAR);
    expect((await call("get", "/connections")).body[0].error).toBeUndefined();
  });

  it("loads a second source for the period that is already loaded", async () => {
    stubGithub({ repos: ["o/r"] });
    const { call } = await openDemo();
    await call("post", "/connect/sample");
    await call("post", "/connect/github", { profile: "dev", from: "2025-01-01", to: "2025-12-31" });
    expect((await call("get", "/metrics")).body.range).toEqual(YEAR);
  });
});

describe("privacy", () => {
  it("remembers private items while they are out of the period or disconnected", async () => {
    const { call, isPrivate } = await openDemo();
    await call("post", "/connect/sample");
    await call("patch", `/activities/${encodeURIComponent(PR)}`, { private: true });

    await call("post", "/sync", { from: "2025-01-01", to: "2025-12-31" });
    await call("post", "/sync", YEAR);
    expect(await isPrivate(PR)).toBe(true);

    await call("delete", "/connect/github");
    await call("post", "/connect/sample");
    expect(await isPrivate(PR)).toBe(true);
  });

  it("applies a private repository to commits that are loaded later", async () => {
    const github = { repos: ["o/secret", "o/open"] };
    stubGithub(github);
    const { call } = await openDemo();
    await call("post", "/connect/github", { profile: "dev", ...YEAR });
    const privateRepos = async () =>
      (await call("get", "/activities")).body.filter((a: { private: boolean }) => a.private).map((a: { meta: { repo: string } }) => a.meta.repo);

    expect((await call("post", "/privacy/bulk", { field: "repo", value: "o/secret", private: true })).body).toEqual({ updated: 1 });
    github.repos = ["o/secret", "o/open", "o/secret"];
    await call("post", "/sync", YEAR);
    expect(await privateRepos()).toEqual(["o/secret", "o/secret"]);

    // Including the whole source also lifts the rule for its repositories
    await call("post", "/privacy/bulk", { field: "source", value: "github", private: false });
    github.repos = ["o/secret", "o/open", "o/secret", "o/secret"];
    await call("post", "/sync", YEAR);
    expect(await privateRepos()).toEqual([]);
  });

  it("does not share a review when an item became private while it was written", async () => {
    config.geminiApiKey = "stubbed";
    const { call } = await openDemo();
    await call("post", "/connect/sample");
    const report = { summary: "You worked on payments.", sections: [], insufficientEvidence: [] };
    model.mockImplementationOnce(async () => {
      await call("patch", `/activities/${encodeURIComponent(PR)}`, { private: true });
      return report;
    });
    expect((await call("post", "/share")).status).toBe(409);

    model.mockResolvedValue(report);
    expect((await call("post", "/share")).status).toBe(200);
  });

  it("forgets an answer about an item that comes back private", async () => {
    const github = { repos: ["o/secret", "o/open"] };
    stubGithub(github);
    const { call } = await openDemo();
    await call("post", "/connect/github", { profile: "dev", ...YEAR });
    const [secret] = (await call("get", "/activities")).body as { id: string }[];
    model.mockResolvedValue({ answer: "You did this.", evidenceIds: [secret!.id], confidence: "thin", thinEvidence: true });
    const chat = async () => (await call("get", "/chat")).body.length as number;

    // Out of the loaded data, then its repository is made private
    await call("post", "/chat", { question: "What did I do?" });
    github.repos = ["o/other", "o/open", "o/secret"];
    await call("post", "/sync", YEAR);
    expect(await chat()).toBe(1);
    await call("post", "/privacy/bulk", { field: "repo", value: "o/secret", private: true });
    expect(await chat()).toBe(0);
  });

  it("forgets an answer about a meeting that was made private in Google", async () => {
    const event = { id: "ev1", summary: "Planning", start: { dateTime: "2026-03-01T09:00:00Z" }, end: { dateTime: "2026-03-01T10:00:00Z" }, attendees: [{}, {}] };
    let visibility = "default";
    vi.stubGlobal("fetch", async (url: string) => Response.json(url.includes("/events") ? { items: [{ ...event, visibility }] } : { id: "me@example.com" }));
    const { call, isPrivate } = await openDemo();
    await call("post", "/connect/calendar", { accessToken: "x".repeat(30), ...YEAR });
    model.mockResolvedValue({ answer: "You planned.", evidenceIds: ["CAL-ev1"], confidence: "thin", thinEvidence: true });
    await call("post", "/chat", { question: "What did I do?" });

    visibility = "private";
    await call("post", "/sync", YEAR);
    expect(await isPrivate("CAL-ev1")).toBe(true);
    expect((await call("get", "/chat")).body).toEqual([]);
  });
});

it("restores privacy choices, and reads workspaces saved before they existed", async () => {
  const activity = (id: string, isPrivate: boolean) => ({ id, source: "jira", kind: "ticket", ts: "", title: id, body: "", url: "", refs: [], private: isPrivate, meta: {} });
  const load = async (state: object) => {
    vi.spyOn(SessionModel, "findOne").mockResolvedValue({ _id: "s1", state: seal("u1", { links: [], initiatives: [], decisions: [], ...state }) } as never);
    vi.spyOn(ConnectionModel, "find").mockResolvedValue([
      { source: "jira", label: "Jira", isSample: false, secret: seal("u1", { activities: [activity("JIRA-A-1", true), activity("JIRA-A-2", false)] }) },
    ] as never);
    return (await loadSession("u1"))!;
  };
  const old = await load({ cache: { version: 4 }, initiativeNames: [], aiVersion: 2 });
  expect(old.privacy).toEqual({ items: new Map([["JIRA-A-1", true]]), groups: new Set() });
  expect(old).toMatchObject({ dataVersion: 0, results: {}, chat: [] });

  const current = await load({ privacy: { items: [["JIRA-B-9", true]], groups: ["source:jira"] } });
  expect(current.privacy).toEqual({ items: new Map([["JIRA-B-9", true]]), groups: new Set(["source:jira"]) });
});

it("writes only connections that changed to the database", async () => {
  vi.spyOn(SessionModel, "updateOne").mockResolvedValue({} as never);
  const write = vi.spyOn(ConnectionModel, "bulkWrite").mockResolvedValue({} as never);
  const session: Session = {
    id: "s1", uid: "u1", touchedAt: 0, links: [], decisions: new Map(), initiatives: [], dataVersion: 0, results: {}, chat: [], corrections: [],
    privacy: { items: new Map(), groups: new Set() },
    sources: { jira: { label: "Jira", isSample: false, creds: { baseUrl: "https://x.atlassian.net", auth: "Basic secret", accountId: "a" }, activities: [] } },
  };
  await saveSession(session);
  expect(write.mock.calls[0]![0]).toHaveLength(SOURCES.length);
  expect(JSON.stringify(write.mock.calls[0]![0])).not.toContain("Basic secret");

  await saveSession(session);
  expect(write).toHaveBeenCalledTimes(1);

  delete session.sources.jira;
  await saveSession(session);
  expect(write.mock.calls[1]![0]).toEqual([{ deleteOne: { filter: { sessionId: "s1", source: "jira" } } }]);
});
