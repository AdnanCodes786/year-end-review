import { HttpError, fetchJson } from "../http.js";
import { log } from "../logger.js";
import type { Activity } from "../types.js";
import { type DateRange, type FetchResult, extractRefs, trim } from "./common.js";

const API = "https://api.github.com";
const USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export interface GithubCreds {
  login: string;
  token?: string;
}

/** Accepts `octocat`, `@octocat`, or `https://github.com/octocat(/...)`. */
export function parseGithubLogin(input: string): string {
  const trimmed = input.trim().replace(/^@/, "");
  const fromUrl = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#\s]+)/i.exec(trimmed)?.[1];
  const login = fromUrl ?? trimmed;
  if (!USERNAME.test(login)) throw new HttpError(400, "That doesn't look like a GitHub username or profile URL");
  return login;
}

const headers = (token?: string): Record<string, string> => ({
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "engineering-360",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

/** Strips surrounding quotes, spaces, or accidental 'Bearer '/'token ' prefixes from pasted tokens. */
export function cleanGithubToken(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/^(?:Bearer|token)\s+/i, "")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function describeTokenShape(token: string): string {
  if (token.startsWith("github_pat_")) return `fine-grained PAT (len=${token.length})`;
  if (/^gh[pousr]_/.test(token)) return `classic GitHub token ${token.slice(0, 4)}* (len=${token.length})`;
  return `non-standard prefix "${token.slice(0, 4)}*" (len=${token.length}) — expected github_pat_... or ghp_...`;
}

export async function connectGithub(input: { profile?: string; token?: string }): Promise<GithubCreds & { label: string }> {
  const token = cleanGithubToken(input.token);
  if (token) {
    const shape = describeTokenShape(token);
    log.info("github", `Validating GitHub token: ${shape}, profile="${input.profile ?? ""}"`);
    if (token.startsWith("AIza")) {
      throw new HttpError(400, "That looks like a Google/Gemini API key (AIza...), not a GitHub token. GitHub tokens start with github_pat_ or ghp_.");
    }
    try {
      const me = await fetchJson<{ login: string }>(`${API}/user`, { headers: headers(token) });
      const login = input.profile ? parseGithubLogin(input.profile) : me.login;
      log.info("github", `Authenticated as @${me.login}; target profile=@${login}`);
      return { login, token, label: `${login} (token)` };
    } catch (err) {
      if (err instanceof HttpError && err.status === 400) {
        throw new HttpError(
          400,
          `${err.message}. Detected ${shape}. Check that you copied the full github_pat_... / ghp_... token (or leave the token field blank to fetch public activity by username).`,
        );
      }
      throw err;
    }
  }
  const login = parseGithubLogin(input.profile ?? "");
  log.info("github", `Connecting public GitHub profile @${login} (no token)`);
  const user = await fetchJson<{ login: string }>(`${API}/users/${login}`, { headers: headers() });
  return { login: user.login, label: `${user.login} (public profile)` };
}

interface SearchIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  created_at: string;
  repository_url: string;
  labels: { name: string }[];
  pull_request?: { merged_at: string | null };
}

interface SearchCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { date: string } };
  repository: { full_name: string };
}

interface GithubRepo {
  full_name: string;
  language: string | null;
  pushed_at: string | null;
  fork: boolean;
}

interface RepoCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { date: string } | null };
}

const repoOf = (item: SearchIssue): string => item.repository_url.replace(`${API}/repos/`, "");

interface SearchResult<T> {
  items: T[];
  total: number;
  error?: string;
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : "unknown error");

/** Pages through a GitHub search. Keeps the pages already loaded if a later one fails, and reports the failure. */
async function search<T>(path: string, query: string, token: string | undefined, maxPages: number): Promise<SearchResult<T>> {
  const items: T[] = [];
  let total = 0;
  for (let page = 1; page <= maxPages; page++) {
    const url = `${API}/search/${path}?q=${encodeURIComponent(query)}&per_page=100&page=${page}`;
    try {
      const data = await fetchJson<{ items: T[]; total_count: number }>(url, { headers: headers(token) });
      items.push(...data.items);
      total = data.total_count;
      if (items.length >= total || data.items.length < 100) break;
    } catch (err) {
      return { items, total, error: errorText(err) };
    }
  }
  return { items, total };
}

/** Fallback commit loader across the user's recently pushed repos (covers direct-to-main workflows & search limits). */
async function fetchRecentRepoCommits(
  login: string,
  token: string | undefined,
  range: DateRange,
): Promise<{ commits: Activity[]; repoLanguages: Map<string, string>; error?: string }> {
  const repoLanguages = new Map<string, string>();
  const reposUrl = token
    ? `${API}/user/repos?sort=pushed&per_page=12&affiliation=owner,collaborator,organization_member`
    : `${API}/users/${encodeURIComponent(login)}/repos?sort=pushed&per_page=10&type=owner`;

  let error: string | undefined;
  const repos = await fetchJson<GithubRepo[]>(reposUrl, { headers: headers(token) }).catch((err: unknown) => {
    error = errorText(err);
    return [] as GithubRepo[];
  });
  for (const r of repos) {
    if (r.language) repoLanguages.set(r.full_name, r.language);
  }

  const activeRepos = repos
    .filter((r) => !r.pushed_at || r.pushed_at.slice(0, 10) >= range.from)
    .slice(0, 8);

  const perRepo = await Promise.all(
    activeRepos.map(async (repo) => {
      const params = new URLSearchParams({
        author: login,
        since: `${range.from}T00:00:00Z`,
        until: `${range.to}T23:59:59Z`,
        per_page: "100",
      });
      const list = await fetchJson<RepoCommit[]>(`${API}/repos/${repo.full_name}/commits?${params}`, {
        headers: headers(token),
      }).catch((err: unknown) => {
        const msg = errorText(err);
        // GitHub answers 409 for a repository with no commits yet, which isn't a failure
        if (!msg.includes("HTTP 409")) error = msg;
        return [] as RepoCommit[];
      });
      return { repo, list };
    }),
  );

  const commits: Activity[] = [];
  for (const { repo, list } of perRepo) {
    for (const c of list) {
      const [first = "", ...rest] = c.commit.message.split("\n");
      if (!first || first.startsWith("Merge ")) continue;
      const ts = c.commit.author?.date;
      if (!ts) continue;
      commits.push({
        id: `GH-C-${repo.full_name}@${c.sha.slice(0, 7)}`,
        source: "github",
        kind: "commit",
        ts,
        title: first,
        body: trim(rest.join(" "), 300),
        url: c.html_url,
        refs: extractRefs(c.commit.message),
        private: false,
        meta: { repo: repo.full_name, role: "author", language: repo.language },
      });
    }
  }
  return { commits, repoLanguages, ...(error ? { error } : {}) };
}

export async function fetchGithub(creds: GithubCreds, range: DateRange): Promise<FetchResult> {
  const warnings: string[] = [];
  const scope = creds.token ? "" : " is:public";
  const window = `${range.from}..${range.to}`;
  const { login, token } = creds;

  // GitHub allows 10 searches/min without a token and 30/min with one, so page budgets stay below that per sync
  const pages = token ? { prs: 4, reviews: 2, issues: 2, commits: 4 } : { prs: 3, reviews: 2, issues: 1, commits: 3 };

  const [prSearch, reviewSearch, issueSearch, commitSearch, repoFallback] = await Promise.all([
    search<SearchIssue>("issues", `author:${login} type:pr created:${window}${scope}`, token, pages.prs),
    search<SearchIssue>(
      "issues",
      `reviewed-by:${login} -author:${login} type:pr created:${window}${scope}`,
      token,
      pages.reviews,
    ),
    search<SearchIssue>("issues", `author:${login} type:issue created:${window}${scope}`, token, pages.issues),
    search<SearchCommit>("commits", `author:${login} committer-date:${window}`, token, pages.commits),
    fetchRecentRepoCommits(login, token, range),
  ]);

  const searches: [string, SearchResult<unknown>][] = [
    ["pull requests", prSearch],
    ["code reviews", reviewSearch],
    ["issues", issueSearch],
    ["commits", commitSearch],
  ];

  const failures = new Map<string, string[]>();
  for (const [label, result] of [...searches, ["recent repositories", repoFallback]] as [string, { error?: string }][]) {
    if (result.error) failures.set(result.error, [...(failures.get(result.error) ?? []), label]);
  }
  // Nothing loaded and every search failed: raise, so a re-sync keeps the previous data instead of wiping it
  if (searches.every(([, r]) => r.error && r.items.length === 0) && repoFallback.commits.length === 0) {
    throw new HttpError(502, `GitHub sync failed: ${prSearch.error}`);
  }
  for (const [reason, labels] of failures) {
    warnings.push(`GitHub: some data is missing (${labels.join(", ")}): ${reason}`);
  }
  for (const [label, r] of searches) {
    if (!r.error && r.total > r.items.length) {
      warnings.push(
        `GitHub: loaded ${r.items.length} of ${r.total} ${label}. Choose a shorter date range to see the rest.`,
      );
    }
  }

  const authored = prSearch.items;
  const reviewed = reviewSearch.items;
  const issues = issueSearch.items;
  const searchedCommits = commitSearch.items;

  const { repoLanguages } = repoFallback;
  const activities: Activity[] = [];

  for (const item of authored) {
    const repo = repoOf(item);
    const merged = item.pull_request?.merged_at ?? null;
    activities.push({
      id: `GH-PR-${repo}#${item.number}`,
      source: "github",
      kind: "pr",
      ts: item.created_at,
      title: item.title,
      body: trim(item.body),
      url: item.html_url,
      refs: extractRefs(item.title, item.body ?? ""),
      private: false,
      meta: {
        repo,
        state: merged ? "merged" : item.state,
        role: "author",
        mergedAt: merged,
        language: repoLanguages.get(repo) ?? null,
        labels: item.labels.map((l) => l.name).join(","),
      },
    });
  }

  for (const item of reviewed) {
    const repo = repoOf(item);
    activities.push({
      id: `GH-REV-${repo}#${item.number}`,
      source: "github",
      kind: "review",
      ts: item.created_at,
      title: `Reviewed: ${item.title}`,
      body: trim(item.body, 300),
      url: item.html_url,
      refs: extractRefs(item.title, item.body ?? ""),
      private: false,
      meta: { repo, state: item.state, role: "reviewer", language: repoLanguages.get(repo) ?? null },
    });
  }

  for (const issue of issues) {
    const repo = repoOf(issue);
    activities.push({
      id: `GH-ISS-${repo}#${issue.number}`,
      source: "github",
      kind: "issue",
      ts: issue.created_at,
      title: issue.title,
      body: trim(issue.body, 350),
      url: issue.html_url,
      refs: extractRefs(issue.title, issue.body ?? ""),
      private: false,
      meta: {
        repo,
        state: issue.state,
        role: "author",
        language: repoLanguages.get(repo) ?? null,
        labels: issue.labels.map((l) => l.name).join(","),
      },
    });
  }

  const seenCommitIds = new Set<string>();
  for (const c of searchedCommits) {
    const [first = "", ...rest] = c.commit.message.split("\n");
    if (!first || first.startsWith("Merge ")) continue;
    const repo = c.repository.full_name;
    const id = `GH-C-${repo}@${c.sha.slice(0, 7)}`;
    seenCommitIds.add(id);
    activities.push({
      id,
      source: "github",
      kind: "commit",
      ts: c.commit.author.date,
      title: first,
      body: trim(rest.join(" "), 300),
      url: c.html_url,
      refs: extractRefs(c.commit.message),
      private: false,
      meta: { repo, role: "author", language: repoLanguages.get(repo) ?? null },
    });
  }

  for (const c of repoFallback.commits) {
    if (!seenCommitIds.has(c.id)) {
      seenCommitIds.add(c.id);
      activities.push(c);
    }
  }

  if (!token) {
    warnings.push("GitHub: fetched public profile activity (no token). Add a read-only PAT if you also want private repositories.");
  }
  if (activities.length === 0 && failures.size === 0) {
    warnings.push(
      `GitHub: 0 contributions found for ${login} between ${range.from} and ${range.to}. Try picking an earlier year (e.g. 2025) in Date Range and clicking Sync.`,
    );
  }
  return { activities, warnings };
}
