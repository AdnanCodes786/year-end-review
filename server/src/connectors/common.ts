import type { Activity, Source } from "../types.js";

export interface DateRange {
  from: string; // YYYY-MM-DD inclusive
  to: string; // YYYY-MM-DD inclusive
}

export interface FetchResult {
  activities: Activity[];
  warnings: string[];
}

const JIRA_KEY = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g;
const PR_URL = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/g;
const REPO_PR = /(?<![\w/.-])([A-Za-z0-9][\w.-]*\/[\w.-]+)#(\d+)\b/g;

export const prUrl = (repo: string, num: number | string): string => `https://github.com/${repo}/pull/${num}`;

/** Jira keys and GitHub PR URLs mentioned in free text. PR refs are normalized to canonical URLs. */
export function extractRefs(...texts: string[]): string[] {
  const text = texts.join("\n");
  const refs = new Set<string>();
  for (const m of text.matchAll(JIRA_KEY)) refs.add(m[0]);
  for (const m of text.matchAll(PR_URL)) refs.add(prUrl(m[1]!, m[2]!));
  for (const m of text.matchAll(REPO_PR)) refs.add(prUrl(m[1]!, m[2]!));
  return [...refs];
}

export function trim(text: string | null | undefined, max = 600): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export const inRange = (iso: string, range: DateRange): boolean => {
  const day = iso.slice(0, 10);
  return day >= range.from && day <= range.to;
};

export const SOURCE_LABEL: Record<Source, string> = { github: "GitHub", jira: "Jira", calendar: "Google Calendar" };
