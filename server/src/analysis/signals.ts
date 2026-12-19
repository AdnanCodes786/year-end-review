import type { Activity, Metrics } from "../types.js";

export interface QuarterFacts {
  quarter: string; // "2026-Q4"
  prs: number;
  commits: number;
  reviews: number;
  ticketsCreated: number;
  ticketsResolved: number;
  meetings: number;
  fileEntries: number;
}

/** Facts worth questioning in a retrospective, each tied to the activities that show it. */
export interface Signal {
  label: string;
  activityIds: string[];
}

export const quarterOf = (iso: string): string => `${iso.slice(0, 4)}-Q${Math.ceil(Number(iso.slice(5, 7)) / 3)}`;

/** Counts per quarter from the start of the range until its end or today, whichever comes first. */
export function quarterFacts(activities: Activity[], range: Metrics["range"], today = new Date()): QuarterFacts[] {
  const last = [range.to, today.toISOString().slice(0, 10)].sort()[0]!;
  const facts = new Map<string, QuarterFacts>();
  for (let year = Number(range.from.slice(0, 4)); year <= Number(last.slice(0, 4)); year++) {
    for (const q of [1, 2, 3, 4]) {
      const quarter = `${year}-Q${q}`;
      if (quarter < quarterOf(range.from) || quarter > quarterOf(last)) continue;
      facts.set(quarter, { quarter, prs: 0, commits: 0, reviews: 0, ticketsCreated: 0, ticketsResolved: 0, meetings: 0, fileEntries: 0 });
    }
  }
  for (const a of activities) {
    const f = facts.get(quarterOf(a.ts));
    if (f) {
      if (a.kind === "pr") f.prs++;
      else if (a.kind === "commit") f.commits++;
      else if (a.kind === "review") f.reviews++;
      else if (a.kind === "ticket") f.ticketsCreated++;
      else if (a.kind === "meeting") f.meetings++;
      else if (a.source === "files") f.fileEntries++;
    }
    if (a.kind === "ticket" && typeof a.meta.resolvedAt === "string") {
      const resolved = facts.get(quarterOf(a.meta.resolvedAt));
      if (resolved) resolved.ticketsResolved++;
    }
  }
  return [...facts.values()];
}

const FIX = /^(?:fix|bugfix|hotfix|revert)\b|\b(?:bug ?fix|hotfix|build fix|regression)\b/i;
const VAGUE = /^(?:wip|update[sd]?|changes?|fix(?:es|ed)?|misc|test(?:ing)?|minor|final|first commit|initial commit|\.+)\.?$/i;

/** Possible mistakes or friction, found by rules rather than by AI. */
export function findSignals(activities: Activity[]): Signal[] {
  const pick = (test: (a: Activity) => boolean): string[] => activities.filter(test).map((a) => a.id);
  const reposWithPrs = new Set(activities.filter((a) => a.kind === "pr").map((a) => a.meta.repo));
  const signals: Signal[] = [
    { label: "Tickets reopened after being done", activityIds: pick((a) => a.kind === "ticket" && Number(a.meta.reopenCount) > 0) },
    { label: "Tickets not completed", activityIds: pick((a) => a.kind === "ticket" && a.meta.completed !== true) },
    { label: "Pull requests closed without merging", activityIds: pick((a) => a.kind === "pr" && a.meta.state === "closed") },
    { label: "Pull requests still open", activityIds: pick((a) => a.kind === "pr" && a.meta.state === "open") },
    { label: "Fixes, hotfixes and reverts", activityIds: pick((a) => (a.kind === "pr" || a.kind === "commit") && FIX.test(a.title)) },
    { label: "Commit messages that don't say what changed", activityIds: pick((a) => a.kind === "commit" && VAGUE.test(a.title.trim())) },
    {
      label: "Commits in repositories with no pull requests by this engineer",
      activityIds: pick((a) => a.kind === "commit" && !reposWithPrs.has(a.meta.repo)),
    },
  ];
  return signals.filter((s) => s.activityIds.length > 0);
}

/** Limits of the data that would otherwise lead to wrong conclusions. */
export function dataNotes(activities: Activity[], metrics: Metrics): string[] {
  const notes: string[] = [];
  const counts = { github: 0, jira: 0, calendar: 0, files: 0 };
  for (const a of activities) counts[a.source]++;
  for (const [source, name] of [["github", "GitHub"], ["jira", "Jira"], ["calendar", "Google Calendar"]] as const) {
    if (!metrics.coverage[source]) notes.push(`${name} is not connected, so nothing can be said about it.`);
    else if (counts[source] === 0) notes.push(`${name} is connected but has no activity in this period.`);
  }

  if (counts.files === 0) {
    notes.push("No personal notes were added, so how the work felt is not recorded. Busy months can be shown, but not whether they were tiring.");
  }

  const tickets = activities.filter((a) => a.kind === "ticket");
  const perDay = new Map<string, number>();
  for (const t of tickets) perDay.set(t.ts.slice(0, 10), (perDay.get(t.ts.slice(0, 10)) ?? 0) + 1);
  const [day, most] = [...perDay].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  if (most >= 5 && most / tickets.length >= 0.5) {
    notes.push(`${most} of ${tickets.length} Jira tickets were created on ${day}, so ticket dates don't show when the work was done or how long it took.`);
  }
  if (counts.calendar > 0) notes.push("Calendar shows scheduled meetings only, not who spoke or what was decided.");
  return notes;
}
