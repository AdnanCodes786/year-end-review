import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseFile } from "../src/connectors/files.js";

const model = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("../src/ai/gemini.js", async (original) => ({
  ...(await original<typeof import("../src/ai/gemini.js")>()),
  generateStructured: model.generate,
}));
const { createApp } = await import("../src/app.js");

const read = (name: string, text: string) => parseFile({ name, text, date: "2026-06-30" });
const brief = (name: string, text: string) => read(name, text).activities.map((a) => [a.ts.slice(0, 10), a.kind, a.title]);

describe("reading files", () => {
  it("splits notes at dates in the styles people write, and dates the rest as chosen", () => {
    const notes = `Thoughts on the year

## 2026-03-04 Reopened bug
Felt awful about PAY-142.
14 April 2026: Holiday
May 2, 2026 - Back at work
Monday, 8 June
Good week. March 3 people joined.`;
    expect(brief("journal.md", notes)).toEqual([
      ["2026-06-30", "note", "Thoughts on the year"],
      ["2026-03-04", "note", "Reopened bug"],
      ["2026-04-14", "note", "Holiday"],
      ["2026-05-02", "note", "Back at work"],
      ["2026-06-08", "note", "Good week. March 3 people joined."],
    ]);
    expect(read("journal.md", notes).activities[1]!.refs).toEqual(["PAY-142"]);
  });

  it("doesn't count the title of a file as a note", () => {
    expect(brief("journal.md", "# Journal 2026\n\n2026-03-04 Tired")).toEqual([["2026-03-04", "note", "Tired"]]);
    expect(brief("journal.md", "# Just a title")).toHaveLength(1);
  });

  it("splits long notes instead of cutting them, and starts #private entries as private", () => {
    const parts = read("retro.txt", `2026-02-01 Retro\n${"A long paragraph. ".repeat(60)}\n\n${"Another one. ".repeat(80)}THE END`).activities;
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.at(-1)!.body).toContain("THE END");
    expect(read("a.txt", "2026-02-01 Salary talk #private").activities[0]!.private).toBe(true);
  });

  it("reads CSV with quotes, other delimiters and day-first dates", () => {
    const csv = 'Amount;When;Merchant\n"1,5";13/02/2026;"Cafe ""Blue"""\n9;01/03/2026;Taxi\n3;unknown;Skip me\n';
    const { activities, warnings } = read("expenses.csv", csv);
    expect(activities.map((a) => [a.ts.slice(0, 10), a.kind, a.title, a.body])).toEqual([
      ["2026-02-13", "record", 'Cafe "Blue"', 'Amount: 1,5; Merchant: Cafe "Blue"'],
      ["2026-03-01", "record", "Taxi", "Amount: 9; Merchant: Taxi"],
    ]);
    expect(warnings).toEqual(["1 rows without a readable date were skipped."]);
    expect(brief("us.csv", "date,task\n02/13/2026,Ship\n03/01/2026,Rest")[1]).toEqual(["2026-03-01", "record", "Rest"]);
  });

  it("reads calendar exports, respecting private and cancelled events", () => {
    const event = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
    const ics = [
      "BEGIN:VCALENDAR",
      event("DTSTART;TZID=Asia/Kolkata:20260310T100000", "DTEND;TZID=Asia/Kolkata:20260310T113000", "SUMMARY:Design\\, part 1 and a long", "  title", "ATTENDEE:a", "ATTENDEE:b"),
      event("DTSTART;VALUE=DATE:20260401", "SUMMARY:Day off"),
      event("DTSTART:20260402T100000Z", "SUMMARY:Doctor", "CLASS:PRIVATE"),
      event("DTSTART:20260403T100000Z", "SUMMARY:Gone", "STATUS:CANCELLED"),
      "END:VCALENDAR",
    ].join("\r\n");
    const { activities } = read("work.ics", ics);
    expect(activities.map((a) => [a.kind, a.title, a.private])).toEqual([
      ["meeting", "Design, part 1 and a long title", false],
      ["record", "Day off", false],
      ["record", "Doctor", true],
    ]);
    expect(activities[0]!.meta.durationMinutes).toBe(90);
  });

  it("explains files it can't read", () => {
    expect(() => read("photo.png", "x")).toThrow(/can't be read/);
    expect(() => read("data.csv", "a,b\n1,2")).toThrow(/No date column/);
    expect(() => read("notes.txt", "PK\0\0")).toThrow(/not a text file/);
  });
});

describe("importing and correcting", () => {
  const app = createApp();
  beforeEach(() => model.generate.mockReset());

  async function open() {
    const { body: auth } = await request(app).post("/api/auth/demo");
    const bearer = { Authorization: `Bearer ${auth.token as string}` };
    const { body } = await request(app).post("/api/session").set(bearer);
    return { ...bearer, "x-session-id": body.sessionId as string };
  }
  type Headers = Awaited<ReturnType<typeof open>>;
  const importText = (headers: Headers, name: string, text: string) =>
    request(app).post("/api/import").set(headers).send({ name, text, date: "2025-06-30" });
  const activities = async (headers: Headers) =>
    (await request(app).get("/api/activities").set(headers)).body as { id: string; title: string }[];

  it("works from files alone: sets the period, adds up files, skips repeats and survives a sync", async () => {
    const headers = await open();
    const first = await importText(headers, "journal.md", "2025-03-01 Tired\nToo many late evenings.\n2025-05-01 Better");
    expect(first.body).toMatchObject({ source: "files", connected: true, activityCount: 2, range: { from: "2025-01-01", to: "2025-12-31" } });
    await importText(headers, "journal.md", "2025-03-01 Tired\nToo many late evenings.\n2025-05-01 Better");
    const second = await importText(headers, "expenses.csv", "Date,Item\n2025-03-02,Taxi\n2024-03-02,Old");
    expect(second.body).toMatchObject({ label: "journal.md, expenses.csv", activityCount: 4 });

    await request(app).post("/api/sync").set(headers).send({ from: "2025-01-01", to: "2025-12-31" });
    expect((await activities(headers)).map((a) => a.title)).toEqual(["Tired", "Taxi", "Better"]);
    await request(app).post("/api/sync").set(headers).send({ from: "2024-01-01", to: "2025-12-31" });
    expect(await activities(headers)).toHaveLength(4);

    const { body: metrics } = await request(app).get("/api/metrics").set(headers);
    expect(metrics.totals).toMatchObject({ notes: 2, fileRecords: 2 });
    expect((await importText(headers, "empty.csv", "Date,Item")).status).toBe(400);
  });

  it("gives corrections to the model and marks earlier results as out of date, until they are removed", async () => {
    const headers = await open();
    await importText(headers, "journal.md", "2025-03-01 Tired\nToo many late evenings.");
    const [note] = await activities(headers);
    model.generate.mockResolvedValue({ dimensions: [] });
    await request(app).post("/api/insights").set(headers);

    const correction = { claim: "You avoid reviews", note: "Reviews happen in another tool", evidenceIds: [note!.id] };
    const added = await request(app).post("/api/corrections").set(headers).send(correction);
    expect(added.body).toMatchObject([correction]);
    expect((await request(app).get("/api/insights").set(headers)).body.stale).toBe(true);
    await request(app).post("/api/insights").set(headers);
    expect(model.generate.mock.calls[1]![0].prompt).toContain('About "You avoid reviews": Reviews happen in another tool');

    // A correction about an item disappears once that item is private
    await request(app).patch(`/api/activities/${note!.id}`).set(headers).send({ private: true });
    expect((await request(app).get("/api/corrections").set(headers)).body).toEqual([]);
  });
});
