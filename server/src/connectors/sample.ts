import type { Activity } from "../types.js";
import { type DateRange, type FetchResult, extractRefs, inRange, prUrl } from "./common.js";
import { SAMPLE_FILE_ENTRIES } from "./sampleFiles.js";

/**
 * Bundled sample workspace for "Alex Rivera", a backend/full-stack engineer at a fictional company.
 * Deliberately cross-linked (ticket -> meeting -> PR) with a few unlinked items (e.g. a pairing session found only via keyword overlap),
 * a recurring problem, a reopened bug, private 1:1s and an empty December (thin evidence).
 */
const PAY = "acme/payments-api";
const WEB = "acme/web-checkout";
const PLAT = "acme/platform";
const JIRA_BASE = "https://acme.atlassian.net/browse";

type Meta = Activity["meta"];
const day = (md: string, time = "10:00"): string => `2026-${md}T${time}:00.000Z`;

function pr(repo: string, num: number, title: string, body: string, created: string, state: "merged" | "open", extra: Meta = {}): Activity {
  return {
    id: `GH-PR-${repo}#${num}`,
    source: "github",
    kind: "pr",
    ts: created,
    title,
    body,
    url: prUrl(repo, num),
    refs: extractRefs(title, body),
    private: false,
    meta: { repo, state, role: "author", ...extra },
  };
}

function review(repo: string, num: number, title: string, created: string, body = ""): Activity {
  return {
    id: `GH-REV-${repo}#${num}`,
    source: "github",
    kind: "review",
    ts: created,
    title: `Reviewed: ${title}`,
    body,
    url: prUrl(repo, num),
    refs: extractRefs(title, body),
    private: false,
    meta: { repo, state: "merged", role: "reviewer" },
  };
}

function commit(repo: string, sha: string, message: string, ts: string): Activity {
  return {
    id: `GH-C-${repo}@${sha}`,
    source: "github",
    kind: "commit",
    ts,
    title: message,
    body: "",
    url: `https://github.com/${repo}/commit/${sha}`,
    refs: extractRefs(message),
    private: false,
    meta: { repo, role: "author" },
  };
}

function ticket(
  key: string,
  summary: string,
  body: string,
  issueType: string,
  created: string,
  resolved: string | null,
  reopenCount: number,
  status: string,
  priority = "Medium",
): Activity {
  return {
    id: `JIRA-${key}`,
    source: "jira",
    kind: "ticket",
    ts: created,
    title: summary,
    body,
    url: `${JIRA_BASE}/${key}`,
    refs: extractRefs(summary, body).filter((r) => r !== key),
    private: false,
    meta: {
      project: key.split("-")[0] ?? key,
      status,
      completed: resolved !== null,
      issueType,
      priority,
      reopenCount,
      createdAt: created,
      resolvedAt: resolved,
      assignedToMe: true,
    },
  };
}

function meeting(
  id: string,
  title: string,
  description: string,
  start: string,
  minutes: number,
  attendees: number,
  opts: { recurring?: boolean; mine?: boolean; private?: boolean } = {},
): Activity {
  return {
    id: `CAL-${id}`,
    source: "calendar",
    kind: "meeting",
    ts: start,
    title,
    body: description,
    url: "",
    refs: extractRefs(title, description),
    private: opts.private ?? false,
    meta: {
      durationMinutes: minutes,
      attendees,
      isRecurring: opts.recurring ?? false,
      hasMeet: true,
      isOneOnOne: attendees === 2,
      organizerIsMe: opts.mine ?? false,
    },
  };
}

export const SAMPLE_ACTIVITIES: Activity[] = [
  // ---- Jira ---------------------------------------------------------------
  ticket("PAY-142", "Duplicate charges when client retries payment request", "Customers are occasionally charged twice when the mobile client retries after a timeout.", "Bug", day("01-12"), day("03-04"), 1, "Done", "High"),
  ticket("QA-31", "Flaky checkout e2e test: payment iframe timeout", "Checkout e2e suite fails intermittently waiting for the payment iframe.", "Bug", day("02-10"), day("02-25"), 0, "Done"),
  ticket("PAY-188", "Checkout redesign: single-page flow", "Replace the 4-step checkout with a single-page flow to reduce drop-off.", "Story", day("03-20"), day("06-18"), 0, "Done", "High"),
  ticket("PAY-197", "Migrate checkout form validation to shared schema", "Share one zod schema between web-checkout and payments-api.", "Task", day("04-10"), day("05-02"), 0, "Done"),
  ticket("QA-39", "Flaky e2e: session expiry race", "Session expires mid-test on slow CI runners.", "Bug", day("05-06"), day("06-01"), 2, "Done"),
  ticket("INFRA-77", "Adopt OpenTelemetry tracing in payments-api", "Add distributed tracing so we can follow a payment across services.", "Story", day("07-07"), day("08-14"), 0, "Done"),
  ticket("PAY-210", "Refund webhooks occasionally processed twice", "Provider retries refund webhooks and we process them again.", "Bug", day("08-18"), day("09-02"), 0, "Done", "High"),
  ticket("PLAT-12", "Build token-bucket rate limiter service", "New shared rate limiter service for all public APIs. Owner: Alex.", "Story", day("09-15"), null, 0, "In Progress", "High"),
  ticket("QA-52", "Flaky e2e test: payment iframe timeout again", "Same iframe timeout symptom as QA-31 is back.", "Bug", day("09-30"), day("10-22"), 3, "Done"),
  ticket("PAY-230", "Slow query on transactions report", "Monthly transactions report takes 40s+.", "Task", day("10-08"), day("10-28"), 0, "Done"),
  ticket("PAY-251", "Idempotency keys for refunds API", "Extend the idempotency approach from PAY-142 to refunds.", "Story", day("11-10"), null, 0, "To Do"),

  // ---- GitHub PRs ---------------------------------------------------------
  pr(PAY, 311, "PAY-142: Add idempotency key check to charge endpoint", "Fixes PAY-142. Stores the idempotency key in Redis with a 24h TTL and returns the original response for repeats.", day("02-20"), "merged", { additions: 240, deletions: 18 }),
  pr(WEB, 388, "Increase e2e timeout for payment iframe", "Temporary mitigation for QA-31.", day("02-22"), "merged", { additions: 6, deletions: 2 }),
  pr(PAY, 318, "PAY-142: Regression test for duplicate retry on partial refunds", "Follow-up to acme/payments-api#311 after PAY-142 was reopened.", day("03-03"), "merged", { additions: 120, deletions: 4 }),
  pr(WEB, 402, "PAY-188: single-page checkout shell", "Layout and routing for the new checkout. Part of PAY-188.", day("04-02"), "merged", { additions: 860, deletions: 310 }),
  pr(WEB, 421, "PAY-197: shared zod validation schema", "Moves validation into a shared package. Closes PAY-197.", day("04-28"), "merged", { additions: 410, deletions: 290 }),
  pr(WEB, 415, "PAY-188: payment step and inline validation", "Payment step for the single-page checkout, uses the shared schema from PAY-197.", day("05-12"), "merged", { additions: 520, deletions: 140 }),
  pr(WEB, 427, "Retry wrapper for e2e session expiry (QA-39)", "Retries the login step when the session expires.", day("05-25"), "merged", { additions: 40, deletions: 3 }),
  pr(WEB, 429, "QA-39: wait for session refresh before checkout steps", "Second attempt at QA-39.", day("05-30"), "merged", { additions: 55, deletions: 9 }),
  pr(WEB, 433, "PAY-188: launch polish and accessibility fixes", "Focus order, aria labels, error summaries. Final PAY-188 PR.", day("06-10"), "merged", { additions: 190, deletions: 75 }),
  pr(PAY, 377, "INFRA-77: OpenTelemetry tracing middleware", "Adds OTel SDK, HTTP and Postgres instrumentation, exports to the collector.", day("07-28"), "merged", { additions: 380, deletions: 22 }),
  pr(PAY, 352, "Fix webhook double-processing with dedupe table", "Fixes PAY-210. Stores provider event ids in a dedupe table inside the same transaction.", day("08-25"), "merged", { additions: 150, deletions: 30 }),
  pr(PLAT, 58, "PLAT-12: token bucket core", "Core algorithm and unit tests for the rate limiter.", day("10-05"), "merged", { additions: 610, deletions: 0 }),
  pr(WEB, 466, "QA-52: bump iframe timeout (again)", "Raises the iframe wait to 30s.", day("10-06"), "merged", { additions: 4, deletions: 4 }),
  pr(WEB, 470, "QA-52: mock the payment iframe in e2e", "Stops depending on the real provider iframe in tests.", day("10-15"), "merged", { additions: 180, deletions: 35 }),
  pr(PAY, 401, "PAY-230: index and rewrite transactions report query", "Adds a composite index and replaces the N+1 with a single aggregate query. 40s down to 1.2s.", day("10-20"), "merged", { additions: 95, deletions: 120 }),
  pr(PLAT, 71, "PLAT-12: Redis-backed limiter and config API", "Distributed limiter backed by Redis. Still waiting on cluster access.", day("11-14"), "open", { additions: 720, deletions: 15 }),

  // ---- GitHub reviews -----------------------------------------------------
  review(PAY, 340, "Add currency rounding util", day("01-28")),
  review(WEB, 409, "PAY-188: address form component", day("04-20")),
  review(PAY, 346, "Move retries to a queue worker", day("06-24")),
  review(PLAT, 49, "Service config loader", day("07-15")),
  review(PLAT, 63, "PLAT-12 review: metrics for limiter", day("10-12")),
  review(WEB, 440, "Dark mode tokens", day("11-03")),

  // ---- GitHub commits -----------------------------------------------------
  commit(PAY, "a1b2c3d", "PAY-142 wip: redis key ttl and lock", day("02-14")),
  commit(WEB, "d4e5f6a", "PAY-188 prototype single page layout", day("03-28")),
  commit(PAY, "b7c8d9e", "INFRA-77 span attributes for db calls", day("07-20")),
  commit(PLAT, "f0a1b2c", "PLAT-12 token bucket tests", day("10-02")),
  commit(PAY, "c3d4e5f", "chore: bump dependencies", day("09-08")),
  commit(WEB, "e6f7a8b", "docs: update local setup guide", day("12-02")),

  // ---- Google Calendar / Meet meetings -------------------------------------
  meeting("pay142-incident", "PAY-142 incident review: duplicate charges", "Walk through logs from the duplicate charge report. Proposal: idempotency keys on the charge endpoint.", day("01-15", "15:00"), 45, 5),
  meeting("pay142-demo", "PAY-142 fix walkthrough", "Review acme/payments-api#311 with payments team before merge.", day("02-19", "11:00"), 30, 4, { mine: true }),
  meeting("qa-triage-feb", "Weekly flaky test triage", "Recurring QA triage. QA-31 iframe timeout discussed.", day("02-11", "14:00"), 30, 6, { recurring: true }),
  meeting("pay142-reopen", "PAY-142 reopened: refund retry path", "Support still sees duplicates on partial refund retries.", day("03-02", "13:00"), 30, 4),
  meeting("pay188-design", "PAY-188 checkout redesign design review", "Decision: single page with collapsible sections.", day("03-25", "16:00"), 60, 6, { mine: true }),
  meeting("qa-triage-jun", "Weekly flaky test triage", "Recurring QA triage. QA-39 session expiry flake.", day("06-02", "14:00"), 30, 6, { recurring: true }),
  meeting("pay188-launch", "PAY-188 launch retro", "What went well, rollout plan results.", day("06-12", "15:00"), 45, 8, { mine: true }),
  meeting("otel-brownbag", "OpenTelemetry brown bag: tracing payments-api", "Talk by Alex on lessons from INFRA-77: setup, pitfalls, collector config.", day("08-20", "12:30"), 45, 14, { mine: true }),
  meeting("refund-pairing", "Pairing: refund webhooks processed twice", "Pairing with Jordan on handling provider event retries and dedupe table.", day("08-22", "10:00"), 60, 2, { mine: true }),
  meeting("pg-workshop", "Postgres query performance workshop", "Walkthrough of EXPLAIN ANALYZE and indexing for the team.", day("09-10", "16:00"), 60, 12, { mine: true }),
  meeting("plat12-design", "PLAT-12 rate limiter design review", "Token bucket vs sliding window; Redis sizing.", day("09-18", "11:00"), 60, 7, { mine: true }),
  meeting("qa-triage-oct", "Weekly flaky test triage", "Recurring QA triage. QA-52 iframe timeout again, third occurrence.", day("10-08", "14:00"), 30, 6, { recurring: true }),
  meeting("pay230-review", "Transactions report performance review", "Review of PAY-230 query rewrite results.", day("10-27", "15:30"), 30, 4),
  meeting("plat12-blocked", "PLAT-12 sync with infra: Redis cluster access", "Blocked on cluster access; need infra to provision credentials.", day("11-20", "14:00"), 30, 4, { mine: true }),
  meeting("one-on-one-mar", "1:1 Alex / Dana", "Workload and priorities.", day("03-04", "17:00"), 30, 2, { recurring: true, private: true }),
  meeting("one-on-one-nov", "1:1 Alex / Dana: growth path", "Discuss next year goals.", day("11-12", "10:00"), 30, 2, { recurring: true, private: true }),

  // ---- Own notes and files -------------------------------------------------
  ...SAMPLE_FILE_ENTRIES,
];

export function fetchSample(range: DateRange): FetchResult {
  const activities = SAMPLE_ACTIVITIES.filter((a) => inRange(a.ts, range));
  const warnings = activities.length === 0 ? ["Sample data covers 2026; no sample activity in this range."] : [];
  return { activities: structuredClone(activities), warnings };
}
