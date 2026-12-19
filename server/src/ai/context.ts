import { dataNotes, findSignals, quarterFacts } from "../analysis/signals.js";
import { analyzable } from "../privacy.js";
import type { Activity, Correction, Initiative, Metrics } from "../types.js";
import { numbersIn } from "./cleanup.js";

/** About 100,000 tokens of activity text, well inside Gemini's context window. */
const MAX_ACTIVITY_CHARS = 400_000;
const MAX_SIGNAL_IDS = 40;

export interface AiContext {
  /** The complete data block placed in the prompt. */
  text: string;
  /** Activities the model was shown. Only these may be cited. */
  shown: Activity[];
  /** Every number in `text`, used to find numbers the model made up. */
  numbers: ReadonlySet<string>;
}

/** Other people write some titles (tickets, invitations), so they must not close the data block or add lines to it. */
const asData = (text: string): string => text.replace(/\s+/g, " ").replace(/<(?=\s*\/?\s*engineering_data)/gi, "(");

function describe(a: Activity): string {
  const meta = Object.entries(a.meta)
    .filter(([, v]) => v !== null && v !== "" && v !== false)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(", ");
  const body = a.body ? ` | ${a.kind === "note" ? a.body : a.body.slice(0, 400)}` : "";
  return asData(`[${a.id}] ${a.ts.slice(0, 10)} ${a.kind}${meta ? ` (${meta})` : ""}: ${a.title}${body}`);
}

/** Keeps items spread evenly over the list, so a cut never removes one part of the year. */
function sampleEvenly<T>(items: T[], count: number): T[] {
  if (count >= items.length) return items;
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)]!);
}

/**
 * Fits activities into the budget. Each kind gets a fair share, smallest first, so thousands of
 * commits can't push out tickets or meetings.
 */
export function selectActivities(activities: Activity[], budget = MAX_ACTIVITY_CHARS): Activity[] {
  const byKind = new Map<string, { items: Activity[]; size: number }>();
  for (const a of [...activities].sort((x, y) => x.ts.localeCompare(y.ts))) {
    const group = byKind.get(a.kind) ?? { items: [], size: 0 };
    group.items.push(a);
    group.size += describe(a).length + 1;
    byKind.set(a.kind, group);
  }
  const groups = [...byKind.values()].sort((a, b) => a.size - b.size);
  let remaining = budget;
  const kept = groups.flatMap(({ items, size }, i) => {
    const share = remaining / (groups.length - i);
    const chosen = size <= share ? items : sampleEvenly(items, Math.floor((items.length * share) / size));
    remaining -= Math.min(size, share);
    return chosen;
  });
  return kept.sort((x, y) => x.ts.localeCompare(y.ts));
}

const KIND_HEADINGS: [Activity["kind"][], string][] = [
  [["ticket"], "JIRA TICKETS"],
  [["pr", "commit", "issue", "review"], "GITHUB WORK"],
  [["meeting"], "CALENDAR MEETINGS"],
  [["note"], "NOTES WRITTEN BY THE USER (journal, retrospectives)"],
  [["record"], "ROWS AND EVENTS FROM THE USER'S FILES"],
];

/** Everything the model may know: measured facts first, then each activity grouped by source, oldest first. */
export function buildContext(all: Activity[], initiatives: Initiative[], metrics: Metrics, corrections: Correction[] = []): AiContext {
  const activities = analyzable(all);
  const shown = selectActivities(activities);
  const notes = dataNotes(activities, metrics);
  if (shown.length < activities.length) {
    notes.push(`Only ${shown.length} of ${activities.length} activities are listed below, sampled evenly over the period. The measured facts cover all of them.`);
  }

  const signals = findSignals(activities).map((s) => {
    const more = s.activityIds.length > MAX_SIGNAL_IDS ? ` and ${s.activityIds.length - MAX_SIGNAL_IDS} more` : "";
    return `- ${s.label} (${s.activityIds.length}): ${s.activityIds.slice(0, MAX_SIGNAL_IDS).join(", ")}${more}`;
  });
  const lists = KIND_HEADINGS.map(([kinds, heading]) => {
    const items = shown.filter((a) => kinds.includes(a.kind));
    return `## ${heading} (${items.length} listed)\n${items.map(describe).join("\n") || "(none)"}`;
  });

  const text = `<engineering_data>
## MEASURED FACTS (counted by code; the only source for totals)
Period: ${metrics.range.from} to ${metrics.range.to}. Today: ${new Date().toISOString().slice(0, 10)}.
Totals: ${JSON.stringify(metrics.totals)}
By quarter: ${JSON.stringify(quarterFacts(activities, metrics.range))}
By month: ${JSON.stringify(metrics.monthly)}
By project: ${JSON.stringify(metrics.byProject)}

## LIMITS OF THIS DATA
${notes.map((n) => `- ${n}`).join("\n") || "- None found"}

## POSSIBLE MISTAKES OR FRICTION (found by rules; read the activities before drawing conclusions)
${signals.join("\n") || "- None found"}

## CORRECTIONS FROM THE USER (their own account of earlier AI conclusions)
${corrections.map((c) => `- About "${asData(c.claim)}": ${asData(c.note)}`).join("\n") || "- None"}

## LINKED WORK ACROSS TOOLS
${
  initiatives
    .map((i) => `- ${i.id} "${asData(i.title)}" (${i.startTs.slice(0, 10)} to ${i.endTs.slice(0, 10)}): ${i.activityIds.join(", ")}`)
    .join("\n") || "- None found"
}

${lists.join("\n\n")}
</engineering_data>`;
  return { text, shown, numbers: new Set(numbersIn(text)) };
}
