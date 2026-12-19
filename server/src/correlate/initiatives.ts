import type { Activity, Initiative, Link, Source } from "../types.js";

function fallbackTitle(members: Activity[]): { title: string; summary: string } {
  const ticket = members.find((m) => m.source === "jira");
  const pr = members.find((m) => m.source === "github" && m.kind === "pr");
  const lead = ticket ?? pr ?? members[0]!;
  const keyPrefix = ticket ? `${ticket.id.replace("JIRA-", "")}: ` : "";
  const cleanTitle = lead.title.replace(/^[A-Z][A-Z0-9]+-\d+[:\s-]*/i, "").trim();
  const sources = [...new Set(members.map((m) => m.source))];
  const counts = {
    prs: members.filter((m) => m.kind === "pr").length,
    tickets: members.filter((m) => m.kind === "ticket").length,
    meetings: members.filter((m) => m.kind === "meeting").length,
  };
  const parts: string[] = [];
  if (counts.tickets) parts.push(`${counts.tickets} Jira ticket${counts.tickets > 1 ? "s" : ""}`);
  if (counts.prs) parts.push(`${counts.prs} GitHub PR${counts.prs > 1 ? "s" : ""}`);
  if (counts.meetings) parts.push(`${counts.meetings} meeting${counts.meetings > 1 ? "s" : ""}`);
  const summary = `Connected journey across ${sources.join(", ")} (${parts.join(", ") || `${members.length} activities`}).`;
  return { title: `${keyPrefix}${cleanTitle || lead.title}`, summary };
}

/**
 * Groups connected components of non-private activities linked by active (non-rejected) links.
 */
export function groupInitiatives(
  allActivities: Activity[],
  links: Link[],
  savedNames: ReadonlyMap<string, { title: string; summary: string }> = new Map(),
): Initiative[] {
  const active = allActivities.filter((a) => !a.private);
  const byId = new Map(active.map((a) => [a.id, a]));
  const adj = new Map<string, Set<string>>();

  for (const link of links) {
    if (link.status === "rejected") continue;
    if (!byId.has(link.from) || !byId.has(link.to)) continue;
    if (!adj.has(link.from)) adj.set(link.from, new Set());
    if (!adj.has(link.to)) adj.set(link.to, new Set());
    adj.get(link.from)!.add(link.to);
    adj.get(link.to)!.add(link.from);
  }

  const visited = new Set<string>();
  const rawGroups: Activity[][] = [];

  for (const startId of adj.keys()) {
    if (visited.has(startId)) continue;
    const queue = [startId];
    visited.add(startId);
    const component: Activity[] = [];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const act = byId.get(curr);
      if (act) component.push(act);
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    if (component.length >= 2) {
      component.sort((a, b) => a.ts.localeCompare(b.ts));
      rawGroups.push(component);
    }
  }

  rawGroups.sort((a, b) => {
    const srcDiff = new Set(b.map((x) => x.source)).size - new Set(a.map((x) => x.source)).size;
    if (srcDiff !== 0) return srcDiff;
    if (b.length !== a.length) return b.length - a.length;
    return (a[0]?.ts ?? "").localeCompare(b[0]?.ts ?? "");
  });

  return rawGroups.map((members, idx) => {
    const ids = members.map((m) => m.id);
    const signature = [...ids].sort().join("|");
    const named = savedNames.get(signature) ?? fallbackTitle(members);
    const sources = [...new Set(members.map((m) => m.source))] as Source[];
    return {
      id: `INIT-${idx + 1}`,
      title: named.title,
      summary: named.summary,
      activityIds: ids,
      sources,
      startTs: members[0]!.ts,
      endTs: members[members.length - 1]!.ts,
    };
  });
}

export function initiativeSignature(activityIds: string[]): string {
  return [...activityIds].sort().join("|");
}
