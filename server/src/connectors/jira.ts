import { HttpError, fetchJson } from "../http.js";
import type { Activity } from "../types.js";
import { type DateRange, type FetchResult, extractRefs, trim } from "./common.js";

export interface JiraCreds {
  baseUrl: string;
  auth: string; // Basic header value; never logged or returned to the client
  accountId: string;
}

const DONE = new Set(["done", "closed", "resolved", "complete", "completed"]);

/** SSRF guard: only HTTPS Atlassian Cloud sites are allowed. Returns the normalized origin. */
export function normalizeSiteUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new HttpError(400, "Invalid Jira site URL");
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || !(host.endsWith(".atlassian.net") || host.endsWith(".jira.com"))) {
    throw new HttpError(400, "Jira site URL must be an https://<site>.atlassian.net address");
  }
  return `https://${host}`;
}

export async function connectJira(input: {
  siteUrl: string;
  email: string;
  apiToken: string;
}): Promise<JiraCreds & { label: string }> {
  const baseUrl = normalizeSiteUrl(input.siteUrl);
  const auth = `Basic ${Buffer.from(`${input.email}:${input.apiToken}`).toString("base64")}`;
  const me = await fetchJson<{ accountId: string; displayName: string }>(`${baseUrl}/rest/api/3/myself`, {
    headers: { Authorization: auth, Accept: "application/json" },
    redirect: "error", // a redirect could lead away from the checked host
  });
  return { baseUrl, auth, accountId: me.accountId, label: `${new URL(baseUrl).host} (${me.displayName})` };
}

/** Flattens Atlassian Document Format into plain text. */
export function adfToText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { text?: string; content?: unknown[] };
  const own = typeof n.text === "string" ? n.text : "";
  const children = Array.isArray(n.content) ? n.content.map(adfToText).join(" ") : "";
  return `${own} ${children}`.trim();
}

interface JiraIssue {
  key: string;
  fields: {
    summary: string;
    description: unknown;
    created: string;
    resolutiondate: string | null;
    status: { name: string; statusCategory?: { key: string } };
    issuetype: { name: string };
    priority?: { name: string } | null;
    project: { key: string };
    assignee?: { accountId: string } | null;
  };
  changelog?: { histories: { items: { field: string; fromString: string | null; toString: string | null }[] }[] };
}

interface SearchResponse {
  issues: JiraIssue[];
  nextPageToken?: string;
  isLast?: boolean;
}

/** A reopen is any status transition from a done-like status back to a non-done one. */
export function countReopens(issue: JiraIssue): number {
  let reopens = 0;
  for (const h of issue.changelog?.histories ?? []) {
    for (const item of h.items) {
      if (item.field !== "status") continue;
      const from = (item.fromString ?? "").toLowerCase();
      const to = (item.toString ?? "").toLowerCase();
      if (DONE.has(from) && !DONE.has(to)) reopens++;
    }
  }
  return reopens;
}

export async function fetchJira(creds: JiraCreds, range: DateRange): Promise<FetchResult> {
  const warnings: string[] = [];
  const jql = `(assignee = currentUser() OR assignee was currentUser()) AND created <= "${range.to} 23:59" AND (updated >= "${range.from}" OR resolutiondate >= "${range.from}") ORDER BY created ASC`;
  const issues: JiraIssue[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({
      jql,
      maxResults: "100",
      fields: "summary,description,created,resolutiondate,status,issuetype,priority,project,assignee",
      expand: "changelog",
    });
    if (pageToken) params.set("nextPageToken", pageToken);
    const data = await fetchJson<SearchResponse>(`${creds.baseUrl}/rest/api/3/search/jql?${params}`, {
      headers: { Authorization: creds.auth, Accept: "application/json" },
      redirect: "error",
    });
    issues.push(...data.issues);
    pageToken = data.nextPageToken;
    if (data.isLast || !pageToken) break;
    if (page === 4) warnings.push("Jira: more than 500 tickets matched; only the first 500 were loaded.");
  }

  const activities: Activity[] = issues.map((issue) => {
    const f = issue.fields;
    const description = adfToText(f.description);
    const done = f.status.statusCategory?.key === "done";
    return {
      id: `JIRA-${issue.key}`,
      source: "jira",
      kind: "ticket",
      ts: f.created,
      title: f.summary,
      body: trim(description),
      url: `${creds.baseUrl}/browse/${issue.key}`,
      refs: extractRefs(f.summary, description).filter((r) => r !== issue.key),
      private: false,
      meta: {
        project: f.project.key,
        status: f.status.name,
        completed: done,
        issueType: f.issuetype.name,
        priority: f.priority?.name ?? null,
        reopenCount: countReopens(issue),
        createdAt: f.created,
        resolvedAt: f.resolutiondate,
        assignedToMe: f.assignee?.accountId === creds.accountId,
      },
    };
  });
  return { activities, warnings };
}
