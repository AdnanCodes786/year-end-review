import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGithub } from "../src/connectors/github.js";

const range = { from: "2026-01-01", to: "2026-12-31" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const pr = (n: number) => ({
  number: n,
  title: `PR ${n}`,
  body: null,
  html_url: `https://github.com/o/r/pull/${n}`,
  state: "open",
  created_at: "2026-03-01T00:00:00Z",
  repository_url: "https://api.github.com/repos/o/r",
  labels: [],
});

function stubGithub(handler: (url: URL) => Response) {
  vi.stubGlobal("fetch", async (url: string) => handler(new URL(url)));
}

afterEach(() => vi.unstubAllGlobals());

describe("GitHub sync completeness", () => {
  it("warns when results are truncated", async () => {
    stubGithub((url) => {
      if (url.pathname.endsWith("/repos")) return json([]);
      if (!url.searchParams.get("q")!.startsWith("author:dev type:pr")) return json({ items: [], total_count: 0 });
      const start = (Number(url.searchParams.get("page")) - 1) * 100;
      return json({ items: Array.from({ length: 100 }, (_, i) => pr(start + i)), total_count: 900 });
    });
    const { activities, warnings } = await fetchGithub({ login: "dev" }, range);
    expect(activities).toHaveLength(300);
    expect(warnings.some((w) => w.includes("loaded 300 of 900 pull requests"))).toBe(true);
  });

  it("keeps loaded data and reports which parts failed", async () => {
    stubGithub((url) => {
      if (url.pathname.endsWith("/repos")) return json([]);
      if (url.searchParams.get("q")!.startsWith("author:dev type:pr")) return json({ items: [pr(1)], total_count: 1 });
      return json({ message: "API rate limit exceeded" }, 403);
    });
    const { activities, warnings } = await fetchGithub({ login: "dev" }, range);
    expect(activities).toHaveLength(1);
    expect(warnings.some((w) => w.includes("code reviews, issues, commits") && w.includes("rate limit"))).toBe(true);
  });

  it("throws when everything fails so a re-sync keeps earlier data", async () => {
    stubGithub(() => json({ message: "API rate limit exceeded" }, 403));
    await expect(fetchGithub({ login: "dev" }, range)).rejects.toThrow(/sync failed/i);
  });
});
