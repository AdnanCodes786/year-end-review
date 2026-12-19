import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateStructured } from "../src/ai/gemini.js";
import { runYearPlan } from "../src/ai/prompts.js";
import { computeMetrics } from "../src/analysis/metrics.js";
import { SAMPLE_ACTIVITIES } from "../src/connectors/sample.js";

vi.mock("../src/ai/gemini.js", () => ({ generateStructured: vi.fn() }));
const model = vi.mocked(generateStructured);

const range = { from: "2026-01-01", to: "2026-12-31" };
const metrics = computeMetrics(SAMPLE_ACTIVITIES, [], range, new Set(["github", "jira", "calendar"]));
const TICKET = "JIRA-PAY-142";
const PR = "GH-PR-acme/payments-api#311";
const PRIVATE_MEETING = "CAL-one-on-one-nov";

const claim = (title: string, evidenceIds: string[], text = "You did this.") => ({ title, text, evidenceIds, confidence: "high" as const, caveat: "" });
const goal = (title: string, evidenceIds: string[], rationale = "Follows from this year.") => ({
  quarter: "Q1" as const, title, focusArea: "Reliability", rationale, concreteSteps: ["Write it down"], evidenceIds, confidence: "high" as const,
});
const answer = {
  headline: "A year of payment work",
  yearSummary: "You worked on payments.",
  quarterReviews: [],
  workDone: [],
  strengthsObserved: [],
  turningPoints: [],
  blindSpots: [],
  mistakes: [],
  quarterlyRoadmap: [],
  insufficientEvidence: [],
};

beforeEach(() => model.mockReset());

describe("year plan verification", () => {
  it("keeps only claims that cite real, public activities from the right source", async () => {
    model.mockResolvedValue({
      ...answer,
      workDone: [
        { ...claim("Real ticket", [TICKET, "JIRA-FAKE-1"]), source: "jira" },
        { ...claim("Ticket shown as code", [TICKET]), source: "github" },
      ],
      strengthsObserved: [claim("Invented", ["GH-PR-none/none#1"]), claim("Private", [PRIVATE_MEETING])],
      mistakes: [{ ...claim("Reopened ticket", [TICKET, PR]), improvement: "Test partial refunds first." }],
      quarterlyRoadmap: [goal("Grounded", [PR]), goal("Ungrounded", [])],
    });
    const plan = await runYearPlan(SAMPLE_ACTIVITIES, [], metrics);

    expect(plan.workDone.map((w) => [w.title, w.evidenceIds])).toEqual([["Real ticket", [TICKET]]]);
    expect(plan.strengthsObserved).toEqual([]);
    expect(plan.mistakes).toMatchObject([{ title: "Reopened ticket", confidence: "medium" }]);
    expect(plan.quarterlyRoadmap).toMatchObject([{ title: "Grounded", confidence: "thin" }]);
    expect(plan.droppedItems).toBe(4);
  });

  it("removes claims with invented numbers and replaces the summary with measured facts", async () => {
    model.mockResolvedValue({
      ...answer,
      headline: "You cut costs by 8731 dollars",
      yearSummary: "You merged 8731 pull requests.",
      mistakes: [{ ...claim("Slow", [TICKET], "It took 8731 hours."), improvement: "Be faster." }],
      quarterlyRoadmap: [goal("Speed", [TICKET], "You lost 8731 hours.")],
    });
    const plan = await runYearPlan(SAMPLE_ACTIVITIES, [], metrics);

    expect(JSON.stringify(plan)).not.toContain("8731");
    expect(plan.yearSummary).toContain(`${metrics.totals.prsAuthored} pull requests`);
    expect(plan.droppedItems).toBe(2);
  });

  it("uses a quarter summary only when it cites work from that quarter, next to counts made by code", async () => {
    model.mockResolvedValue({
      ...answer,
      quarterReviews: [
        { quarter: "2026-Q1", summary: "You fixed duplicate charges.", evidenceIds: [TICKET] },
        { quarter: "2026-Q2", summary: "You fixed them again.", evidenceIds: [TICKET] },
      ],
    });
    const [q1, q2] = (await runYearPlan(SAMPLE_ACTIVITIES, [], metrics)).timeline;
    expect(q1).toMatchObject({ quarter: "2026-Q1", summary: "You fixed duplicate charges.", prs: 3 });
    expect(q2).toMatchObject({ quarter: "2026-Q2", summary: null, evidenceIds: [], prs: 6 });
  });
});
