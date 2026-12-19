import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("../src/ai/gemini.js", async (original) => ({
  ...(await original<typeof import("../src/ai/gemini.js")>()),
  generateStructured: model.generate,
}));
const { createApp } = await import("../src/app.js");

const app = createApp();

async function openSample() {
  const { body: auth } = await request(app).post("/api/auth/demo");
  const bearer = { Authorization: `Bearer ${auth.token as string}` };
  const { body: session } = await request(app).post("/api/session").set(bearer);
  const headers = { ...bearer, "x-session-id": session.sessionId as string };
  await request(app).post("/api/connect/sample").set(headers);
  const { body: activities } = await request(app).get("/api/activities").set(headers);
  return { headers, ids: (activities as { id: string; private: boolean }[]).filter((a) => !a.private).map((a) => a.id) };
}

type Headers = Record<string, string>;
const ask = (headers: Headers, question: string) => request(app).post("/api/chat").set(headers).send({ question });
const history = async (headers: Headers) => (await request(app).get("/api/chat").set(headers)).body as { question: string }[];
const hide = (headers: Headers, id: string) =>
  request(app).patch(`/api/activities/${encodeURIComponent(id)}`).set(headers).send({ private: true });
const answer = (evidenceIds: string[]) => ({ answer: "You did solid work.", evidenceIds, confidence: "low", thinEvidence: false });

describe("saved AI results", () => {
  beforeEach(() => model.generate.mockReset());

  it("keeps the conversation and sends earlier turns along as context", async () => {
    const { headers, ids } = await openSample();
    model.generate.mockResolvedValue(answer([ids[0]!]));
    expect((await ask(headers, "What went well?")).status).toBe(200);
    expect((await ask(headers, "Are you sure?")).status).toBe(200);

    expect((await history(headers)).map((t) => t.question)).toEqual(["What went well?", "Are you sure?"]);
    expect(model.generate.mock.calls[1]![0].prompt).toContain("USER: What went well?");

    await request(app).delete("/api/chat").set(headers);
    expect(await history(headers)).toEqual([]);
  });

  it("does not save a question that failed", async () => {
    const { headers } = await openSample();
    model.generate.mockImplementationOnce(() => {
      throw new Error("model down");
    });
    expect((await ask(headers, "What went well?")).status).toBeGreaterThanOrEqual(500);
    expect(await history(headers)).toEqual([]);
  });

  it("forgets answers that rely on an activity once it is made private", async () => {
    const { headers, ids } = await openSample();
    const [hidden, kept] = ids as [string, string];
    model.generate.mockResolvedValueOnce(answer([hidden])).mockResolvedValueOnce(answer([kept]));
    await ask(headers, "First?");
    await ask(headers, "Second?");
    expect((await hide(headers, hidden)).status).toBe(200);
    expect((await history(headers)).map((t) => t.question)).toEqual(["Second?"]);
  });

  it("does not save an answer written while an activity was being made private", async () => {
    const { headers, ids } = await openSample();
    model.generate.mockImplementationOnce(async () => {
      await hide(headers, ids[0]!);
      return answer([ids[0]!]);
    });
    await ask(headers, "What went well?");
    expect(await history(headers)).toEqual([]);
  });

  it("returns the saved result until asked to refresh, and reports when it is out of date", async () => {
    const { headers } = await openSample();
    const saved = async () => (await request(app).get("/api/insights").set(headers)).body;
    expect(await saved()).toEqual({ data: null, stale: false });

    model.generate.mockResolvedValue({ dimensions: [] });
    const first = await request(app).post("/api/insights").set(headers);
    expect(first.status).toBe(200);
    await request(app).post("/api/insights").set(headers);
    expect(model.generate).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual({ data: first.body, stale: false });

    await request(app).post("/api/insights?refresh=1").set(headers);
    expect(model.generate).toHaveBeenCalledTimes(2);

    const { body: links } = await request(app).get("/api/links").set(headers);
    await request(app).patch(`/api/links/${encodeURIComponent(links[0].id)}`).set(headers).send({ status: "confirmed" });
    expect(await saved()).toEqual({ data: first.body, stale: true });
  });
});
