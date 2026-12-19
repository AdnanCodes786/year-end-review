import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";

describe("Engineering 360 HTTP API", () => {
  const app = createApp();

  it("enforces authentication, supports signup + login, and isolates sessions per user", async () => {
    const unauthed = await request(app).post("/api/session");
    expect(unauthed.status).toBe(401);

    const email = `eng_${Date.now()}@acme.dev`;
    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Priya Dev", email, password: "correct-horse-battery" });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toMatch(/^e360\./);

    const badLogin = await request(app).post("/api/auth/login").send({ email, password: "wrong-password" });
    expect(badLogin.status).toBe(401);

    const login = await request(app).post("/api/auth/login").send({ email, password: "correct-horse-battery" });
    expect(login.status).toBe(200);
    const tokenA = login.body.token as string;

    const sessRes = await request(app).post("/api/session").set("Authorization", `Bearer ${tokenA}`);
    expect(sessRes.status).toBe(201);
    const sessionId = sessRes.body.sessionId as string;

    // A second user cannot hijack User A's session
    const demo = await request(app).post("/api/auth/demo");
    const tokenB = demo.body.token as string;
    const hijack = await request(app)
      .get("/api/connections")
      .set("Authorization", `Bearer ${tokenB}`)
      .set("x-session-id", sessionId);
    expect(hijack.status).toBe(401);
  });

  it("runs sample workspace ingestion, link inspection, bulk privacy exclusion, and leak-checked share export", async () => {
    const { body: auth } = await request(app).post("/api/auth/demo");
    const token = auth.token as string;
    const { body: sess } = await request(app).post("/api/session").set("Authorization", `Bearer ${token}`);
    const headers = { Authorization: `Bearer ${token}`, "x-session-id": sess.sessionId as string };

    const connected = await request(app).post("/api/connect/sample").set(headers);
    expect(connected.status).toBe(200);
    expect(connected.body).toHaveLength(3);

    const metricsBefore = await request(app).get("/api/metrics").set(headers);
    expect(metricsBefore.status).toBe(200);
    expect(metricsBefore.body.totals.linkedInitiatives).toBeGreaterThan(0);

    const linksRes = await request(app).get("/api/links").set(headers);
    const firstLink = linksRes.body[0] as { id: string };
    const patched = await request(app)
      .patch(`/api/links/${encodeURIComponent(firstLink.id)}`)
      .set(headers)
      .send({ status: "confirmed" });
    expect(patched.status).toBe(200);

    // Exclude an entire repository and verify measured PR counts drop accordingly
    const bulk = await request(app)
      .post("/api/privacy/bulk")
      .set(headers)
      .send({ field: "repo", value: "acme/platform", private: true });
    expect(bulk.status).toBe(200);
    expect(bulk.body.updated).toBeGreaterThan(0);

    const metricsAfter = await request(app).get("/api/metrics").set(headers);
    expect(metricsAfter.body.totals.prsAuthored).toBeLessThan(metricsBefore.body.totals.prsAuthored);

    const share = await request(app).post("/api/share").set(headers);
    expect(share.status).toBe(200);
    expect(share.body.excludedCount).toBeGreaterThanOrEqual(bulk.body.updated);
    expect(share.body.markdown).toContain("# Engineering 360");
  });

  it("loads Jira tickets on connect and never replaces real connections with sample data", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.endsWith("/myself")
        ? Response.json({ accountId: "me", displayName: "Dev" })
        : Response.json({
            isLast: true,
            issues: [
              {
                key: "KAN-1",
                fields: {
                  summary: "Email sign-in",
                  description: null,
                  created: "2026-12-19T06:00:00.000+0000",
                  resolutiondate: null,
                  status: { name: "Done", statusCategory: { key: "done" } },
                  issuetype: { name: "Story" },
                  project: { key: "KAN" },
                  assignee: { accountId: "me" },
                },
              },
            ],
          }),
    );
    try {
      const { body: auth } = await request(app).post("/api/auth/demo");
      const { body: sess } = await request(app).post("/api/session").set("Authorization", `Bearer ${auth.token}`);
      const headers = { Authorization: `Bearer ${auth.token}`, "x-session-id": sess.sessionId as string };

      const jira = await request(app).post("/api/connect/jira").set(headers).send({
        siteUrl: "https://demo.atlassian.net",
        email: "dev@example.com",
        apiToken: "test-token",
        from: "2026-01-01",
        to: "2026-12-31",
      });
      expect(jira.status).toBe(200);
      expect(jira.body.activityCount).toBe(1);

      expect((await request(app).post("/api/connect/sample").set(headers)).status).toBe(409);
      const activities = await request(app).get("/api/activities").set(headers);
      expect(activities.body.map((a: { id: string }) => a.id)).toEqual(["JIRA-KAN-1"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
