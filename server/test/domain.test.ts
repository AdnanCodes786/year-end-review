import { describe, expect, it } from "vitest";
import { computeMetrics } from "../src/analysis/metrics.js";
import { toMeeting } from "../src/connectors/calendar.js";
import { parseGithubLogin } from "../src/connectors/github.js";
import { countReopens, normalizeSiteUrl } from "../src/connectors/jira.js";
import { SAMPLE_ACTIVITIES } from "../src/connectors/sample.js";
import { groupInitiatives } from "../src/correlate/initiatives.js";
import { buildLinks, linkId } from "../src/correlate/links.js";
import { capConfidence, verifyFinding, verifyInsights } from "../src/evidence.js";
import { findLeaks } from "../src/privacy.js";

describe("Connector validation & SSRF guards", () => {
  it("extracts GitHub username from handle or profile URL and rejects malformed input", () => {
    expect(parseGithubLogin("octocat")).toBe("octocat");
    expect(parseGithubLogin("@octocat")).toBe("octocat");
    expect(parseGithubLogin("https://github.com/octo-dev?tab=repositories")).toBe("octo-dev");
    expect(() => parseGithubLogin("not a valid user!!")).toThrow();
  });

  it("enforces HTTPS Atlassian Cloud hosts on Jira site URLs (SSRF guard)", () => {
    expect(normalizeSiteUrl("https://acme.atlassian.net/browse/PAY-1")).toBe("https://acme.atlassian.net");
    expect(() => normalizeSiteUrl("http://acme.atlassian.net")).toThrow();
    expect(() => normalizeSiteUrl("https://169.254.169.254")).toThrow();
    expect(() => normalizeSiteUrl("https://localhost:8080")).toThrow();
  });

  it("counts Jira ticket reopens accurately from status changelog", () => {
    const issue = {
      key: "PAY-1",
      fields: {
        summary: "Test",
        description: null,
        created: "2026-01-01T00:00:00Z",
        resolutiondate: null,
        status: { name: "In Progress" },
        issuetype: { name: "Bug" },
        project: { key: "PAY" },
      },
      changelog: {
        histories: [
          { items: [{ field: "status", fromString: "In Progress", toString: "Done" }] },
          { items: [{ field: "status", fromString: "Done", toString: "Reopened" }] },
          { items: [{ field: "status", fromString: "Resolved", toString: "In Progress" }] },
        ],
      },
    };
    expect(countReopens(issue)).toBe(2);
  });

  it("converts multi-attendee Calendar events to meetings, filters solo blocks, and marks private visibility", () => {
    const solo = toMeeting({
      id: "solo1",
      summary: "Focus time",
      start: { dateTime: "2026-03-01T09:00:00Z" },
      end: { dateTime: "2026-03-01T10:00:00Z" },
      attendees: [{ self: true, responseStatus: "accepted" }],
    });
    expect(solo).toBeNull();

    const meet = toMeeting({
      id: "m1",
      summary: "PAY-142 architecture sync",
      visibility: "private",
      hangoutLink: "https://meet.google.com/abc-defg-hij",
      start: { dateTime: "2026-03-01T09:00:00Z" },
      end: { dateTime: "2026-03-01T09:45:00Z" },
      attendees: [{ self: true, responseStatus: "accepted" }, { responseStatus: "accepted" }],
    });
    expect(meet).not.toBeNull();
    expect(meet?.private).toBe(true);
    expect(meet?.refs).toContain("PAY-142");
    expect(meet?.meta.durationMinutes).toBe(45);
  });
});

describe("Cross-platform correlation & initiatives", () => {
  it("links GitHub PRs, Jira tickets, and Google Meet sessions into cross-source initiatives", () => {
    const links = buildLinks(SAMPLE_ACTIVITIES);
    // Deterministic Jira key match: PR #311 -> JIRA-PAY-142
    expect(links.some((l) => l.id === linkId("GH-PR-acme/payments-api#311", "JIRA-PAY-142") && l.basis === "jira_key")).toBe(true);
    // Deterministic PR URL match: CAL-pay142-demo -> PR #311
    expect(links.some((l) => l.id === linkId("CAL-pay142-demo", "GH-PR-acme/payments-api#311") && l.basis === "pr_url")).toBe(true);
    // Heuristic time-window match: refund pairing meeting -> PAY-210 or PR #352
    expect(links.some((l) => (l.from === "CAL-refund-pairing" || l.to === "CAL-refund-pairing") && l.basis === "time_window")).toBe(true);
    // Private 1:1 meetings are never linked
    expect(links.some((l) => l.from.includes("one-on-one") || l.to.includes("one-on-one"))).toBe(false);

    const initiatives = groupInitiatives(SAMPLE_ACTIVITIES, links);
    const pay142 = initiatives.find((i) => i.activityIds.includes("JIRA-PAY-142"));
    expect(pay142).toBeDefined();
    expect(pay142?.sources).toEqual(expect.arrayContaining(["github", "jira", "calendar"]));
  });

  it("respects rejected and manual link overrides", () => {
    const targetId = linkId("GH-PR-acme/payments-api#311", "JIRA-PAY-142");
    const decisions = new Map<string, "confirmed" | "rejected" | "manual">([[targetId, "rejected"]]);
    const links = buildLinks(SAMPLE_ACTIVITIES, decisions);
    expect(links.find((l) => l.id === targetId)?.status).toBe("rejected");
  });
});

describe("Evidence verification & privacy leak guard", () => {
  it("drops hallucinated activity IDs and caps confidence when evidence is thin", () => {
    expect(capConfidence("high", 1)).toBe("thin");
    expect(capConfidence("high", 2)).toBe("medium");
    expect(capConfidence("high", 3)).toBe("high");

    const dropped = verifyFinding(
      { title: "Invented claim", text: "Fake", evidenceIds: ["GH-PR-fake#999"], confidence: "high", caveat: "" },
      SAMPLE_ACTIVITIES,
    );
    expect(dropped).toBeNull();

    const verified = verifyInsights(
      {
        dimensions: [
          {
            key: "contribution",
            findings: [
              {
                title: "Idempotency work",
                text: "Delivered idempotency keys.",
                evidenceIds: ["JIRA-PAY-142", "INVENTED-ID"],
                confidence: "high",
                caveat: "",
              },
            ],
            insufficientEvidence: [],
          },
        ],
      },
      SAMPLE_ACTIVITIES,
    );
    const finding = verified.dimensions[0]?.findings[0];
    expect(finding?.evidenceIds).toEqual(["JIRA-PAY-142"]);
    expect(finding?.confidence).toBe("thin");
    expect(finding?.caveat.length).toBeGreaterThan(0);
  });

  it("detects leaked private activity IDs, titles, or text fragments in shareable output", () => {
    expect(findLeaks("Clean public summary covering PAY-142 and PAY-188.", SAMPLE_ACTIVITIES)).toHaveLength(0);
    expect(findLeaks("Mentioning CAL-one-on-one-mar in output", SAMPLE_ACTIVITIES).length).toBeGreaterThan(0);
    expect(findLeaks("Notes from 1:1 Alex / Dana: growth path last month", SAMPLE_ACTIVITIES).length).toBeGreaterThan(0);
  });

  it("does not mistake a longer ID for a private one", () => {
    const secret = { ...SAMPLE_ACTIVITIES[0]!, id: "GH-PR-acme/api#1", title: "Secret", body: "", private: true };
    expect(findLeaks("Evidence: GH-PR-acme/api#12, GH-PR-acme/api#13", [secret])).toEqual([]);
    expect(findLeaks("Evidence: GH-PR-acme/api#12, GH-PR-acme/api#1", [secret])).toEqual([secret]);
  });
});

describe("Deterministic metrics", () => {
  it("computes measured counts accurately while excluding private activities", () => {
    const links = buildLinks(SAMPLE_ACTIVITIES);
    const initiatives = groupInitiatives(SAMPLE_ACTIVITIES, links);
    const metrics = computeMetrics(
      SAMPLE_ACTIVITIES,
      initiatives,
      { from: "2026-01-01", to: "2026-12-31" },
      new Set(["github", "jira", "calendar"]),
    );
    expect(metrics.totals.prsAuthored).toBe(16);
    expect(metrics.totals.prsMerged).toBe(15);
    expect(metrics.totals.ticketsAssigned).toBe(11);
    expect(metrics.totals.ticketsReopened).toBe(3);
    // 16 meetings total, 2 are private 1:1s -> 14 counted
    expect(metrics.totals.meetings).toBe(14);
    expect(metrics.monthly).toHaveLength(12);
  });
});
