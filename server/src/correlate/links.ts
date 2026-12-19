import type { Activity, Link } from "../types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const HEURISTIC_WINDOW_DAYS = 10;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "when", "after", "before", "into", "onto",
  "fix", "fixes", "fixed", "add", "adds", "added", "update", "updated", "use", "uses", "using",
  "work", "working", "issue", "bug", "task", "story", "ticket", "pull", "request", "merge", "merged",
  "review", "reviewed", "meeting", "sync", "weekly", "team", "test", "tests", "api", "service", "new",
]);

export function linkId(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function ordered(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function tokensOf(a: Activity): Set<string> {
  const raw = `${a.title} ${a.body}`.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? [];
  return new Set(raw.filter((w) => !STOPWORDS.has(w) && !/^[a-z]+-\d+$/.test(w)));
}

/**
 * Builds cross-activity links using deterministic identifier matching first, then close-time keyword
 * overlap across distinct sources, while preserving user confirm/reject/manual decisions.
 */
export function buildLinks(
  allActivities: Activity[],
  decisions: ReadonlyMap<string, "confirmed" | "rejected" | "manual"> = new Map(),
): Link[] {
  const active = allActivities.filter((a) => !a.private);
  const byId = new Map(active.map((a) => [a.id, a]));
  const byTicketKey = new Map<string, Activity>();
  const byPrUrl = new Map<string, Activity>();

  for (const a of active) {
    if (a.source === "jira" && a.id.startsWith("JIRA-")) {
      byTicketKey.set(a.id.slice(5), a);
    }
    if (a.source === "github" && a.kind === "pr" && a.url) {
      byPrUrl.set(a.url, a);
    }
  }

  const map = new Map<string, Link>();
  const upsert = (aId: string, bId: string, candidate: Omit<Link, "id" | "from" | "to" | "status">) => {
    if (aId === bId || !byId.has(aId) || !byId.has(bId)) return;
    const [from, to] = ordered(aId, bId);
    const id = linkId(from, to);
    const existing = map.get(id);
    if (existing && existing.confidence === "high") return;
    const decision = decisions.get(id);
    const status = decision === "manual" ? "confirmed" : (decision ?? "auto");
    map.set(id, { id, from, to, status, ...candidate });
  };

  // 1a. Direct Jira key -> Jira ticket, plus co-reference of the same Jira key across activities
  const mentionsByKey = new Map<string, Activity[]>();
  for (const a of active) {
    for (const ref of a.refs) {
      if (/^[A-Z][A-Z0-9]{1,9}-\d{1,6}$/.test(ref)) {
        const ticket = byTicketKey.get(ref);
        if (ticket) {
          upsert(a.id, ticket.id, {
            basis: "jira_key",
            confidence: "high",
            reason: `References Jira ticket ${ref}`,
          });
        }
        const mentions = mentionsByKey.get(ref);
        if (mentions) mentions.push(a);
        else mentionsByKey.set(ref, [a]);
      } else if (ref.startsWith("https://github.com/")) {
        const pr = byPrUrl.get(ref);
        if (pr) {
          upsert(a.id, pr.id, {
            basis: "pr_url",
            confidence: "high",
            reason: `References pull request ${pr.id.replace("GH-PR-", "")}`,
          });
        }
      }
    }
  }

  for (const [key, group] of mentionsByKey) {
    if (byTicketKey.has(key) || group.length < 2) continue;
    const anchor = group[0]!;
    for (const other of group.slice(1)) {
      upsert(anchor.id, other.id, {
        basis: "jira_key",
        confidence: "high",
        reason: `Both reference ticket ${key}`,
      });
    }
  }

  // 2. Heuristic cross-source time-window + shared technical vocabulary. Notes touch on many topics,
  //    so they are linked only by ticket keys and PR links.
  const candidates = active
    .map((a) => ({ a, source: a.source, time: Date.parse(a.ts), words: tokensOf(a) }))
    .filter(({ source, time, words }) => source !== "files" && words.size >= 2 && !Number.isNaN(time));
  for (let i = 0; i < candidates.length; i++) {
    const { a, source, time, words } = candidates[i]!;
    for (let j = i + 1; j < candidates.length; j++) {
      const other = candidates[j]!;
      // Cheapest checks first: these two rule out almost every pair
      if (Math.abs(time - other.time) > HEURISTIC_WINDOW_DAYS * DAY_MS || source === other.source) continue;
      const { a: b, words: otherWords } = other;
      const shared: string[] = [];
      for (const word of words) if (otherWords.has(word)) shared.push(word);
      if (shared.length >= 3 || (shared.length >= 2 && shared.some((w) => w.length >= 7))) {
        if (map.has(linkId(a.id, b.id))) continue;
        upsert(a.id, b.id, {
          basis: "time_window",
          confidence: "medium",
          reason: `Within ${HEURISTIC_WINDOW_DAYS}d across ${a.source}/${b.source}; shared terms: ${shared.slice(0, 4).join(", ")}`,
        });
      }
    }
  }

  // 3. Re-attach user-created manual links if both activities exist and are non-private
  for (const [id, decision] of decisions) {
    if (decision !== "manual" || map.has(id)) continue;
    const [from = "", to = ""] = id.split("::");
    if (byId.has(from) && byId.has(to)) {
      map.set(id, {
        id,
        from,
        to,
        basis: "semantic",
        confidence: "high",
        status: "manual",
        reason: "Manually linked by you",
      });
    }
  }

  return [...map.values()].sort((x, y) => x.id.localeCompare(y.id));
}
