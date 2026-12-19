import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Core domain                                                         */
/* ------------------------------------------------------------------ */

export const SOURCES = ["github", "jira", "calendar", "files"] as const;
export type Source = (typeof SOURCES)[number];

export type ActivityKind = "pr" | "commit" | "review" | "issue" | "ticket" | "meeting" | "note" | "record";

/** One normalized unit of engineering activity from any source. */
export interface Activity {
  id: string; // GH-PR-acme/api#123 | JIRA-PAY-42 | CAL-<eventId> | FILE-<hash of the content>
  source: Source;
  kind: ActivityKind;
  ts: string; // ISO datetime
  title: string;
  body: string; // trimmed, max ~600 chars
  url: string;
  refs: string[]; // extracted Jira keys and PR/ticket URLs found in title/body/branch
  private: boolean; // excluded from analysis + sharing when true
  /**
   * github: repo, state (merged|open|closed), role (author|reviewer), additions, deletions, branch, labels
   * jira:   project, status, issueType, priority, reopenCount, createdAt, resolvedAt, assignedToMe
   * calendar: durationMinutes, attendees, isRecurring, hasMeet, isOneOnOne, organizerIsMe
   * files:  file, and durationMinutes and attendees for calendar exports
   */
  meta: Record<string, string | number | boolean | null>;
}

export const LINK_BASES = ["jira_key", "pr_url", "time_window", "semantic"] as const;
export type LinkBasis = (typeof LINK_BASES)[number];

export const CONFIDENCE = ["high", "medium", "thin"] as const;
export type Confidence = (typeof CONFIDENCE)[number];

export interface Link {
  id: string;
  from: string; // activity id
  to: string; // activity id
  basis: LinkBasis;
  confidence: Confidence;
  status: "auto" | "confirmed" | "rejected" | "manual";
  reason: string;
}

export interface Initiative {
  id: string; // INIT-1...
  title: string;
  summary: string;
  activityIds: string[];
  sources: Source[];
  startTs: string;
  endTs: string;
}

export interface Connection {
  source: Source;
  connected: boolean;
  label: string; // e.g. "octocat", "acme.atlassian.net", "Sample workspace"
  isSample: boolean;
  activityCount: number;
  error?: string;
}

/** Items per source in one month, with two facts about strain. Weekends follow UTC dates. */
export type MonthFacts = Record<Source, number> & { month: string; meetingHours: number; weekendItems: number };

/** Deterministic, code-computed facts. Never AI generated. */
export interface Metrics {
  range: { from: string; to: string };
  totals: {
    prsAuthored: number;
    prsMerged: number;
    reviewsGiven: number;
    commits: number;
    reposContributed: number;
    ticketsAssigned: number;
    ticketsCompleted: number;
    ticketsReopened: number;
    meetings: number;
    meetingHours: number;
    linkedInitiatives: number;
    notes: number;
    fileRecords: number;
  };
  monthly: MonthFacts[];
  byProject: { name: string; source: Source; count: number }[];
  coverage: Record<Source, boolean>;
}

/* ------------------------------------------------------------------ */
/* AI output schemas (validated, then evidence-verified in code)       */
/* ------------------------------------------------------------------ */

const evidenceIds = z.array(z.string()).describe("Activity IDs exactly as given in the data");

export const FindingSchema = z.object({
  title: z.string(),
  text: z.string().describe("Interpretation. Never present as measured fact."),
  evidenceIds,
  confidence: z.enum(CONFIDENCE),
  caveat: z.string().describe("Limits of the evidence; empty string if none"),
});
export type Finding = z.infer<typeof FindingSchema>;

export const InsightsSchema = z.object({
  dimensions: z.array(
    z.object({
      key: z.enum(["contribution", "execution", "collaboration", "quality", "growth"]),
      findings: z.array(FindingSchema),
      insufficientEvidence: z.array(z.string()).describe("Topics the data cannot support"),
    }),
  ),
});
export type Insights = z.infer<typeof InsightsSchema>;

export const ReportSchema = z.object({
  summary: z.string(),
  sections: z.array(
    z.object({
      key: z.enum([
        "contributions",
        "initiatives",
        "collaboration",
        "execution",
        "growth",
        "challenges",
        "improvements",
        "recommendations",
      ]),
      items: z.array(FindingSchema),
    }),
  ),
  insufficientEvidence: z.array(z.string()),
});
export type Report = z.infer<typeof ReportSchema>;

export const YearPlanGoalSchema = z.object({
  quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
  title: z.string(),
  focusArea: z.string(),
  rationale: z.string(),
  concreteSteps: z.array(z.string()).min(1).max(5),
  evidenceIds,
  confidence: z.enum(CONFIDENCE),
});
export type YearPlanGoal = z.infer<typeof YearPlanGoalSchema>;

/**
 * Something that was done. It cites activities from its own source. It has no confidence rating,
 * because a single ticket or pull request is enough to show that the work exists.
 */
export const WorkItemSchema = FindingSchema.omit({ confidence: true }).extend({
  source: z.enum(SOURCES).describe("jira = tickets worked on, github = code written, calendar = meetings held, files = the user's own notes and files"),
});

export const MistakeSchema = FindingSchema.extend({
  text: z.string().describe("What went wrong, as shown by the cited activities"),
  improvement: z.string().describe("One specific change that would prevent it next time"),
});

export const YearPlanSchema = z.object({
  headline: z.string(),
  yearSummary: z.string(),
  quarterReviews: z.array(z.object({ quarter: z.string().describe("e.g. 2026-Q2"), summary: z.string(), evidenceIds })),
  workDone: z.array(WorkItemSchema),
  strengthsObserved: z.array(FindingSchema),
  turningPoints: z.array(FindingSchema),
  blindSpots: z.array(FindingSchema),
  mistakes: z.array(MistakeSchema),
  quarterlyRoadmap: z.array(YearPlanGoalSchema),
  insufficientEvidence: z.array(z.string()),
});

export const ChatAnswerSchema = z.object({
  answer: z.string(),
  evidenceIds,
  confidence: z.enum(CONFIDENCE),
  thinEvidence: z.boolean(),
});
export type ChatAnswer = z.infer<typeof ChatAnswerSchema>;

/** One saved question and its answer. */
export interface ChatTurn {
  question: string;
  answer: ChatAnswer;
  askedAt: string;
}

/** What the user says about a conclusion they disagree with. Used in every later AI answer. */
export interface Correction {
  id: string;
  claim: string;
  note: string;
  evidenceIds: string[];
}

/* ------------------------------------------------------------------ */
/* Request schemas                                                     */
/* ------------------------------------------------------------------ */

const isoDate = z.iso.date("Use dates in the form YYYY-MM-DD");

/** Public activity needs only a profile URL/username; a token adds private repos and higher rate limits. */
export const ConnectGithubSchema = z
  .object({
    profile: z.string().min(1).max(200).optional(),
    token: z.string().min(10).max(255).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((v) => v.profile || v.token, { message: "Provide a GitHub profile URL/username or a token" });

export const SetGeminiKeySchema = z.object({
  apiKey: z.string().trim().min(20, "Enter a valid Gemini API key").max(256),
});
export const ConnectJiraSchema = z.object({
  siteUrl: z.string().url().max(200),
  email: z.string().email().max(200),
  apiToken: z.string().min(8).max(500),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
export const SyncSchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to, { message: "from must be on or before to" });
export const ConnectCalendarSchema = z.object({
  accessToken: z.string().min(20).max(4096),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
/** A text file or pasted text. `date` is used for text that has no date of its own. */
export const ImportSchema = z.object({
  name: z.string().trim().min(1).max(200),
  text: z.string().min(1, "This file is empty").max(300_000, "This file is too large. The limit is 300,000 characters."),
  date: isoDate,
});
export type ImportInput = z.infer<typeof ImportSchema>;
export const CorrectionSchema = z.object({
  claim: z.string().trim().min(1).max(1500),
  note: z.string().trim().min(3, "Say what is wrong or missing").max(500),
  evidenceIds: z.array(z.string().max(300)).max(100),
});
export const ChatRequestSchema = z.object({ question: z.string().trim().min(1).max(2000) });
export const PatchActivitySchema = z.object({ private: z.boolean() });
export const PrivacyBulkSchema = z.object({
  field: z.enum(["repo", "source"]),
  value: z.string().min(1).max(200),
  private: z.boolean(),
});
export type BulkPrivacy = z.infer<typeof PrivacyBulkSchema>;
export const PatchLinkSchema = z.object({ status: z.enum(["confirmed", "rejected", "auto"]) });
export const CreateLinkSchema = z.object({ from: z.string(), to: z.string() });
